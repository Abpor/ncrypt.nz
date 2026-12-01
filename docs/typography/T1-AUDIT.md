# T1 typography audit

Audit date: 2 December 2026. This is the Phase 1 baseline, recorded before the
shared typography stylesheet was added.

## Measurement status

`sh scripts/build-public.sh` succeeded and produced the static site in
`public/`. Playwright imported and found its bundled Chromium, but Chromium
exited before page creation with
`FATAL:content/browser/sandbox_host_linux.cc:41 Check failed: . shutdown:
Operation not permitted (1)`. A workspace-local temporary directory/profile and
the flags `--no-sandbox`, `--disable-dev-shm-usage`, `--no-zygote`, and
`--single-process` did not change the failure.

**Update (Claude pass):** the worker sandbox could not run Chromium, but it runs
outside that sandbox. Browser-measured baselines and root causes are in
[`T1-QA.md`](T1-QA.md); the paragraph below describes the original worker attempt.

Accordingly, there are no fabricated screenshots or browser-computed values.
[`computed-before.json`](computed-before.json) records the failure and the
source-measured declarations. No font actually rendered in a screenshot. The
Google Fonts requests would be unavailable in the stated offline sandbox, but
because Chromium never rendered a page it would be inaccurate to label the
captures as fallback-font renderings.

## Loading and font inventory

- Home, Lithotraq, and Tools request DM Mono 400/500 and Syne 400/600/800 from
  Google Fonts with `display=swap`, and request Font Awesome from cdnjs. They
  preconnect only to `fonts.googleapis.com`; there is no local `@font-face`,
  `size-adjust`, ascent/descent override, or preconnect to `fonts.gstatic.com`.
- The Labs generator emits the same Google Fonts URL and preconnect for both the
  landing and articles. `labs.css` uses Syne for display, DM Mono for interface,
  and an Inter-first system sans body stack; Inter is not requested, so it
  normally falls through to the installed UI font.
- CrossBorder, its How it works and Security pages, PolicyProof, and 404 use
  `system-ui, -apple-system, "Segoe UI", sans-serif` at 16px. They make no font
  request.
- The CreatorOps route is a zero-delay redirect and had only browser defaults in
  its local fallback document.
- `assets/site.js` contains analytics/booking behavior only. It does not load,
  measure, resize, clamp, or otherwise change text.

## Surface-by-surface baseline

### Home, About, navigation, CTA, and footer (`/`)

Body text is DM Mono 15px/1.7. Syne 800 headings use an H1 of
`clamp(2.4rem, 5.5vw, 4.2rem)`, line-height 1.05, and tracking `-.03em`; H2 is
`clamp(1.6rem, 3vw, 2.4rem)` with `-.025em` and no explicit line-height.
Cards use 1rem–1.25rem Syne at 600/700, while paragraphs are .82rem–1.05rem at
1.6–1.75. The About heading is 1.1rem/700; About copy is .83rem/1.7. Nav links
are .8rem with `.08em` tracking; footer text reaches .72rem.

The hero deliberately contains `<br>` breaks in “Get the technical project / 
unstuck / and handed over.” There is no automatic hyphenation or explicit
word-break policy. `body` has `overflow-x:hidden`; `.problems` and product cards
also use `overflow:hidden`, but headings have padding inside those cards and no
fixed/max height. There is no `background-clip:text` or line clamp. At 768px the
fixed nav becomes relative and wrapping, two-column grids become one column,
and horizontal padding shrinks. Heading sizing itself remains fluid through
`clamp()`.

The longest home heading found is “Schedule your free project scoping call”.
The muted dark-theme colour `#7a9488` against `#080c0b` measures 6.01:1, above
WCAG AA for small text.

### CreatorOps (`/creatorops/`)

This file is a noindex zero-delay redirect to independently deployed
`https://creatorops.nz/`. Its fallback has one default H1 and paragraph with no
local baseline CSS or responsive rules. The current CreatorOps site's CSS is
not in this repository and was not audited or changed.

### CrossBorder (`/crossborder/`)

System UI body is 16px/1.6. The marketing H1 is
`clamp(2.4rem, 5vw, 4.5rem)` at 1.08 with a 15ch measure. H2 is
`clamp(1.7rem, 3vw, 2.5rem)` at 1.15; H3 is 1.15rem with normal leading.
Eyebrows are .76rem/700 with `.16em` tracking. Fine text is .88rem; the product
visualisation ranges from .7rem to .92rem.

