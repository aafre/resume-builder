"""Word export: one column, real headings and bullets, no tables, images or icons."""
from html.parser import HTMLParser

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.opc.constants import RELATIONSHIP_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Mm, Pt, RGBColor
from docx.text.run import Run

from resume_generator import (
    convert_markdown_formatting_to_html,
    convert_markdown_links_to_html,
)

_STYLES = {"strong": "bold", "em": "italic", "s": "strike", "u": "underline"}


def _plain(value):
    """Text that XML can hold: control characters make python-docx raise."""
    text = "" if value is None else str(value)
    return "".join(c for c in text if c in "\n\t" or (c >= " " and c not in "\ufffe\uffff" and not "\ud800" <= c <= "\udfff"))


class _Runs(HTMLParser):
    """Turns the PDF's own markdown output into Word runs, so both files format alike."""

    def __init__(self, paragraph):
        super().__init__(convert_charrefs=True)
        self.paragraph, self.active, self.link = paragraph, [], None

    def handle_starttag(self, tag, attrs):
        if tag == "a":
            rel = self.paragraph.part.relate_to(
                dict(attrs)["href"], RELATIONSHIP_TYPE.HYPERLINK, is_external=True
            )
            self.link = OxmlElement("w:hyperlink")
            self.link.set(qn("r:id"), rel)
            self.paragraph._p.append(self.link)
        else:
            self.active.append(tag)

    def handle_endtag(self, tag):
        if tag == "a":
            self.link = None
        elif tag in self.active:
            self.active.remove(tag)

    def handle_data(self, data):
        run = self.paragraph.add_run(data)
        if self.link is not None:
            self.link.append(run._r)
            run = Run(run._r, self.paragraph)
            run.font.color.rgb = RGBColor(0x05, 0x63, 0xC1)
            run.font.underline = True
        for tag in self.active:
            setattr(run.font, _STYLES[tag], True)


def _write(paragraph, value):
    parser = _Runs(paragraph)
    html = convert_markdown_formatting_to_html(convert_markdown_links_to_html(_plain(value)))
    parser.feed(str(html))
    parser.close()
    return paragraph


def _bold(paragraph, value):
    """Bold a whole field, links included; markdown inside it still applies."""
    _write(paragraph, value)
    for r in paragraph._p.iter(qn("w:r")):
        Run(r, paragraph).font.bold = True


def _line(doc, left, right, sub=None, more=False):
    """Bold text on the left, dates on the right margin, optional italic line under it.

    `more`: bullets follow, so keep the entry on the same page as the first one.
    """
    section = doc.sections[0]
    p = doc.add_paragraph()
    p.paragraph_format.tab_stops.add_tab_stop(
        section.page_width - section.left_margin - section.right_margin, WD_TAB_ALIGNMENT.RIGHT
    )
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.keep_with_next = bool(sub or more)
    _bold(p, left)
    if right:
        p.add_run("\t")
        _write(p, right)
    if sub:
        p = doc.add_paragraph()
        p.paragraph_format.keep_with_next = more
        for run in _write(p, sub).runs:
            run.font.italic = True


def _join(*parts, sep=", "):
    return sep.join(str(p) for p in parts if p)


def _section(doc, section):
    kind, content = section.get("type"), section.get("content")
    doc.add_heading(_plain(section.get("name")), level=1)
    if not isinstance(content, list):
        _write(doc.add_paragraph(), content)
        return
    if kind == "inline-list":
        _write(doc.add_paragraph(), " | ".join(str(i) for i in content))
        return
    for item in content:
        if not isinstance(item, dict):
            _write(doc.add_paragraph(style="List Bullet"), item)
        elif kind == "experience":
            _line(doc, item.get("company") or item.get("title"), item.get("dates"),
                  item.get("title") if item.get("company") else None,
                  more=bool(item.get("description")))
            for bullet in item.get("description") or []:
                _write(doc.add_paragraph(style="List Bullet"), bullet)
        elif kind == "education":
            _line(doc, item.get("degree") or item.get("school"), item.get("year"),
                  _join(item.get("school") if item.get("degree") else None, item.get("field_of_study")))
        else:  # certifications
            _line(doc, item.get("certification"), item.get("date"), item.get("issuer"))


def _style(style, font, size, color=RGBColor(0, 0, 0), bold=None):
    style.font.name, style.font.size, style.font.color.rgb, style.font.bold = font, Pt(size), color, bold
    fonts = style.element.get_or_add_rPr().get_or_add_rFonts()
    for theme in ("asciiTheme", "hAnsiTheme", "eastAsiaTheme", "cstheme"):
        fonts.attrib.pop(qn(f"w:{theme}"), None)  # a theme font overrides the named one
    fonts.set(qn("w:cs"), font)


def generate_docx(data, output, classic=False):
    """Write ``data`` (decoded, blank entries dropped, social links resolved) as .docx."""
    contact = data["contact_info"]
    name = _plain(contact.get("name"))
    doc = Document()
    doc.core_properties.author, doc.core_properties.title = name[:255], f"{name} Resume"[:255]
    doc.core_properties.comments = ""

    page = doc.sections[0]
    # Same paper as the PDF: the chosen size, else each design's default
    letter = contact.get("paper_size", "letter" if classic else "a4") == "letter"
    page.page_width, page.page_height = (Inches(8.5), Inches(11)) if letter else (Mm(210), Mm(297))
    page.left_margin = page.right_margin = Inches(0.8)
    page.top_margin = page.bottom_margin = Inches(0.7)

    font = "Times New Roman" if classic else "Arial"
    _style(doc.styles["Normal"], font, 11 if classic else 10)
    _style(doc.styles["Title"], font, 20, bold=True)
    _style(doc.styles["Heading 1"], font, 13, bold=True)
    for style in ("Normal", "List Bullet"):
        doc.styles[style].paragraph_format.space_after = Pt(2)
    heading = doc.styles["Heading 1"].paragraph_format
    heading.space_before, heading.space_after = Pt(12), Pt(3)

    title = doc.add_paragraph(name, style="Title")
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.paragraph_format.space_after = Pt(2)
    border = title.style.element.pPr.find(qn("w:pBdr"))
    if border is not None:
        title.style.element.pPr.remove(border)

    # Written as typed, not as markdown: an email like a_b_c@x.com must keep its underscores
    line = doc.add_paragraph()
    line.alignment = WD_ALIGN_PARAGRAPH.CENTER
    runs = _Runs(line)
    details = [(contact.get("location"), None), (contact.get("phone"), None)]
    details.append((contact.get("email"), f"mailto:{contact.get('email')}"))
    details += [(s.get("display_text"), s.get("url")) for s in contact.get("social_links") or [] if s.get("url")]
    for label, url in details:
        if not _plain(label).strip():
            continue
        if len(line._p.xpath("w:r|w:hyperlink")):
            runs.handle_data(" | ")
        if url:
            runs.handle_starttag("a", [("href", url)])
        runs.handle_data(_plain(label))
        runs.handle_endtag("a")

    for section in data.get("sections") or []:
        _section(doc, section)
    doc.save(output)
