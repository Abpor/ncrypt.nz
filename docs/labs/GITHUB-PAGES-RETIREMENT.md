# GitHub Pages retirement runbook

Status: DNS/HTTP evidence **VERIFIED 2026-12-02**; dashboard source and retirement behavior **UNVERIFIED until operator execution**. **Do not execute without explicit approval.**

## Evidence and conclusion

Google DoH returned `ncrypt.co.nz` A `104.21.57.29`, `172.67.158.192` and AAAA `2606:4700:3030::6815:391d`, `2606:4700:3033::ac43:9ec0`: Cloudflare proxy addresses, not GitHub Pages `185.199.108–111.153`. Both `ncrypt.co.nz` and `ncrypt.nz` use `abby.ns.cloudflare.com` and `john.ns.cloudflare.com`. Neither `www` name has a CNAME. `_github-pages-challenge-Abpor.ncrypt.co.nz` TXT exists and must be kept.

Direct HTTP evidence: `https://abpor.github.io/ncrypt.co.nz/*` redirects 301 to `http://ncrypt.co.nz/`, then `https://ncrypt.co.nz/` redirects 301 to `https://ncrypt.nz/`. A direct origin probe to `185.199.108.153` returned 200 for `/tests/test_routing.py` and `/scripts/build-public.sh`, while `/CNAME` returned 404. The legacy `pages-build-deployment` publishes repository root from `main`. Conclusion: GitHub Pages is exposing source, but is not in the production DNS path.

The root `CNAME` (`ncrypt.co.nz`) is consumed only by GitHub Pages. Remove it later in a separate reviewed commit, not now. Keep the TXT ownership verification. Retiring Pages will make legacy `abpor.github.io/ncrypt.co.nz/...` links 404 instead of redirecting; assess backlinks first.

## Operator procedure

1. Capture Settings → Pages source/custom domain/HTTPS and recent `pages-build-deployment` runs.
2. Run every “before” probe below and archive secret-free output.
3. With approval, use **Settings → Pages → Unpublish site**. If that control is unavailable, change **Build and deployment → Source** to GitHub Actions while adding no workflow.
4. Confirm `pages-build-deployment` no longer publishes. Re-run the table. Do not edit DNS, Workers, WAF, redirects or `CNAME` in this action.

| Surface | Before | After acceptance |
| --- | --- | --- |
| `https://ncrypt.nz/`, key routes, `/labs/` | 200; record Labs state | unchanged 200/state |
| `https://ncrypt.nz/tests/test_routing.py` | 403 | 403 |
| `https://ncrypt.co.nz/` | 301 → `ncrypt.nz` | unchanged |
| `https://ncrypt-nz.pages.dev/` | production alias reachable | unchanged |
| `https://abpor.github.io/ncrypt.co.nz/` | 301 chain | expected GitHub Pages 404 |
| `curl --resolve ncrypt.co.nz:80:185.199.108.153 http://ncrypt.co.nz/` | 200 | 404 “There isn't a GitHub Pages site here” |
| Same direct probe for `/tests/test_routing.py` | 200 | same 404 |
| Same direct probe for `/scripts/build-public.sh` | 200 | same 404 |

Rollback: re-enable Pages with exactly the recorded source and custom domain, wait for `pages-build-deployment`, and repeat the probes. Do not restore by changing production DNS.
