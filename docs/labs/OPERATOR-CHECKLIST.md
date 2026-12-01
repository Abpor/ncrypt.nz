# Labs activation operator checklist

[ACTIVATION-CHECKLIST.md](./ACTIVATION-CHECKLIST.md) is the single source of truth for G0–G8 order. [OPERATOR-ACTIONS-C2.md](./OPERATOR-ACTIONS-C2.md) is only its compact index. Collect [INFRA-EVIDENCE.md](./INFRA-EVIDENCE.md) and use the dedicated branch-protection, Access, token and Pages-retirement runbooks. All dashboard actions are NOT DONE / UNVERIFIED until evidence is attached.

Use dashboard read-only screens first. Capture no API token, secret value, PAT, client secret, cookie, recovery code, or private key. Redact account addresses unless evidence needs them.

## GitHub repository

- **Settings → Pages:** record Source (branch/folder or GitHub Actions), custom domain, and Enforce HTTPS. Screenshot must show repository, source, domain and HTTPS. Repo-root or `/docs` publication is unacceptable for this allowlist design; prefer a reviewed `public/` artifact or disable the duplicate surface.
- **Settings → Branches** and/or **Settings → Rules → Rulesets:** after demonstrated execution, first require PRs plus `labs-policy`; add `labs-checks` only after its merged-in flow reports. Use zero approvals for the approved single-publisher model, no bypass, merge commits allowed and linear history OFF. Screenshot target, enforcement, check names and bypass roles.
- **Settings → Actions → General**, **Actions → Policies**, and **Policy insights:** record allowed actions, workflow permissions, fork-PR approvals, page/policy availability, default event rule and enforcement. Evaluate mode does not permit `pull_request_target` execution.
- **Settings → Collaborators and teams / Manage access:** confirm only intended editors have Write or higher; record role counts.
- **Settings → Applications / Installed GitHub Apps**, organisation App inventory, and editor token inventory: record name, repository scope, permissions, owner, expiry/review and revocation owner. Never show token values.
- On a Labs PR verify branch `cms/labs/<slug>`, editorial label, required checks, and approval policy.

## Cloudflare Workers & Pages

- **Workers & Pages → project `ncrypt-nz` → Settings → Builds & deployments:** record Git-integrated versus Direct Upload, production branch, build command, output directory, root directory, preview branch controls and build watch paths. Expected build is `sh scripts/build-public.sh`, output `public`; confirm it. Screenshot project and every field.
- **Settings → Variables and Secrets:** record names only, separately for Production and Preview. Never set `LABS_PREVIEW` in Production; set it in Preview only after Access is proven.
- **Custom domains:** record production hostnames, certificate/HTTPS and which deployment owns `ncrypt.nz`/`ncrypt.co.nz`.
- **Deployments / branch previews:** protect previews before pushing any Labs branch. Test hash URL, branch alias and production alias separately, signed out and with an unlisted account.
- **Zero Trust → Access → Applications:** confirm preview hostname coverage and intended-editor allow policy; ensure production is not accidentally covered. Capture hostname, action and identity scope, not unnecessary identities.
- **Security → WAF → Custom rules** (or **Rules → WAF custom rules**): inspect 403 rules for `/tests`, `/CNAME`, and source paths. Capture expression, action, enabled state and zone. WAF is defence in depth; source must be absent from the artifact.
- **Workers & Pages → Workers → Routes** / zone **Workers Routes:** inspect `/tools/*` and every wildcard matching `/labs/*`. Record worker, route, zone and environment; confirm nothing intercepts Labs unexpectedly.

## Acceptance evidence

- Run all three validation commands and retain secret-free logs.
- Open the local export: landing, real draft top, code/table section, and about 390×844 mobile. Confirm banner/noindex, one H1, keyboard focus, contrast, scroll regions and no page overflow.
- After approved activation verify route canonical, index, feed and sitemap; verify draft slug/title/body are absent from the whole production artifact.

## Recommended corrections before activation

Resolve Pages source ambiguity; protect `main`; select/document PAT or OAuth ownership; protect or accept public previews; confirm Cloudflare builds/routes; reproduce Sveltia in a scratch PR. Each needs evidence and an owner before remote editing is enabled.
