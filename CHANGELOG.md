# Changelog

All notable changes to this project will be documented in this file.

## [3.42.0] - 2026-12-30

### 🚀 Features

- **seo:** Serve prerendered pages to 12 more bots

### 🐛 Bug Fixes

- **legal:** Say guest resumes are stored on our servers
- **content:** Correct claims that resume data stays in the browser
- **content:** Correct storage, AI and template claims on comparison pages
- **content:** Say resumes download as PDF or Word
- **help:** Replace encryption and ATS overclaims

### 📚 Documentation

- **readme:** Correct the storage and tracking claims
- **readme:** Drop ATS result claims
- **readme:** Use one tested local setup path

## [3.41.2] - 2026-12-30

### 🐛 Bug Fixes

- **ci:** Limit release notes to the latest version

## [3.41.1] - 2026-12-30

### ⚡ Performance

- **editor:** Keep useUnifiedDragDrop handlers stable when sections change ([#958](https://github.com/aafre/resume-builder/pull/958))

## [3.41.0] - 2026-12-29

### 🚀 Features

- **email-templates:** Match auth emails to the 2026 theme

### 🐛 Bug Fixes

- **auth:** Handle expired email links in auth callback
- **email-templates:** Use absolute site links in the footer

## [3.40.0] - 2026-12-28

### 🚀 Features

- **pdf:** Build classic downloads with Typst, LaTeX as fallback

### 🐛 Bug Fixes

- **pdf:** Keep classic link addresses free of LaTeX escaping
- **pdf:** Give the standalone LaTeX script the same link addresses
- **modern:** Keep headings with their content across pages
- **editor:** Warn only for scripts the classic PDF cannot draw
- **pdf:** Keep a Modern PDF when wkhtmltopdf only complains

### ⚡ Performance

- **pdf:** Build Modern PDFs without a second Python process

### 🧪 Testing

- **modern:** Cover kept headings and split lists

### ⚙️ Miscellaneous Tasks

- **scripts:** Add classic engine comparison harness

## [3.39.0] - 2026-12-28

### 🚀 Features

- **export:** Build an editable Word file from the resume
- **editor:** Download the resume as Word
- **editor:** Match the open resume to a job description
- **pdf:** Choose A4 or US Letter for any design
- **ai:** Move from gpt-4o-mini to gpt-6-luna
- **db:** Add atomic daily limit reservation for AI calls
- **tailor-resume:** Add request limits and honest-edit checks
- **tailor-resume:** Add fail-closed edge function
- **tailor:** Collect rewordable resume text and apply edits
- **tailor:** Flag job keywords an edit would add
- **tailor:** Add tailor-resume client and analytics
- **tailor-resume:** Add review and job-match prompts
- **tailor-resume:** Review lines and match a job by meaning
- **tailor:** Move the client to review and job-match requests
- **tailor-resume:** Add proofread and first-line prompts
- **tailor-resume:** Add small fixes and first-line picks to review
- **tailor:** Return fixes and first-line picks from a review
- **review:** Add line helpers and the word animation
- **editor:** Review the resume in place, not in a modal
- **editor:** Add the AI mark, tooltip and on-ink button
- **review:** Explain each fix and take them one at a time
- **review:** Undo and redo every AI change, also after a refresh
- **tailor:** Refine lines on request, ask less, let people choose UK or US
- **review:** Rewrite any line, improve all, choose spelling, offer a job post
- **review:** Show their own lines while AI reads, then a map of the resume
- **review:** Dock undo and next line in thumb reach on phones
- **review:** Suggest skills to add or remove
- **review:** Show skill changes with their reason and undo
- **review:** Drop rewrites that do not beat the original line
- **review:** Match the whole resume and suggest where answers go
- **review:** Label the job button by what it does
- **landing:** Spread example resumes as a fan in the hero
- **tailor:** Write a first resume from rough notes
- **start:** Answer 3 questions when you have no resume
- **start:** Show their notes being read, and shorten the privacy line
- **resumes:** Put a given name on a new resume
- **resumes:** Keep the given name in the 3-question start
- **landing:** Tell one resume's story below the logos
- **db:** Count each AI function's site limit on its own
- **tailor-resume:** Suggest what to tap and write the resume from it
- **landing:** Name the step-by-step start
- **start:** Build a resume step by step, mostly by tapping
- **ai:** Write a punchier summary and offer strengths to tap
- **start:** Ask what people count on them for, and nudge for experience

### 🐛 Bug Fixes

- **import:** Keep slash dates, accept any language, explain scans
- **import:** Stop cutting off long resumes and rejecting unscored ones
- **import:** Accept files with no MIME type, track failure causes
- **import:** Use the current session for dropped files
- **pdf:** Keep underscores in link addresses
- **pdf:** Print underscores in Classic contact details and headings
- **modal:** Open dialogs at the top on small screens
- **format:** Keep C++ and snake_case as typed
- **keywords:** Count listed two-word skills mentioned once
- **import:** Read link URLs behind clickable text in PDFs
- **import:** Keep inline skill lists inline
- **import:** Stop silent content loss and flag missing lines
- **editor:** Show AI import warnings in the review banner
- **import:** Say when Cloudflare needs a click
- **import:** Make the import status message easier to read
- **export:** Let Word break pages between short entries
- **import:** Count every AI import towards the daily limit
- **analytics:** Label scanned files as no_text
- **tailor-resume:** Fit full-size requests in 3-byte scripts
- **tailor:** Pass over experience bullets that are not text
- **tailor-resume:** Check CJK text and other-script digits
- **tailor:** Hold back lines naming a bare domain
- **tailor-resume:** Word the voice rule for the model
- **tailor-resume:** Keep a fix from changing what a line says
- **tailor-resume:** Lower the site-wide cap to 500 a day
- **review:** Undo a fix with the original line breaks
- **review:** Add a gap line to a job created after the review
- **editor:** Stop text fields echoing changes from outside
- **review:** Show each slip and match full stops in rewrites
- **editor:** Stop action tooltips opening on tap
- **tailor:** Think longer on refine and slips, tighten spelling rules
- **review:** Keep undo off a matching line the person wrote
- **review:** Keep the improve-all undo working after one line is undone
- **review:** Keep the spelling menu readable in Safari
- **editor:** Stop iPhones zooming in on list fields
- **review:** Accept skill lists without a name
- **review:** Keep same-named skill lists apart and fill empty ones
- **review:** Count years worked without gaps, and name the field
- **prerender:** Keep ad markup out of saved HTML
- **hydration:** Adopt prerendered HTML instead of rebuilding it
- **html:** Preconnect to the configured Supabase host
- **hydration:** Keep the year and jobs cache out of first render
- **hydration:** Keep the page when its chunk fails to load
- **landing:** Stop hero role labels flashing on load
- **landing:** Make the hero fan swipeable on small screens
- **landing:** Keep hero taps working after a tablet rotates
- **start:** Say what the questions window is for
- **pdf:** Drop the separator beside a blank company, school or date
- **layout:** Keep the sticky header past the first screen
- **start:** Keep each place's ideas its own and drop empty sections
- **pdf:** Format dates and years on classic resumes
- **auth:** Clear wizard answers on sign-out

### 🚜 Refactor

- **turnstile:** Report unreachable apart from rejected

### 📚 Documentation

- **privacy:** Name the current OpenAI model
- **deploy:** Add tailor-resume deploy step
- **privacy:** Disclose resume review
- **privacy:** Say what the 3 questions send to OpenAI
- **privacy:** Say what the resume wizard sends
- **privacy:** Say that picked strengths go to the AI

### ⚡ Performance

- **templates:** Serve prerendered /templates to every visitor
- **static:** Cache hashed /assets for a year
- **landing:** Load the visible fan sheets eagerly
- **auth:** Keep the Supabase SDK out of the first load
- **landing:** Add 300px fan images for phones
- **templates:** Move the mobile ad below the hero
- **landing:** Load every hero sheet early, smaller on phones
- **prerender:** Drop the saved Supabase preload
- **landing:** Fetch the LCP hero sheet first
- **landing:** Load company logos after the hero

### 🎨 Styling

- **review:** Keep the bars small on a short resume

### 🧪 Testing

- **pdf:** Register the contact text filter in older tests
- **import:** Add repeat-run regression set for the AI step
- **import:** Report model, speed and tokens in the regression set
- **db:** Cover reserve_ai_call limits and permissions
- **parse-resume:** Pin Turnstile verify behaviour
- **tailor-resume:** Add prompt regression set
- **tailor:** Drop any cast and unused binding in edit tests
- **tailor-resume:** Drop an unknown verdict that has a question
- **tailor-resume:** Expect the job post in a review
- **editor:** Cover the in-place resume review
- **prerender:** Check hydration on every route users get

### ⚙️ Miscellaneous Tasks

- **docker:** Skip nested node_modules, pass Turnstile key to DEV builds
- **landing:** Fix hero button indentation

## [3.38.0] - 2026-12-26

### 🚀 Features

- **download-modal:** Neutral, trackable Trustpilot ask
- **reviews:** Ask for a review on a return visit

### 🐛 Bug Fixes

- **reviews:** Hide the ask once Trustpilot is opened

## [3.37.0] - 2026-12-26

### 🚀 Features

- **ai:** Move from gpt-4o-mini to gpt-6-luna

### 📚 Documentation

- **privacy:** Name the current OpenAI model

## [3.36.1] - 2026-12-26

### 🐛 Bug Fixes

- **ads:** Show the ad frame only when an ad fills
- **privacy:** Disclose AdSense cookies and ad choices

## [3.36.0] - 2026-12-26

### 🚀 Features

- **templates:** Optional per-template warning in selection modal
- **editor:** Change template from the More Options menu
- **editor:** Convert typed and pasted markdown links into links
- **editor:** Detect characters the PDF fonts can't render
- **editor:** Warn once before preview/download drops glyphs
- **editor:** Support bulk adding list and table items

### 🐛 Bug Fixes

- **resumes:** Save template-only changes despite unchanged content hash
- **editor:** Count template_id in autosave and preview change checks
- **scanner:** Match multi-word keywords regardless of word order
- **scanner:** Keep short skills and acronyms from JD skill lists
- **autosave:** Keep a template switch when the page reloads
- Support bulk adding resume section items
- Preserve commas in bulk-added items
- **editor:** End a typed link where its text ends
- **editor:** Run the bot check when jobs load, not over the editor
- **editor:** Never show a bot challenge over the resume

### 🧪 Testing

- **scanner:** Table test for inflection, word order, acronyms, synonyms

## [3.35.0] - 2026-12-26

### 🚀 Features

- **pdf:** Add drop_empty_sections render-time helper
- **pdf:** Opt-in page numbers via contact_info.show_page_numbers
- **editor:** Add page-number toggle to More Options menus

### 🐛 Bug Fixes

- **pdf:** Skip empty sections and blank entries in both PDF paths
- **pdf:** Hide empty contact fields in modern header
- **pdf:** Classic header, heading orphans, \small leaks, icon text
- **pdf:** Wrap long unbroken tokens in modern template
- **pdf:** Add break points to long tokens in classic template
- **resumes:** Use generic section set for blank start
- **pdf:** Offer page numbers on classic only, where they print

### 🧪 Testing

- **pdf:** Cover contact header and classic layout fixes
- **yaml:** Page-number setting survives Save/Load My Work
- **pdf:** Match tests to section dropping, break points and tex path

## [3.34.0] - 2026-12-26

### 🚀 Features

- **seo:** Serve recovery-prune 301s and noindex from Flask
- **seo:** Client redirect fallbacks and noindex meta for prune
- **seo:** Cut sitemap and prerender to the 44-page KEEP set
- **seo:** Retarget scanner at free ATS resume checker, brand first
- **seo:** Move scanner mobile-top ad below the tool and results
- **seo:** Link the ATS resume checker from prompts, ATS hub and nav
- **seo:** Swap duplicate landing card for the ATS resume checker
- **landing:** Add templates, ATS check and plain disclosure to student page
- **ads:** Run no explicit ad slots on the student page
- **bench:** Run every claude-resume-prompts prompt through Claude
- **content:** Record real Claude Sonnet 5.5 runs of all 25 prompts
- **content:** Show real Claude outputs under each resume prompt
- **content:** Show the logged-out flow on the no-sign-up page
- **bench:** Reddit thread pull and evidence scripts
- **content:** Rebuild reddit page on pulled thread evidence
- **seo:** Keep the Gemini prompts page indexable
- **blog:** Add builder buttons to the Claude and Gemini prompt pages

### 🐛 Bug Fixes

- **seo:** Noindex keyword role pages instead of 301ing them
- **content:** Stop inbound links claiming reddit recommends us
- **content:** Disclose founder posted our reddit mention
- **seo:** Drop pruned URLs from llms.txt and llms-full.txt
- **templates:** Stop showing an error notice when live previews fail
- **copy:** Remove Word, Google Docs and browser-only claims from page config
- **copy:** Name Amit as the owner and drop the team and satisfaction claims
- **copy:** Correct export, AI, storage and unsourced statistic claims
- **privacy:** Say guest resumes are stored and how to delete data
- **copy:** Replace ATS test claims with real application history
- **copy:** Describe ATS use without naming the owner

### 🚜 Refactor

- **content:** Point internal links at prune targets

### ⚡ Performance

- **cwv:** Reserve phone fill height for standard in-content ads
- **cwv:** Reserve scanner status height across model states

### 🧪 Testing

- **seo:** Check prune redirects in the link hygiene test

### ⚙️ Miscellaneous Tasks

- **seo:** Bump no-sign-up sitemap lastmod
- **seo:** Bump reddit page lastmod

## [3.33.0] - 2026-12-25

### 🚀 Features

- **analytics:** Send CLS, INP, LCP to PostHog as web_vital
- **ads:** Remove 6 low-earning explicit ad units
- **ads:** Serve test ads off the prod host
- **seo:** Ping IndexNow with changed pages after prod deploy
- **seo:** Serve full pages to ChatGPT, Claude and Perplexity
- **seo:** Serve full pages to Gemini's URL reader

### 📚 Documentation

- **ads:** Update CLAUDE.md for live explicit ads and kept units

## [3.32.0] - 2026-12-25

### 🚀 Features

- **feedback:** Ask one question after download and on leaving without one

### 🐛 Bug Fixes

- **autosave:** Flush pending save via keepalive on pagehide/hidden
- **api:** Keep stored icons when a save omits the icons key
- **autosave:** Stop re-renders cancelling the pending debounced save
- **copy:** Stop claiming guest resumes are stored on the device
- **copy:** Truthful wording in guest resume recovery prompt
- **editor:** Skip resume recovery prompt for blank resumes
- **autosave:** Save edits on close mid-save, tab switch and in-app exit
- **copy:** Correct guest storage claims in download and help windows
- **autosave:** Keep edits when a reload beats the closing save
- **editor:** Keep the guest saved badge on one line
- **feedback:** Shorten exit answers so the toast fits a phone
- **api:** Don't let an icon-less save hide a later icon removal
- **toast:** Keep showing messages after an undo toast closes
- **feedback:** Use the standard toast and centred layout for thanks

### 🧪 Testing

- **autosave:** Fake only the timers the hook uses

## [3.31.3] - 2026-12-25

### 🐛 Bug Fixes

- **api:** Validate session id and icon filenames in resume generation
- **latex:** Restrict section types to supported set
- **pdf:** Escape user text in HTML template and markdown filters
- **api:** Keep original icon names when checking paths
- **pdf:** Escape user text in modern template, allow only http/mailto links
- **pdf:** Decode HTML entities before LaTeX escaping in classic
- **editor:** Store plain text, not HTML entities, in rich text fields
- **pdf:** Decode only editor entities so link params survive

### 🧪 Testing

- **pdf:** Cover escaping of user text in modern and classic
- **editor:** Cover entity decoding and TipTap round trip

### ⚙️ Miscellaneous Tasks

- **test:** Pin backend tests to ubuntu-24.04 for wkhtmltopdf
- **latex:** Run xelatex without shell escape
- **pdf:** Restrict wkhtmltopdf file access to template assets

## [3.31.2] - 2026-11-15

### 🐛 Bug Fixes

- **seo:** Noindex non-prod hosts via X-Robots-Tag

## [3.31.1] - 2026-09-30

### 🐛 Bug Fixes

- **jobs:** Retry adzuna once on 502/503/504

## [3.31.0] - 2026-09-29

### 🚀 Features

- **jobs:** Return listing feed and fresh status from job search
- **jobs:** Gate job SEO pages behind JOBS_PSEO_ENABLED
- **analytics:** Add job impression and click events
- **jobs:** Shared job card with feed label and impression/click events
- **jobs:** Skip exhausted feeds, serve saved or refreshing results
- **analytics:** Add job_quota_exhausted event
- **jobs:** Show stale age label and refreshing state on /jobs
- **seo:** Mark /jobs noindex, follow via SEO config robots
- **jobs:** Expose visitor job availability from CF-IPCountry
- **jobs:** Add useJobsAvailable hook backed by the availability endpoint
- **nav:** Show Jobs link to everyone where jobs are available
- **jobs:** Hide job listings where no job feed serves the country
- **examples:** Add postingEvidence and roleVariant to job example types
- **examples:** Add PostingEvidence trust line and evidence table
- **examples:** Render posting evidence and role variant on example pages
- **examples:** Add forward deployed engineer example page data
- **examples:** Register forward-deployed-engineer in example index
- **examples:** Add staff software engineer example content
- **examples:** Register /examples/staff-software-engineer
- **examples:** Add MLOps engineer example with AI platform variant
- **examples:** Register mlops-engineer in job examples index
- **jobs:** Add per-IP rate limits and input caps to jobs endpoints
- **jobs:** Surface the server's 429 rate-limit message on /jobs
- **db:** Add ai_usage table for parse-resume rate limiting
- **parse-resume:** Cap daily imports per user/IP with 429
- **parse-resume:** Verify Cloudflare Turnstile token before AI parsing
- **turnstile:** Send bot-check token with resume import
- **turnstile:** Mount pre-clearance widget on jobs page and editor
- **download-modal:** Move Trustpilot ask above fold, cap job list
- **header:** Resolve auth state instantly from stored session
- **nav:** Unify mobile menu and account into unfolding header sheet
- **editor:** Simplify job match badge
- **nav:** Accent underline rail and promise tag on desktop header
- **editor:** Replace emoji save status with icon chip
- **nav:** Editorial index sheet with bottom-docked CTA on mobile
- **nav:** Add custom glyphs that act out each destination
- **nav:** Show Career Blog in desktop nav from xl
- **import:** Expose errorKind from useResumeParser
- **import:** Per-kind error states in TemplateStartModal
- **toast:** Restyle toasts as ink surface with per-kind glyphs
- **toast:** Make download success the peak toast
- **editor:** Show missing icons as an inline notice, not a toast
- **landing:** Replace resume count with animated infinity stat
- **landing:** Make infinity tracer a pulsing comet inside the ink
- **landing:** Pulse infinity comet every 4.5s
- **jobs:** Add file picker button to resume upload

### 🐛 Bug Fixes

- **jobs:** Show a single salary figure when min equals max
- **jobs:** Label and outline /jobs search fields, pad search button
- **jobs:** Render nav link optimistically to avoid layout shift
- **jobs:** Render editor sidebar jobs links optimistically
- **docker:** Copy job_feeds.py into the runtime image
- **jobs:** Run /jobs searches once availability resolves
- **jobs:** Name the searched title in the refreshing state
- **jobs:** Hide empty What's Next block after download
- **seo:** Send X-Robots-Tag noindex on /jobs app shell responses
- **jobs:** Key job search cache on feed query and rank per resume
- **jobs:** Prune and cap job search caches
- **jobs:** Redact feed credentials from logged errors
- **examples:** Use rowgroup scope for posting subgroup headers
- **examples:** Align FDE summary tenure with employment dates
- **examples:** Use 'an' before vowel-sound job titles
- **examples:** Align staff SWE summary tenure with employment dates
- **jobs:** Show submitted query in results heading, not live input
- **jobs:** Skip AI title fallback for non-job-title queries
- **jobs:** Mark Adzuna affiliate links rel=sponsored
- **jobs:** Require internal key and cap inputs on job AI edge functions
- **jobs:** Send internal key to job AI edge functions, skip when unset
- **turnstile:** Pass VITE_TURNSTILE_SITE_KEY into Docker build
- **suggest-roles:** Force json_object output to stop fenced-JSON 500s
- **turnstile:** Drop deprecated size:'invisible' render param
- **turnstile:** Time out token wait after 15s so import can't hang
- **auth:** Return 503 not 401 when Supabase auth times out
- **parse-resume:** Log why Turnstile verification failed
- **parse-resume:** Read upload before 429 so the response reaches the browser
- **import:** Show generic error when parse-resume returns non-JSON
- **turnstile:** Render interaction-only widget so managed challenges are solvable
- **parse-resume:** Check rate limit before buffering the upload
- **editor:** Never block download on a failed cloud save
- **toast:** Give undo 8s and pause it while focused
- **toast:** Say what failed and how to recover, never raw errors
- **editor:** Treat a null pre-action save as a failure
- **ui:** Drop rainbow icon tiles from feature cards
- **ads:** Give in-feed ad container full width so AdSense fills it
- **ui:** Give show-more-jobs its own button space above sticky footer
- **seo:** Align theme-color meta with chalk token
- **ui:** Replace rainbow celebration disc/particles with accent
- **ui:** Use accent-text for rich-text and markdown links
- **blog:** Migrate teal/blue/yellow/orange callouts to tokens
- **ui:** Match footer trust chips to accent token
- **ui:** Map success green/emerald to accent, rose to red
- **ui:** Normalise warning yellow/gradient to flat amber
- **ads:** Tokenise ad placeholder and surface colours
- **ui:** Make show-more-jobs read as an action, not a clipped card
- **landing:** Restore odometer keyframes dropped by comet change
- **download-modal:** Pin sticky footer to panel edge
- **jobs:** Skip AI tiers when no job feed answered
- **jobs:** Treat adzuna 401/403 as quota exhausted
- **jobs:** Show friendly copy for invalid resume file

### 🚜 Refactor

- **jobs:** Move Adzuna search behind a job feed interface
- **jobs:** Split engine search into fetch and rank
- **jobs:** Generalize migrate rate limiter into _rate_limited
- **auth:** Extract useSignOut hook
- **nav:** Drop unused nav link icons
- **header:** Drop redundant 'Free · No sign-up' tagline
- **toast:** Cut toasts for changes the user can already see
- **ui:** Migrate gray text/bg to ink tokens
- **ui:** Neutralise section-visual illustration greys to ink tints
- **landing:** Remove fabricated resume count

### 📚 Documentation

- **jobs:** Add jobs R1 ADR, revenue research and glossary
- **privacy:** Name Adzuna and the AI title functions and what they receive
- **privacy:** Disclose OpenAI processing in AI features
- **claude:** Exempt /examples* from brand-first title rule
- **env:** Document INTERNAL_FN_KEY for job AI edge functions
- **turnstile:** Document VITE_TURNSTILE_SITE_KEY and TURNSTILE_SECRET
- **design:** Document editorial index navigation
- **ops:** Add job feed log alert runbook
- **jobs:** Clarify adzuna 401/403 exhaustion is unconfirmed

### ⚡ Performance

- **jobs:** Cache ranked job searches for 15 minutes to save quota
- **landing:** Pause infinity tracer while stats band is off screen
- **jobs:** Defer turnstile pre-clearance until needed

### 🧪 Testing

- **analytics:** Type the idle-callback stub in job event test
- **jobs:** Fail any test that reaches a real job feed
- **examples:** Assert page without R1 fields renders no new blocks
- **hook:** Lock in 429 rate-limit message surfacing in useResumeParser
- **download-modal:** Cover job cap and review-first order
- **nav:** Mock useSignOut in header chrome test
- **turnstile:** Assert timed-out widget is removed, always restore timers
- **ads:** Update in-feed placeholder colour expectations

### ⚙️ Miscellaneous Tasks

- **build:** Pass VITE_AFFILIATE_JOB_SEARCH_ENABLED build arg
- **dev:** Enable jobs search by default in dev builds
- **gitignore:** Ignore revenue-tracking, point to private repo
- **dev:** Pass VITE_TURNSTILE_SITE_KEY in DEV build scripts

## [3.30.1] - 2026-09-24

### 🐛 Bug Fixes

- **seo:** Serve prerendered HTML to facebookexternalhit

## [3.30.0] - 2026-09-24

### 🚀 Features

- **nav:** Give anonymous visitors navigation on every breakpoint
- **a11y:** Add ModalShell, the shared overlay primitive
- **editor:** Show the resume as a document, not just a form
- **editor:** Make every delete recoverable, and teach the empty states
- **editor:** A real skeleton, one h1, and a tab you can find again
- **landing:** Deal real resumes in the hero instead of a wireframe
- **seo:** Restructure no-experience guide as 7-step how-to
- **seo:** Add ATS cluster internal links to de-orphan free-ats-resume-check
- **analytics:** Add PostHog with heatmaps only, no session recording
- **analytics:** Wire funnel events across auth, routing, and templates
- **analytics:** Instrument PDF download and the AI-import funnel
- **templates:** Add full-screen template reader with view-transition morph
- **editor:** Expose the real phase of a PDF build
- **editor:** Say what the workshop is doing during a PDF build
- **preview:** Rebuild the PDF preview as a sheet on a studio ground
- **my-resumes:** Morph the card thumbnail into the preview sheet
- **header:** Give the top nav a travelling rail and a scrolled state
- **header:** Choreograph the nav's transient states
- **scanner:** Show each keyword's evidence in the resume itself
- **blog:** Give every post a reading spine and a gutter contents rail
- **blog:** Make the index a front page you can navigate
- **examples:** Show the resumes on the hub, and morph a card into its sheet
- **seo:** Give the landing pages a tonal spine and a product-led hero
- **seo:** Wire the fifteen landing pages to the band system
- **templates:** Give the template sub-pages a spine and one authored moment
- **legal:** Migrate the legal and static pages, and give the policies a rail
- **examples:** Extend job-example schema with usefulness fields
- **examples:** Wire sitemap lastmod to A5 pilot meta.lastmod
- **blog:** Rewrite three thin-tail posts with answer-first differentiation
- **blog:** Rewrite returnship hub with verified programs + new career-break guide
- **seo:** Add Person author entity for Amit
- **examples:** B3 usefulness content for data-analyst, graphic-designer, marketing-coordinator, entry-level-marketing
- **examples,blog:** No-experience example page + teenager first-job guide
- **examples:** Usefulness fields for office/business example roles
- **examples:** Apply A5 usefulness schema to 4 entry-level roles
- **examples:** Populate A5 usefulness schema for 5 service/trade roles
- **seo:** Flag 6 keywords-cluster pages as consolidated (B5)
- **landing:** Mechanical odometer stats band
- **landing:** Derive resume count from build date
- **landing:** Set resume count rate to 520/day
- **landing:** Advance resume count to today's date after hydration
- **landing:** Live resume count, current on first view, ticks per minute

### 🐛 Bug Fixes

- **a11y:** Darken stone-warm and mist to clear WCAG AA
- **a11y:** Move focus rings from Signal Green to Deep Signal
- **a11y:** Pair warm greys by surface polarity; collapse mist
- **a11y:** Add skip link and drop the nested banner landmark
- **chrome:** Let the footer surface show through
- **a11y:** Give UserMenu expanded state, Escape, and focus return
- **nav:** Portal the drawer out of the backdrop-filtered header
- **a11y:** Drop ARIA menu roles UserMenu does not implement
- **editor:** Make the conversion action the loudest thing in the sidebar
- **editor:** Stop onboarding opening and closing with a sign-in push
- **a11y:** Give the editor's destructive and drag controls real targets
- **a11y:** Make the shared scroll lock actually lock, and use it in the editor
- **editor:** Bring the mobile drawer onto the system and stop it leaking
- **css:** Stop animate-pulse moving geometry
- **a11y:** Move landing accent text onto Deep Signal
- **a11y:** Keep the hero H1 visible in forced-colors mode
- **landing:** Let the H1 reach the system's display scale
- **landing:** Stop the fold cutting the mobile primary CTA in half
- **a11y:** Accent-text sweep — app shell
- **a11y:** Point blog prose links at accent-text (#007a48)
- **a11y:** Sweep blog components onto accent-text + tokens
- **a11y:** Move seo-page accent text onto Deep Signal
- **ui:** Replace the non-existent mist token with stone-warm
- **seo:** Fix pronoun agreement after anchor text change
- **seo:** Add inbound internal links to reddit page
- **seo:** Reposition reddit links to preserve content flow
- **seo:** Restore plural anchor text on ATS templates link
- **a11y:** Clear sticky header on step anchor jumps
- **analytics:** Categorise error types instead of sending raw messages
- **analytics:** Handle blocked posthog load without unhandled rejection
- **analytics:** Address independent review findings on PR #689
- **analytics:** Close heatmap URL leak and correct privacy disclosure
- **analytics:** Stop prerender firing phantom pageviews; don't log posthog key
- **a11y:** Don't override anchor jumps on direct or cross-route loads
- **security:** Verify possession of old session before migrating resumes
- **auth:** Store anonymous access token for migration proof
- **security:** Revoke public EXECUTE on migrate_user_preferences
- **security:** Bound the migration compat fallback by account age
- **security:** Rate limit anonymous resume migration per caller
- **api:** Make migration log lines identify caller, source and auth path
- **auth:** Keep orphaned anonymous work recoverable on migration denial
- **security:** Expire the no-token compat fallback on a wall clock
- **editor:** Stop the drag grip from spending 44px of dead layout
- **editor:** Bound the desktop measure
- **editor:** One source of truth for chrome heights
- **editor:** Centre the bounded column instead of shoving it at the rail
- **editor:** True up the mobile action bar reservation
- **design-system:** Neutralise the chalk-dark surface
- **my-resumes:** Make the ghost card reachable and put it on tokens
- **preview:** Fit the sheet to the printed page and hold the last print
- **scanner:** Make the evidence layer announce itself
- **blog:** Drop the duplicate reading spine
- **blog:** Align the card footers and thin the callout spine
- **examples:** Stop the skeleton wiping the prerendered resume
- **blog:** Remove the duplicate contents blocks and de-tint the keyword guide
- **ui:** Four defects found in the browser pass
- **templates:** Put the spec-sheet label on the documented mono step
- **blog:** Keep the contents rail sticky through the whole article
- **ads:** Keep side rails above full-bleed content sections
- **examples:** Bracket invented outcome metrics in A5 pilots
- **examples:** Stop double-prefixing salary outlook growth text
- **examples:** Gate relatedJobs curation on A5 schema, not a slug list
- **examples:** Refetch when navigating back to the prerendered slug
- **templates:** Never render noindex ErrorPage on /api/templates failure
- **seo:** Read every robots meta in the noindex audit
- **seo:** Match ClaudeBot and OAI-SearchBot for prerendered HTML
- **seo:** Stop stamping /examples build date, source /blog lastmod honestly
- **seo:** Keep curated blog lastmod when lastUpdated is unset
- **seo:** Repair stale llms.txt and blog index links, correct examples count
- **seo:** Restore 100% free claim, fix stale 24+ job titles count
- **blog:** Retry cut returnship rows with UA-bypass fetch, restore 5
- **seo:** Extend Person-author exclusion to the full MIRAGE blog tier
- **blog:** Keep legacy author bio on protected pages
- **blog:** Correct PayPal returnship region
- **blog:** Drop unsourced city detail from PayPal locations
- **seo:** Sitemap blog lastmod must never move backward
- **examples:** Retired MS cert name + fabrication-nudging FAQ copy
- **examples:** Quote data-analyst YAML item so the colon doesn't make it a map
- **blog:** Correct callout class + working-papers wording in teenager guide
- **examples:** Quote no-experience YAML item so the colon doesn't make it a map
- **examples:** Stop preview image retry loop when the webp is missing
- **examples:** Bracket invented outcome metrics in office/business roles
- **examples:** Bracket outcome metrics in entry-level role content
- **examples:** Bracket outcome/achievement metrics above resume: block
- **examples:** Bracket remaining electrician mistakes[].fix metric
- **seo:** Narrow B5 noindex set to data-analyst, registered-nurse
- **blog:** Repoint internal links off retired keywords post
- **blog:** Drop self-links left by keywords post retirement
- **analytics:** Strip query/hash from every url/referrer property
- **analytics:** Strip URLs in root-level $set/$set_once too
- **blog:** Hide inline contents blocks behind the article rail
- **blog:** Keep linkless ATS-check outline out of nav landmark
- **editor:** Guard concurrent resume creates with a ref
- **editor:** Cancel pending auto-import on manual choice or close
- **legal:** Skip section rail observer when IntersectionObserver missing
- **templates:** Lock all start CTAs during resume lookup
- **sitemap:** Always emit canonical prod host, not build VITE_APP_URL
- **ui:** AA contrast, breadcrumb wrap, on-palette 404 numeral

### 🚜 Refactor

- **a11y:** Extract the drawer focus trap into a shared hook
- **chrome:** Drop dead chrome-height variables
- **a11y:** Move three more overlays onto ModalShell
- **a11y:** Move LinkInsertion and TemplateStart onto ModalShell
- **a11y:** Finish the overlay migration - all 15 on ModalShell
- **editor:** Give resume section cards one on-system definition
- **editor:** Give the workbench a type spine and stop help repeating
- **landing:** Drop the accent sheen from the H1
- **resume-card:** Put the resume card on the design system
- **my-resumes:** Put the dashboard on the design system
- **ui:** Put the app shell and auth neutrals on tokens
- **ui:** Put the modal and dialog neutrals on tokens
- **ui:** Put the editor surface neutrals on tokens
- **ui:** Put the scanner and jobs neutrals on tokens
- **ui:** Put the remaining shared neutrals on tokens
- **404:** Put NotFound on the design tokens
- **design-system:** Replace stone-warm tokens with ink/white opacity
- **templates:** Drop the select-then-start two-click on template cards
- **templates:** Bring the page body onto the 2026 design system
- **editor:** Declare the workbench density scale
- **editor:** Put the section header gap on the block step
- **editor:** Collapse the nested item containers
- **editor:** Put the document column on the density scale
- **editor:** Remove the document-length spine from the side rail
- **blog:** Put the article callouts on the design system
- **blog:** Retire the read progress bar, fix the rail's scroll-spy
- **examples:** Make the resume one document instead of two
- **templates:** Put the selection modal on the design system
- **seo:** Put the shared sections on the band system
- **templates:** One-click start modal on design-system tokens

### 📚 Documentation

- **design:** Capture durable product truth in PRODUCT.md
- **design:** Add DESIGN.md and sidecar from incumbent system
- **design:** Sync design authority with the measured contrast pass
- Move the design system out of CLAUDE.md into DESIGN.md
- **privacy:** Disclose PostHog analytics and the no-recording stance
- **design-system:** Document stone-warm -> ink/white opacity swap
- **seo:** Scope the brand-first title rule to landing and product pages
- **claude:** Fix Blog Page Update Checklist for new lastmod resolution

### ⚡ Performance

- **landing:** Pause the hero's ambient loops once it scrolls away
- **landing:** Speed up hero deal loop from 15s to 9s

### 🎨 Styling

- **landing:** Alternate section grounds so the scroll has rhythm

### 🧪 Testing

- **landing:** Guard the hero sheet assets and their byte budget
- Cover migrate-anonymous-resumes authorization
- Cover the compat cutoff and migration rate limit
- Cover the compat window closing
- **templates:** Cover TemplateCarousel with /api/templates blocked
- **e2e:** Add noindex regression audit for all sitemap routes
- **seo:** Standalone noindex-audit config with no auth setup
- **seo:** Fix noindex-audit networkidle trap, add prerender+env guards
- **seo:** Wait for the blocked /api/* round trip before reading robots
- **seo:** Guard sitemap lastmod honesty and NOINDEX_ROUTES leakage
- Match revamped ErrorPage and LegalDocument copy

### ⚙️ Miscellaneous Tasks

- **chrome:** Delete the unrendered AnnouncementBar
- **editor:** Delete three unreferenced components and their test
- **css:** Delete the dead Toastify rules
- **sitemap:** Bump lastmod for resume-no-experience
- **sitemap:** Bump lastmod to deploy date for modified pages
- **build:** Pass VITE_POSTHOG_KEY through docker, CI, and dev scripts
- **seo:** Apply Wave 1 registry requests (B6, B8a, A4)
- **seo:** Register first-job-resume-teenager blog route
- **seo:** Add lastmod to 9 job example entries
- **sitemap:** Exclude noindexed job-keyword pages from sitemap
- **seo:** Noindex 2 consolidated keyword pages
- **seo:** 301 resume-keywords-by-industry to resume-keywords-guide

### Content

- **examples:** Pilot the usefulness fields on 3 roles

### Merge

- Impeccable/foundation into integration/impeccable-ui ([#702](https://github.com/aafre/resume-builder/pull/702))
- Impeccable/a11y-contrast into integration/impeccable-ui ([#703](https://github.com/aafre/resume-builder/pull/703))
- Impeccable/global-chrome into integration/impeccable-ui ([#704](https://github.com/aafre/resume-builder/pull/704))
- Impeccable/modals into integration/impeccable-ui ([#731](https://github.com/aafre/resume-builder/pull/731))
- Impeccable/editor into integration/impeccable-ui ([#732](https://github.com/aafre/resume-builder/pull/732))
- Impeccable/landing into integration/impeccable-ui ([#733](https://github.com/aafre/resume-builder/pull/733))
- Impeccable/hero-overdrive into integration/impeccable-ui ([#734](https://github.com/aafre/resume-builder/pull/734))
- Impeccable/app-shell-contrast into integration/impeccable-ui ([#741](https://github.com/aafre/resume-builder/pull/741))
- Impeccable/blog-contrast into integration/impeccable-ui ([#742](https://github.com/aafre/resume-builder/pull/742))
- Impeccable/seo-contrast into integration/impeccable-ui (PR-B)
- Impeccable/my-resumes into integration/impeccable-ui (PR-D, WS2)
- Impeccable/neutral-tokens into integration/impeccable-ui (PR-G)
- Impeccable/cleanup into integration/impeccable-ui (PR-F)
- Seo/no-experience-howto-steps into integration/release-2026-08-01
- Seo/ats-cluster-internal-links into integration/release-2026-08-01
- Seo/reddit-inbound-links into integration/release-2026-08-01
- Feat/posthog-analytics into integration/release-2026-08-01
- Fix/migrate-auth-guard into integration/release-2026-08-01 ([#722](https://github.com/aafre/resume-builder/pull/722))
- Release-2026-08-01 into integration/impeccable-ui

## [3.29.1] - 2026-07-14

### 🐛 Bug Fixes

- **marquee:** Remove white logo boxes, fix seamless loop, add grayscale hover ([#648](https://github.com/aafre/resume-builder/pull/648))

## [3.29.0] - 2026-07-14

### 🚀 Features

- **seo:** Add free ATS resume check guide ([#643](https://github.com/aafre/resume-builder/pull/643))

## [3.28.2] - 2026-07-12

### 🚀 Features

- **seo:** Emit HowTo schema on the how-to-write-a-resume guide

### 📚 Documentation

- Note robots.txt is served from GCS bucket, not the repo
- Add robots.txt GCS update gotchas (private ACL, cache purge) ([#640](https://github.com/aafre/resume-builder/pull/640))

### ⚙️ Miscellaneous Tasks

- **seo:** Allow ClaudeBot and Applebot-Extended in robots.txt
- **seo:** Trim llms.txt to high-value links, lead with key facts

## [3.28.1] - 2026-07-12

### ⚡ Performance

- **seo:** Unwrap ATS templates intro from scroll-reveal to fix desktop LCP

## [3.28.0] - 2026-07-05

### 🚀 Features

- **seo:** Retarget + de-fabricate reddit page for revenue recovery
- **seo:** Add humanize-AI-resume blog page for revenue recovery
- **seo:** Add ATS formatting rules blog page for revenue recovery
- **ui:** Add hero live-build keyframes and sequence utilities
- **ui:** Add title accent-scan, underline, scroll-gated hero sequence
- **ui:** Two-tier hero headline + mobile-visible live-build mockup
- **scanner:** Surface model-download progress copy
- **ops:** Add /health liveness endpoint

### 🐛 Bug Fixes

- **seo:** Serve X-Robots-Tag noindex for ai-cover-letter-prompts
- **ui:** Remove invalid double-opacity Tailwind modifiers, harden ad slot test
- **cls:** Fix top CLS sources on mobile
- Address all 6 Gemini review findings on PR #561
- **trustpilot:** Guard ensureTrustpilotLoaded against non-DOM env
- **cls:** Reserve 400px for mobile-top ad to prevent layout shift
- **ads:** Restore global mobile-top ad on non-editor pages, landing opts out
- **a11y:** Close Shift+Tab focus-trap escape when drawer itself is focused
- **a11y:** Raise sub-44px tap targets to 44px min (footer link, editor close/dismiss buttons)
- **scanner:** Add lexical match pass, recalibrate thresholds
- **scanner:** Improve JD keyword extraction quality
- **scanner:** Destructure statusText prop in ModelStatusIndicator
- **scanner:** Match stem-adjacent verbatim phrases in lexical pass
- **scanner:** Reject glue-word middle terms in trigram extraction
- **scanner:** Stem-match gerund-named known skills like mentoring
- **scanner:** Filter JD boilerplate unigrams hands-on and similar
- **scanner:** Tighten stem matching per review (bounded suffix, word-level dedup)
- **scanner:** Make Resume Keyword Scanner output correct and trustworthy ([#630](https://github.com/aafre/resume-builder/pull/630))

### 🚜 Refactor

- **ui:** Drop redundant inline tap-highlight styles, robustify ad slot test paths
- **ui:** Prefix hero particle list keys

### ⚡ Performance

- **mobile:** Eliminate 300ms tap delay + swipe-to-close drawer
- **mobile:** Modal safe-area, dvh units, Speculation Rules for LCP
- **editor:** Mobile editor UX — iOS zoom fix, tighter padding, accent borders
- **mobile:** Lazy-load Trustpilot widget only when download modal opens
- **landing:** Make hero stat count static for deterministic hydration
- **lcp:** Hydrate prerendered homepage to credit shell H1 as LCP
- **prerender:** Extend prerender-to-all to 5 SEO landing routes
- Replace yaml.safe_load with fast_yaml_load

### 🧪 Testing

- **resume-loader:** Fix flaky 404 retry test race

### ⚙️ Miscellaneous Tasks

- **seo:** Noindex + de-sitemap ai-cover-letter-prompts thin sibling
- Gitignore .worktrees directory
- **ads:** Remove dead efr-editor-sidebar ad unit (B3, $2.78/90d)
- Smoke-test the built Docker image before passing PR validation

### Build

- **prerender:** Tag prerendered root and allow route subset

## [3.27.0] - 2026-06-21

### 🚀 Features

- **seo:** Add "real cost of free resume builders" anchor page

### 🐛 Bug Fixes

- **seo:** Address review on hidden-costs table (a11y + corner clipping)

## [3.26.0] - 2026-06-18

### 🚀 Features

- **seo:** Rewrite reddit page title/meta for CTR recovery

## [3.25.1] - 2026-06-06

### 🐛 Bug Fixes

- **a11y:** Use higher-contrast color for mono labels and small text
- **a11y:** Restore text-accent on dark-bg CTA labels in 3 more components
- **api:** Stop corrupting updated_at on metadata-only resume updates
- **ui:** Sync updated_at in cache after resume rename
- **db:** Drop updated_at trigger on resumes table
- **cls:** Move shell CSS to head; remove mobile-ad reservation
- **cls:** Sync initial React mount; add web-vitals CLS attribution
- **cls:** Remove orphaned shell-mobile-ad CSS rules
- **api:** Use db now() for last_accessed_at; bulk-update migration ownership

### 🧪 Testing

- **timestamps:** Add tests for updated_at preservation
- Remove empty placeholder test stubs from TestThumbnailPreservesUpdatedAt

### ⚙️ Miscellaneous Tasks

- Fix lint + stale test assertions from cherry-pick onto main

## [3.25.0] - 2026-05-25

### 🚀 Features

- **seo:** Add FAQPage schema + answer-first GEO blocks on FlowCV + Best-Builders
- **seo:** Add tutorial video URL to entity sameAs across 3 schema locations
- **seo:** Add ai resume prompts hub
- **templates:** Render Education field_of_study in modern HTML template
- **templates:** Render Education field_of_study in classic LaTeX template
- **blog:** Add FAQ anchor IDs + page-level refresh cadence on AI prompts hub
- **blog:** Add hub h2 anchors + cross-links from Tier-1 prompt pages
- **seo:** 410 Gone on thin AI prompt pages + hub content rewrite

### 🐛 Bug Fixes

- **seo:** Post-v3.24.0 CTR optimizations for high-impression pages ([#458](https://github.com/aafre/resume-builder/pull/458))
- **seo:** Add github + trustpilot text links to footer entity column
- **seo:** Sync sitemap lastmod with FlowCV + Best-Builders content updates
- **templates:** Scope \small in classic LaTeX education to prevent leak
- **seo:** Remove dev meta-commentary + redundant block from AI prompts hub
- **blog:** Repair invisible CTA on AI prompts hub (prose cascade)
- **blog:** Render comparison ratings as filled+empty stars

### 🚜 Refactor

- **seo:** Use BlogLayout faqs prop for AI hub schema
- **seo:** Migrate Best-Builders FAQ schema to BlogLayout faqs prop
- **seo:** Migrate FlowCV FAQ schema to BlogLayout faqs prop, preserve comparison schema

### 🎨 Styling

- **blog:** Apply 2026 design system to AI prompts hub

### 🧪 Testing

- **templates:** Regression test for Education field_of_study rendering

### ⚙️ Miscellaneous Tasks

- **seo:** Bump ai-resume-prompts-hub sitemap lastmod to 2026-05-17

### Merge

- **release:** #523 SEO post-cliff stabilization (FAQ schemas + CTR + entity drift fixes)
- **release:** #526 AI Resume Prompts Hub
- **release:** #529 Education field_of_study render in modern + classic

### Polish

- **seo:** Align AI hub typography + table a11y

## [3.24.0] - 2026-03-29

### 🚀 Features

- **seo:** Add social media bots to prerendered HTML serving

### 🐛 Bug Fixes

- **seo:** Use BASE_URL instead of window.location.origin in BlogLayout canonical
- **seo:** Strip duplicate meta tags from prerendered HTML
- **seo:** Constrain negative lookahead to current tag in meta dedup regex

## [3.23.0] - 2026-03-28

### 🚀 Features

- **seo:** Add cross-links from audience pages to relevant examples
- **seo:** Add cross-links from keywords hub to examples and roundup
- **blog:** Rotate featured post to best-free-resume-builders-2026
- **blog:** Switch featured post to claude-resume-prompts
- **blog:** Enrich resume-length-guide for indexing
- **blog:** Enrich professional-summary-examples for indexing
- **blog:** Enrich behavioral-interview-questions for indexing
- **blog:** Enrich quantify-resume-accomplishments for indexing
- **blog:** Enrich how-to-write-a-resume-guide for indexing
- **blog:** Enrich resume-keywords-guide for indexing
- **blog:** Enrich resume-action-verbs for indexing
- **blog:** Enrich how-to-list-skills for indexing
- **blog:** Add AI prompts cluster cross-links to chatgpt and grok posts
- **blog:** Add AI prompts cluster cross-links to deepseek and copilot posts
- **blog:** Add AI prompts cluster cross-links to claude and gemini posts
- **seo:** Differentiate and enrich download + no-payment landing pages
- **seo:** Enrich ai-resume-builder-free and zety-free-alternative pages
- **seo:** Enrich resume-keyword-scanner page with guide content
- **seo:** Enrich students and veterans audience pages with FAQs and content
- **seo:** Enrich IT professionals and nurses audience pages with FAQs and content
- **seo:** Add career outlook intros to job example pages
- **seo:** Add cross-links from indexed blog posts to unindexed pages
- **blog:** Add FAQPage schema support to BlogLayout
- **seo:** Add FAQPage schema to blog posts (batch 1)
- **seo:** Add FAQPage schema to blog posts (batch 2)

### 🐛 Bug Fixes

- **prerender:** Expand coverage to all 120 sitemap URLs + fix route bug
- Resolve merge conflict markers in ResumeLengthGuide and QuantifyResumeAccomplishments
- Resolve remaining conflict markers in ProfessionalSummaryExamples
- **seo:** Resolve GSC redirect error, 404, and PR review items
- Address PR #418 review — consistent AI titles + Link usage

### 🚜 Refactor

- **shared:** Extract ResourceCard component from audience pages
- **prerender:** Generate routes dynamically from data sources

### 🧪 Testing

- Add tests for ResourceCard component and prerender route generation

### ⚙️ Miscellaneous Tasks

- Remove accidentally committed screenshots

## [3.22.1] - 2026-03-20

### 🐛 Bug Fixes

- **cls:** Reduce layout shift on /free-resume-builder-no-sign-up

## [3.22.0] - 2026-03-18

### 🚀 Features

- **seo:** Add cross-links between job examples and keyword pages
- **seo:** Add "Best Free Resume Builders 2026" roundup blog post
- **blog:** Add DeepSeek Resume Prompts blog post
- **blog:** Add Microsoft Copilot Resume Prompts blog post
- **blog:** Add AI Cover Letter Prompts blog post
- **seo:** Add cross-links from top blog posts to pSEO pages
- **blog:** Add Career Change Resume Guide
- **blog:** Add Resume Employment Gaps guide
- **blog:** Add Return to Work Programs guide
- **seo:** Replace fake resume mockups with real template preview images
- **seo:** Upgrade all 26 job example YAMLs with page-filling content
- **seo:** Serve preview images from Supabase Storage CDN
- **seo:** Replace truncated text with full HTML-styled resume below preview image
- **seo:** Cross-link career cluster blog posts
- **a11y:** Add aria-labels to editor toolbar buttons
- **ui:** Improve LinkInsertionModal accessibility and fix insertion bug
- Enhance FormattingBubbleMenu accessibility with aria-labels and focus states
- **ui:** Enhance contact info buttons with icons and accessibility attributes

### 🐛 Bug Fixes

- **seo:** Align DeepSeek blog post meta with blogPosts.ts canonical source
- **seo:** Use subprocess workflow for previews, replace remaining emoji placeholders
- **seo:** Add ImageObject to SchemaType union for job example pages
- **cwv:** Resolve TS error in ImageObject schema and restore content-visibility on landing page
- **seo:** Add null-check for VITE_SUPABASE_URL in JobExamplePage
- **a11y:** Add scope="col" to comparison table headers
- **a11y:** Improve keyboard accessibility for section reordering
- **blog:** Update broken career site URLs in return-to-work programs
- **ui:** Add spacing between FAQ and Related Keywords sections
- **css:** Remove size containment from .google-auto-placed to prevent CLS

### 🚜 Refactor

- **cwv:** Extract content-visibility inline styles to CSS utility classes
- **app:** Remove redundant `import re` from function bodies
- **app:** Extract _validate_and_serve_file() helper
- **app:** Extract is_transient_error() helper + TRANSIENT_ERROR_KEYWORDS
- **app:** Consolidate markdown conversion functions
- **app:** Extract _process_social_links() from _prepare_latex_data()
- **app:** Extract _dispatch_html_pdf_generation() helper
- **app:** Address review feedback
- **app:** Restore error logging in _dispatch_html_pdf_generation()
- **app:** Remove redundant type guard in convert_markdown_formatting_to_latex
- **seo:** Inline VITE_SUPABASE_URL check in JobExamplePage

### 📚 Documentation

- Add preview image runbook and move imports to top-level

### ⚡ Performance

- **cwv:** Eliminate desktop CLS from announcement bar, shell skeleton, and auto-ads
- **cwv:** Fix 7.5s LCP on free-resume-builder page
- **cwv:** Fix mobile CLS on templates hub page
- **cwv:** Fix mobile CLS on keyword pages
- **cwv:** Add content-visibility containment to pSEO pages
- **hooks:** Memoize useIconRegistry return value
- Limit semantic matcher candidate phrases to top 150
- Cache static YAML template parsing in app.py
- Cache static YAML template parsing in app.py
- Extract ExperienceItem to memoized component
- Cache base64 conversion in useCloudSave

### ⚙️ Miscellaneous Tasks

- Gitignore generated preview images and delete local copies
- Remove pnpm-lock.yaml and add to .gitignore

### Merge

- Resolve conflict with real-template-previews base branch

## [3.21.1] - 2026-03-01

### 🐛 Bug Fixes

- **seo:** Use full ISO 8601 datetime for VideoObject uploadDate

## [3.21.0] - 2026-03-01

### 🚀 Features

- **seo:** Add VideoObject schema generator for YouTube embeds
- **landing:** Embed YouTube tutorial in HOW IT WORKS section
- **seo:** Embed YouTube tutorial on free-resume-builder-no-sign-up
- **about:** Embed YouTube tutorial in Built by Career Advocates section
- **footer:** Add YouTube channel link to Company column
- **footer:** Add LinkedIn company page link to Company column
- **trustpilot:** Integrate TrustBox Review Collector widget

### 🐛 Bug Fixes

- **blog:** Align numbered steps and update prerender for canonical URL
- **prerender:** Add missing Indeed comparison page to prerender list
- **types:** Add AboutPage to SchemaType union

### 🚜 Refactor

- **video:** Extract shared video constants to config/videoContent.ts

### ⚙️ Miscellaneous Tasks

- **prerender:** Sort comparison routes alphabetically

## [3.20.2] - 2026-02-25

### 🐛 Bug Fixes

- **seo:** Rewrite Zety comparison meta title/description for CTR
- **landing:** Remove duplicate 'resumes created' from hero

## [3.20.1] - 2026-02-25

### 🐛 Bug Fixes

- **prerender:** Mock /api/templates to prevent noindex on template pages
- **prerender:** Use precise regex for noindex validation

## [3.20.0] - 2026-02-17

### 🚀 Features

- **scanner:** Add shared types for semantic matcher worker protocol
- **scanner:** Add Web Worker for AI-powered semantic keyword matching
- **scanner:** Add useSemanticMatcher hook for worker lifecycle
- **scanner:** Redesign UI with AI-powered semantic matching
- **seo:** Enable prerendering in production Docker build
- **scanner:** Add neural-node AI model loading indicator
- Add PS1 script for local docker build
- **seo:** Improvements

### 🐛 Bug Fixes

- **cwv:** Reduce CLS from Suspense fallback height mismatch and ads
- **seo:** Add trailing-slash 301 redirect to prevent duplicate URLs
- **cwv:** Align app shell hero with React LandingPage to eliminate CLS
- **cwv:** Align shell header/footer with React to eliminate CLS
- **cwv:** Remove min-h-screen and ad min-height to reduce mobile CLS/TBT
- **build:** Resolve TS errors in semanticMatcher worker
- **sitemap:** List canonical URL for software-engineer keywords page
- **keyword-scanner:** Remove redundant Scan Now hero button
- **blog:** Replace text bullets with semantic list-disc markup
- **sitemap:** Update software-engineer lastmod and deduplicate entry

### 🚜 Refactor

- **scanner:** Replace embedding pipeline with generative LLM

### 📚 Documentation

- **claude:** Add SEO governance workflow
- **claude:** Strengthen SEO governance with brand defense rules

### ⚡ Performance

- **docker:** Cache Playwright browser download across builds

### 🧪 Testing

- **scanner:** Add tests for semantic matcher hook and worker

### ⚙️ Miscellaneous Tasks

- Add @huggingface/transformers and configure Vite for Web Worker
- Gitignore seo-tracking directory

### ◀️ Revert

- **scanner:** Restore embedding pipeline over generative LLM

## [3.19.0] - 2026-02-15

### 🚀 Features

- **header:** Show "Create Free Resume" CTA on all non-editor pages
- **seo:** Harden brand signals with title-first tags and schema sameAs
- **seo:** Add sameAs to SoftwareApplication schema
- **seo:** Add Trustpilot and Crunchbase links for entity cross-referencing
- **seo:** Add Crunchbase to sameAs in SoftwareApplication schema
- **seo:** Add Trustpilot to sameAs in SoftwareApplication schema
- **seo:** Add Crunchbase and Trustpilot to sameAs in index.html schemas
- **modal:** Polish DownloadCelebrationModal with design system upgrades

### 🐛 Bug Fixes

- **editor:** Prevent infinite API loop when visiting /editor/<non-existent-id>
- **editor:** Toast + redirect to /templates for non-existent resume IDs
- **footer:** Prevent Google Auto Ads from breaking footer layout
- **seo:** Align static title in index.html with React landing page title
- **header:** Hide CTA button on /templates page to avoid redundant link
- Address PR #323 review feedback from Gemini
- **footer:** Add noreferrer to external links rel attribute

### 🚜 Refactor

- **footer:** Move Crunchbase to Company column for SEO entity link

## [3.18.2] - 2026-02-11

### 🐛 Bug Fixes

- **cls:** Reduce CLS 0.101 by deferring Auto Ads and sizing marquee logos
- **cls:** Guard ad resume callback to run only once

## [3.18.1] - 2026-02-11

### 🐛 Bug Fixes

- **sitemap:** Exclude jobs URLs until feature flag is enabled
- Untrack sitemap-static.xml dev artifact from repo

### ⚙️ Miscellaneous Tasks

- Remove FlexOffers verification meta tag

## [3.18.0] - 2026-02-11

### 🚀 Features

- **ui:** Revamp landing page with premium dark/light design
- **blog:** Add AuthorBio and RelatedArticles components
- **blog:** Integrate author bio, related articles, and reading time badge
- **fonts:** Make Bricolage Grotesque the app-wide default sans font
- **ui:** Landing page revamp with 2026 design system
- **blog:** Retheme CTA, AuthorBio, RelatedArticles, and CrossLinks to design system
- **seo:** Revamp JobExamplesHub with 2026 design system
- **seo:** Revamp JobExamplePage with 2026 design system
- **seo:** Revamp ResumeKeywordsHub with 2026 design system
- **seo:** Revamp JobKeywordsPage with 2026 design system
- **seo:** Revamp CustomerServiceKeywords with 2026 design system
- **ui:** Add LogoMark SVG component and use in Header
- **jobs:** Add job engine with 3-tier search and scoring
- **jobs:** Add pSEO rendering engine and content generation
- **jobs:** Add matrix generator and seed data
- **jobs:** Add Supabase edge functions for AI role translation
- **jobs:** Integrate Jobs routes into Flask app
- **jobs:** Add job types, services, and utility modules
- **jobs:** Add JobsPage with 2026 design system
- **jobs:** Add Jobs routes, sitemap entry, and icon component
- **jobs:** Add Jobs nav link to Header/Footer and animation keyframes
- **jobs:** Integrate Jobs into editor sidebar, header badge, and download modal
- **seo:** Add 5 new keyword pages (sales, marketing, BA, nursing, admin)
- **seo:** Add 4 new SEO landing pages with routes and sitemap
- **seo:** Move Zety comparison to /easyfreeresume-vs-zety with 301 redirect
- **seo:** Add keyword-rich sections and FAQs to homepage
- **seo:** Expand existing pages with new sections and FAQs (Items 13-17)
- **seo:** Add Indeed comparison page and FAQ sections to Canva/NovoResume
- **seo:** Add audience landing pages for students, veterans, IT, and nurses
- **seo:** Add client-side ATS keyword scanner tool
- **seo:** Add internal links to ATS keyword scanner across site
- **seo:** Add internal links to audience landing pages
- **marquee:** Show company logos in full color
- **keywordMatcher:** Add skill dictionary, synonyms, and stemmer modules
- **keywordMatcher:** Integrate synonyms, stemming, skill dictionary, and categorization
- **keywordScanner:** Add category grouping toggle to keyword results
- **jobs:** Gate footer link and routes behind jobSearch feature flag

### 🐛 Bug Fixes

- **landing:** Convert dark full-bleed sections to light
- **ui:** Lower scroll-reveal threshold to fix invisible content on mobile
- **blog:** Improve mobile UX across all blog pages
- **jobs:** Remove unused import and add eyebrow field to HeroConfig
- **seo:** Improve keyword matcher regex for special chars and phrases
- **seo:** Reduce noise in keyword extraction for accurate ATS scores
- **seo:** Improve keyword matcher signal-to-noise ratio
- **seo:** Add missing filler words to keyword matcher noise filter
- **ui:** Add type="button" to AnnouncementBar dismiss buttons
- **seo:** Correct HeroConfig and BreadcrumbConfig types in keyword scanner page
- **ui:** Prevent prose typography from overriding white text in dark CTA sections
- **ui:** Add CSS containment to footer to prevent Auto Ads injection
- **ui:** Add CSS containment to footer to prevent Auto Ads injection
- **ui:** Remove redundant nested SVG wrappers in favicon
- **test:** Update tests for new comparisons and job entries
- **keywordMatcher:** Reduce noise with stricter frequency filter, expanded filler, and section detection
- Address PR review — remove unnecessary casts, fix incomplete tests
- **AuthContext:** Cache Supabase import promise to prevent race condition
- **stemmer:** Normalize trailing 'e' so management/managing produce same stem

### 🚜 Refactor

- **blog:** Extract blog post data to shared module
- **shared:** Update PageHero, FAQSection, BulletPointBank to design tokens
- **seo:** Update JobCategorySection and RelatedJobsSection to design tokens
- **shared:** Finish migrating shared components to 2026 design tokens
- **seo:** Migrate template SEO pages to 2026 design tokens
- **templates:** Update TemplateCarousel to 2026 design tokens
- **seo:** Migrate free builder SEO pages to 2026 design tokens
- **blog:** Migrate guide articles to 2026 design tokens
- **blog:** Migrate comparison articles to 2026 design tokens
- **blog:** Migrate AI/prompt and remaining articles to 2026 design tokens
- **ui:** Update AboutUs and Contact pages to 2026 design tokens
- **jobs:** Restyle filter and pSEO components to 2026 design tokens
- **ui:** Migrate AnnouncementBar from inline styles to Tailwind
- **AuthContext:** Move pure helper functions outside component
- **AuthContext:** Hoist constants to module level

### 📚 Documentation

- Add 2026 design system reference to CLAUDE.md
- **jobs:** Add PRD and search flow docs

### ⚡ Performance

- Self-host fonts, remove FOUC guard, lazy-load Supabase SDK

### 🧪 Testing

- **jobs:** Add utility tests for job modules
- **seo:** Add comprehensive keyword matcher test suite

### ⚙️ Miscellaneous Tasks

- **jobs:** Add affiliate env variables to frontend .env.example
- **docker:** Add Jobs feature files and affiliate build args
- **ui:** Update favicons and app icons to match new logo

## [3.17.1] - 2026-02-07

### ⚙️ Miscellaneous Tasks

- Add FlexOffers site verification meta tag

## [3.17.0] - 2026-02-07

### 🚀 Features

- **ui:** Add premium CSS system for scroll-reveal, shadows, and cards
- **ui:** Add scroll-reveal hook and RevealSection component
- **ui:** Upgrade shared components with premium styling
- **ui:** Add emoji-to-Lucide icon map and upgrade FeatureGrid
- **ui:** Revamp landing page with premium icons and animations

### 🐛 Bug Fixes

- **ui:** Prevent flash of unstyled content with opacity guard
- **ads:** Contain Google Auto Ad wrappers causing mobile overflow
- **ui:** Replace Bloomberg text SVG with proper vector paths
- **ui:** Tighten Bloomberg SVG viewBox and remove forced aspect ratio
- **seo:** Add robots prop to SEOHead component
- **seo:** Add noindex SEOHead to 404 page
- **seo:** Add noindex SEOHead to error page
- **seo:** Replace header logo div with crawlable Link
- **ads:** Prevent duplicate adsbygoogle.push in StrictMode
- **editor:** Correct footer selector in sidebar height calculation
- **editor:** Use scroll-aware bottom offset for sidebar height

### 🚜 Refactor

- **ui:** Use specific transitions, remove redundant motion-reduce classes
- **ui:** Move marquee keyframes to styles.css
- **editor:** Replace hamburger icon with contextual panel toggle icons
- **landing:** Replace feature Heroicons with contextual Lucide icons

### ⚡ Performance

- Remove unused fonts.gstatic.com preconnect
- **ui:** Use transition-transform on fallback feature icon

### 🧪 Testing

- Wrap ErrorPage tests with HelmetProvider

### ⚙️ Miscellaneous Tasks

- **ui:** Add Plus Jakarta Sans font and update config
- **ui:** Remove unused Plus Jakarta Sans font dependency

## [3.16.1] - 2026-02-06

### 🐛 Bug Fixes

- **seo:** Redirect /editor to /templates and add old URL redirects
- **seo:** Use SoftwareApplication schema for comparisons, add priceValidUntil
- **seo:** Remove redundant /editor/ rule from robots.txt
- **seo:** Add server-side 301 redirects for old URLs and /editor
- **ui:** Prevent mobile horizontal overflow from Google Auto Ads
- **ui:** Prevent mobile horizontal overflow from Google Auto Ads
- **ui:** Correct overflow-x containment to body-only

### 🚜 Refactor

- **seo:** Consolidate redirect routes and DRY up priceValidUntil
- **ui:** Simplify adsbygoogle selector and add !important comment

## [3.16.0] - 2026-02-05

### 🚀 Features

- **footer:** Add 'Why It's Free' link to Company section

### 🐛 Bug Fixes

- **ui:** Remove empty AnnouncementBar space for logged-in users
- **footer:** Center copyright text and trust badges
- **footer:** Center copyright text on all screen sizes

## [3.15.0] - 2026-02-04

### 🚀 Features

- **content:** Expand customer service keywords page depth
- **content:** Enhance product-manager keyword page data
- **content:** Enhance software-engineer keyword page data
- **content:** Enhance data-analyst keyword page data
- **seo:** Update competitor comparison pages with pricing titles and cross-links
- **seo:** Strengthen internal linking across keyword and comparison pages
- **content:** Expand resume keywords hub with intro and quick-reference lists
- **content:** Enhance professional summary examples page

### 🐛 Bug Fixes

- **seo:** Add missing Product fields to comparison schema for GSC validation
- **perf:** Reserve AnnouncementBar height on landing page to prevent CLS
- **perf:** Stabilize CTA button widths to prevent CLS
- **perf:** Prevent InFeedAd height collapse to eliminate CLS
- **schema:** Remove competitor images and add brand field to ComparisonProduct
- Update test
- **seo:** Shorten BlogLayout title suffix to prevent truncation
- **seo:** Optimize meta tags for Claude and Gemini prompt pages
- **seo:** Optimize meta tags for resume-no-experience blog post
- **seo:** Optimize Zety comparison page meta tags and keywords
- **seo:** Update meta tags for Reddit, customer service, ATS, and keywords hub pages
- **seo:** Update college student example meta and add FAQs
- **seo:** Update sitemap lastmod dates for all modified pages
- **a11y:** Use list-disc/list-inside instead of hardcoded bullet chars
- **seo:** Remove unused Link import in BestFreeResumeBuilderReddit

### 🚜 Refactor

- **blog:** Extract shared EasyFreeResume product data to products.ts
- **ui:** Extract duplicated gradient constant in AnnouncementBar
- Extract CompareBuildersCrossLinks shared component
- **blog:** Export ALL_COMPARISONS and use in tests

### ⚡ Performance

- **ads:** Add preconnect for Google Funding Choices CMP domain
- **build:** Split supabase and lucide-react into separate chunks
- **assets:** Replace 192x192 PNG logo with 80x80 WebP (16KB -> 2KB)
- **assets:** Convert Bloomberg logo from PNG to SVG (5.8KB -> <1KB)

### 🧪 Testing

- Add unit tests for CompareBuildersCrossLinks component

## [3.14.1] - 2026-02-03

### 🐛 Bug Fixes

- **ads:** Remove Quantcast CMP stub that blocked AdSense

## [3.14.0] - 2026-02-03

### 🚀 Features

- **seo:** Add hreflang links for UK/US page pairs and British English descriptions
- **seo:** Enhance keywords hub content and add internal linking from blogs

### 🐛 Bug Fixes

- **seo:** Fix rich results by removing fake ratings, wrapping schemas in @graph, and using native details/summary
- **seo:** Remove redirected URL from sitemap and expand prerender routes
- **seo:** Fix sitemap indentation and use Link for internal navigation
- **seo:** Prevent SPA routes from returning HTTP 404
- Remove unused useState import from LandingPage

### 🚜 Refactor

- **seo:** Remove as-any cast by using schema generator functions

### ⚡ Performance

- **seo:** Rewrite meta titles/descriptions for high-impression pages

## [3.13.0] - 2026-02-03

### 🚀 Features

- **ads:** Add explicit above-footer ad unit on all pages
- **seo:** Add llms.txt and llms-full.txt for AI discoverability
- **seo:** Enrich customer service keywords page with guidance content
- **seo:** Expand keywords hub with featured banner and new categories
- **seo:** Add 5 new job keyword pages for pSEO expansion
- **seo:** Add build-time prerendering for bot user-agents

### 🐛 Bug Fixes

- **seo:** Return proper 404 status for unknown routes
- **seo:** Fix Twitter card tags, remove dead meta, add noscript
- **seo:** Fix OG image URLs, canonical fallback, add article meta
- **seo:** Add disallow rules to robots.txt, fix manifest theme color
- **seo:** Remove fake aggregate ratings from comparison schemas
- **a11y:** Add width/height attributes to images for CLS
- **a11y:** Fix heading order on landing page stats section
- **a11y:** Improve footer text contrast ratio
- **seo:** Use descriptive link text for announcement CTA
- **cls:** Align app shell with React layout to prevent shift
- **cls:** Replace CountUp animation with static number
- **cls:** Remove animated transitions from ad containers on unfill
- **a11y:** Add role=complementary to ad containers
- **cls:** Add footer placeholder to app shell
- **cls:** Change LandingPage Suspense fallback to reserve height
- **cls:** Gate above-footer ad wrapper on explicit ads flag
- **cls:** Inline LandingPage to eliminate Suspense CLS
- **cls:** Update app shell footer height to match React Footer
- **cls:** Add SideRailLayout and ad placeholders to app shell
- **seo:** Update stale year references to 2026
- **cls:** Route-aware app shell, SEO skeleton, and keyword prefetch
- **keywords:** Recategorize teacher from creative to education
- **prerender:** Guard against path traversal in build-time static server
- **cwv:** Resolve mobile CLS, LCP, and duplicate canonical
- **cwv:** Reduce mobile CLS from 0.409 to ~0.05
- **retry:** Add Supabase connection retry to all authenticated endpoints
- **cwv:** Add style containment to ad containers

### 🚜 Refactor

- **prerender:** Simplify path resolution for root route
- **test:** Parametrize non-retryable auth error tests

### ⚡ Performance

- **ui:** Remove unused Font Awesome CSS import
- **ui:** Remove lazy-loading from above-fold company logos
- **build:** Add manual chunks for tiptap and vendor deps
- **lcp:** Replace shadow span with CSS drop-shadow filter
- **lcp:** Add app shell to index.html for instant first paint
- **lcp:** Move pdfjs import from main.tsx to PdfViewerMobile
- **lcp:** Remove manualChunks for pdfjs and tiptap
- **lcp:** Add flask-compress for gzip/brotli response compression
- **lcp:** Add vite-plugin-compression for pre-built gzip/brotli
- **lcp:** Lazy-load LandingPage and ReactQueryDevtools
- **lcp:** Remove backdrop-blur and expensive CSS effects
- **lcp:** Defer AdSense loading to requestIdleCallback
- **dom:** Add content-visibility to below-fold sections

### 🧪 Testing

- Update jobKeywordsIndex tests for 15 jobs across categories

### ⚙️ Miscellaneous Tasks

- **ads:** Set real slot ID for above-footer ad unit
- **sitemap:** Update stale lastmod dates and bump customer service priority

### Seo

- **blog:** Rewrite comparison post meta titles for CTR
- **keywords:** Improve customer service page meta title and description
- **uk:** Enrich CV page meta keywords for UK market

## [3.12.1] - 2026-01-31

### Build

- **ci:** Pass VITE_ENABLE_EXPLICIT_ADS in production Docker build

## [3.12.0] - 2026-01-31

### 🚀 Features

- **ui:** Improve accessibility of ResumeCard
- **ads:** Centralise config and add debug mode to display
- **ads:** Add side rails, blog in-content ad, and my-resumes ad
- **ads:** Add mobile-only ad after hero on landing page
- **ads:** Make mobile-top ad global via SideRailLayout
- **ads:** Use horizontal layout for carousel in-feed ad

### 🐛 Bug Fixes

- **test:** Update test to expect dynamic public URL
- **editor:** Address PR review - improve type safety and use stable section IDs
- **editor:** Restore tests and improve type safety
- **editor:** Restore tests and type fix rolled back by Jules
- **latex:** Escape stray underscores and tildes after markdown conversion
- **ads:** Address PR review feedback
- **ads:** Use vi.doMock in SideRailLayout test for module-level config
- **editor:** Sidebar made responsive
- **ads:** Debug overlay now spans full width for horizontal ads
- **editor:** Correct SectionRenderer onUpdate type to fix build
- **ads:** Add missing in-content ad to /templates page
- **ads:** Correct InFeedAd row format to match AdSense config
- **ads:** Collapse unfilled ad containers to prevent empty white boxes
- **ads:** Use horizontal format for InFeedAd row layout

### 🚜 Refactor

- **ui:** Delegate onKeyDown to onClick in ResumeCard
- **ui:** Delegate onKeyDown to onClick in ResumeCard
- **test:** Address PR review comments
- **test:** Make get_public_url mock dynamic
- **ads:** Remove redundant adUtils mock in SideRailLayout test
- **ads:** Consolidate AD_CONFIG imports to use barrel file
- **ads:** Memoize onUnfilled callbacks with useCallback

### 🧪 Testing

- **ui:** Add keyboard accessibility tests for ResumeCard
- **backend:** Add comprehensive test suite for API endpoints
- **editor:** Add test coverage for SectionRenderer and useSectionManagement performance optimizations
- **editor:** Fix useResumeLoader test to expect section IDs
- **editor:** Fix useResumeLoader test to verify section IDs
- **ads:** Add tests for unfilled ad container collapse behavior
- **ads:** Rename misleading test and document untestable race condition

### ⚙️ Miscellaneous Tasks

- Address PR comments
- Address PR comments
- **ads:** Replace placeholder IDs with real AdSense slot IDs
- **build:** Pass VITE_ENABLE_EXPLICIT_ADS in dev Docker build
- Force LF line endings for shell scripts via .gitattributes

## [3.11.2] - 2026-01-25

### 🐛 Bug Fixes

- **test:** Simplify max_workers test to check actual pool value

### 🚜 Refactor

- **test:** Address PR review comments
- **test:** Mock atexit.register to prevent side effects
- **app:** Extract template mapping to module-level constant

### ⚡ Performance

- **pdf:** Replace ProcessPoolExecutor with ThreadPoolExecutor

### 🧪 Testing

- **pdf:** Add comprehensive PDF generation tests

### ⚙️ Miscellaneous Tasks

- Add tests/ and pyproject.toml to paths filter
- **version:** Update tests python version to 3.13 match docker container in prod

## [3.11.1] - 2026-01-25

### 🐛 Bug Fixes

- **blog:** Make year references dynamic in BlogIndex titles

## [3.11.0] - 2026-01-25

### 🚀 Features

- **seo:** Make year references dynamic using CURRENT_YEAR constant

### ⚙️ Miscellaneous Tasks

- **blog:** Update publish dates from 2025 to January 2026

## [3.10.0] - 2026-01-25

### 🚀 Features

- **footer:** Add links

### 🚜 Refactor

- **footer:** Use semantic HTML and reduce code duplication

### 📚 Documentation

- **blog:** Refresh 21 blog posts for 2026

### ⚙️ Miscellaneous Tasks

- **sitemap:** Update lastmod dates for refreshed blog posts

## [3.9.0] - 2026-01-25

### 🚀 Features

- **ads:** Add useWordCount hook for blog ad word-gating
- **ads:** Add ad infrastructure components with CLS prevention
- **ads:** Add in-content ads to SEO landing pages
- **ads:** Add ads to blog pages
- **ads:** Add in-feed ads to template gallery
- **ads:** Add optional desktop-only editor sidebar ad
- **ads:** Add feature flag and real AdSense slot IDs
- Parallelize resume icon duplication
- **auth:** Add proactive JWT token refresh before expiry
- **ui:** Add loading animations to Edit Resume and Preview buttons
- **ui:** Add loading animation to Preview button on editor page
- **seo:** Add AI crawler directives and schema generators
- **seo:** Add SEO-rich templates page
- **blog:** Add AI resume writing guides and prompts
- **blog:** Add competitor comparison pages
- **seo:** Add template style landing pages
- **seo:** Add CV templates page and job examples pSEO
- **ui:** Add showHeader prop to TemplateCarousel
- **seo:** Expand footer with comprehensive internal linking
- **seo:** Expand footer with comprehensive internal linking
- **editor:** Improve Edit This Template flow
- **blog:** Add copy button to AI prompt boxes
- **ui:** Improve TemplateSelectionModal UX with larger previews
- **seo:** Integrate TemplateSelectionModal into job example pages
- **seo:** Add 15 missing job example YAML files
- **seo:** Add hreflang tags to sitemap for CV/resume pages
- **types:** Add github field to resume contact types

### 🐛 Bug Fixes

- **ads:** Address PR review feedback
- **ads:** Address PR review feedback
- **ads:** Correct useWordCount test for content change recalculation
- **duplicate:** Address PR review feedback for icon parallelization
- **api:** Migrate user_preferences on anon-to-auth conversion
- **api:** Add exc_info to logging and improve test coverage
- **api:** Use atomic RPC for preference migration
- **ui:** Address PR review feedback for loading animations
- **blog:** Use Link component for internal navigation in ZetyVsEasyFreeResume
- **seo:** Address PR review comments for CTA buttons and caching
- **seo:** Remove duplicate header and fix CTA on TemplatesPage
- **seo:** Remove duplicate headers from template style pages
- **seo:** Remove redundant hero CTAs from template style pages
- **ads:** Check feature flag in wrapper components, not just AdContainer
- **editor:** Use correct field name in convertToEditorFormat
- **ui:** Add explicit type="button" to ConversionPromptModal buttons
- **editor:** Return description as array in convertToEditorFormat
- **editor:** Return description as array in convertToEditorFormat
- **docs:** Correct Quick Start anchor link for emoji header
- **docs:** Use non-destructive db push for migrations
- **ui:** Handle block-level elements in CopyablePrompt text extraction
- **build:** Resolve err
- **docker:** Ensure templates available in docker
- **examples:** Address PR review feedback for job examples
- **yamlLoader:** Use title field for project name instead of company
- **blog:** Center star ratings in Quick Verdict section

### 🚜 Refactor

- **auth:** Improve type safety with Session type
- **blog:** Use Helmet for schema injection in comparison pages
- **e2e:** Address PR review feedback for sitemap tests
- **e2e:** Parallelize sitemap tests and pre-compute URLs
- **ads:** Extract duplicate feature flag logic into shared utility
- **ui:** Extract template loading into useCallback
- **seo:** Deduplicate resume creation in JobExamplePage
- **sitemap:** Address PR review feedback

### 📚 Documentation

- **ads:** Add enablement guide and refactoring issue
- Fix license reference in README
- Revamp README with product hero and 60-second local run
- Expand Quick Start with prerequisites and Supabase setup
- Rename project title to EasyFreeResume in README

### ⚡ Performance

- **ads:** Optimize AdSense script loading
- **docker:** Optimize build with cache mounts and selective COPY
- **docker:** Optimize build with cache mounts and selective COPY

### 🧪 Testing

- **api:** Convert edge case tests to API contract tests
- **ui:** Use data-testid for more robust test selectors
- **e2e:** Add sitemap 404 validation test

### ⚙️ Miscellaneous Tasks

- **seo:** Add routes and update sitemap for all new pages
- Remove job example generator scripts from this branch

## [3.8.0] - 2026-01-21

### 🚀 Features

- **seo:** Update Zety comparison article for 2026
- **seo:** Enhance no-experience resume guide with career-switcher example
- **seo:** Enhance Reddit recommendations page for 2026
- **seo:** Strengthen actual-free page with competitor comparison
- **seo:** Enhance JobKeywordsPage template with new sections
- **seo:** Enhance software engineer keywords with rich content
- **seo:** Enhance data-analyst and product-manager keywords with rich content
- **seo:** Add UK CV market pages
- **seo:** Add www to apex host canonicalization

### 🐛 Bug Fixes

- **seo:** Add 301 redirect for software engineer keywords page
- **a11y:** Use semantic ul elements for bulleted lists
- **seo:** Correct broken internal link to ATS optimization guide
- **seo:** Add missing UK CV pages to sitemap
- **seo:** Add assertion to prevent CANONICAL_HOST misconfiguration
- **a11y:** Hide decorative emojis from screen readers
- **seo:** Use exact-match for www host canonicalization

### 🚜 Refactor

- **blog:** Extract date formatting options constant

## [3.7.0] - 2026-01-18

### 🚀 Features

- **editor:** Improve drag-and-drop UX with full-width headers and position selection
- **editor:** Improve drag-and-drop UX with full-width headers and position selection
- **editor:** Unify drag-and-drop with single DndContext and improved visual feedback
- **editor:** Implement intent-based drag-and-drop UX
- **editor:** Add SVG wireframe components for section types
- **editor:** Upgrade SectionTypeModal to visual grid layout
- **editor:** Upgrade insert position to segmented control
- **editor:** Upgrade insert position to segmented control
- **shared:** Add ActionIcon, GhostButton, InlineTextEditor components
- **editor:** Add confirm button to SectionTypeModal
- **help:** Upgrade help content with visual cards and device-specific tips

### 🐛 Bug Fixes

- **editor:** Resolve TypeScript errors in item DnD integration
- **editor:** Address PR review comments for drag-and-drop
- **editor:** Scroll to correct position after adding section
- **editor:** Address PR review feedback
- **editor:** Address PR review feedback for SectionHeader
- **editor:** Save section title on blur by passing value directly
- **editor:** Validate section title before saving
- **editor:** Show drag handles on touch devices
- **editor:** Remove redundant sign-in button and fix save status overlap
- **editor:** Remove obsolete tablet floating toolbar
- **editor:** Enable touch drag by adding touch-action and tuning sensor

### 🚜 Refactor

- **editor:** Extract GripDots and DragTooltip shared components
- **editor:** Extract liftedPreviewClasses constant for DragOverlay
- **editor:** Enhance section wireframes with realistic layouts
- **editor:** Modernize SectionHeader with InlineTextEditor
- **editor:** Replace Add Entry buttons with GhostButton
- **editor:** Update GenericSection and IconListSection to use SectionHeader
- **editor:** Remove inline delete confirmation from SectionHeader
- **shared:** Remove redundant setEditValue calls in InlineTextEditor
- **editor:** Use Tailwind touch-none class instead of inline style
- **help:** Address PR review feedback

### 🧪 Testing

- **editor:** Wrap section tests in DndContext for drag-and-drop support
- **editor:** Update SectionTypeModal tests for grid layout
- **editor:** Remove EditorToolbar tests from EditorContent
- **editor:** Add test for idle save status in EditorHeader

## [3.6.0] - 2026-01-08

### 🚀 Features

- **editor:** Add useItemDragDrop hook for item-level reordering
- **editor:** Add SortableItem component for item-level drag handles
- **editor:** Add ItemDndContext wrapper for item DnD setup
- **editor:** Add handleReorderEntry to useSectionManagement
- **editor:** Update EditorContent with section IDs and reorder handler
- **ExperienceSection:** Add item-level drag-and-drop reordering
- **EducationSection:** Add item-level drag-and-drop reordering
- **IconListSection:** Add item-level drag-and-drop reordering
- **GenericSection:** Add item-level drag-and-drop for list types

### 🚜 Refactor

- **editor:** Update useSectionDragDrop to filter item-level drags

### 🧪 Testing

- **EditorContent:** Update test for new section-X ID format

## [3.5.0] - 2026-01-07

### 🚀 Features

- **editor:** Create centralized type definitions (TASK-001)
- **services:** Create section service with comprehensive tests (TASK-002, TASK-003)
- **services:** Add validation service with 98.61% coverage
- **services:** Add YAML service with comprehensive tests
- **yamlService:** Add YAML structure validation on import
- **hooks:** Create useModalManager hook with 15 modal states
- **hooks:** Create useEditorState hook with comprehensive tests
- **hooks:** Create useContactForm hook with comprehensive tests
- **hooks:** Create useSectionDragDrop hook with comprehensive tests
- **hooks:** Create useSectionNavigation hook with comprehensive tests
- **hooks:** Create useResumeLoader hook with comprehensive tests
- **hooks:** Create useTourFlow hook with comprehensive tests
- **hooks:** Create useSectionManagement hook for section CRUD
- **hooks:** Create useFileOperations hook for YAML import/export
- **hooks:** Create useEditorActions hook for download/preview/start-fresh
- **editor:** Create EditorHeader component
- **editor:** Create EditorModals component
- **editor:** Create EditorContent component
- **editor:** Create useSaveIntegration hook
- **editor:** Create useEditorEffects hook
- **auth:** Add dedicated /auth/callback route for OAuth handling
- **auth:** Add dedicated /auth/callback route for OAuth handling
- **Auth:** Add proactive token refresh and suspend beforeunload during OAuth

### 🐛 Bug Fixes

- **validation:** Improve LinkedIn URL regex accuracy
- **validation:** Add robust type checking for YAML structure
- **tests:** Correct DeleteTarget structure in useModalManager tests
- **useContactForm:** Prevent stale closure on contactInfo.name
- **useContactForm:** Remap indices when removing social links
- **useContactForm:** Implement index remapping on social link removal
- **import:** Update
- **useSectionNavigation:** Add null check for sectionRefs.current
- **useResumeLoader:** Add YAML structure validation before type assertion
- **useResumeLoader:** Add API resume data validation before use
- **useTourFlow:** Prevent memory leak in idle tooltip auto-dismiss
- **tourFlow:** Remove log
- **test:** Fix useTourFlow tests for Promise mock and removed log
- **hooks:** Expose setTemporaryTitle for controlled input handling
- **useFileOperations:** Use React.Dispatch types for state setters
- **toast:** Improve readability
- **Editor:** Correct hook dependency order for useCloudSave
- **Editor:** Resolve stale closure and no-op setter bugs
- **validation:** Allow null for optional AI import fields
- **useResumeLoader:** Prevent multiple concurrent cloud load calls
- **EditorModals:** Handle undefined section name in delete message
- **EditorContent:** Use type guards in DragOverlay
- **type:** Add specific drag events
- **EditorContent:** Add aria-label to close button for accessibility
- Correct merge artifacts in useEditorActions and test expectations
- **useSaveIntegration:** Use proper default values instead of unsafe type assertion
- **useSaveIntegration:** Improve type safety and dependency arrays
- Resolve multiple issues from merge and type errors
- **useEditorActions:** Improve type safety in icon location search
- **types:** Resolve TypeScript build errors across editor components
- **useSaveIntegration:** Use value-based dependency for iconsForCloudSave memo
- **Auth:** Enhance backend auth error logging with context
- **Auth:** Enhance backend auth error logging with context

### 🚜 Refactor

- **yamlService:** Make icon-list processing generic
- **yamlService:** Improve type safety for item processing
- **yamlService:** Type contactInfo in YAMLImportResult
- **useModalManager:** Rename showModal to showSectionTypeModal
- **useEditorState:** Improve updateSection with functional updates and bounds checking
- **useEditorState:** Extract OriginalTemplateData type
- **useContactForm:** Fix stale state and consolidate updates
- **useContactForm:** Eliminate stale reads and extract validation
- **tests:** Add helper functions to reduce boilerplate in drag-drop tests
- **types:** Improve editor.ts type safety (TASK-001 enhancement)
- **sectionService:** Fix icon type mismatch and improve control flow
- **useModalManager:** Optimize useMemo dependencies
- **validationService:** Use improved LinkedIn validator in validatePlatformUrl
- **validationService:** Improve type safety in validateYAMLStructure
- **yamlService:** Consolidate icon processing for icon-list, experience, and education sections
- **tests:** Remove duplicate test and fix misleading test name
- **useSectionNavigation:** Extract scroll offset to named constant
- **useResumeLoader:** Use backend supportsIcons flag instead of hardcoding
- **useResumeLoader:** Improve error messages with context IDs
- **types:** Update UseSectionManagementReturn to include title editing
- **types:** Use proper React.Dispatch type for setTemporaryTitle
- **useEditorActions:** Improve code style
- **Editor:** Integrate all 10 extracted hooks
- **useModalManager:** Improve import confirm API clarity
- **SectionNavigator:** Remove duplicated status/sign-in UI
- **EditorHeader:** Remove unused default export
- **Editor:** Integrate EditorModals component
- **Editor:** Integrate EditorContent component
- **Editor:** Finalize refactor using extracted hooks
- **sectionService:** Use typed SectionType instead of string
- **useContactForm:** Use functional updaters to fix stale closure
- **useEditorActions:** Use type guards for section type checking
- **useEditorActions:** Remove duplicate validateLinkedInUrl function
- **AuthCallback:** Use config object for error messages

### ⚡ Performance

- **services:** Optimize getUniqueDefaultName with Set lookup
- **Editor:** Memoize onSectionAdded callback with useCallback

### 🧪 Testing

- **hooks:** Add comprehensive tests for useSectionManagement
- **hooks:** Add comprehensive tests for useFileOperations
- **EditorModals:** Add comprehensive tests
- **EditorContent:** Add comprehensive tests
- **EditorContent:** Add integration and accessibility tests
- **auth:** Add unit tests for OAuth redirect logic
- **auth:** Add unit tests for OAuth redirect logic

### Merge

- Resolve conflict with editor-refactor branch

## [3.4.0] - 2026-01-05

### 🚀 Features

- **api:** Add blob/text response type support to apiClient

### 🐛 Bug Fixes

- **api:** Add type assertion for null return in handleResponse

### 🚜 Refactor

- **thumbnails:** Migrate thumbnail generation to use apiClient
- **download:** Migrate PDF download to use apiClient.postBlob
- **preview:** Migrate database mode preview to use apiClient.postBlob
- **api:** Improve blob error handling to preserve server messages

## [3.3.3] - 2026-01-04

### 🐛 Bug Fixes

- **auth:** Replace raw fetch() with apiClient in migration functions
- **auth:** Prevent duplicate anonymous migration calls in StrictMode

### 🚜 Refactor

- **auth:** Use type-safe error handling with instanceof checks

## [3.3.2] - 2026-01-04

### 🐛 Bug Fixes

- **auth:** Release Web Lock immediately to unblock multi-tab initialization

### 🚜 Refactor

- **auth:** Eliminate stale tokens by passing session from AuthContext
- **api:** Use apiClient in TemplateCarousel for automatic token refresh

## [3.3.1] - 2026-01-04

### 🐛 Bug Fixes

- **preview:** Render mobile PDF at device pixel ratio for crisp display

## [3.3.0] - 2026-01-04

### 🚀 Features

- **preview:** Add PDF.js for mobile preview rendering
- **utils:** Add mobile device detection utility
- **preview:** Add ?preview=true to PDF fetch requests
- **preview:** Create PDF.js mobile viewer component
- **preview:** Integrate PDF.js for mobile preview
- **preview:** Add download loading state and request deduplication
- **preview:** Add resume ID tracking ref for change detection
- **preview:** Detect and track resume ID changes in database mode

### 🐛 Bug Fixes

- **backend:** Support inline PDF display for mobile preview
- **preview:** Wrap callbacks in useCallback for stability
- **preview:** Convert blob URL to ArrayBuffer for PDF.js
- **preview:** Clear state when resumeId changes without revoking blob URL
- **editor:** Remove unused generating state
- **preview:** Calc container width outside for loop

### 🚜 Refactor

- **backend:** Extract preview request check to helper
- **config:** Move PDF.js worker config to main.tsx
- **preview:** Replace magic number with named constant
- **config:** Use Vite-native worker path resolution
- **preview:** Convert DOM manipulation to React state pattern
- **preview:** Remove eager cleanup effect to fix blob URL race condition
- **preview:** Simplify PDF loading message
- **preview:** Remove unused resumeIdChanged variable

### 📚 Documentation

- **preview:** Update cleanup comments to explain lazy cleanup strategy

### ⚙️ Miscellaneous Tasks

- **build:** Configure code splitting for PDF.js

### Ui

- **toast:** Remove old toast msg

## [3.2.0] - 2026-01-04

### 🚀 Features

- **preview:** Add abort signal support to generatePreviewPdf
- **preview:** Enhance usePreview hook with dedup, validation, and modes

### 🐛 Bug Fixes

- **api:** Add automatic token refresh retry on 401 errors
- **api:** Add non-null assertion for supabase in refreshSession
- **preview:** Address PR #155 review comments
- **typescript:** Resolve compilation errors in preview system
- **preview:** Address new PR review comments - cleanup and formatting
- **preview:** Resolve infinite loop and desktop sizing issues
- **preview:** Resolve modal height collapse and visual flashing
- **preview:** Stop infinite generation loop in MyResumes
- **preview:** Auto-generate preview on first open in Editor
- **preview:** Eliminate double generation on modal open
- **preview:** Add 30-second timeout to prevent hanging requests
- **preview:** Clear preview when switching between resumes in MyResumes
- **preview:** Clear stale preview to show loader in Editor
- **preview:** Add previewUrl to loading state dependency array
- **sitemap:** Remove /editor as the new route is /editor/{uuid}

### 🚜 Refactor

- **api:** Address PR review comments - reduce duplication
- **preview:** Redesign PreviewModal with mobile-first UX
- **editor:** Integrate enhanced usePreview hook features
- **myresumes:** Use usePreview hook in database mode
- **preview:** Include all dependencies per React best practices

### 📚 Documentation

- **preview:** Add comprehensive documentation for dependency omissions

### 🧪 Testing

- **preview:** Update tests for redesigned PreviewModal and usePreview
- **preview:** Use data-testid instead of brittle CSS selectors

## [3.1.0] - 2026-01-02

### 🚀 Features

- **styles:** Add CSS variables for component heights
- **tailwind:** Add spacing utilities for CSS variables
- **editor:** Update content padding to use CSS variables
- **editor:** Fix tablet toolbar positioning with CSS variable
- **pages:** Add bottom padding to prevent footer overlap

### 🐛 Bug Fixes

- **ui:** Remove unused import
- **editor:** Remove footer height from padding calculations
- **pages:** Remove unnecessary bottom padding
- **editor:** Correct tablet bottom padding for MobileActionBar

### 🚜 Refactor

- **context:** Remove isAtBottom state from EditorContext
- **editor:** Remove scroll detection logic
- **editor:** Remove separator bars
- **app:** Simplify footer to static positioning
- **footer:** Remove unused props interface

## [3.0.0] - 2026-01-02

### 🚀 Features

- **preview:** Create thumbnail bucket
- **seo:** Update ATS-Friendly template title and description for better CTR
- **seo:** Add centralized SEO title and description generators
- **seo:** Add getRelatedJobs() for internal linking mesh
- **seo:** Create RelatedJobsSection component for internal linking
- **seo:** Add Popular Resumes section to footer for site-wide linking
- **seo:** Display all 10 job pages on Resume Keywords Hub
- **seo:** Integrate dynamic titles and Related Jobs section

### 🐛 Bug Fixes

- **resume-create:** Apply social links migration in create endpoint
- **resume-load:** Apply social links migration in load endpoint
- **thumbnails:** Add cache-busting to prevent stale thumbnail display
- **thumbnails:** Add cache-busting to prevent stale thumbnail display
- **thumbnails:** Resolve merge conflicts - finalize cache-busting implementation
- **thumbnails:** Use consistent timestamp to fix auto-refresh polling
- **thumbnails:** Validate date before using for cache-busting timestamp
- **thumbnail-refresh:** Force refetch on MyResumes mount to fix stale cache
- **ui:** Center-align footer content on mobile for better visual appeal
- **ui:** Optimize footer layout for mobile space utilization
- **seo:** Address Gemini Code Assist review feedback
- **auth:** Add session to useCloudSave dependency array to prevent stale token usage
- **auth:** Clear debounce timer on AuthError to prevent retry loop
- **auth:** Clear cached session on 401/403 errors to prevent token reuse
- **auth:** Add cross-tab storage event listener for session sync
- **auth:** Fix sessionRef race condition with synchronous ref update
- **auth:** Add auth guard in Editor to prevent zombie UI state
- **auth:** Prevent infinite refresh loop in cross-tab storage listener
- **auth:** Fix sessionRef race condition with synchronous ref update
- **auth:** Add auth guard in Editor to prevent zombie UI state
- **auth:** Move initializeAuth after listener subscription and remove redundant session dep
- **auth:** Prioritize auth callback URL detection over session restoration
- **auth:** Eliminate race conditions with event-driven initialization
- **auth:** Remove unused util
- **ai-parser:** Sanitize education year field to prevent PDF render failures

### 🚜 Refactor

- **templates:** Migrate john_doe_no_icon.yml to use social_links
- **templates:** Migrate alex_rivera_data.yml to use social_links
- **seo:** Extract JobCategorySection component to follow DRY principle
- **cache-busting:** Use proper URL parsing for query params
- **auth:** Simplify initialization to trust Supabase completely [**BREAKING**]
- **validator:** Fix sanitizeEducationYear edge cases

### 📚 Documentation

- **seo:** Fix JSDoc comments to match implementation

### ⚡ Performance

- **thumbnails:** Use immutable cache directive for versioned assets

### 🧪 Testing

- Fix JobKeywordsPage tests by adding JOBS_DATABASE to mock
- Fix mock hoisting issue by moving objects into factory function

### ◀️ Revert

- **auth:** Remove Editor auth guard that blocked resume loading

## [2.0.1] - 2026-01-01

### 🚜 Refactor

- **test:** Consolidate Google User Data section tests

### 📚 Documentation

- **privacy:** Add Google OAuth data handling disclosures
- **privacy:** Add support email to contact section

### 🧪 Testing

- **privacy:** Add tests for Google OAuth compliance section

## [2.0.0] - 2026-01-01

### 🚀 Features

- **seo:** Optimize No Sign Up page title for instant PDF CTR
- **seo:** Optimize Zety comparison page for pricing queries
- **pseo:** Add TypeScript interfaces for job keywords data
- **pseo:** Add initial 10 tech jobs database with keywords
- **pseo:** Add helper functions for job data access
- **pseo:** Add FAQ generator and helper utilities for job pages
- **pseo:** Add dynamic JobKeywordsPage component for job-specific keywords
- **pseo:** Add dynamic route for job keywords pages
- **pseo:** Add automated sitemap generator for job pages
- **sitemap:** Use VITE_APP_URL environment variable for configurable base URL

### 🐛 Bug Fixes

- **legal:** Update Privacy Policy, Terms, and About for cloud accounts
- **seo:** Resolve customer service keywords cannibalization with 301 redirect
- **tests:** Update PrivacyPolicy test date and remove dead code
- **tests:** Update PrivacyPolicy test to match updated date
- **build:** Remove unused CustomerServiceResumeKeywords import
- **pseo:** Add XML escaping to sitemap generation to prevent malformed XML
- **seo:** Change DownloadCTA default href from /editor to /templates
- **seo:** Change JobKeywordsPage hero CTA from /editor to /templates
- **build:** Write sitemap to both public/ and dist/ directories
- **resume-count:** Change color to amber from red
- Default to prod for sitemap base url

### 🚜 Refactor

- **pseo:** Modularize job keywords data for scalability
- **pseo:** Replace generic example generator with custom job-specific examples [**BREAKING**]
- **pseo:** Address PR review comments - improve sitemap and security
- **pseo:** Extract formatList helper to improve code readability
- **seo:** Make all DownloadCTA primaryHref explicit
- **sitemap:** Address PR review comments
- **sitemap:** Remove .js extension from TypeScript import
- **sitemap:** Use Map for URL deduplication and cleaner code

### 🧪 Testing

- **pseo:** Add comprehensive unit tests for pSEO implementation
- **seo:** Update JobKeywordsPage test for new CTA route

### ⚙️ Miscellaneous Tasks

- **build:** Remove generated sitemap.xml from version control

## [1.3.1] - 2026-01-01

### 🐛 Bug Fixes

- **editor:** Handle nested HTML tags in htmlToMarkdown conversion
- **editor:** Move br tag conversion before nested tag processing
- **latex:** Don't escape markdown syntax characters before filter
- **latex:** Use raw string for docstring with LaTeX backslashes

### 🧪 Testing

- **editor:** Add comprehensive unit tests for markdown conversion
- **editor:** Fix malformed HTML assertion in bidirectional test

## [1.3.0] - 2026-01-01

### 🚀 Features

- **email-templates:** Add automated CSS inlining build process
- **email-templates:** Complete migration to automated build process

### 🐛 Bug Fixes

- **email-templates:** Improve button responsiveness and update copyright
- **email-templates:** Correct box-shadow placement on buttons

### 🚜 Refactor

- **email-templates:** Remove unused .button class styles

## [1.2.0] - 2026-01-01

### 🚀 Features

- **hooks:** Set staleTime to 0 in useResumes for instant data refresh
- **hooks:** Set staleTime to 0 in useResumeCount
- **templates:** Add cache invalidation after resume creation

### 🚜 Refactor

- **templates:** Extract cache invalidation to helper function

## [1.1.0] - 2025-12-31

### 🚀 Features

- **header:** Add FileText icon and useResumes hook imports
- **header:** Add resume count calculation from useResumes hook
- **header:** Add mobile icon navigation with resume count badge
- **header:** Make Sign In button responsive with text link on mobile
- **api:** Add lightweight /api/resumes/count endpoint
- **hooks:** Add useResumeCount hook for lightweight count queries
- **cache:** Add count cache invalidation to MyResumes operations
- **header:** Add resume count badge to desktop navigation

### 🐛 Bug Fixes

- **header:** Hide logo text on small screens to prevent overflow

### ⚡ Performance

- **header:** Use useResumeCount instead of useResumes
- **landing:** Use useResumeCount instead of useResumes

## [1.0.3] - 2025-12-31

### 🐛 Bug Fixes

- **ui:** Responsive sign in button shows on smaller screens
- **resume-parser:** Replace strict data validation with data sanitization & disable icon-list section in ai response

### Ui

- **preview:** Fix mobile scrolling

## [1.0.2] - 2025-12-31

### 🐛 Bug Fixes

- **auth:** Restore original OAuth redirect behavior

## [1.0.1] - 2025-12-31

### 📚 Documentation

- **landing:** Add FAQs about PDF/DOCX import feature

## [1.0.0] - 2025-12-31

### 🚀 Features

- V2 release with OAuth, cloud storage, and resume import [**BREAKING**]
- V2 release with OAuth, cloud storage, and resume import [**BREAKING**]

## [0.6.0] - 2025-12-31

### 🚀 Features

- **db:** Add resume storage schema with JSONB and hash-based diffing
- **api:** Add Supabase integration with auth and resume management
- **auth:** Add authentication context with Supabase integration
- **auth:** Add authentication modal and user menu components
- **editor:** Add cloud save system replacing local storage
- **resumes:** Add My Resumes page with management features
- **templates:** Update template selection for cloud storage
- **email:** Add branded email templates for Supabase Auth
- **utils:** Add YAML converter utility for PDF generation
- **templates:** Add template preview images for fallback display
- **components:** Create KebabMenu dropdown component
- **components:** Create GhostCard for create new/upgrade prompt
- **my-resumes:** Integrate ghost card and update container width
- **api:** Add dedicated thumbnail generation endpoint
- **ui:** Add generateThumbnail service function
- **editor:** Trigger thumbnail generation on navigation away
- **ui:** Add stale thumbnail visual indicator to ResumeCard
- **my-resumes:** Integrate thumbnail refresh handler
- **hooks:** Add useThumbnailRefresh hook for background thumbnail updates
- **my-resumes:** Integrate silent background thumbnail refresh
- **templates:** Add auth headers and structured response to generateThumbnail
- **api:** Add icon validation to /api/resumes/{id}/pdf endpoint
- **frontend:** Enhance error handling for missing icons in MyResumes
- **api:** Add anonymous resume migration endpoint
- **frontend:** Add anonymous resume migration on sign-in
- **frontend:** Add soft limit UI for over-limit resume count
- **frontend:** Add modal infrastructure for MyResumes preview
- **frontend:** Implement modal preview handlers for MyResumes
- **frontend:** Integrate PreviewModal into MyResumes page
- **frontend:** Add optimistic UI feedback for auto-save
- **backend:** Add retry logic and error classification for thumbnail generation
- **frontend:** Add useUserAvatar hook with error handling and cache-busting
- **frontend:** Implement silent retry and remove all error UI for thumbnails
- **frontend:** Add TanStack Query dependencies
- **frontend:** Setup TanStack Query provider in App
- **frontend:** Create useResumes hook with TanStack Query
- **frontend:** Add signingOut state to AuthContext
- **frontend:** Add desktop navigation buttons to header for authenticated users
- **frontend:** Add mobile navigation to UserMenu dropdown
- **frontend:** Make landing page CTAs conditional based on auth state
- **frontend:** Make landing page CTAs conditional based on resume count
- **frontend:** Add timeout and localStorage cleanup helpers for auth initialization
- **frontend:** Improve auth initialization loading message
- **frontend:** Add listenerHandledInitRef to track listener-based init
- **frontend:** Add SignInRequiredGate component
- **frontend:** Gate /my-resumes page for anonymous users
- **frontend:** Add useTourPersistence hook with hybrid storage
- **frontend:** Add ConversionContext for nudge management
- **frontend:** Add tour steps configuration
- **frontend:** Add ContextAwareTour component
- **frontend:** Add TabbedHelpModal with auth-aware content
- **frontend:** Add AnonymousWarningBadge component
- **frontend:** Add DOM IDs for tour targeting
- **frontend:** Wrap App with ConversionProvider
- **frontend:** Integrate ContextAwareTour and TabbedHelpModal into Editor
- **frontend:** Add conditional actions to SectionNavigator with auth-aware UI
- **frontend:** Wire SectionNavigator with auth-aware props in Editor
- **frontend:** Add AnonymousWarningBadge to Header for editor page
- **frontend:** Add download toast conversion nudge for anonymous users
- **frontend:** Add idle nudge tooltip for anonymous users
- **ui:** Add two-step selection state to TemplateStartModal
- **ui:** Improve TemplateStartModal icons for better clarity
- **ui:** Add close button and selection indicators to TemplateStartModal
- **ui:** Add visual selection states with glow effect to TemplateStartModal
- **ui:** Improve copy with concise bullet-point descriptions in TemplateStartModal
- **ui:** Replace Cancel with Continue button in TemplateStartModal
- **ui:** Enhance TemplateStartModal accessibility with ARIA and keyboard navigation
- **frontend:** Add DownloadCelebrationModal component
- **frontend:** Integrate celebration modal and fix AuthModal bug
- **frontend:** Add confirmation dialog for YAML import
- **types:** Add UserPreferencesRow type definition
- **hooks:** Create usePreferencePersistence hook
- **app:** Wire up user preferences to ConversionProvider
- **tour:** Add conditional step filtering and simple content rendering
- **tour:** Add tour target IDs to Header and FormattingBubbleMenu
- **migration:** Add findAllLegacyResumes to search all localStorage keys
- **migration:** Add migrateAllLegacyResumes with validation
- **migration:** Add migration state to AuthContext interface
- **migration:** Add migration state variables to AuthProvider
- **migration:** Add post-migration redirect to /my-resumes
- **migration:** Expose migration state in AuthContext
- **api:** Add centralized API client with 401/403 handling
- **ui:** Auto-relaunch tour after successful sign-in
- **auth:** Track anonymous resume migration state
- **config:** Add .env.example files for proper environment setup
- **docker:** Add environment variable support for Supabase
- **docker:** Add docker-compose.yml with environment configuration
- **ui:** Add ResumeRecoveryModal component for resume recovery and conversion
- **ui:** Add resume recovery flow to template selection
- **ui:** Add announcement bar type definitions
- **ui:** Add announcement bar configuration system
- **ui:** Extend usePreferencePersistence for announcement dismissals
- **ui:** Add showAuthModal to AuthContext for global auth modal control
- **ui:** Create AnnouncementBar component with multi-variant support
- **ui:** Integrate AnnouncementBar into App layout
- **db:** Add migration for announcement_dismissals column
- **ui:** Add mobile-responsive announcement bar layout
- **ui:** Add news ticker animation for mobile announcement bar
- **resume-parser:** Allow users to import their existing resumes (pdf / docx) ([#130](https://github.com/aafre/resume-builder/pull/130))
- **auth:** Configure OAuth to use custom domain for authentication

### 🐛 Bug Fixes

- **api:** Determine empty content type by section type
- **api:** Resolve "Server disconnected" error on /api/resumes with limit=50
- **editor:** Resolve stale closure bug in unmount save
- **editor:** Ensure saveBeforeAction always saves current data
- **api:** Add missing timezone import for thumbnail endpoint
- **hooks:** Add auth headers to polling requests in useThumbnailRefresh
- **resume-card:** Prevent overflow clipping of kebab menu
- **frontend:** Update DEFAULT_ICONS to include all 27 icons
- **frontend:** Preserve icon filenames when loading from storage
- **frontend:** Use toast instead of toast.info in MyResumes
- **frontend:** Handle 403 errors silently in anonymous resume migration
- **frontend:** Add validation and cleanup for anonymous user migration
- **frontend:** Prevent duplicate anonymous resume migration calls
- **frontend:** Improve icon change detection with size metadata
- **frontend:** Remove premature optimistic UI causing stuck 'Saving...' status
- **api:** Handle Supabase anonymous user linking in migration
- **frontend:** Integrate useUserAvatar hook in UserMenu for robust avatar handling
- **auth:** Refresh user metadata after OAuth sign-in to ensure complete avatar data
- **tests:** Use different user IDs in useUserAvatar tests for proper state reset
- **tests:** Export AuthContext for testing and fix dynamic import in test
- **hooks:** Break dependency loop in useThumbnailRefresh
- **frontend:** Memoize onThumbnailUpdated callback in MyResumes
- **hooks:** Add cleanup on unmount in useThumbnailRefresh
- **hooks:** Remove generatingIds from checkThumbnailUpdates dependencies
- **hooks:** Add dependency array to onThumbnailUpdated ref effect
- **hooks:** Update ref during render instead of in effect
- **frontend:** Resolve infinite render loop in thumbnail system
- **frontend:** Resolve 'fetchResumes' before initialization error
- **frontend:** Stop infinite render loop by using empty useEffect deps
- **frontend:** CRITICAL - ensure setLoading(false) always called in fetchResumes
- **frontend:** Refactor MyResumes with TanStack Query
- **frontend:** Use AuthContext session in all action handlers
- **frontend:** Refactor signOut with error handling and toast notifications
- **frontend:** Add query cache invalidation and loading state to sign out button
- **frontend:** Resolve Editor race condition by using AuthContext session
- **frontend:** Remove unused imports from Header.tsx
- **frontend:** Resolve hanging signOut by not awaiting Supabase call
- **backend:** Always copy base contact icons for /api/resumes/{id}/pdf endpoint
- **backend:** Always copy base contact icons for thumbnail generation
- **frontend:** Add timeout protection to auth initialization
- **frontend:** Fix critical auth initialization race conditions
- **frontend:** Let auth listener immediately unblock UI during initialization
- **ui:** Add top margin to prevent recommended badge overlap
- **frontend:** Add missing showAuthModal state and import DownloadCelebrationModal
- **frontend:** Remove explicit any type casts in DownloadCelebrationModal
- **frontend:** Improve Start Fresh confirmation dialog clarity
- **frontend:** Remove browser alert from YAML import flow
- **frontend:** Remove duplicate browser alert and simplify confirmation messages
- **frontend:** Simplify Start Fresh confirmation message
- **frontend:** Remove false storage limit modal on all errors
- **frontend:** Fix editor page detection for anonymous badge
- **frontend:** Use proper warning status pattern for AnonymousWarningBadge
- **editor:** Fix idle nudge arrow direction and add testing timer
- **migration:** Trigger localStorage migration for all users on app load
- **migration:** Extract icon data from correct localStorage structure
- **auth:** Prevent session loss on hard refresh (Ctrl+F5)
- **security:** Restrict CORS to whitelisted origins
- **security:** Prevent path traversal attacks in file serving
- **auth:** Implement session caching in apiClient to eliminate 30s hang on hard refresh
- **build:** Resolve TypeScript errors and standardize toast API usage
- **flask:** Prevent static route conflict with API routes in development mode
- **ui:** Correct resume limit messaging and ignore static/ build output
- **ui:** Improve resume limit card icon and remove misleading upgrade action
- **ui:** Prevent duplicate 'Resume loaded successfully' toast on editor load
- **flask:** Prevent static route conflict with API routes in development mode
- **ui:** Increase AuthModal z-index to appear above tour guide
- **ui:** Close tour when sign-in button is clicked
- **ui:** Prevent resume load race condition during migration
- **ui:** Prevent infinite tour loop after sign-in
- **ui:** Add anonMigrationInProgress to resume load dependencies
- **ui:** Prevent tour from showing on every editor load
- **test:** Add ConversionProvider and fix UserMenu test
- **test:** Add query parameter support to Editor for template initialization
- **routing:** Add /editor route for query-based template loading
- **test:** Add async handling for PDF generation failure test
- **ui:** Remove unused import
- **build:** Exclude test-utils.tsx from production build
- **test:** Update QueryClient to use gcTime instead of cacheTime
- **docker:** Improve .dockerignore with precise exclusions
- **preferences:** Use maybeSingle() to prevent 406 error on missing rows
- **editor:** Suppress false "Resume not found" toast when Editor can recover
- **ui:** Set toast z-index above auth modal backdrop
- **ui:** Add rounded top corners to auth modal header
- **ui:** Add layout containment to FAQ accordion to prevent CLS
- **ui:** Add fixed height and image dimensions to CompanyMarquee
- **ui:** Prevent horizontal shift in CountUp stats animation
- **ui:** Smooth header height transitions and add logo dimensions
- **ui:** Add font-display swap to FontAwesome icons
- **ui:** Fix AdSense configuration race condition
- **ui:** Prevent template page flash during post-auth redirect
- **ui:** Clear loader flag when recovery intent is missing or invalid
- **templates:** Add explicit type fields to Experience and Education sections
- **ui:** Set originalTemplateData when loading resume from cloud
- **ui:** Include social_links in Start Fresh contact info reset
- **ui:** Remove font-mono from landing page stats for consistency
- **db:** Optimize RLS policies and secure function search_path
- **ui:** Improve announcement bar visibility and styling
- **ui:** Finalize slim announcement bar with inline styles
- **ui:** Remove unused useEffect import from AnnouncementBar
- **ui:** Add undefined check for showOn property in announcements filter
- **ui:** Open announcement bar Learn More link in new tab
- **ui:** Fix failing tests on auth-sso branch
- **ui:** Remove unused variables causing TypeScript build errors
- **ui:** Center 'Save to Cloud' button text and improve subtext
- **ui:** Soften Unsaved Work modal header to match app theme
- **ui:** Increase modal corner radius for consistent polished look
- **edge-function:** Revert to use auto-injected SUPABASE_SERVICE_ROLE_KEY
- **edge-function:** Correct SUPABASE_SERVICE_ROLE_KEY variable name
- **db:** Update migration and docker compose
- **release:** Configure git-cliff to detect breaking changes for major version bumps

### 🚜 Refactor

- **editor:** Integrate cloud save and Supabase storage
- **ui:** Update components for authentication and cloud save
- **app:** Add AuthProvider and My Resumes routing
- **editor:** Remove unused SaveStatusIndicator import
- **resume-card:** Make thumbnail clickable for preview
- **resume-card:** Restructure content with title-first hierarchy
- **resume-card:** Integrate kebab menu for hidden actions
- **my-resumes:** Simplify page header
- **header:** Remove redundant navigation links
- **my-resumes:** Move page title to header
- **resume-card:** Replace stale UI with subtle spinner and error badge
- **api:** Extract icon extraction function to module level
- **frontend:** Remove auto-redirect logic from landing page
- **frontend:** Accept session parameter in useCloudSave hook
- **frontend:** Remove redundant setLoading from auth state listener
- **frontend:** Update initializeAuth to respect listener flag
- **frontend:** Replace download toast with celebration modal trigger
- **frontend:** Redesign AnonymousWarningBadge with premium gradient
- **context:** Update ConversionContext to accept idle nudge from parent
- **editor:** Use usePreferencePersistence hook for tour state
- **hooks:** Remove obsolete useTourPersistence hook
- **editor:** Finalize idle nudge - revert to 5min, remove arrow
- **tour:** Add TypeScript interfaces for conditional visibility and simplified content
- **tour:** Rewrite tour steps with simplified content and new order
- **api:** Use apiClient in useCloudSave hook
- **api:** Use apiClient in useResumes hook
- **api:** Use apiClient in Editor component
- **api:** Use apiClient in MyResumes page
- **ui:** Standardize toast library to react-hot-toast
- **ui:** Improve tour sign-in button text clarity
- **auth:** Suppress redundant migration success toast
- **ui:** Suppress resume load toast during tour sign-in
- **ui:** Remove redundant tour re-launch toast
- **ui:** Use AuthContext modal state in Header component
- **ui:** Remove 'Recommended' badge from manual template options
- **ci:** Remove env_vars from deploy workflow

### 📚 Documentation

- Add OAuth authentication setup guides
- **supabase:** Add comprehensive OAuth and email template guides
- **testing:** Add comprehensive testing plans
- **claude:** Add git workflow and commit message format guide
- Add resume limit race condition fix guide
- Add comprehensive Docker deployment and security guides
- Add quick start guide for Docker deployment
- **ui:** Update landing page FAQ with cloud storage features
- **seo:** Update actualFree page FAQ with cloud storage info
- **seo:** Update noSignUp page FAQ with cloud migration info
- **seo:** Update redditRecommended page FAQ with multi-resume features
- **security:** Add leaked password protection setup guide

### ⚡ Performance

- **frontend:** Reduce auto-save debounce from 5s to 800ms
- **frontend:** Parallelize icon base64 conversions
- **backend:** Implement smart icon diffing for 80-95% network savings
- **frontend:** Remove unnecessary favicon preload directives
- **frontend:** Skip anonymous session creation when listener handles init

### 🎨 Styling

- **ui:** Center-align announcement bar content on desktop

### 🧪 Testing

- **frontend:** Add comprehensive UserMenu integration tests
- **ui:** Add test-utils with renderWithProviders helper
- **ui:** Update UserMenu tests to use renderWithProviders
- **ui:** Update Editor and Integration tests to use renderWithProviders

### ⚙️ Miscellaneous Tasks

- Update .gitignore for development files
- **docker:** Add poppler-utils for PDF thumbnail generation
- **config:** Add MCP server configuration for Supabase
- **gitignore:** Exclude development files and personal resumes
- Remove debug logging after fixing infinite loop
- **frontend:** Add @headlessui/react dependency
- **db:** Add tour_completed and idle_nudge_shown columns
- **tourGuide:** Update messaging
- **ui:** Update package
- **test:** Remove obsolete useAutoSave test file
- Trigger v1.0.0 release with fixed git-cliff configuration

### Debug

- Disable retry scheduler and add console logging
- Add detailed logging throughout fetchResumes
- Add granular logging for each step in fetchResumes
- Add logging to useThumbnailRefresh to track re-renders
- Add comprehensive logging to diagnose loading stuck issue
- **editor:** Add console logging for idle nudge conditions
- Add temporary logging to diagnose key format

## [0.5.4] - 2025-11-20

### 🐛 Bug Fixes

- Add tex plain generic dependency for latex templates ([#127](https://github.com/aafre/resume-builder/pull/127))

## [0.5.3] - 2025-11-20

### 🐛 Bug Fixes

- Add tex extra package ([#126](https://github.com/aafre/resume-builder/pull/126))

## [0.5.2] - 2025-11-19

### 🐛 Bug Fixes

- Auto-save not honouring  ([#125](https://github.com/aafre/resume-builder/pull/125))

## [0.5.1] - 2025-11-19

### 🐛 Bug Fixes

- Preview for small screens and add tour guide, minor polish to ui ux for mobile ([#124](https://github.com/aafre/resume-builder/pull/124))

## [0.5.0] - 2025-11-19

### 🚀 Features

- Add rich text formatting on ui, resume preview, updated UI/UX on Editor  ([#122](https://github.com/aafre/resume-builder/pull/122))

## [0.4.0] - 2025-09-27

### 🚀 Features

- Implement clear template feature to reset content but retain structure ([#117](https://github.com/aafre/resume-builder/pull/117))

## [0.3.5] - 2025-09-18

### 🐛 Bug Fixes

- Make linkedin optional ([#115](https://github.com/aafre/resume-builder/pull/115))

## [0.3.4] - 2025-09-17

### 🐛 Bug Fixes

- Make linkedin optional ([#114](https://github.com/aafre/resume-builder/pull/114))

## [0.3.3] - 2025-09-14

### 🐛 Bug Fixes

- Font cache issue & empty list in tex - also add debug logging for modern template errors  ([#112](https://github.com/aafre/resume-builder/pull/112))

## [0.3.2] - 2025-09-13

### 🐛 Bug Fixes

- Blog readTimes, broken urls, content and styling ([#111](https://github.com/aafre/resume-builder/pull/111))

## [0.3.1] - 2025-09-13

### 🐛 Bug Fixes

- Blog readTimes, broken urls and content ([#110](https://github.com/aafre/resume-builder/pull/110))

## [0.3.0] - 2025-09-12

### 🚀 Features

- Add blogs, update styling and disable console log using terser ([#109](https://github.com/aafre/resume-builder/pull/109))

## [0.2.8] - 2025-08-05

### 🐛 Bug Fixes

- Streamline icon handling and loading from saved yaml ([#103](https://github.com/aafre/resume-builder/pull/103))

## [0.2.7] - 2025-08-02

### ⚙️ Miscellaneous Tasks

- Update and simplify ([#99](https://github.com/aafre/resume-builder/pull/99))
- Fix build and tag ([#101](https://github.com/aafre/resume-builder/pull/101))
- Fix build and tag ([#102](https://github.com/aafre/resume-builder/pull/102))

## [0.2.6] - 2025-08-02

### 📚 Documentation

- Update readme ([#97](https://github.com/aafre/resume-builder/pull/97))

### ⚙️ Miscellaneous Tasks

- Fix git ref

## [0.2.5] - 2025-08-02

### ⚙️ Miscellaneous Tasks

- Implement lazy loading, improve logo loading and seo ([#96](https://github.com/aafre/resume-builder/pull/96))

## [0.2.4] - 2025-07-31

### ⚙️ Miscellaneous Tasks

- Ads setup ([#85](https://github.com/aafre/resume-builder/pull/85))

## [0.2.3] - 2025-07-31

### ⚙️ Miscellaneous Tasks

- Google ads script ([#84](https://github.com/aafre/resume-builder/pull/84))

## [0.2.2] - 2025-07-31

### 🐛 Bug Fixes

- Implement process pool for html to pdf  ([#76](https://github.com/aafre/resume-builder/pull/76))
- Git-cliff install in ci  ([#79](https://github.com/aafre/resume-builder/pull/79))

## [0.2.1] - 2025-07-31

### 🐛 Bug Fixes

- Ci ([#75](https://github.com/aafre/resume-builder/pull/75))

## [0.2.0] - 2025-07-31

### 🚀 Features

- **ci:** Release after testing
- Implement automated release management with git-cliff and enforce conventional commits
- Disable lint for frontend
- Implement automated release management with git-cliff
- Implement automated release management with git-cliff

### 🐛 Bug Fixes

- Update Terms of Service link and unstage package-lock.json
- Update CI pipeline with reusable workflows ([#74](https://github.com/aafre/resume-builder/pull/74))

### Fix

- Scroll to top when clicking on footer links to navigate pages

## [0.1.0] - 2025-07-29

### 🐛 Bug Fixes

- Fixes text wrap on screen size

<!-- generated by git-cliff -->
