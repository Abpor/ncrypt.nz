# Labs CI and publishing controls

Activation order is controlled by [ACTIVATION-CHECKLIST.md](./ACTIVATION-CHECKLIST.md). No GitHub check is required until its actual execution is demonstrated: the first ruleset requires only `labs-policy`; `labs-checks` is added after its merged-in PR #1 flow reports.

## Verification status (read this first)

| Area | Status |
| --- | --- |
| Rules R1–R7, build roles, live-state handling, API snapshot fetcher, workflow lint | **VERIFIED locally** (Node 24, scrubbed environments, fake GitHub API). See `tests/labs/` — `node --test tests/labs/index.js`. |
| Behaviour on real GitHub Actions runners (event delivery, event-policy permission, check selection, re-run semantics, auto-merge) | **UNVERIFIED** — no workflow has run on GitHub yet. Since 2026-12-02 the public-repository default blocks `pull_request_target` unless an active applicable event policy permits it; Evaluate does not permit execution. |
| Behaviour on Cloudflare Pages builds (build command, Node version, `CF_PAGES*` variables) | **UNVERIFIED** — only the documented variable names are simulated. |
| Node 22 runtime | **UNVERIFIED** — code was statically checked for APIs newer than Node 20; the suite was only executed on Node 24, which is why the workflows pin Node 24. |

Two workflows implement the gates:

| Workflow / required check | Trigger | Runs PR code? | Purpose |
| --- | --- | --- | --- |
| `labs-policy` (`.github/workflows/labs-policy.yml`) | `pull_request_target` | **No** — default-branch scripts only; PR read as API data | Authoritative publication policy: R1–R5, branch/base/gate-file guards. See [CI-TRUSTED-POLICY.md](./CI-TRUSTED-POLICY.md). |
| `labs-checks` (`.github/workflows/labs-checks.yml`) | `pull_request` | Yes, with a read-only token and no secrets | Tests, production-shaped build, artifact guard (R7), content validation (R6), live-state re-check, `--expect-published`. |

## Rules, finding codes and editor fixes

