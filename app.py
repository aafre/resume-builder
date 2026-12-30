import atexit
import base64
import copy
import dataclasses
import hashlib
import json
import logging
import os
import re
import shutil
import subprocess
import tempfile
import time
import traceback
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from functools import lru_cache, partial, wraps
from io import BytesIO
from pathlib import Path
from typing import Any, Callable
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse

import requests as http_requests
import yaml
from dotenv import load_dotenv
from flask import (
    Flask,
    jsonify,
    make_response,
    redirect,
    request,
    send_file,
    send_from_directory,
    url_for,
)
from flask_compress import Compress
from flask_cors import CORS
from jinja2 import Environment, FileSystemLoader
from PIL import Image, UnidentifiedImageError
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.utils import secure_filename

from supabase import Client, create_client
from utils.entities import decode_entities
from utils.latex import LATEX_SPECIAL_CHARS, latex_link_target
from utils.markdown import (
    BOLD_UNDERSCORE,
    ITALIC_UNDERSCORE,
    UNDERLINE,
    link_target,
    outside_link_targets,
)
from utils.yaml_converter import break_long_tokens, drop_empty_sections, fast_yaml_load

# Load environment variables from .env file
load_dotenv()

# pSEO imports (lazy — only used in production or when ADZUNA keys present)
from jobs_pseo import PageType, PseoRenderer, load_vite_manifest
from job_feeds import (
    ADZUNA_COUNTRIES,
    AdzunaFeed,
    FeedError,
    FeedQuotaExceeded,
    is_exhausted,
    mark_exhausted,
)

# Configure logging based on environment variable
# Set DEBUG_LOGGING=true to enable detailed debug logs for troubleshooting
# Default: INFO level (production-ready logging)
DEBUG_LOGGING = os.getenv("DEBUG_LOGGING", "false").lower() == "true"
log_level = logging.DEBUG if DEBUG_LOGGING else logging.INFO
logging.basicConfig(level=log_level, format="%(asctime)s [%(levelname)s] %(message)s")


TRANSIENT_ERROR_KEYWORDS = (
    "server disconnected",
    "connection",
    "timeout",
    "timed out",
    "reset",
    "network",
)


def is_transient_error(error_msg: str) -> bool:
    """Check if an error message indicates a transient/retryable failure."""
    error_lower = error_msg.lower()
    return any(kw in error_lower for kw in TRANSIENT_ERROR_KEYWORDS)


def retry_on_connection_error(max_retries=3, backoff_factor=0.5):
    """
    Retry decorator for handling transient Supabase connection errors.

    Args:
        max_retries: Maximum number of retry attempts (default: 3)
        backoff_factor: Exponential backoff multiplier (0.5s, 1s, 2s, ...)

    Returns:
        Decorated function with retry logic

    Example:
        @retry_on_connection_error(max_retries=3, backoff_factor=0.5)
        def some_database_operation():
            return supabase.table('users').select('*').execute()
    """

    def decorator(func: Callable) -> Callable:
        @wraps(func)
        def wrapper(*args, **kwargs) -> Any:
            last_exception = None
            for attempt in range(max_retries + 1):
                try:
                    return func(*args, **kwargs)
                except Exception as e:
                    last_exception = e

                    if not is_transient_error(str(e)) or attempt == max_retries:
                        raise

                    wait_time = backoff_factor * (2**attempt)
                    logging.warning(
                        f"Retry {attempt + 1}/{max_retries} for {func.__name__} "
                        f"after {wait_time}s due to: {e}"
                    )
                    time.sleep(wait_time)

            raise last_exception

        return wrapper

    return decorator


def classify_thumbnail_error(error):
    """
    Classify thumbnail generation errors as retryable or permanent.

    Args:
        error: Exception object

    Returns:
        dict: {
            "retryable": bool,
            "error_type": str,  # "network", "dependency", "data", "storage", "unknown"
            "user_message": str  # Only if not retryable
        }
    """
    error_msg = str(error).lower()
    error_type = type(error).__name__

    # Missing dependencies - permanent
    if isinstance(error, (ImportError, ModuleNotFoundError)):
        return {
            "retryable": False,
            "error_type": "dependency",
            "user_message": "Server configuration error. Please contact support.",
        }

    # Connection/network errors - retryable
    if is_transient_error(str(error)):
        return {"retryable": True, "error_type": "network", "user_message": None}

    # Storage errors - retryable (may be transient auth token)
    if "storage" in error_msg or "bucket" in error_msg:
        return {"retryable": True, "error_type": "storage", "user_message": None}

    # Data validation errors - permanent
    if "invalid" in error_msg or "corrupted" in error_msg or "missing" in error_msg:
        return {
            "retryable": False,
            "error_type": "data",
            "user_message": "Resume data issue. Please edit the resume.",
        }

    # Default: assume retryable
    return {"retryable": True, "error_type": "unknown", "user_message": None}


def pdf_generation_worker(
    template_name, yaml_path, output_path, session_icons_dir, session_id
):
    """Build one HTML-template PDF. Runs on a PDF_THREAD_POOL thread.

    pdfkit starts wkhtmltopdf as its own process, so every PDF already gets fresh Qt state.
    """
    import resume_generator

    try:
        data = resume_generator.normalize_sections(
            resume_generator.load_resume_data(yaml_path)
        )
        pdf_path = Path(output_path)
        try:
            resume_generator.generate_pdf(
                template_name, data, str(output_path), str(session_icons_dir), session_id=session_id
            )
        except OSError as e:
            # wkhtmltopdf reports a missing icon as an error but still writes the PDF
            if not pdf_path.exists() or pdf_path.stat().st_size == 0:
                raise
            logging.warning(f"PDF written with a problem. Session: {session_id}: {e}")
        if not pdf_path.exists() or pdf_path.stat().st_size == 0:
            raise RuntimeError("PDF file was not created")
        return {"success": True, "output": str(output_path)}
    except Exception as e:
        logging.error(f"PDF worker failed. Template: {template_name}, Session: {session_id}: {e}")
        return {"success": False, "error": f"Worker process failed: {e}"}


def _dispatch_html_pdf_generation(
    template, yaml_path, output_path, icons_dir, session_id, timeout=60
):
    """Dispatch HTML-based PDF generation via thread pool or direct subprocess fallback."""
    if PDF_THREAD_POOL is None:
        logging.warning("Thread pool not available, falling back to direct subprocess")
        cmd = [
            "python",
            "resume_generator.py",
            "--template",
            template,
            "--input",
            str(yaml_path),
            "--output",
            str(output_path),
            "--session-icons-dir",
            str(icons_dir),
            "--session-id",
            session_id,
        ]

        result = subprocess.run(
            cmd, capture_output=True, text=True, cwd=str(PROJECT_ROOT)
        )

        if result.returncode != 0:
            logging.error(f"PDF generation subprocess error: {result.stderr}")
            raise RuntimeError("Failed to generate PDF")
    else:
        future = PDF_THREAD_POOL.submit(
            pdf_generation_worker,
            template,
            yaml_path,
            output_path,
            icons_dir,
            session_id,
        )

        try:
            result = future.result(timeout=timeout)

            if not result["success"]:
                logging.error(f"Process pool worker failed: {result['error']}")
                logging.error(f"Failed template: {template}, session: {session_id}")
                raise RuntimeError(f"Failed to generate PDF: {result['error']}")
        except RuntimeError:
            raise
        except Exception as e:
            logging.error(f"Process pool execution failed: {e}")
            logging.error(f"Failed template: {template}, session: {session_id}")
            raise RuntimeError(f"Failed to generate PDF: {str(e)}") from e


# Initialize thread pool for PDF generation dispatch
#
# Architecture: each thread renders the HTML, then waits on its own wkhtmltopdf process
#
# Configuration:
# - max_workers=5: Threads are cheap since they mostly wait on wkhtmltopdf
# - Each worker runs one wkhtmltopdf process (~100-200MB RAM each)
# - Additional requests queue until a worker is available
# - Cloud Run horizontal scaling handles additional concurrency across instances
PDF_THREAD_POOL = None


def initialize_pdf_pool():
    """
    Initialize the thread pool for PDF generation dispatch.

    Uses ThreadPoolExecutor to dispatch subprocess calls that handle PDF generation.
    The subprocess provides process isolation (fresh Python + Qt state), so threads
    are sufficient for the dispatch layer.
    """
    global PDF_THREAD_POOL
    try:
        # 5 workers - threads are I/O-bound (waiting on subprocess)
        # Limit is primarily memory: each wkhtmltopdf subprocess uses ~100-200MB
        PDF_THREAD_POOL = ThreadPoolExecutor(max_workers=5)
        logging.info("PDF thread pool initialized with 5 workers")

        # Register cleanup function
        atexit.register(cleanup_pdf_pool)
    except Exception as e:
        logging.error(f"Failed to initialize PDF thread pool: {e}")
        PDF_THREAD_POOL = None


def cleanup_pdf_pool():
    """Clean up the thread pool on app shutdown."""
    global PDF_THREAD_POOL
    if PDF_THREAD_POOL:
        logging.info("Shutting down PDF thread pool")
        PDF_THREAD_POOL.shutdown(wait=True)
        PDF_THREAD_POOL = None


# Resume Generation Helper Functions
# These functions support both HTML and LaTeX template generation
def get_social_media_handle(url, platform="linkedin"):
    """
    Extract social media handle from URL.

    Args:
        url (str): The social media URL.
        platform (str): The platform type (linkedin, github, twitter, etc.)

    Returns:
        str: The social media handle.
    """
    if not url:
        return ""

    # Remove any trailing slashes
    url = url.rstrip("/")

    # Platform-specific handle extraction
    if platform == "stackoverflow":
        # Extract username from stackoverflow.com/users/123456/username
        match = re.search(r"/users/\d+/([\w\-]+)", url)
        return match.group(1) if match else url.split("/")[-1]

    elif platform == "medium":
        # Extract @username from medium.com/@username
        handle = url.split("/")[-1]
        return handle if handle.startswith("@") else f"@{handle}"

    elif platform == "twitter":
        # Extract @username from twitter.com/username or x.com/username
        handle = url.split("/")[-1]
        return f"@{handle}"

    # Default: return last part of URL
    return url.split("/")[-1]


def migrate_linkedin_to_social_links(contact_info):
    """
    Migrate old 'linkedin' field to new 'social_links' array format.

    Args:
        contact_info (dict): Contact information dictionary

    Returns:
        dict: Updated contact_info with social_links array
    """
    # If already has social_links, no migration needed
    if contact_info.get("social_links"):
        return contact_info

    # Check if old linkedin field exists
    linkedin_url = contact_info.get("linkedin", "")
    if linkedin_url and linkedin_url.strip():
        # Create social_links array with migrated LinkedIn
        contact_info["social_links"] = [
            {
                "platform": "linkedin",
                "url": linkedin_url,
                "display_text": contact_info.get("linkedin_display", ""),
            }
        ]
        app.logger.info("Migrated old 'linkedin' field to 'social_links' array")
    else:
        # Initialize empty social_links array
        contact_info["social_links"] = []

    return contact_info


def generate_linkedin_display_text(linkedin_url, contact_name=None):
    """
    Generates smart display text for a LinkedIn profile with quality analysis.

    Args:
        linkedin_url (str): The full LinkedIn URL.
        contact_name (str): The user's full name for fallback generation.

    Returns:
        str: A clean, professional display text for the resume.

    Examples:
        - "linkedin.com/in/john-fitzgerald-doe" -> "John Fitzgerald Doe"
        - "linkedin.com/in/jane-doe-a1b2c3d4" with name "Jane Doe" -> "Jane Doe"
        - "linkedin.com/in/badhandle12345" without a name -> "LinkedIn Profile"
    """
    # First, validate that this is actually a LinkedIn URL
    if not linkedin_url or "linkedin" not in linkedin_url.lower():
        return "LinkedIn Profile"

    raw_handle = get_social_media_handle(linkedin_url)

    # If there's no handle, we can't do much.
    if not raw_handle:
        return "LinkedIn Profile"

    # --- Nested helper function for analysis ---
    def is_clean_handle(handle):
        """Determines if a LinkedIn handle is clean and professional."""
        # Rule 1: Too long
        if len(handle) > 50:
            return False

        # Rule 2: Too many hyphens
        if handle.count("-") > 1:
            return False

        # Rule 3: Long sequences of numbers (e.g., ...1998)
        if re.search(r"\d{4,}", handle):
            return False

        # Rule 4: Common random suffixes (e.g., ...-a1b2c3d4)
        if re.search(r"-[a-z0-9]{8,}", handle.lower()):
            return False

        return True

    # --- Main logic ---
    if is_clean_handle(raw_handle):
        # Format the clean handle into a readable name
        parts = raw_handle.replace("_", "-").split("-")
        return " ".join(part.capitalize() for part in parts if part)
    else:
        # If the handle is messy, use the contact name if available
        if contact_name:
            return contact_name.strip()

        # Final fallback if handle is messy and no name is provided
        return "LinkedIn Profile"


def _escape_latex(text):
    r"""Escapes special LaTeX characters in a string to prevent compilation errors.

    Note: Does NOT escape characters used in markdown syntax (~, *, _, +) because
    they are converted to LaTeX commands by the markdown filters before rendering.
    The markdown_formatting filter converts:
      ~~text~~ → \sout{text}
      **text** → \textbf{text}
      *text* → \textit{text}
      __text__ → \textbf{text}
      _text_ → \textit{text}
      ++text++ → \underline{text}
    """
    if not isinstance(text, str):
        return text
    # Stored text may carry HTML entities (&amp;) from the editor; decode them first
    text = decode_entities(text)

    pattern = re.compile("|".join(map(re.escape, LATEX_SPECIAL_CHARS)))
    escaped_text = pattern.sub(lambda match: LATEX_SPECIAL_CHARS[match.group(0)], text)
    return escaped_text


def normalize_sections(data):
    """
    Add type attributes to sections for backward compatibility.

    Converts old name-based format to new type-based format:
    - Sections named "Experience" (case-insensitive) get type="experience"
    - Sections named "Education" (case-insensitive) get type="education"

    This allows old YAML files to work without modification while supporting
    multiple experience/education sections with custom names.
    """
    if "sections" not in data:
        return data

    for section in data["sections"] or []:
        # Skip if section already has a type attribute
        if "type" in section and section["type"]:
            continue

        # Check section name and add appropriate type
        section_name_lower = str(section.get("name") or "").lower()

        if section_name_lower == "experience":
            section["type"] = "experience"
            logging.debug(
                f"Normalized section '{section.get('name')}' to type='experience'"
            )
        elif section_name_lower == "education":
            section["type"] = "education"
            logging.debug(
                f"Normalized section '{section.get('name')}' to type='education'"
            )

    return data


_MARKDOWN_LINK_PATTERN = r"\[([^\]]+)\]\(([^\)]+)\)"


def _convert_markdown_links(text, replacement):
    """Apply markdown link conversion using the given replacement template."""
    if not text or not isinstance(text, str):
        return text
    return re.sub(_MARKDOWN_LINK_PATTERN, replacement, text)


def convert_markdown_links_to_html(text):
    """Convert Markdown-style links [text](url) to HTML <a> tags."""
    return _convert_markdown_links(text, r'<a href="\2">\1</a>')


def convert_markdown_links_to_latex(text):
    r"""Convert Markdown-style links [text](url) to LaTeX \href{url}{text} commands."""
    return _convert_markdown_links(
        text, lambda m: rf"\href{{{latex_link_target(m.group(2))}}}{{{m.group(1)}}}"
    )


# Markdown formatting rules: (pattern, html_replacement, latex_replacement)
# Order matters — double-char patterns (**,__,~~,++) must precede single-char (*,_).
_MARKDOWN_FORMATTING_RULES = [
    (r"\*\*(.+?)\*\*", r"<strong>\1</strong>", r"\\textbf{\1}"),
    (BOLD_UNDERSCORE, r"<strong>\1</strong>", r"\\textbf{\1}"),
    (r"\*(.+?)\*", r"<em>\1</em>", r"\\textit{\1}"),
    (ITALIC_UNDERSCORE, r"<em>\1</em>", r"\\textit{\1}"),
    (r"~~(.+?)~~", r"<s>\1</s>", r"\\sout{\1}"),
    (UNDERLINE, r"<u>\1</u>", r"\\underline{\1}"),
]


def _apply_markdown_formatting(text, rule_index):
    """Apply markdown formatting rules using the given rule column index (1=HTML, 2=LaTeX)."""
    if not text or not isinstance(text, str):
        return text

    def apply_rules(value):
        for pattern, *replacements in _MARKDOWN_FORMATTING_RULES:
            value = re.sub(pattern, replacements[rule_index - 1], value)
        return value

    return outside_link_targets(r'href="[^"]*"|\\href\{[^}]*\}', text, apply_rules)


def convert_markdown_formatting_to_html(text):
    """Convert Markdown-style formatting (**bold**, *italic*, ~~strike~~, ++underline++) to HTML tags."""
    return _apply_markdown_formatting(text, 1)


def convert_markdown_formatting_to_latex(text):
    r"""Convert Markdown-style formatting to LaTeX commands (\textbf, \textit, \sout, \underline)."""
    text = _apply_markdown_formatting(text, 2)
    text = _escape_remaining_latex_chars(text)
    return text


def _escape_remaining_latex_chars(text):
    r"""Escapes markdown characters that weren't consumed by markdown conversion.

    After markdown patterns like _italic_ and ~~strikethrough~~ are converted to
    LaTeX commands, any remaining underscores or tildes in the text are "stray"
    characters that need to be escaped to prevent LaTeX errors.

    For example:
    - 'AWS_Lambda' has underscores that don't form a valid italic pattern
    - '~500 users' has a tilde that doesn't form a strikethrough pattern

    Without escaping, these would cause LaTeX to enter math mode (for _) or
    produce unwanted spacing (for ~), potentially causing errors like:
    "Command \end{itemize} invalid in math mode"

    Args:
        text: String that has already had markdown patterns converted

    Returns:
        String with stray underscores and tildes properly escaped for LaTeX
    """
    if not isinstance(text, str):
        return text

    # Escape underscores NOT already escaped (negative lookbehind for backslash)
    text = re.sub(r"(?<!\\)_", r"\\_", text)

    # Escape tildes NOT already escaped. A link address keeps its own.
    text = outside_link_targets(
        r"\\href\{[^}]*\}",
        text,
        lambda value: re.sub(r"(?<!\\)~", r"\\textasciitilde{}", value),
    )

    return text


_SUPPORTED_SECTION_TYPES = {
    "text",
    "bulleted-list",
    "inline-list",
    "icon-list",
    "dynamic-column-list",
    "experience",
    "education",
}


def _normalize_section_type(value):
    """Return the lowercase section type if supported, else empty string."""
    value = value.strip().lower() if isinstance(value, str) else ""
    return value if value in _SUPPORTED_SECTION_TYPES else ""


