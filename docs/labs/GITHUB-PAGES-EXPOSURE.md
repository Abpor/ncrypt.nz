# GitHub Pages exposure

## Orchestrator-verified findings — 2026-11-29

repo has a built-in `pages-build-deployment` workflow that succeeded on `main` (last run 2026-10-30, run 40992258286, jobs build+deploy) ⇒ **GitHub Pages is enabled**; its source (branch root vs /docs vs Actions) could NOT be read (`gh api` blocked) so BLOCKED. Repo-root `CNAME` = `ncrypt.co.nz`. `https://abpor.github.io/ncrypt.co.nz/<path>` returns 301 → `http://ncrypt.co.nz/<path>`; `ncrypt.co.nz` then 301s and ends on a Cloudflare-served response (200 for `/`, 404 for `/scripts/build-public.sh`, 403 for `/tests/test_routing.py` and `/CNAME` — 403 suggests a Cloudflare rule rather than a missing file, unconfirmed). `https://ncrypt.nz/{scripts/build-public.sh,.gitignore,public/index.html}` → 404; `/tests/test_routing.py` and `/CNAME` → 403. Conclusion: repo-root exposure not demonstrated on ncrypt.nz but NOT ruled out for the `github.io`/`ncrypt.co.nz` origin (the 403s may be masking a repo-root origin). Whether GH Pages and Cloudflare Pages publish independent versions: UNKNOWN.

## Exact manual checks

1. Settings→Pages (source, custom domain, enforce HTTPS).
2. `gh api repos/Abpor/ncrypt.co.nz/pages`.
3. `curl -sI` of origin hosts with `--resolve`/`github.io` for `/tests/`, `/scripts/`, `/CNAME`, `/.git/`.
4. Cloudflare dashboard Pages project source/branch/build cmd/output dir.
5. Cloudflare WAF custom rules matching those 403s.

Recommendation: switch GH Pages source to "GitHub Actions" with `public/` artifact or disable Pages (requires approval; do not change now).

The exact dashboard screens, safe screenshot fields, and activation decision record are in [OPERATOR-CHECKLIST.md](./OPERATOR-CHECKLIST.md). Do not infer safety from the observed 403 responses; verify that source files are absent from the actual artifact and resolve the duplicate-origin ambiguity before activation.
