"""Long unbroken tokens must be wrappable in both PDF paths (string-level; no xelatex needed)."""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_contact_header_rendering import classic_tex
from utils.yaml_converter import break_long_tokens

URL = "https://example.com/" + "a" * 120
BREAK = r"\allowbreak{}"


def test_break_long_tokens_keeps_escapes_markers_and_link_targets():
    escaped = r"x\textbackslash{}" * 10 + "**" + "y{-}" * 12 + "**"
    out = break_long_tokens(escaped)
    assert out.count(BREAK) >= 2
    assert out.replace(BREAK, "") == escaped
    assert not re.search(r"\\textba[^}]*\\allowbreak|\{\\allowbreak|\*\\allowbreak\{\}\*", out)
    assert break_long_tokens("short words only") == "short words only"
    linked = f"[{URL}]({URL})"
    assert break_long_tokens(linked).endswith(f"]({URL})")


def test_classic_breaks_sections_not_contact(monkeypatch):
    data = {
        "contact_info": {"name": "Jo", "email": "a" * 40 + "@example.com"},
        "sections": [
            {"name": "Summary", "type": "text", "content": "A" * 500 + f" [{URL}]({URL})"},
            {"name": "Work", "type": "experience",
             "content": [{"title": "Dev", "company": "X", "dates": "2020", "description": ["B" * 500]}]},
        ],
    }
    tex = classic_tex(monkeypatch, data)
    assert r"\setlength{\emergencystretch}" in tex
    assert re.search(r"(A{20}\\allowbreak\{\}){24}A{20}", tex)
    assert re.search(r"(B{20}\\allowbreak\{\}){24}B{20}", tex)
    assert rf"\href{{{URL}}}{{https:" in tex  # link target intact, visible text breakable
    assert "mailto:" + "a" * 40 in tex  # contact untouched


def test_modern_css_wraps_long_words():
    css = open(os.path.join(os.path.dirname(__file__), "..", "templates", "modern", "styles.css")).read()
    body = re.search(r"\nbody \{([^}]*)\}", css).group(1)
    assert "word-wrap: break-word" in body and "word-break: break-word" in body
