---
title: 'Private Git dependencies in Docker builds, without leaking the key'
slug: private-git-dependencies-in-docker-builds
description: 'BuildKit SSH mounts, a read-only deploy key and a one-line Git rewrite for the SSH host alias that does not exist inside your build.'
date: 2027-03-09
author: nCrypt Labs
category: Security
tags:
  - Docker
  - BuildKit
  - SSH
  - Git
status: draft
---

My app depends on a shared library in a private repository. On my workstation that just works, because my SSH config knows the way. A Docker build has none of that.

The tempting fixes are copying a key into the image or passing a token as a build argument. Both can leave the credential behind in the image or its history. BuildKit has a better way.

## Give the key to one command, not the image

```dockerfile
# syntax=docker/dockerfile:1.7
FROM python:3.13-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends git openssh-client

# Pin GitHub's host key: copy it from GitHub's published fingerprints page.
RUN mkdir -p -m 700 /root/.ssh && echo "github.com ssh-ed25519 <github-host-key>" > /root/.ssh/known_hosts

COPY pyproject.toml uv.lock ./
RUN --mount=type=ssh uv sync --frozen --no-dev
```

The `--mount=type=ssh` socket exists for that single `RUN`. Use a multi-stage build and copy only the installed environment into the final image, so Git and SSH don't ship either. (Installing `uv` itself is left out above.)

## The alias that only exists on your machine

My lockfile pointed at something like `git@github-mylib:me/mylib.git`. `github-mylib` is a `Host` entry in my own `~/.ssh/config`, used to pick a specific key. Inside the build it is just a hostname that doesn't resolve.

Rather than rewrite the lockfile, tell Git to translate it, for that step only:

```dockerfile
RUN --mount=type=ssh \
    GIT_CONFIG_COUNT=1 \
    GIT_CONFIG_KEY_0="url.ssh://git@github.com/.insteadOf" \
    GIT_CONFIG_VALUE_0="ssh://git@github-mylib/" \
    uv sync --frozen --no-dev
```

No config file is written, so there is nothing to clean up.

## A deploy key on the build host

Make a new key on the machine that builds, and add only the public half to the library repository as a deploy key with write access **off**:

```bash
ssh-keygen -t ed25519 -N '' -f ./build_key
ssh -i ./build_key -o IdentitiesOnly=yes -T git@github.com
```

The second command should greet you with the repository's name. If it says `Permission denied (publickey)`, the key isn't saved on the repository yet. That was exactly my first attempt.

Then load it and build. In the Compose file:

```yaml
build:
  context: .
  ssh: ["default"]
```

```bash
eval "$(ssh-agent -s)" && ssh-add ./build_key
docker compose up -d --build --wait
```

The key is read-only and opens one repository. If the build host is ever compromised, delete that one deploy key.

## Author notes

- Based on the real Dockerfile; repository and alias names are placeholders and the `uv` install step is omitted.
- The key has no passphrase so unattended rebuilds work; decide whether to say more about that trade-off.
- "Not left in the image" rests on BuildKit's design and a multi-stage build; this particular image's layers were not scanned.
