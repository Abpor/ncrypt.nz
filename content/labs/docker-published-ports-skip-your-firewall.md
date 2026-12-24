---
title: 'Docker published ports skip your firewall: use DOCKER-USER'
slug: docker-published-ports-skip-your-firewall
description: 'Binding to an internal IP limits where a container port listens, not who can reach it. A small DOCKER-USER rule that survives reboots does the rest.'
date: 2027-03-23
author: nCrypt Labs
category: Security
tags:
  - Docker
  - iptables
  - Firewall
  - Self Hosting
status: draft
---

My tunnel connector runs in one container on Proxmox, and my apps run in Docker on a separate VM. So the apps can't listen on `127.0.0.1`: the tunnel has to reach them over the internal network.

The easy change is to publish on the internal address:

```yaml
ports: ["<internal-ip>:<port>:8000"]
```

Now the port only listens on that interface. But every other guest on that network can also reach it, over plain HTTP, skipping everything the tunnel does in front.

## Why the usual firewall rule doesn't help

Docker handles published ports with NAT rules, and the traffic is forwarded to the container. It never passes through the `INPUT` chain, which is where most host firewall rules (and tools such as `ufw`) do their filtering. Docker provides the `DOCKER-USER` chain for your own rules.

## The rule

Allow only the tunnel host, and drop everyone else arriving on the internal interface:

```bash
iptables -I DOCKER-USER -i <internal-if> ! -s <tunnel-ip> \
  -p tcp -m conntrack --ctorigdstport <published-port> -j DROP
```

The part that catches people is `--ctorigdstport`. By the time the packet reaches `DOCKER-USER`, the destination has been rewritten to the container's port. `--dport 8000` would match the container side; `--ctorigdstport` matches the port the client actually asked for.

## Making it stick

A rule added by hand is gone after a reboot. A one-shot unit tied to Docker puts it back:

```ini
[Unit]
Description=Only the tunnel host may reach the app ports
After=docker.service
PartOf=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/sbin/iptables -I DOCKER-USER -i <internal-if> ! -s <tunnel-ip> -p tcp -m conntrack --ctorigdstport <published-port> -j DROP

[Install]
WantedBy=docker.service
```

```bash
systemctl daemon-reload && systemctl enable --now app-fw
```

## Test both directions

From the tunnel host, the request should work:

```bash
curl -fsS -H 'Host: app.example.com' http://<internal-ip>:<port>/health/ready
```

From any other guest on the same network, the same command should time out. Run both. The first only tells you that you haven't broken anything, not that the rule blocks anyone.

One more consequence: if your app trusts a client-address header such as `CF-Connecting-IP` for rate limiting, anyone who can reach the port directly can forge it. The rule above is what makes that trust reasonable.

## Author notes

- The allowed-host path was tested on the real setup. **The blocked-from-another-guest path was not**: run it before publishing.
- Survival across a reboot and a Docker restart was not tested.
- Rule assumes IPv4; an IPv6-published port needs `ip6tables` rules too.
