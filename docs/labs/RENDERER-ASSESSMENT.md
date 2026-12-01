# Labs renderer assessment

## Decision

The in-house renderer is acceptable for this publication-candidate import and the current offline build constraint. The real article renders without changing its text. It is not a good long-term general-purpose Markdown implementation. Switch before editors need broader CommonMark/GFM compatibility or before the supported parser surface grows materially again.

`scripts/build-labs.mjs` is approximately 550 lines including validation, rendering, publication modes, SEO, media copying, and output generation. Parser and publisher responsibilities share one file. Qualification tests reduce regression risk, but every additional Markdown construct increases delimiter interaction, security review, and maintenance cost.

## Supported subset

| Source construct | Behaviour |
| --- | --- |
| YAML front matter | Plain, JSON-compatible double quotes, YAML single quotes, empty optional values, `[]`, two-space block lists, CRLF, trailing newline, and `description: |` literal blocks |
| Headings | h2–h4; Unicode IDs are non-empty and duplicate-safe; body h1 and h5/h6 fail |
| Inline | Strong/emphasis, code, CommonMark ASCII punctuation escapes, inline links/images, safe autolinks, Unicode |
| Breaks | Soft break becomes a space; two trailing spaces or trailing backslash becomes `<br>` |
| Lists | `-`, `+`, `*`, ordered starts, mixed ordered/unordered nesting at 2/3/4 spaces or tabs |
| Tables | Alignment rows, escaped pipes, inline-code pipes, labelled horizontal overflow region |
| Fences | Backtick/tilde fences, required first-word language, extra info ignored; known languages highlighted, unknown languages safely escaped |
| Blocks | Paragraphs, blockquotes, horizontal rules, standalone images |
| Links/media | http/https/mailto links; local images restricted to regular allowed-extension files directly inside `content/labs/media`; outbound/traversal/symlink paths fail |

## Explicitly unsupported

- Reference-style links and images fail with `file:line`; they are not reinterpreted.
- Multi-paragraph list items and indented fenced blocks inside list items fail with `file:line`.
- Raw HTML, body h1, h5/h6, unlabelled/unclosed fences, multiline/nested YAML mappings, anchors, aliases, custom YAML tags, and arbitrary block scalars fail.
- Setext headings, footnotes, task-list controls, definition lists, strikethrough, nested blockquotes, and arbitrary CommonMark container combinations are outside the supported contract. Authors must not assume they render.

Unsupported structures encountered by explicit checks fail the build rather than being silently emitted. The fuzz test requires either escaped safe output or a located error. The renderer still cannot prove conformance for every possible delimiter combination, which is the core maintainability limit.

## Switch threshold and recommendation

Switch when any one of these becomes true: editors require reference links, rich list-item blocks, footnotes, or broader GFM; another parser feature needs more than a small isolated change; renderer-specific bug fixes recur across two releases; or the parser/publisher split cannot be kept reviewable in one focused change.

Recommended replacement: pin `markdown-it` with `html: false`, keep the existing front-matter/schema, URL, media, publication, and output containment checks, and use a small pinned Shiki or build-time highlighter integration. Disable linkification unless deliberately specified, validate every emitted link/image through the existing policy, and retain adversarial fixtures.

Supply-chain cost is real: dependency and transitive counts increase, a lockfile becomes mandatory, and Cloudflare’s build must have the packages available. Use exact versions, review provenance and licences, commit the lockfile, run `npm ci --ignore-scripts`, and decide whether the build may use network or must use a reviewed cache. `markdown-it` with `html:false` reduces parser ambiguity but does not replace URL/media validation; syntax highlighting must escape code before adding markup. Until the deployment path and dependency availability are verified, the zero-dependency renderer remains the bounded choice.
