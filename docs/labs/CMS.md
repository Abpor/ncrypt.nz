# Sveltia CMS operations

The committed `/labs/admin/` route is a pinned Sveltia 5.18.0 editor shell. Bundle-verification notes below that name 5.0.3 were not re-verified for 5.18.0. It has no embedded token or secret. The build remains authoritative: CMS validation is guidance, while schema, content safety, link/media checks, and publication status are enforced offline.

See the [D2A CMS audit](./D2A-CMS-AUDIT.md) for the 2026-12-02 findings and the corrected `output.omit_empty_optional_fields` location.

## Verified and unverified behaviour

| Item | Status | Operational meaning | Reference |
| --- | --- | --- | --- |
| Editorial workflow uses PR labels `sveltia-cms/draft`, `/pending_review`, `/pending_publish` | Verified from official docs, 2026-11-29 | Label state is not front matter and does not make an article render | <https://sveltiacms.app/en/docs/workflows/editorial> |
| Publish merges the PR; front matter is not rewritten | Verified | Set `status: published` before Publish or the merged article is omitted | <https://sveltiacms.app/en/docs/workflows/editorial> |
| Dedicated unpublish action | Not available | Edit status to `unpublished` in a new PR; do not delete | <https://sveltiacms.app/en/docs/workflows/editorial> |
| `{{slug}}` means slugified title; a slug field uses `{{fields.slug}}` | Verified | Config uses `slug: "{{fields.slug}}"` and `identifier_field: title` | <https://sveltiacms.app/en/docs/configuration> |
| PAT sign-in works without an OAuth Worker | Verified | Fine-grained token needs Contents and Pull requests read/write; classic needs `repo`; editor needs Write role | <https://sveltiacms.app/en/docs/authentication/github> |
| OAuth sign-in | Verified options | Requires a GitHub App/OAuth client through Sveltia CMS Authenticator or Sveltia CMS Additions `auth_type: additions`; a Worker is optional, not mandatory | <https://sveltiacms.app/en/docs/authentication/github> |
| YAML output and explicit `output.yaml` keys | Verified | Config fixes quote-none, two-space indentation, indented sequences, literal blocks, and omits empty optional fields | <https://sveltiacms.app/en/docs/configuration> |
| `preview_path` and `show_preview_links` | Verified | Entry UI can link to branch-deploy previews | <https://sveltiacms.app/en/docs/configuration> |
| `backend.branch`, `preview_context`, `cms_label_prefix`, and `squash_merges` options | Verified from the pinned 5.0.3 bundle, 2026-12-02; live behaviour UNVERIFIED | Config pins `branch: main` and `preview_context: Cloudflare Pages`; label/merge defaults remain explicit operational assumptions until rehearsed | Pinned bundle schema/implementation |
| Markdown/RichText serialisation details | Undocumented | Qualification fixtures are the compatibility gate | — |
| GitHub auto-merge/approval | Repository-dependent | Auto-merge needs repository settings; CMS cannot approve its own PR | GitHub settings |

For one trusted editor, a PAT is the smallest activation path and requires no Worker. Store it only in the editor’s credential system; never in this repository, config, screenshots, logs, or Cloudflare variables. For multiple editors, configure the approved OAuth option, restrict its GitHub App to this repository and minimum permissions, and keep its client secret only in the authenticator service. Branch protection remains the publication authority.

## Preview context, branch and merge defaults

Sveltia 5.0.3 looks for deployment/status/check contexts matching `/(deploy|preview|build)/i`; `backend.preview_context` overrides that context selection. This repository sets `preview_context: Cloudflare Pages`. A `Cloudflare Pages` check run carries both a hash deployment URL and a branch-alias URL. Which one Sveltia uses is **UNVERIFIED** and must be captured in the protected `cms/labs/test` rehearsal; test that exact link signed out rather than assuming Access coverage.

The pinned bundle also verifies that the `backend.branch` option exists. Merge is a merge commit by default; `backend.squash_merges: true` is the opt-in and is deliberately unset here, so merge commits must stay allowed and linear history must stay off. The default `cms_label_prefix` is `sveltia-cms/`; if the config ever overrides it, the value must stay synchronised with `LABS_LABEL_PREFIX` in both workflows. These are bundle-verified on 2026-12-02, but live GitHub/Sveltia behaviour remains **UNVERIFIED**.

`media_folder` writes to `content/labs/media`; `public_folder` yields `/labs/media` URLs. `delete: false` preserves history. Slug equals the explicit field and filename. The status hint explains the independent renderer gate. Confirm pinned-editor date-only serialisation before activation.

## Activation test

In a disposable entry verify sign-in, filename/slug, YAML shape, image upload/alt, Draft → Review → Pending publish labels, preview link, setting status to `published`, Publish/merge, production route/feed/sitemap, update `lastmod`, and status-based unpublish. Never test deletion on real content.

## Recommended corrections before activation

- Follow [ACTIVATION-CHECKLIST.md](./ACTIVATION-CHECKLIST.md) for the production pause, preview protection, bootstrap, and Pages retirement order.
- Protect `main` only after actual check execution is demonstrated: first require `labs-policy`, then add `labs-checks` after its merged-in flow reports.
- Decide PAT versus OAuth; document editor accounts, owner, expiry and revocation.
- Protect preview hosts with Access before pushing a Labs branch; test hash URLs and branch aliases separately. `noindex` is not confidentiality.
- Verify Sveltia 5.0.3 dates, branch/local backend, preview links, labels, and YAML in a scratch PR.
