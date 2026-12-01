# Repository migration (2 December 2026)

This repository (`Abpor/ncrypt.nz`) was created with a single clean initial commit whose tree is byte-identical to production source commit `a494071` (the tree deployed to Cloudflare Pages deployment `90c0a386-6cde-4c51-97ba-2b275030aef5`). The previous repository, which held the original history, was made private and renamed; no history, pull requests, branches, tags or Actions artifacts were imported.

## Known limitations

- **Deployed CMS configuration is stale.** The live `/labs/admin/config.yml` still names the previous repository in `backend.repo`. Do not write content through the live CMS until a build containing the corrected `backend.repo: Abpor/ncrypt.nz` (see the config-port branch) is deployed.
- **Cloudflare Pages Git integration** still references the previous repository's ID. Production deploys remain manual (`wrangler pages deploy public --project-name ncrypt-nz --branch main --commit-hash <sha>`). A separately approved migration is needed to connect this repository.
- **GitHub Pages is disabled** here and must stay disabled; the root `CNAME` file is kept because removal needs a separate review (the `ncrypt.co.nz` domain is redirected by Cloudflare, not GitHub Pages).
- Domain references to `ncrypt.co.nz` in documentation refer to the DNS/redirect domain, not the repository.
- Branch protection / rulesets are not yet configured on this repository.
