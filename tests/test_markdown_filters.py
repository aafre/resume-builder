"""Escaping behaviour of the markdown filters (Word export)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from utils import markdown as rg


def md(text):
    return str(rg.convert_markdown_formatting_to_html(rg.convert_markdown_links_to_html(text)))


def test_tags_render_as_text():
    out = md("<script>x()</script> <img src=x>")
    assert "<script" not in out and "<img" not in out
    assert "&lt;script&gt;" in out and "&lt;img src=x&gt;" in out


def test_ampersand_and_lt_are_text():
    assert md("R&D < QA") == "R&amp;D &lt; QA"


def test_unlisted_scheme_has_no_anchor():
    out = md("[a](javascript:alert(1))")
    assert "<a" not in out and "href" not in out


def test_href_is_escaped_single_anchor():
    out = md('[a](https://e.com/?a=1&b="x")')
    assert out.count("<a ") == 1
    assert 'href="https://e.com/?a=1&amp;b=&#34;x&#34;"' in out


def test_markdown_formats_still_work():
    assert md("**b** *i* ~~s~~ ++u++") == "<strong>b</strong> <em>i</em> <s>s</s> <u>u</u>"
    assert md("[x](mailto:a@b.c)") == '<a href="mailto:a@b.c">x</a>'
    assert md("[x](https://e.com)") == '<a href="https://e.com">x</a>'


def test_filters_do_not_double_escape():
    once = rg.convert_markdown_links_to_html("a & b")
    assert str(rg.convert_markdown_links_to_html(once)) == "a &amp; b"
