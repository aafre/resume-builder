"""Render resumes through both modern engines and print how far any word or icon moved.

Keep until the HTML template is deleted. Needs wkhtmltopdf and PyMuPDF, and DejaVu Sans as the only
sans font (as in the app image). From the repo root:

    python scripts/compare_modern_engines.py [output_dir] [name filter]
"""
import copy
import logging
import os
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]
os.chdir(ROOT)

import pymupdf
import yaml

import app
import resume_generator
from generate_example_previews import convert_flat_to_template_yaml

logging.disable(logging.CRITICAL)
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(prefix="modern-engines-"))
OUT.mkdir(parents=True, exist_ok=True)
FILTER = sys.argv[2] if len(sys.argv) > 2 else ""
TOLERANCE = 0.6  # points: one CSS pixel on wkhtmltopdf paper


def load(path):
    return yaml.safe_load(Path(path).read_text(encoding="utf-8"))


def one(*sections, **contact):
    return {"contact_info": {"name": "Ann Lee", "email": "ann@x.com", **contact}, "sections": list(sections)}


def sec(kind, content, name="Section"):
    return {"name": name, "type": kind, "content": content}


def longer(data, times):
    data = copy.deepcopy(data)
    for section in data["sections"]:
        if section.get("type") == "experience":
            section["content"] = section["content"] * times
    return data


LINE = "Led the migration of a large billing platform to a new provider with no downtime for customers. "
JOB = {"company": "Acme", "title": "Engineer", "dates": "2020 - 2021", "description": [LINE, LINE * 2, "Short"], "icon": "company_google.png"}
CERT = {"certification": "CKA", "issuer": "CNCF", "date": "2022", "icon": "certification_k8s.png"}
EDU = {"degree": "BSc", "school": "MIT", "year": "2010", "field_of_study": "Computer Science", "icon": "school_harvard.png"}

CASES = {f"sample-{p.stem}": load(p) for p in sorted(Path("samples/modern").glob("john*.yml"))}
for p in sorted(Path("resume-builder-ui/public/examples").glob("*.yml")):
    example = convert_flat_to_template_yaml(load(p)["resume"])
    CASES[f"role-{p.stem}"] = example
    CASES[f"role-{p.stem}-long"] = longer(example, 4)
for n in range(40):  # move the page cut through every part of an entry
    CASES[f"cut-{n:02}"] = one(sec("bulleted-list", ["x"] * n), sec("experience", [JOB] * 14, "Experience"), sec("education", [EDU] * 9, "Education"), sec("icon-list", [CERT] * 12), sec("text", LINE * 3))
CASES.update({
    "letter": {**longer(CASES["sample-john_doe"], 4), "contact_info": {**CASES["sample-john_doe"]["contact_info"], "paper_size": "letter"}},
    "markdown": one(sec("text", "**bold** *it* ***both*** ~~gone~~ ++under++ [link](https://x.com/a_b_c?d=1&e=2#f) snake_case_name")),
    "latin": one(sec("text", "Zoë Müller café naïve Łódź Đorđe Şişli Ñandú œuvre ß İstanbul Nguyễn Thị Hồng Phượng")),
    "greek-cyrillic": one(sec("text", "Αθήνα Ελλάδα μηχανικός Москва инженер Київ")),
    "symbols": one(sec("text", "“quoted” ‘it’ – en — em … • € £ ₹ © ™ → ≥ ½ ★ fi ffi office -- --- WAVE To")),
    "defect-long-token": one(sec("text", "see " + "y" * 150 + " end"), sec("bulleted-list", ["https://example.com/" + "abc/" * 40])),
    "long-heading": one(sec("text", "x", "A very long section heading that goes on and on and on past the end of the line for sure yes it does")),
    "long-text": one(sec("text", LINE * 90)),
    "inline": one(sec("inline-list", [f"Skill number {i}" for i in range(40)])),
    **{f"columns-{n}": one(sec("dynamic-column-list", [f"Item {i} with longer text" if i % 3 else f"Item {i}" for i in range(n)]), sec("text", "after")) for n in (1, 2, 3, 4, 5, 6, 7, 9, 13)},
    "bullets-90": one(sec("bulleted-list", [LINE * 2] * 45), sec("bulleted-list", ["a"] * 7)),
    "no-dates": one(sec("experience", [{**JOB, "dates": ""}, {**JOB, "description": []}, {**JOB, "title": ""}, JOB])),
    "edu-plain": one(sec("education", [{**EDU, "field_of_study": ""}, {**EDU, "field_of_study": None}, EDU])),
    "no-name": one(sec("text", "x"), name="", location="London"),
    "no-email": one(sec("text", "x"), email="", phone="+44 1"),
    "entities": one(sec("text", "R&amp;D <b>x</b> AT&T"), location="A & B <c>"),
    # the HTML versions of these are defects the Typst template does not copy
    "defect-long-contact": one(sec("text", "x"), phone="+44 20 7946 0958", social_links=[{"platform": p, "url": f"{p}.com/in/ann-lee", "display_text": f"ann-lee-{p}"} for p in ("linkedin", "github", "twitter", "website", "medium", "behance")]),
    "defect-emoji": one(sec("text", "a ✅ b 🚀 c")),
    "defect-missing-icons": one(sec("icon-list", [{**CERT, "icon": None}] * 2), sec("experience", [{**JOB, "icon": "gone.png"}])),
    "defect-long-cert": one(sec("icon-list", [{**CERT, "certification": LINE, "issuer": LINE}])),
})