| Rule | Finding code and message | Fix |
| --- | --- | --- |
| R1 | `PUBLICATION_NOT_AUTHORISED`: “head branch must be `cms/labs/<slug>` in the base repository” | Use a same-repository CMS branch whose slug exactly matches the article. Fork branches are not CMS branches. |
| R2 | `CMS_UNRELATED_CHANGE` | A CMS pull request may change only `content/labs/<slug>.md` and direct image files (`content/labs/media/<file>`); no other file, article, deletion of the article, symlink, submodule, executable bit, traversal or non-NFC path. This includes the workflows and gate scripts. |
| R3 | `PUBLICATION_NOT_AUTHORISED`: “Live-affecting … not authorised: <failed conditions>” | On the matching CMS branch change one article, have `sveltia-cms/pending_publish`, no `draft`/`pending_review` label, and a ready (non-draft) PR. Publishing, editing a published article, unpublishing, deleting and changing media used by a published article are all live-affecting. |
| R4 | `APPROVED_BUT_NOT_PUBLISHED` | Ready was selected but `status` is not `published`: set Status = published in the PR. A deliberate `published → unpublished` withdrawal is exempt. |
| R5 | `PUBLISH_LABEL_WITHOUT_ARTICLE` | `pending_publish` is meaningless without a changed article; remove it. |
| R6 | `CONTENT_INVALID` | The production build of the head content failed (front matter, media, links, unsafe markup). Fix and push. (`labs-checks` only.) |
| R7 | `ARTIFACT_*` | The artifact built by `scripts/build-public.sh` contains something forbidden or lacks something required. (`labs-checks` only.) |
| — | `CMS_BRANCH_INVALID` | Same-repo branch in the `cms/` namespace that is not `cms/labs/<lowercase-kebab-slug>`; Sveltia generates `cms/<collection>/<slug>` and the slug comes from `{{fields.slug}}`. |
| — | `BASE_BRANCH_UNSUPPORTED` | The PR does not target `main`. |
| — | `STALE_EVENT` / `PR_NOT_OPEN` / `INPUT_INVALID` | The run replays an old event, the PR is closed, or required data could not be trusted. A newer run (or a fresh run after fixing the input) decides. Do not “re-run” to get green. |
| — | `GATE_FILES_CHANGED` (warning) | A developer PR changes gate code/config: the maintainer must review it deliberately. |
| — | `WORKFLOW_CHANGED` (warning) | A developer PR adds, modifies or deletes a file under `.github/workflows/`. Review it deliberately: branch rulesets match required checks by job name. |
| — | `WORKFLOW_NOT_REVIEWED` | A developer PR adds or modifies a workflow other than `labs-policy.yml` / `labs-checks.yml`. Add it to the trusted list in `scripts/labs-ci-check.mjs` in a prior, separately reviewed PR. |
| — | `WORKFLOW_GATE_REMOVED` | A PR deletes (or renames away) `labs-policy.yml` or `labs-checks.yml`. |
| — | `WORKFLOW_PERMISSIONS` | A changed reviewed workflow lacks the top-level read-only block (`contents: read`, `pull-requests: read`), or grants anything else (any `write`, `read-all`/`write-all`, extra scopes such as `checks`/`statuses`/`id-token`, inline or job-level overrides). |
| — | `WORKFLOW_SECRETS` | A changed reviewed workflow references `secrets` or a deployment `environment`. |
| — | `WORKFLOW_TRIGGER` | A changed reviewed workflow has any trigger other than its own (`labs-policy.yml`: `pull_request_target`; `labs-checks.yml`: `pull_request`), or an unreadable `on:` block. |
| — | `WORKFLOW_PR_CODE_EXECUTION` | `labs-policy.yml` checks out a `ref`/`repository`/`path`, references a PR head, uses another `working-directory`, or runs anything but its two reviewed node commands or two reviewed actions. |
| — | `WORKFLOW_UNREVIEWED_ACTION` / `WORKFLOW_EXPRESSION` | An action that is not a SHA-pinned `actions/checkout` or `actions/setup-node`, an expression other than `github.event.pull_request.number` / `github.token`, or any expression inside a `run` command. |
| — | `WORKFLOW_CHECK_FORGERY` | A changed reviewed workflow references the Checks or Statuses API (`check-runs`, `/statuses`, `gh api`, `github-script`). |
| — | `WORKFLOW_OBFUSCATED_NAME` | A changed reviewed workflow uses escapes, line-ending backslashes, quoted keys, anchors or flow mappings that could spell a job name indirectly. Keep plain block YAML. |
| — | `WORKFLOW_CHECK_NAME_COLLISION` / `WORKFLOW_DYNAMIC_JOB_NAME` | A changed reviewed workflow mentions the other reviewed workflow's check name, or builds a job name from an expression, so it could satisfy a required check it does not own. |
| — | `WORKFLOW_UNREADABLE` | A changed reviewed workflow could not be read (missing, null, over 200 kB), so fail closed. |
| R2 | `CMS_UNRELATED_CHANGE` on a workflow path | CMS PRs may never add, modify or delete anything under `.github/workflows/`. |

Every finding is emitted as JSON plus a sanitised GitHub annotation. Any error exits 1.

## The build-role trap (fixed) — Actions is not Cloudflare

GitHub sets `GITHUB_REF_NAME=<n>/merge` on `pull_request` runs. The build treats any non-`main` branch variable as a **preview** (noindex, banner, no feed, no Labs sitemap URLs) so that a Cloudflare preview deployment can never be indexed. Left alone, `sh scripts/build-public.sh` in CI therefore produced a preview-shaped artifact that failed the artifact guard and the routing test. The build role is now explicit (`resolveBuildRole` in `scripts/build-labs.mjs`):

* `production` — local builds and Cloudflare production (`CF_PAGES_BRANCH=main`).
* `preview` — everything else, including **GitHub Actions without an explicit role** (safe default).
* `ci-production` — `LABS_BUILD_ROLE=ci-production`, valid only when `GITHUB_ACTIONS=true` and **never** when `CF_PAGES`/`CF_PAGES_BRANCH` is present, never together with `LABS_PREVIEW=1` or `LABS_ENV=preview`. It produces a production-shaped artifact for validation only; nothing deploys from Actions.

`labs-checks.yml` sets the role **job-wide**, because `tests/test_routing.py` rebuilds `public/` itself with the inherited environment (a first local simulation of the workflow failed exactly there: the routing test overwrote the correct artifact with a preview-shaped one). The Labs tests scrub all of these variables first (`tests/labs/_env.mjs`) and `tests/labs/build-role.test.mjs` exercises realistic GitHub PR, GitHub push, Cloudflare production and Cloudflare preview environments, in-process and through the CLI.

