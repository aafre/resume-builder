"""Contact header must print only filled fields, in both PDF paths (string-level; no xelatex needed)."""
import os
import re
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app
import resume_generator

DATA = {
    "contact_info": {"name": "", "location": "Leeds", "phone": "  ", "email": "jo@x.co",
                     "social_links": [{"platform": "github", "url": "github.com/jo"}]},
    "sections": [
        {"name": "Summary", "type": "text", "content": "Engineer."},
        {"name": "Skills", "type": "inline-list", "content": ["Python", "Go"]},
    ],
}


class Stop(Exception):
    pass


def classic_tex(monkeypatch, data):
    captured = {}

    def fake_run(cmd, **kwargs):
        with open(os.path.join(kwargs["cwd"], cmd[-1]), encoding="utf-8") as f:
            captured["tex"] = f.read()
        raise Stop

    monkeypatch.setattr(app.subprocess, "run", fake_run)
    with pytest.raises(Stop):
        app.generate_latex_pdf(data, None, "unused.pdf")
    return captured["tex"]


def test_classic_header_and_layout(monkeypatch):
    tex = classic_tex(monkeypatch, DATA)
    body = tex[tex.index(r"\begin{document}"):]
    header = body[:body.index(r"\end{center}")]
    assert r"\Huge" not in header  # empty name
    assert r"\faPhone" not in header  # blank phone
    assert header.count(r"\rsep") == 2  # location . email . github
    assert re.search(r"\\rsep\s*%?\s*\\rsep", header) is None
    assert r"\ricon{\faMapMarker*}" in header and r"\ricon{\faGithub}" in header
    assert not re.search(r"\\fa[A-Z]", re.sub(r"\\ricon\{\\fa\w+\*?\}", "", header))  # every icon wrapped
    assert r"\small{" not in tex  # \small is a switch, not a command with an argument
    assert len(re.findall(r"\\needspace\{4\\baselineskip\}\s*\\section\*", body)) == 2


def test_modern_header_skips_empty_fields(monkeypatch):
    captured = {}

    def fake_from_file(src, out, options=None):
        with open(src, encoding="utf-8") as f:
            captured["html"] = f.read()

    monkeypatch.setattr(resume_generator.pdfkit, "from_file", fake_from_file)
    resume_generator.generate_pdf("modern", DATA, "unused.pdf")
    html = captured["html"]
    assert "<h1>" not in html
    assert "phone.png" not in html
    assert "location.png" in html and "email.png" in html


def test_classic_contact_and_headings_keep_underscores(monkeypatch):
    """A bare "_" is a LaTeX subscript: a_b@x.co printed as "ab@x.co"."""
    data = {
        "contact_info": {"name": "J_D", "location": "L", "phone": "1", "email": "a_b_c@x.co",
                         "social_links": [{"platform": "github", "url": "github.com/z_o"}]},
        "sections": [{"name": "My_Skills", "type": "text", "content": "x"}],
    }
    tex = classic_tex(monkeypatch, data)
    assert r"\href{mailto:a_b_c@x.co}{a\_b\_c@x.co}" in tex
    assert r"\href{https://github.com/z_o}{z\_o}" in tex
    assert r"J\_D" in tex and r"\section*{My\_Skills}" in tex


def test_classic_link_targets_are_the_real_address(monkeypatch):
    """Text escaping ("-" -> "{-}", "~" -> \\textasciitilde{}) must not reach an \\href address."""
    url = "https://a-b.com/x--y/~me/c_d?e=1|2"
    data = {
        "contact_info": {"name": "Jo", "email": "jo-x@my-co.com",
                         "social_links": [{"platform": "linkedin", "url": "linkedin.com/in/jo-doe"}]},
        "sections": [{"name": "S", "type": "text", "content": f"[my-site]({url}) ~5"}],
    }
    tex = classic_tex(monkeypatch, data)
    assert r"\href{mailto:jo-x@my-co.com}{jo{-}x@my{-}co.com}" in tex
    assert r"\href{https://linkedin.com/in/jo-doe}{" in tex
    assert r"\href{https://a-b.com/x--y/~me/c\_d?e=1\%7C2}{my{-}site}" in tex  # hyperref reads \_ as _
    assert r"\textasciitilde{}5" in tex


def test_standalone_latex_script_has_real_link_addresses(monkeypatch, tmp_path):
    """resume_generator_latex.py renders the same template, so it needs the same filters."""
    import resume_generator_latex

    def stop(*args, **kwargs):
        raise Stop

    monkeypatch.setattr(resume_generator_latex.subprocess, "run", stop)
    data = {
        "contact_info": {"name": "Jo", "email": "jo-x@my-co.com"},
        "sections": [{"name": "S", "type": "text", "content": "[my-site](https://a-b.com)"}],
    }
    with pytest.raises(RuntimeError):
        resume_generator_latex.generate_latex_pdf("classic", data, tmp_path / "o.pdf")
    tex = (tmp_path / "o.tex").read_text(encoding="utf-8")
    assert r"\href{mailto:jo-x@my-co.com}{" in tex
    assert r"\href{https://a-b.com}{my{-}site}" in tex
