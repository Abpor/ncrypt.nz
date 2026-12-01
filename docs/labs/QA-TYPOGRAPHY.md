# Labs typography QA

## Automated evidence

`tests/labs/typography.test.mjs` reads the shipped CSS and generated HTML. It verifies the heading word-boundary reset, balanced wrapping, a 52rem article-header measure, explicit mobile/tablet/desktop breakpoints, and one generated H1 without `<br>`, `&shy;`, or a soft hyphen for both the real “Bubblewrap” title and the long-form “Reproducible” fixture. This is structural evidence, not proof of rendered line breaks.

The browser-ready preview was generated successfully at `tests/.tmp-export/export` with:

```sh
LABS_EXPORT_DIR="$PWD/tests/.tmp-export/export" node --test tests/labs/export-preview.test.mjs
```

## Headless Chromium retry — 2 December 2026

Serving the export over loopback was attempted first so the generated root-relative links would resolve:

```sh
python3 -m http.server 0 --bind 127.0.0.1 --directory tests/.tmp-export/export
```

It failed before binding with `PermissionError: [Errno 1] Operation not permitted`. The fallback used `file://`, `--allow-file-access-from-files`, and worktree-local browser state. The regular Chromium retry was:

```sh
mkdir -p tests/.tmp-chrome/profile docs/labs/screenshots
HOME="$PWD/tests/.tmp-chrome" TMPDIR="$PWD/tests/.tmp-chrome" XDG_CONFIG_HOME="$PWD/tests/.tmp-chrome" /root/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome --headless=new --no-sandbox --disable-gpu --disable-crash-reporter --disable-breakpad --disable-dev-shm-usage --no-first-run --no-zygote --allow-file-access-from-files --host-resolver-rules="MAP * 127.0.0.1, EXCLUDE localhost" --user-data-dir="$PWD/tests/.tmp-chrome/profile" --force-device-scale-factor=1 --hide-scrollbars --screenshot="$PWD/docs/labs/screenshots/article-top-1440.png" --window-size=1440,900 "file://$PWD/tests/.tmp-export/export/labs/sandbox-windows-games-linux/index.html"
```

It terminated with status 133 after `[ERROR:third_party/crashpad/crashpad/util/linux/socket.cc:45] setsockopt: Operation not permitted (1)`. The headless shell retry was:

```sh
mkdir -p tests/.tmp-chrome/shell-profile
HOME="$PWD/tests/.tmp-chrome" TMPDIR="$PWD/tests/.tmp-chrome" XDG_CONFIG_HOME="$PWD/tests/.tmp-chrome" /root/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell --headless=new --no-sandbox --disable-gpu --disable-crash-reporter --disable-breakpad --disable-dev-shm-usage --no-first-run --no-zygote --allow-file-access-from-files --host-resolver-rules="MAP * 127.0.0.1, EXCLUDE localhost" --user-data-dir="$PWD/tests/.tmp-chrome/shell-profile" --force-device-scale-factor=1 --hide-scrollbars --screenshot="$PWD/docs/labs/screenshots/article-top-1440.png" --window-size=1440,900 "file://$PWD/tests/.tmp-export/export/labs/sandbox-windows-games-linux/index.html"
```

It also terminated with status 133, reporting `[FATAL:content/browser/sandbox_host_linux.cc:41] Check failed: . shutdown: Operation not permitted (1)`. The last-resort retries were:

```sh
mkdir -p tests/.tmp-chrome/single-profile tests/.tmp-chrome/shell-single-profile
HOME="$PWD/tests/.tmp-chrome" TMPDIR="$PWD/tests/.tmp-chrome" XDG_CONFIG_HOME="$PWD/tests/.tmp-chrome" /root/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome --headless=new --no-sandbox --disable-gpu --disable-crash-reporter --disable-breakpad --disable-dev-shm-usage --no-first-run --no-zygote --single-process --allow-file-access-from-files --host-resolver-rules="MAP * 127.0.0.1, EXCLUDE localhost" --user-data-dir="$PWD/tests/.tmp-chrome/single-profile" --force-device-scale-factor=1 --hide-scrollbars --screenshot="$PWD/docs/labs/screenshots/article-top-1440.png" --window-size=1440,900 "file://$PWD/tests/.tmp-export/export/labs/sandbox-windows-games-linux/index.html"
HOME="$PWD/tests/.tmp-chrome" TMPDIR="$PWD/tests/.tmp-chrome" XDG_CONFIG_HOME="$PWD/tests/.tmp-chrome" /root/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell --headless=new --no-sandbox --disable-gpu --disable-crash-reporter --disable-breakpad --disable-dev-shm-usage --no-first-run --no-zygote --single-process --allow-file-access-from-files --host-resolver-rules="MAP * 127.0.0.1, EXCLUDE localhost" --user-data-dir="$PWD/tests/.tmp-chrome/shell-single-profile" --force-device-scale-factor=1 --hide-scrollbars --screenshot="$PWD/docs/labs/screenshots/article-top-1440.png" --window-size=1440,900 "file://$PWD/tests/.tmp-export/export/labs/sandbox-windows-games-linux/index.html"
```

The regular binary repeated the Crashpad `setsockopt` failure and the shell repeated the sandbox-host shutdown failure. Both again exited 133. Every failure occurred before page rendering, so the file-URL styling fallback could not be assessed. No screenshot was created, copied, or fabricated.

## Viewport result matrix

| Page / region | Viewport | Capture result | Heading-wrap observation |
| --- | --- | --- | --- |
| Real article title block | 1440×900 | Not captured: browser startup blocked | Not visually reviewed |
| Real article title block | 1024×768 | Not captured: browser startup blocked | Not visually reviewed |
| Real article title block | 820×1180 | Not captured: browser startup blocked | Not visually reviewed |
| Real article title block | 390×844 | Not captured: browser startup blocked | Not visually reviewed |
| Real article title block | 360×800 | Not captured: browser startup blocked | Not visually reviewed |
| Labs landing page | 1440×900 | Not captured: browser startup blocked | Not visually reviewed |
| Labs landing page | 390×844 | Not captured: browser startup blocked | Not visually reviewed |
| Long-form fixture title | 1440×900 | Not captured: browser startup blocked | Not visually reviewed |
| Long-form fixture title | 390×844 | Not captured: browser startup blocked | Not visually reviewed |
| Real article code and table | 390×3000 | Not captured: browser startup blocked | Not visually reviewed |

Manual verification must therefore cover every row. For the code/table view, open the real article at `#the-stack-we-used` and `#step-1-scan-before-launching`; for the stress title, open `/labs/long-form-stress/`. Confirm headings wrap only at word boundaries, neither “Bubblewrap” nor “Reproducible” becomes a lone orphan word, intentional hero `<br>` behavior remains, and table/code overflow is contained.
