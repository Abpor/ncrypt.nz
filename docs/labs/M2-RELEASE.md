# M2 release: deployment and rollback (NOT executed)

Nothing in this document has been run. Cloudflare production, DNS, GitHub settings and the legacy repository are unchanged by M2.

## What ships

1. CMS configuration from `chore/d2a-cms-config-port` (`5adf556`): `backend.repo: Abpor/ncrypt.nz`, `output.omit_empty_optional_fields` nested under `output`, `choose_url: false` on the cover image, editorial workflow unchanged.
2. Test repair: isolated article fixtures, restored `bootstrap-inert` checks (three of four), CMS-sibling privacy tests, derived-sitemap routing assertion.
3. `scripts/labs-prepare-image.py`, `scripts/labs-media-check.mjs` (bounded PNG inflation), the hash-pinned Pillow install and media steps in `labs-checks`, `docs/labs/MEDIA.md`.
4. `scripts/labs-ci-check.mjs`: `GATE_FILES` gains the three media-safety files so developer PRs that change them raise `GATE_FILES_CHANGED` (warning, maintainer review). No other policy logic changed.

## Expected production artifact change

Building `main` after merge and building `e65e181` (the tree behind production deployment `90c0a386`) differ in exactly one file, `public/labs/admin/config.yml`: repo `Abpor/ncrypt.co.nz` becomes `Abpor/ncrypt.nz`, `omit_empty_optional_fields` moves under `output:`, and the cover image gains `choose_url: false`. Every other file is byte-identical. The live edge adds Cloudflare analytics and email-obfuscation to HTML, so compare HTML only after stripping those, or compare against the baseline build rather than the live bytes.

## Cloudflare project state (verify live; do not assume)

The Pages project `ncrypt-nz` was previously Git-integrated with the old repository (ID `684324523`). The API therefore probably still reports a `source` block pointing at that legacy repository even though automatic deployments are off. The preflight must NOT expect `source=null`. Expected, and to be confirmed by a live API read immediately before deploying:

- `source.config.repo_id` / repo name is the legacy repository (`684324523`), a historical relationship only;
- `source.config.production_deployment_enabled` is `false` and `source.config.preview_deployment_setting` is `none` (automatic production and preview deployments off);
- `production_branch` is recorded (use it as `--branch` below; any other branch name deploys as a preview);
- latest production deployment is `90c0a386-6cde-4c51-97ba-2b275030aef5`.

If any of these differ (for example automatic deployments are on, or the source points at `Abpor/ncrypt.nz`), stop and report. Do not change the project's Git integration, reconnect it, or enable automatic deployments as part of this release. The release path is a manual Wrangler direct upload to the existing project.

```sh
curl -s -H "Authorization: Bearer $CF_API_TOKEN" \
  "https://api.cloudflare.com/client/v4/accounts/$CF_ACCOUNT_ID/pages/projects/ncrypt-nz" \
  | jq '.result | {production_branch, source, latest: .latest_deployment.id, prod_cfg: .deployment_configs.production.compatibility_date}'
```

## Deployment (owner-run, in order)

1. Review PR #1, including every `GATE_FILES_CHANGED` warning (config, `labs-checks.yml`, `labs-ci-check.mjs`, the three media files). `labs-checks` and `labs-policy` must be green.
2. Merge (merge commit or squash). No `pending_publish` label: no `content/labs/*.md` changes.
3. Build the exact merge commit in a clean clone:
   ```sh
   D=$(mktemp -d) && git clone -q --branch main https://github.com/Abpor/ncrypt.nz.git "$D/src" && cd "$D/src"
   SHA=$(git rev-parse HEAD)
   env -i PATH="$PATH" HOME="$HOME" sh scripts/build-public.sh
   node scripts/labs-ci-check.mjs artifact --public public --content content/labs
   node scripts/labs-media-check.mjs content/labs/media
   ```
4. Verify expected differences against a baseline build of `e65e181`:
   ```sh
   git worktree add -q "$D/base" e65e181 && (cd "$D/base" && env -i PATH="$PATH" HOME="$HOME" sh scripts/build-public.sh)
   diff -rq "$D/base/public" public     # must list ONLY public/labs/admin/config.yml
   ```
5. Run the Cloudflare preflight above and confirm the expected state.
6. Deploy manually to the existing project:
   ```sh
   npx --yes wrangler@4 pages deploy public --project-name ncrypt-nz --branch <production_branch> --commit-hash "$SHA" --commit-dirty=false
   ```
7. Post-deploy checks: `/labs/admin/config.yml` shows `repo: Abpor/ncrypt.nz` and nested `omit_empty_optional_fields`; `/`, `/labs/`, `/labs/sandbox-windows-games-linux/`, `/labs/admin/`, `/crossborder/`, `/policyproof/`, `/tools/` return 200; `/creatorops/` returns 301 to `https://creatorops.nz/`; unknown paths and `/labs/media/` return 404; `sitemap.xml` and `labs/feed.xml` match the build; re-read the project API and confirm the source relationship and the disabled automatic deployments are unchanged. Then run `docs/labs/release/smoke-first-article.sh`.
8. Only afterwards decide whether a credentialed CMS rehearsal may proceed (separately gated). Do not enable automatic publishing.

## Rollback

- Before merge: close the PR; nothing changed.
- After merge, before deploy: reviewed `git revert` PR. Production is unaffected.
- After deploy: roll back to `90c0a386-6cde-4c51-97ba-2b275030aef5` (dashboard: Pages, `ncrypt-nz`, Deployments, Rollback; or `POST /accounts/$CF_ACCOUNT_ID/pages/projects/ncrypt-nz/deployments/90c0a386-6cde-4c51-97ba-2b275030aef5/rollback`). Keep that deployment; do not delete it. Re-run the post-deploy checks (config should show the old repo again, which is the known pre-M2 state).
- If the media gate blocks a legitimate PR: re-run the helper on the original image and re-upload. Do not weaken the gate in the same PR.
