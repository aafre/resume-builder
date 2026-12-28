"""The Modern template keeps a heading on the same page as what follows it."""
import re

import pytest

import resume_generator

ITEMS = {
    "bulleted-list": "x",
    "icon-list": {"certification": "C", "issuer": "I", "date": "D"},
    "experience": {"company": "C", "title": "T", "dates": "D", "description": ["x"]},
    "education": {"degree": "D", "school": "S", "year": "Y"},
}


def _html(monkeypatch, tmp_path, kind, count):
    pages = []
    monkeypatch.setattr(resume_generator.pdfkit, "from_file", lambda path, *a, **k: pages.append(open(path).read()))
    data = {"contact_info": {"name": "A"}, "sections": [{"name": "S", "type": kind, "content": [ITEMS[kind]] * count}]}
    resume_generator.generate_pdf("modern", data, str(tmp_path / "r.pdf"))
    return pages[0]


@pytest.mark.parametrize("count", [1, 6, 7, 20])
@pytest.mark.parametrize("kind", ITEMS)
def test_heading_is_kept_with_its_first_entry(monkeypatch, tmp_path, kind, count):
    html = _html(monkeypatch, tmp_path, kind, count)
    assert html.count("<div") == html.count("</div>")
    assert html.count("<ul") == html.count("</ul>")
    assert re.search(r'class="keep[^"]*">\s*<h2', html)
    if kind.endswith("list"):
        assert html.count("<li>") == count
        assert html.count("<ul") == (1 if count <= 6 else 2)  # long lists may break after two
