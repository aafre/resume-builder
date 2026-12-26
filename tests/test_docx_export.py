"""Word export, and link addresses surviving the bold/italic rules in every format."""
import io

import pytest
import yaml
from docx import Document
from docx.oxml.ns import qn

import app as app_module
import resume_generator as rg
import resume_generator_latex

RESUME = {
    "contact_info": {
        "name": "Zoë & Co <b>",
        "location": "Leeds",
        "phone": "",
        "email": "a_b_c@x.com",
        "social_links": [{"platform": "github", "url": "github.com/z_o_e", "display_text": "z_o_e"}],
    },
    "sections": [
        {"name": "Summary", "type": "text", "content": "R&amp;D **bold _both_** [my site](https://x.com/a_b_c?p=1&q=2) end\x07"},
        {"name": "Empty", "type": "bulleted-list", "content": ["", "  "]},
        {"name": "Experience", "type": "experience", "content": [
            {"company": "[Acme](https://acme.com)", "title": "Lead", "dates": "03/2019 - 11/2021", "description": ["Did ~~x~~ ++y++", ""]}]},
        {"name": "Education", "type": "education", "content": [{"degree": "BSc", "school": "Leeds", "year": 2018, "field_of_study": "Maths"}]},
        {"name": "Skills", "type": "inline-list", "content": ["Python", "C++"]},
        {"name": "Certs", "type": "icon-list", "content": [{"certification": "AWS", "issuer": "Amazon", "date": "2024", "icon": "aws.png"}]},
        {"name": "Tools", "type": "dynamic-column-list", "content": ["Git", "[x](javascript:x)"]},
    ],
}


def export(template="modern-no-icons", resume=RESUME):
    app_module.app.config["TESTING"] = True
    with app_module.app.test_client() as client:
        return client.post(
            "/api/generate",
            data={
                "yaml_file": (io.BytesIO(yaml.safe_dump(resume, allow_unicode=True).encode()), "r.yml"),
                "template": template,
                "format": "docx",
            },
            content_type="multipart/form-data",
        )


@pytest.mark.parametrize("template", ["modern-no-icons", "modern-with-icons", "classic-alex-rivera"])
def test_word_file_holds_every_field(template):
    response = export(template)
    assert response.status_code == 200, response.data
    assert ".docx" in response.headers["Content-Disposition"]
    doc = Document(io.BytesIO(response.data))
    lines = [p.text for p in doc.paragraphs]
    assert lines == [
        "Zoë & Co <b>",
        "Leeds | a_b_c@x.com | z_o_e",
        "Summary", "R&D bold both my site end",
        "Experience", "Acme\t03/2019 - 11/2021", "Lead", "Did x y",
        "Education", "BSc\t2018", "Leeds, Maths",
        "Skills", "Python | C++",
        "Certs", "AWS\t2024", "Amazon",
        "Tools", "Git", "x",
    ]
    assert [p.text for p in doc.paragraphs if p.style.name == "Heading 1"] == [
        "Summary", "Experience", "Education", "Skills", "Certs", "Tools"]
    targets = {doc.part.rels[h.get(qn("r:id"))].target_ref for h in doc.element.iter(qn("w:hyperlink"))}
    assert targets == {"mailto:a_b_c@x.com", "https://github.com/z_o_e", "https://x.com/a_b_c?p=1&q=2", "https://acme.com"}
    # Only lines with more of the same entry below them hold on to the next line
    assert [p.text for p in doc.paragraphs if p.style.name != "Heading 1" and p.paragraph_format.keep_with_next] == [
        "Acme\t03/2019 - 11/2021", "Lead", "BSc\t2018", "AWS\t2024"]
    runs = {r.text: r for r in doc.paragraphs[3].runs}
    assert runs["bold "].bold and not runs["bold "].italic
    assert runs["both"].bold and runs["both"].italic


@pytest.mark.parametrize("resume, template", [
    ({"contact_info": {}, "sections": []}, "modern"),
    (RESUME, "../classic"),
])
def test_bad_input_is_refused(resume, template):
    assert export(template, resume).status_code == 400


def test_link_address_is_not_formatted():
    text = "**[a](https://x.com/a_b_c)** and _it_"
    assert str(rg.convert_markdown_formatting_to_html(rg.convert_markdown_links_to_html(text))) == (
        '<strong><a href="https://x.com/a_b_c">a</a></strong> and <em>it</em>')
    latex = app_module.convert_markdown_formatting_to_latex(app_module.convert_markdown_links_to_latex(text))
    assert latex == r"\textbf{\href{https://x.com/a\_b\_c}{a}} and \textit{it}"


@pytest.mark.parametrize("text", ["Modern C++ (C++17)", "C++/C++11", "Notepad++, g++", "snake_case_name", "file_name and other_name"])
def test_plus_and_underscore_inside_words_are_text(text):
    assert str(rg.convert_markdown_formatting_to_html(text)) == text
    for module in (app_module, resume_generator_latex):
        assert module.convert_markdown_formatting_to_latex(text) == text.replace("_", r"\_")


def test_plus_and_underscore_still_format_whole_words():
    text = "++C++++ (++a b++) _it_ __bold__"
    assert str(rg.convert_markdown_formatting_to_html(text)) == "<u>C++</u> (<u>a b</u>) <em>it</em> <strong>bold</strong>"
