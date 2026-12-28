// The modern design, first made in HTML and laid out on wkhtmltopdf's own pixel grid.
// Data arrives as in templates/classic/resume.typ: values and pre-split markdown runs.
// Icons arrive as a path under the compile root, or none when there is no usable image.

#let d = json("data.json")
#let ci = d.contact_info
#let px = 0.576295pt // one CSS pixel on wkhtmltopdf paper
#let draw(value) = str(value).replace(regex("[ \t\r\n]+"), " ").replace(regex(d.undrawable), " ")
#let has(k) = { let v = ci.at(k, default: none); v != none and str(v).trim() != "" }
#let f(item, key) = { let v = item.at(key, default: none); if v == none { () } else { v } }
#let name = if has("name") { draw(ci.name) } else { "" }

#let letter = ci.at("paper_size", default: none) == "letter"
#let (paper-width, paper-height) = if letter { (612pt, 792pt) } else { (595pt, 842pt) }
#let (body-width, body-height) = if letter { (1007 * px, 1340 * px) } else { (977 * px, 1427 * px) }
#set document(title: name + "'s Resume", author: name)
#set page(width: paper-width, height: paper-height, margin: (
  left: 9.75pt + 10 * px, right: paper-width - 9.75pt - 10 * px - body-width,
  top: 9.75pt, bottom: paper-height - 9.75pt - body-height,
))
#set text(font: "DejaVu Sans", lang: "en", hyphenate: false, kerning: false, ligatures: false)
#set par(justify: false, linebreaks: "simple", leading: 0pt, spacing: 0pt)
#set block(spacing: 0pt)
#set underline(offset: 1.6 * px, stroke: 1 * px)
#set strike(offset: -4.4 * px, stroke: 1 * px)

// Qt cuts every glyph advance down to 1/64 pixel. This is the mean loss per character, by font size;
// without it some lines wrap earlier than they did in the HTML version.
#let qt-tracking = ("13": -0.008, "14": -0.0086, "15": -0.0066, "16": -0.0045, "20": -0.007, "36": -0.0067)
// CSS line box: font size, then pixels above and below the baseline
#let styled(size, above, below, body, ..args) = {
  set text(size: size * px, top-edge: above * px, bottom-edge: -below * px, tracking: qt-tracking.at(str(size)) * px, ..args)
  body
}
// CSS margin: neighbours collapse to the larger, and it vanishes at a page edge
#let margin(n) = v(n * px, weak: true)

// Break a word anywhere, but only when it is wider than its whole line.
// An empty box allows a break and adds nothing to copied text.
#let breakable-words(width, body) = {
  show regex("[^\s-]+/[^\s-]+-?"): box // no line break after a slash, as in "CI/CD"
  show regex("\S{12,}"): it => context if measure(it).width > width {
    it.text.clusters().join(box())
  } else { it }
  body
}

// Moves to the next page in one piece, unless it is too tall for any page
#let whole(body) = layout(size => {
  let fits = measure(block(width: size.width, body)).height <= body-height
  block(breakable: not fits, width: 100%, body)
})

#let md(runs) = [] + for r in runs {
  let c = [#draw(r.t)]
  if r.b { c = strong(c) }
  if r.i { c = emph(c) }
  if r.s { c = strike(c) }
  if r.u or r.l != none { c = underline(c) }
  if r.l != none { c = link(r.l, c) }
  c
}

// Read as bytes, so a JPG named .png still loads
#let picture(path, size: 16) = image(read(path, encoding: none), width: size * px, height: size * px, fit: "stretch")
#let icon(path, gap) = if path != none { box(baseline: 4 * px, picture(path)); h(gap * px) }

#let bullet = move(dy: 6.6 * px, circle(radius: 3 * px, fill: black))
#let bullets(items, indent: 40) = for it in items {
  whole(styled(16, 15, 4, list(
    marker: bullet, indent: (indent - 17.5) * px, body-indent: 11.5 * px,
    breakable-words(body-width - indent * px, md(it)),
  )))
}

// --- Header ---
#let top = if name != "" { 24 } else if has("location") { 14 } else { 10 }
#v(top * px)
#if name != "" { styled(36, 34, 9, weight: "bold", par(name)) }
#if has("location") {
  margin(14)
  styled(14, 15, 6, par[#icon(d.icons.location, 5)#draw(ci.location)])
}
#margin(5)
#styled(14, 13, 4, par(leading: 5 * px, {
  let parts = ()
  let contact(path, gap, body) = box[#icon(path, gap)#body]
  if has("email") { parts.push(contact(d.icons.email, 10, link("mailto:" + ci.email, draw(ci.email)))) }
  if has("phone") { parts.push(contact(d.icons.phone, 5, draw(ci.phone))) }
  for s in f(ci, "social_links") {
    let (url, platform) = (f(s, "url"), f(s, "platform"))
    if type(url) == str and url.trim() != "" and platform.len() > 0 {
      parts.push(contact(s.icon, 10, link(url, draw(s.text))))
    }
  }
  parts.join(h(25 * px, weak: true))
}))
#v(15 * px)
#block(width: 100%, height: 1 * px, fill: rgb("#ccc"))
#margin(15)

