# Rollback

Labs is isolated behind the final call in `scripts/build-public.sh`. A failed generator exits non-zero and should leave the previous deployed artifact active.

To roll back an unpublished change, revert the content or generator change through the normal reviewed Git workflow and rebuild. To remove one article, change its status to `unpublished` in a reviewed change; the next build removes its page, feed entry, sitemap location, related links, and now-unreferenced media.

To withdraw Labs entirely, use a reviewed revert that removes the build invocation and homepage links. Do not hand-delete deployed files or bypass the artifact build. Preserve source history and the existing site allowlist. After any rollback, run both test suites, build twice, compare manifests, and verify `/labs/` has the intended outcome while the existing 404 still handles unknown paths.