The visualisation, its 10px meter, and the card itself use purposeful fixed
heights/`overflow:hidden`; no heading is inside a height-constrained box.
Heading rules have no overflow, line-clamp, hyphenation, or arbitrary-break
declaration. At 860px the five-step and visualisation grids collapse; at 720px
all content grids become one column, months hide, nav stacks, and hero padding
shrinks. Muted `#465d72` on `#f5f8fb` measures 6.42:1.

The linked authenticated product at `https://crossborder.ncrypt.nz/` is
separately routed/deployed. Its application CSS is not in this repository;
only these public marketing pages are in scope.

### CrossBorder How it works (`/crossborder/how-it-works/`)

The shared body/nav/footer declarations are nearly identical to CrossBorder.
H1 is `clamp(2.2rem, 4.5vw, 3.6rem)`/1.1 at 20ch; H2 is
`clamp(1.5rem, 2.6vw, 2.1rem)`/1.2; H3 is 1.05rem. Captions are .82rem and panel
body copy .92rem. Panels use `overflow:hidden` only to contain rounded visual
chrome; their headings are not fixed-height. At 820px two-column step panels
become one column and definition lists reflow.

“Know when an answer needs another look” is the longest service-page heading
found by source length. It had no forced break or nowrap rule.

### CrossBorder Security (`/crossborder/security/`)

The same system body and navigation repeat. H1 is
`clamp(2.2rem, 4.5vw, 3.6rem)`/1.1 at 20ch; H2 is
`clamp(1.4rem, 2.4vw, 1.9rem)`/1.2; fine copy is .88rem. No heading overflow,
fixed height, clipping, or break rule exists. At 720px nav stacks and hero
padding reduces.

### PolicyProof (`/policyproof/`)

System UI body is 16px/1.6. H1 is `clamp(2.4rem, 5vw, 4.5rem)`/1.08 at 15ch;
H2 is `clamp(1.7rem, 3vw, 2.5rem)`/1.15; H3 is 1.15rem. Eyebrows use
.76rem/700 with `.16em` tracking, fine copy .88rem, captions .85rem, and price
figures 2rem/800/1.2. No text clipping or arbitrary break declaration occurs.
At 720px the three-column uses/plans/steps grids collapse, nav stacks, and hero
padding reduces. Muted `#4b6258` on `#f7faf7` measures 6.27:1.

The register/login application at `https://policyproof.ncrypt.nz/` is
separately deployed. Its CSS is not present here and is not assumed to share
the marketing stylesheet.

### Lithotraq (`/lithotraq/`)

Body is DM Mono 15px/1.7; Syne 800 H1 is
`clamp(2.2rem, 5vw, 3.8rem)`/1.06 with `-.03em` tracking. H2 is
`clamp(1.6rem, 3vw, 2.3rem)` with `-.025em` and normal leading. Card headings
range .9rem–1.1rem at 600/700; price is 2rem/800. Paragraphs range .78rem–1rem
at 1.6–1.8. Nav/footer small text reaches .72rem. Muted `#6a7a8a` on `#09090f`
measures 4.50:1, the AA boundary and therefore not safe to make lighter/thinner.

`body` hides horizontal overflow and the dashboard shell uses
`overflow:hidden`; headings are not height-constrained. At 768px dashboard
columns reduce and two fields hide, contact becomes one column, and padding
shrinks. Heading size remains fluid. No `background-clip:text`, clamp, or
heading word-break rule exists.

### Tools (`/tools/`)

Body is DM Mono 15px/1.7. Syne 800 H1 is
`clamp(2.2rem, 5vw, 3.8rem)`/1.05 with `-.03em` tracking. Product H2 is
1.25rem/700 with normal leading; card copy is .83rem/1.65. Nav/footer/interface
text ranges .68rem–.8rem with up to `.18em` uppercase tracking. The product card
has `overflow:hidden` for a two-pixel animated border and a 260px minimum
height, not a fixed text height. At 768px nav wraps, the product grid becomes
one column, and page padding reduces.

`/tools/ai-cost-calculator/` is linked but no matching source directory exists
in this repository. Its separately routed/deployed CSS was not audited or
changed.

### 404

