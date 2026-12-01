# D2A CMS audit

Audit date: 2026-12-02. Sveltia CMS remains pinned at 5.0.3 with its committed SRI hash. This audit records what was observed without performing a credentialed CMS write.

## Verified

- <https://ncrypt.nz/labs/admin/> loaded in headless Chromium. The Sveltia 5.0.3 bundle's SRI matched `sha384-ClP/ghDk7neSgL1qoZLiFf9Bxy24cvfZCdBQXkRLIze2L9C/kU4cETbaYOlKj5O7`, `config.yml` parsed, and the sign-in screen showed **Sign In with GitHub** and **Sign In Using Access Token**. OAuth is unusable without a configured `base_url`; the PAT path needs no code change.
- The console reported Sveltia 5.1.0 as available and warned that top-level `omit_empty_optional_fields` was ignored. The version remains pinned; the option is now correctly at `output.omit_empty_optional_fields`. Third-party requests went to unpkg.com, cdn.jsdelivr.net, www.githubstatus.com, and Cloudflare analytics.
- The former repository (audited before the clean-repository migration, which replaced it with this one) used default branch `main`, with no rulesets or branch protection. Merge commits and squash merges were enabled; auto-merge and automatic branch deletion were disabled. This repository starts with only `main`; check its settings and add a ruleset before real CMS use.
- Cloudflare production auto-deploys are off and preview deployment mode is `none`, as verified through the Cloudflare API earlier on the audit date. A real CMS write must still confirm that `cms/*` pushes do not build.
- The collection uses `content/labs`, Markdown with YAML front matter, `slug: "{{fields.slug}}"`, `create: true`, and `delete: false`. Its fields match the allowed keys in `scripts/labs-schema.mjs`—title, slug, description, date, updated, author, category, tags, status, cover_image, and cover_alt—plus body. Existing article front matter maps to these fields.
- Editorial-workflow branches use `cms/labs/<slug>`, matching `CMS_BRANCH` in `scripts/labs-ci-check.mjs`. The `sveltia-cms` label prefix matches `LABS_LABEL_PREFIX` in `labs-policy.yml`.
- `labs-policy` (`pull_request_target`) exists on `main`, but no ruleset makes it required; its operational behaviour must not be assumed. `labs-checks` is likewise not enforced.

## Unverified (needs real GitHub credentials)

These checks require a user-supplied fine-grained PAT and explicit approval for a disposable test write:

- PAT sign-in persistence and loading the published article in the entry list.
- Markdown round-trip and front-matter serialisation, including `YYYY-MM-DD` dates and omission of empty optional keys after this fix.
- Media upload to `content/labs/media` with `/labs/media` URLs.
- PR and label creation.
- Confirmation that a `cms/*` push causes no Cloudflare deployment.
- Confirmation that editing a published article opens a branch and PR instead of writing to `main`, as `editorial_workflow` is expected to do.

## Rehearsal token recommendation

Do not create or store a token in this repository. Use a fine-grained PAT owned by `Abpor`, limited to `Abpor/ncrypt.nz`, with Contents read/write, Pull requests read/write, and implicit Metadata read-only. Do not grant Workflows, Actions, Administration, Secrets, Pages, or Webhooks. Use a seven-day expiry for rehearsal and no more than 30 days operationally.

Because `main` has no branch protection, a Contents-write token can push directly to it. Auto-deploys being off prevents that push from reaching production, but it would still change the repository. A separately approved `main` ruleset requiring PRs is the blocker before real use.

## Remaining steps to reliable publishing

1. Rehearse with the PAT on `cms/labs/<test>` without merging.
2. Add a `main` ruleset requiring PRs and `labs-checks`, then require `labs-policy` only after proving it operational.
3. Choose PAT or OAuth. OAuth needs a GitHub App and authentication endpoint; that infrastructure is not implemented.
4. Keep the manual `wrangler pages deploy` step after merge while production auto-deploys remain off.
5. Enable and restrict preview deployments to `cms/*` if CMS preview links are wanted; preview mode is currently `none`.
6. Consider Sveltia 5.1.0 with a new SRI only after the rehearsal.

## Media upload and external URLs

The rehearsal PR first saved `cover_image: https://picsum.photos/...` (typed into the image widget's URL option; nothing was uploaded). `scripts/build-labs.mjs` `resolveImage` accepts only files directly under `content/labs/media` (`/labs/media/<file>` or a bare name), so an external cover URL fails the whole Labs build, drafts included, and made `labs-checks` fail. `cover_image` therefore sets `choose_url: false` (supported in Sveltia 5.0.3, default true), so the CMS offers only upload and the media library; a test fails if any image widget omits it.

Upload path: global `media_folder: content/labs/media` and `public_folder: /labs/media`, so a file is committed as `content/labs/media/<name>` on the editorial branch (same commit as the Markdown) and referenced as `/labs/media/<name>`. The markdown body widget's image insertion is not covered by `choose_url`; a body image with an external URL would still be rejected by the builder. Real upload behaviour is unverified until the rehearsal re-test.
