# Labs CI findings — M2 clean-history repair

Date: 2 December 2026

## Root cause

The D2A rehearsal failure was not caused by `GITHUB_REF_NAME` selecting preview mode; `tests/labs/_env.mjs` scrubs build-role variables for the Labs suite. The failing real-article tests built the live `content/labs/` directory and assumed it contained exactly one article. A CMS pull request adds a draft or review article beside the committed published article, so assertions such as `result.articles.length === 1` and `result.articles[0]` became dependent on unrelated editorial content.

The clean repository exposed a second issue: two tests probed legacy commits that were deliberately not imported. Skipping when those objects were missing hid dead coverage rather than proving a current property.

## Changes

- Added a test helper that copies `sandbox-windows-games-linux.md` and only media referenced by that article into an isolated temporary content directory.
- Rewrote the real published-article, temporary status-copy, typography, and optional preview-export tests to use that isolated content.
- Added a live-like CMS tree test containing the published article, a draft with a valid uploaded PNG cover, and a review article. It checks the complete production artifact and its discovery files.
- Added a test proving that an external `https://` cover on a draft still rejects the entire production build.
- Replaced the routing suite's fixed ten-URL assertion with an exact comparison between generated published Labs article directories and Labs article URLs in the generated sitemap. Duplicate URLs, the Labs landing route, and static-file resolution remain checked.
- Kept the fixture test that builds the same production tree twice and compares byte manifests, preserving production reproducibility coverage.
- Made CLI tests capture the real child process through file-backed stdout/stderr. This accommodates the managed local sandbox without substituting an in-process mock or relaxing expected exit status/output.
- Did not change `scripts/build-labs.mjs`, publication policy, security design, or the deployed smoke-test hashes.

## Removed or rewritten tests and justification

- Rewritten: `article-import.test.mjs` published-article test. It retains all source-fidelity, metadata, safe-rendering, feed, sitemap, CLI and expected-publication assertions, but its source directory contains only the subject article and its referenced media.
- Rewritten: `article-import.test.mjs` draft/review/unpublished copies. Each status now starts from the isolated committed article. Production privacy, artifact guard, CLI refusal, preview banner, noindex, and state-label assertions are unchanged.
- Rewritten: `typography.test.mjs` and `export-preview.test.mjs`. They still render the committed article, but unrelated CMS entries can no longer alter the case.
- Rewritten: `test_routing.py` generated-sitemap count. A fixed count was not a publication assertion; exact sitemap-to-generated-route equality is stronger for any number of published articles.
- Restored after independent audit: the first three `bootstrap-inert.test.mjs` tests (file list equals activation checklist; policy scripts' relative-import closure stays inside the five trusted files; the five-file tree runs policy standalone and rejects bad fetch arguments). The import-closure check is a live trust property of the trusted policy scripts, not history. Removed: only the fourth test (byte-identical build of unreachable legacy commit `a789603`); the double-build reproducibility test covers the continuing property.
- Removed: the `ci-check.test.mjs` “committed D1 comparison” against unreachable `3cef8d5`. It recorded a completed direct release. The security-relevant rejection of unlabelled or non-CMS publication remains covered by fixture-backed policy tests and by “real-article publication gate authorises only the labelled CMS publication path”.
- Rewritten: CLI child-process assertions in `build-role.test.mjs`, `ci-fetch.test.mjs`, and `ci-policy.test.mjs` only changed output transport. They still invoke the actual CLI and assert the same exit codes and messages.

## Assertions preserved and added

- Only `status: published` articles render in production.
- Draft, review and unpublished slugs, distinctive titles, routes and referenced media do not appear anywhere in `public/`.
- The artifact guard passes clean output and still detects draft leaks, discovery leaks, preview markers, secrets, forbidden paths/files, symlinks and missing required files.
- Feed and sitemap discovery include the published article and exclude all non-published articles.
- The committed article retains source-word fidelity, safe Markdown rendering, canonical/Open Graph/article metadata, JSON-LD, heading/table/code behaviour, reading time, feed date and sitemap `lastmod` checks.
- A CMS-local `/labs/media/<name>` cover is accepted but is not copied when referenced only by a draft.
- An external cover URL is rejected even when the article is a draft.
- CMS branch/path restrictions, publication labels and state checks, fork/developer rejection, media publication gating, stale-event handling and fail-closed input validation remain exercised.
- Two production builds of the same fixture tree remain byte-identical.

## Validation record

Validation commands and observed counts are recorded after the final M2 run; no remote GitHub, Cloudflare or deployment action is claimed by this document.
