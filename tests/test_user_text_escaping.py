"""User text must print literally in both PDF paths, never as HTML.

Modern renders HTML for wkhtmltopdf with local file access on, so raw HTML in
resume data (e.g. an <iframe src="file:///...">) must be escaped. Classic must
decode legacy entities (&amp;) the editor used to store before LaTeX escaping.

wkhtmltopdf/xelatex aren't required: modern is checked on the rendered HTML
(pdfkit stubbed), classic on the prepared LaTeX data.
"""
import os
import re
import sys
from html import unescape

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app
import resume_generator
import resume_generator_latex

PLAIN = "R&D, AT&T, C++/C#, <b>tag</b>, \"quoted\" 'single', 50% $100"
IFRAME = '<iframe src="file:///etc/passwd"></iframe>'
LEGACY = "Zoë O'Brien &amp; Sons &lt;b&gt;tag&lt;/b&gt;"
LEGACY_PLAIN = "Zoë O'Brien & Sons <b>tag</b>"


def resume_data(value):
    return {
        "contact_info": {"name": value, "location": value, "email": "a@b.co"},
        "sections": [
            {"name": value, "type": "text", "content": value},
            {"name": "List", "type": "bulleted-list", "content": [value]},
            {
                "name": "Experience",
                "type": "experience",
                "content": [
                    {"company": value, "title": value, "dates": value, "description": [value]}
                ],
            },
        ],
    }


@pytest.fixture
def render_modern(monkeypatch):
    captured = {}

    def fake_from_file(src, out, options=None):
        with open(src) as f:
            captured["html"] = f.read()

    monkeypatch.setattr(resume_generator.pdfkit, "from_file", fake_from_file)

    def render(data):
        resume_generator.generate_pdf("modern", data, "unused.pdf")
        return captured["html"]

    return render


def visible_text(html):
    body = html.split("<body>", 1)[1]
    return unescape(re.sub(r"<[^>]+>", "", body))


@pytest.mark.parametrize("value, expected", [(PLAIN, PLAIN), (LEGACY, LEGACY_PLAIN)])
def test_modern_prints_user_text_literally(render_modern, value, expected):
    text = visible_text(render_modern(resume_data(value)))
    # name, location, section heading, text, bullet, company, title, dates, description
    assert text.count(expected) == 9
    assert "&amp;" not in text


def test_modern_does_not_render_raw_html(render_modern):
    html = render_modern(resume_data(IFRAME))
    assert "<iframe" not in html
    assert IFRAME in visible_text(html)


def test_modern_keeps_markdown_formatting(render_modern):
    html = render_modern(resume_data("**R&D** [site](https://x.co/?a=1&b=2)"))
    assert "<strong>R&amp;D</strong>" in html
    assert '<a href="https://x.co/?a=1&amp;b=2">site</a>' in html


@pytest.mark.parametrize(
    "markdown, expected",
    [
        ("[a](https://x.co)", '<a href="https://x.co">a</a>'),
        ("[a](mailto:a@b.co)", '<a href="mailto:a@b.co">a</a>'),
        ("[a](x.co/p)", '<a href="https://x.co/p">a</a>'),
        ("[a](javascript:alert)", "a"),
        ("[a](file:///etc/passwd)", "a"),
    ],
)
def test_modern_links_allow_only_http_and_mailto(markdown, expected):
    assert resume_generator.convert_markdown_links_to_html(markdown) == expected


@pytest.mark.parametrize("module", [app, resume_generator_latex])
def test_classic_decodes_legacy_entities(module):
    prepared = module._prepare_latex_data(resume_data(LEGACY))
    assert prepared["sections"][0]["content"] == (
        r"Zoë O'Brien \& Sons \textless{}b\textgreater{}tag\textless{}/b\textgreater{}"
    )
    assert "amp;" not in str(prepared)


URL = "https://example.com/?a=1&notified=true&copy=2"


def test_modern_keeps_urls_with_entity_like_params(render_modern):
    html = render_modern(resume_data(f"[site]({URL})"))
    assert '<a href="https://example.com/?a=1&amp;notified=true&amp;copy=2">site</a>' in html


@pytest.mark.parametrize("module", [app, resume_generator_latex])
def test_classic_keeps_urls_with_entity_like_params(module):
    prepared = module._prepare_latex_data(resume_data(URL))
    printed = prepared["sections"][0]["content"].replace(r"\allowbreak{}", "")
    assert printed == r"https://example.com/?a=1\&notified=true\&copy=2"
