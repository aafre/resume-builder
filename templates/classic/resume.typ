// The classic design, first made in LaTeX.
// Data arrives as values via data.json (never parsed as markup), so no escaping.
// Markdown fields arrive pre-split into runs: [{t, b, i, s, u, l}, ...].

#let d = json("data.json")
#let ci = d.contact_info
// No embedded font can draw these: print a gap, not an empty box. Display text only, never links.
// (A string replace: a show rule runs out of nesting depth on long foreign-script text.)
#let draw(value) = str(value).replace(regex(d.undrawable), " ")
#let linkcolor = rgb(51, 51, 153)

// Vertical rhythm is calibrated to the xelatex baselines of reference PDFs.
// A Typst line box spans cap-height..baseline, so every gap below is
// (xelatex baseline-to-baseline distance) - (cap height of the next line):
// cap height ≈ 6.15pt @9pt, 6.83pt @10pt, 9.84pt @14.4pt, 17pt @24.88pt.
#let has(k) = { let v = ci.at(k, default: none); v != none and str(v).trim() != "" }
#let name = if has("name") { draw(ci.name) } else { "" }
#set document(title: name + " - Resume", author: name)
#set page(
  paper: if ci.at("paper_size", default: none) == "a4" { "a4" } else { "us-letter" },
  margin: 0.75in, footer-descent: 0%,
  numbering: if ci.at("show_page_numbers", default: false) == true { "1" } else { none },
)
#set text(font: "New Computer Modern", size: 10pt, lang: "en")
#set par(justify: true, leading: 5.17pt, spacing: 0pt)
#set block(spacing: 0pt)
#set list(marker: [•], indent: 2.4pt, body-indent: 5.7pt, spacing: 6.3pt)
#show link: set text(fill: linkcolor)
// The font's TeX ligatures would print "--" as a dash, "?`" as an inverted "?", ",," as a quote.
// Off for those sequences only, so "fi" and "ff" keep theirs.
#show regex("--+|[?!]`|,,|''|``"): set text(ligatures: false)
// Let long unbroken runs wrap. An empty box allows a break and adds nothing to copied text.
#show regex("\S{25,}"): it => it.text.clusters().chunks(20).map(c => c.join()).join(box())

#let md(runs) = [] + for r in runs {
  let c = [#draw(r.t)]
  if r.b { c = strong(c) }
  if r.i { c = emph(c) }
  if r.s { c = strike(c) }
  if r.u { c = underline(c) }
  if r.l != none { c = link(r.l, c) }
  c
}

// Moves to the next page in one piece, unless it is too tall for any page
#let whole(body) = layout(size => {
  let fits = measure(block(width: size.width, body)).height < 9in
  block(breakable: not fits, width: 100%, body)
})

// a field that may be missing or null
#let f(item, key) = { let v = item.at(key, default: none); if v == none { () } else { v } }

#let small(body) = {
  set text(size: 9pt)
  set par(leading: 4.8pt)
  body
}
// 1em-tall glyph sitting 0.125em below the baseline (FA font metrics), boxed to cap height so it
// does not push the line apart.
#let icon(name) = [#box(height: 0.683em, move(dy: -0.192em, image("icons/" + name + ".svg", height: 1em))) #h(0.5em)]
#let sep = [ #h(0.5em)#sym.dot.c #h(0.5em)]
#let social-icons = (
  linkedin: "linkedin", github: "github", twitter: "twitter", website: "globe",
  stackoverflow: "stack-overflow", medium: "medium", youtube: "youtube",
  behance: "behance", dribbble: "dribbble", pinterest: "pinterest",
)

// --- Header ---
#v(0.4pt)
#align(center, text(size: 24.88pt, weight: "bold", name))
#v(8.07pt)
#let contact(name, body) = box[#icon(name)#body]
#align(center, par(justify: false, {
  let parts = ()
  if has("location") { parts.push(contact("map-marker-alt", draw(ci.location))) }
  if has("phone") { parts.push(contact("phone", draw(ci.phone))) }
  if has("email") { parts.push(contact("envelope", link("mailto:" + ci.email, draw(ci.email)))) }
  for s in f(ci, "social_links") {
    let (url, platform) = (f(s, "url"), f(s, "platform"))
    if type(url) == str and url.trim() != "" and platform.len() > 0 {
      parts.push(contact(social-icons.at(platform, default: "link"), link(url, draw(s.text))))
    }
  }
  parts.join(sep)
}))

// --- Sections ---
// gap from the heading rule down to the first line, by section type
#let first-gap = (
  "experience": 9.47pt, "education": 10.07pt, "bulleted-list": 6.35pt,
  "icon-list": 6.35pt, "dynamic-column-list": 7.25pt,
)
// gap from a section's last line down to the next heading
#let gap-after = (
  "experience": 18.36pt, "bulleted-list": 18.36pt, "icon-list": 18.36pt, "education": 17.46pt,
)

#let prev = none
#for sec in d.sections {
  let t = sec.type
  let items = sec.content

  v(if prev == none { 26.2pt } else { gap-after.at(prev, default: 16.86pt) })
  prev = t
  block(sticky: true, {
    par(justify: false, text(size: 14.4pt, weight: "bold", draw(sec.name)))
    v(8.9pt)
    line(length: 100%, stroke: 0.8pt)
    v(first-gap.at(t, default: 6.05pt))
  })

  if t == "text" {
    small(par(md(items)))
  } else if t == "bulleted-list" or t == "icon-list" {
    set list(spacing: 5.8pt)
    small(list(..items.map(it => if type(it) == dictionary [
      #md(f(it, "certification")) (#md(f(it, "issuer")), #md(f(it, "date")))
    ] else { md(it) })))
  } else if t == "inline-list" {
    small(par(items.map(md).join[ • ]))
  } else if t == "dynamic-column-list" {
    small(grid(columns: (22%,) * 4, column-gutter: 1fr, row-gutter: 4.8pt, ..items.map(md)))
  } else if t == "experience" {
    for (n, job) in items.enumerate() {
      if n > 0 { v(14.07pt) }
      whole({
        block(sticky: true, {
          par(strong(md(f(job, "title"))))
          v(5.17pt)
          par((f(job, "company"), f(job, "dates")).enumerate().filter(((_, r)) => r.len() > 0)
            .map(((k, r)) => if k == 0 { emph(md(r)) } else { md(r) }).join(sep))
          v(7.75pt)
        })
        let desc = f(job, "description")
        if desc.len() > 0 { small(list(..desc.map(md))) }
      })
    }
  } else if t == "education" {
    for (n, edu) in items.enumerate() {
      if n > 0 { v(13.07pt) }
      block(breakable: false, {
        let (degree, school, year) = (f(edu, "degree"), f(edu, "school"), f(edu, "year"))
        par({
          strong(md(degree)); if degree.len() > 0 and school.len() > 0 { ", " }
          emph(md(school)); if year.len() > 0 and degree.len() + school.len() > 0 { " - " }
          md(year)
        })
        let fos = f(edu, "field_of_study")
        if fos.len() > 0 { v(4.85pt); small(par(emph(md(fos)))) }
      })
    }
  }
}
