---
title: 'First-deploy traps: the R2 endpoint and the runbook in my env file'
slug: first-deploy-traps-env-files-and-r2-endpoints
description: 'The failures on deploy night were not clever bugs. An endpoint URL with a bucket on the end, and prose pasted where only commands should go.'
date: 2027-03-30
author: nCrypt Labs
category: Reliability
tags:
  - Self Hosting
  - Cloudflare R2
  - Runbooks
  - Docker Compose
status: draft
---

I expected deploy night to fail on something interesting. It failed on a URL and on my own clipboard.

## The endpoint with a bucket on the end

The migration step stopped with:

```text
ConfigurationError: STORAGE_S3_ENDPOINT_URL must be an HTTP(S) origin
```

Cloudflare R2 speaks the S3 API, so the `S3` in a setting name is fine. The catch is that the dashboard can show you a URL with the bucket name appended:

```text
https://<account-id>.r2.cloudflarestorage.com/<bucket>
```

My app wants the origin only, with the bucket in its own setting:

```ini
STORAGE_S3_ENDPOINT_URL=https://<account-id>.r2.cloudflarestorage.com
STORAGE_S3_BUCKET=<bucket>
STORAGE_S3_REGION=auto
```

The app's startup validation turned what could have been a confusing upload error weeks later into one clear line on day one.

## The runbook that ran itself into the config

Then Compose refused to read the env file:

```text
line 2: unexpected character "'" in variable name "curl -fsS -H ..."
```

I had pasted a `curl` command into the editor instead of the shell. Later, a whole sentence of instructions ("Fill in these values, save, then run:") landed on line 1 of another env file. Another time a command that reads standard input quietly swallowed the next two commands I'd pasted.

Three habits fixed it:

- **A code block contains only commands.** Explanations go outside it. Anything you can copy, you eventually will.
- **Check the file before using it.** This prints every line that isn't a setting, a comment or blank:

```bash
grep -vnE '^([A-Z0-9_]+=|#|$)' app.env | cut -c1-40
```

- **List empty settings without printing secrets:**

```bash
grep -E '^[A-Z0-9_]+=$' app.env
```

Both should print nothing. The `cut` keeps a long pasted line, which might contain a secret, mostly off the screen.

## Check the prompt

Once, a block meant for the Docker host went into a different server's terminal. It failed harmlessly on `cd`, which was luck. A `cd /opt/app && ...` chain stops there; separate lines carry on in whatever directory you happen to be in.

None of this is sophisticated. It's still what stood between a built image and a working site.

## Author notes

- All errors are from the real deploy; values replaced with placeholders.
- The `grep` patterns assume upper-case setting names; `export FOO=` lines would be flagged, which is intended.
- "Dashboard can show the URL with the bucket appended" is from memory of the R2 UI; verify.