System UI body is 16px/1.6. H1 is
`clamp(2.2rem, 4.5vw, 3.6rem)`/1.1 and H2 is
`clamp(1.4rem, 2.4vw, 1.9rem)`/1.2. The decorative numeric `.error-code` is
`clamp(4.5rem, 16vw, 9rem)` with line-height .75 and `-.06em`; it contains only
“404”, so descenders are not applicable. No semantic heading uses overflow or
a fixed height. At 720px the nav stacks and hero padding reduces.

### Labs landing, article, generator, nav/footer, tables and code

`scripts/build-labs.mjs` supplies the shared page shell, Google Fonts links,
Labs nav/footer, landing hero, article header, CTA, feed, and sitemap additions.
The landing source deliberately includes one `<br>` in “Technical field notes,
tested in the work.” Article titles are emitted as escaped plain text with no
inserted break or soft hyphen.

Before this task, `labs.css` used a 17px/1.7 system body. The landing H1 changed
at explicit breakpoints: 2.2rem/1.1/`-.02em` through 720px,
3.4rem/1.04/`-.035em` at tablet, and 4.8rem/.98/`-.045em` from 1024px. Article
H1 was 2.1rem/1.12, 2.8rem/1.08, then 3.6rem/1.04 with tracking tightening to
`-.04em`. Article H2/H3/H4 were 2rem/1.2, 1.5rem/1.2, and 1.2rem/1.2. The
article title measure was 52rem; prose was 68ch. Nav text was .75rem/1.3 and
metadata .72rem–.78rem/1.5.

Headings already had `word-break:normal`, `hyphens:manual`, and balanced wrap.
The page body and prose used `overflow-wrap:break-word`; headings used normal
overflow-wrap. Code keeps `white-space:pre` inside an `overflow-x:auto` pre.
Tables keep a 34rem minimum width inside `.table-scroll { overflow-x:auto; }`.
Those are intentional local scrollers, not page-width clipping. No heading had
`overflow:hidden`, fixed/max height, `background-clip:text`, or line-clamp.
The breadcrumb separator `#557065` against `#080c0b` measured only 3.64:1; it is
decorative, but using the AA-safe muted token is clearer and more consistent.

## Duplicated and conflicting declarations

- Home and Tools repeat the same dark palette, DM Mono/Syne stacks, 15px/1.7
  body, fixed/wrapping nav, small uppercase labels, cards, buttons, footer, and
  768px breakpoint. Lithotraq forks the same structure with a blue accent.
- CrossBorder main, How it works, Security, PolicyProof, and 404 repeat nearly
  the entire system body, header, button, wrapper, hero, section, closing CTA,
  footer, and mobile stack as minified inline CSS. Their H1/H2 values differ by
  small increments (1.08 vs 1.1, 1.15 vs 1.2; 15ch vs 20ch).
- Labs repeats the dark-site identity but maintains its own external CSS because
  the generator publishes it under `/labs/assets/labs.css`.
- Inline class selectors sometimes outrank generic H2/H3 rules, leaving card
  headings on browser `normal` line-height while display headings use explicit
  tight leading. There was no shared token source to keep the values aligned.

## Measured causes and non-causes

The strongest source-measured descender risk is not generic body leading. It is
the combination of Syne 800, tight display boxes (Labs down to .98, Home/Tools
1.05, Lithotraq 1.06), increasingly negative tracking, and no padding reserve
around glyph bounds. Labs is the clearest defect: .98 is below the requested
1.1 floor, while article titles reach only 1.04 on desktop. Font metric effects
could not be measured because the browser never rendered and the remote Syne
file was unavailable; no stronger metric claim is made.

Parent `overflow:hidden` occurs on visual/card shells, but source inspection
shows no heading rule or immediate fixed-height heading box that clips glyphs.
No heading uses `background-clip:text`, line-clamp, max-height, break-all,
overflow-wrap:anywhere, or nowrap. Thus those are ruled out as baseline causes
in this checkout. The reported arbitrary intra-word breaks are not produced by
the audited heading CSS; likely prior/cached CSS or a different deployed
surface cannot be proven from this repository. Long-line awkwardness and
orphans are still plausible from the combination of narrow 15ch hero measures,
large type, manual `<br>` elements, and differing fallback metrics. The remedy
should therefore standardise safe word-boundary rules, display/editorial
leading, measures, and responsive clamps without hiding overflow.