def _prepare_latex_data(data):
    """Recursively applies LaTeX escaping to all string values in the data dictionary."""
    logging.info(
        "Preparing data for LaTeX rendering, applying escaping and deriving fields."
    )

    prepared_data = copy.deepcopy(data)
    prepared_data["sections"] = drop_empty_sections(prepared_data.get("sections"))

    def apply_escaping_recursive(item, current_key=None):
        if isinstance(item, str):
            if current_key == "type":
                return _normalize_section_type(item)
            return _escape_latex(item)
        elif isinstance(item, dict):
            return {k: apply_escaping_recursive(v, k) for k, v in item.items()}
        elif isinstance(item, list):
            return [apply_escaping_recursive(elem) for elem in item]
        else:
            return item

    prepared_data = apply_escaping_recursive(prepared_data)
    # Sections only: contact fields feed \href/mailto arguments, which must stay intact
    prepared_data["sections"] = break_long_tokens(prepared_data["sections"])

    contact_info = prepared_data.get("contact_info", {})
    if contact_info:
        contact_info = _process_social_links(contact_info)
    prepared_data["contact_info"] = contact_info
    return prepared_data


def _process_social_links(contact_info):
    """Process social_links in contact_info: normalize URLs, extract handles, generate display text."""
    contact_info = migrate_linkedin_to_social_links(contact_info)

    social_links = contact_info.get("social_links", [])
    for link in social_links:
        platform = link.get("platform", "")
        url = link.get("url", "")

        if not url or not url.strip():
            continue

        if not url.startswith("https://") and not url.startswith("http://"):
            url = "https://" + url
            link["url"] = url

        link["handle"] = get_social_media_handle(url, platform)

        if not link.get("display_text") or not link.get("display_text").strip():
            if platform == "linkedin":
                link["display_text"] = generate_linkedin_display_text(
                    url, contact_info.get("name", "")
                )
            elif platform in ("github", "twitter"):
                link["display_text"] = link["handle"]
            elif platform == "website":
                try:
                    parsed = urlparse(url)
                    link["display_text"] = (
                        parsed.hostname.replace("www.", "")
                        if parsed.hostname
                        else "Website"
                    )
                except Exception:
                    link["display_text"] = "Website"
            else:
                link["display_text"] = link["handle"] or platform.capitalize()

            logging.info(f"Generated {platform} display text: {link['display_text']}")

    contact_info["social_links"] = social_links

    # Maintain backward compatibility: keep linkedin fields for old templates
    linkedin_link = next(
        (link for link in social_links if link.get("platform") == "linkedin"), None
    )
    if linkedin_link:
        contact_info["linkedin"] = linkedin_link.get("url", "")
        contact_info["linkedin_handle"] = linkedin_link.get("handle", "")
        contact_info["linkedin_display"] = linkedin_link.get("display_text", "")
    else:
        contact_info["linkedin"] = ""
        contact_info["linkedin_handle"] = ""
        contact_info["linkedin_display"] = ""

    return contact_info


# --- Typst engine (LaTeX and HTML are the rollbacks and fallbacks) ---
_MD_OPEN = {"b": "", "i": "", "s": "", "u": ""}
_MD_CLOSE = {k: chr(ord(v) + 0x10) for k, v in _MD_OPEN.items()}
_MD_LINK = ("", "", "")  # start, url|text sep, end
_MD_RULE_STYLE = ["b", "b", "i", "i", "s", "u"]  # parallel to _MARKDOWN_FORMATTING_RULES
# hide markdown chars inside URLs from the formatting regexes (a_b_c must not become italic)
_MD_URL_HIDE = str.maketrans("*_~+", "")
_MD_URL_SHOW = str.maketrans("", "*_~+")
_TYPST_FONT = {"classic": "New Computer Modern", "modern": "DejaVu Sans"}


def _markdown_to_runs(text):
    """Same regexes as the HTML/LaTeX paths, emitted as styled runs for Typst."""
    text = re.sub("[-]", "", str(text))

    def mark_link(m):
        url = link_target(m[2])
        return f"{_MD_LINK[0]}{url.translate(_MD_URL_HIDE)}{_MD_LINK[1]}{m[1]}{_MD_LINK[2]}" if url else m[1]

    text = re.sub(_MARKDOWN_LINK_PATTERN, mark_link, text)
    for (pattern, *_), style in zip(_MARKDOWN_FORMATTING_RULES, _MD_RULE_STYLE):
        text = re.sub(pattern, lambda m, s=style: _MD_OPEN[s] + m[1] + _MD_CLOSE[s], text)
    runs, buf, state, href, in_url = [], "", dict.fromkeys("bisu", False), None, False

    def flush():
        nonlocal buf
        if buf:
            runs.append({"t": buf, **state, "l": href})
        buf = ""

    for ch in text:
        style = next((k for k, v in _MD_OPEN.items() if v == ch), None) or next((k for k, v in _MD_CLOSE.items() if v == ch), None)
        if in_url:
            if ch == _MD_LINK[1]:
                in_url = False
            elif not style:
                href += ch.translate(_MD_URL_SHOW)
        elif style:
            flush()
            state[style] = ch == _MD_OPEN[style]
        elif ch == _MD_LINK[0]:
            flush()
            href, in_url = "", True
        elif ch == _MD_LINK[2]:
            flush()
            href = None
        else:
            buf += ch
    flush()
    return runs


def _to_runs(item):
    if isinstance(item, dict):
        return {k: _to_runs(v) for k, v in item.items()}
    if isinstance(item, list):
        return [_to_runs(v) for v in item]
    return item if item is None else _markdown_to_runs(item)


@lru_cache(maxsize=None)
def _typst_fonts(template_name):
    import typst

    fonts_dir = PROJECT_ROOT / "templates" / template_name / "fonts"
    return typst.Fonts(include_system_fonts=False, font_paths=[fonts_dir] if fonts_dir.exists() else [])


def _typst_compile(files, template_name, root=None, format="pdf"):
    import typst

    return typst.compile(files, root=root, format=format, font_paths=_typst_fonts(template_name), ignore_system_fonts=True)


def _undrawable_chars(text, template_name="classic"):
    """Regex class of the characters in ``text`` no embedded font has a glyph for.

    Typst prints those as empty boxes; the template blanks them. Found by drawing each one
    on its own SVG page and comparing its glyph with that of an unassigned code point.
    """
    chars = sorted({c for c in text if ord(c) > 127})
    if chars:
        probe = f'#set text(font: "{_TYPST_FONT[template_name]}")\n' + "#pagebreak()\n".join(
            f'#"\\u{{{ord(c):x}}}"' for c in ["\u0378", *chars]
        )
        pages = _typst_compile({"main.typ": probe.encode()}, template_name, format="svg")
        glyphs = [re.search(rb'href="#(\w+)"', page) for page in pages]
        missing = [c for c, g in zip(chars, glyphs[1:]) if g and g[1] == glyphs[0][1]]
        if missing:
            return "[" + "".join(rf"\x{{{ord(c):x}}}" for c in missing) + "]"
    return r"[^\s\S]"  # matches nothing


@lru_cache(maxsize=256)
def _icon_for_pdf(image):
    """The icon's bytes, shrunk to what 20 CSS pixels need in print, or None if it is no image.

    Full-size logos took 90% of the build time and most of the PDF's size.
    """
    try:
        with Image.open(BytesIO(image)) as picture:
            picture = picture.convert("RGBA")
        picture.thumbnail((160, 160))
        out = BytesIO()
        picture.save(out, "PNG")
        return out.getvalue()
    except UnidentifiedImageError:
        pass  # maybe an SVG
    except Exception:
        return None
    try:  # one broken upload must not cost the user the whole PDF
        _typst_compile({"main.typ": b'#image(read("icon", encoding: none))', "icon": image}, "modern")
        return image
    except Exception:
        return None


def _add_icon(name, icons_dir, root):
    """Put an uploaded or default icon under the compile root. Its path there, or None if unusable."""
    path = _path_within(icons_dir, str(name)) if name and icons_dir else None
    if not path or not path.is_file():
        return None
    image = _icon_for_pdf(path.read_bytes())
    if not image:
        logging.warning("Skipping an unreadable icon")
        return None
    file = hashlib.sha256(image).hexdigest()
    (Path(root) / file).write_bytes(image)
    return f"/{file}"


def generate_typst_pdf(yaml_data, output_path, template_name="classic", icons_dir=None):
    with tempfile.TemporaryDirectory() as root:  # Typst can read files from here only
        pdf = _typst_pdf_bytes(yaml_data, template_name, icons_dir, root)
    Path(output_path).write_bytes(pdf)
    return str(output_path)


def _typst_pdf_bytes(yaml_data, template_name, icons_dir, root):
    from resume_generator import decode_resume_text

    data = decode_resume_text(copy.deepcopy(normalize_sections(yaml_data)))
    ci = _process_social_links(data.get("contact_info") or {})
    for s in ci.get("social_links", []):
        s["text"] = s.get("display_text") or s.get("handle") or s.get("platform")
    data["contact_info"] = ci
    data["sections"] = drop_empty_sections(data.get("sections"))
    template_dir = PROJECT_ROOT / "templates" / template_name
    files = {"main.typ": (template_dir / "resume.typ").read_bytes()}
    for svg in (template_dir / "icons").glob("*.svg"):
        files[f"icons/{svg.name}"] = svg.read_bytes()
    if template_name == "modern":
        icon = lru_cache(maxsize=None)(partial(_add_icon, icons_dir=icons_dir, root=root))
        data["icons"] = {name: icon(f"{name}.png") for name in ("location", "email", "phone")}
        for link in ci.get("social_links", []):
            link["icon"] = icon(f"{link.get('platform')}.png")
    for sec in data["sections"]:
        sec["name"] = str(sec.get("name") or "")
        sec["type"] = _normalize_section_type(sec.get("type"))
        content = sec["content"] if sec["type"] else []  # unknown type: heading only
        if sec["type"] == "experience":
            content = [
                {**job, "description": [job["description"]]}
                if isinstance(job.get("description"), str)
                else job
                for job in content
            ]
        sec["content"] = _to_runs(content)
        if sec["type"] == "dynamic-column-list":
            sec["columns"] = calculate_columns(len(content))
        if template_name == "modern" and sec["type"] in ("experience", "education", "icon-list"):
            for item, entry in zip(content, sec["content"]):
                if isinstance(item, dict):
                    entry["icon"] = icon(item.get("icon"))
    data["undrawable"] = _undrawable_chars(json.dumps(data, ensure_ascii=False, default=str), template_name)
    files["data.json"] = json.dumps(data, default=str).encode()
    t = time.perf_counter()
    pdf = _typst_compile(files, template_name, root)
    logging.info(f"typst compile {(time.perf_counter() - t) * 1000:.1f} ms")
    return pdf


def _try_typst_pdf(yaml_data, output_path, template_name, icons_dir, fallback):
    """The PDF path, or None after logging a failure."""
    try:
        return generate_typst_pdf(yaml_data, output_path, template_name, icons_dir)
    except (KeyboardInterrupt, SystemExit):
        raise
    except BaseException as e:  # a Rust panic is not an Exception
        # Type and code lines only: the message can quote resume text
        logging.error(
            "Typst failed, falling back to %s: %s\n%s",
            fallback,
            type(e).__name__,
            "".join(traceback.format_tb(e.__traceback__)),
        )


def generate_classic_pdf(yaml_data, icons_dir, output_path, template_name="classic"):
    """Typst. CLASSIC_ENGINE=latex rolls back, and LaTeX also covers a Typst failure."""
    if os.environ.get("CLASSIC_ENGINE") != "latex":
        if pdf := _try_typst_pdf(yaml_data, output_path, template_name, None, "LaTeX"):
            return pdf
    return generate_latex_pdf(yaml_data, icons_dir, output_path, template_name)


def generate_modern_pdf(yaml_data, yaml_path, icons_dir, output_path, session_id, template_name="modern"):
    """Typst. MODERN_ENGINE=html rolls back, and wkhtmltopdf also covers a Typst failure."""
    if os.environ.get("MODERN_ENGINE") != "html":
        if _try_typst_pdf(yaml_data, output_path, template_name, icons_dir, "HTML"):
            return
    _dispatch_html_pdf_generation(template_name, yaml_path, output_path, icons_dir, session_id)


def generate_latex_pdf(yaml_data, icons_dir, output_path, template_name="classic"):
    """
    Generate PDF from YAML data using LaTeX template and XeLaTeX compilation.
    Used for classic templates that require LaTeX formatting.
    """
    # Generate session ID for tracking this request
    session_id = str(uuid.uuid4())

    logging.info(f"Starting LaTeX PDF generation for template: {template_name}")

    try:
        # Normalize sections for backward compatibility
        yaml_data = normalize_sections(yaml_data)

        # Load and prepare data
        prepared_data = _prepare_latex_data(yaml_data)

        # Setup template directory and Jinja2 environment
        template_dir = PROJECT_ROOT / "templates" / template_name

        # Configure Jinja2 with LaTeX-compatible delimiters
        latex_env = Environment(
            loader=FileSystemLoader(template_dir),
            block_start_string="\\BLOCK{",
            block_end_string="}",
            variable_start_string="\\VAR{",
            variable_end_string="}",
            comment_start_string="\\#{",
            comment_end_string="}",
            line_statement_prefix="%%",
            line_comment_prefix="%#",
            trim_blocks=True,
            autoescape=False,
        )

        # Register custom filters for markdown links and formatting
        latex_env.filters["markdown_links"] = convert_markdown_links_to_latex
        latex_env.filters["markdown_formatting"] = convert_markdown_formatting_to_latex
        # Contact fields print as typed; a bare "_" would become a subscript
        latex_env.filters["stray_markdown"] = _escape_remaining_latex_chars
        latex_env.filters["link_target"] = latex_link_target

        # Render the LaTeX template
        template = latex_env.get_template("resume.tex")
        latex_content = template.render(**prepared_data)

        # Create unique temporary file for LaTeX using existing session_id
        temp_dir = Path(tempfile.gettempdir())
        temp_tex_file = temp_dir / f"resume_{session_id}.tex"
        temp_pdf_file = temp_dir / f"resume_{session_id}.pdf"

        # Write LaTeX content to temporary file
        with open(temp_tex_file, "w", encoding="utf-8") as f:
            f.write(latex_content)

        logging.debug(f"LaTeX content written to: {temp_tex_file}")

        # Compile LaTeX to PDF using xelatex
        compile_command = [
            "xelatex",
            "-no-shell-escape",
            "-interaction=nonstopmode",
            temp_tex_file.name,
        ]

        logging.debug(f"Running LaTeX compilation: {' '.join(compile_command)}")

        result = subprocess.run(
            compile_command,
            capture_output=True,
            text=True,
            cwd=str(temp_dir),
            env={**os.environ, "openin_any": "p"},
        )

        # Check if PDF was generated successfully (primary success indicator)
        if not temp_pdf_file.exists():
            logging.error("PDF file was not generated by LaTeX compilation")
            logging.error(f"LaTeX return code: {result.returncode}")
            logging.error(f"LaTeX stdout: {result.stdout}")
            logging.error(f"LaTeX stderr: {result.stderr}")
            raise Exception("PDF file was not generated")

        # Log warnings if present but don't fail if PDF exists
        if result.stderr:
            logging.warning(f"LaTeX compilation warnings: {result.stderr}")

        # Only fail on non-zero return code if PDF wasn't generated
        if result.returncode != 0:
            logging.warning(
                f"LaTeX compilation completed with warnings (return code {result.returncode})"
            )
            logging.warning(f"LaTeX stdout: {result.stdout}")

        # Copy the generated PDF to the output location
        shutil.copy2(temp_pdf_file, output_path)
        logging.info(f"PDF successfully generated at: {output_path}")

        # Clean up temporary files
        for pattern in [f"resume_{session_id}.*"]:
            for temp_file in temp_dir.glob(pattern):
                try:
                    temp_file.unlink()
                    logging.debug(f"Cleaned up temporary file: {temp_file}")
                except Exception as e:
                    logging.warning(f"Could not remove temporary file {temp_file}: {e}")

        return str(output_path)

    except Exception as e:
        # Complete error context for debugging - ONLY on actual errors
        logging.error(
            f"LaTeX PDF generation failed for template '{template_name}', Session: {session_id}"
        )
        logging.error(f"Error: {str(e)}")
        logging.error(f"YAML data for reproduction: {yaml_data}")
        raise e


def load_resume_data(yaml_file_path):
    """Load and validate resume data from YAML file."""
    with open(yaml_file_path, "r", encoding="utf-8") as file:
        data = fast_yaml_load(file)

    if not isinstance(data, dict):
        raise ValueError("Invalid YAML format: Root must be a dictionary")

    return data


@lru_cache(maxsize=32)
def _load_yaml_file_cached(yaml_path_str: str) -> dict:
    """Internal cached helper to load YAML files from disk."""
    with open(yaml_path_str, "r", encoding="utf-8") as file:
        data = fast_yaml_load(file)
    return data


def get_template_config(yaml_path) -> dict:
    """
    Load a static YAML template with caching to prevent redundant disk I/O and parsing.
    Returns a deepcopy to prevent 'cache poisoning' if the caller mutates the dictionary.
    """
    # Use string representation of path for caching
    data = _load_yaml_file_cached(str(yaml_path))
    return copy.deepcopy(data)


def calculate_columns(num_items, max_columns=4, min_items_per_column=2):
    """
    Dynamically calculate the number of columns and ensure minimum items per column.

    Args:
        num_items (int): The total number of items.
        max_columns (int): The maximum number of columns to allow.
        min_items_per_column (int): Minimum items per column to justify adding a new column.

    Returns:
        int: Calculated number of columns.
    """
    if max_columns < 1:
        raise ValueError("max_columns must be at least 1")

    if num_items <= min_items_per_column:
        return 1  # Single column if items are too few

    # Start with 2 columns and increase dynamically
    for cols in range(2, max_columns + 1):
        avg_items_per_col = num_items / cols
        if avg_items_per_col < min_items_per_column:
            return cols - 1

    return max_columns  # Default to max columns if all checks pass


def _path_within(base_dir, name):
    """Return base_dir/name if it resolves inside base_dir, else None."""
    base = Path(base_dir).resolve()
    path = Path(base_dir) / name
    try:
        target = path.resolve()
        target.relative_to(base)
    except ValueError:
        return None
    return None if target == base else path


def extract_icons_from_yaml(data):
    """
    Recursively extract all icon filenames referenced in YAML data.

    Args:
        data: YAML data structure (dict or list) to extract icon references from

    Returns:
        set: Set of unique icon filenames referenced in the data

    Example:
        >>> data = {"sections": [{"content": [{"icon": "company_google.png"}]}]}
        >>> extract_icons_from_yaml(data)
        {'company_google.png'}
    """
    icons = set()
    if isinstance(data, dict):
        for key, value in data.items():
            if key == "icon" and isinstance(value, str):
                # Frontend now sends clean filenames, but handle both cases
                clean_icon_name = (
                    value.replace("/icons/", "")
                    if value.startswith("/icons/")
                    else value
                )
                icons.add(clean_icon_name)
            else:
                icons.update(extract_icons_from_yaml(value))
    elif isinstance(data, list):
        for item in data:
            icons.update(extract_icons_from_yaml(item))
    return icons


