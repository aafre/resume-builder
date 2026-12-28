"""Render awkward resumes through both classic engines and print every difference.

Keep until LaTeX is deleted. Compares words, page count, links and margins, and
reports crashes. It cannot see ligature substitutions: text extraction undoes them.

Needs xelatex and poppler, so run it in the app image, from the repo root:

    docker run --rm --network none -v "$PWD/scripts:/app/scripts:ro" <image> \\
        python scripts/compare_classic_engines.py [output_dir]

PDFs are kept in output_dir (default: a new temp directory).
"""
import collections
import copy
import html
import json
import logging
import os
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
os.chdir(ROOT)
logging.disable(logging.CRITICAL)

import yaml

import app

OUT = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(prefix="classic-engines-")
os.makedirs(OUT, exist_ok=True)
base = yaml.safe_load(open('samples/classic/alex_rivera_data.yml', encoding='utf-8'))
T = lambda c, **k: {"name": "S", "type": "text", "content": c, **k}
def one(*secs, **ci): return {"contact_info": {"name": "Ann Lee", "email": "a_b@x.com", **ci}, "sections": list(secs)}
def exp(**j): return {"name": "Experience", "type": "experience", "content": [{"title": "Dev", "company": "Co", "dates": "2020", "description": ["did x"], **j}]}
L = "Led the migration of a large billing platform to a new provider with no downtime for customers. "
def grow(n):
    d = copy.deepcopy(base); e = next(s for s in d["sections"] if s.get("type") == "experience"); e["content"] = e["content"] * n; return d
C = {f"sample-{os.path.basename(p)[:-4]}": yaml.safe_load(open(p, encoding='utf-8')) for p in
     [f"samples/classic/{f}" for f in sorted(os.listdir("samples/classic")) if f.endswith(".yml")]}
C.update({
 "jobs-x2": grow(2), "jobs-x5": grow(5),
 "latin": one(T("Zoë Müller café naïve Łódź Đorđe Şişli Ñandú Øresund œuvre ß İstanbul ğ ő ű")),
 "vietnamese": one(T("Nguyễn Thị Hồng Phượng Đặng Trần")), "greek": one(T("Αθήνα Ελλάδα μηχανικός")),
 "cyrillic": one(T("Москва инженер Київ")), "chinese": one(T("Speaks 中文 and 日本語 and 한국어")),
 "arabic": one(T("Speaks العربية")), "hebrew": one(T("Speaks עברית")), "hindi": one(T("Speaks हिन्दी")),
 "emoji": one(T("Shipped 🚀 and ✅ and ★ rating ☎")), "arrows": one(T("10 → 20 ← ↑ ↓ ≥ 5 ≤ 6 ≈ ± × ÷ − ° µ ² ½ ∞ √ Δ")),
 "punct": one(T("“quoted” ‘it’ – en — em … • · € £ ¥ ₹ ₺ © ® ™ § ¶ † № ‰ non\u00a0break zero\u200bwidth soft\u00adhyphen ‑")),
 "ascii-quotes": one(T("\"quoted\" 'it' it's 5'10\" -- --- ... `code` ?` !` << >> ,,")),
 "specials": one(T(r"100% & $5 #1 a_b_c {x} ~40 ^2 \cmd C:\dir <tag> | @me [x] = *star + / //path /*c*/")),
 "markdown": one(T("**bold** *it* __b__ _i_ ~~gone~~ ++under++ ***both*** **a *b* c** [link](https://x.com/a_b_c?d=1&e=2#f) snake_case_name 2*3*4")),
 "links": one(T("[a](http://x.com) [m](mailto:a@b.com) [**b**](https://x.com/~me) https://bare.com/a_b [x](not a url) [y](javascript:alert)")),
 "hyphen-links": one(T("[site](https://my-site.com/a-b--c) text"), email="ann-lee@my-co.com", social_links=[{"platform": "website", "url": "ann-lee.dev/~me_x"}]),
 "html": one(T("R&amp;D &lt;b&gt; AT&T <br> <b>x</b>")), "newlines": one(T("line one\nline two\n\npara two\n- dash")),
 "tabs": one(T("a\tb   c    d")), "long-token": one(T("x" * 180), {"name": "L", "type": "bulleted-list", "content": ["https://example.com/" + "abc/" * 40]}),
 "long-name": one(T("x"), name="Maximiliana Alexandra Konstantinopoulou-Featherstonehaugh von Habsburg"),
 "long-contact": one(T("x"), location="Llanfairpwllgwyngyll, Isle of Anglesey, Wales, United Kingdom", phone="+44 20 7946 0958 ext 1234", social_links=[{"platform": p, "url": f"{p}.com/in/ann-lee-long-handle-{p}"} for p in ["linkedin", "github", "twitter", "website", "medium", "behance"]]),
 "social-odd": one(T("x"), social_links=[{"platform": "linkedin", "url": ""}, {"platform": "", "url": "x.com"}, {"platform": "mastodon", "url": "https://m.social/@ann", "display_text": "ann & co_x"}]),
 "legacy-linkedin": one(T("x"), linkedin="linkedin.com/in/ann"), "no-contact": {"contact_info": {}, "sections": [T("x")]},
 "contact-specials": one(T("x"), name="A_n & Lee #1", location="50% ~ $here", phone=442079460958),
 "a4": one(T(L * 20), paper_size="a4"), "pagenum": one(T(L * 90), show_page_numbers=True), "nosections": one(),
 "notype-exp": one({"name": "Experience", "content": exp()["content"]}), "notype-other": one({"name": "Misc", "content": "hello"}, {"name": "Misc2", "content": ["a", "b"]}),
 "badtype": one({"name": "Odd", "type": "wat", "content": "hello"}), "type-case": one({"name": "S", "type": " Text ", "content": "hello"}),
 "exp-nodates": one(exp(dates="")), "exp-nocompany": one(exp(company=None)), "exp-titleonly": one(exp(company="", dates="", description=[])), "exp-nodesc": one(exp(description=None)),
 "exp-strdesc": one(exp(description="one string")), "exp-blankbullet": one(exp(description=["a", "", "  ", "b"])), "exp-numbers": one(exp(dates=2020, title=7)),
 "exp-md": one(exp(title="**Dev** [x](https://x.com)", company="A & B_c")),
 "edu": one({"name": "Education", "type": "education", "content": [{"degree": "BSc", "school": "MIT", "year": 2010, "field_of_study": "CS & AI"}, {"degree": "", "school": "Only", "year": ""}, {"degree": "D", "school": None, "year": "1"}, {"degree": "", "school": "", "year": "1999"}]}),
 "icon-list": one({"name": "Certs", "type": "icon-list", "content": [{"certification": "C1", "issuer": "I", "date": "2020", "icon": None}, {"certification": "C2", "issuer": "", "date": ""}, "plain"]}),
 "columns": one({"name": "Cols", "type": "dynamic-column-list", "content": [f"item {i} with a longer text that wraps" if i == 2 else f"item {i}" for i in range(9)]}),
 "inline": one({"name": "Inl", "type": "inline-list", "content": [f"Skill {i}" for i in range(60)]}),
 "nested-dash": one({"name": "B", "type": "bulleted-list", "content": ["- dash", "+ plus", "1. one", "= eq", "/ term: x", "#let x = 1", "$x$", "@ref", "<lab>"]}),
 "section-specials": one({**T("x"), "name": "R&D_#1 **b** $"}), "section-long": one({**T("x"), "name": "A Very Long Section Heading That Runs On And On Past One Line Of The Page For Sure Yes"}),
 "section-noname": one({"type": "text", "content": "x"}), "huge-text": one(T(L * 200)), "many-bullets": one({"name": "B", "type": "bulleted-list", "content": [L] * 90}),
})
def run(job):
    n, e = job; p = f"{OUT}/{n}.{e}.pdf"
    try:
        t = time.time()
        (app.generate_typst_pdf(copy.deepcopy(C[n]), p) if e == "typst" else app.generate_latex_pdf(copy.deepcopy(C[n]), None, p))
        return job, p, None, time.time() - t
    except BaseException as x: return job, None, f"{type(x).__name__}: {str(x)[:160]}", 0
