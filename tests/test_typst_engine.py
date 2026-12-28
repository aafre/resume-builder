"""Classic downloads come from Typst; LaTeX is the rollback and the fallback."""
import copy
import logging
import re
import shutil
import subprocess

import pytest

import app

pytest.importorskip("typst")
needs_pdftotext = pytest.mark.skipif(not shutil.which("pdftotext"), reason="pdftotext (poppler) not installed")


def _resume(*sections, **contact):
    return {"contact_info": {"name": "Ann Lee", "email": "ann@x.com", **contact}, "sections": list(sections)}


def _text(content, name="Summary", **extra):
    return {"name": name, "type": "text", "content": content, **extra}


def _job(**fields):
    return {"title": "Dev", "company": "Co", "dates": "2020", "description": ["did x"], **fields}


def _experience(*jobs):
    return {"name": "Experience", "type": "experience", "content": list(jobs)}


def _pdf(tmp_path, data):
    out = tmp_path / "r.pdf"
    app.generate_typst_pdf(copy.deepcopy(data), out)
    return out


def _pages(pdf):
    text = subprocess.run(["pdftotext", "-layout", "-enc", "UTF-8", str(pdf), "-"], capture_output=True, check=True).stdout
    return text.decode().replace("\r", "").split("\f")[:-1]


def _words(tmp_path, data):
    return " ".join("".join(_pages(_pdf(tmp_path, data))).split())


def _links(pdf):
    return {uri.decode() for uri in re.findall(rb"/URI\s*\(([^)]*)\)", pdf.read_bytes())}


# --- engine choice ---


@pytest.fixture
def latex_calls(monkeypatch):
    calls = []
    monkeypatch.setattr(app, "generate_latex_pdf", lambda *args: calls.append(args) or "latex")
    return calls


def test_typst_is_the_default(monkeypatch, tmp_path, latex_calls):
    monkeypatch.delenv("CLASSIC_ENGINE", raising=False)
    out = tmp_path / "r.pdf"
    app.generate_classic_pdf(_resume(_text("x")), None, out)
    assert b"Typst" in out.read_bytes() and latex_calls == []


def test_env_switches_back_to_latex(monkeypatch, tmp_path, latex_calls):
    monkeypatch.setenv("CLASSIC_ENGINE", "latex")
    assert app.generate_classic_pdf(_resume(), "icons", tmp_path / "r.pdf") == "latex"
    assert len(latex_calls) == 1 and not (tmp_path / "r.pdf").exists()


@pytest.mark.parametrize("error", [ValueError, BaseException])  # a Rust panic is a BaseException
def test_typst_failure_falls_back_without_logging_resume_text(monkeypatch, tmp_path, latex_calls, caplog, error):
    monkeypatch.delenv("CLASSIC_ENGINE", raising=False)

    message = "SECRET resume line"

    def boom(*args):
        raise error(message)

    monkeypatch.setattr(app, "generate_typst_pdf", boom)
    data = _resume(_text("SECRET resume line"))
    with caplog.at_level(logging.ERROR):
        assert app.generate_classic_pdf(data, "icons", tmp_path / "r.pdf") == "latex"
    assert latex_calls == [(data, "icons", tmp_path / "r.pdf", "classic")]
    assert error.__name__ in caplog.text and "SECRET" not in caplog.text


# --- what gets printed ---


def test_markdown_runs_match_html_rules():
    def run(t, b=False, i=False, s=False, u=False, l=None):
        return {"t": t, "b": b, "i": i, "s": s, "u": u, "l": l}

    assert app._markdown_to_runs("a **b** *c* ~~d~~ ++e++ [f](https://x.y/a_b_c)") == [
        run("a "), run("b", b=True), run(" "), run("c", i=True), run(" "), run("d", s=True),
        run(" "), run("e", u=True), run(" "), run("f", l="https://x.y/a_b_c"),
    ]
    assert app._markdown_to_runs("AWS_Lambda ~500 users") == [run("AWS_Lambda ~500 users")]
    assert app._markdown_to_runs(2020) == [run("2020")]


@needs_pdftotext
def test_typed_text_prints_literally(tmp_path):
    nasty = 'Jane #Doe $&%_{}\\ <x> [y] // @ref = "q" #eval("1") -- --- ?` !` ,, R&amp;D'
    words = _words(tmp_path, _resume(_text(nasty)))
    assert nasty.replace("&amp;", "&") in words


def test_tex_ligatures_do_not_replace_typed_characters(monkeypatch, tmp_path):
    """Text extraction maps a ligature back to what was typed, so count the glyphs drawn."""
    import typst

    compile_ = typst.compile
    drawn = []

    def glyphs(content):
        def spy(files, **kwargs):
            if "data.json" in files:
                svg = compile_(files, **{**kwargs, "format": "svg"})
                drawn.append(svg.count(b"<use "))
            return compile_(files, **kwargs)

        monkeypatch.setattr(typst, "compile", spy)
        _pdf(tmp_path, _resume(_text(content)))
        return drawn[-1]

    assert glyphs("a--b --- ?` !` ,, '' ``") == glyphs("a- -b - - - ? ` ! ` , , ' ' ` `")


