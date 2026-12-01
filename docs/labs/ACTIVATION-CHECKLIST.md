# Labs activation checklist

This is the single source of truth for activation order. No GitHub or Cloudflare action in this checklist has been performed or authorised. Every gate is **NOT DONE / UNVERIFIED** until its evidence is captured. Stop at a failed gate: automatic production deployments must be paused before merging PR #0 or PR #1, and preview protection must be proven before pushing any Labs development branch.

## G0 — Evidence and production snapshot

**Status: NOT DONE / UNVERIFIED**

**Who / where:** repository owner and Cloudflare administrator, using read-only views first: [INFRA-EVIDENCE.md](./INFRA-EVIDENCE.md); Cloudflare **Workers & Pages → `ncrypt-nz`**; GitHub repository **Settings**.

**Exact action:** complete the evidence sheet and take the production snapshot below before changing any setting. Capture:

- **Deployments:** the production deployment id, commit, time, production/preview classification, and a screenshot that shows whether **Rollback** is available. Confirm target `739dde2b-11a6-40bc-b942-d349316775b1` still exists.
- **Settings → Builds → Branch control:** both “Enable automatic production branch deployments” and Preview branches.
- **Settings → Builds:** build command, output directory, root directory, build watch paths, and Node/environment-variable names only.
- **Settings → Variables and Secrets:** names only, separated into Production and Preview. Never capture values.
- **Custom domains**, GitHub **Settings → Pages**, **Settings → Actions → General**, **Settings → Actions → Policies**, and **Policy insights**.

**Expected result:** a timestamped, secret-free record sufficient to detect a deployment or setting change and to identify a rollback target.

**Evidence to capture:** screenshots or copied setting text, probe status/hash output, timestamp, operator, repository/project, and the completed evidence rows.

**Rollback:** this gate is read-only. Remove any evidence that accidentally includes a secret and recapture it safely.

### Fill-in snapshot template

| Item | Before-change value |
| --- | --- |
| Captured at / operator | `[UTC and NZ time]` / `[operator]` |
| Current production deployment id / commit / time | `[id]` / `[commit]` / `[time]` |
| Rollback control visible; target still exists | `[yes/no]` / `[target]` |
| Production auto-deploy setting | `[on/off]` |
| Preview branch setting | `[all/none/custom + patterns]` |
| Build command / output / root / watch paths | `[values]` |
| Production variable names / Preview variable names | `[names only]` / `[names only]` |
| Custom domains | `[hosts and status]` |
| GitHub Pages source / domain / HTTPS | `[values]` |
| Actions General / Policies / Policy insights | `[values and screenshots]` |
| Route probes | `[status, redirect target, first 16 hex of sha256(body)]` |

### Observed read-only baseline — 2026-12-02

The production artifact baseline is immutable deployment `739dde2b-11a6-40bc-b942-d349316775b1`, commit `a789603`, at `https://739dde2b.ncrypt-nz.pages.dev`. It matched `https://ncrypt-nz.pages.dev` for these responses:

| Route | Status | First 16 hex of sha256(response body) |
| --- | ---: | --- |
| `/` | 200 | `452769fa8b8346a3` |
| `/policyproof/` | 200 | `baf69e53dc640c60` |
| `/crossborder/` | 200 | `4d4779774266cdb5` |
| `/crossborder/how-it-works/` | 200 | `70e26a4e5510d742` |
| `/crossborder/security/` | 200 | `79b31dc55a9f523c` |
| `/lithotraq/` | 200 | `d8eb247200f1f297` |
| `/tools/` | 200 | `300d49c2215ff864` |
| `/creatorops/` | 200 | `1014bc063cf05b45` |
| `/robots.txt` | 200 | `e4764de216e52709` |
| `/sitemap.xml` | 200 | `18460756c2888113` (8 URLs; no `/labs/`) |
| `/llm.txt` | 200 | `f8f75f245f78f205` |
| `/lithotraq/llm.txt` | 200 | `8c51b7e43262ae2a` |
| `/assets/site.js` | 200 | `9facde77f6246fe3` |

The `ncrypt.nz` zone rewrites HTML through Cloudflare Email Address Obfuscation: `mailto:` links become `/cdn-cgi/l/email-protection#…` and `email-decode.min.js` is injected. Raw zone hashes therefore differ on pages containing email addresses: `/` was `44ca854686b81edc`; `/policyproof/` was `2a327bccf68e9401` versus the Pages hash `baf69e53dc640c60`. Pages without email addresses matched, including `/tools/`, `/robots.txt`, `/sitemap.xml`, `/llm.txt`, and `/lithotraq/llm.txt`. Compare zone HTML after normalising it with:

