# Stage C3A infrastructure evidence sheet

Status: facts explicitly marked **VERIFIED** were observed read-only on **2026-12-02**. Dashboard fields and actions are **NOT DONE / UNVERIFIED** until timestamped evidence is attached. Never capture secret values. Use the snapshot and probe template in [ACTIVATION-CHECKLIST.md](./ACTIVATION-CHECKLIST.md).

| Field | Dashboard path / evidence to provide | Current evidence | Decision depending on it |
| --- | --- | --- | --- |
| Pages integration/project | Cloudflare Workers & Pages → `ncrypt-nz` → Overview | VERIFIED: Git-integrated; branch previews exist | Deployment sequencing |
| Current production deployment id | Deployments list + production marker + commit + rollback menu | VERIFIED read-only baseline: `739dde2b-11a6-40bc-b942-d349316775b1`, commit `a789603`; current dashboard state and rollback availability UNVERIFIED | Snapshot and rollback target |
| Observed Cloudflare check runs | GitHub commit checks/deployment summaries | VERIFIED: `a789603` → `739dde2b-11a6-40bc-b942-d349316775b1` at `2026-10-30T02:32:33Z`; `664ead4` → `9f4e6b2c-2994-43f5-9d72-0ec41ea8d268` | Evidence that `main` pushes produced deployments; current setting still UNVERIFIED |
| Build command | Settings → Builds; screenshot/text | UNVERIFIED; expected `sh scripts/build-public.sh` | Artifact guard covers deployed tree |
| Output directory / root / watch paths | Settings → Builds | UNVERIFIED; expected `public` / repository root / record actual paths | Prevent source-root publication |
| Branch control: production auto-deploy | Settings → Builds → Branch control | Historical deploys observed; current toggle UNVERIFIED | Must be OFF before PR #0 or PR #1 merge |
| Branch control: Preview branches | Same page | VERIFIED previews exist; exact current rule UNVERIFIED | Restrict before any Labs branch push |
| Production variable names | Settings → Variables and Secrets → Production (names only) | UNVERIFIED | Ensure `LABS_PREVIEW` is never Production |
| Preview-environment variable names | Settings → Variables and Secrets → Preview (names only) | UNVERIFIED | Add `LABS_PREVIEW` only after Access proof |
| Node version/name source | Builds and Variables and Secrets (name only) | UNVERIFIED; Actions use Node 24 | Reproducibility |
| Pages preview exposure | Signed-out hash and alias probes | VERIFIED currently public, `noindex` only | Access gate |
| Access applications/policies | Settings → General → Access policy; Zero Trust → Access → Applications | UNVERIFIED | Protect hashes; separately test aliases; keep production public |
| Alias behaviour | Deployment/check evidence | VERIFIED slash → dash; long-name truncation and Sveltia mapping UNVERIFIED | Preview link rehearsal |
| GitHub Actions General | GitHub Settings → Actions → General | UNVERIFIED | Token/workflow authority |
| Actions Policies and Policy insights | GitHub Settings → Actions → Policies; Policy insights | Page availability, current/default policies, targeting syntax, Evaluate/Active effect all UNVERIFIED | Whether `labs-policy` can execute |
| GitHub Pages source | GitHub Settings → Pages + Actions history | VERIFIED indirectly: `pages-build-deployment`, root of `main`; dashboard UNVERIFIED | Safe retirement |
| Branch protection/rulesets | GitHub Settings → Rules / Branches | VERIFIED read-only: none observed; current state UNVERIFIED | First `labs-policy`-only ruleset, then both checks |
| Merge methods / auto-merge | GitHub Settings → General | UNVERIFIED | Merge commits allowed; linear history OFF; Sveltia operation |
| Custom domains | Cloudflare project → Custom domains | HTTP behaviour VERIFIED; dashboard ownership/status UNVERIFIED | Keep production public |
| Redirects | Cloudflare redirect inventory | VERIFIED HTTP: `ncrypt.co.nz` 301 → `ncrypt.nz`; config UNVERIFIED | Preserve canonical behaviour |
| Workers routes | Zone/project Workers Routes | VERIFIED HTTP: `/tools/ai-cost-calculator/` differs from Pages; exact config UNVERIFIED | Avoid breaking tools |
| WAF/custom rules | Security → WAF → Custom rules | VERIFIED HTTP: `/tests` and `/CNAME` return 403; expressions UNVERIFIED | Preserve defence in depth |
| DNS | Cloudflare DNS read-only/export | VERIFIED A/AAAA/NS/TXT evidence in retirement runbook | Keep GitHub challenge TXT; prove origin path |

For each record include UTC and NZ timestamp, operator, account/project/repository, setting value, and the decision it closes. Redact emails unless identity scope is necessary; never include cookies, PATs, API tokens, client secrets, recovery codes, or environment-variable values.