def facts(path):
    chars, images, bullets, links = [], [], [], set()
    with pymupdf.open(path) as pdf:
        for number, page in enumerate(pdf):
            found = [(number, c["origin"], c["c"]) for b in page.get_text("rawdict", flags=0)["blocks"] for line in b["lines"] for s in line["spans"] for c in s["chars"] if c["c"].strip()]
            chars += sorted(found, key=lambda c: (round(c[1][1]), c[1][0]))
            images += sorted(((number, i["bbox"]) for i in page.get_image_info()), key=lambda i: (round(i[1][1]), i[1][0]))
            # A bullet is a small filled disc, drawn as a path by both engines
            discs = [d["rect"] for d in page.get_drawings() if d.get("fill") == (0, 0, 0) and 2.5 < d["rect"].width < 4 and 2.5 < d["rect"].height < 4]
            bullets += sorted(((number, ((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2)) for r in discs), key=lambda b: (round(b[1][1]), b[1][0]))
            links |= {link["uri"].rstrip("/") for link in page.get_links() if "uri" in link}
        return {"pages": len(pdf), "chars": chars, "images": images, "bullets": bullets, "links": links}


def compare(name):
    html, typst = OUT / f"{name}.html.pdf", OUT / f"{name}.typst.pdf"
    data = CASES[name]
    try:
        resume_generator.generate_pdf("modern", resume_generator.normalize_sections(copy.deepcopy(data)), str(html), session_id=f"cmp-{os.getpid()}-{name}")
    except OSError:  # a missing icon: the PDF is still written
        pass
    app.generate_typst_pdf(copy.deepcopy(data), typst, "modern", icons_dir=app.ICONS_DIR)
    a, b = facts(html), facts(typst)
    problems = [f"{key} {a[key]} -> {b[key]}" for key in ("pages", "links") if a[key] != b[key]]
    text_a, text_b = ("".join(c[2] for c in x["chars"]) for x in (a, b))
    move = 0
    if text_a != text_b:
        at = next((i for i, (x, y) in enumerate(zip(text_a, text_b)) if x != y), min(len(text_a), len(text_b)))
        problems.append(f"text order at {at}/{len(text_a)}: {text_a[max(0, at - 15):at + 25]!r} vs {text_b[max(0, at - 15):at + 25]!r}")
    else:
        for (pa, oa, _), (pb, ob, ch) in zip(a["chars"], b["chars"]):
            delta = 999 if pa != pb else max(abs(oa[0] - ob[0]), abs(oa[1] - ob[1]))
            move = max(move, delta)
        if move > TOLERANCE:
            first = next((x, y) for x, y in zip(a["chars"], b["chars"]) if x[0] != y[0] or max(abs(x[1][0] - y[1][0]), abs(x[1][1] - y[1][1])) > TOLERANCE)
            problems.append(f"moved {move:.2f}pt, first {first}")
    for kind in ("images", "bullets"):
        if len(a[kind]) != len(b[kind]):
            problems.append(f"{kind} {len(a[kind])} -> {len(b[kind])}")
            continue
        shift = max((max(abs(x - y) for x, y in zip(i[1], j[1])) if i[0] == j[0] else 999 for i, j in zip(a[kind], b[kind])), default=0)
        if shift > TOLERANCE:
            problems.append(f"{kind} moved {shift:.2f}pt")
    return name, move, len(a["chars"]), problems


def safe(name):
    try:
        return compare(name)
    except BaseException as e:
        return name, 0, 0, [f"{type(e).__name__}: {str(e)[:400]}"]


if __name__ == "__main__":
    names = [n for n in CASES if FILTER in n]
    with ThreadPoolExecutor(6) as pool:
        results = list(pool.map(safe, names))
    for name, _, _, problems in results:
        if problems:
            print(f"{name}: " + " | ".join(problems))
    clean = [r for r in results if not r[3]]
    print(f"{len(names)} cases, {len(clean)} match; {sum(r[2] for r in clean)} characters, largest move {max((r[1] for r in clean), default=0):.2f}pt")
    print("PDFs in", OUT)