```sh
sed -E 's#/cdn-cgi/l/email-protection\#[0-9a-f]+#EMAIL#g; s#<script data-cfasync="false" src="/cdn-cgi/scripts/[^"]*email-decode.min.js"></script>##g'
```

Normalised `/` was `f1d449ac72969d6e`. Record, but do not change, these zone-only behaviours: `/creatorops/` → 301 to `creatorops.nz`; `/404.html` → 308; `/tools/ai-cost-calculator/` → 200 with zone body hash `6844f969ae2cd1b3` (route/Worker); `/labs/` → 404 on both zone and Pages; unknown paths → 404.

### Rollback evidence and procedure

Cloudflare path: **Workers & Pages → `ncrypt-nz` → Deployments → … → Rollback to this deployment**. The intended target is production deployment `739dde2b-11a6-40bc-b942-d349316775b1` (`a789603`). The control applies to production deployments; preview deployments are not valid rollback targets. Cloudflare documents that deployments older than 30 days are deleted except the 100 most recent and the current production deployment. Confirm and record that this target exists before pausing.

Rollback on this Git-integrated project, and its interaction with later pushes, is **UNVERIFIED**. Capture the available control; do not claim it works until an authorised rehearsal demonstrates it.

## G1 — Pause automatic production deployments

**Status: NOT DONE / UNVERIFIED**

**Who / where:** Cloudflare administrator at **Workers & Pages → `ncrypt-nz` → Settings → Builds → Branch control**. In the older UI use **Settings → Builds & deployments → Configure Production deployments**.

