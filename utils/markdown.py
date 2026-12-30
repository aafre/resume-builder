import re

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
