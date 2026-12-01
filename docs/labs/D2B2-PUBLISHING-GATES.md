# D2B.2: publishing-gate hardening, ruleset design and test plan

Status: PROPOSAL. No ruleset is active. Nothing here has been applied to GitHub.

## 1. Required checks and the name-spoofing risk

Both workflows attach their check run to the **PR head SHA** (verified on canary PR #2: run `head_sha`, job `head_sha` and Checks API all `bcc3e80`; nothing on the test-merge or base commit). A branch ruleset reads required checks on that SHA, so `labs-policy` (event `pull_request_target`) can satisfy a required check.

Required checks are matched by **job name** (plus an optional app id). GitHub's docs say duplicate names across workflows give "ambiguous" results, and the Actions app id (15368) is the same for every workflow in the repository. A PR-controlled workflow can therefore emit a check called `labs-policy`. Mitigation, all in trusted base-branch code (`scripts/labs-ci-check.mjs`, `scripts/labs-fetch-pr.mjs`; `labs-policy.yml` is unchanged):

- CMS PRs cannot touch any path under `.github/workflows/` (add, modify, delete, rename), case-insensitively.
- Developer PRs get a prominent `WORKFLOW_CHANGED` warning for any workflow change.
- A developer PR may not add or modify any workflow other than `labs-policy.yml` and `labs-checks.yml` (`WORKFLOW_NOT_REVIEWED`). Adding a workflow takes a prior, separately reviewed change to the list.
- The reviewed workflows may not be deleted or renamed away (`WORKFLOW_GATE_REMOVED`).
- A changed reviewed workflow is read from the PR head as data and rejected if it mentions the other reviewed check name outside comments, or builds a job name from an expression (`WORKFLOW_CHECK_NAME_COLLISION`, `WORKFLOW_DYNAMIC_JOB_NAME`). Whitespace, quotes and backslashes are stripped before the name test, and escapes, line-ending backslashes, quoted keys, anchors and flow mappings are refused outright (`WORKFLOW_OBFUSCATED_NAME`) because the reviewed files use plain block YAML. If it cannot be read, fail closed (`WORKFLOW_UNREADABLE`). Residual risk: this is a text scan, not a YAML parser; the maintainer review that `WORKFLOW_CHANGED` demands is the final control.

The trust model is unchanged: `labs-policy` still runs only base-branch code, has read-only permissions and no secrets, and never executes PR code. Workflow text is fetched through the API and scanned, never run. This is defence in depth, not a proof: the final control is a human merging, and production needs a manual deploy.

## 2. Label state is not bound to the commit

A label change does not change the head SHA, so a check that succeeded while `pending_publish` was set stays attached to the SHA until the next run is created. Facts that bound the risk:

- `labs-policy` and `labs-checks` re-run on `labeled`, `unlabeled`, `edited`, `ready_for_review` and `converted_to_draft`, and re-read live PR state at job time (`STALE_EVENT` for replays).
- GitHub only evaluates the latest check suite, so once the new run exists the old success no longer counts. The unprotected window is the delay between the label change and run creation; measure it (D2B.1 canary).
- Sveltia: Publish is available at every stage; it marks a draft PR ready first (which triggers new runs) and merges. If a required check is still running, GitHub answers 405 and Sveltia leaves the entry unmerged ([Sveltia issue 1094](https://github.com/sveltia/sveltia-cms/issues/1094)), which fails closed.
- According to Sveltia's docs, in the editorial workflow Publish merges the PR without relabelling it (only the preview workflow relabels first). A Publish from Draft or In Review would then carry `status: published` without the Ready label, and `labs-policy` should fail with `PUBLICATION_NOT_AUTHORISED`. This is untested against the pinned Sveltia version; case 11 of the test plan covers it.
- Merging to `main` publishes nothing: Cloudflare automatic deployments are off, and production changes only by a manual `wrangler pages deploy`.

Recommended approval mechanism (smallest secure adjustment, no code change): keep the existing two gates (`status: published` in committed front matter, evaluated against the head SHA, plus the `pending_publish` label), make `labs-policy` and `labs-checks` required, and add one release-time control: before each manual deploy, build from the exact `main` commit and compare the set of published slugs with the slugs the owner approved (`node scripts/build-labs.mjs --expect-published <slug>` for each approved slug, and diff the artifact against the previous production build). A stale-label merge can then reach `main` at worst, never production.

If a hard SHA-bound approval is wanted later, use a GitHub review approval (dismissed on new commits) by a second identity. Sveltia 0.251+ approves the PR when the entry is marked Ready, but it does so as the token's user, who is the PR author, and GitHub does not allow approving your own PR. That route needs a second maintainer or a separate CMS bot account and is out of scope while the repository has a sole maintainer.

## 3. Ruleset (proposal, not created)

GitHub's `evaluate` enforcement is Enterprise-only, so a free user-owned repository cannot dry-run it. Stage it with an **active** ruleset on a throwaway base branch first.

Stage A, scratch target (no effect on `main`):

```json
POST /repos/Abpor/ncrypt.nz/rulesets
{"name":"D2B scratch: PR + publication gates","target":"branch","enforcement":"active",
 "conditions":{"ref_name":{"include":["refs/heads/ruleset-test/**"],"exclude":[]}},
 "bypass_actors":[],
 "rules":[
  {"type":"pull_request","parameters":{"required_approving_review_count":0,"dismiss_stale_reviews_on_push":false,"require_code_owner_review":false,"require_last_push_approval":false,"required_review_thread_resolution":false,"allowed_merge_methods":["merge","squash"]}},
  {"type":"required_status_checks","parameters":{"strict_required_status_checks_policy":false,"do_not_enforce_on_create":false,"required_status_checks":[{"context":"labs-policy","integration_id":15368},{"context":"labs-checks","integration_id":15368}]}},
  {"type":"non_fast_forward"},{"type":"deletion"}]}
```

Stage B, after Stage A passes: the same body with `"include":["~DEFAULT_BRANCH"]` and `"name":"main: PR + publication gates"`.

Notes: zero approvals keeps a sole maintainer unblocked while still forcing every change through a PR; no bypass actors, because a repository administrator can edit or disable a ruleset at any time and a bypass would weaken the gate; `strict` is off so concurrent CMS PRs do not each need an update-branch step; required reviewers (teams) do not exist on user-owned repositories, and code-owner review would deadlock a sole maintainer.

### Disable or correct a blocking ruleset

```sh
gh api repos/Abpor/ncrypt.nz/rulesets                                  # find the id
gh api -X PUT repos/Abpor/ncrypt.nz/rulesets/<id> -f enforcement=disabled
# or fix: PUT the corrected full body; or delete: gh api -X DELETE repos/Abpor/ncrypt.nz/rulesets/<id>
```

Web UI: Settings, Rules, Rulesets, choose the ruleset, set Enforcement to Disabled. Re-enable after the cause is fixed. Record every disable in the incident notes.

## 4. Active-enforcement test plan

Run Stage A first (base branch `ruleset-test/base` created from `main`; all PRs target it; delete after).

Positive:
1. Docs-only PR from a developer branch: both checks pass, merge allowed through the PR.
2. CMS-style PR `cms/labs/rs-ok` with a draft article: both checks pass, merge allowed.
3. Draft, In Review and Ready label transitions on a CMS PR: merge allowed only when both checks are green at that moment.

Negative:
4. Direct push to `ruleset-test/base`: rejected.
5. Force push and branch deletion: rejected.
6. `status: published` without `pending_publish`: `labs-policy` fails, merge blocked.
7. `pending_publish` without `status: published`: `labs-policy` fails (`APPROVED_BUT_NOT_PUBLISHED`), merge blocked.
8. Merge attempt while a check is still running (add then remove a label and merge at once): GitHub refuses (405); confirm the entry is not merged.
9. PR that adds a workflow or gives `labs-checks.yml` a `labs-policy` job: policy error, merge blocked.
10. Make `labs-checks` fail (media gate with a synthetic bad image): merge blocked.

11. Sveltia (real editor, narrow new PAT, scratch base only): Publish from Draft, from In Review and from Ready; confirm what Sveltia reports on 405, and whether marking Ready fails when it tries to approve its own PR.

Pass only if every negative case blocks and every positive case merges without a bypass. Then apply Stage B and repeat cases 1, 4 and 6 on `main`.