# Supabase Storage Helper Functions
def upload_icon_to_storage(
    user_id, resume_id, filename, file_data, mime_type="image/png"
):
    """
    Upload icon file to Supabase Storage.

    Args:
        user_id (str): UUID of the user
        resume_id (str): UUID of the resume
        filename (str): Original filename
        file_data (bytes): File content
        mime_type (str): MIME type of the file

    Returns:
        tuple: (storage_path, storage_url)

    Raises:
        Exception: If upload fails
    """
    if supabase is None:
        raise Exception("Supabase client not initialized")

    # Generate unique path: {user_id}/{resume_id}/{filename}
    storage_path = f"{user_id}/{resume_id}/{filename}"

    try:
        # Upload to 'resume-icons' bucket
        supabase.storage.from_("resume-icons").upload(
            storage_path,
            file_data,
            file_options={"content-type": mime_type, "upsert": "true"},
        )

        # Get public URL
        storage_url = supabase.storage.from_("resume-icons").get_public_url(
            storage_path
        )

        logging.debug(f"Uploaded icon to storage: {storage_path}")
        return storage_path, storage_url

    except Exception as e:
        logging.error(f"Failed to upload icon to storage: {e}")
        raise


def check_resume_limit(user_id):
    """
    Check if user has reached the 5-resume limit.

    Args:
        user_id (str): UUID of the user

    Returns:
        tuple: (can_create: bool, current_count: int)
    """
    if supabase is None:
        raise Exception("Supabase client not initialized")

    try:
        # Query resumes table for non-deleted resumes
        result = (
            supabase.table("resumes")
            .select("id", count="exact")
            .eq("user_id", user_id)
            .is_("deleted_at", "null")
            .execute()
        )

        current_count = result.count if hasattr(result, "count") else len(result.data)
        can_create = current_count < 5

        logging.debug(f"User {user_id} has {current_count}/5 resumes")
        return can_create, current_count

    except Exception as e:
        logging.error(f"Failed to check resume limit: {e}")
        raise


def download_icon_from_storage(storage_path, dest_path, max_retries=2):
    """
    Download icon file from Supabase Storage to local filesystem with retries.

    Args:
        storage_path (str): Path in storage bucket
        dest_path (str): Local filesystem destination path
        max_retries (int): Number of retry attempts (default: 2)

    Returns:
        bool: True if successful, False otherwise
    """
    if supabase is None:
        logging.error("Supabase client not initialized")
        return False

    for attempt in range(max_retries + 1):
        try:
            # Download file from storage
            file_data = supabase.storage.from_("resume-icons").download(storage_path)

            # Write to destination
            with open(dest_path, "wb") as f:
                f.write(file_data)

            logging.debug(
                f"Downloaded icon from storage: {storage_path} -> {dest_path}"
            )
            return True
        except Exception as e:
            if attempt < max_retries:
                wait_time = 0.5 * (2**attempt)  # Exponential backoff: 0.5s, 1s
                logging.warning(
                    f"Icon download attempt {attempt + 1} failed for {storage_path}, retrying in {wait_time}s: {e}"
                )
                time.sleep(wait_time)
            else:
                logging.error(
                    f"Failed to download icon {storage_path} after {max_retries + 1} attempts: {e}"
                )
                return False

    return False


def generate_thumbnail_from_pdf(pdf_path, user_id, resume_id):
    """
    Convert first page of PDF to PNG thumbnail and upload to Supabase.

    Args:
        pdf_path (str): Path to the generated PDF file
        user_id (str): UUID of the user
        resume_id (str): UUID of the resume

    Returns:
        str: Public URL of the uploaded thumbnail, or None if generation fails
    """
    if supabase is None:
        logging.warning(
            "Supabase client not initialized - skipping thumbnail generation"
        )
        return None

    try:
        import tempfile

        from pdf2image import convert_from_path
        from PIL import Image

        # Convert first page of PDF to image at 150 DPI
        logging.debug(f"Converting PDF to thumbnail: {pdf_path}")
        images = convert_from_path(pdf_path, first_page=1, last_page=1, dpi=150)

        if not images:
            logging.error("No images generated from PDF")
            return None

        # Get the first (and only) page
        page_image = images[0]

        # Resize to thumbnail size (width=400px, maintain aspect ratio)
        # A4 aspect ratio is approximately 1:1.414
        target_width = 400
        aspect_ratio = page_image.height / page_image.width
        target_height = int(target_width * aspect_ratio)

        thumbnail = page_image.resize(
            (target_width, target_height), Image.Resampling.LANCZOS
        )

        # Save to temporary file
        with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tmp_file:
            thumbnail.save(tmp_file.name, "PNG", optimize=True, quality=85)
            tmp_path = tmp_file.name

        try:
            # Read the thumbnail data
            with open(tmp_path, "rb") as f:
                thumbnail_data = f.read()

            # Upload to Supabase Storage: resume-thumbnails/{user_id}/{resume_id}/thumbnail.png
            storage_path = f"{user_id}/{resume_id}/thumbnail.png"

            logging.debug(f"Uploading thumbnail to storage: {storage_path}")
            supabase.storage.from_("resume-thumbnails").upload(
                storage_path,
                thumbnail_data,
                file_options={
                    "content-type": "image/png",
                    "upsert": "true",
                    "cacheControl": "public, max-age=31536000, immutable",
                },
            )

            # Get public URL and add cache-busting timestamp
            thumbnail_url = supabase.storage.from_("resume-thumbnails").get_public_url(
                storage_path
            )

            # Add cache-busting parameter to force browser to fetch new thumbnails
            timestamp = int(time.time() * 1000)  # Unix timestamp in milliseconds
            url_parts = list(urlparse(thumbnail_url))
            query = parse_qs(url_parts[4])
            query["v"] = [str(timestamp)]
            url_parts[4] = urlencode(query, doseq=True)
            thumbnail_url = urlunparse(url_parts)

            logging.info(
                f"Successfully generated and uploaded thumbnail: {storage_path}"
            )
            return thumbnail_url

        finally:
            # Clean up temporary file
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)

    except ImportError as e:
        logging.error(f"Missing dependencies for thumbnail generation: {e}")
        logging.error("Install with: pip install pdf2image Pillow")
        return None
    except Exception as e:
        logging.error(f"Failed to generate thumbnail from PDF: {e}")
        logging.error(f"PDF path: {pdf_path}")
        return None


# Initialize Supabase client
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_SECRET_KEY = os.getenv(
    "SUPABASE_SECRET_KEY"
)  # Use secret key for admin operations

if not SUPABASE_URL or not SUPABASE_SECRET_KEY:
    logging.warning(
        "Supabase credentials not found. Resume storage features will be disabled."
    )
    supabase: Client = None
else:
    supabase: Client = create_client(SUPABASE_URL, SUPABASE_SECRET_KEY)
    logging.info("Supabase client initialized successfully")

# Maximum number of concurrent threads for copying icons during resume duplication
MAX_ICON_COPY_WORKERS = 10

# Development mode: Don't serve React from root to avoid route conflicts
# Production mode: Serve React build (static_url_path="/_s" to avoid catching SPA routes)
FLASK_ENV = os.getenv("FLASK_ENV", "development")
if FLASK_ENV == "production":
    # Production: Flask serves React static files from root
    app = Flask(__name__, static_folder="static", static_url_path="/_s")
else:
    # Development: Vite dev server handles React, Flask only handles API
    app = Flask(__name__, static_folder="static", static_url_path="/static")

app.wsgi_app = ProxyFix(app.wsgi_app, x_proto=1, x_host=1)
Compress(app)

# CORS configuration: Restrict origins for security
# Flask serves React static files from same container, so same-origin by default
# But we still configure CORS for dev environments and explicit domain control
ALLOWED_ORIGINS = os.getenv(
    "ALLOWED_ORIGINS",
    "http://localhost:3000,http://localhost:5000,http://localhost:5173,https://easyfreeresume.com",
).split(",")

CORS(
    app,
    resources={
        r"/api/*": {
            "origins": ALLOWED_ORIGINS,
            "methods": ["GET", "POST", "PUT", "PATCH", "DELETE"],
            "allow_headers": ["Content-Type", "Authorization"],
            "supports_credentials": True,
        }
    },
)

app.config["MAX_CONTENT_LENGTH"] = 16 * 1024 * 1024  # 16 MB


@app.route("/health", methods=["GET"])
def health():
    """Liveness check for docker-compose healthcheck and CI smoke tests."""
    return jsonify(status="ok"), 200


# =============================================================================
# Jobs pSEO Renderer — initialized once at startup
# =============================================================================
_pseo_renderer = None


def _get_pseo_renderer():
    """Lazy-init the pSEO renderer on first use.

    Off unless JOBS_PSEO_ENABLED is true, even with Adzuna credentials set
    (ADR-0001). When off, /jobs* crawlers get the SPA shell and the jobs
    sitemap 404s.
    """
    global _pseo_renderer
    if os.getenv("JOBS_PSEO_ENABLED", "").strip().lower() not in ("1", "true", "yes"):
        return None
    if _pseo_renderer is not None:
        return _pseo_renderer

    adzuna_id = os.getenv("ADZUNA_APP_ID")
    adzuna_key = os.getenv("ADZUNA_APP_KEY")
    if not adzuna_id or not adzuna_key:
        logging.warning("pSEO disabled: Adzuna credentials not configured")
        return None

    matrix_path = os.path.join(os.path.dirname(__file__), "jobs_matrix.json")
    if not os.path.isfile(matrix_path):
        logging.warning("pSEO disabled: jobs_matrix.json not found")
        return None

    with open(matrix_path, "r", encoding="utf-8") as f:
        matrix = json.load(f)

    vite_manifest = load_vite_manifest(app.static_folder) if app.static_folder else {}

    _pseo_renderer = PseoRenderer(
        matrix=matrix,
        adzuna_app_id=adzuna_id,
        adzuna_app_key=adzuna_key,
        cache_dir=os.path.join(os.path.dirname(__file__), "cache", "jobs"),
        vite_manifest=vite_manifest,
        supabase=supabase,
    )
    logging.info(
        f"pSEO renderer initialized: {matrix['meta']['total_roles']} roles × {matrix['meta']['total_locations']} locations"
    )
    return _pseo_renderer


# Host canonicalization: www -> apex (SEO)
CANONICAL_HOST = "easyfreeresume.com"
WWW_HOST = f"www.{CANONICAL_HOST}"
assert not CANONICAL_HOST.startswith("www."), "CANONICAL_HOST must be apex (no www.)"


@app.before_request
def canonicalize_host():
    """Redirect www to apex domain for SEO consolidation."""
    host = (request.host or "").split(":")[0].lower()  # strip port
    if host == WWW_HOST:
        # Preserve path and query string
        target_url = f"https://{CANONICAL_HOST}{request.full_path}".rstrip("?")
        return redirect(target_url, code=301)
    return None


@app.after_request
def noindex_non_prod_hosts(resp):
    """Keep dev/run.app/localhost out of the index. Host-based, not FLASK_ENV:
    DEV also runs as production. Not robots.txt: a crawl block hides the noindex."""
    host = (request.host or "").split(":")[0].lower()
    if host not in (CANONICAL_HOST, WWW_HOST):
        resp.headers["X-Robots-Tag"] = "noindex, nofollow"
    return resp


# Initialize PDF process pool on app startup
initialize_pdf_pool()

# Define paths for the project
PROJECT_ROOT = Path(__file__).parent.resolve()
ICONS_DIR = PROJECT_ROOT / "icons"
TEMPLATES_DIR = PROJECT_ROOT / "samples" / "modern"
OUTPUT_DIR = PROJECT_ROOT / "output"
os.makedirs(ICONS_DIR, exist_ok=True)
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Template file mapping
TEMPLATE_FILE_MAP = {
    "modern": TEMPLATES_DIR / "john_doe.yml",  # Alias for job example pages
    "modern-no-icons": TEMPLATES_DIR / "john_doe_no_icon.yml",
    "modern-with-icons": TEMPLATES_DIR / "john_doe.yml",
    "classic-alex-rivera": PROJECT_ROOT
    / "samples"
    / "classic"
    / "alex_rivera_data.yml",
    "classic-jane-doe": PROJECT_ROOT / "samples" / "classic" / "jane_doe.yml",
}

# Template ID to directory mapping
# Maps UI template IDs to actual template directory names
TEMPLATE_DIR_MAP = {
    "modern-with-icons": "modern",  # HTML template - icons supported
    "modern-no-icons": "modern",  # HTML template - no icons
    "modern": "modern",  # Default HTML template
    "classic": "classic",  # LaTeX template (generic)
    "classic-alex-rivera": "classic",  # LaTeX template (data analytics)
    "classic-jane-doe": "classic",  # LaTeX template (marketing)
}


# Authentication Middleware
def require_auth(f):
    """
    Decorator to require authentication and extract user_id from Supabase JWT.

    Usage:
        @app.route('/api/protected-endpoint')
        @require_auth
        def protected_endpoint():
            user_id = request.user_id
            user = request.user
            ...
    """

    @wraps(f)
    def decorated_function(*args, **kwargs):
        if supabase is None:
            return (
                jsonify({"success": False, "error": "Resume storage not configured"}),
                503,
            )

        auth_header = request.headers.get("Authorization")
        if not auth_header or not auth_header.startswith("Bearer "):
            logging.warning(
                f"Auth missing | endpoint={request.path} | method={request.method} | "
                f"ip={request.remote_addr}"
            )
            return (
                jsonify(
                    {
                        "success": False,
                        "error": "Unauthorized - Missing or invalid Authorization header",
                    }
                ),
                401,
            )

        token = auth_header.replace("Bearer ", "")

        # NEW: Retry get_user once on connection errors (2 total attempts, 0.5s delay)
        # Supabase has no built-in retry; this protects all 13 auth'd endpoints at the gateway.
        # Does NOT retry expired/invalid tokens — only transient connection failures.
        max_auth_attempts = 2
        last_auth_exception = None
        for auth_attempt in range(max_auth_attempts):
            try:
                # Verify JWT and extract user
                user_response = supabase.auth.get_user(token)
                request.user_id = user_response.user.id
                request.user = user_response.user
                return f(*args, **kwargs)
            except Exception as e:
                error_msg = str(e)

                if (
                    is_transient_error(error_msg)
                    and auth_attempt < max_auth_attempts - 1
                ):
                    logging.warning(
                        f"Auth retry {auth_attempt + 1}/{max_auth_attempts - 1} | "
                        f"endpoint={request.path} | error={error_msg}"
                    )
                    last_auth_exception = e
                    time.sleep(0.5)
                    continue

                # Not retryable or final attempt — fall through to error handling
                last_auth_exception = e
                break

        # Enhanced logging with context for debugging auth issues
        error_msg = str(last_auth_exception)

        # Upstream flake, not a bad token: 401 would make the client sign out,
        # wiping an anonymous user's session and orphaning their resumes.
        if is_transient_error(error_msg):
            logging.error(
                f"Auth upstream unavailable: {error_msg} | endpoint={request.path} | "
                f"method={request.method}"
            )
            return (
                jsonify(
                    {
                        "success": False,
                        "error": "Service temporarily unavailable, please retry",
                    }
                ),
                503,
            )
        is_expired = "expired" in error_msg.lower()
        user_agent = request.headers.get("User-Agent", "unknown")[:50]

        # Use WARNING for expired tokens (expected during proactive refresh race conditions)
        # Use ERROR for other auth failures (unexpected issues)
        if is_expired:
            logging.warning(
                f"Expired token | endpoint={request.path} | method={request.method} | "
                f"user_agent={user_agent} | ip={request.remote_addr}"
            )
        else:
            logging.error(
                f"Auth error: {error_msg} | endpoint={request.path} | method={request.method} | "
                f"user_agent={user_agent} | ip={request.remote_addr}"
            )
        return jsonify({"success": False, "error": "Invalid or expired token"}), 401

    return decorated_function


# 301 Redirects for SEO consolidation
@app.route("/ats-friendly-resume-templates-free")
def redirect_ats_templates_free():
    """Redirect old ATS template URL to hub"""
    return redirect("/ats-resume-templates", code=301)


@app.route("/free-ats-friendly-resume-template")
def redirect_free_ats_template():
    """Redirect old ATS template URL to specific template"""
    return redirect("/templates/ats-friendly", code=301)


@app.route("/best-resume-builder-reddit")
def redirect_reddit_builder():
    """Redirect old Reddit URL to new canonical URL"""
    return redirect("/best-free-resume-builder-reddit", code=301)


@app.route("/blog/customer-service-resume-keywords")
def redirect_customer_service_keywords():
    """Redirect blog version to root SEO page"""
    return redirect("/resume-keywords", code=301)


@app.route("/blog/software-engineer-resume-keywords")
def redirect_software_engineer_keywords():
    """Redirect blog version to root SEO page to fix keyword cannibalization"""
    return redirect("/resume-keywords", code=301)


@app.route("/blog/resume-keywords-by-industry")
def redirect_resume_keywords_by_industry():
    """Redirect unindexed title-collision post to the canonical survivor"""
    return redirect("/resume-keywords", code=301)


@app.route("/editor")
def redirect_editor():
    """Redirect bare /editor (soft 404) to templates page"""
    return redirect("/templates", code=301)


@app.route("/blog/chatgpt-resume-prompts")
def gone_chatgpt_prompts():
    if FLASK_ENV == "production" and app.static_folder:
        return send_from_directory(app.static_folder, "index.html"), 410
    return "", 410


@app.route("/blog/grok-resume-prompts")
def gone_grok_prompts():
    if FLASK_ENV == "production" and app.static_folder:
        return send_from_directory(app.static_folder, "index.html"), 410
    return "", 410


@app.route("/blog/copilot-resume-prompts")
def gone_copilot_prompts():
    if FLASK_ENV == "production" and app.static_folder:
        return send_from_directory(app.static_folder, "index.html"), 410
    return "", 410


@app.route("/blog/deepseek-resume-prompts")
def gone_deepseek_prompts():
    if FLASK_ENV == "production" and app.static_folder:
        return send_from_directory(app.static_folder, "index.html"), 410
    return "", 410


@app.route("/blog/how-to-use-resume-keywords-to-beat-ats")
def redirect_keywords_beat_ats():
    """Redirect old blog URL to current version"""
    return redirect("/resume-keywords", code=301)


@app.route("/blog/how-to-list-skills-on-resume")
def redirect_list_skills_on_resume():
    """Redirect old blog URL to current version"""
    return redirect("/blog/how-to-write-a-resume-guide", code=301)


@app.route("/blog/zety-vs-easy-free-resume")
def redirect_zety_comparison():
    """Redirect old Zety comparison URL to new canonical URL"""
    return redirect("/easyfreeresume-vs-zety", code=301)


@app.route("/blog/career-change-resume")
def redirect_career_change_resume():
    """Redirect old blog URL to the general resume guide"""
    return redirect("/blog/how-to-write-a-resume-guide", code=301)


@app.route("/privacy")
def redirect_privacy():
    """Redirect old /privacy to canonical /privacy-policy"""
    return redirect("/privacy-policy", code=301)


@app.route("/terms")
def redirect_terms():
    """Redirect old /terms to canonical /terms-of-service"""
    return redirect("/terms-of-service", code=301)


# Valid SPA route prefixes — must match React Router routes in App.tsx
VALID_SPA_ROUTES = {
    "",  # root
    "actual-free-resume-builder",
    "free-resume-builder-no-sign-up",
    "templates",
    "ats-resume-templates",
    "resume-keywords",
    "best-free-resume-builder-reddit",
    "free-cv-builder-no-sign-up",
    "cv-templates",
    "examples",
    "editor",
    "my-resumes",
    "auth",
    "blog",
    "about",
    "contact",
    "privacy-policy",
    "terms-of-service",
    "error",
    "jobs",
    "free-resume-builder-download",
    "free-resume-builder-no-payment",
    "ai-resume-builder-free",
    "zety-free-alternative",
    "easyfreeresume-vs-zety",
    "easyfreeresume-vs-indeed-resume-builder",
    "resume-keyword-scanner",
    "free-resume-builder-for-students",
    "free-resume-builder-for-veterans",
    "free-resume-builder-for-it-professionals",
    "free-resume-builder-for-nurses",
}

