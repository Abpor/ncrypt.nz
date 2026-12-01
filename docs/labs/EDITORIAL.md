# Editorial workflow

## Lifecycle

1. `draft`: working content. It is validated but omitted from production.
2. `review`: ready for editorial/technical review. It remains omitted from production.
3. `published`: eligible for the article page, index, feed, sitemap, related links, and referenced media copy after merge.
4. `unpublished`: withdrawn while retaining Git history. There is no dedicated CMS unpublish action; edit `status` to `unpublished` through review.

Only reviewed merges to `main` publish. Dates use `YYYY-MM-DD`; `updated` is set only for meaningful revisions and cannot precede `date`. Descriptions are factual summaries of at most 180 characters. Use meaningful image alt text, restrained categories, and no more than eight valid tags.

Sveltia's PR label and the front-matter status are independent gates. The editor must set `status: published` before clicking Publish; Publish merges the PR but does not rewrite front matter. A draft merged to `main` remains safely omitted, and `--expect-published <slug>` should be the named release check. Use `status: unpublished` through a new reviewed PR to withdraw an article; do not delete it.

Any detected non-`main` branch automatically enters branch-build mode: every visible Labs page gets the preview banner and `noindex`, while the feed and all Labs sitemap URLs are omitted. `LABS_PREVIEW=1` additionally exposes draft/review/unpublished entries and is refused on `main` or in `LABS_ENV=production`. A preview is not confidential: source branches in this public repository remain readable.

For a single trusted editor, GitHub personal-access-token sign-in needs no OAuth Worker. Use a fine-grained token limited to this repository with Contents and Pull requests read/write, or a classic `repo` token, and require repository Write access. OAuth is a separate deployment choice that does require a GitHub App/client and authenticator. Follow the dashboard evidence and activation gates in [OPERATOR-CHECKLIST.md](./OPERATOR-CHECKLIST.md).
