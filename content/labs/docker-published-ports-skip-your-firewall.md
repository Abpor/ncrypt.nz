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

The site was up. The health check was green, the tunnel was carrying visitors to it, and I was at the stage of the evening where you lean back in the chair and admire a terminal.

Then I looked at one line in my Compose file and asked it a question I should have asked an hour earlier. The tunnel can reach this port. Who else can?

The answer was everybody on the internal network. I had fitted a very good front door and left the side of the house off.

## How I ended up with a side entrance

If you run a tunnel connector such as [cloudflared](https://github.com/cloudflare/cloudflared) on the same machine as your app, life is simple. Publish the app on `127.0.0.1`, point the tunnel at it, and nothing outside that machine can knock.

I don't have that. My connector lives in its own container on a Proxmox host, and my apps run in Docker on a separate virtual machine. To the connector, the app's `127.0.0.1` is somebody else's localhost. The two have to meet on the internal network between guests.

So I published the port on the VM's internal address. Here's a cut-down version, with `INTERNAL_IP` standing in for the real one and 8101 as an example port:

```yaml
services:
  web:
    build: .
    restart: unless-stopped
    ports:
      - "INTERNAL_IP:8101:8000"
```

On the tunnel side, a typical route looks like this:

```yaml
ingress:
  - hostname: app.example.com
    service: http://INTERNAL_IP:8101
  - service: http_status:404
```

It worked first time, which should have made me suspicious.

Binding to an internal address feels like security, and it does help: the port isn't listening on every interface the machine owns. But it only decides **where** the port listens. It says nothing about **who** may connect. Every other guest on that network could talk to my app over plain HTTP, skipping everything the tunnel does in front.

## The forged name badge

"So what?" says the tired part of the brain. "They're all my machines."

They are, until one of them runs something with a hole in it. And there was a more specific problem. Behind a Cloudflare tunnel, every request arrives from the connector, so apps commonly learn the visitor's real address from a header, `CF-Connecting-IP`. A rate limiter might pick its key with something like this:

```python
def rate_limit_key(request):
    return request.headers.get("cf-connecting-ip") or request.client.host
```

That's reasonable if every request came through the tunnel. If a neighbour can reach the port directly, the header is just a name badge they wrote themselves:

```bash
curl -H 'Host: app.example.com' \
     -H 'CF-Connecting-IP: ANY_ADDRESS_I_LIKE' \
     http://INTERNAL_IP:8101/
```

Change the badge on every request and the rate limiter meets a delightful new visitor each time.

## The firewall rule that does nothing, confidently

The reflex is to reach for the host firewall. On an Ubuntu machine, that's probably `ufw`:

```bash
sudo ufw deny 8101/tcp
sudo ufw status verbose
```

The status output will show your rule, looking very official. The port will stay open.

This isn't a bug in either tool. They're working in different parts of the building. When a packet arrives, Linux decides whether it's for the machine itself or needs passing along to somewhere else:

```text
packet arrives
     |
nat PREROUTING    Docker rewrites INTERNAL_IP:8101 to CONTAINER_IP:8000
     |
routing decision
     |
     +-- for this machine --> INPUT    (where your ufw rule waits)
     |
     +-- for elsewhere ----> FORWARD --> DOCKER-USER --> Docker's rules --> container
```

Docker rewrites the destination before the routing decision. By the time Linux asks "is this for me?", the honest answer is no, it's for a container. The packet takes the `FORWARD` path, and your rule stands guard at `INPUT`, waiting for a visitor who has already gone round the side.

You can see the rewrite for yourself:

```bash
sudo iptables -t nat -S DOCKER
```

Somewhere in there will be a line roughly like this:

```text
-A DOCKER -d INTERNAL_IP/32 ! -i br-xxxx -p tcp -m tcp --dport 8101 -j DNAT --to-destination CONTAINER_IP:8000
```

## The room Docker left for you

You could edit Docker's own chains, but [Docker](https://github.com/moby/moby) manages those and will happily rewrite them. Instead it provides a chain called `DOCKER-USER`, which forwarded packets visit before Docker's own rules, and which is meant for yours.

First, find the name of the interface that holds the internal address:

```bash
ip -br addr
```

Then allow the tunnel host and drop everybody else:

```bash
sudo iptables -I DOCKER-USER -i INTERNAL_IF ! -s TUNNEL_IP \
  -p tcp -m conntrack --ctorigdstport 8101 -j DROP
```

Read aloud: if it came in on the internal interface, and it's **not** from the tunnel host, and it originally asked for port 8101, drop it.

"Originally" is carrying the whole sentence. The obvious version uses `--dport 8101`, and it matches nothing, because the packet has already been rewritten and now says 8000. You could match `--dport 8000`, but then you'd catch every container on that VM that uses 8000 inside, and plenty do.

`--ctorigdstport` asks the kernel's connection tracker what the client wanted before Docker changed the label. With the `conntrack` tool installed, you can look at the same record:

```bash
sudo conntrack -L -p tcp --orig-port-dst 8101
```

Each entry shows both sides of the story: the address the client asked for, and the container that answered.

## Two locks, no keys

The `! -s` trick works for exactly one allowed host. Say you later add a second connector and, sensibly, a second rule:

```text
drop everything that is not TUNNEL_A
drop everything that is not TUNNEL_B
```

Tunnel A isn't tunnel B, and tunnel B isn't tunnel A. You've now blocked everyone, including yourself, with impeccable logic.

For several hosts, remove the single-host rule and use one drop with exceptions above it. `-I` inserts at the top, so add the drop first:

```bash
sudo iptables -I DOCKER-USER -i INTERNAL_IF -p tcp \
  -m conntrack --ctorigdstport 8101 -j DROP
sudo iptables -I DOCKER-USER -i INTERNAL_IF -s TUNNEL_A -p tcp \
  -m conntrack --ctorigdstport 8101 -j RETURN
sudo iptables -I DOCKER-USER -i INTERNAL_IF -s TUNNEL_B -p tcp \
  -m conntrack --ctorigdstport 8101 -j RETURN
```

`RETURN` means "no objection from me", and hands the packet on to Docker's rules as usual.

## Making it survive a reboot

A rule typed by hand lives in memory. Reboot, and the side of the house is off again, with no error to tell you.

My answer was a one-shot systemd unit tied to Docker. This is a slightly tidier version of it, with the settings in `/etc/default/app-fw`:

```ini
IFACE=CHANGE_ME
TUNNEL_IP=CHANGE_ME
PORTS="8101 8102"
```

The script goes in `/usr/local/sbin/app-fw`. It checks for each rule before adding it, so running it twice doesn't leave you with two copies:

```sh
#!/bin/sh
set -eu
: "${IFACE:?}" "${TUNNEL_IP:?}" "${PORTS:?}"

for port in $PORTS; do
  set -- -i "$IFACE" ! -s "$TUNNEL_IP" -p tcp \
    -m conntrack --ctorigdstport "$port" -j DROP
  iptables -w -C DOCKER-USER "$@" 2>/dev/null ||
    iptables -w -I DOCKER-USER "$@"
done
```

And the unit, in `/etc/systemd/system/app-fw.service`:

```ini
[Unit]
Description=Only the tunnel host may reach the app ports
After=docker.service
PartOf=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
EnvironmentFile=/etc/default/app-fw
ExecStart=/usr/local/sbin/app-fw

[Install]
WantedBy=docker.service
```

`WantedBy` starts it whenever Docker starts, and `PartOf` restarts it when Docker restarts. Switch it on:

```bash
sudo chmod 755 /usr/local/sbin/app-fw
sudo systemctl daemon-reload
sudo systemctl enable --now app-fw
```

Two small print items. If the tunnel's address changes, delete the old rule (the same command with `-D` instead of `-I`), or you'll have built the two locks from the last section. And because the unit runs after Docker, containers that start automatically may be reachable for a moment at boot before the rule lands.

## A green tick is only half a test

From the tunnel host, this should succeed:

```bash
curl -fsS --max-time 5 -H 'Host: app.example.com' \
  http://INTERNAL_IP:8101/health/ready
```

Lovely. It also proves nothing about the firewall, because it worked before there was one. The test that matters is from any **other** guest on the network:

```bash
curl -sS --max-time 5 -o /dev/null -w 'HTTP %{http_code}\n' \
  -H 'Host: app.example.com' http://INTERNAL_IP:8101/health/ready
echo "curl exit code: $?"
```

You're hoping for failure, but the right kind:

- **Exit code 28, a timeout:** the packet was dropped. This is the one you want.
- **Exit code 7, couldn't connect:** probably nothing is listening. Your app may be down, which is secure in its own way.
- **Any HTTP status, even an error:** the request got in. The app turned it away, not the firewall.

That last one is sneaky. My apps refuse hostnames they don't recognise, so forgetting the `Host` header gets you a rejection that looks a lot like success.

Don't test from the Docker VM itself, either. That traffic doesn't arrive on the internal interface, so the rule never sees it.

Afterwards, ask the rule whether it did any work:

```bash
sudo iptables -L DOCKER-USER -n -v --line-numbers
```

The packet counter beside the `DROP` should have gone up. Then restart Docker, which will briefly interrupt your containers, and check that the rule is still there, once:

```bash
sudo systemctl restart docker
sudo iptables -S DOCKER-USER
```

Now the confession. At the time of writing I've run the first test, the cheerful one, on the real setup. The blocked-neighbour test and the reboot are still on my list. I know. I've just written several paragraphs about why that's the wrong half to have done.

## Before you copy this

- **IPv6:** these rules cover IPv4. If you publish a port on IPv6 too, you need matching `ip6tables` rules.
- **nftables:** `DOCKER-USER` belongs to Docker's iptables backend. If you've switched Docker to its newer nftables backend, you need a different approach.
- **Simplest of all:** if your connector can run beside the app, on the same Docker network, don't publish the port. The safest side entrance is a wall.

If you can't do that, it comes down to one rule, one script and one small unit. The internal address decides where the door is. `DOCKER-USER` decides who gets to use it.

I'm off to go and knock on it from the neighbour's side.
