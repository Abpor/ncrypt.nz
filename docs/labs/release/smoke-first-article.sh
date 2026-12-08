#!/bin/sh
# nCrypt Labs launch smoke test (read-only HTTP). Usage:
#   sh labs-release-smoke.sh deployment https://<hash>.ncrypt-nz.pages.dev   # candidate deployment, before/after promotion
#   sh labs-release-smoke.sh zone       https://ncrypt.nz                    # production zone after the deployment is live
# Exit status 1 if any CRITICAL check fails. Baseline hashes = deployment 739dde2b (a789603), first 16 hex of sha256(body).
set -u
mode=${1:?mode: deployment|zone}; base=${2:?base url}; fail=0; pass=0
# Cloudflare Pages injects a Web Analytics beacon into served HTML; strip it so hashes equal the built artifact.
# (Verified 2026-12-02: with this normalisation, deployment 739dde2b is byte-identical to a local build of a789603.)
norm() { sed -E 's#<!-- Cloudflare Pages Analytics -->.*<!-- Cloudflare Pages Analytics -->##'; }
h16() { curl -s --max-time 25 "$base$1" | norm | sha256sum | cut -c1-16; }
code() { curl -s -o /dev/null --max-time 25 -w '%{http_code}' "$base$1"; }
ok()   { pass=$((pass+1)); printf 'PASS  %s\n' "$1"; }
bad()  { fail=$((fail+1)); printf 'FAIL  %s\n' "$1"; }
expect_code() { c=$(code "$1"); [ "$c" = "$2" ] && ok "$1 -> $2" || bad "$1 -> $c (wanted $2)"; }
expect_hash() { h=$(h16 "$1"); [ "$h" = "$2" ] && ok "$1 hash $2" || bad "$1 hash $h (wanted $2)"; }
expect_text() { curl -s --max-time 25 "$base$1" | grep -q -- "$2" && ok "$1 contains '$2'" || bad "$1 lacks '$2'"; }
expect_no_text() { curl -s --max-time 25 "$base$1" | grep -q -- "$2" && bad "$1 contains forbidden '$2'" || ok "$1 free of '$2'"; }

echo "== $mode smoke test against $base"
if [ "$mode" = deployment ]; then
  # Unchanged pages must be byte-identical to the last known-good production artifact.
  # T1 (typography): each HTML page below differs from the db6078f artifact by exactly one added
  # <link rel="stylesheet" href="/assets/typography.css"> (verified by diff); hashes updated for that only.
  expect_hash /policyproof/ 0f71fcd1f52abaea; expect_hash /crossborder/ 51b91ae2fc26202f
  expect_hash /crossborder/how-it-works/ c0b228954f02de04; expect_hash /crossborder/security/ 3fb8cc23da57c84e
  expect_hash /lithotraq/ ac50e13d480b4b55; expect_hash /tools/ 1652dc74bb65d799; expect_hash /creatorops/ e375893d9bffd2d8
  expect_hash /robots.txt e4764de216e52709; expect_hash /llm.txt 9b39a2278a7b559e; expect_hash /lithotraq/llm.txt 8c51b7e43262ae2a
  expect_hash /assets/site.js 9facde77f6246fe3
  expect_hash / ba1d57b3c9af8384   # homepage: db6078f artifact (9081dd1f632fd1b3) + the T1 typography <link> only
else
  # Zone: e-mail obfuscation rewrites some pages, so only e-mail-free pages are compared byte for byte.
  expect_hash /tools/ 1652dc74bb65d799; expect_hash /robots.txt e4764de216e52709; expect_hash /llm.txt 9b39a2278a7b559e; expect_hash /lithotraq/llm.txt 8c51b7e43262ae2a
  expect_code /tools/ai-cost-calculator/ 200; expect_hash /tools/ai-cost-calculator/ 6844f969ae2cd1b3
  expect_code /creatorops/ 301; expect_code /404.html 308
  for p in / /policyproof/ /crossborder/ /crossborder/how-it-works/ /crossborder/security/ /lithotraq/ /tools/; do expect_code "$p" 200; done
