# Main ruleset and Actions permissions

Status: desired configuration is documented; repository settings and live enforcement are **NOT DONE / UNVERIFIED**. Follow G5 and G7 in [ACTIVATION-CHECKLIST.md](./ACTIVATION-CHECKLIST.md). Never require a check until an actual GitHub run has demonstrated it.

## First ruleset — after G5 only

1. After PR #0 is merged and an actual throw-away PR proves `labs-policy` executes, open **Settings → Rules → Rulesets → New branch ruleset** and target `main`.
2. Enable **Restrict deletions**, **Block force pushes**, and **Require a pull request before merging**. Use zero required approvals for the approved single-publisher model.
3. Require status check **`labs-policy` only**, with source GitHub Actions. `labs-checks` is not required yet.
4. Leave **Require branches to be up to date** OFF.
5. Leave the bypass list empty. Do not add the CMS token’s account; prefer a separate non-admin editor with Write role and explicitly test administrator behaviour.

## Merge and Actions settings

At **Settings → General**, allow auto-merge; merge commits must stay allowed. Sveltia CMS 5.0.3 merges with a merge commit by default; `backend.squash_merges` is an opt-in and is not enabled here. **Require linear history must stay OFF.** Confirm this on a throw-away CMS PR before relying on live behaviour.

At **Settings → Actions → General → Workflow permissions**, select read repository contents, leave “Allow GitHub Actions to create and approve pull requests” OFF, and record first-time-contributor approval settings. The separate `pull_request_target` event policy is controlled by G3.

## Second required check — after G7 evidence

PR #1 runs `labs-checks` from its branch, but the check becomes required only after its merged-in flow has actually reported on GitHub. Then edit the ruleset to require both:

- `labs-policy` — trusted default-branch publication policy;
- `labs-checks` — unprivileged build, tests, content validation, and artifact guard.

Keep merge commits allowed, linear history OFF, auto-merge allowed, “Require branches to be up to date” OFF, and no bypass.

## Acceptance evidence

- Direct push to `main` with the editor PAT is rejected.
- Before G7, a PR cannot merge without successful `labs-policy`; after G7 it cannot merge without successful `labs-policy` and `labs-checks`.
- A failing/running check keeps CMS Publish pending; merge uses a merge commit in the rehearsal.
- Removing Ready triggers a new policy result; replaying an old run reads live labels.
- Tampering with the PR checker does not change the trusted verdict.
- Administrator/bypass behaviour matches the empty-bypass design.

Capture target, enforcement, check names/app sources, bypass list, merge methods, auto-merge, linear-history setting, and Actions settings. An optional push ruleset restricting gate-file paths is **UNVERIFIED** for this repository and does not replace the trusted check.
