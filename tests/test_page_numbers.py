"""Page numbers are opt-in via contact_info.show_page_numbers, classic only:
Debian's wkhtmltopdf (modern) ignores footer options."""
import copy
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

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
