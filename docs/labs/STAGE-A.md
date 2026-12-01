# nCrypt Labs — Stage A Decision Document

Date: 2026-11-29. Status: **Stage A complete, awaiting review gate. Nothing implemented, provisioned or deployed.**
Repo: `/project/ncrypt.co.nz` (remote `https://github.com/Abpor/ncrypt.co.nz`, PUBLIC, viewer = ADMIN).

## 1. Verified infrastructure inventory

| Item | Finding | Evidence |
| --- | --- | --- |
| Canonical repo | `Abpor/ncrypt.co.nz`. Remote `main` = `a789603` (2026-10-29, "build: isolate public Pages assets"). | `git ls-remote` |
| Local checkout | `/project/ncrypt.co.nz` local `main` = `16cafca`, **6 commits behind** origin. No `scripts/build-public.sh`, tests or 404. Do not build from it. | `git status` |
| Build script | `scripts/build-public.sh` (POSIX sh). Wipes `public/`, copies explicit allowlist: `404.html assets creatorops crossborder index.html lithotraq llm.txt policyproof robots.txt sitemap.xml tools`. `public/` is git-ignored. | `git show origin/main:scripts/build-public.sh` |
| Site stack | Hand-written static HTML. No package.json, framework, CI workflow file, wrangler config, `_headers`, `_redirects` or functions. | tree of origin/main |
| Styling | CSS inline per page. **Two visual systems**: homepage dark (`--bg #080c0b`, `--accent #00ffa0`, Syne + DM Mono, Google Fonts); `404.html` light navy (`--ink #0f2438`, `--blue #1d5c8f`, system-ui). Nav/footer copy-pasted per page. | `index.html`, `404.html` |
| Tests | `tests/test_routing.py` (Python unittest): sitemap locs ↔ static files, 404 metadata, bad routes, `public/` leak check, optional live checks via `BASE_URL`. | origin/main |
| Sitemap/robots | `sitemap.xml` hand-maintained, 8 URLs. `robots.txt` = `Allow: /` + sitemap line. Canonical host `ncrypt.nz`. | origin/main, live |
| Live site | Served by Cloudflare (`server: cloudflare`, `cf-ray` …-AKL). Homepage title matches `a789603`. `/labs/` = 404 (route free). `/tools/ai-cost-calculator/` = 200 (separate repo `Abpor/ncrypt-ai-cost-calculator`, own `build-public.sh`; merged at deploy by an unverified mechanism). | live HEAD requests |
| GitHub Actions | Only the built-in **"pages-build-deployment"** (GitHub Pages) runs on `main`, last 2026-10-30, success. | `gh run list` |
| Other branches | Many `codex/*`, `staging/*`, `release/*` branches and worktrees. Unrelated; must not be touched. | `git worktree list` |

### Not verified (BLOCKED)
- **Cloudflare**: no `CLOUDFLARE_*` env, no wrangler, no token on this host. Could not inspect the `ncrypt-nz` Pages project, build command/output dir, branch controls, preview settings, env var names, `/tools/*` Worker routes, Access, or plan limits.
- **GitHub settings**: `gh api` is blocked by the delegation hook: branch protection, webhooks, collaborators and Pages source not read.
- **Open discrepancy**: the repo has a live GitHub Pages build workflow, yet traffic is served via Cloudflare. If GitHub Pages is enabled with source = repo root, it publishes the whole repo (bypassing the `public/` allowlist) on `abpor.github.io`. Whether Cloudflare Pages is Git-integrated or direct-upload is also unknown. **Confirm both before Stage B.**
- Historical claims (project `ncrypt-nz`, branch `main`, disabled production-deploy controls) fit the repo but are unconfirmed.

## 2. Current publishing workflow (as far as verifiable)

```
edit HTML on branch ──PR/merge──> origin/main (a789603)
      │                                   │
      │                          sh scripts/build-public.sh ──> public/ (allowlist copy)
 python3 -m unittest tests/test_routing.py        │
                                    Cloudflare Pages (unverified: git-integrated vs direct upload)
                                                  │
                          ncrypt.nz  (+ /tools/* merged from calculator repo — unverified)
```

## 3. CMS comparison

