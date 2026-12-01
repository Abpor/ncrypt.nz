# M2 release: deployment and rollback (NOT executed)

Nothing in this document has been run. Cloudflare production, DNS, GitHub settings and the legacy repository are unchanged by M2.

## What ships

1. CMS configuration from `chore/d2a-cms-config-port` (`5adf556`): `backend.repo: Abpor/ncrypt.nz`, `output.omit_empty_optional_fields`, `choose_url: false` on the cover image, editorial workflow unchanged.
2. Test repair: isolated article fixtures, restored `bootstrap-inert` checks (three of four), CMS-sibling privacy tests, derived-sitemap routing assertion.
3. `scripts/labs-prepare-image.py`, `scripts/labs-media-check.mjs`, the `labs-checks` media step, `docs/labs/MEDIA.md`.

No change to `scripts/build-labs.mjs`, the publication policy, `labs-policy.yml`, or any production build input other than adding scripts that `build-public.sh` does not copy to `public/`.

## Deployment (owner-run, in order)

1. Open one reviewed PR from `codex/m2-ci-repair` to `main`. It must be a normal PR: `labs-checks` must be green.
2. Merge with a merge commit or squash per repository settings. Do not label it `pending_publish`; it changes no `content/labs/*.md`.
3. Production publishes only if the Cloudflare deployment is triggered by the owner's existing process. This change alters no public output, so redeploy is optional. If you redeploy, compare `public/` against the current deployment: the file manifest and bytes should be identical.
4. Post-merge checks: `node --test tests/labs/index.js`, `python3 -m unittest tests/test_routing.py`, `node scripts/labs-media-check.mjs content/labs/media`, then run `docs/labs/release/smoke-first-article.sh` only if you redeployed.
5. Only afterwards decide whether the CMS rehearsal (separately gated: PAT, disposable write) may proceed. Do not enable automatic publishing.

## Rollback

- Before merge: close the PR; nothing changed.
- After merge: `git revert -m 1 <merge-commit>` (or `git revert <squash-commit>`) through a reviewed PR. The change adds tests and scripts only, so reverting restores the previous CI and CMS config. The pre-M2 CMS config is `main` at `e65e181`.
- Production is unaffected either way: no deployed artifact changes. If a redeploy was done and looks wrong, redeploy the previous Cloudflare deployment (`90c0a386-6cde-4c51-97ba-2b275030aef5`) from the dashboard.
- If the media gate blocks a legitimate PR: re-run the helper on the original image and re-upload. Do not weaken the gate in the same PR.
