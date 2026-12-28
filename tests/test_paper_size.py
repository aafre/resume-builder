"""contact_info.paper_size overrides each design's default paper; unset leaves PDFs as they were."""
import copy
import io
import os
import sys

import pytest
from docx import Document

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_contact_header_rendering import DATA, classic_tex

import resume_generator
from resume_generator_docx import generate_docx


def with_size(value):
    data = copy.deepcopy(DATA)
    if value:
        data["contact_info"]["paper_size"] = value
    return data


@pytest.mark.parametrize("value, paper", [(None, "letterpaper"), ("letter", "letterpaper"), ("a4", "a4paper")])
def test_classic(monkeypatch, value, paper):
    assert classic_tex(monkeypatch, with_size(value)).startswith(rf"\documentclass[10pt, {paper}]")


@pytest.mark.parametrize("value, expected", [(None, None), ("a4", None), ("letter", "Letter")])
def test_modern(monkeypatch, tmp_path, value, expected):
    seen = {}
    monkeypatch.setattr(resume_generator.pdfkit, "from_file", lambda *a, options: seen.update(options))
    resume_generator.generate_pdf("modern", with_size(value), str(tmp_path / "x.pdf"))
    assert seen.get("page-size") == expected


@pytest.mark.parametrize("value, classic, width_mm", [(None, False, 210), (None, True, 216), ("letter", False, 216), ("a4", True, 210)])
def test_word(value, classic, width_mm):
    out = io.BytesIO()
    generate_docx(with_size(value), out, classic=classic)
    assert round(Document(out).sections[0].page_width.mm) == width_mm