# Bot user-agent patterns for prerendered HTML serving
# When a bot requests a page, serve the prerendered HTML if available
BOT_USER_AGENTS = re.compile(
    r"googlebot|bingbot|yandexbot|duckduckbot|baiduspider|"
    r"slurp|facebot|facebookexternalhit|ia_archiver|semrushbot|ahrefsbot|"
    r"gptbot|claude-web|claudebot|oai-searchbot|perplexitybot|amazonbot|bytespider|ccbot|"
    r"chatgpt-user|claude-user|claude-searchbot|perplexity-user|googleagent-urlcontext|"
    r"google-extended|applebot|"
    r"twitterbot|linkedinbot|whatsapp|telegrambot|slackbot",
    re.IGNORECASE,
)

# Prerendered HTML directory (populated by scripts/prerender.ts)
PRERENDER_DIR = os.path.join(app.static_folder, "prerendered")

# Routes deindexed via HTTP header (X-Robots-Tag). Used for thin/consolidated
# pages we keep live for users but want out of the index. This is more robust
# than a client-side <meta robots> alone: it reaches non-JS-rendering crawlers
# and is served whether the route is prerendered or falls back to the SPA shell.
# Path form is slash-stripped, matching `path.strip("/")` in serve().
NOINDEX_ROUTES = {
    "blog/ai-cover-letter-prompts",
    # Recovery prune 2026-12 (seo-tracking/prune-2026-12.md): live, out of the index
    "blog/cover-letter-guide",
    "blog/remote-work-resume",
    "blog/tech-resume-guide",
}
# Every /examples/<role> and /resume-keywords/<role> page is noindexed but stays
# live (hubs link to them); the /examples and /resume-keywords hubs stay indexable.
NOINDEX_PREFIXES = ("examples/", "resume-keywords/")

# Recovery prune 2026-12: thin/duplicate URLs 301'd into a relevant kept page.
# Exact slash-stripped paths. Targets must be KEEP pages, never another source.
PRUNE_REDIRECTS = {
    # landing variants
    "actual-free-resume-builder": "/free-resume-builder-no-payment",
    "free-resume-builder-download": "/free-resume-builder-no-sign-up",
    "free-resume-builder-for-nurses": "/free-resume-builder-no-sign-up",
    "free-resume-builder-for-it-professionals": "/free-resume-builder-no-sign-up",
    "free-resume-builder-for-veterans": "/free-resume-builder-no-sign-up",
    "ai-resume-builder-free": "/",
    "zety-free-alternative": "/easyfreeresume-vs-zety",
    # blog merges
    "blog/ats-formatting-rules": "/blog/ats-resume-optimization",
    "blog/free-ats-resume-check": "/resume-keyword-scanner",
    "blog/resume-after-career-break": "/blog/resume-employment-gaps",
    "blog/job-interview-guide": "/blog/behavioral-interview-questions",
    "blog/introducing-prepai-ai-interview-coach": "/blog/behavioral-interview-questions",
    "blog/customer-service-resume-keywords-guide": "/resume-keywords",
    "blog/how-to-use-resume-keywords": "/resume-keywords",
    "blog/resume-keywords-guide": "/resume-keywords",
    "blog/ai-job-description-analyzer": "/resume-keyword-scanner",
    "blog/humanize-ai-resume": "/blog/ai-resume-writing-guide",
    "blog/ai-resume-review": "/blog/ai-resume-writing-guide",
    "blog/ai-resume-builder": "/",
    "blog/resume-length-guide": "/blog/how-to-write-a-resume-guide",
    "blog/how-to-list-skills": "/blog/how-to-write-a-resume-guide",
    "blog/resume-mistakes-to-avoid": "/blog/how-to-write-a-resume-guide",
    "blog/career-change-resume-guide": "/blog/how-to-write-a-resume-guide",
    "blog/quantify-resume-accomplishments": "/blog/resume-action-verbs",
    "blog/first-job-resume-teenager": "/blog/resume-no-experience",
    "blog/resume-builder-hidden-costs": "/blog/how-why-easyfreeresume-completely-free",
}

# ponytail: explicit allowlist — expand only after per-route dev/field CWV validation
PRERENDER_TO_ALL_ROUTES = frozenset({
    "free-resume-builder-no-sign-up",
    "free-cv-builder-no-sign-up",
    "ats-resume-templates",
    "resume-keywords",
    "templates",
})


def _is_bot(user_agent: str) -> bool:
    """Check if the request is from a known search engine or AI bot."""
    return bool(BOT_USER_AGENTS.search(user_agent))


def _get_prerendered_path(route_path: str) -> str | None:
    """Return the filesystem path to prerendered HTML if it exists."""
    if not os.path.isdir(PRERENDER_DIR):
        return None

    # Strip leading/trailing slashes to handle various path formats like "/", "/about", "about/"
    clean = route_path.strip("/")
    candidate = os.path.join(PRERENDER_DIR, clean, "index.html")

    if os.path.isfile(candidate):
        return candidate
    return None


# =============================================================================
# Jobs pSEO Routes — MUST be registered BEFORE the SPA catch-all
# =============================================================================


def _jobs_shell(dev_body: str, status: int = 200):
    """
    SPA shell for /jobs*. The shell's own <meta robots> says index, so the
    noindex travels in the header, which non-JS crawlers also see (ADR-0001).
    """
    if FLASK_ENV == "production" and app.static_folder:
        resp = make_response(send_from_directory(app.static_folder, "index.html"), status)
    else:
        resp = make_response(dev_body, status)
    resp.headers["X-Robots-Tag"] = "noindex, follow"
    return resp


@app.route("/jobs/<path:subpath>", methods=["GET"])
def jobs_pseo(subpath):
    """
    Serve SSR pSEO job pages for bots. Regular users get the SPA shell.
    URL is parsed to determine page type (role/location, hub, filter, etc.).
    """
    user_agent = request.headers.get("User-Agent", "")

    # Only serve SSR HTML to bots — humans get the React SPA
    if not _is_bot(user_agent):
        return _jobs_shell("<!-- dev mode: use Vite -->")

    renderer = _get_pseo_renderer()
    if not renderer:
        return _jobs_shell("<!-- pSEO not configured -->")

    segments = [s for s in subpath.strip("/").split("/") if s]
    page_type, params = renderer.resolve_url(segments)

    if page_type is None:
        # Invalid URL — 404 with SPA shell so React can show its 404 page
        return _jobs_shell("<!-- 404 -->", 404)

    page_num = request.args.get("page", 1, type=int)
    html = renderer.get_page(page_type, page=page_num, **params)

    if html is None:
        return _jobs_shell("<!-- no data -->", 404)

    return html, 200, {"Content-Type": "text/html; charset=utf-8"}


@app.route("/jobs", methods=["GET"])
def jobs_main():
    """Serve /jobs main hub page."""
    user_agent = request.headers.get("User-Agent", "")
    if not _is_bot(user_agent):
        return _jobs_shell("<!-- dev mode: use Vite -->")

    renderer = _get_pseo_renderer()
    if not renderer:
        return _jobs_shell("<!-- pSEO not configured -->")

    html = renderer.get_page(PageType.MAIN_HUB)
    if html:
        return html, 200, {"Content-Type": "text/html; charset=utf-8"}

    return _jobs_shell("<!-- no data -->")


@app.route("/api/jobs/page/<path:subpath>", methods=["GET"])
def jobs_pseo_data(subpath):
    """JSON data for React client-side navigation and pagination."""
    limited = _jobs_rate_limited("jobs_page", JOBS_PAGE_RATE_LIMIT)
    if limited:
        return limited
    renderer = _get_pseo_renderer()
    if not renderer:
        return jsonify({"success": False, "error": "pSEO not configured"}), 503

    segments = [s for s in subpath.strip("/").split("/") if s]
    page_type, params = renderer.resolve_url(segments)

    if page_type is None:
        return jsonify({"success": False, "error": "Invalid URL"}), 404

    page_num = request.args.get("page", 1, type=int)
    data = renderer.get_page_data(page_type, page=page_num, **params)

    if data is None:
        return jsonify({"success": False, "error": "No data available"}), 404

    return jsonify({"success": True, "data": data.to_dict()})


# =============================================================================
# Dynamic Sitemap Routes
# =============================================================================


@app.route("/sitemap.xml", methods=["GET"])
def sitemap_index():
    """Sitemap index referencing all sub-sitemaps."""
    sub_sitemaps = [
        "sitemap-static.xml",
    ]
    if _get_pseo_renderer():
        sub_sitemaps.append("sitemap-jobs-roles.xml")
    xml_parts = ['<?xml version="1.0" encoding="UTF-8"?>']
    xml_parts.append(
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    )
    base = "https://easyfreeresume.com"
    for name in sub_sitemaps:
        xml_parts.append(f"  <sitemap><loc>{base}/{name}</loc></sitemap>")
    xml_parts.append("</sitemapindex>")
    return "\n".join(xml_parts), 200, {"Content-Type": "application/xml; charset=utf-8"}


@app.route("/sitemap-static.xml", methods=["GET"])
def sitemap_static():
    """Serve the static sitemap generated by the build process."""
    # Try the build output first, then fallback to public/
    for name in ("sitemap-static.xml", "sitemap.xml"):
        path = os.path.join(app.static_folder, name) if app.static_folder else None
        if path and os.path.isfile(path):
            return send_file(path, mimetype="application/xml")
    return "<!-- no static sitemap -->", 404


@app.route("/sitemap-jobs-roles.xml", methods=["GET"])
def sitemap_jobs_roles():
    """Dynamic sitemap for role×location pSEO pages."""
    renderer = _get_pseo_renderer()
    if not renderer:
        return "<!-- pSEO not configured -->", 404

    base = "https://easyfreeresume.com"
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    xml_parts = ['<?xml version="1.0" encoding="UTF-8"?>']
    xml_parts.append('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">')

    for role in renderer.matrix.get("roles", []):
        # Role hub
        xml_parts.append(
            f"  <url><loc>{base}/jobs/{role['slug']}</loc>"
            f"<lastmod>{today}</lastmod><priority>0.7</priority></url>"
        )
        # Role × location pages
        for loc in renderer.matrix.get("locations", []):
            xml_parts.append(
                f"  <url><loc>{base}/jobs/{role['slug']}/{loc['slug']}</loc>"
                f"<lastmod>{today}</lastmod><priority>0.6</priority></url>"
            )

    # Location hubs
    for loc in renderer.matrix.get("locations", []):
        xml_parts.append(
            f"  <url><loc>{base}/jobs/in/{loc['slug']}</loc>"
            f"<lastmod>{today}</lastmod><priority>0.7</priority></url>"
        )

    xml_parts.append("</urlset>")
    return "\n".join(xml_parts), 200, {"Content-Type": "application/xml; charset=utf-8"}


@app.route("/", defaults={"path": ""}, methods=["GET"])
@app.route("/<path:path>", methods=["GET"])
def serve(path):
    """
    Serve the React app from the static folder. If a specific file is requested
    and exists, serve it. For known SPA routes, serve index.html with 200.
    For unknown routes, serve index.html with 404 to avoid soft-404 SEO issues.

    Bot detection: If the request is from a known bot (Googlebot, Bingbot, etc.)
    and a prerendered HTML file exists for the route, serve the static HTML instead
    of the SPA shell. This ensures bots see fully-rendered content without needing
    to execute JavaScript.
    """
    try:
        # Redirect trailing-slash URLs to non-trailing-slash (SEO canonical)
        # e.g. /examples/ → /examples, /blog/some-post/ → /blog/some-post
        if path and path.endswith("/"):
            clean = path.rstrip("/")
            return redirect(f"/{clean}" if clean else "/", code=301)

        prune_target = PRUNE_REDIRECTS.get(path)
        if prune_target:
            return redirect(prune_target, code=301)

        # If the requested path exists in the static folder, serve it
        # (skip the prerendered directory itself — it's for bot serving only)
        if path != "" and not path.startswith("prerendered/"):
            file_path = os.path.join(app.static_folder, path)
            if os.path.exists(file_path) and os.path.isfile(file_path):
                resp = send_from_directory(app.static_folder, path)
                if path.startswith("assets/"):  # Vite content-hashed names
                    resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
                return resp

        # Check if the path matches a known SPA route prefix
        first_segment = path.split("/")[0] if path else ""
        if first_segment in VALID_SPA_ROUTES:
            user_agent = request.headers.get("User-Agent", "")

            # C4 LCP spike: serve prerendered HTML to ALL users on the homepage and
            # the explicitly validated SEO allowlist so the already-painted H1 is
            # the credited LCP element (main.tsx hydrates it in place via hydrateRoot).
            # Served with no-cache so a stale prerender can never outlive its JS
            # bundle — the #1 hydration-mismatch risk for prerender-to-all.
            if path == "" or path in PRERENDER_TO_ALL_ROUTES:
                prerendered = _get_prerendered_path(path)
                if prerendered:
                    resp = send_file(prerendered, mimetype="text/html")
                    resp.headers["Cache-Control"] = "no-cache, must-revalidate"
                    return resp

            # For bots on other routes: serve prerendered HTML if available
            if _is_bot(user_agent):
                prerendered = _get_prerendered_path(path)
                resp = (
                    send_file(prerendered, mimetype="text/html")
                    if prerendered
                    else send_from_directory(app.static_folder, "index.html")
                )
            else:
                resp = send_from_directory(app.static_folder, "index.html")

            # Deindex thin/consolidated pages via header (reaches non-JS crawlers)
            clean_path = path.strip("/")
            if clean_path in NOINDEX_ROUTES or clean_path.startswith(NOINDEX_PREFIXES):
                resp.headers["X-Robots-Tag"] = "noindex, follow"
            return resp

        # Unknown route — serve index.html with 404 status so search engines
        # don't index non-existent pages (avoids soft-404 crawl issues)
        return send_from_directory(app.static_folder, "index.html"), 404
    except Exception as e:
        # Log and handle any unexpected errors gracefully
        return f"An error occurred: {str(e)}", 500


@app.route("/api/templates", methods=["GET"])
def get_templates():
    """
    Fetch available templates with metadata for display.
    """
    try:
        templates = [
            {
                "id": "classic-alex-rivera",
                "name": "Professional",
                "description": "Clean, structured layout with traditional formatting and excellent space utilization.",
                "image_url": url_for(
                    "serve_templates", filename="alex_rivera.png", _external=True
                ),
            },
            {
                "id": "classic-jane-doe",
                "name": "Elegant",
                "description": "Refined design with sophisticated typography and organized section layout.",
                "image_url": url_for(
                    "serve_templates", filename="jane_doe.png", _external=True
                ),
            },
            {
                "id": "modern-no-icons",
                "name": "Minimalist",
                "description": "Clean and simple design focused on content clarity and easy readability.",
                "image_url": url_for(
                    "serve_templates", filename="modern-no-icons.png", _external=True
                ),
            },
            {
                "id": "modern-with-icons",
                "name": "Modern",
                "description": "Contemporary design enhanced with visual icons and dynamic styling elements.",
                "image_url": url_for(
                    "serve_templates", filename="modern-with-icons.png", _external=True
                ),
            },
        ]
        return jsonify({"success": True, "templates": templates})
    except Exception as e:
        logging.error(f"Error fetching templates: {e}")
        return jsonify({"success": False, "error": "Failed to fetch templates"}), 500


@app.route("/api/template/<template_id>", methods=["GET"])
def get_template_data(template_id):
    """
    Fetch the YAML string for the specified template and determine if it supports icons.
    """
    try:
        # Map template ID to the file name
        template_file = TEMPLATE_FILE_MAP.get(template_id)
        if not template_file:
            logging.warning(f"Template ID not mapped: {template_id}")
            return jsonify({"success": False, "error": "Template not found"}), 404

        # Construct the full path to the YAML file
        template_path = TEMPLATES_DIR / template_file
        if not template_path.exists():
            logging.warning(f"Template file not found: {template_path}")
            return jsonify({"success": False, "error": "Template not found"}), 404

        # Read the YAML content using cached function
        yaml_content = get_template_config(template_path)

        # Determine icon support based on template ID
        # Only 'modern-with-icons' template supports icons
        supports_icons = template_id == "modern-with-icons"

        # Return the YAML content and supportsIcons flag
        return jsonify(
            {
                "success": True,
                "yaml": yaml.safe_dump(yaml_content),
                "template_id": template_id,
                "supportsIcons": supports_icons,
            }
        )
    except FileNotFoundError:
        logging.warning(f"Template file not found for {template_id}")
        return jsonify({"success": False, "error": "Template not found"}), 404
    except Exception as e:
        logging.error(f"Error fetching template data for {template_id}: {e}")
        return (
            jsonify({"success": False, "error": "Failed to fetch template data"}),
            500,
        )


@app.route("/api/template/<template_id>/download", methods=["GET"])
def download_template(template_id):
    """
    Download the YAML file for the specified template.
    """
    try:
        template_path = TEMPLATE_FILE_MAP.get(template_id)
        if not template_path or not template_path.exists():
            logging.warning(f"Template not found for download: {template_id}")
            return jsonify({"success": False, "error": "Template not found"}), 404

        return send_file(
            template_path,
            as_attachment=True,
            mimetype="application/x-yaml",
            download_name=f"{template_id}.yml",
        )
    except Exception as e:
        logging.error(f"Error downloading template {template_id}: {e}")
        return jsonify({"success": False, "error": "Failed to download template"}), 500


@app.route("/api/generate-linkedin-display", methods=["POST"])
def generate_linkedin_display():
    """
    Generate smart display text for LinkedIn URL.
    """
    try:
        data = request.get_json()
        if not data:
            return jsonify({"success": False, "error": "No data provided"}), 400

        linkedin_url = data.get("linkedin_url", "").strip()
        contact_name = data.get("contact_name", "").strip()

        if not linkedin_url:
            return jsonify({"success": False, "error": "LinkedIn URL is required"}), 400

        # Generate smart display text
        display_text = generate_linkedin_display_text(linkedin_url, contact_name)

        return jsonify({"success": True, "display_text": display_text})

    except Exception as e:
        logging.error(f"Error generating LinkedIn display text: {e}")
        return (
            jsonify({"success": False, "error": "Failed to generate display text"}),
            500,
        )


def _send_docx(yaml_data, template):
    """The resume as an editable Word file, from the same data as the PDF."""
    # Imported on first use: PDF-only instances never load python-docx
    from resume_generator import decode_resume_text
    from resume_generator_docx import generate_docx

    if template not in TEMPLATE_DIR_MAP:
        raise ValueError(f"Invalid template: {template}")
    data = decode_resume_text(yaml_data)
    if not isinstance(data.get("contact_info"), dict) or not data["contact_info"]:
        raise ValueError("No contact information provided")
    data["sections"] = drop_empty_sections(data.get("sections"))
    data["contact_info"] = _process_social_links(data["contact_info"])

    output = BytesIO()
    generate_docx(data, output, classic=TEMPLATE_DIR_MAP[template] == "classic")
    output.seek(0)
    return send_file(
        output,
        as_attachment=True,
        mimetype="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        download_name=f"Resume_{datetime.now().strftime('%Y%m%d_%H_%M_%S')}.docx",
    )


