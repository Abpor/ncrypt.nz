# Labs editorial workflow

Status: Sveltia 5.0.3 bundle semantics and local gates **VERIFIED 2026-12-02**. Live CMS behaviour, GitHub event policy/rulesets and production dashboard settings remain **UNVERIFIED**. Activation must follow [ACTIVATION-CHECKLIST.md](./ACTIVATION-CHECKLIST.md).

## State machine

`Draft (draft PR + draft label) → Review (pending_review) → Ready (pending_publish + status: published) → required checks green → Publish (= merge) → [only when auto-deploy is resumed] Cloudflare main build → production static output`

Sveltia does not rewrite front matter when Publish merges the PR. The editor **must set `status: published` in the same PR before Publish**. If required checks are running, Sveltia may request auto-merge. Merge commits must remain allowed; `squash_merges` is not enabled. There is no CMS unpublish action and `delete: false`; withdrawal is a CMS PR changing status to `unpublished`. During G1, Publish changes `main` but does not deploy production.

## Label × status × branch matrix

| Branch/repository | PR/label | Head status | Outcome |
| --- | --- | --- | --- |
| Same repo `cms/labs/<same-slug>` | draft PR or `draft` label | non-published | Valid hidden work; preview only when configured |
| Same repo CMS | `pending_review` | draft/review | Valid review; not live |
| Same repo CMS | `pending_publish`, ready PR, no draft/review label | `published` | Authorised; R4 emits expected slug; merge may publish |
| Same repo CMS | `pending_publish` | draft/review | `APPROVED_BUT_NOT_PUBLISHED` |
| Same repo CMS | no Ready, draft/review PR, or review label | `published` | `PUBLICATION_NOT_AUTHORISED` |
| Same repo CMS | Ready | published → `unpublished` | Authorised withdrawal; no `--expect-published` argument |
| Same repo CMS | no Ready | published → unpublished | `PUBLICATION_NOT_AUTHORISED` |
| Same repo CMS | any | deleted published article | R2 and/or R3 fail; use status unpublished |
| Wrong slug, fork, developer branch | any label | live-affecting | `PUBLICATION_NOT_AUTHORISED`; a label cannot turn it into a CMS PR |
| Any non-CMS branch | no Ready | draft/review-only change | Valid developer content validation; cannot affect production |
| Any branch | Ready but no article | `PUBLISH_LABEL_WITHOUT_ARTICLE` |

## Order of operations in Sveltia (avoids a red-check deadlock)

1. **Draft:** work in the draft PR. If `status: published` is saved while the PR is still a draft, `labs-policy` is **expected to be red** (“pull request is still a draft” / `draft` label) — nothing can merge, nothing is lost.
2. **Review:** check the protected preview. Keep the article’s front matter at `status: draft` (or `review`) until you are done.
3. **Set `status: published`** and save the entry (new commit, new runs).
4. **Move the card to Ready** (`pending_publish`; PR ready for review). After full activation, wait for **both** `labs-checks` and `labs-policy` to be green. If Ready was chosen while `status` was still draft you get `APPROVED_BUT_NOT_PUBLISHED`: fix the status; the `labeled`/`synchronize` event starts a new run.
5. **Publish** (= merge). If a check is still running Sveltia asks for auto-merge; it only merges when the required checks pass.

Whether re-saving a Ready card resets its label back to Draft is **UNVERIFIED** (not documented by Sveltia); if it does, step 4 must be repeated after every save, and the gate will correctly fail until it is.

| Symptom | Meaning | Fix |
| --- | --- | --- |
| `PUBLICATION_NOT_AUTHORISED` … `pending_publish label is missing` | Published status but not Ready | Move the card to Ready. |
| … `pull request is still a draft` / `draft label is still present` | Ready lost, or PR converted back to draft | Mark ready for review; Ready again. |
| `APPROVED_BUT_NOT_PUBLISHED` | Ready but status not `published` | Set Status = published. |
| `CMS_UNRELATED_CHANGE` | CMS PR touches another file or article | Remove the extra change (never edit workflows or scripts from the CMS). |
| `CMS_BRANCH_INVALID` | Unusual branch name in the `cms/` namespace | Recreate the entry from Sveltia; slug must be lowercase kebab-case. |
| `STALE_EVENT` | A job replayed an old event | Ignore it; the run for the newest commit decides. Do not re-run old jobs to “get green”. |
| `CONTENT_INVALID` | Production build of the PR content failed | Fix front matter/media/links. |

## Single-publisher procedure

No reviewer approval is required. The ruleset requires the `labs-checks` and `labs-policy` statuses only, with zero approvals. Create/save in Sveltia, inspect the protected preview, move to Review, check claims/privacy/links/image rights/alt text/mobile/metadata, then change Status to published and select Ready/Publish. Merge only after CI is green. Verify the article URL, listing, feed and sitemap on the main deployment.

Corrections to published work use the same CMS branch and Ready path. Unpublish by setting `status: unpublished` on `cms/labs/<slug>`, adding Ready and merging after CI. Roll back ordinary code with a reviewed revert PR, but a non-CMS revert that touches published content intentionally fails R3. For a publication emergency, manually create a CMS-style `cms/labs/<slug>` branch PR and use the normal Ready gate; do not add a bypass flag or weaken CI.

Draft source and public-repository branches remain readable on GitHub. Cloudflare Access protects preview HTTP endpoints, not Git history.
