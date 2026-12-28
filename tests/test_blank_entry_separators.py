"""A blank company, school or date must not leave its separator behind (classic)."""
import copy
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from test_contact_header_rendering import DATA, classic_tex

DOT = r" \enspace $\cdot$ \enspace "


def body(monkeypatch, section_type, entry):
    data = copy.deepcopy(DATA)
    data["sections"] = [{"name": "S", "type": section_type, "content": [entry]}]
    return classic_tex(monkeypatch, data).split(r"\begin{document}")[1]


@pytest.mark.parametrize(
    "company, dates, want",
    [
        ("Cafe", "2025", r"\rcompanydate{\textit{Cafe}" + DOT + "2025}"),
        ("Cafe", "", r"\rcompanydate{\textit{Cafe}}"),
        ("", "2025", r"\rcompanydate{2025}"),
        ("", "", None),
    ],
)
def test_experience(monkeypatch, company, dates, want):
    tex = body(monkeypatch, "experience", {"title": "Barista", "company": company, "dates": dates, "description": ["Made coffee"]})
    assert (want in tex) if want else (r"\rcompanydate" not in tex)


@pytest.mark.parametrize(
    "degree, school, year, want",
    [
        ("BSc", "Uni", "2027", r"{\textbf{BSc}, \textit{Uni} - 2027}"),
        ("BSc", "", "2027", r"{\textbf{BSc} - 2027}"),
        ("BSc", "Uni", "", r"{\textbf{BSc}, \textit{Uni}}"),
        ("", "Uni", "2027", r"{\textit{Uni} - 2027}"),
        ("", "", "2027", r"{2027}"),
    ],
)
def test_education(monkeypatch, degree, school, year, want):
    tex = body(monkeypatch, "education", {"degree": degree, "school": school, "year": year})
    assert r"\reducationentry" + want in tex
