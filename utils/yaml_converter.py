"""
YAML Converter Utility

Converts resume JSON (from database JSONB) to YAML string format.
Used for PDF generation where the template engine expects YAML input.

This allows us to store data as JSONB in the database (queryable, type-safe)
while still supporting YAML for the PDF generation pipeline.
"""

import re
from typing import Any, Dict

import yaml

try:
    from yaml import CSafeLoader as SafeLoader
except ImportError:
    from yaml import SafeLoader


def fast_yaml_load(stream):
    """
    A significantly faster alternative to yaml.safe_load.
    Uses C-based CSafeLoader if available (~10x speedup).
    """
    return yaml.load(stream, Loader=SafeLoader)


def json_to_yaml_structure(resume_data: Dict[str, Any]) -> str:
    """
    Convert resume JSON (from database JSONB) to YAML string.
    Used only for PDF generation (template engine expects YAML).

    Args:
        resume_data: Dictionary with keys:
            - template_id (str): Template identifier
            - contact_info (dict): Contact information
            - sections (list): Resume sections array

    Returns:
        str: YAML string compatible with existing resume templates

    Example:
        >>> resume = {
        ...     'template_id': 'modern-with-icons',
        ...     'contact_info': {'name': 'John Doe', 'email': 'john@example.com'},
        ...     'sections': [{'name': 'Experience', 'type': 'experience', 'content': []}]
        ... }
        >>> yaml_str = json_to_yaml_structure(resume)
        >>> print(yaml_str)
        template: modern-with-icons
        contact_info:
          name: John Doe
          email: john@example.com
        sections:
          - name: Experience
            type: experience
            content: []
    """

    # Build YAML structure matching template expectations
    yaml_structure = {
        "template": resume_data.get("template_id", "modern-with-icons"),
        "contact_info": resume_data.get("contact_info", {}),
        "sections": resume_data.get("sections", []),
    }

    # Convert to YAML string
    yaml_string = yaml.dump(
        yaml_structure,
        default_flow_style=False,
        allow_unicode=True,
        sort_keys=False,
        width=float("inf"),  # Prevent line wrapping
    )

    return yaml_string


def yaml_to_json_structure(yaml_string: str) -> Dict[str, Any]:
    """
    Convert YAML string back to JSON structure.
    Useful for importing YAML files into the database.

    Args:
        yaml_string: YAML resume data

    Returns:
        dict: JSON structure with template_id, contact_info, sections

    Example:
        >>> yaml_str = '''
        ... template: modern-with-icons
        ... contact_info:
        ...   name: John Doe
        ... sections: []
        ... '''
        >>> data = yaml_to_json_structure(yaml_str)
        >>> data['template_id']
        'modern-with-icons'
    """

    # Parse YAML
    parsed = fast_yaml_load(yaml_string)

    if not parsed:
        raise ValueError("Empty or invalid YAML")

    # Convert to JSON structure
    json_structure = {
        "template_id": parsed.get("template", "modern-with-icons"),
        "contact_info": parsed.get("contact_info", {}),
        "sections": parsed.get("sections", []),
    }

    return json_structure


def _is_blank(value):
    """True for None, whitespace-only strings, and lists/dicts of only blanks.

    Dict keys `icon` and `id` don't count: an entry with just an icon is empty.
    """
    if value is None:
        return True
    if isinstance(value, str):
        return not value.strip()
    if isinstance(value, list):
        return all(_is_blank(v) for v in value)
    if isinstance(value, dict):
        return all(_is_blank(v) for k, v in value.items() if k not in ("icon", "id"))
    return False


def _drop_blank_items(value):
    """Copy of value with blank items removed from every list."""
    if isinstance(value, list):
        return [_drop_blank_items(v) for v in value if not _is_blank(v)]
    if isinstance(value, dict):
        return {k: _drop_blank_items(v) for k, v in value.items()}
    return value


def drop_empty_sections(sections):
    """Sections to print: blank entries removed, sections left with no content dropped.

    Render-time only; returns new objects and leaves the input unchanged.
    """
    kept = []
    for section in sections or []:
        content = _drop_blank_items(section.get("content"))
        if not _is_blank(content):
            kept.append({**section, "content": content})
    return kept


# A unit is one escape _escape_latex emits (\textbackslash{}, \&, {-}) or a doubled markdown
# marker (**, __, ~~, ++), so a break never lands inside either. Atomic so the regex can't
# backtrack into a command and split it.
_LATEX_UNIT = r"(?>\\[a-zA-Z]+\{\}|\\.|\{-\}|\*\*|__|~~|\+\+|\S)"
_EVERY_20_UNITS = re.compile(_LATEX_UNIT + r"{20}(?=\S)")


def break_long_tokens(value):
    r"""Let LaTeX wrap unbroken runs (long URLs, "AAAA..."): add \allowbreak{} every 20 units
    in runs of 25+ characters of already-escaped text. Markdown link targets "](url)" stay
    intact so \href gets the real URL. Walks dicts and lists.
    """
    if isinstance(value, dict):
        return {k: break_long_tokens(v) for k, v in value.items()}
    if isinstance(value, list):
        return [break_long_tokens(v) for v in value]
    if not isinstance(value, str):
        return value
    parts = re.split(r"(\]\([^)]*\))", value)
    parts[::2] = [
        re.sub(r"\S{25,}", lambda m: _EVERY_20_UNITS.sub(r"\g<0>\\allowbreak{}", m.group()), p)
        for p in parts[::2]
    ]
    return "".join(parts)