@needs_pdftotext
def test_unknown_or_missing_type_prints_the_heading_only(tmp_path):
    words = _words(tmp_path, _resume(
        {"name": "Odd", "type": "wat", "content": "hidden1"},
        {"name": "Misc", "content": "hidden2"},
        _text("shown", type=" Text "),
    ))
    assert "Odd Misc Summary shown" in words
    assert "hidden" not in words and "Unsupported" not in words


@needs_pdftotext
def test_string_description_is_one_bullet(tmp_path):
    words = _words(tmp_path, _resume(_experience(_job(description="one string"))))
    assert words.count("\u2022") == 1 and "one string" in words


@needs_pdftotext
def test_missing_and_null_fields_do_not_crash(tmp_path):
    data = {
        "contact_info": {"name": None, "phone": 123, "social_links": [{"platform": "github", "url": None}]},
        "sections": [
            {"type": "text", "content": "nameless"},
            {"name": None, "content": "untyped"},
            _experience(_job(title=None, company=None, dates=None, description=None)),
            _experience(_job(title="Only title", company="", dates="", description=[None, ""])),
            {"name": "Edu", "type": "education", "content": [{"school": "MIT", "degree": None}]},
            {"name": "Certs", "type": "icon-list", "content": [{"certification": "C1", "issuer": None}, None]},
        ],
    }
    words = _words(tmp_path, data)
    for expected in ("123", "nameless", "Only title", "MIT", "C1"):
        assert expected in words
    assert _words(tmp_path, {"contact_info": None, "sections": None}) == ""


@needs_pdftotext
def test_long_tokens_wrap_and_links_keep_their_address(tmp_path):
    url = "https://my-site.com/a_b--c/~me/" + "x" * 150
    pdf = _pdf(tmp_path, _resume(_text(f"{'A' * 180} [{url}]({url})")))
    text = "".join(_pages(pdf))
    assert max(map(len, text.split("\n"))) < 110
    assert "A" * 180 + url in "".join(text.split())  # nothing lost or added by the breaks
    assert _links(pdf) == {url, "mailto:ann@x.com"}


@needs_pdftotext
def test_characters_no_font_has_leave_a_gap(tmp_path):
    words = _words(tmp_path, _resume(
        _text("A \U0001F680 \u4e2d\u6587 \u65e5\u672c \ud55c\uad6d \u0e44\u0e17\u0e22 B", name="S \u4e2d"),
        _text("\u0391\u03b8 \u041a\u0438 \u0939\u093f \u20b9 \u2265 \u2605 \u260e"),
    ))
    assert "S A B" in words
    assert "\u0391\u03b8 \u041a\u0438 \u0939\u093f \u20b9 \u2265 \u2605 \u260e" in words
    assert not re.search("[\U0001F680\u4e2d\u65e5\ud55c\u0e44]", words)


def test_scripts_the_fonts_draw_are_not_blanked(tmp_path):
    _pdf(tmp_path, _resume())  # loads the fonts
    drawn = "\u0391\u03b8\u041a\u05e2\u0628\u0939\u20b9\u2265\u2605\u260e"
    assert app._undrawable_chars(drawn) == r"[^\s\S]"
    assert app._undrawable_chars(drawn + "\u4e2d\u0e01\ud55c") == r"[\x{e01}\x{4e2d}\x{d55c}]"


@needs_pdftotext
def test_long_foreign_text_does_not_break_the_engine(tmp_path):
    words = _words(tmp_path, _resume(_text("ok \u4e2d " * 2000)))
    assert words.count("ok") == 2000


def test_paper_size(tmp_path):
    def media_box(**contact):
        pdf = _pdf(tmp_path, _resume(_text("x"), **contact)).read_bytes()
        return [round(float(n)) for n in re.search(rb"/MediaBox\s*\[([^\]]*)\]", pdf)[1].split()]

    assert media_box() == [0, 0, 612, 792]
    assert media_box(paper_size="a4") == [0, 0, 595, 842]


@needs_pdftotext
def test_page_numbers_are_opt_in(tmp_path):
    data = _resume(_text("word " * 1500))
    assert not _pages(_pdf(tmp_path, data))[0].strip().endswith("1")
    data["contact_info"]["show_page_numbers"] = True
    assert [page.split()[-1] for page in _pages(_pdf(tmp_path, data))][:2] == ["1", "2"]


@needs_pdftotext
def test_a_job_is_not_split_across_pages(tmp_path):
    jobs = [_job(title=f"Job{n}", description=[f"first{n}", *["filler"] * 12, f"last{n}"]) for n in range(8)]
    pages = _pages(_pdf(tmp_path, _resume(_experience(*jobs))))
    assert len(pages) > 1
    for n in range(8):
        assert [f"first{n}" in p for p in pages] == [f"last{n}" in p for p in pages]
