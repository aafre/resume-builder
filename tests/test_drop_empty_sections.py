"""Empty sections and blank entries must not print in either PDF path."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app
import resume_generator
from utils.yaml_converter import drop_empty_sections

# Shape of a real user's "New Experience Section" that printed an empty heading
BLANK_EXPERIENCE = {
    "name": "Experience",
    "type": "experience",
    "content": [
        {"company": "", "title": "", "dates": "", "description": [""]},
        {"company": "", "title": "", "dates": "", "description": [], "icon": None},
    ],
}


def test_drops_empty_sections():
    sections = [
        {"name": "A", "type": "text", "content": ""},
        {"name": "B", "type": "text", "content": "   "},
        {"name": "C", "type": "bulleted-list", "content": []},
        {"name": "D", "type": "bulleted-list", "content": ["", "  "]},
        {"name": "E", "type": "icon-list", "content": [{"certification": "", "icon": "aws.png", "id": "x"}]},
        {"name": "F", "type": "text"},
        BLANK_EXPERIENCE,
    ]
    assert drop_empty_sections(sections) == []


def test_drops_blank_items_and_keeps_input_unchanged():
    sections = [
        {"name": "Skills", "type": "bulleted-list", "content": ["Python", "", " "]},
        {
            "name": "Experience",
            "type": "experience",
            "content": [
                {"company": "Acme", "title": "", "dates": "", "description": ["Built it", ""]},
                *BLANK_EXPERIENCE["content"],
            ],
        },
    ]
    before = repr(sections)
    assert drop_empty_sections(sections) == [
        {"name": "Skills", "type": "bulleted-list", "content": ["Python"]},
        {
            "name": "Experience",
            "type": "experience",
            "content": [{"company": "Acme", "title": "", "dates": "", "description": ["Built it"]}],
        },
    ]
    assert repr(sections) == before


CONTACT_AND_SUMMARY = {
    "contact_info": {"name": "Jo", "location": "", "email": "jo@x.co"},
    "sections": [
        {"name": "Summary", "type": "text", "content": "Engineer."},
        {"name": "Skills", "type": "dynamic-column-list", "content": [""]},
        {"name": "Education", "type": "education", "content": []},
        BLANK_EXPERIENCE,
    ],
}


def test_contact_and_summary_render_one_heading(monkeypatch):
    captured = {}

    def fake_from_file(src, out, options=None):
        with open(src, encoding="utf-8") as f:
            captured["html"] = f.read()

    monkeypatch.setattr(resume_generator.pdfkit, "from_file", fake_from_file)
    resume_generator.generate_pdf("modern", CONTACT_AND_SUMMARY, "unused.pdf")
    assert captured["html"].count('class="section-heading"') == 1

    prepared = app._prepare_latex_data(CONTACT_AND_SUMMARY)
    assert [s["name"] for s in prepared["sections"]] == ["Summary"]
