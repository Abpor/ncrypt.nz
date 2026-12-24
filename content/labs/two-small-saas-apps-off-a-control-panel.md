---
title: 'Moving two small SaaS apps off a hosting control panel'
slug: two-small-saas-apps-off-a-control-panel
description: 'One Compose stack per app, its own database, an existing Cloudflare Tunnel, and nothing copied from the old host.'
date: 2027-03-18
author: nCrypt Labs
category: Homelab
tags:
  - Self Hosting
  - Docker Compose
  - Cloudflare Tunnel
  - Proxmox
status: draft
---

Two of my small web apps were both returning `502`. The hosting control panel they used to live behind was gone, and I wasn't bringing it back.

I had the source in Git, a Proxmox box with a shared Docker VM on it, and a tunnel that already served other things. This is what the rebuild looked like.

## The rules

I set these before touching a server:

- Build only from the Git repository. Nothing comes across from the old host: no code, env files, uploads or database dumps.
- Every secret is new.
- Each app gets its own Compose project, network, database and tunnel route.
- No shared reverse proxy in front.

Starting with empty databases was acceptable here because neither app held data worth keeping. If yours does, this is a different job with a restore plan in it.

## One stack per app

Each app is a Compose file with a database, a one-shot `migrate` service, and the web process. The web process only starts if the migration succeeds:

```yaml
services:
  db:
    image: postgres:16-alpine
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U app -d app"]

  migrate:
    build: .
    command: ["python", "-m", "yourapp.migrate"]
    depends_on:
      db: { condition: service_healthy }
    restart: "no"

  web:
    build: .
    depends_on:
      migrate: { condition: service_completed_successfully }
    ports: ["<internal-ip>:<port>:8000"]
```

Then one command brings it up and waits for health:

```bash
docker compose up -d --build --wait
```

The payoff came early. My first start failed on a bad storage setting, and it failed in `migrate`, with a one-line error, before anything was serving traffic.

## Health checks that know your hostname

Both apps refuse requests for hostnames they don't recognise, which is what you want. It also means a plain `curl` against the IP gets rejected. Send the public name:

```bash
curl -fsS -H 'Host: app.example.com' http://<internal-ip>:<port>/health/ready
```

A version endpoint that reports the commit and the migration state is worth the ten minutes. It answers "what is actually running?" without logging in.

## Reusing the tunnel

I had planned a new tunnel connector on the Docker VM. It turned out the existing one already ran in its own container on the Proxmox host, with an internal network between guests. So the apps listen on their internal address, and each public hostname points at `http://<internal-ip>:<port>`.

That changes who else can reach the app, which needs a firewall rule of its own. Docker makes that less obvious than it sounds.

## What I'd do sooner

- **Build the images somewhere before deploy day.** My development container couldn't run `docker build`, so the first real build happened on the target.
- **Schedule backups as part of the deploy.** The apps were live before the databases had a backup job.
- **Write the runbook as commands only.** Explanatory sentences pasted into a shell, and into an env file, cost more time than any real bug.

The control panel did a lot for me. Replacing it came to two Compose files, two tunnel routes and a short list of things I now have to own.

## Author notes

- Source: the December 2026 rebuild of two apps; app names, domains, IPs and the reason the old host was retired are deliberately left out.
- YAML is a simplified version of the real files, with placeholder names.
- "Backups not yet scheduled" was true when drafted; update if fixed before publishing.