fi
# T1: shared stylesheet is served as CSS, linked from the home page, and Labs CSS carries the same tokens.
expect_code /assets/typography.css 200; expect_text /assets/typography.css '--type-size-display'; expect_text / 'href="/assets/typography.css"'
expect_text /labs/assets/labs.css '--type-size-display'; expect_no_text /assets/typography.css 'overflow: hidden'
# Intended changes.
expect_code / 200; expect_text / 'href="/labs/">Labs</a>'
expect_code /sitemap.xml 200; expect_text /sitemap.xml 'https://ncrypt.nz/labs/'; expect_text /sitemap.xml 'https://ncrypt.nz/labs/sandbox-windows-games-linux/'
expect_code /labs/ 200; expect_text /labs/ 'Technical field notes'; expect_no_text /labs/ 'noindex'; expect_no_text /labs/ 'PREVIEW'
expect_text /labs/ 'href="/labs/sandbox-windows-games-linux/"'; expect_text /labs/ 'How to Sandbox Windows Games on Linux'; expect_no_text /labs/ 'Field notes are being prepared'
expect_code /labs/feed.xml 200; expect_text /labs/feed.xml 'http://www.w3.org/2005/Atom'; expect_text /labs/feed.xml 'https://ncrypt.nz/labs/sandbox-windows-games-linux/'
expect_code /labs/assets/labs.css 200; expect_code /labs/admin/ 200; expect_text /labs/admin/ 'noindex'
# The first article (D1): published, indexable, correct metadata, no preview markers.
A=/labs/sandbox-windows-games-linux/
expect_code $A 200; expect_text $A '<h1>How to Sandbox Windows Games on Linux: ClamAV, Proton and Bubblewrap</h1>'
expect_text $A '<link rel="canonical" href="https://ncrypt.nz/labs/sandbox-windows-games-linux/">'; expect_text $A '"@type":"TechArticle"'; expect_text $A '"@type":"BreadcrumbList"'
expect_text $A '"author":{"@type":"Organization","name":"nCrypt Labs"}'
expect_text $A 'article:published_time'; expect_text $A 'class="toc"'; expect_text $A 'rel="noopener noreferrer"'
expect_no_text $A 'noindex'; expect_no_text $A 'PREVIEW'; expect_no_text $A '<script src'; expect_no_text $A 'FIXTURE'
# Fixtures and drafts must never be served.
for p in /labs/template-fixture/ /labs/long-form-stress/ /labs/media/ /labs/media/template-fixture.svg /labs/state-fixture/; do expect_code "$p" 404; done
# No source, tests, docs, content or repository metadata may be served (403 is acceptable on the zone rule).
for p in /scripts/build-public.sh /content/labs/sandbox-windows-games-linux.md /docs/labs/STAGE-A.md /package.json /.github/workflows/labs-policy.yml /labs/admin/../../scripts/build-public.sh; do c=$(code "$p"); case "$c" in 404|403) ok "$p -> $c";; *) bad "$p -> $c (wanted 404/403)";; esac; done
c=$(code /tests/test_routing.py); case "$c" in 404|403) ok "/tests/test_routing.py -> $c";; *) bad "/tests/test_routing.py -> $c";; esac
c=$(code /CNAME); case "$c" in 404|403) ok "/CNAME -> $c";; *) bad "/CNAME -> $c";; esac
expect_code /nonexistent-labs-smoke/ 404
if [ "$mode" = zone ]; then
  loc=$(curl -s -o /dev/null --max-time 25 -w '%{redirect_url}' http://ncrypt.co.nz/); [ "$loc" = "https://ncrypt.nz/" ] && ok "ncrypt.co.nz -> $loc" || bad "ncrypt.co.nz -> $loc"
fi
echo "== $pass passed, $fail failed"
[ "$fail" -eq 0 ]
