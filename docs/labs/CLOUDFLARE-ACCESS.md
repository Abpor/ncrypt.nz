# Cloudflare preview Access and branch control

Status: public exposure and the documented hash-URL behaviour were observed on **2026-12-02**. Dashboard state, branch-alias Access coverage, Sveltia’s chosen preview URL, and every proposed change are **NOT DONE / UNVERIFIED**. `noindex` is crawler advice, not access control.

Follow G2 in [ACTIVATION-CHECKLIST.md](./ACTIVATION-CHECKLIST.md). Preview branch control comes first, Access comes second and must be tested, and only then may a Labs branch be pushed. Do not change zone WAF, Workers, or routes.

## Three URL classes — test separately

1. **Hash deployment URLs:** `https://<hash>.ncrypt-nz.pages.dev`. Cloudflare documentation says **Enable access policy** protects preview deployments, explicitly including hash URLs.
2. **Branch aliases:** `https://<branch-with-dashes>.ncrypt-nz.pages.dev`. The documentation does not state whether the Pages policy covers aliases, so coverage is **UNVERIFIED**. Test each relevant alias signed out; it must reach the Access login and never the site. Slash-to-dash mapping is observed. Truncation/collision behaviour for long slugs, and the alias ↔ Sveltia preview-link mapping, remain **UNVERIFIED**.
3. **Production:** custom domain `https://ncrypt.nz` and production alias `https://ncrypt-nz.pages.dev`. Cloudflare documentation says the Pages preview Access setting does not cover these production URLs; both must remain public. The docs point to “Known issues” for attempts to protect `*.pages.dev`; do not attempt that here.

Observed signed out on 2026-12-02: branch aliases and old immutable URLs `739dde2b`, `9f4e6b2c`, and `b3b6b366` were public with only `x-robots-tag: noindex`.

Cloudflare documents that PR previews are created only for same-repository pull requests.

## Ordered dashboard procedure

1. In **Workers & Pages → `ncrypt-nz` → Settings → Builds → Branch control**, set Preview branches to **None**, or **Custom** with only `cms/*`. This stops `codex/*`, `worktree-*`, and `staging/*` builds. Record the prior setting.
2. In **Settings → General → Access policy**, select **Enable access policy**. Create the minimum Allow policy for the publisher and, if approved, a recovery operator. Record hostname/action/session scope without recording unnecessary identities.
3. Signed out, test a new hash URL and every relevant branch alias. Test the production alias and custom domain separately. Do not infer coverage between classes.
4. Re-test old immutable URLs `739dde2b`, `9f4e6b2c`, and `b3b6b366`. If an old URL is still public, confirm it is a preview and delete that old preview deployment. Preview deployments are not production rollback targets.
5. Only after every retained preview URL reaches the Access login may any Labs branch be pushed.
6. Only after Access is proven, set `LABS_PREVIEW=1` in **Settings → Variables and Secrets → Preview** (record the name only). It makes draft articles render with a `noindex` marker and preview banner on `*.pages.dev`. The build refuses it on branch `main` or with `LABS_ENV=production`. Never set `LABS_PREVIEW` in Production.

## Signed-out test table

Record full response chains; a 302 is acceptable only when its destination is the Access login, not the site.

| Probe | Before (observed/record) | Required after |
| --- | --- | --- |
| `https://<hash>.ncrypt-nz.pages.dev/` | Public deployment observed | Access login; never site content |
| `https://cms-labs-<slug>.ncrypt-nz.pages.dev/` | Public alias observed | Access login; never site content; coverage **UNVERIFIED** until tested |
| `https://ncrypt-nz.pages.dev/` | Public production alias | Public production response |
| `https://ncrypt.nz/` | Public custom domain | Public production response |
| `https://ncrypt.nz/tools/ai-cost-calculator/` | 200 from zone route/Worker | 200; unchanged and public |

After authentication, a preview should return its intended content and retain `x-robots-tag: noindex`, but that header is not proof of confidentiality. Test the hash URL and alias independently.

## Sveltia preview-link check

`backend.preview_context: Cloudflare Pages` asks Sveltia to select a deployment/status/check context matching that explicit name; without an override it searches contexts matching `/(deploy|preview|build)/i`. The `Cloudflare Pages` check carries both a hash URL and a branch-alias URL. Which URL Sveltia 5.0.3 chooses is **UNVERIFIED**. In the throw-away `cms/labs/test` rehearsal, capture the link, classify it as hash or alias, and prove that exact URL reaches Access signed out.

## Rollback

Unset `LABS_PREVIEW` from Preview, disable the Pages **Access policy**, delete the generated Access application, and restore the recorded Preview branches selection. Re-test the production alias, custom domain, and `/tools/ai-cost-calculator/`. Do not change zone WAF, Workers, or routes.