| Criterion | Pages CMS | Sveltia CMS | Custom Markdown flow |
| --- | --- | --- | --- |
| Hosting | Separate app: hosted `app.pagescms.org` (third party) or self-host app **+ PostgreSQL** + HTTPS. Not a static add-on. | Static JS bundle in the site (`/labs/admin/`), runs in the browser. | Bespoke. |
| Auth | GitHub App via its server. | GitHub App via small Cloudflare **Worker** (`sveltia-cms-auth` / Sveltia CMS Additions), or PAT. Scoped to one repo by installation. | Must build. |
| Editing | Markdown/rich fields, media. | Rich + raw Markdown, image widget with alt text, code blocks, preview pane. | Textarea. |
| Drafts/preview/approval | No documented native draft flow; saves commit directly (draft = `status` field on main). | `publish_mode: editorial_workflow` (per-collection since v0.215): draft = branch + PR, Draft→Ready, publish = merge; checks PR contains only the entry. Preview via Pages branch previews. | Hand-rolled. |
| Unpublish | Edit `status`. | Edit `status` via PR (no dedicated unpublish action). History in Git. | — |
| Cost | Free (MIT); hosted app has a "Pro" tier. Self-host adds DB. | Free (MIT). Worker on CF free tier. | Dev time. |
| Complexity | High self-hosted (violates no-DB/no-server). Third-party trust if hosted. | One static folder + one small Worker. | Highest upkeep. |
| Portability | Markdown + front matter. | Markdown + front matter. | Same. |
| Risks | Hosted: third party holds repo-write GitHub App. Self-host: Postgres ops. | **0.x beta, single maintainer** (1.0 expected late 2026). Pin version, self-host bundle, content is plain files so CMS is replaceable. Worker holds the GitHub App secret (never in browser). | Security surface is ours. |

Rejected: **Pages CMS** (DB/server or third-party trust; no native draft flow). **Custom** (no advantage). **Decap** (editorial flow works but needs an OAuth proxy too and has weaker publish safety; Sveltia is its successor). **WordPress/DB** (excluded).
Sources: sveltiacms.app/en/docs/workflows/editorial, sveltiacms.app/compare/decap-cms, github.com/sveltia/sveltia-cms-auth, pagescms.org/docs/guides/installing/self-host/. Some third-party pages claim Sveltia lacks editorial workflow; official docs/release notes say it has it — **re-test in Stage B on a scratch repo**.

## 4. Recommended architecture

**Sveltia CMS + build-time static generator inside the existing Pages artifact.**

- **Source of truth**: Markdown + YAML front matter in `content/labs/<slug>.md`; images in `content/labs/media/`.
- **Renderer**: one Node script `scripts/build-labs.mjs` (`markdown-it`, build-time highlighter such as `shiki`, `js-yaml`; lockfile committed). `markdown-it` with `html:false`, URL scheme allowlist. No client JS for highlighting. `build-public.sh` calls it (`npm ci --ignore-scripts` first), so the Pages build command stays `scripts/build-public.sh`. **Needs confirmation that the Cloudflare build has Node + network** (true for Git-integrated builds, not direct upload).
- **Validation (build fails)**: required fields; slug `^[a-z0-9]+(-[a-z0-9]+)*$` equal to filename; `status` ∈ {draft, review, published, unpublished}; category from fixed list; date formats; alt text required for every image; unique slugs; cover image exists.
- **Output**: `public/labs/index.html`, `public/labs/<slug>/index.html`, `public/labs/feed.xml` (Atom), Labs URLs injected into `public/sitemap.xml` at build (source `sitemap.xml` untouched, existing test stays valid), `public/labs/admin/` (CMS shell, `noindex`, not in sitemap).
- **Drafts**: only `status: published` renders to production. Draft work lives on PR branches. Preview = Pages branch preview built with `LABS_INCLUDE_DRAFTS=1` on non-production branches only, with `noindex` meta + `X-Robots-Tag`. Build refuses the flag when the branch is `main`.
- **Categories/tags**: no indexable tag/category pages in v1. Related articles deterministic (category, then tags, then date). `/labs/gaming/` deferred until ≥ 3 articles.
- **Design**: reuse homepage tokens and nav/footer markup. The 404's different palette is treated as out of scope. Homepage is dark-only, so a light variant is **new work** — confirm wanted.
- **Nav**: one "Labs" link added to homepage nav/footer in Stage B (the only edit to an existing page, besides additive sitemap/robots output).

### Proposed repository structure
```
content/labs/*.md, content/labs/media/*      # never copied wholesale
labs/templates/*.html, labs/labs.css
labs/admin/index.html, labs/admin/config.yml # Sveltia pinned + SRI, self-hosted
scripts/build-labs.mjs, scripts/build-public.sh (extended)
tests/test_labs.py
package.json, package-lock.json
docs/labs/{ARCHITECTURE,EDITORIAL,TRUST-BOUNDARY,ROLLBACK}.md
```

