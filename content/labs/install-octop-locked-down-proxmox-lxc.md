---
title: Installing Octop in a Locked-Down Proxmox LXC (and What Migrates In)
slug: install-octop-locked-down-proxmox-lxc
description: 'Installing the self-hosted Octop AI assistant in an unprivileged Proxmox LXC: the evdev build failure, a systemd service, a default-deny firewall, and migration options.'
date: 2026-12-18
author: nCrypt Labs
category: AI
tags:
  - Octop
  - AI Agents
  - Proxmox
  - LXC
  - Homelab
  - Self Hosting
  - Security
  - Firewall
status: published
---

*A build log, not a review. I installed Octop and contained it, then stopped before connecting a model provider or any chat channel. What I observed is labelled as observed. What I only read in the documentation is labelled as documented.*

My earlier piece on agent orchestration ended with a plan to trial Octop first. This is the first half of that trial: getting it running in its own container, and making sure a Tencent-built agent platform can only reach what I decide it can reach. It never reached the second half, where a model provider is connected and the routing gets tested.

## What Octop is

[Octop](https://github.com/TencentCloud/Octop) is an open-source, self-hosted AI assistant from Tencent Cloud. It is multi-user and multi-agent. One Python process serves the web console, the CLI, chat channels and scheduled jobs, on port 8088 by default. Data lives under `~/.octop/` in SQLite unless you switch to PostgreSQL. I installed version 1.0.2.

It needs a few GB of RAM and no GPU, and it has no kernel or USB requirements. That made an unprivileged LXC a better fit than a virtual machine. A VM would only be worth it if you plan to use its Docker sandbox or remote-desktop features, which I did not try.

## Step 1: the container

On the Proxmox host:

```bash
pveam update
pveam download local debian-12-standard_12.12-1_amd64.tar.zst

pct create 140 local:vztmpl/debian-12-standard_12.12-1_amd64.tar.zst \
  --hostname octop --unprivileged 1 --features nesting=1 \
  --cores 2 --memory 4096 --swap 512 \
  --rootfs local-lvm:20 \
  --net0 name=eth0,bridge=vmbr0,ip=dhcp \
  --onboot 1 --start 1
```

That is 2 cores, 4 GB of RAM and 20 GB of disk. `nesting=1` only matters if you add Docker later. Inside the container, as root:

```bash
apt update && apt -y upgrade
apt -y install curl ca-certificates git sudo
adduser --disabled-password --gecos "" octop
```

Run Octop as that unprivileged user, never as root. It can run shell tools and drive a browser, so its privileges are the blast radius.

## Step 2: the installer, and the build that fails

Download the installer, read it, then run it as the `octop` user:

```bash
curl -fsSL https://download.octop.cloud/octop/scripts/install.sh -o ~/install.sh
less ~/install.sh
bash ~/install.sh
```

The installer provisions its own Python 3.12 through uv, so the container's Python does not matter.

**Observed:** on a stock Debian 12 container, the first attempt fails and looks as if it has hung. The cause is a dependency chain: `octop` depends on `octop-harness[all]`, which depends on `pynput`, which depends on `evdev`. There is no prebuilt wheel, so pip tries to compile it and stops with a message about missing `linux/input.h` headers. The error message suggests installing kernel headers for your running kernel. In a container that is the wrong fix, because the kernel belongs to the host.

The fix is the userspace headers and a compiler, installed as root:

```bash
apt -y install build-essential python3-dev linux-libc-dev
```

Then re-run the installer. After the failure it also retries against another package mirror, which is why it seems stuck for a while.

**Observed, and worth knowing:** the installer's log showed it falling back to `mirrors.cloud.tencent.com` for Python packages, and downloading the Playwright Chromium build from `cdn.npmmirror.com`. I did not verify the packages against pypi.org. If supply chain matters to you, install into a venv from pypi.org with hashes instead of trusting the default.

## Step 3: initialise and run

```bash
octop init
octop run --host 0.0.0.0 --port 8088
```

The default bind is `127.0.0.1`, so a container needs the explicit `--host` to be reachable from your network. The current [quickstart](https://docs.octop.cloud/en/guide/quickstart) describes a one-time password in `~/octop-login.txt` for the first-run wizard. Follow whichever flow your version presents.

**Observed:** the console opened in Chinese. English is a setting under the settings menu.

## Step 4: run it as a service

```bash
octop service start
octop service status
```

**Observed:** this registers a systemd user unit, enabled and active, listening on `0.0.0.0:8088`, with a healthy `/api/health`. It also prints `Failed to execute /usr/bin/pkttyagent`, which is harmless noise from a missing polkit helper.

A user service may not start at boot until that user has logged in. Lingering fixes that, but **observed:** running `loginctl enable-linger octop` as the `octop` user fails with "Access denied". Run it as root instead:

```bash
loginctl enable-linger octop
```

I did not complete the reboot test that would prove the service comes back unattended, so treat that part as unverified.

**One security note, observed:** the service log printed a login token in the query string of a WebSocket request. Do not paste Octop logs into tickets or forums.

## Step 5: contain it

I did not want to rely on Octop being well behaved, so I applied a default-deny firewall outside the container, in the Proxmox firewall. Root inside the container can change rules inside it. It cannot change the host's.

Enable the firewall at datacenter level first, then create `/etc/pve/firewall/140.fw`:

```ini
[OPTIONS]
enable: 1
policy_in: DROP
policy_out: DROP
log_level_out: info

[RULES]
IN ACCEPT -source 192.168.1.50 -p tcp -dport 8088
IN ACCEPT -source 192.168.1.50 -p tcp -dport 22
OUT ACCEPT -dest 192.168.1.9 -p udp -dport 53
OUT ACCEPT -dest 192.168.1.9 -p tcp -dport 53
```

Replace `192.168.1.50` with your workstation and `192.168.1.9` with your LAN resolver. Then turn the firewall on for the container's interface (`firewall=1` on `net0`).

Two traps, both **observed**:

1. **The resolver is not always the gateway.** I first allowed DNS to the router, and every lookup failed. The firewall log showed the container asking a different LAN address on port 53. Check `/etc/resolv.conf` inside the container before writing the rule.
2. **DHCP stops working once outbound is dropped.** Lease renewal needs outbound traffic. Give the container a static address and keep its MAC, or it can lose its address when the lease expires. A precaution I took rather than a failure I hit: `pct set --net0` without `hwaddr=` can assign a new MAC.

Test it from the host:

```bash
pct exec 140 -- getent hosts example.com            # resolves
pct exec 140 -- curl -sS -m 5 https://example.com   # must time out
grep veth140i0-OUT /var/log/pve-firewall.log        # shows the drops
```

**Observed:** DNS resolved, the HTTPS connection timed out, and the drops appeared in the log. The address it tried first was IPv6, so IPv6 egress was blocked too.

Proxmox rules match IP addresses, not domain names. If you later allow a model provider, either maintain an IP list or put a proxy such as squid in front and allow the container to reach only the proxy.

### What I did not verify

I planned to leave the container idle for a day and read the firewall log for any destination it tried to reach. I did not get to that, so I cannot tell you whether Octop sends telemetry. The documentation I read makes no telemetry statement, but silence is not proof. The repository's configuration documentation does list outbound origins it contacts by default: a plugin and expert catalog at `octop.cloud`, a market download origin at `download.octop.cloud`, and a skill market at `api.skillhub.cn`. Setting the portal origin to empty disables its catalog, but the skill-market variables fall back to their defaults when empty, so a firewall is the only thing that blocks those.

## Hardening beyond the firewall

None of this is tested, but it follows from how Octop works:

- Keep tool approval on, and do not give a front-door agent shell or file tools. The documented team coordinator only gets agent-listing, delegation and memory tools.
- Run nothing sensitive in the container: no credentials, no mounts to other hosts, no route to your management network.
- Treat anything Octop ingests as untrusted input. A note, a web page or a document can carry instructions. Default-deny egress is the control that limits what an injected instruction can send out.
- If you want a coding agent behind it, put that agent on a different machine and let Octop reach it over SSH with a key restricted to one forced command. Do not install the agent's credentials in the Octop container.

## Migrating data in: what the documentation says

I did not test any import, so this section is what the Octop documentation states.

**Documented migrations exist for three tools.** The documentation has pages for migrating from LightClaw, OpenClaw and Hermes Agent. I read only the OpenClaw page. It describes a CLI:

```bash
octop agent create assistant
octop migrate openclaw --agent <ID> --dry-run
octop migrate openclaw --agent <ID>
```

Per that page, it carries over model providers, persona and memory files such as `AGENTS.md`, `SOUL.md` and `MEMORY.md`, skills, MCP servers, and chat channels (left disabled). It does not carry over scheduled jobs, SSE-based MCP servers, OAuth-only model accounts or unsupported channels. The page does not say whether conversation history is migrated. `--dry-run` writes nothing, and the source stays read-only.

**There is no documented importer for ChatGPT exports, Claude Code transcripts, Paperclip or Obsidian.** For those, the documented route is the knowledge base: you upload files, and agents retrieve passages from them. It accepts Markdown, text, HTML, JSON, YAML, spreadsheets, PDF, Word and PowerPoint. By default, each knowledge base holds 100 documents, each upload is capped at 100 MB, and each person can create up to 20 knowledge bases. A folder of Markdown notes would fit those limits, though a large vault might not. That is my inference, not something the page promises.

**The embedding choice decides where your notes go.** An administrator picks either local ONNX embedding, which indexes on the host, or online embedding through a model provider you have configured. The page does not mention Ollama. If your notes are private, local ONNX keeps them on the machine and online embedding sends text to a provider. Changing the embedding model rebuilds every index.

**Separation is possible.** Octop has per-user isolation, with separate agents, workspaces and knowledge bases per user. Sharing is opt-in. If you want personal and business material kept apart, separate users are cleaner than one user with many knowledge bases.

**Backup.** The documentation has a [Backup and Restore](https://docs.octop.cloud/en/guide/guides/backup-restore) page and a CLI `octop backup`. Take one before any cross-version upgrade. On the Proxmox side, `vzdump` of the finished container was about 930 MB compressed, from roughly 2.9 GiB of data, most of it the Chromium download.

## Where I stopped

The container, the service and the lockdown all worked. I stopped before adding a model provider, a chat channel or any imported data, so I have nothing to say about how well Octop routes work, how much it costs in tokens, or how it behaves under prompt injection. If you build on this, those are the open questions, and the telemetry check is the first.

## Sources

- [Octop repository](https://github.com/TencentCloud/Octop) and [documentation](https://docs.octop.cloud/en/guide/introduction)
- [Quickstart](https://docs.octop.cloud/en/guide/quickstart) and [knowledge concepts](https://docs.octop.cloud/en/guide/concepts/knowledge)
- [Migrating from OpenClaw](https://docs.octop.cloud/en/guide/migrate/openclaw), [Hermes Agent](https://docs.octop.cloud/en/guide/migrate/hermes) and [LightClaw](https://docs.octop.cloud/en/guide/migrate/lightclaw)
- [Backup and Restore](https://docs.octop.cloud/en/guide/guides/backup-restore)
