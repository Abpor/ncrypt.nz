# Sveltia CMS token

Status: least-privilege design **VERIFIED 2026-12-02**; token creation and browser persistence test **UNVERIFIED**. No OAuth Worker or GitHub App is planned now.

Create a fine-grained PAT at GitHub with resource owner **Abpor**, repository access **Only select repositories → Abpor/ncrypt.co.nz**, and repository permissions **Contents: Read and write**, **Pull requests: Read and write**, plus implicit **Metadata: Read-only**. Do not grant Workflows, Actions, Administration, Secrets, Pages or Webhooks. Use 30-day expiry (never more than 90 days) and put a renewal/revocation reminder on the operator calendar.

Store the token only in a password manager. In a dedicated browser profile, use Sveltia **Sign In with Token**. The token persists in browser storage: never use shared machines, and sign out/revoke after a lost device. Never place it in Git, `.env` files, screenshots, issues, chat logs or CI.

Blast radius: theft can read/write content, create branches and open PRs only in this repository. It cannot merge through an enforced no-bypass main ruleset without `labs-checks`; the CMS path guard limits `cms/*` PRs. The token may still push arbitrary other branches and trigger Cloudflare previews. Keep `main` protected and consider restricting branch-creation patterns after observing Sveltia’s behavior.

Revocation: **GitHub → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Revoke**. Review Security log/audit events, close unexpected PRs, delete unexpected branches through an approved operator action, rotate the token, and inspect Cloudflare deployments/previews for unexpected branches. Record timestamps and findings, never token values.