**Exact action:** turn OFF **Enable automatic production branch deployments**. Keep the preview setting separate; G2 controls previews. This must be DONE and verified before G4 (merge PR #0) and before G6 (PR #1).

**Expected result:** the next push to `main` produces no Cloudflare deployment. Historical evidence shows that pushes to `main` did deploy: commit `a789603` received the `Cloudflare Pages` check on `2026-10-30T02:32:33Z` for deployment `739dde2b-11a6-40bc-b942-d349316775b1`, and `664ead4` received deployment `9f4e6b2c-2994-43f5-9d72-0ec41ea8d268`. The current setting remains **UNVERIFIED** until inspected.

**Evidence to capture:** before/after Branch control screenshots and the no-op signal from the next `main` push: no new deployment row and no Cloudflare production deployment/check attributable to that push.

**Rollback:** restore the captured prior production-branch setting. Do not resume merely to clear this gate; use G8.

While paused, merges to `main` — including CMS **Publish** — do not go live. Production auto-deploy must be resumed before editors can rely on publish-on-merge; that is a Stage D decision.

## G2 — Protect previews before any Labs branch push

**Status: NOT DONE / UNVERIFIED**

**Who / where:** Cloudflare Pages and Zero Trust administrator in project `ncrypt-nz`; follow [CLOUDFLARE-ACCESS.md](./CLOUDFLARE-ACCESS.md).

**Exact action, in this order:**

1. **Settings → Builds → Branch control → Preview branches:** choose **None**, or **Custom** with only `cms/*`, so `codex/*`, `worktree-*`, and `staging/*` stop building.
2. **Settings → General → Access policy:** enable the Pages Access policy and test hash deployment URLs, branch aliases, and the production alias separately. Do not assume that one result proves another URL class.
3. Signed out, check the old public immutable preview URLs `739dde2b`, `9f4e6b2c`, and `b3b6b366`. Delete old preview deployments if they remain public and are confirmed to be previews.
4. Only after all required preview probes reach Access may any Labs development branch be pushed to GitHub.

**Expected result:** unwanted branch builds are disabled; every retained preview hash URL and tested branch alias reaches the Access login when signed out; `ncrypt-nz.pages.dev` and `ncrypt.nz` remain public.

**Evidence to capture:** Branch control screenshot, Access application/policy without unnecessary identities, signed-out response chain for every URL class, and old-deployment deletion records where applicable.

**Rollback:** restore the captured preview branch selection; disable the Pages Access policy and delete the generated Access application. Re-test production. Do not alter zone WAF, Workers, or routes.

Pushing even the inert PR #0 branch creates a preview deployment today. Its production artifact is harmless, but the push must still follow this gate.

## G3 — Prove the GitHub Actions event-policy capability

**Status: NOT DONE / UNVERIFIED**

**Who / where:** repository owner at GitHub **Settings → Actions → Policies** and **Policy insights**.

**Exact action:** record whether Policies exists for this personal-account repository, all existing applicable policies, and the default-rule status. After explicit approval, create a policy scoped to `.github/workflows/labs-policy.yml` and allowing only `pull_request_target`. Workflow-file targeting syntax is **UNVERIFIED**. Start in **Evaluate**, inspect would-be-blocked runs, then switch the applicable policy to **Active**.

**Expected result:** an active, narrowly applicable policy permits only the trusted workflow event. **Evaluate does not permit execution and does not override GitHub’s default block**; it only reports what would be blocked. G5’s actual run, not the policy page, proves permission.

**Evidence to capture:** page availability, policy scope/configuration/enforcement, Policy insights in Evaluate and Active, and later the G5 run URL/log.

**Rollback:** return the policy to Evaluate or delete it after first removing any required check that depends on it.

If a policy cannot be created or cannot be scoped to one workflow, stop and choose one approved fallback explicitly:

1. Allow `pull_request_target` repository-wide only while this is the sole such workflow; re-evaluate whenever workflows change.
2. Replace it with a trusted `workflow_run` design that reads PR data and writes only a commit status; policy treatment remains **UNVERIFIED** and this requires a separately reviewed implementation.
3. Use an available push ruleset with restricted file paths plus a non-admin editor; availability is **UNVERIFIED** and this is a weaker boundary.
4. Accept `labs-checks` as advisory-only and document the residual risk; this is the weakest option.

## G4 — Merge PR #0: inert bootstrap only

**Status: NOT DONE / UNVERIFIED**

**Who / where:** owner, local reviewed checkout and GitHub PR; G1, G2, and G3 must be complete first.

**Exact action:** create PR #0 from `a789603` containing exactly these five files:

<!-- PR0_FILES_BEGIN -->
```text
.github/workflows/labs-policy.yml
scripts/labs-fetch-pr.mjs
scripts/labs-ci-check.mjs
scripts/build-labs.mjs
scripts/labs-schema.mjs
```
<!-- PR0_FILES_END -->

Reproduce the inertness check locally, substituting the reviewed PR #0 head commit for `<pr0-head>`:

```sh
mkdir -p tests/.tmp-pr0/base tests/.tmp-pr0/with-bootstrap
git archive a789603 | tar -x -C tests/.tmp-pr0/base
git archive a789603 | tar -x -C tests/.tmp-pr0/with-bootstrap
for file in .github/workflows/labs-policy.yml scripts/labs-fetch-pr.mjs scripts/labs-ci-check.mjs scripts/build-labs.mjs scripts/labs-schema.mjs; do
  mkdir -p "tests/.tmp-pr0/with-bootstrap/$(dirname "$file")"
  git show "<pr0-head>:$file" > "tests/.tmp-pr0/with-bootstrap/$file"
done
(cd tests/.tmp-pr0/base && sh scripts/build-public.sh)
(cd tests/.tmp-pr0/with-bootstrap && sh scripts/build-public.sh)
diff -r tests/.tmp-pr0/base/public tests/.tmp-pr0/with-bootstrap/public
find tests/.tmp-pr0/base/public -type f | wc -l
node tests/.tmp-pr0/with-bootstrap/scripts/labs-ci-check.mjs policy --snapshot tests/.tmp-pr0/minimal-snapshot.json
```

The snapshot must conform to schema 1; the repository test `bootstrap-inert.test.mjs` supplies a minimal valid example. The accepted result is an empty `diff -r`, 18 files in each `public/`, a passing policy command, and successful argument rejection from `labs-fetch-pr.mjs` without making a request.

**Expected result:** PR #0 installs the trusted workflow and its complete relative-import closure without changing the production artifact. `labs-policy` cannot judge PR #0 because the workflow is absent from its base. GitHub Pages rebuilds but is irrelevant; Cloudflare does not deploy because G1 is in force. The owner merges PR #0 with no ruleset yet.

**Evidence to capture:** PR file list and merge commit; both build logs, manifests/file count, empty diff, CLI outputs; GitHub Pages run; and the absence of a Cloudflare production deployment.

**Rollback:** before a ruleset requires `labs-policy`, revert PR #0 through a reviewed PR. If the check has become required, remove it from the ruleset first.

## G5 — Demonstrate `labs-policy`, then create the first ruleset

**Status: NOT DONE / UNVERIFIED**

**Who / where:** owner in a throw-away GitHub PR, Actions/Policy insights, then **Settings → Rules → Rulesets**.

**Exact action:** open a throw-away PR after PR #0 is on `main`. Confirm the `labs-policy` run is neither blocked by the public-repository default rule nor skipped, and that its log contains `labs-ci-check: PASS` or `labs-ci-check: FAIL`. Run the tamper and stale-label/re-run exercises in [CI-TRUSTED-POLICY.md](./CI-TRUSTED-POLICY.md). **Do not create required checks until their actual GitHub execution has been demonstrated.** Only after demonstrated execution, create the first ruleset requiring a PR and **`labs-policy` only**. Allow merge commits; keep linear history OFF; leave bypass empty; allow auto-merge; leave “Require branches to be up to date” OFF.

**Expected result:** the trusted base-branch checker demonstrably judges live PR data; direct merge paths are constrained by the first ruleset. `labs-checks` is **not required yet** because its merged-in PR #1 flow has not reported.

**Evidence to capture:** Actions run and log, Policy insights result, tamper/stale-label outcomes, ruleset target/enforcement/required-check source/bypass screenshots, and merge/auto-merge settings.

**Rollback:** disable the ruleset or restore its recorded previous state. Remove `labs-policy` from required checks before deleting or disabling the workflow/policy it needs.

## G6 — Open and hold PR #1

**Status: NOT DONE / UNVERIFIED**

**Who / where:** owner in GitHub after G1–G5.

**Exact action:** open PR #1 for the full Labs branch only after the previous gates. Observe `labs-policy` and `labs-checks`; investigate every failure. Do **not** merge until explicit publication approval.

**Expected result:** `labs-policy` judges PR #1 because it is now on the base; `labs-checks` runs from PR #1. While G1 remains in force a later approved merge deploys nothing, but it still changes `main` and therefore remains approval-gated.

**Evidence to capture:** PR file list/review, both actual check runs and logs, policy verdict, and the written publication approval if it is later given.

**Rollback:** close PR #1 without merging and delete its development branch only when safe. If an unintended merge occurs, keep production paused and use a reviewed revert; do not bypass the ruleset.

## G7 — After publication approval

**Status: NOT DONE / UNVERIFIED**

**Who / where:** repository owner, token owner/publisher, Cloudflare administrator, and GitHub Pages owner.

**Exact action:** after `labs-checks` has actually reported on the merged-in PR #1 flow, add it to the ruleset. Then perform the Sveltia rehearsal on `cms/labs/test` without publishing it, provision the documented fine-grained PAT, retire GitHub Pages using its runbook, and — only after Access has been proven — set Preview environment `LABS_PREVIEW=1` as described in [CLOUDFLARE-ACCESS.md](./CLOUDFLARE-ACCESS.md).

**Expected result:** the ruleset requires both demonstrated checks; CMS branch/label/preview/merge behaviour is recorded; the duplicate GitHub Pages surface is retired; draft preview rendering remains Access-protected.

**Evidence to capture:** updated ruleset, Sveltia branch and labels, protected preview tests, PAT name/scope/owner/expiry without its value, GitHub Pages retirement evidence, and Preview variable name only.

**Rollback:** remove `labs-checks` before disabling its workflow; revoke the PAT; close/delete the rehearsal PR/branch; restore the recorded Pages source if required; unset `LABS_PREVIEW`; use the Access rollback.

## G8 — Resume automatic production deployments

**Status: NOT DONE / UNVERIFIED**

**Who / where:** publication approver and Cloudflare administrator at **Workers & Pages → `ncrypt-nz` → Settings → Builds → Branch control**, with a reviewed local checkout.

**Exact action:** do not turn automatic production branch deployments back on until every check below passes:

1. Deployments shows no unexpected production deployment since the G0 snapshot.
2. `main` tip equals the intended, reviewed commit.
3. Run `sh scripts/build-public.sh` locally at that commit; inspect the file list and run the `public/` allowlist test and `node scripts/labs-ci-check.mjs artifact --public public --content content/labs`.
4. Record explicit publication approval.
5. Confirm rollback target `739dde2b-11a6-40bc-b942-d349316775b1` (or a newly approved target) still exists.
6. Confirm previews remain protected and `LABS_PREVIEW` is absent from Production.
7. Turn automatic production branch deployments on. The first new production deployment must be exactly the intended `main` commit.
8. Run the G0 probes: baseline hashes remain unchanged except intentional paths; verify the intended `/labs/` state; verify `/tools/*`, redirects, 404 behaviour, the production alias, and custom domain remain correct.

**Expected result:** one production deployment of exactly the approved commit, with intentional Labs changes only and all existing route/zone behaviours preserved.

**Evidence to capture:** approval, local build/test/manifest logs, before/after setting, deployment id/commit/status, probe table/diffs, and rollback target.

**Rollback:** turn automatic production deployments off again and use the captured production rollback control only with operator approval. Re-run probes and record the resulting production deployment. Rollback semantics for this Git-integrated project remain **UNVERIFIED** until demonstrated.
