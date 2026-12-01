# First Labs article — D1 release candidate

This is a release-candidate record and procedure. It does not claim that the article is published or deployed. Remote and externally captured facts below are **UNVERIFIED in this Codex sandbox** unless explicitly described as a local candidate check.

## Editorial & security review record

The following command review was checked against the official `clamscan(1)` and `bwrap(1)` manual pages at man.archlinux.org, fetched 2026-12-02 (**remote fact: UNVERIFIED in this sandbox**):

- The `clamscan` options `--recursive`, `--infected`, `--alert-exceeds-max=yes`, `--max-filesize`, `--max-scansize`, `--follow-dir-symlinks=0`, `--follow-file-symlinks=0`, and `--log` all exist with the meanings described in the article. `--alert-exceeds-max` yields `Heuristics.Limits.Exceeded`. Exit status 0 means no virus, 1 means a virus was found, and 2 means errors; the article states the zero case correctly. `printf … "$?"` directly after the `clamscan` command correctly reports its status.
- The bwrap options `--unshare-net`, `--ro-bind-try SRC DEST`, `--bind SRC DEST`, and `--setenv VAR VALUE` exist. `nsenter --target PID --net -- ip -br addr | ip route | ss -tunap` and `readlink /proc/<pid>/ns/net` are standard.

Link results checked 2026-12-02 (**remote facts: UNVERIFIED in this sandbox**): Heronite wine-and-proton returned 200; Heronite installation returned 200; the ClamAV scanning documentation returned 403 to curl, but the page exists and loads in a fetch; the Arch clamscan manual returned 200; the Bubblewrap README returned 200; Gamescope returned 200; and `https://ncrypt.nz/` returned 200.

Claim-support review (**RESOLVED by wording change; remote source claims remain UNVERIFIED in this sandbox**): Heronite's official documentation was checked on 2026-12-02 and documents per-game Bubblewrap sandboxing with no network and no home-folder access, plus Exceptions for network/folders. Its FAQ and Troubleshooting pages are silent, and the documentation does not establish the labels “Internet and local network”, “Write access to the game directory”, “Additional folders exposed to Proton”, or “Additional devices”. Step 2 now describes capabilities rather than claiming those literal labels. The ClamAV scanning page documents `--max-filesize` and `--max-scansize`, but not `--alert-exceeds-max`, which is covered by the manual page cited in the same article.

Safety and accuracy review: the article never advises running suspicious executables. It repeatedly states that zero detections does not mean safe, distinguishes detection with ClamAV from containment with Bubblewrap, acknowledges residual X11/XWayland risk, and shows how to check network namespaces. The privacy review found only generic placeholders: `$HOME/Games/Windows`, `/path/to/…`, sample PID `12345`, sample port `47584`, and `/home/user` inside a Bubblewrap argument sample. It contains no hostnames, IPs, tokens, or usernames.

The supplied metadata review record states: slug `sandbox-windows-games-linux`; category Gaming; author nCrypt Labs; tags Linux, Security, Wine, Proton, Bubblewrap, Heronite, and ClamAV; date `2026-12-02` as the intended publication date; 9 min read; one H1; and a TOC with 9 entries. If deployment slips past 2 December NZ, update `date` first.

Local candidate checks reproduce the slug, category, author, tags, date, reading time, H1, and TOC count. The authoritative local counts are a 129-character description and 42 `<strong>` elements in the rendered article prose (43 including the page CTA); the earlier supplied figures of 131 and 29 were not reproduced.

## Layout evidence

Headless Chromium evidence was captured 2026-12-02 from a local static build of the candidate outside the Codex sandbox. The screenshots are not committed and are held by the orchestrator; therefore this evidence is **UNVERIFIED in this sandbox**.

At widths 360, 390, 768, 1024, and 1440 pixels, the H1 wraps only at word boundaries. At 360/390 it reads across lines as “How to Sandbox / Windows Games on / Linux: ClamAV, Proton / and Bubblewrap”. At 768 with the display font it uses five lines, with “Windows” alone on one line; this is acceptable and no words split. At 1024/1440 it uses three lines. There is no horizontal page overflow, and breadcrumbs wrap on mobile.

The three-column “stack” table and code blocks scroll horizontally inside their wrappers at 360/390; long lines are clipped until scrolled, and the wrappers are keyboard-focusable regions. Inline code and lists wrap correctly, headings use balanced wrapping, there is no preview banner, and mobile navigation wraps onto two or three rows.

