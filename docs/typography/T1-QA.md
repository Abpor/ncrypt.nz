# T1 typography QA

QA date: 2 December 2026. Browser: Playwright Chromium (headless), run by Claude
directly against local static builds (before = `db6078f`, after = this branch)
served on 127.0.0.1. Google Fonts loaded for real: Syne 600/800 and DM Mono
400/500 reported `loaded` by `document.fonts`; Font Awesome 6 Free 900 loaded.
CrossBorder, PolicyProof, 404 and CreatorOps load no web font and render the
system sans stack.

Evidence (not committed, ~114 MB of PNG): `/var/lib/codex-build/evidence/t1-typography/`
(`before/`, `after/` full-page shots; `cmp-*.png` side-by-sides; `m-before.json`,
`m-after.json` raw measurements; `cap.py` harness).

## Matrix performed

10 pages (home, crossborder, how-it-works, security, policyproof, lithotraq,
tools, labs landing, published article, 404) x widths 360, 390, 768, 820, 1024,
1440, plus home/article/labs/crossborder at 125%, 150%, 200% zoom (emulated as
viewport = width / zoom with matching device scale factor) from 1440 and 390
bases. 84 captures per side. Measured per heading: computed font, size,
line-height, letter-spacing, overflow, word-break, ancestor clipping, box
overflow, line count; per page: `scrollWidth` vs `innerWidth`.

## Defects reproduced (before) and result (after)

| Defect | Before | After |
|---|---|---|
| Heading glyph extent taller than its line box (g j p q y touch/overlap next line) | 109 of 1146 headings; worst Labs hero 0.98 leading, -0.045em tracking | 0 of 1146 |
| Ancestor `overflow:hidden` clipping a heading | none found | none |
| Horizontal page overflow | 7 captures, all zoomed (article 339px in 312/260/195px viewports; home, labs at 150-200%) | 0 of 84 |
| Heading wider than its box | 32 | 0 |
| Labs hero at 1440: "notes," alone on a line | yes | no (2 balanced lines) |
| Home hero at 1440: "project" alone on a line | yes | no ("technical project" together) |

Finding: no heading was clipped by an `overflow:hidden` ancestor. The clipped
look comes from sub-1.1 leading on wide Syne 800 plus negative tracking (and
tight 768-1023px Labs overrides), so descenders touch the next line. Overflow at
zoom came from fixed-px mobile title sizes plus `overflow-wrap:normal` on Labs
headings.

## Corrections made in this pass (on top of the Codex source-only commit)

- The first token set made the home hero worse (display max 4.5rem orphaned
  "over." at 1440). Tokens now: display `clamp(2.2rem, 4.4vw, 4.2rem)` (home hero
  63px vs 67px before), editorial `clamp(2rem, 3.8vw, 3.4rem)`, mobile display
  `clamp(2rem, 9.5vw, 2.9rem)`, mobile editorial `clamp(1.75rem, 8vw, 2.5rem)`.
- Labs nav overflowed at <=280 CSS px (200% zoom of a 390 phone): nav now wraps there.
- Precedence verified from computed styles: the shared sheet, linked after each
  inline `<style>`, wins for headings (home h1 computed 63.36px = token, 1.14
  leading). The HTML change on each page is exactly one added `<link>` line.

## Results (after)

- Horizontal overflow 0/84 captures, including 200% zoom at 390 (195 CSS px).
- Heading box overflow 0/1146; heading wider than box 0.
- Fonts: Syne 800 renders on home/lithotraq/tools/labs. CrossBorder/PolicyProof
  declare Syne but never load it, so they keep the system sans look (same as before).
- Labs article tables/code: unchanged (internal horizontal scroll, no page overflow at 360).
- Judged by eye on side-by-sides: home 390/1440, labs 390/1440, article 390 and
  table section, crossborder 390. Other pages were measured but not each reviewed by eye.

## Remaining limitations

- Syne 800 is very wide: the article H1 takes 7 lines at 360px. Readable; a
  lighter weight would be an identity change (out of T1 scope).
- Zoom emulated via viewport + DPR, not Chrome UI zoom or text-only scaling.
- Chromium only; no Safari/Firefox. `text-wrap: balance/pretty` degrade gracefully.
- Google Fonts remain third-party loaded (pre-existing); no self-hosting.
- Lithotraq muted text is 4.50:1 (AA boundary, unchanged).
- `docs/labs/release/smoke-first-article.sh` byte-hash expectations for home,
  crossborder, policyproof, lithotraq, tools and creatorops will differ after
  release (one extra `<link>` each); refresh those hashes for the release smoke.