// --- Sections ---
#let heading-block(sec) = block(inset: (y: 5 * px), styled(20, 22, 8, weight: "bold", par(draw(sec.name))))

#let job-block(job) = {
  let (title, dates, desc) = (f(job, "title"), f(job, "dates"), f(job, "description"))
  let indent = if job.icon != none { 24 } else { 0 }
  block(breakable: false, {
    if job.icon != none { place(picture(job.icon)) }
    pad(left: indent * px, breakable-words(body-width - indent * px, {
      styled(16, 15, 4, weight: "bold", fill: rgb("#333"), par(md(f(job, "company"))))
      if title.len() > 0 {
        margin(2)
        styled(15, 16, 6, weight: "bold", fill: rgb("#333"), par(md(title)))
      }
      if dates.len() > 0 { margin(2); styled(14, 15, 6, fill: rgb("#666"), par(md(dates))) }
    }))
    v(if dates.len() > 0 { 8 * px } else { 10 * px })
  })
  if desc.len() > 0 {
    v(5 * px)
    bullets(desc, indent: 32)
  }
}

#let education-block(edu) = breakable-words(body-width, {
  let (degree, school, year) = (f(edu, "degree"), f(edu, "school"), f(edu, "year"))
  styled(14, 15, 6, par({
    if edu.icon != none { icon(edu.icon, 5); [ ] }
    strong(md(degree)); if degree.len() > 0 and school.len() > 0 { ", " }
    md(school); if year.len() > 0 and degree.len() + school.len() > 0 { " - " }
    md(year)
  }))
  let field = f(edu, "field_of_study")
  if field.len() > 0 { margin(5); styled(13, 14, 5, fill: rgb("#555"), par(emph(md(field)))) }
})

#let certification(item, indent) = whole({
  let body = if type(item) == dictionary {
    let (issuer, date) = (f(item, "issuer"), f(item, "date"))
    strong(md(f(item, "certification")))
    if issuer.len() > 0 [, #md(issuer)]
    if date.len() > 0 [ (#md(date))]
  } else { md(item) }
  let path = if type(item) == dictionary { item.icon }
  block(width: 100%, {
    if path != none { place(picture(path, size: 20)) }
    pad(left: indent * px, top: 1 * px, styled(16, 15, 4, breakable-words(body-width - indent * px, par(body))))
  })
})

#let inline-items(items) = styled(16, 15, 4, breakable-words(body-width, par(
  for (n, it) in items.enumerate() {
    let last = n + 1 == items.len()
    let body = { md(it); if not last { h(8 * px); text(fill: rgb("#666"))[•] } }
    box(body)
    if not last { h(10 * px) }
  }
)))

#let columns-block(items, count) = {
  let per-column = calc.ceil(items.len() / count)
  let columns = items.chunks(per-column)
  let width = body-width / columns.len()
  grid(columns: columns.len(), ..columns.map(column => block(width: width, inset: 10 * px, {
    for it in column {
      styled(16, 15, 4, list(
        marker: bullet, indent: 2.5 * px, body-indent: 11.5 * px,
        breakable-words(width - 40 * px, md(it)),
      ))
      v(5 * px)
    }
  })))
}

// A short list stays whole. A long one may break, but never right after the heading
#let lead(items) = if items.len() <= 6 { items.len() } else { 2 }

#for sec in d.sections {
  let (t, items) = (sec.type, sec.content)
  if t == "" { continue }
  // `first` stays on the heading's page; `rest` may break between entries
  let (gap, first, rest, after) = if t == "text" {
    (16, styled(16, 17, 7, breakable-words(body-width, par(md(items)))), none, 16)
  } else if t == "bulleted-list" {
    (16, bullets(items.slice(0, lead(items))), bullets(items.slice(lead(items))), 16)
  } else if t == "icon-list" {
    let indent = if items.any(it => type(it) == dictionary and it.icon != none) { 30 } else { 0 }
    let rows = items.map(it => certification(it, indent))
    (8, rows.slice(0, lead(items)).join(margin(10)), margin(10) + rows.slice(lead(items)).join(margin(10)), 12)
  } else if t == "inline-list" {
    (8, inline-items(items), none, 16)
  } else if t == "dynamic-column-list" {
    (8, columns-block(items, sec.columns), none, 12)
  } else if t == "experience" {
    let rows = items.map(job-block).map(whole)
    (8, rows.first(), margin(20) + rows.slice(1).join(margin(20)), 20)
  } else {
    let rows = items.map(education-block).map(whole)
    (8, rows.first(), margin(10) + rows.slice(1).join(margin(10)), 12)
  }
  margin(12)
  whole({ heading-block(sec); v(gap * px); first })
  rest
  margin(after)
}
