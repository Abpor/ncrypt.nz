# Trusted publication policy (`labs-policy`)

Status: design and local behaviour are **VERIFIED** by the Labs tests. GitHub execution, Actions event-policy capability, ruleset behaviour, and every bootstrap action are **NOT DONE / UNVERIFIED**. Follow [ACTIVATION-CHECKLIST.md](./ACTIVATION-CHECKLIST.md); it is authoritative for order.

## Why a second, trusted workflow

A normal `pull_request` workflow runs the pull request’s copy of its workflow and checker. A stolen editor token could edit that checker. `labs-policy` instead runs the default-branch `scripts/labs-fetch-pr.mjs` and `scripts/labs-ci-check.mjs` through `pull_request_target`, treats PR data and article text as untrusted API input, and never checks out or executes PR code.

The workflow has read-only `contents` and `pull-requests` permissions, no secrets, no cache/artifacts/downloads, pinned actions, one API token use, and exactly two script commands. It decides R1–R5 plus `CMS_BRANCH_INVALID`, `BASE_BRANCH_UNSUPPORTED`, and the `GATE_FILES_CHANGED` warning. Build/render checks R6/R7 stay in unprivileged `labs-checks`.

API limitations remain: executable-bit-only changes are invisible; directory/file listings are capped; malformed or oversized input fails closed. The merge base comes from the compare API.

## Bootstrap sequence

Do not improvise this sequence. In particular, do not merge the full Labs branch before its explicit publication approval.

1. G0–G3: snapshot production, pause production deployments, protect previews before any Labs branch push, and establish an active applicable Actions event policy.
2. G4: merge PR #0, whose exact five-file list and byte-identical build check are pinned in the activation checklist and `bootstrap-inert.test.mjs`. `pull_request_target` reads workflows from the base, so `labs-policy` is absent and **cannot judge PR #0**.
3. G5: open a throw-away PR and prove `labs-policy` actually executes. A policy in **Evaluate** does not permit execution or override GitHub’s default block; only an active applicable policy can permit the event. The policy page alone is not evidence.
4. After the actual run, create the first ruleset: require a PR and **`labs-policy` only**. Do not require a check before its GitHub execution is demonstrated.
5. G6: open PR #1 for the full branch after G1–G5. Because PR #0 is on the base, `labs-policy` **does judge PR #1**; `labs-checks` also runs from the PR. Hold PR #1 until explicit publication approval.
6. G7: only after `labs-checks` has reported on the merged-in PR #1 flow, add it to the ruleset. Then continue with the protected Sveltia rehearsal and other approved activation work.

Automatic production deployments must remain paused through PR #0 and PR #1 handling. While paused, a merge changes `main` but does not go live; G8 separately controls resumption.

## Remote demonstration and tamper exercises

On the G5 throw-away PR, capture a run that is neither default-rule-blocked nor skipped. Its log must show `labs-ci-check: PASS` or `labs-ci-check: FAIL`.

Then use a disposable `cms/labs/test` PR and never merge it:

1. Set a test article to `published` without `sveltia-cms/pending_publish`: expect `PUBLICATION_NOT_AUTHORISED`.
2. Add `pending_publish` while status is `draft`: expect `APPROVED_BUT_NOT_PUBLISHED`.
3. Edit the PR copy of `scripts/labs-ci-check.mjs` to always pass: trusted `labs-policy` must still fail using the base copy and report `CMS_UNRELATED_CHANGE`.
4. Remove a label, then use **Re-run jobs** on an older green run: the result must reflect the live labels, not the replayed event.
5. Close the PR and delete the branch after evidence is retained.

Do not create required checks until their actual GitHub execution has been demonstrated. A failing or blocked run proves that the capability is not ready; stop rather than weakening the workflow.

## Changes and rollback

After bootstrap, changes to workflows or gate scripts take effect only after merge. `GATE_FILES_CHANGED` makes them visible for human review, while the default-branch policy remains authoritative for the PR being judged.

If `labs-policy` must be removed, remove it from the ruleset first, then revert the workflow through a reviewed PR and disable/delete its Actions policy as approved. Never leave a required check pointing at a workflow that cannot run.
