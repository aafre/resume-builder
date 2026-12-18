"""Page numbers are opt-in via contact_info.show_page_numbers, in both PDF paths."""
import copy
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import resume_generator
from test_contact_header_rendering import DATA, classic_tex


def with_flag(value):
    data = copy.deepcopy(DATA)
    if value is not None:
        data["contact_info"]["show_page_numbers"] = value
    return data


@pytest.mark.parametrize("value, shown", [(None, False), (False, False), ("true", False), (True, True)])
def test_classic_page_numbers(monkeypatch, value, shown):
    preamble = classic_tex(monkeypatch, with_flag(value)).split(r"\begin{document}")[0]
    assert (r"\pagestyle{empty}" not in preamble) is shown
    assert ("footskip=0.4in" in preamble) is shown
    assert ("footskip=0pt" in preamble) is not shown


@pytest.mark.parametrize("value, shown", [(None, False), (False, False), ("true", False), (True, True)])
def test_modern_page_numbers(monkeypatch, value, shown):
    captured = {}
    monkeypatch.setattr(resume_generator.pdfkit, "from_file",
                        lambda src, out, options=None: captured.update(options))
    resume_generator.generate_pdf("modern", with_flag(value), "unused.pdf")
    assert (captured.get("footer-center") == "[page]") is shown
    assert ("footer-font-size" in captured) is shown