with ThreadPoolExecutor(3) as ex: R = {j: r for j, *r in ex.map(run, [(n, e) for n in C for e in ("latex", "typst")])}
def sh(*a): return subprocess.run(a, capture_output=True, text=True).stdout
def facts(p):
    x = sh("pdftotext", "-bbox", p, "-"); words = []; off = 0; pages = 0; W = H = 0
    for m in re.finditer(r'<page width="([\d.]+)" height="([\d.]+)"|<word xMin="([-\d.]+)" yMin="([-\d.]+)" xMax="([-\d.]+)" yMax="([-\d.]+)">(.*?)</word>', x):
        if m[1]: W, H, pages = float(m[1]), float(m[2]), pages + 1
        else: words.append(html.unescape(m[7])); off += float(m[5]) > W - 40 or float(m[3]) < 40
    txt = re.sub(r"\s+|\u00ad|\u200b", "", "".join(words))
    return {"text": txt, "pages": pages, "off": off, "fonts": len(sh("pdffonts", p).splitlines()) - 2, "urls": sorted(set(re.findall(r"(?:https?|mailto):\S+", sh("pdfinfo", "-url", p))))}
bad = 0; times = collections.defaultdict(list)
for n in C:
    l, t = R[n, "latex"], R[n, "typst"]; msg = []
    if l[1] or t[1]: msg.append(f"latex={l[1] or 'ok'} typst={t[1] or 'ok'}")
    if l[0] and t[0]:
        a, b = facts(l[0]), facts(t[0]); times["latex"].append(l[2]); times["typst"].append(t[2])
        if a["pages"] != b["pages"]: msg.append(f"pages {a['pages']} -> {b['pages']}")
        if b["off"] or a["off"]: msg.append(f"past margin {a['off']} -> {b['off']}")
        if a["urls"] != b["urls"]: msg.append(f"urls -{[u for u in a['urls'] if u not in b['urls']][:3]} +{[u for u in b['urls'] if u not in a['urls']][:3]}")
        if a["text"] != b["text"]:
            ca, cb = collections.Counter(a["text"]), collections.Counter(b["text"])
            i = next((i for i, (x, y) in enumerate(zip(a["text"], b["text"])) if x != y), min(len(a["text"]), len(b["text"])))
            msg.append(f"text lost {''.join((ca - cb).elements())[:50]!r} gained {''.join((cb - ca).elements())[:50]!r} at ...{a['text'][max(0, i-8):i+25]!r} vs {b['text'][max(0, i-8):i+25]!r}")
    if msg: bad += 1; print(f"{n}: " + " | ".join(msg))
print(f"{len(C)} cases, {bad} differ; median s", {k: round(sorted(v)[len(v)//2], 2) for k, v in times.items()})
print("PDFs in", OUT)
