# Stage C3A operator actions

Status: all remote execution is **NOT DONE / UNVERIFIED**. [ACTIVATION-CHECKLIST.md](./ACTIVATION-CHECKLIST.md) is the single source of truth; this table is only a compact index and does not authorise an action.

| Gate | Owner / location | Required outcome before continuing |
| --- | --- | --- |
| G0 | Repository owner + Cloudflare admin; dashboards read-only first | Complete [INFRA-EVIDENCE.md](./INFRA-EVIDENCE.md), production snapshot, baseline probes, and rollback evidence. |
| G1 | Cloudflare → Workers & Pages → `ncrypt-nz` → Settings → Builds → Branch control | Automatic production branch deployments are OFF and verified before either PR #0 or PR #1 is merged. |
| G2 | Cloudflare Branch control, Pages Access, Zero Trust | Preview branches restricted first; hash URLs and aliases protected and tested second; only then may any Labs branch be pushed. |
| G3 | GitHub → Settings → Actions → Policies / Policy insights | Capability recorded; approved narrow policy progresses Evaluate → Active. Evaluate alone does not permit execution. |
| G4 | Local evidence + GitHub PR #0 | Exact inert five-file bootstrap from `a789603`; byte-identical 18-file artifact; owner merge while production is paused. |
| G5 | Throw-away PR + Actions + Rulesets | `labs-policy` actually runs and passes tamper/stale-label exercises; first ruleset requires PR + `labs-policy` only. |
| G6 | GitHub PR #1 | Full branch shows both checks and remains held until explicit publication approval. |
| G7 | GitHub, Cloudflare, publisher | After demonstrated execution, add `labs-checks`; rehearse Sveltia/PAT; retire GitHub Pages; set Preview `LABS_PREVIEW=1` only after Access. |
| G8 | Publication approver + Cloudflare | Resume only after reviewed `main`, local artifact checks, explicit approval, protected previews, rollback target, and clean deployment history. First deployment must be the intended commit. |

Use the gate-specific expected result, evidence, and rollback in the activation checklist. Stop on a production-alias Access prompt, unexpected `/tools/*` result, source-root artifact, bypassable ruleset, unexplained policy failure, secret exposure, or any unapproved production deployment.
