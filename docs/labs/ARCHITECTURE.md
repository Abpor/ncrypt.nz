# nCrypt Labs architecture

The Stage A record is preserved verbatim in [STAGE-A.md](STAGE-A.md). Stage B adopts its static-source model with these amendments.

## Decisions

- Articles are Markdown plus a deliberately small YAML subset in `content/labs/`. `scripts/build-labs.mjs` validates and renders them into the existing `public/` artifact after the established allowlist copy. Sources are never deployed.
- The renderer has zero package dependencies because both Codex and production builds must be able to run offline. It uses only Node 24 standard-library modules. If networked, lockfile-backed builds become acceptable later, the upgrade path is `markdown-it` for parsing and Shiki for highlighting, with this validation and URL policy retained as the boundary.
- Pages CMS self-hosting requires PostgreSQL. Its hosted version does not require nCrypt to operate PostgreSQL, but the hosted third party still holds a GitHub App with repository access. It remains rejected for this stage.
- Sveltia CMS is pinned to 5.18.0. The source config and shell are local-first. An auth Worker is a later activation option, not assumed mandatory and not created here.
- Production is a build with no preview flag, no non-main branch variable, and no `LABS_ENV=preview`. It emits only `published`. Any non-main branch build banners and noindexes every visible Labs page and omits the Labs feed and all Labs sitemap URLs. `LABS_PREVIEW=1` additionally renders editorial states and is refused on `main` or with `LABS_ENV=production`. `--expect-published <slug>` is the release/PR status gate.

## Supported source subsets

YAML front matter supports a top-level mapping, JSON-compatible double quotes, YAML single quotes, plain strings, empty optional values, `tags: []`, quoted inline lists, two-space block lists, CRLF/trailing newlines, and a literal `description: |` block. Blank lines and full-line comments are allowed. Anchors, aliases, custom tags, objects, nested mappings, other block scalars, duplicate keys, and unknown fields are rejected.

Markdown supports the qualified subset in `RENDERER-ASSESSMENT.md`: h2–h4, escapes/breaks, emphasis/code/links/autolinks, nested lists, blockquotes/rules, labelled backtick/tilde fences, aligned tables with protected pipes, and standalone images. Reference links, rich list blocks, body h1, h5/h6, unlabelled fences, raw HTML, unsafe URLs, and outbound media fail with file/line information. This is deliberately stricter than CommonMark.

## Build flow

1. `scripts/build-public.sh` recreates `public/` and copies the unchanged explicit allowlist.
2. `scripts/build-labs.mjs` validates every Labs source, even non-published sources.
3. It recreates only `public/labs/`, copies only referenced visible media, copies the admin shell, and writes deterministic HTML and Atom output.
4. Production writes the feed and injects Labs locations into the copied sitemap. Branch/preview builds omit both discovery surfaces; source `sitemap.xml` remains unchanged.

The imported article remains `draft`; see `ARTICLE-IMPORT.md`. Fixture content and media live only under `tests/fixtures/labs/`.

Output writes are path-contained under `public/labs/`. Dates come from content and ordering is explicit; the build never serialises the current time.
