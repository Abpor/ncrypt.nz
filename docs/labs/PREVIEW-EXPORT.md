# Preview export and manual acceptance

Create a complete local export with the real draft, long-form stress article, state fixtures, CMS shell, Labs CSS, homepage and existing assets:

```sh
preview_root=$(mktemp -d)
LABS_EXPORT_DIR="$preview_root/export" node --test tests/labs/export-preview.test.mjs
python3 -m http.server --directory "$preview_root/export" 8000
```

The required one-line validation form is `LABS_EXPORT_DIR=$(mktemp -d)/export node --test tests/labs/export-preview.test.mjs`. Open `http://127.0.0.1:8000/labs/`. Never publish this fixture export.

## Manual acceptance

1. Landing: banner and `noindex`; real article retains its published candidate metadata inside an explicit preview build; no feed link/file; keyboard navigation/focus works.
2. Real article top: exactly one H1, correct title/dek/byline/tags, TOC links, canonical, and stable banner geometry.
3. Code/table section: every fence has a label; code/tables scroll within visible regions; page width does not overflow.
4. Responsive title checks at 360px and 390×844 mobile, 820×1180 tablet, 1024px desktop boundary, and 1440×900 desktop: ordinary words remain intact, nav wraps, breadcrumbs read, no content disappears, scrollbars work, and CTA/footer do not overlap.
5. Security/content: external article links carry `rel="noopener noreferrer"`; source HTML is escaped; JSON-LD parses; generic path and network literals receive the human review in `ARTICLE-IMPORT.md`.
6. Confirm the 2,500+ word stress fixture; the automated suite separately uses a truly empty temporary content directory.

Headless Chromium evidence is attempted only if the supplied offline binary runs in the sandbox and writes exclusively under this worktree. If it cannot, record the failure and use this export for human evidence; never fabricate screenshots.

Viewport evidence and exact offline commands are recorded in [QA-TYPOGRAPHY.md](./QA-TYPOGRAPHY.md).
