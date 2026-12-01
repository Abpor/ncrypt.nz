# Preview protection

Branch previews are editorial workspaces, not public releases. Before enabling them, create a Cloudflare Access application covering the project's `*.pages.dev` preview host and an allow policy limited to named editor email addresses. Keep the production custom domain outside this preview policy.

Any non-`main` value in `CF_PAGES_BRANCH`, `GITHUB_REF_NAME`, `BRANCH`, or `HEAD_BRANCH` automatically selects branch-build mode. Published articles remain visible for review, but every Labs page receives the preview banner and `noindex`, and the Labs feed and sitemap URLs are omitted. Set `LABS_PREVIEW=1` only when that branch also needs draft/review/unpublished entries. Never set it for the production environment or `main`; the build has an independent refusal gate for `CF_PAGES_BRANCH=main`, `GITHUB_REF_NAME=main`, and `LABS_ENV=production`.

Preview HTML supplies a visible `PREVIEW – not published` banner and `noindex`. A later deployment change should also emit `X-Robots-Tag: noindex, nofollow` through a preview-only `_headers` file. `_headers` is not in the current build allowlist, so it was not added here. Access control, not `noindex`, provides confidentiality. Do not enable publicly reachable previews without explicit approval.

Confirm Access policy enforcement in a signed-out browser and with an unlisted account. Confirm the production host remains reachable and that preview URLs do not enter the generated sitemap or Atom feed.

Record the result using the screens and screenshot guidance in [OPERATOR-CHECKLIST.md](./OPERATOR-CHECKLIST.md).