## Freshness: what is and is not guaranteed

* Both workflows re-read the pull request through the API at job time with the read-only token (`scripts/labs-fetch-pr.mjs`). `labs-policy` evaluates only that live data. `labs-checks` additionally compares the live head SHA with the commit it checked out (`STALE_EVENT`) and uses the live labels/draft flag, so **re-running an old job cannot validate against stale labels or a superseded commit**.
* Label, push, draft/ready and edit events all trigger both workflows; concurrency cancels superseded runs per PR.
* **Residual race (cannot be removed):** a check result describes the instant it ran. A label removed or a commit pushed after a green run is judged by the *next* run; between the change and that run finishing, a merge request that GitHub already considers allowed could land. Required-check evaluation uses the latest check run for the commit — this is **UNVERIFIED** until observed on GitHub — and auto-merge/“Publish” timing is outside our control. The gates also cannot stop someone with write access from adding the label (labels are not authentication).
* “Require branches to be up to date” is deliberately off (see [BRANCH-PROTECTION.md](./BRANCH-PROTECTION.md)), so the merged result is checked at the time of the run, not at the instant of the merge.

## Threat model and security review

* `labs-checks` runs PR code with a read-only token, no secrets, no cache and no deployment. It is **advisory against a hostile PR author** because the PR may edit its own workflow and checker. It is the right place for builds and tests, and it fails closed on honest mistakes.
* `labs-policy` is the **trusted** gate: GitHub runs `pull_request_target` workflows from the default branch, so a PR cannot change the code that judges it. It never checks out or executes PR content, treats API data and file contents as untrusted, uses a read-only token and no secrets, and only runs two scripts from the default branch. The workflow lint test pins this (no `ref`/`repository` on checkout, only two `run` commands, no build/install, one token use).
* Hardening that applies to both: actions pinned to commit SHAs; `persist-credentials: false`; no `${{ }}` inside `run:`; PR number validated numeric; repository/PR values never reach a shell unquoted; the fetcher sends the token only to `https://api.github.com` and has no `--api-root` option; annotations are sanitised.
* Residual risks: (1) a **compromised administrator** or anyone who can merge a change to the workflows/gate scripts defeats the policy — such PRs raise `GATE_FILES_CHANGED` and must be reviewed by a human; (2) compromised write credentials can create branches and labels but cannot merge past a correctly configured ruleset, and a CMS-branch PR is limited by R2; (3) pinned third-party actions still execute; (4) the files API exposes no executable bit, so the trusted gate cannot see mode-only changes (the git-based `labs-checks` can); (5) GitHub’s required-check, ruleset-bypass and auto-merge semantics are remote controls that remain **UNVERIFIED**.
* The gate is advisory until a ruleset requires it and a pull request. After G5 the first ruleset requires `labs-policy` only; after the merged-in `labs-checks` flow has actually reported, G7 adds `labs-checks`. Direct pushes and administrator bypass remain unprotected until the applicable enforced no-bypass ruleset is demonstrated.

## Local reproduction

```sh
node --test tests/labs/index.js                       # full Labs suite (explicit entry point works on every Node major)
LABS_BUILD_ROLE=ci-production GITHUB_ACTIONS=true sh scripts/build-public.sh   # what the workflow builds
python3 -m unittest tests/test_routing.py
node scripts/labs-ci-check.mjs artifact --public public --content content/labs
node scripts/labs-ci-check.mjs pr --event /path/to/pull_request.json --live-pr /path/to/live.json --repo .
node scripts/labs-ci-check.mjs policy --snapshot /path/to/snapshot.json
```

The artifact guard inspects the `public/` directory produced by `scripts/build-public.sh`. Cloudflare’s real build command and output directory are **UNVERIFIED**; if they differ, this guard proves nothing about the deployed artifact.

Remote-only checks: Actions event-policy permission (proved by an actual run, not a policy page); GitHub event shape and label delivery; required-check selection and “latest run wins”; cancellation and auto-merge races; ruleset bypass; first-time-contributor approval; whether the trusted workflow runs for fork PRs as expected; Cloudflare build invocation, preview/production routing and Access coverage.
