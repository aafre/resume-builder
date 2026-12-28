import re

from markupsafe import Markup, escape

# "_" and "++" are also ordinary text: snake_case, C++, Notepad++. They only open
# formatting at the start of a word. Mirrored in resume-builder-ui/src/utils/tiptapConfig.ts.
BOLD_UNDERSCORE = r"(?<!\w)__(?=\S)(.+?)__(?!\w)"
ITALIC_UNDERSCORE = r"(?<!\w)_(?=\S)(.+?)_(?!\w)"
UNDERLINE = r"(?<![\w+])\+\+(?=\S)(.+?)\+\+(?!\+)"

_LINK_SCHEMES = ("http://", "https://", "mailto:")


def link_target(url):
    """The address a link may open: https:// added to a bare domain, None for javascript:, file:, data:."""
    url = url.strip()
    if url.lower().startswith(_LINK_SCHEMES):
        return url
    return None if re.match(r"[a-z][a-z0-9+.-]*:", url, re.I) else "https://" + url


def outside_link_targets(pattern, text, convert):
    """Run ``convert`` on ``text`` with every ``pattern`` match (a link's address) left as it is.

    Without this, the bold/italic rules turn https://x.com/a_b_c into https://x.com/a<em>b</em>c.
    """
    kept = []

    def stash(match):
        kept.append(match.group())
        return f"\x00{len(kept) - 1}\x00"

    converted = convert(re.sub(pattern, stash, text.replace("\x00", "")))
    return re.sub(r"\x00(\d+)\x00", lambda m: kept[int(m.group(1))], converted)


def convert_markdown_links_to_html(text):
    """
    Convert Markdown-style links [text](url) to HTML <a> tags.

    Args:
        text: String that may contain markdown links

    Returns:
        String with markdown links converted to HTML anchor tags

    Example:
        "Visit [Google](https://google.com)" -> "Visit <a href=\"https://google.com\">Google</a>"
    """
    if not text or not isinstance(text, str):
        return text

    # Escape once (no-op for Markup); the anchor is built from already-escaped parts
    text = escape(text)

    def _anchor(m):
        label, url = m.group(1), link_target(m.group(2))
        return f'<a href="{url}">{label}</a>' if url else label

    return Markup(re.sub(r"\[([^\]]+)\]\(([^\)]+)\)", _anchor, text))


def convert_markdown_formatting_to_html(text):
    """
    Convert Markdown-style formatting to HTML tags.

    Supports:
    - Bold: **text** or __text__ → <strong>text</strong>
    - Italic: *text* or _text_ → <em>text</em>
    - Strikethrough: ~~text~~ → <s>text</s>
    - Underline: ++text++ → <u>text</u> (custom syntax, not standard markdown)

    Args:
        text: String that may contain markdown formatting

    Returns:
        String with markdown formatting converted to HTML tags

    Example:
        "This is **bold** and *italic*" -> "This is <strong>bold</strong> and <em>italic</em>"
    """
    if not text or not isinstance(text, str):
        return text

    def apply_rules(text):
        # Process in specific order to avoid conflicts
        # 1. Bold with ** (must come before single *)
        text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)

        # 2. Bold with __ (must come before single _)
        text = re.sub(BOLD_UNDERSCORE, r"<strong>\1</strong>", text)

        # 3. Italic with * (after ** is processed)
        text = re.sub(r"\*(.+?)\*", r"<em>\1</em>", text)

        # 4. Italic with _ (after __ is processed)
        text = re.sub(ITALIC_UNDERSCORE, r"<em>\1</em>", text)

        # 5. Strikethrough with ~~
        text = re.sub(r"~~(.+?)~~", r"<s>\1</s>", text)

        # 6. Underline with ++ (custom syntax)
        text = re.sub(UNDERLINE, r"<u>\1</u>", text)
        return text

    return Markup(outside_link_targets(r'href="[^"]*"', str(escape(text)), apply_rules))
