#!/bin/sh
set -eu

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
output="$root/public"

[ "$output" = "$root/public" ] || exit 1
rm -rf "$output"
mkdir -p "$output"

for path in \
  404.html \
  apple-touch-icon.png \
  assets \
  favicon.ico \
  guides \
  creatorops \
  crossborder \
  index.html \
  it-ownership-register \
  law-firm-ai-it-makeover \
  lithotraq \
  llm.txt \
  policyproof \
  privacy \
  restore-toolkit \
  robots.txt \
  shop \
  sitemap.xml \
  studio-toolkit \
  tools
do
  cp -R "$root/$path" "$output/$path"
done

node "$root/scripts/build-labs.mjs"
