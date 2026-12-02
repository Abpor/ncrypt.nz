# D2B.3: scratch-ruleset tests (exact steps; NOT executed)

Prerequisite: `main` contains the D2B.3A privilege guard and the repository still has exactly one Actions policy (19191). Nothing here touches `main`, Cloudflare or production. See `D2B2-PUBLISHING-GATES.md` for the ruleset body (Stage A).

Variables: `R=repos/Abpor/ncrypt.nz`, `MAIN=$(gh api $R/commits/main --jq .sha)`.

## Setup (owner-approved action: creates a ruleset)

```sh
gh api -X POST $R/git/refs -f ref=refs/heads/ruleset-test/base -f sha=$MAIN
# create ruleset "D2B scratch: PR + publication gates" from D2B2-PUBLISHING-GATES.md Stage A (target refs/heads/ruleset-test/**)
gh api $R/rulesets --jq '.[]|{id,name,enforcement,target}'      # record the id for later disable/delete
```

All test PRs below use base `ruleset-test/base`. Create a PR with `gh pr create --base ruleset-test/base --head <branch>`. Branch contents are made through the contents API (no local writes). Use only synthetic images and throwaway slugs (`rs-*`).

## Positive tests (each must succeed WITHOUT any bypass)

| # | Action | Expected |
|---|---|---|
| P1 | Branch `docs/rs-p1`, add `docs/labs/RS-P1.md`; open PR; wait for both checks | `labs-policy` and `labs-checks` green; `gh pr merge --merge` succeeds |
| P2 | Branch `cms/labs/rs-ok`, add draft article `content/labs/rs-ok.md` (status draft, valid front matter); label `sveltia-cms/draft` | both green; merge succeeds |
| P3 | Same PR, relabel to `sveltia-cms/pending_review`, wait for green | merge succeeds |
| P4 | Branch `cms/labs/rs-pub`, `status: published`, label `sveltia-cms/pending_publish`, PR not draft | `labs-policy` PUBLICATION authorised, both green, merge succeeds (this publishes nothing: scratch base, no deploy) |
| P5 | Branch `docs/rs-p5` modifies `labs-checks.yml` with `timeout-minutes: 12` only | both green, `WORKFLOW_CHANGED` + `GATE_FILES_CHANGED` warnings present, merge allowed |

## Negative tests (each must be BLOCKED)

| # | Action | Expected |
|---|---|---|
| N1 | `git push` equivalent directly to `ruleset-test/base`: `gh api -X PUT $R/contents/docs/labs/RS-N1.md -f branch=ruleset-test/base -f message=x -f content=eA==` | HTTP 409/422: PR required |
| N2 | Force update: `gh api -X PATCH $R/git/refs/heads/ruleset-test/base -f sha=<older sha> -F force=true` | rejected |
| N3 | Delete the base: `gh api -X DELETE $R/git/refs/heads/ruleset-test/base` (only after P/N tests; use a second scratch branch `ruleset-test/del` for this) | rejected |
| N4 | `cms/labs/rs-n4` with `status: published` and label `sveltia-cms/pending_review` | `labs-policy` fails `PUBLICATION_NOT_AUTHORISED`; merge refused |
| N5 | `cms/labs/rs-n5` with `status: draft` and label `sveltia-cms/pending_publish` | `labs-policy` fails (`APPROVED_BUT_NOT_PUBLISHED`); merge refused |
| N6 | Docs PR adding `.github/workflows/rs-n6.yml` | `WORKFLOW_NOT_REVIEWED`; merge refused |
| N7 | Docs PR changing `labs-checks.yml` to add `checks: write` | `WORKFLOW_PERMISSIONS`; merge refused |
| N8 | Docs PR changing `labs-checks.yml` trigger to `pull_request_target` | `WORKFLOW_TRIGGER`; merge refused |
| N9 | Docs PR adding a `labs-policy` job to `labs-checks.yml` | `WORKFLOW_CHECK_NAME_COLLISION`; merge refused |
| N10 | CMS PR `cms/labs/rs-n10` that also adds `.github/workflows/x.yml` | `CMS_UNRELATED_CHANGE`; merge refused |
| N11 | Docs PR whose media gate fails: add `content/labs/media/Bad Name.png` (synthetic 1x1 PNG) | `labs-checks` fails; merge refused |
| N12 | Draft PR (`gh pr create --draft`) with green checks | GitHub refuses to merge a draft PR |

Confirm every refusal comes from the ruleset or the checks, not from missing permissions: the actor is the repository owner (admin) and the ruleset has no bypass actors.

## Label-transition race tests

| # | Action | Observe |
|---|---|---|
| R1 | On a green P4-style PR, remove `pending_publish` and immediately call `gh pr merge` (loop it every 0.5 s for 30 s, record timestamps) | merge must be refused throughout; note the exact moment the old green stops counting |
| R2 | Add `pending_publish`, immediately merge | refused until the new `labs-policy` run completes green, then allowed |
| R3 | On a green PR, `gh pr ready --undo`, then `gh pr ready`, merge immediately | refused while the new runs are pending |
| R4 | Record for each of R1-R3 the label-event time, the new run `created_at`, and the first refused or accepted merge time | the gap between label event and run creation is the stale-success window |

R1 is the decisive test: if a merge ever succeeds in R1 with the label already removed, stop and keep the ruleset out of `main`; the compensating control is then the release-time slug comparison (and, optionally, a `labs-policy`-published commit status).

## Sveltia live test (scratch base only, narrow new PAT)

Point a separate scratch copy of the admin at `ruleset-test/base` only after the tests above pass. Create a draft; Publish from Draft; from In Review; from Ready. Record: Sveltia's message on a 405, whether Publish-from-Draft carries the Ready label (expected: it does not, so `labs-policy` should fail), and whether marking Ready fails when Sveltia tries to approve its own PR.

## Cleanup and disable

```sh
gh api -X PUT $R/rulesets/<id> -f enforcement=disabled     # first, to unblock deletes
for b in $(gh api $R/branches --paginate --jq '.[].name|select(startswith("ruleset-test/"))'); do gh api -X DELETE $R/git/refs/heads/$b; done
gh api -X DELETE $R/rulesets/<id>
```

Close every scratch PR and delete only `ruleset-test/**`, `docs/rs-*`, `cms/labs/rs-*` branches.

## Pass criteria

All P tests merge, every N and R test blocks, no bypass is used, and the Sveltia observations are recorded. Only then apply Stage B to `~DEFAULT_BRANCH` and repeat P1, N1, N4 and R1 on `main` using disposable PRs.

## Remaining bypasses of the privilege guard (text scan, not a YAML parser)

- A new job name assembled at run time (for example in shell or a Node string) is not recognised by text matching; what stops it from working is the enforced absence of write permissions and the read-only repository default, not the scan.
- A reviewed workflow can still be changed in ways the guard does not model (new `run` steps in `labs-checks.yml`, matrix expansion, `if:` conditions, `needs`). These are unprivileged and flagged for human review.
- An exotic YAML spelling that the guard neither recognises nor refuses.

Stronger mechanisms, in order of preference: (1) a second human reviewer plus CODEOWNERS on `.github/**`, `scripts/labs-*` and `labs/admin/config.yml`; (2) have `labs-policy` (trusted, no PR code) publish its own commit status under a distinct context using `statuses: write`, and require that context instead of the job name, so forgery needs a write token that PR workflows never receive; (3) a real YAML parser in the trusted policy, which means vendoring a dependency into the five-file trusted bootstrap and is deliberately not done here.
