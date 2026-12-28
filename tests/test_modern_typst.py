"""Modern downloads come from Typst, laid out like the wkhtmltopdf version it replaced."""
import copy
import io
import json
from pathlib import Path

import pytest
import yaml
from PIL import Image

import app

pytest.importorskip("typst")
pymupdf = pytest.importorskip("pymupdf")

ROOT = Path(__file__).parent.parent
PIXEL = 0.576295  # points per CSS pixel on wkhtmltopdf paper
JOB = {"company": "Acme", "title": "Engineer", "dates": "2020", "description": ["did x", "did y"]}


def _resume(*sections, **contact):
    return {"contact_info": {"name": "Ann Lee", "email": "ann@x.com", **contact}, "sections": list(sections)}


def _section(kind, content, name="Section"):
    return {"name": name, "type": kind, "content": content}


def _pdf(tmp_path, data, icons_dir=ROOT / "icons"):
    out = tmp_path / "r.pdf"
    app.generate_typst_pdf(copy.deepcopy(data), out, "modern", icons_dir)
    return pymupdf.open(out)


def _words(page):
    """[text, x, baseline] of every word, in reading order."""
    words = []
    for block in page.get_text("rawdict", flags=0)["blocks"]:
        for line in block["lines"]:
            for span in line["spans"]:
                text, origin = "", None
                for char in [*span["chars"], {"c": " ", "origin": None}]:
                    if char["c"].strip():
                        origin = origin or char["origin"]
                        text += char["c"]
                    elif text:
                        words.append([text, *origin])
                        text, origin = "", None
    return sorted(words, key=lambda w: (round(w[2]), w[1]))


def _icon(folder, name, fmt="PNG"):
    data = io.BytesIO()
    Image.new("RGB", (8, 8), "red").save(data, fmt)
    (folder / name).write_bytes(data.getvalue())


def test_every_word_is_where_wkhtmltopdf_put_it(tmp_path):
    """The fixture was read from the wkhtmltopdf PDF."""
    data = yaml.safe_load((ROOT / "samples/modern/john_doe.yml").read_text(encoding="utf-8"))
    pdf = _pdf(tmp_path, data)
    expected = json.loads((ROOT / "tests/fixtures/modern_john_doe_words.json").read_text(encoding="utf-8"))
    actual = _words(pdf[0])
    assert len(pdf) == 1 and len(pdf[0].get_image_info()) == 15
    assert [w[0] for w in actual] == [w[0] for w in expected]
    moved = [(a, e) for a, e in zip(actual, expected) if max(abs(a[1] - e[1]), abs(a[2] - e[2])) > PIXEL]
    assert moved == []


def test_an_entry_looks_the_same_at_the_top_of_a_page(tmp_path):
    """wkhtmltopdf left a gap under the company name when the page cut fell inside the entry."""
    gaps, tops = set(), 0
    for bullets in range(8):
        jobs = [{**JOB, "company": f"Company{n}", "title": f"Title{n}"} for n in range(40)]
        for number, page in enumerate(_pdf(tmp_path, _resume(_section("bulleted-list", ["x"] * bullets), _section("experience", jobs)))):
            words = _words(page)
            tops += number > 0 and words[0][0].startswith("Company")
            at = {text: y for text, _, y in words}
            gaps |= {round(at[text.replace("Company", "Title")] - y, 1) for text, y in at.items() if text.startswith("Company")}
    assert tops > 8 and gaps == {round(22 * PIXEL, 1)}


def test_heading_stays_with_its_first_entry(tmp_path):
    for bullets in range(50, 75):
        for kind, item in {"experience": JOB, "education": {"degree": "BSc", "school": "MIT", "year": "1"}, "bulleted-list": "item"}.items():
            pdf = _pdf(tmp_path, _resume(_section("bulleted-list", ["x"] * bullets), _section(kind, [item] * 9, "Heading")))
            page = next(p for p in pdf if "Heading" in p.get_text())
            assert _words(page)[-1][0] != "Heading"


def test_entry_taller_than_a_page_is_not_cut_off(tmp_path):
    pdf = _pdf(tmp_path, _resume(_section("experience", [{**JOB, "description": [f"line{n}" for n in range(200)]}])))
    text = "".join(page.get_text() for page in pdf)
    assert all(f"line{n}" in text for n in range(200))