### Deployment and authentication
```
Editor ─GitHub login─> Worker (sveltia-cms-auth, CF free) ─token─> browser Sveltia
Sveltia ─GitHub API as the editor─> branch cms/labs/<slug> + PR
PR branch ──> Cloudflare Pages preview (noindex, optional Access)
merge to main ──> Pages production build ──> static /labs/*
```
Trust boundaries:
1. **Browser/Sveltia**: short-lived user token only; no secrets in client JS.
2. **Worker**: holds GitHub App client secret; used only for the OAuth handshake; restrict allowed domains.
3. **GitHub** is the authorisation authority: App installed on this one repo (`contents`, `pull_requests` write, `metadata` read). Branch protection on `main` (PR required) is the real publish gate. Only collaborators write. No anonymous writes.
4. **Cloudflare** builds from GitHub only; a merge to `main` is the only path to production.
Caveat: a compromised editor token can still open PRs touching any file → branch protection, CODEOWNERS on non-`content/labs/` paths, and the build allowlist.

**Draft confidentiality**: the repo is **public**, so draft branches and `status: draft` files are readable on GitHub. `noindex` is not confidentiality. Decide: (a) accept (articles are meant to be public) — recommended unless drafts may hold sensitive material; or (b) private repo / private content repo.

## 5. Cost and operations
Mandatory recurring: **$0** (GitHub free; CF Pages free tier, 500 builds/month — confirm account plan; Workers free tier). Optional: Cloudflare Access (free ≤ 50 users) for previews. Ops: one Worker, one GitHub App, pinned CMS bundle, periodic dependency bumps.

## 6. Risks and mitigations
| Risk | Mitigation |
| --- | --- |
| Deploy path unverified (CF Pages / GH Pages / direct upload) | Resolve before Stage B |
| GitHub Pages possibly serving repo root | Check; disable only with your approval |
| Sveltia 0.x | Pin, self-host, portable content, GitHub web editor as fallback |
| Node step changes pipeline | Keep build command; failed build leaves previous deploy live; prove non-Labs `public/` files byte-identical |
| Unsafe Markdown / traversal | `html:false`, URL allowlist, slug regex, read only `content/labs/*.md`, assert output inside `public/labs/` |
| Draft leak | Tests: no draft slug/title in `public/`, sitemap or feed; refuse draft flag on `main` |
| Existing route regressions | Existing routing tests + byte-compare |
| `/tools/*` Worker overlap | `/labs/*` distinct; confirm no wildcard route covers it |
| Preview builds exhaust quota | Previews for `cms/*` branches only |

## 7. Stages and acceptance
- **B1 schema + generator + templates**: invalid input fails build; drafts excluded; Markdown/code render; new + existing tests green; non-Labs output unchanged.
- **B2 CMS + admin**: create/edit/preview/save-draft/publish/unpublish via PRs; alt text enforced; image upload works.
- **B3 design**: desktop/mobile screenshots, keyboard/focus, contrast, long code blocks, tables.
- **B4 SEO**: canonical, OG, Article + BreadcrumbList JSON-LD, Atom feed, sitemap, robots, 404, related links.
- **B5 first article**: **source not found** in the repo or `/project` top-level searches done (not exhaustive). Need the file; until then marked fixture, `status: draft`.
- **C**: PASS/FAIL/BLOCKED matrix, preview deploy (needs CF access), security review, rollback doc.
- **D**: only on explicit approval.
Implementation will go through Codex Build per workspace policy; Codex quota state is not yet checked.

## 8. Access and decisions needed
1. Cloudflare read-only API token (Pages Read, Workers Scripts Read, Workers Routes Read, Zone Read, Access Read), or paste project settings: build command, output dir, production branch, preview/branch-build controls, env var names.
2. GitHub: Settings → Pages source, and branch protection on `main`.
3. Approval (Stage B/C, not before) to create: GitHub App, `sveltia-cms-auth` Worker, branch protection, preview-branch settings.
4. Draft confidentiality decision (public vs private repo).
5. First article source file; editor GitHub accounts.
6. Light/dark scope; permission to add a "Labs" link to homepage nav/footer.
7. Approval to branch from `origin/main` (`a789603`) as `labs/stage-b`, not from any existing codex branch.