def _is_preview_request():
    """Check if the request is for preview (inline) vs download (attachment)."""
    return request.args.get("preview", "false").lower() == "true"


@app.route("/api/generate", methods=["POST"])
def generate_resume():
    """
    Generate a resume PDF from the uploaded YAML and optional icons.
    """
    with tempfile.TemporaryDirectory() as temp_dir:
        try:
            # Paths for YAML and output
            temp_dir_path = Path(temp_dir)
            yaml_path = temp_dir_path / "input.yaml"
            timestamp = datetime.now().strftime("%Y%m%d_%H_%M_%S")
            output_path = temp_dir_path / f"Resume_{timestamp}.pdf"

            # Validate and save YAML file
            yaml_file = request.files.get("yaml_file")
            if not yaml_file or yaml_file.filename == "":
                raise ValueError("No YAML file uploaded")

            yaml_file.save(yaml_path)

            # Parse YAML to extract icon references
            with open(yaml_path, "r", encoding="utf-8") as f:
                yaml_data = fast_yaml_load(f)

            # Normalize sections for backward compatibility
            yaml_data = normalize_sections(yaml_data)

            if request.form.get("format") == "docx":
                return _send_docx(yaml_data, request.form.get("template", "modern"))

            # Get session ID for icon isolation
            session_id = request.form.get("session_id")
            if not session_id:
                raise ValueError("No session ID provided")
            if not re.fullmatch(r"[A-Za-z0-9-]{1,64}", session_id):
                raise ValueError("Invalid session ID")

            # Create session-specific icon directory
            session_icons_dir = Path("/tmp") / "sessions" / session_id / "icons"
            session_icons_dir.mkdir(parents=True, exist_ok=True)

            # Select the template and determine if it uses icons
            template = request.form.get("template", "modern")
            uses_icons = (
                template == "modern-with-icons"
            )  # Only modern-with-icons template needs icons

            # Always copy base contact icons that are hardcoded in templates
            # Include all social platform icons for new social_links feature
            base_contact_icons = [
                "location.png",
                "email.png",
                "phone.png",
                "linkedin.png",
                "github.png",
                "twitter.png",
                "website.png",
                "pinterest.png",
                "medium.png",
                "youtube.png",
                "stackoverflow.png",
                "behance.png",
                "dribbble.png",
            ]
            for icon_name in base_contact_icons:
                default_icon_path = ICONS_DIR / icon_name
                if default_icon_path.exists():
                    session_icon_path = session_icons_dir / icon_name
                    shutil.copy2(default_icon_path, session_icon_path)
                    logging.debug(
                        f"Copied base contact icon: {icon_name} to session directory"
                    )
                else:
                    logging.warning(
                        f"Base contact icon not found: {icon_name} at {default_icon_path}"
                    )

            # Copy additional icons referenced in YAML content (only for icon-supporting templates)
            if uses_icons:
                referenced_icons = extract_icons_from_yaml(yaml_data)
                logging.debug(
                    f"Found {len(referenced_icons)} referenced icons: {referenced_icons}"
                )
                for icon_name in referenced_icons:
                    # Skip if already copied as base contact icon
                    if icon_name in base_contact_icons:
                        continue

                    default_icon_path = _path_within(ICONS_DIR, icon_name)
                    session_icon_path = _path_within(session_icons_dir, icon_name)
                    if not default_icon_path or not session_icon_path:
                        logging.warning(f"Skipping invalid icon name: {icon_name}")
                        continue
                    if default_icon_path.exists():
                        shutil.copy2(default_icon_path, session_icon_path)
                        logging.debug(
                            f"Copied default icon: {icon_name} to session directory"
                        )
                    else:
                        logging.warning(
                            f"Default icon not found: {icon_name} at {default_icon_path}"
                        )
            else:
                logging.debug("Skipping referenced icons for no-icons template variant")

            # Handle icon files if provided - save to session directory (only for icon-supporting templates)
            if uses_icons:
                icon_files = request.files.getlist("icons")
                for icon_file in icon_files:
                    if icon_file.filename == "":
                        continue

                    # Validate icon file type
                    allowed_extensions = {"png", "jpg", "jpeg", "svg"}
                    if (
                        "." not in icon_file.filename
                        or icon_file.filename.rsplit(".", 1)[1].lower()
                        not in allowed_extensions
                    ):
                        raise ValueError(
                            f"Invalid icon file type: {icon_file.filename}"
                        )

                    # Save icon to the session-specific icons directory
                    icon_path = _path_within(session_icons_dir, icon_file.filename)
                    if not icon_path:
                        logging.warning("Skipping icon with invalid filename")
                        continue
                    icon_file.save(icon_path)
            else:
                logging.debug(
                    "Skipping user uploaded icons for no-icons template variant"
                )

            # Validate template ID against known templates
            if template not in TEMPLATE_DIR_MAP:
                raise ValueError(
                    f"Invalid template: {template}. Available templates: {', '.join(TEMPLATE_DIR_MAP.keys())}"
                )

            # Use the mapped template directory
            actual_template = TEMPLATE_DIR_MAP[template]

            if actual_template == "classic":
                generate_classic_pdf(
                    yaml_data, str(session_icons_dir), str(output_path), actual_template
                )
            else:
                generate_modern_pdf(
                    yaml_data, yaml_path, session_icons_dir, output_path, session_id, actual_template
                )

            if not output_path.exists():
                logging.error(f"Expected output file at: {output_path}")
                raise FileNotFoundError("The generated resume file was not found")

            # Clean up session directory after successful PDF generation
            try:
                session_dir = Path("/tmp") / "sessions" / session_id
                if session_dir.exists():
                    shutil.rmtree(session_dir)
                    logging.debug(f"Cleaned up session directory: {session_dir}")
            except Exception as cleanup_error:
                logging.warning(f"Failed to cleanup session directory: {cleanup_error}")

            # Send the generated PDF file
            return send_file(
                output_path,
                as_attachment=not _is_preview_request(),  # inline for preview, attachment for download
                mimetype="application/pdf",
                download_name=output_path.name,
            )

        except ValueError as ve:
            logging.warning("Validation error: %s", ve)
            return jsonify({"success": False, "error": str(ve)}), 400
        except FileNotFoundError as fnfe:
            logging.error("File error: %s", fnfe)
            return jsonify({"success": False, "error": str(fnfe)}), 500
        except Exception as e:
            logging.error("Unexpected error: %s", e)
            return (
                jsonify({"success": False, "error": "An unexpected error occurred"}),
                500,
            )


def _validate_and_serve_file(filename, base_dir, file_type="file"):
    """Validate filename against path traversal and check existence.

    Returns:
        (file_path, None) on success, or (None, error_response) on failure.
    """
    if ".." in filename or filename.startswith("/"):
        logging.warning(f"Path traversal attempt in {file_type} request: {filename}")
        return None, (jsonify({"success": False, "error": "Invalid path"}), 400)

    safe_filename = secure_filename(filename)
    if not safe_filename or safe_filename != filename:
        logging.warning(f"Invalid {file_type} filename attempt: {filename}")
        return None, (jsonify({"success": False, "error": "Invalid filename"}), 400)

    file_path = base_dir / safe_filename

    try:
        if not file_path.resolve().is_relative_to(base_dir.resolve()):
            logging.warning(
                f"{file_type.capitalize()} path traversal attempt: {filename}"
            )
            return None, (jsonify({"success": False, "error": "Access denied"}), 403)
    except ValueError:
        logging.warning(
            f"{file_type.capitalize()} path validation failed for: {filename}"
        )
        return None, (jsonify({"success": False, "error": "Access denied"}), 403)

    if not file_path.exists():
        return None, (
            jsonify({"success": False, "error": f"{file_type.capitalize()} not found"}),
            404,
        )

    return file_path, None


@app.route("/download/<filename>")
@require_auth
def download_file(filename):
    """
    Download a generated resume PDF.

    Security:
    - Requires authentication (@require_auth decorator)
    - Validates filename to prevent path traversal attacks
    - Ensures file is within OUTPUT_DIR
    """
    file_path, error = _validate_and_serve_file(filename, OUTPUT_DIR, "file")
    if error:
        return error

    return send_file(file_path, as_attachment=True)


@app.route("/icons/<filename>")
def serve_icon(filename):
    """
    Serve icons from the icons directory for frontend display.

    Security:
    - Validates filename to prevent path traversal attacks
    - Ensures file is within ICONS_DIR
    """
    try:
        file_path, error = _validate_and_serve_file(filename, ICONS_DIR, "icon")
        if error:
            return error

        return send_file(file_path)
    except Exception as e:
        logging.error(f"Error serving icon {filename}: {e}")
        return jsonify({"success": False, "error": "Icon not found"}), 404


@app.route("/docs/templates/<path:filename>")
def serve_templates(filename):
    """
    Serve template images for display in the frontend.

    Security:
    - Validates filename to prevent path traversal attacks
    - Ensures file is within docs/templates directory
    - Rejects paths containing '..' or starting with '/'
    """
    try:
        template_image_dir = PROJECT_ROOT / "docs" / "templates"
        file_path, error = _validate_and_serve_file(
            filename, template_image_dir, "image"
        )
        if error:
            return error

        response = send_file(file_path)
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        return response
    except Exception as e:
        logging.error(f"Error serving template image {filename}: {e}")
        return jsonify({"success": False, "error": "Image not found"}), 404


# Resume Storage API Endpoints


