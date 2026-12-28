"""contact_info.paper_size overrides each design's default paper; the PDF side is in test_typst_engine and test_modern_typst."""
import io

import pytest
from docx import Document

from resume_generator_docx import generate_docx


def with_size(value):
    contact = {"name": "Ann", "paper_size": value} if value else {"name": "Ann"}
    return {"contact_info": contact, "sections": []}


@pytest.mark.parametrize("value, classic, width_mm", [(None, False, 210), (None, True, 216), ("letter", False, 216), ("a4", True, 210)])
def test_word(value, classic, width_mm):
    out = io.BytesIO()
    generate_docx(with_size(value), out, classic=classic)
    assert round(Document(out).sections[0].page_width.mm) == width_mm
