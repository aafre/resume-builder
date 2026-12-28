import re

LATEX_SPECIAL_CHARS = {
    "\\": r"\textbackslash{}",
    "&": r"\&",
    "%": r"\%",
    "$": r"\$",
    "#": r"\#",
    # "_": r"\_",  # Don't escape: used for markdown italic/bold (_text_ and __text__)
    "{": r"\{",
    "}": r"\}",
    # "~": r"\textasciitilde{}",  # Don't escape: used for markdown strikethrough (~~text~~)
    "^": r"\textasciicircum{}",
    "<": r"\textless{}",
    ">": r"\textgreater{}",
    "|": r"\textbar{}",
    "-": r"{-}",
}


def latex_link_target(url):
    r"""\href argument for an already-escaped URL: the address itself, not its text escaping.

    \& \% \# stay, hyperref reads them as the character. Characters a URL cannot carry
    raw are percent-encoded.
    """
    if not isinstance(url, str):
        return url
    chars = {v: k for k, v in LATEX_SPECIAL_CHARS.items() if k not in "&%#"}
    url = re.sub("|".join(map(re.escape, chars)), lambda m: chars[m.group()], url)
    url = re.sub(r"\\([&%#])|([\\{}^<>|$])",
                 lambda m: m.group() if m.group(1) else rf"\%{ord(m.group(2)):02X}", url)
    return url