@app.route("/api/resumes/create", methods=["POST"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def create_resume():
    """
    Create a new resume row in the database initialized with template data.
    Returns resume_id immediately so user can navigate to editor.

    Request JSON:
        {
            "template_id": "modern-with-icons",  // optional, defaults to modern-with-icons
            "load_example": true,  // optional, if true loads example data, if false loads empty structure
            "name": "Alex Rivera"  // optional, goes on the new resume
        }

    Response:
        {
            "success": true,
            "resume_id": "uuid",
            "template_id": "modern-with-icons"
        }
    """
    try:
        data = request.get_json() or {}
        user_id = request.user_id
        template_id = data.get("template_id", "modern-with-icons")
        load_example = data.get("load_example", True)  # Default to example data

        # Check 5-resume limit
        can_create, current_count = check_resume_limit(user_id)
        if not can_create:
            return (
                jsonify(
                    {
                        "success": False,
                        "error": f"Resume limit reached ({current_count}/5)",
                        "error_code": "RESUME_LIMIT_REACHED",
                    }
                ),
                403,
            )

        # Load template YAML data
        template_file = TEMPLATE_FILE_MAP.get(template_id)
        if not template_file:
            return jsonify({"success": False, "error": "Template not found"}), 404

        template_path = TEMPLATES_DIR / template_file
        if not template_path.exists():
            return jsonify({"success": False, "error": "Template not found"}), 404

        # Load template data using cached function
        template_data = get_template_config(template_path)

        # Initialize resume with template data
        contact_info = template_data.get("contact_info", {})

        # Migrate old linkedin field to new social_links format (backward compatibility)
        contact_info = migrate_linkedin_to_social_links(contact_info)

        sections = template_data.get("sections", [])

        # If load_example is False, start blank
        if not load_example:
            # Clear contact info fields but keep the structure
            contact_info = {
                "name": "",
                "location": "",
                "email": "",
                "phone": "",
                "social_links": [],
            }

            # Generic starter set for every template, not the sample's names
            sections = [
                {"name": "Professional Summary", "type": "text", "content": ""},
                {"name": "Experience", "type": "experience", "content": []},
                {"name": "Education", "type": "education", "content": []},
                {"name": "Skills", "type": "inline-list", "content": []},
            ]

        name = data.get("name")
        if isinstance(name, str) and name.strip():
            # A copy: the template config is cached and shared between requests
            contact_info = {**contact_info, "name": name.strip()[:100]}

        # Create resume row with template data
        new_resume = {
            "user_id": user_id,
            "title": "Untitled Resume",
            "template_id": template_id,
            "contact_info": contact_info,
            "sections": sections,
            "json_hash": None,  # No hash yet (no data)
            "created_at": "now()",
            "updated_at": "now()",
            "last_accessed_at": "now()",
        }

        # Insert resume and get generated ID
        result = supabase.table("resumes").insert(new_resume).execute()
        resume_id = result.data[0]["id"]

        # Update user preferences to track last edited resume
        supabase.table("user_preferences").upsert(
            {"user_id": user_id, "last_edited_resume_id": resume_id}
        ).execute()

        logging.info(
            f"Created resume: {resume_id} for user {user_id} (load_example={load_example})"
        )

        return (
            jsonify(
                {"success": True, "resume_id": resume_id, "template_id": template_id}
            ),
            201,
        )

    except Exception as e:
        logging.error(f"Error creating resume: {e}")
        return jsonify({"success": False, "error": "Failed to create resume"}), 500


@app.route("/api/resumes", methods=["POST"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def save_resume():
    """
    Save or update a resume for the authenticated user.

    Request JSON:
        {
            "id": "uuid" | null,  // null for new resume, uuid for update
            "title": "Software Engineer Resume",
            "template_id": "modern-with-icons",
            "contact_info": {...},
            "sections": [...],
            "icons": [
                {"filename": "google.png", "data": "base64..."},
                ...
            ]
        }

    Response:
        {
            "success": true,
            "resume_id": "uuid",
            "message": "Resume saved successfully"
        }
    """
    try:
        data = request.get_json()
        if not data:
            return jsonify({"success": False, "error": "No data provided"}), 400

        user_id = request.user_id
        resume_id = data.get("id")
        title = data.get("title", "Untitled Resume")
        template_id = data.get("template_id")
        contact_info = data.get("contact_info", {})
        sections = data.get("sections", [])
        icons = data.get("icons", [])
        ai_import_warnings = data.get("ai_import_warnings")  # Optional JSONB array
        ai_import_confidence = data.get("ai_import_confidence")  # Optional decimal

        # Validate required fields
        if not template_id:
            return jsonify({"success": False, "error": "template_id is required"}), 400

        # Calculate hash of JSON representation (for smart diffing)
        # Include icon metadata to detect icon-only changes
        icon_metadata = [
            {
                "filename": icon["filename"],
                "size": len(
                    base64.b64decode(
                        icon["data"].split(",")[1]
                        if "," in icon["data"]
                        else icon["data"]
                    )
                ),
            }
            for icon in icons
            if icon.get("filename") and icon.get("data")
        ]

        json_repr = json.dumps(
            {
                "contact_info": contact_info,
                "sections": sections,
                "icon_metadata": sorted(
                    icon_metadata, key=lambda x: x["filename"]
                ),  # Sort for consistency
            },
            sort_keys=True,
        )
        new_hash = hashlib.sha256(json_repr.encode("utf-8")).hexdigest()

        # Check if this is an update or new resume
        is_update = resume_id is not None

        if is_update:
            # Verify resume belongs to user and get current hash
            existing = (
                supabase.table("resumes")
                .select("id, json_hash, template_id")
                .eq("id", resume_id)
                .eq("user_id", user_id)
                .is_("deleted_at", "null")
                .execute()
            )
            if not existing.data:
                return (
                    jsonify(
                        {"success": False, "error": "Resume not found or unauthorized"}
                    ),
                    404,
                )

            # Smart diffing: skip if hash hasn't changed
            # json_hash covers content only; a template switch alone must still save.
            current_hash = existing.data[0].get("json_hash")
            if (
                current_hash == new_hash
                and existing.data[0].get("template_id") == template_id
            ):
                logging.debug(
                    f"No changes detected for resume {resume_id}, skipping save"
                )
                # Update user preferences even if no content change
                supabase.table("user_preferences").upsert(
                    {"user_id": user_id, "last_edited_resume_id": resume_id}
                ).execute()
                return (
                    jsonify(
                        {
                            "success": True,
                            "message": "No changes detected",
                            "skipped": True,
                            "resume_id": resume_id,
                        }
                    ),
                    200,
                )
        else:
            # Check 5-resume limit for new resumes
            can_create, current_count = check_resume_limit(user_id)
            if not can_create:
                return (
                    jsonify(
                        {
                            "success": False,
                            "error": f"Resume limit reached ({current_count}/5)",
                            "error_code": "RESUME_LIMIT_REACHED",
                        }
                    ),
                    403,
                )

            # Generate new resume ID
            resume_id = str(uuid.uuid4())

        # Prepare resume data
        resume_data = {
            "id": resume_id,
            "user_id": user_id,
            "title": title,
            "template_id": template_id,
            "contact_info": contact_info,
            "sections": sections,
            # Hash for future diffing. A save without icons can't vouch for them, so it
            # stores none and the next full save always runs.
            "json_hash": new_hash if "icons" in data else None,
            "updated_at": "now()",
            "last_accessed_at": "now()",
        }

        # Add AI import metadata if provided
        if ai_import_warnings is not None:
            resume_data["ai_import_warnings"] = ai_import_warnings
        if ai_import_confidence is not None:
            resume_data["ai_import_confidence"] = ai_import_confidence

        if not is_update:
            resume_data["created_at"] = "now()"

        # Smart icon diffing: upload only changed icons
        # Fetch existing icons if updating
        existing_icons = {}
        if is_update:
            existing_result = (
                supabase.table("resume_icons")
                .select("filename, file_size, storage_path, storage_url, mime_type")
                .eq("resume_id", resume_id)
                .execute()
            )
            existing_icons = {icon["filename"]: icon for icon in existing_result.data}

        # Identify which icons need uploading
        icons_to_upload = []
        icons_to_keep = []
        icons_to_delete = []

        for icon in icons:
            filename = icon.get("filename")
            data_b64 = icon.get("data")

            if not filename or not data_b64:
                continue

            try:
                # Decode to get actual size
                file_data = base64.b64decode(
                    data_b64.split(",")[1] if "," in data_b64 else data_b64
                )
                new_size = len(file_data)

                # Check if icon exists and hasn't changed (size match = content match proxy)
                if filename in existing_icons:
                    existing_icon = existing_icons[filename]
                    if existing_icon["file_size"] == new_size:
                        # Icon unchanged, reuse existing record
                        icons_to_keep.append(existing_icon)
                        logging.debug(f"Reusing existing icon: {filename}")
                        continue

                # Icon is new or changed, needs upload
                icons_to_upload.append(
                    {"filename": filename, "data": file_data, "size": new_size}
                )

            except Exception as decode_error:
                logging.error(f"Failed to decode icon {filename}: {decode_error}")
                continue

        # Identify icons to delete (existed before but not in new set).
        # No "icons" key (unload flush from the editor) = leave stored icons alone.
        new_icon_filenames = {
            icon["filename"] for icon in icons if icon.get("filename")
        }
        if "icons" in data:
            for filename in existing_icons:
                if filename not in new_icon_filenames:
                    icons_to_delete.append(filename)

        # Upload only changed/new icons
        icon_records = []
        for icon_data in icons_to_upload:
            filename = icon_data["filename"]
            file_data = icon_data["data"]

            try:
                # Detect MIME type from filename extension
                extension = filename.rsplit(".", 1)[-1].lower()
                mime_type = {
                    "png": "image/png",
                    "jpg": "image/jpeg",
                    "jpeg": "image/jpeg",
                    "svg": "image/svg+xml",
                }.get(extension, "image/png")

                # Upload to storage
                storage_path, storage_url = upload_icon_to_storage(
                    user_id, resume_id, filename, file_data, mime_type
                )

                icon_records.append(
                    {
                        "id": str(uuid.uuid4()),
                        "resume_id": resume_id,
                        "user_id": user_id,
                        "filename": filename,
                        "storage_path": storage_path,
                        "storage_url": storage_url,
                        "mime_type": mime_type,
                        "file_size": icon_data["size"],
                        "created_at": "now()",
                    }
                )
                logging.info(f"Uploaded new/changed icon: {filename}")

            except Exception as upload_error:
                logging.error(f"Failed to upload icon {filename}: {upload_error}")
                # Continue with other icons, don't fail entire save

        # Save resume to database (upsert)
        supabase.table("resumes").upsert(resume_data).execute()

        # Batch delete removed icons
        if icons_to_delete and is_update:
            supabase.table("resume_icons").delete().eq("resume_id", resume_id).in_(
                "filename", icons_to_delete
            ).execute()
            logging.info(
                f"Deleted {len(icons_to_delete)} removed icons for resume {resume_id}"
            )

        # Insert only new/changed icon records
        if icon_records:
            supabase.table("resume_icons").insert(icon_records).execute()

        logging.info(
            f"Icon summary - Uploaded: {len(icon_records)}, Kept: {len(icons_to_keep)}, Deleted: {len(icons_to_delete)}"
        )

        # Update user preferences to track last edited resume
        supabase.table("user_preferences").upsert(
            {"user_id": user_id, "last_edited_resume_id": resume_id}
        ).execute()

        logging.info(
            f"Resume {'updated' if is_update else 'created'} successfully: {resume_id}"
        )

        return (
            jsonify(
                {
                    "success": True,
                    "resume_id": resume_id,
                    "message": f"Resume {'updated' if is_update else 'saved'} successfully",
                }
            ),
            200,
        )

    except Exception as e:
        logging.error(f"Error saving resume: {e}")
        return jsonify({"success": False, "error": "Failed to save resume"}), 500


@app.route("/api/resumes", methods=["GET"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def list_resumes():
    """
    List all resumes for the authenticated user.

    Query Parameters:
        limit (int): Number of resumes to return (default: 20, max: 50)
        offset (int): Number of resumes to skip (default: 0)

    Response:
        {
            "success": true,
            "resumes": [
                {
                    "id": "uuid",
                    "title": "Software Engineer Resume",
                    "template_id": "modern-with-icons",
                    "created_at": "2025-01-15T10:30:00Z",
                    "updated_at": "2025-01-20T14:22:00Z",
                    "last_accessed_at": "2025-01-20T14:22:00Z",
                    "icon_count": 3
                }
            ],
            "total_count": 3,
            "limit": 20
        }
    """
    try:
        user_id = request.user_id

        # Get pagination parameters
        limit = min(int(request.args.get("limit", 20)), 50)  # Max 50
        offset = int(request.args.get("offset", 0))

        # Query resumes with pagination and count in a single request
        # This eliminates connection gap that caused "Server disconnected" errors with large result sets
        result = (
            supabase.table("resumes")
            .select(
                "id, title, template_id, created_at, updated_at, last_accessed_at, pdf_url, pdf_generated_at, thumbnail_url",
                count="exact",
            )
            .eq("user_id", user_id)
            .is_("deleted_at", "null")
            .order("updated_at", desc=True)
            .range(offset, offset + limit - 1)
            .execute()
        )

        resumes = result.data
        total_count = result.count if hasattr(result, "count") else len(result.data)

        return (
            jsonify(
                {
                    "success": True,
                    "resumes": resumes,
                    "total_count": total_count,
                    "limit": limit,
                }
            ),
            200,
        )

    except Exception as e:
        logging.error(f"Error listing resumes: {e}", exc_info=True)
        error_msg = "Failed to list resumes"

        if is_transient_error(str(e)):
            error_msg = "Connection to database failed. Please try again."

        return jsonify({"success": False, "error": error_msg}), 500


@app.route("/api/resumes/count", methods=["GET"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def get_resume_count():
    """
    Get total count of resumes for the authenticated user.

    Lightweight endpoint that returns only the count, not full resume objects.
    Used for UI badges and limit checks.

    Response:
        {
            "success": true,
            "count": 3
        }
    """
    try:
        user_id = request.user_id

        # Count-only query using Supabase's count feature
        result = (
            supabase.table("resumes")
            .select("id", count="exact")
            .eq("user_id", user_id)
            .is_("deleted_at", "null")
            .execute()
        )

        count = result.count if hasattr(result, "count") else len(result.data)

        logging.debug(f"Resume count for user {user_id}: {count}")

        return jsonify({"success": True, "count": count}), 200

    except Exception as e:
        logging.error(f"Error getting resume count: {e}", exc_info=True)
        error_msg = "Failed to get resume count"

        if is_transient_error(str(e)):
            error_msg = "Connection to database failed. Please try again."

        return jsonify({"success": False, "error": error_msg}), 500


@app.route("/api/resumes/<resume_id>", methods=["GET"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def load_resume(resume_id):
    """
    Load a specific resume for the authenticated user.

    Response:
        {
            "success": true,
            "resume": {
                "id": "uuid",
                "title": "Software Engineer Resume",
                "template_id": "modern-with-icons",
                "contact_info": {...},
                "sections": [...],
                "icons": [
                    {
                        "filename": "google.png",
                        "storage_url": "https://..."
                    }
                ],
                "updated_at": "2025-01-20T14:22:00Z"
            }
        }
    """
    try:
        user_id = request.user_id

        # Query resume
        result = (
            supabase.table("resumes")
            .select("*")
            .eq("id", resume_id)
            .eq("user_id", user_id)
            .is_("deleted_at", "null")
            .execute()
        )

        if not result.data:
            return jsonify({"success": False, "error": "Resume not found"}), 404

        resume = result.data[0]

        # Migrate old linkedin format to new social_links (backward compatibility)
        if resume.get("contact_info"):
            resume["contact_info"] = migrate_linkedin_to_social_links(
                resume["contact_info"]
            )

        # Fetch associated icons
        icons_result = (
            supabase.table("resume_icons")
            .select("filename, storage_url, storage_path")
            .eq("resume_id", resume_id)
            .execute()
        )

        resume["icons"] = icons_result.data

        # Update last_accessed_at only (non-blocking - don't fail if this fails)
        # Note: updated_at is NOT included — without the DB trigger, only columns
        # in the SET clause are modified, so updated_at is preserved automatically.
        try:
            supabase.table("resumes").update({"last_accessed_at": "now()"}).eq(
                "id", resume_id
            ).execute()
        except Exception as timestamp_error:
            logging.warning(
                f"Failed to update last_accessed_at for resume {resume_id}: {timestamp_error}"
            )
            # Continue anyway - this is not critical

        return jsonify({"success": True, "resume": resume}), 200

    except Exception as e:
        logging.error(f"Error loading resume: {e}", exc_info=True)
        return (
            jsonify({"success": False, "error": f"Failed to load resume: {str(e)}"}),
            500,
        )


@app.route("/api/resumes/<resume_id>", methods=["DELETE"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def delete_resume(resume_id):
    """
    Soft delete a resume for the authenticated user.

    Response:
        {
            "success": true,
            "message": "Resume deleted successfully"
        }
    """
    try:
        user_id = request.user_id

        # Verify resume belongs to user
        result = (
            supabase.table("resumes")
            .select("id")
            .eq("id", resume_id)
            .eq("user_id", user_id)
            .is_("deleted_at", "null")
            .execute()
        )

        if not result.data:
            return jsonify({"success": False, "error": "Resume not found"}), 404

        # Soft delete (set deleted_at timestamp)
        supabase.table("resumes").update({"deleted_at": "now()"}).eq(
            "id", resume_id
        ).execute()

        logging.info(f"Resume deleted successfully: {resume_id}")

        return jsonify({"success": True, "message": "Resume deleted successfully"}), 200

    except Exception as e:
        logging.error(f"Error deleting resume: {e}")
        return jsonify({"success": False, "error": "Failed to delete resume"}), 500


def _copy_icon_worker(user_id, new_resume_id, source_icon):
    """
    Worker function to copy a single icon in a thread pool.
    Downloads from source, uploads to destination, and returns new record.

    Note: Creates its own Supabase client instance for thread safety.
    """
    try:
        # Create thread-local Supabase client for thread safety
        thread_supabase = create_client(SUPABASE_URL, SUPABASE_SECRET_KEY)

        # Download icon from source storage path
        source_path = source_icon["storage_path"]
        icon_data = thread_supabase.storage.from_("resume-icons").download(source_path)

        # Upload to new storage path
        new_storage_path = f"{user_id}/{new_resume_id}/{source_icon['filename']}"
        thread_supabase.storage.from_("resume-icons").upload(
            new_storage_path,
            icon_data,
            file_options={
                "content-type": source_icon.get("mime_type", "image/png"),
                "upsert": "true",
            },
        )

        # Get public URL for new icon
        new_storage_url = thread_supabase.storage.from_("resume-icons").get_public_url(
            new_storage_path
        )

        # Prepare new icon record
        return {
            "id": str(uuid.uuid4()),
            "resume_id": new_resume_id,
            "user_id": user_id,
            "filename": source_icon["filename"],
            "storage_path": new_storage_path,
            "storage_url": new_storage_url,
            "mime_type": source_icon.get("mime_type", "image/png"),
            "file_size": source_icon.get("file_size", 0),
            "created_at": "now()",
        }
    except Exception as icon_error:
        logging.error(
            f"Failed to copy icon {source_icon.get('filename', 'unknown')}: {icon_error}"
        )
        return None


@app.route("/api/resumes/<resume_id>/duplicate", methods=["POST"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def duplicate_resume(resume_id):
    """
    Duplicate a resume with a new title.

    Request body:
        {
            "new_title": "Copy of My Resume"
        }

    Response:
        {
            "success": true,
            "resume_id": "new-uuid",
            "message": "Resume duplicated successfully"
        }
    """
    try:
        user_id = request.user_id
        data = request.get_json()
        new_title = data.get("new_title", "").strip()

        if not new_title:
            return jsonify({"success": False, "error": "New title is required"}), 400

        # Check 5-resume limit before duplicating
        can_create, current_count = check_resume_limit(user_id)
        if not can_create:
            return (
                jsonify(
                    {
                        "success": False,
                        "error": "You have reached the maximum limit of 5 resumes",
                        "error_code": "RESUME_LIMIT_REACHED",
                    }
                ),
                400,
            )

        # Verify source resume belongs to user
        source_result = (
            supabase.table("resumes")
            .select("*")
            .eq("id", resume_id)
            .eq("user_id", user_id)
            .is_("deleted_at", "null")
            .execute()
        )

        if not source_result.data:
            return jsonify({"success": False, "error": "Source resume not found"}), 404

        source_resume = source_result.data[0]

        # Generate new UUID for duplicate
        new_resume_id = str(uuid.uuid4())

        # Create new resume with same data but new ID and title
        new_resume_data = {
            "id": new_resume_id,
            "user_id": user_id,
            "title": new_title,
            "template_id": source_resume["template_id"],
            "contact_info": source_resume["contact_info"],
            "sections": source_resume["sections"],
            "json_hash": source_resume.get("json_hash"),
            "created_at": "now()",
            "updated_at": "now()",
            "last_accessed_at": "now()",
        }

        # Insert new resume
        supabase.table("resumes").insert(new_resume_data).execute()

        # Fetch source icons
        source_icons_result = (
            supabase.table("resume_icons")
            .select("filename, storage_path, mime_type, file_size")
            .eq("resume_id", resume_id)
            .execute()
        )

        # Concurrently copy icons from source to new resume using a thread pool
        new_icon_records = []
        source_icons = source_icons_result.data

        if source_icons:
            with ThreadPoolExecutor(max_workers=MAX_ICON_COPY_WORKERS) as executor:
                # Use partial to bind user_id and new_resume_id, leaving source_icon as the iterable arg
                worker = partial(_copy_icon_worker, user_id, new_resume_id)
                results = executor.map(worker, source_icons)

                # Filter out None results from failed copies
                new_icon_records = [record for record in results if record is not None]

        # Insert new icon records
        if new_icon_records:
            supabase.table("resume_icons").insert(new_icon_records).execute()

        logging.info(f"Resume duplicated successfully: {resume_id} -> {new_resume_id}")

        return (
            jsonify(
                {
                    "success": True,
                    "resume_id": new_resume_id,
                    "message": "Resume duplicated successfully",
                }
            ),
            200,
        )

    except Exception as e:
        logging.error(f"Error duplicating resume: {e}")
        return jsonify({"success": False, "error": "Failed to duplicate resume"}), 500


# Two constants bound the no-token compat fallback. BOTH must pass.
#
#   MIGRATE_COMPAT_CUTOFF  — bounds WHICH accounts may use it.
#   MIGRATE_COMPAT_EXPIRES — bounds UNTIL WHEN it may be used at all.
#
# CUTOFF: anonymous accounts created before this date predate the frontend
# storing the session token, so they are allowed through the is_anonymous check.
# Anything created after has a token by construction and must prove possession.
# Set deliberately LATER than any plausible deploy date: a cutoff after the deploy
# only covers accounts that have a token anyway, while a cutoff before it would
# orphan the resumes of real users who have none.
#
# EXPIRES: the cutoff alone does not shrink the exposed set — every anonymous
# account that exists today was created before it, resumes never expire, and the
# uid is not secret (resume-thumbnails is a public bucket keyed {user_id}/...).
# So the whole branch also dies on a wall clock. The fallback only exists for
# users mid-flow at deploy (anon session, resumes, pending sign-in); they sign in
# within days, not months. It sits 30 days after the cutoff so the age check has
# a live window in which it actually bites, and because EXPIRES is the hard cap
# on exposure, keeping CUTOFF generous costs nothing.
#
# ponytail: on 2026-11-01 delete both constants and the entire fallback branch —
# it is dead code from that date, not merely unused.
MIGRATE_COMPAT_CUTOFF = datetime(2026, 10, 1, tzinfo=timezone.utc)
MIGRATE_COMPAT_EXPIRES = datetime(2026, 11, 1, tzinfo=timezone.utc)

# Rate limit for migration attempts, per calling user.
# ponytail: in-process fixed window — per worker, no lock, resets on restart.
# Enough to stop uid enumeration through the compat fallback; move to Redis only
# if we ever run enough workers that a per-process budget stops meaning anything.
MIGRATE_RATE_LIMIT = 5
MIGRATE_RATE_WINDOW_SECONDS = 300

# Generic per-bucket fixed-window limiter, shared by the migrate endpoint above
# and the jobs endpoints below. Each bucket gets its own {key: [timestamps]} dict.
# ponytail: in-process, per worker, no lock, resets on restart — the Cloudflare
# edge rule (separate human issue) covers all instances; move to Redis only if a
# per-process budget stops meaning anything.
_rate_limit_buckets: dict[str, dict[str, list[float]]] = {}
# Kept as a name so existing tests can clear it directly without knowing about
# the generic bucket dict underneath (same dict object, bucket="migrate").
# Other tests that reset rate-limit state should clear each bucket's contents
# in place (`for v in _rate_limit_buckets.values(): v.clear()`), not replace
# _rate_limit_buckets itself — that would orphan this alias.
_migrate_attempts: dict[str, list[float]] = _rate_limit_buckets.setdefault("migrate", {})


def _rate_limited(bucket: str, key: str, limit: int, window_s: int) -> bool:
    """Record an attempt for key in bucket; True if it exceeds the window budget."""
    store = _rate_limit_buckets.setdefault(bucket, {})
    now = time.monotonic()

    if len(store) > 10000:  # bound memory; entries expire anyway
        for stale_key in [
            k for k, stamps in store.items() if not stamps or now - stamps[-1] >= window_s
        ]:
            del store[stale_key]

    recent = [t for t in store.get(key, []) if now - t < window_s]
    recent.append(now)
    store[key] = recent
    return len(recent) > limit


@app.route("/api/migrate-anonymous-resumes", methods=["POST"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def migrate_anonymous_resumes():
    """
    Migrate all resumes from an old user to the authenticated user.
    Called when a user signs in after creating resumes (handles Supabase account linking).

    The caller must prove possession of the old session by sending its access
    token; being signed in is not by itself authorization to claim another
    user's resumes.

    Note: Supabase automatically links anonymous accounts to OAuth accounts on sign-in,
    so the old user may no longer appear as "anonymous" when this endpoint is called.

    Request body:
        {
            "old_user_id": "uuid-of-old-user",
            "old_user_token": "access-token-of-that-old-session"
        }

    Returns:
        {
            "migrated_count": int,
            "total_count": int,
            "exceeds_limit": bool,
            "message": str
        }
    """
    try:
        new_user_id = request.user_id  # Authenticated user from JWT
        old_user_id = request.json.get("old_user_id")

        # Validation
        if not old_user_id:
            return jsonify({"error": "old_user_id is required"}), 400

        if _rate_limited("migrate", new_user_id, MIGRATE_RATE_LIMIT, MIGRATE_RATE_WINDOW_SECONDS):
            logging.warning(
                f"Migration rate limited | caller={new_user_id} | source={old_user_id}"
            )
            return jsonify({"error": "Too many migration attempts"}), 429

        if old_user_id == new_user_id:
            return (
                jsonify(
                    {
                        "migrated_count": 0,
                        "total_count": 0,
                        "exceeds_limit": False,
                        "message": "Same user, no migration needed",
                    }
                ),
                200,
            )

        # Authorization: the caller must PROVE POSSESSION of the old session.
        # "Is the source anonymous?" authorises nothing — every visitor gets an
        # anonymous session on first page load — so we verify ownership instead:
        # the client sends the old session's access token and Supabase checks its
        # signature and expiry for us.
        old_user_token = request.json.get("old_user_token")

        def deny(reason):
            logging.warning(
                f"MIGRATE_DENIED | reason={reason} | caller={new_user_id} | "
                f"source={old_user_id}"
            )
            return (
                jsonify({"error": "Not authorized to migrate from this user"}),
                403,
            )

        if old_user_token:
            auth_path = "possession"
            try:
                anon_user = supabase.auth.get_user(old_user_token).user
            except Exception as token_error:
                return deny(f"token-rejected ({token_error})")

            if not anon_user or anon_user.id != old_user_id:
                return deny(
                    f"token-subject-mismatch (subject={getattr(anon_user, 'id', None)})"
                )
        else:
            # Backward compatibility: sessions that predate the token being stored
            # have an anonymous uid in localStorage but no token. Dropping them would
            # silently lose their resumes, so fall back to the documented is_anonymous
            # flag. NOT app_metadata.provider — that flips to 'google'/'email' on
            # account linking, which is what 403'd legitimate migrations in 39e27eed.
            #
            # is_anonymous ALONE authorises nothing (every visitor is anonymous and
            # guest resumes autosave server-side), so the fallback is additionally
            # bounded twice: MIGRATE_COMPAT_CUTOFF limits WHICH accounts may use it
            # (only those old enough to predate the token being stored), and
            # MIGRATE_COMPAT_EXPIRES closes the branch entirely on a wall clock.
            # That makes it self-closing rather than a permanent bypass.
            auth_path = "compat-fallback"

            if datetime.now(timezone.utc) > MIGRATE_COMPAT_EXPIRES:
                return deny("compat_window_closed")

            try:
                old_user = supabase.auth.admin.get_user_by_id(old_user_id).user
            except Exception as admin_error:
                return deny(f"lookup-failed ({admin_error})")

            if not old_user or not old_user.is_anonymous:
                return deny("no-token-and-not-anonymous")

            created_at = getattr(old_user, "created_at", None)
            if created_at is None:
                return deny("no-token-and-unknown-created-at")

            if created_at.tzinfo is None:
                created_at = created_at.replace(tzinfo=timezone.utc)

            if created_at >= MIGRATE_COMPAT_CUTOFF:
                # Created after the frontend started storing tokens, so a missing
                # token means the caller never had this session.
                return deny(f"no-token-and-account-too-new (created_at={created_at})")

            logging.warning(
                f"MIGRATE_COMPAT_FALLBACK | caller={new_user_id} | source={old_user_id} | "
                f"created_at={created_at} | accepted on is_anonymous, no token supplied"
            )

        # Get resume counts
        old_resumes_response = (
            supabase.table("resumes")
            .select("id", count="exact")
            .eq("user_id", old_user_id)
            .is_("deleted_at", "null")
            .execute()
        )

        new_resumes_response = (
            supabase.table("resumes")
            .select("id", count="exact")
            .eq("user_id", new_user_id)
            .is_("deleted_at", "null")
            .execute()
        )

        old_count = old_resumes_response.count or 0
        new_count = new_resumes_response.count or 0
        total_count = old_count + new_count
        exceeds_limit = total_count > 5

        # Early return if no resumes to migrate (idempotency)
        if old_count == 0:
            return (
                jsonify(
                    {
                        "migrated_count": 0,
                        "total_count": new_count,
                        "exceeds_limit": False,
                        "message": "No resumes to migrate",
                    }
                ),
                200,
            )

        logging.info(
            f"MIGRATE_START | caller={new_user_id} | source={old_user_id} | "
            f"auth_path={auth_path} | resumes={old_count} | total_after={total_count}"
        )

        # Get all resume IDs being migrated
        resumes_to_migrate = (
            supabase.table("resumes")
            .select("id")
            .eq("user_id", old_user_id)
            .is_("deleted_at", "null")
            .execute()
        )

        old_resume_ids = [r["id"] for r in resumes_to_migrate.data]

        # Step 1: Update resume ownership in a single bulk query.
        # updated_at is NOT included — without the DB trigger, only the
        # user_id column changes, so updated_at is preserved automatically.
        supabase.table("resumes").update({"user_id": new_user_id}).in_(
            "id", old_resume_ids
        ).execute()

        logging.info(f"Updated {old_count} resume records while preserving timestamps")

        # Step 2: Migrate icons (storage files + database records)
        icons_response = (
            supabase.table("resume_icons")
            .select("*")
            .in_("resume_id", old_resume_ids)
            .execute()
        )

        icons_to_migrate = icons_response.data
        migrated_icons = 0
        failed_icons = 0

        for icon in icons_to_migrate:
            try:
                old_path = icon["storage_path"]
                resume_id = icon["resume_id"]
                filename = icon["filename"]

                # New storage path with new user_id
                new_path = f"{new_user_id}/{resume_id}/{filename}"

                # Download from old path
                file_data = supabase.storage.from_("resume-icons").download(old_path)

                # Upload to new path
                supabase.storage.from_("resume-icons").upload(
                    new_path,
                    file_data,
                    file_options={
                        "content-type": icon.get("mime_type", "image/png"),
                        "upsert": "true",
                    },
                )

                # Get new public URL
                new_url = supabase.storage.from_("resume-icons").get_public_url(
                    new_path
                )

                # Update icon record
                supabase.table("resume_icons").update(
                    {
                        "user_id": new_user_id,
                        "storage_path": new_path,
                        "storage_url": new_url,
                    }
                ).eq("id", icon["id"]).execute()

                # Delete old file from storage
                try:
                    supabase.storage.from_("resume-icons").remove([old_path])
                except Exception as delete_error:
                    logging.warning(
                        f"Failed to delete old icon file {old_path}: {delete_error}"
                    )
                    # Non-critical error, continue

                migrated_icons += 1

            except Exception as icon_error:
                logging.error(
                    f"Failed to migrate icon {icon.get('filename', 'unknown')}: {icon_error}"
                )
                failed_icons += 1
                # Continue with other icons

        logging.info(f"Migrated {migrated_icons} icons, {failed_icons} failed")

        # Step 3: Migrate user preferences (tour_completed, idle_nudge_shown, etc.)
        # Uses atomic RPC to avoid race conditions during check-then-act
        try:
            supabase.rpc(
                "migrate_user_preferences",
                {"old_uid": old_user_id, "new_uid": new_user_id},
            ).execute()
            logging.info(f"Migrated preferences from {old_user_id} to {new_user_id}")
        except Exception as pref_error:
            logging.warning(
                f"Failed to migrate preferences: {pref_error}", exc_info=True
            )
            # Non-critical - preferences will be recreated on next interaction

        logging.info(
            f"MIGRATE_COMPLETE | caller={new_user_id} | source={old_user_id} | "
            f"auth_path={auth_path} | resumes={old_count}"
        )

        return (
            jsonify(
                {
                    "migrated_count": old_count,
                    "total_count": total_count,
                    "exceeds_limit": exceeds_limit,
                    "message": f"Successfully migrated {old_count} resume(s)",
                }
            ),
            200,
        )

    except Exception as e:
        logging.error(f"Error migrating anonymous resumes: {e}")
        return jsonify({"error": "Failed to migrate resumes"}), 500


@app.route("/api/resumes/<resume_id>", methods=["PATCH"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def update_resume_partial(resume_id):
    """
    Partially update a resume (currently supports title only).

    Request body:
        {
            "title": "New Resume Title"
        }

    Response:
        {
            "success": true,
            "title": "New Resume Title"
        }
    """
    try:
        user_id = request.user_id
        data = request.get_json()
        new_title = data.get("title", "").strip()

        if not new_title:
            return jsonify({"success": False, "error": "Title cannot be empty"}), 400

        if len(new_title) > 200:
            return (
                jsonify(
                    {"success": False, "error": "Title too long (max 200 characters)"}
                ),
                400,
            )

        # Verify resume belongs to user
        result = (
            supabase.table("resumes")
            .select("id")
            .eq("id", resume_id)
            .eq("user_id", user_id)
            .is_("deleted_at", "null")
            .execute()
        )

        if not result.data:
            return jsonify({"success": False, "error": "Resume not found"}), 404

        # Update title and return the new updated_at for frontend cache sync
        result = (
            supabase.table("resumes")
            .update({"title": new_title, "updated_at": "now()"})
            .eq("id", resume_id)
            .select("updated_at")
            .execute()
        )
        updated_at = result.data[0]["updated_at"] if result.data else None

        logging.info(f"Resume title updated: {resume_id} -> {new_title}")

        return (
            jsonify({"success": True, "title": new_title, "updated_at": updated_at}),
            200,
        )

    except Exception as e:
        logging.error(f"Error updating resume title: {e}")
        return (
            jsonify({"success": False, "error": "Failed to update resume title"}),
            500,
        )


@app.route("/api/resumes/<resume_id>/pdf", methods=["POST"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def generate_pdf_for_saved_resume(resume_id):
    """
    Generate PDF on-demand for a saved resume.

    Returns: PDF blob (same as /api/generate)
    """
    with tempfile.TemporaryDirectory() as temp_dir:
        try:
            user_id = request.user_id
            temp_dir_path = Path(temp_dir)

            # Load resume data
            result = (
                supabase.table("resumes")
                .select("*")
                .eq("id", resume_id)
                .eq("user_id", user_id)
                .is_("deleted_at", "null")
                .execute()
            )

            if not result.data:
                return jsonify({"success": False, "error": "Resume not found"}), 404

            resume = result.data[0]

            # Load icons
            icons_result = (
                supabase.table("resume_icons")
                .select("filename, storage_path")
                .eq("resume_id", resume_id)
                .execute()
            )

            # Create session directory for icons
            session_id = str(uuid.uuid4())
            session_icons_dir = temp_dir_path / "icons"
            session_icons_dir.mkdir(parents=True, exist_ok=True)

            # Download icons from storage
            failed_icons = []
            for icon in icons_result.data:
                icon_path = _path_within(session_icons_dir, icon["filename"] or "")
                if not icon_path:
                    failed_icons.append(icon["filename"])
                    continue
                success = download_icon_from_storage(
                    icon["storage_path"], str(icon_path)
                )
                if not success:
                    failed_icons.append(icon["filename"])
                    logging.error(
                        f"Failed to download icon: {icon['filename']} from {icon['storage_path']}"
                    )

            # Fail fast if any icons missing
            if failed_icons:
                error_msg = (
                    f"Unable to load {len(failed_icons)} icon(s) from cloud storage: {', '.join(failed_icons)}. "
                    f"Icons may not have been properly saved when the resume was created. "
                    f"Please edit the resume and re-upload the missing icons."
                )
                logging.error(f"Preview generation failed: {error_msg}")
                return jsonify({"success": False, "error": error_msg}), 500

            # Prepare YAML data
            yaml_data = {
                "template": resume.get("template_id"),
                "contact_info": resume.get("contact_info", {}),
                "sections": resume.get("sections", []),
            }

            # Normalize sections
            yaml_data = normalize_sections(yaml_data)

            # Icon validation and copying for icon-supporting templates
            template_id = resume.get("template_id", "modern")
            uses_icons = template_id == "modern-with-icons"

            # Always copy base contact icons that are hardcoded in templates
            # These are required for all modern template variants (with and without content icons)
            base_contact_icons = [
                "location.png",
                "email.png",
                "phone.png",
                "linkedin.png",
                "github.png",
                "twitter.png",
                "website.png",
                "pinterest.png",
                "medium.png",
                "youtube.png",
                "stackoverflow.png",
                "behance.png",
                "dribbble.png",
            ]

            for icon_name in base_contact_icons:
                default_icon_path = ICONS_DIR / icon_name
                if default_icon_path.exists():
                    session_icon_path = session_icons_dir / icon_name
                    shutil.copy2(default_icon_path, session_icon_path)
                    logging.debug(f"Copied base contact icon: {icon_name}")
                else:
                    logging.warning(f"Base contact icon not found: {icon_name}")

            # Extract content icons (from Experience, Education, Certifications, etc.) only for icon-supporting templates
            if uses_icons:
                referenced_icons = extract_icons_from_yaml(yaml_data)
                logging.debug(
                    f"Found {len(referenced_icons)} referenced icons in resume data"
                )

                # Validate and copy default icons
                missing_icons = []
                for icon_name in referenced_icons:
                    # Skip if already copied as base contact icon
                    if icon_name in base_contact_icons:
                        continue

                    # Check if user uploaded this icon (already downloaded from storage above)
                    user_icon_path = _path_within(session_icons_dir, icon_name)
                    default_icon_path = _path_within(ICONS_DIR, icon_name)
                    if not user_icon_path or not default_icon_path:
                        missing_icons.append(icon_name)
                        continue
                    if user_icon_path.exists():
                        logging.debug(
                            f"Icon already in session: {icon_name} (user-uploaded)"
                        )
                        continue

                    # Try to copy from default icons directory
                    if default_icon_path.exists():
                        session_icon_path = session_icons_dir / icon_name
                        shutil.copy2(default_icon_path, session_icon_path)
                        logging.debug(f"Copied default icon: {icon_name}")
                    else:
                        # Icon not found in storage or /icons/ directory
                        missing_icons.append(icon_name)
                        logging.error(
                            f"Icon not found: {icon_name} (not in storage or /icons/)"
                        )

                # Return error if any icons are missing
                if missing_icons:
                    error_msg = (
                        f"Missing {len(missing_icons)} icon(s) required for PDF generation: {', '.join(missing_icons)}. "
                        f"These icons were referenced in your resume but are not available. "
                        f"Please edit this resume to either upload the missing icons or remove them from your sections."
                    )
                    logging.error(f"PDF generation blocked: {error_msg}")
                    return (
                        jsonify(
                            {
                                "success": False,
                                "error": error_msg,
                                "missing_icons": missing_icons,
                            }
                        ),
                        400,
                    )

            # Write YAML to temp file
            yaml_path = temp_dir_path / "resume.yaml"
            with open(yaml_path, "w") as f:
                yaml.dump(yaml_data, f)

            # Generate PDF
            timestamp = datetime.now().strftime("%Y%m%d_%H_%M_%S")
            output_path = temp_dir_path / f"Resume_{timestamp}.pdf"

            template_id = resume.get("template_id", "modern")
            actual_template = TEMPLATE_DIR_MAP.get(template_id, "modern")

            # Generate PDF using appropriate method
            if actual_template == "classic":
                generate_classic_pdf(
                    yaml_data, str(session_icons_dir), str(output_path), actual_template
                )
            else:
                generate_modern_pdf(
                    yaml_data, yaml_path, session_icons_dir, output_path, session_id, actual_template
                )

            if not output_path.exists():
                raise FileNotFoundError("PDF file was not generated")

            # Generate thumbnail from PDF (piggyback strategy)
            try:
                thumbnail_url = generate_thumbnail_from_pdf(
                    str(output_path), user_id, resume_id
                )
                if thumbnail_url:
                    # Update resume with thumbnail URL and generation timestamp.
                    # updated_at is NOT included — without the DB trigger, it is
                    # preserved automatically for metadata-only changes.
                    current_time = datetime.now(timezone.utc).isoformat()
                    supabase.table("resumes").update(
                        {
                            "thumbnail_url": thumbnail_url,
                            "pdf_generated_at": current_time,
                        }
                    ).eq("id", resume_id).execute()
                    logging.info(
                        f"Thumbnail generated and saved for resume {resume_id}"
                    )
                else:
                    logging.warning(
                        f"Thumbnail generation failed for resume {resume_id}, but continuing with PDF"
                    )
            except Exception as thumb_error:
                # Don't fail PDF generation if thumbnail fails
                logging.error(f"Error during thumbnail generation: {thumb_error}")

            # Return PDF
            return send_file(
                output_path,
                as_attachment=not _is_preview_request(),  # inline for preview, attachment for download
                mimetype="application/pdf",
                download_name=f"{resume.get('title', 'Resume')}_{timestamp}.pdf",
            )

        except Exception as e:
            logging.error(f"Error generating PDF for saved resume: {e}")
            return jsonify({"success": False, "error": "Failed to generate PDF"}), 500


@app.route("/api/resumes/<resume_id>/thumbnail", methods=["POST"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def generate_thumbnail_for_resume(resume_id):
    """
    Generate thumbnail on-demand for a saved resume.

    This endpoint generates a PDF and extracts a thumbnail without returning the PDF.
    Designed to be called asynchronously when the user navigates away from the editor.

    Returns:
        {
            "success": true,
            "thumbnail_url": "https://...",
            "pdf_generated_at": "2025-12-24T..."
        }
    """
    with tempfile.TemporaryDirectory() as temp_dir:
        try:
            user_id = request.user_id
            temp_dir_path = Path(temp_dir)

            # Load resume data
            result = (
                supabase.table("resumes")
                .select("*")
                .eq("id", resume_id)
                .eq("user_id", user_id)
                .is_("deleted_at", "null")
                .execute()
            )

            if not result.data:
                return jsonify({"success": False, "error": "Resume not found"}), 404

            resume = result.data[0]

            # Load icons
            icons_result = (
                supabase.table("resume_icons")
                .select("filename, storage_path")
                .eq("resume_id", resume_id)
                .execute()
            )

            # Create session directory for icons
            session_id = str(uuid.uuid4())
            session_icons_dir = temp_dir_path / "icons"
            session_icons_dir.mkdir(parents=True, exist_ok=True)

            # Download icons from storage
            failed_icons = []
            for icon in icons_result.data:
                icon_path = _path_within(session_icons_dir, icon["filename"] or "")
                if not icon_path:
                    failed_icons.append(icon["filename"])
                    continue
                success = download_icon_from_storage(
                    icon["storage_path"], str(icon_path)
                )
                if not success:
                    failed_icons.append(icon["filename"])
                    logging.error(
                        f"Failed to download icon: {icon['filename']} from {icon['storage_path']}"
                    )

            # Log warning if any icons failed, but continue with graceful degradation
            if failed_icons:
                warning_msg = (
                    f"Unable to load {len(failed_icons)} icon(s) from cloud storage: {', '.join(failed_icons)}. "
                    f"Continuing with available icons. PDF will be generated with missing icons."
                )
                logging.warning(f"Thumbnail generation degraded: {warning_msg}")
                # Continue execution - don't fail fast
                # Icons will be missing from PDF, but thumbnail will still generate

            # Prepare YAML data
            yaml_data = {
                "template": resume.get("template_id"),
                "contact_info": resume.get("contact_info", {}),
                "sections": resume.get("sections", []),
            }

            # Normalize sections
            yaml_data = normalize_sections(yaml_data)

            # Icon validation and copying for icon-supporting templates
            template_id = resume.get("template_id", "modern")
            uses_icons = template_id == "modern-with-icons"

            # Always copy base contact icons that are hardcoded in templates
            # These are required for all modern template variants (with and without content icons)
            base_contact_icons = [
                "location.png",
                "email.png",
                "phone.png",
                "linkedin.png",
                "github.png",
                "twitter.png",
                "website.png",
                "pinterest.png",
                "medium.png",
                "youtube.png",
                "stackoverflow.png",
                "behance.png",
                "dribbble.png",
            ]

            for icon_name in base_contact_icons:
                default_icon_path = ICONS_DIR / icon_name
                if default_icon_path.exists():
                    session_icon_path = session_icons_dir / icon_name
                    shutil.copy2(default_icon_path, session_icon_path)
                    logging.debug(f"Copied base contact icon: {icon_name}")
                else:
                    logging.warning(f"Base contact icon not found: {icon_name}")

            # Extract content icons (from Experience, Education, Certifications, etc.) only for icon-supporting templates
            if uses_icons:
                referenced_icons = extract_icons_from_yaml(yaml_data)
                logging.debug(
                    f"Found {len(referenced_icons)} referenced icons in resume data"
                )

                # Validate and copy default icons
                missing_icons = []
                for icon_name in referenced_icons:
                    # Skip if already copied as base contact icon
                    if icon_name in base_contact_icons:
                        continue

                    # Check if user uploaded this icon (already downloaded from storage above)
                    user_icon_path = _path_within(session_icons_dir, icon_name)
                    default_icon_path = _path_within(ICONS_DIR, icon_name)
                    if not user_icon_path or not default_icon_path:
                        missing_icons.append(icon_name)
                        continue
                    if user_icon_path.exists():
                        logging.debug(
                            f"Icon already in session: {icon_name} (user-uploaded)"
                        )
                        continue

                    # Try to copy from default icons directory
                    if default_icon_path.exists():
                        session_icon_path = session_icons_dir / icon_name
                        shutil.copy2(default_icon_path, session_icon_path)
                        logging.debug(f"Copied default icon: {icon_name}")
                    else:
                        # Icon not found in storage or /icons/ directory
                        missing_icons.append(icon_name)
                        logging.error(
                            f"Icon not found: {icon_name} (not in storage or /icons/)"
                        )

                # Return error if any icons are missing
                if missing_icons:
                    error_msg = (
                        f"Missing {len(missing_icons)} icon(s) required for PDF generation: {', '.join(missing_icons)}. "
                        f"These icons were referenced in your resume but are not available. "
                        f"Please edit this resume to either upload the missing icons or remove them from your sections."
                    )
                    logging.error(f"PDF generation blocked: {error_msg}")
                    return (
                        jsonify(
                            {
                                "success": False,
                                "error": error_msg,
                                "missing_icons": missing_icons,
                            }
                        ),
                        400,
                    )

            # Write YAML to temp file
            yaml_path = temp_dir_path / "resume.yaml"
            with open(yaml_path, "w") as f:
                yaml.dump(yaml_data, f)

            # Generate PDF
            timestamp = datetime.now().strftime("%Y%m%d_%H_%M_%S")
            output_path = temp_dir_path / f"Resume_{timestamp}.pdf"

            template_id = resume.get("template_id", "modern")
            actual_template = TEMPLATE_DIR_MAP.get(template_id, "modern")

            # Generate PDF using appropriate method
            if actual_template == "classic":
                generate_classic_pdf(
                    yaml_data, str(session_icons_dir), str(output_path), actual_template
                )
            else:
                generate_modern_pdf(
                    yaml_data, yaml_path, session_icons_dir, output_path, session_id, actual_template
                )

            if not output_path.exists():
                raise FileNotFoundError("PDF file was not generated")

            # Generate thumbnail from PDF
            thumbnail_url = generate_thumbnail_from_pdf(
                str(output_path), user_id, resume_id
            )

            if not thumbnail_url:
                return (
                    jsonify(
                        {"success": False, "error": "Failed to generate thumbnail"}
                    ),
                    500,
                )

            # Update resume with thumbnail URL and generation timestamp.
            # updated_at is NOT included — without the DB trigger, it is
            # preserved automatically for metadata-only changes.
            current_time = datetime.now(timezone.utc).isoformat()
            supabase.table("resumes").update(
                {
                    "thumbnail_url": thumbnail_url,
                    "pdf_generated_at": current_time,
                }
            ).eq("id", resume_id).execute()

            logging.info(f"Thumbnail generated successfully for resume {resume_id}")
            logging.debug(
                f"Thumbnail endpoint response - pdf_generated_at: {current_time}"
            )
            logging.debug(f"Database update successful for resume {resume_id}")

            return (
                jsonify(
                    {
                        "success": True,
                        "thumbnail_url": thumbnail_url,
                        "pdf_generated_at": current_time,
                    }
                ),
                200,
            )

        except Exception as e:
            error_classification = classify_thumbnail_error(e)
            logging.error(
                f"Error generating thumbnail for resume {resume_id}: {e} "
                f"(retryable={error_classification['retryable']}, type={error_classification['error_type']})"
            )

            if error_classification["retryable"]:
                # Return success with null thumbnail - frontend will retry
                return (
                    jsonify(
                        {
                            "success": True,
                            "thumbnail_url": None,
                            "pdf_generated_at": None,
                            "retryable": True,
                            "error_type": error_classification["error_type"],
                        }
                    ),
                    200,
                )
            else:
                # Permanent error - return error but don't expect retry
                return (
                    jsonify(
                        {
                            "success": False,
                            "error": error_classification.get("user_message", str(e)),
                            "retryable": False,
                        }
                    ),
                    500,
                )


# User Preferences API Endpoints


@app.route("/api/user/preferences", methods=["GET"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def get_user_preferences():
    """
    Get user preferences including last_edited_resume_id.

    Response:
        {
            "success": true,
            "preferences": {
                "user_id": "uuid",
                "last_edited_resume_id": "uuid" | null,
                "preferences": {...}
            }
        }
    """
    try:
        user_id = request.user_id

        # Query user preferences
        result = (
            supabase.table("user_preferences")
            .select("*")
            .eq("user_id", user_id)
            .execute()
        )

        if result.data:
            return jsonify({"success": True, "preferences": result.data[0]}), 200
        else:
            # Create default preferences if not exists
            default_prefs = {
                "user_id": user_id,
                "last_edited_resume_id": None,
                "preferences": {},
            }

            supabase.table("user_preferences").insert(default_prefs).execute()

            return jsonify({"success": True, "preferences": default_prefs}), 200

    except Exception as e:
        logging.error(f"Error getting user preferences: {e}")
        return jsonify({"success": False, "error": "Failed to get preferences"}), 500


@app.route("/api/user/preferences", methods=["POST"])
@require_auth
@retry_on_connection_error(max_retries=3, backoff_factor=0.5)
def update_user_preferences():
    """
    Update user preferences (e.g., last_edited_resume_id).

    Request JSON:
        {
            "last_edited_resume_id": "uuid",
            "preferences": {...}  // optional
        }

    Response:
        {
            "success": true,
            "message": "Preferences updated"
        }
    """
    try:
        user_id = request.user_id
        data = request.get_json()

        if not data:
            return jsonify({"success": False, "error": "No data provided"}), 400

        # Prepare update data
        prefs_data = {
            "user_id": user_id,
            "last_edited_resume_id": data.get("last_edited_resume_id"),
            "preferences": data.get("preferences", {}),
        }

        # Upsert preferences
        supabase.table("user_preferences").upsert(prefs_data).execute()

        logging.info(f"Updated preferences for user {user_id}")

        return jsonify({"success": True, "message": "Preferences updated"}), 200

    except Exception as e:
        logging.error(f"Error updating user preferences: {e}")
        return jsonify({"success": False, "error": "Failed to update preferences"}), 500


# ===== Job Search (job feeds: see job_feeds.py) =====

ADZUNA_SUPPORTED_COUNTRIES = ADZUNA_COUNTRIES

# Last good result per search, served as "stale" only when every feed is
# exhausted or failing. Separate from the 15-minute cache below.
_saved_job_results: dict = {}
_SAVED_JOB_RESULTS_TTL = 24 * 3600
# ponytail: per-worker memory with a fixed cap (oldest evicted first); move to
# Redis if several workers need to share results.
_JOB_CACHE_MAX_ENTRIES = 500


def _cache_put(cache: dict, key, data, now: float, ttl: float) -> None:
    """Store {"ts", "data"}, dropping expired entries and the oldest past the cap."""
    for k in [k for k, v in cache.items() if now - v["ts"] >= ttl]:
        del cache[k]
    cache.pop(key, None)
    while len(cache) >= _JOB_CACHE_MAX_ENTRIES:
        del cache[next(iter(cache))]
    cache[key] = {"ts": now, "data": data}


def _job_fallback(key: str, feeds: list, context, now: float, engine) -> dict:
    """No feed could answer: last saved result (stale), else a refreshing state."""
    saved = _saved_job_results.get(key)
    if saved and now - saved["ts"] < _SAVED_JOB_RESULTS_TTL:
        fetched_at = datetime.fromtimestamp(saved["ts"], timezone.utc).isoformat()
        return {**engine.rank(saved["data"], context), "status": "stale", "fetchedAt": fetched_at}
    return {
        "count": 0,
        "jobs": [],
        "ai_terms_used": [],
        "total_available": 0,
        "status": "refreshing",
        "searchUrl": feeds[0].search_url(context.query, context.location, context.country),
    }


# MatchContext fields used only for scoring, never sent to a feed
_RESUME_CONTEXT_FIELDS = {"skills", "seniority_level", "years_experience"}

# Freshness cache for job search responses, GET and POST (15 minutes)
_adzuna_cache = {}
_ADZUNA_CACHE_TTL = 900  # seconds

# Per-IP rate limits so scripted callers can't burn the Adzuna daily quota or
# the OpenAI tier-3 fallback. Uses the generic _rate_limited() bucket limiter.
JOBS_SEARCH_RATE_LIMIT = 60
JOBS_SUGGEST_ROLES_RATE_LIMIT = 20
JOBS_PAGE_RATE_LIMIT = 60
JOBS_RATE_WINDOW_SECONDS = 600
_JOBS_RATE_LIMIT_ERROR = "Too many searches — try again in a few minutes"


def _client_ip() -> str:
    """Cloudflare's client IP header, else the socket address (local dev)."""
    return request.headers.get("CF-Connecting-IP") or request.remote_addr or "unknown"


def _jobs_rate_limited(bucket: str, limit: int):
    """None if under budget, else the 429 response to return."""
    if _rate_limited(bucket, _client_ip(), limit, JOBS_RATE_WINDOW_SECONDS):
        return jsonify({"success": False, "error": _JOBS_RATE_LIMIT_ERROR}), 429
    return None


def _capped_str(value, max_len: int = 100) -> str:
    return (value or "")[:max_len]


def _clamped_int(value: int, low: int, high: int) -> int:
    return max(low, min(high, value))


@app.route("/api/jobs/availability", methods=["GET"])
def jobs_availability():
    """
    Whether the jobs feature should show for this visitor, from Cloudflare's
    CF-IPCountry. No header (local dev, not behind Cloudflare) fails open.
    XX (unknown) and T1 (Tor) match no feed, so they come out unsupported.
    """
    country = (request.headers.get("CF-IPCountry") or "").strip().lower() or None
    if country is None:
        return jsonify({"available": True, "country": None})
    # Cloudflare sends GB; Adzuna's code is also gb, so no mapping needed.
    available = any(f.configured and country in f.countries for f in (AdzunaFeed.from_env(),))
    return jsonify({"available": available, "country": country})


@app.route("/api/jobs/search", methods=["GET", "POST"])
def search_jobs():
    """
    Proxy endpoint for Adzuna job search API.

    GET: Legacy passthrough (backward compat, no re-ranking)
    POST: 3-tier search with scoring via JobMatchEngine
    """
    limited = _jobs_rate_limited("jobs_search", JOBS_SEARCH_RATE_LIMIT)
    if limited:
        return limited
    if request.method == "POST":
        return _search_jobs_post()
    return _search_jobs_get()


def _search_jobs_post():
    """POST handler: 3-tier search with resume-context scoring."""
    from job_engine import JobMatchEngine, MatchContext

    body = request.get_json(silent=True) or {}
    query = _capped_str((body.get("query") or "").strip())
    if not query:
        return jsonify({"success": False, "error": "query is required"}), 400

    country = (body.get("country") or "us").strip().lower()
    if country not in ADZUNA_SUPPORTED_COUNTRIES:
        country = "us"

    feeds = [f for f in (AdzunaFeed.from_env(),) if f.configured]
    if not feeds:
        logging.warning("No job feed configured")
        return jsonify({"success": False, "error": "Job search not configured"}), 502

    sort_by = (body.get("sort_by") or "relevance").strip()
    if sort_by not in ("relevance", "salary", "date"):
        sort_by = "relevance"

    try:
        context = MatchContext(
            query=query,
            location=_capped_str((body.get("location") or "").strip()),
            country=country,
            category=(body.get("category") or "").strip().lower(),
            skills=(body.get("skills") or [])[:30],
            seniority_level=(body.get("seniority_level") or "").strip(),
            years_experience=int(body.get("years_experience") or 0),
            salary_min=int(body.get("salary_min") or 0),
            title_only=bool(body.get("title_only")),
            max_days_old=int(body.get("max_days_old") or 0),
            full_time=bool(body.get("full_time")),
            permanent=bool(body.get("permanent")),
            sort_by=sort_by,
            # Advanced filters
            distance=_clamped_int(int(body.get("distance") or 0), 0, 200),
            contract=bool(body.get("contract")),
            part_time=bool(body.get("part_time")),
            salary_max=int(body.get("salary_max") or 0),
            sort_dir=(body.get("sort_dir") or "").strip(),
            what_exclude=_capped_str((body.get("what_exclude") or "").strip()),
            company=_capped_str((body.get("company") or "").strip()),
            what_phrase=(body.get("what_phrase") or "").strip(),
            page=_clamped_int(int(body.get("page") or 1), 1, 10),
            results_per_page=min(max(int(body.get("results_per_page") or 20), 1), 50),
        )
    except (ValueError, TypeError) as e:
        return jsonify({"success": False, "error": f"Invalid parameter: {e}"}), 400

    # Cache and saved results hold unscored feed results, keyed on the feed
    # query only, and are ranked per resume on the way out. Key before
    # fetching: the engine relaxes title_only on the context.
    query_key = json.dumps(
        {k: v for k, v in dataclasses.asdict(context).items() if k not in _RESUME_CONTEXT_FIELDS},
        sort_keys=True,
    )
    engine = JobMatchEngine(feeds, supabase=supabase)
    try:
        cached = _adzuna_cache.get(query_key)
        if cached and (time.time() - cached["ts"]) < _ADZUNA_CACHE_TTL:
            fetched = cached["data"]
        else:
            fetched = engine.fetch(context)
            now = time.time()
            if not fetched["jobs"] and not engine.feed_answered:
                data = _job_fallback(query_key, feeds, context, now, engine)
                return jsonify({"success": True, "data": data})
            _cache_put(_saved_job_results, query_key, fetched, now, _SAVED_JOB_RESULTS_TTL)
            _cache_put(_adzuna_cache, query_key, fetched, now, _ADZUNA_CACHE_TTL)
        data = engine.rank(fetched, context)
        data["status"] = "fresh"
        return jsonify({"success": True, "data": data})
    except Exception as e:
        logging.error(f"Job match engine error: {e}")
        return (
            jsonify({"success": False, "error": "Job search temporarily unavailable"}),
            502,
        )


def _search_jobs_get():
    """GET handler: legacy passthrough (backward compat, no re-ranking)."""
    from job_engine import MatchContext

    query = _capped_str(request.args.get("query", "").strip())
    if not query:
        return jsonify({"success": False, "error": "query parameter is required"}), 400

    country = request.args.get("country", "us").strip().lower()
    if country not in ADZUNA_SUPPORTED_COUNTRIES:
        country = "us"

    feed = AdzunaFeed.from_env()
    if not feed.configured:
        logging.warning("No job feed configured")
        return jsonify({"success": False, "error": "Job search not configured"}), 502

    arg = lambda name: request.args.get(name, "").strip()  # noqa: E731
    sort_by = arg("sort_by") or "relevance"
    try:
        context = MatchContext(
            query=query,
            location=_capped_str(arg("location")),
            country=country,
            category=arg("category").lower(),
            what_or=arg("what_or"),
            title_only=bool(arg("title_only")),
            max_days_old=int(arg("max_days_old") or 0),
            salary_min=int(arg("salary_min") or 0),
            full_time=bool(arg("full_time")),
            permanent=bool(arg("permanent")),
            sort_by=sort_by if sort_by in ("relevance", "salary", "date") else "relevance",
            page=min(max(int(arg("page") or 1), 1), 5),
            results_per_page=10,
        )
    except ValueError as e:
        return jsonify({"success": False, "error": f"Invalid parameter: {e}"}), 400

    cache_key = (query.lower(), context.location.lower(), context.what_or.lower(),
                 *(str(getattr(context, f)) for f in (
                     "country", "category", "page", "title_only", "max_days_old",
                     "salary_min", "full_time", "permanent", "sort_by")))
    now = time.time()
    cached = _adzuna_cache.get(cache_key)
    if cached and (now - cached["ts"]) < _ADZUNA_CACHE_TTL:
        return jsonify({"success": True, "data": cached["data"]})

    try:
        if is_exhausted(feed.name):
            raise FeedError("quota exhausted for today")
        jobs, count = feed.search(context, query)
    except FeedQuotaExceeded:
        mark_exhausted(feed.name)
        return (
            jsonify({"success": False, "error": "Job search temporarily unavailable"}),
            502,
        )
    except FeedError as e:
        logging.error(f"Job feed error: {e}")
        return (
            jsonify({"success": False, "error": "Job search temporarily unavailable"}),
            502,
        )

    for job in jobs:
        job.pop("_description", None)
    data = {"count": count, "jobs": jobs, "status": "fresh"}
    _cache_put(_adzuna_cache, cache_key, data, now, _ADZUNA_CACHE_TTL)
    return jsonify({"success": True, "data": data})


# ===== AI Role Suggestions =====

_suggestion_cache: dict[str, tuple[dict, float]] = {}
_SUGGESTION_CACHE_TTL = 900  # 15 minutes


@app.route("/api/jobs/suggest-roles", methods=["POST"])
def suggest_roles():
    """
    Suggest alternative job roles based on title, skills, and career history.
    Calls the suggest-roles Supabase Edge Function with 15-min in-memory cache.
    Gracefully returns the original title on any failure.
    """
    limited = _jobs_rate_limited("jobs_suggest_roles", JOBS_SUGGEST_ROLES_RATE_LIMIT)
    if limited:
        return limited
    body = request.get_json(silent=True) or {}
    title = (body.get("title") or "").strip()
    if not title:
        return jsonify(
            {
                "success": True,
                "primary_role": "",
                "alternative_roles": [],
                "confidence": 0,
            }
        )

    skills = body.get("skills") or []
    experience_titles = body.get("experience_titles") or []

    # Build cache key from all inputs (lowercase, sorted)
    cache_key = json.dumps(
        {
            "title": title.lower(),
            "skills": sorted(s.lower() for s in skills if isinstance(s, str)),
            "experience_titles": [
                t.lower() for t in experience_titles if isinstance(t, str)
            ],
        },
        sort_keys=True,
    )

    now = time.time()
    cached = _suggestion_cache.get(cache_key)
    if cached and (now - cached[1]) < _SUGGESTION_CACHE_TTL:
        return jsonify({"success": True, **cached[0]})

    fallback = {"primary_role": title, "alternative_roles": [], "confidence": 0}

    internal_key = os.environ.get("INTERNAL_FN_KEY")
    if not supabase or not internal_key:
        return jsonify({"success": True, **fallback})

    try:
        response = supabase.functions.invoke(
            "suggest-roles",
            invoke_options={
                "headers": {"x-internal-key": internal_key},
                "body": {
                    "title": title,
                    "skills": skills,
                    "experience_titles": experience_titles,
                },
            },
        )

        # supabase-py returns bytes or str or dict
        if isinstance(response, bytes):
            data = json.loads(response.decode("utf-8"))
        elif isinstance(response, str):
            data = json.loads(response)
        elif isinstance(response, dict):
            data = response
        else:
            logging.warning(f"Unexpected suggest-roles response type: {type(response)}")
            return jsonify({"success": True, **fallback})

        if not data.get("success"):
            logging.warning(f"suggest-roles returned error: {data.get('error')}")
            return jsonify({"success": True, **fallback})

        result = {
            "primary_role": data.get("primary_role", title),
            "alternative_roles": data.get("alternative_roles", []),
            "confidence": data.get("confidence", 0),
        }
        _suggestion_cache[cache_key] = (result, now)
        return jsonify({"success": True, **result})

    except Exception as e:
        logging.warning(f"suggest-roles call failed (graceful skip): {e}")
        return jsonify({"success": True, **fallback})


@app.errorhandler(404)
def not_found(e):
    """
    Handle 404 errors by serving the React app's index.html with a proper 404 status.
    """
    return send_from_directory(app.static_folder, "index.html"), 404


@app.errorhandler(500)
def internal_server_error(e):
    """
    Handle 500 errors by providing a JSON response or redirecting to a specific route.
    """
    return (
        jsonify({"success": False, "error": "An internal server error occurred."}),
        500,
    )


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)