def test_unusable_icons_are_left_out(tmp_path):
    icons = tmp_path / "icons"
    icons.mkdir()
    _icon(tmp_path, "outside.png")
    _icon(icons, "good.png")
    _icon(icons, "my icon é.png")
    _icon(icons, "jpeg-named.png", "JPEG")
    (icons / "logo.svg").write_text('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>')
    (icons / "broken.png").write_bytes(b"not an image")
    names = ["good.png", "my icon é.png", "jpeg-named.png", "logo.svg", "broken.png", "missing.png", "../outside.png", None, ""]
    pdf = _pdf(tmp_path, _resume(_section("experience", [{**JOB, "company": f"Co{n}", "icon": icon} for n, icon in enumerate(names)])), icons)
    indented = {text for page in pdf for text, x, _ in _words(page) if text.startswith("Co") and x > 20}
    assert indented == {"Co0", "Co1", "Co2", "Co3"}


def test_long_words_and_contact_rows_stay_on_the_page(tmp_path):
    url = "https://example.com/" + "abc/" * 60
    links = [{"platform": p, "url": f"{p}.com/in/ann", "display_text": f"ann-lee-{p}"} for p in ("linkedin", "github", "twitter", "website", "medium", "behance")]
    page = _pdf(tmp_path, _resume(_section("text", "y" * 300), _section("dynamic-column-list", [url] * 8), phone="+44 20 7946 0958", social_links=links))[0]
    assert max(word[2] for word in page.get_text("words")) < page.rect.width - 15
    assert "+44 20 7946 0958" in page.get_text()
    assert "\u200b" not in page.get_text()  # copied text must hold only what was typed


def test_links_open_only_web_and_mail_addresses(tmp_path):
    text = "[a](https://a.com/x_y_z) [b](b.com) [c](mailto:c@c.com) [d](javascript:alert) [e](file:///etc/passwd)"
    page = _pdf(tmp_path, _resume(_section("text", text), email=""))[0]
    assert {link["uri"].rstrip("/") for link in page.get_links()} == {"https://a.com/x_y_z", "https://b.com", "mailto:c@c.com"}
    assert "a b c d e" in page.get_text()


@pytest.mark.parametrize("size, width", [(None, 595), ("a4", 595), ("letter", 612)])
def test_paper_size(tmp_path, size, width):
    assert _pdf(tmp_path, _resume(_section("text", "x"), paper_size=size))[0].rect.width == width


# --- both templates ---

PRINTED = {
    "R&D, AT&T, C++/C#, <b>tag</b>, \"quoted\" 'single', 50% $100": None,
    '<iframe src="file:///etc/passwd"></iframe>': None,
    "Zoë O'Brien &amp; Sons &lt;b&gt;tag&lt;/b&gt;": "Zoë O'Brien & Sons <b>tag</b>",
}


@pytest.mark.parametrize("template", ["modern", "classic"])
@pytest.mark.parametrize("typed", PRINTED)
def test_user_text_prints_literally_in_every_field(tmp_path, template, typed):
    data = _resume(
        _section("text", typed, typed),
        _section("bulleted-list", [typed]),
        _section("experience", [{"company": typed, "title": typed, "dates": typed, "description": [typed]}]),
        name=typed, location=typed,
    )
    app.generate_typst_pdf(data, tmp_path / "r.pdf", template, ROOT / "icons")
    with pymupdf.open(tmp_path / "r.pdf") as pdf:
        text = "".join("".join(page.get_text().split()) for page in pdf)
    assert text.count("".join((PRINTED[typed] or typed).split())) == 9


@pytest.mark.parametrize("template", ["modern", "classic"])
@pytest.mark.parametrize("degree, school, year, printed", [
    ("BSc", "Uni", "2027", "BSc, Uni - 2027"), ("BSc", "", "2027", "BSc - 2027"), ("BSc", "Uni", "", "BSc, Uni"),
    ("", "Uni", "2027", "Uni - 2027"), ("", "", "2027", "2027"),
])
def test_a_blank_field_takes_its_separator_with_it(tmp_path, template, degree, school, year, printed):
    data = _resume(_section("education", [{"degree": degree, "school": school, "year": year, "field_of_study": "Maths"}]))
    app.generate_typst_pdf(data, tmp_path / "r.pdf", template, ROOT / "icons")
    with pymupdf.open(tmp_path / "r.pdf") as pdf:
        assert "".join(f"Section{printed}Maths".split()) in "".join(pdf[0].get_text().split())