Caveat: bold weight and the Syne display font depend on fonts available at render time. The headless run used fallback fonts at some widths, so weight differences are an environment artefact rather than a template defect.

## Release candidate procedure

Step 1 prepares and verifies the release context. Every action after “prepare” requires explicit D1 approval.

1. Preconditions: re-read through the Cloudflare API or dashboard that project `ncrypt-nz` has `production_deployments_enabled=false` and `preview_deployment_setting="none"`; if not, **STOP**. Confirm the current production deployment is `f73557e9-2565-48e7-bbdc-d57c0f97c013` at commit `3cef8d5`, with the article still draft. Run `git fetch origin && git rev-parse origin/main` and confirm it equals the commit this candidate was based on (`3cef8d5…`); otherwise **STOP** and re-base. All Cloudflare, production, and origin state in this item is **UNVERIFIED** until re-read.
2. Branch from `origin/main` in a clean clone. Create the **release commit** with a traceable message such as “Release: publish first Labs article (sandbox-windows-games-linux)”, listing base, candidate, and deployment IDs. Use either a `--no-ff` merge of `codex/labs-d1-first-article` or a fast-forward, then record the SHA.
3. On that exact commit, run:

   ```sh
   node --test tests/labs/index.js
   sh scripts/build-public.sh
   python3 -m unittest tests/test_routing.py
   node scripts/labs-ci-check.mjs artifact --public public --content content/labs
   cd public
   python3 -m http.server 8770 --bind 127.0.0.1
   ```

   Expect the routing suite to report 10 passed, 6 skipped (the live tests), and the sitemap to contain 10 URLs: 8 existing URLs, `/labs/`, and `/labs/sandbox-windows-games-linux/`.

   From another shell at the repository root, run `sh docs/labs/release/smoke-first-article.sh deployment http://127.0.0.1:8770` and expect 57 passed, 0 failed.
4. Deploy exactly that artifact: `npx wrangler@4 pages deploy public --project-name ncrypt-nz --branch main --commit-hash <release sha> --commit-message "Publish first Labs article (<short sha>)"`. Record the deployment ID and URL with `npx wrangler@4 pages deployment list --project-name ncrypt-nz`.
5. Smoke with `sh docs/labs/release/smoke-first-article.sh deployment https://<id8>.ncrypt-nz.pages.dev` and, because Direct Upload to branch `main` is promoted to production immediately (**UNVERIFIED until exercised**), `sh docs/labs/release/smoke-first-article.sh zone https://ncrypt.nz`. Both must report 0 failed. Zone mode skips some baseline hash lines by design because the zone rewrites e-mail links.
6. Only then push the release commit to `main` using a fast-forward, never force. Confirm Cloudflare does not deploy by itself: a new deployment record may appear with `trigger_type=github:push` and `is_skipped=true`; `canonical_deployment` must remain the Wrangler deployment, and settings must remain `false`/`none` (**remote behavior and state: UNVERIFIED until checked**).
7. Run the final live smoke and report the release SHA, deployment ID, and results.

## Rollback plan

For a critical smoke failure after step 4, use Cloudflare dashboard → Workers & Pages → `ncrypt-nz` → Deployments → `f73557e9-2565-48e7-bbdc-d57c0f97c013` (Labs launch, article draft) → Rollback to this deployment. Rollback is for production deployments only and is **UNVERIFIED for Git-integrated projects until exercised**. The fallback target is `739dde2b-11a6-40bc-b942-d349316775b1`.

Re-run the zone smoke and expect the PRE-D1 state: the article returns 404 and the Labs landing page has the empty state, following the earlier launch-smoke semantics. Do not push the release commit until the deployment is healthy. If it was already pushed, report the repository state and create a `git revert` commit for the release—a new commit on `main`, with no force-push or history rewrite—then redeploy with Wrangler.

## Known limitations / follow-ups

The D1 correction now emits `nCrypt Labs` as an `Organization` in TechArticle JSON-LD; non-default author names remain `Person` values. Remaining follow-ups are:

- There is no cover image or `og:image`; the Twitter card is `summary`.
- The in-house renderer is dependency-free; see `RENDERER-ASSESSMENT.md`.
- Auto-deploy is disabled, so publishing requires the manual procedure above (**remote setting: UNVERIFIED until re-read**).
- Sveltia publishing automation is not active.
- The labs-policy gate is not operational.
- `/labs/admin/` is public with `noindex`, without authentication wired.
