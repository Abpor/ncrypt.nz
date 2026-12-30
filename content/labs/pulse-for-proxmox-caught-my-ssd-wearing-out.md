---
title: 'Pulse for Proxmox: It Caught My SSD Wearing Out'
slug: pulse-for-proxmox-caught-my-ssd-wearing-out
description: 'A new dashboard turned my cheap NVMe drive into a doomsday clock. How to work out how long a drive has left, find what is wearing it out, and plan the swap.'
date: 2027-04-22
author: nCrypt Labs
category: Homelab
tags:
  - Proxmox
  - Homelab
  - Monitoring
  - NVMe
  - Backups
status: draft
---

There is a particular silence that falls when you install a shiny new dashboard, lean in to admire it, and it tells you something you didn't want to know.

Mine was about an SSD. The cheap one. The one holding up the server that does everything. Its remaining life was looking distinctly thin, and the figure had been 12 only the day before.

It was the week for mince pies and switching off. I had acquired a doomsday clock.

## The tool I nearly didn't install

The dashboard was [Pulse](https://github.com/rcourtman/Pulse), a self-hosted monitor for Proxmox. You run it somewhere on your network, connect your nodes, and one page tells you which virtual machines and containers are running, what they're up to, how the backups are doing and who is unhappy. The alerts are configurable, so you decide what counts as unhappy.

I was apprehensive, mostly because I know myself. The [Proxmox community scripts](https://github.com/community-scripts/ProxmoxVE) make adding a container so easy that my homelab grows like a junk drawer. A typical install is one line in a node's shell:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/community-scripts/ProxmoxVE/main/ct/pulse.sh)"
```

That runs a script from the internet as root on your hypervisor, so open the address and read it first.

I connected all three nodes, ignored the Docker section entirely, and went looking for pretty graphs.

## I was watching the wrong drive

I did have a suspect. There's a Netac SSD in the cluster, and if you'd asked me which drive would go first, I'd have pointed at it without looking up.

The Netac was fine. The one fading was the 1 TB Crucial.

That's less a story about brands than about jobs. The Crucial sits in my production node, and a busy Proxmox host never stops scribbling: logs, metrics, cluster state, plus whatever every guest is writing on top. Flash memory survives a finite amount of that. I had bought a budget drive and given it the hardest job in the building.

## How long have I actually got?

A percentage is alarming but not very useful. What I wanted was a date.

First, get the raw numbers from the drive itself, using [smartmontools](https://github.com/smartmontools/smartmontools):

```bash
apt install smartmontools jq
smartctl -a /dev/nvme0
```

Look for **Percentage Used**. It counts *up*, while many dashboards show life *remaining*, which counts *down*. Mix those up and you'll either panic about a new drive or relax about a dying one.

Then do some rough arithmetic. If a drive took this many hours to use this much life, how many hours until it's all gone? Here's a small script for that, written for this article:

```bash
#!/usr/bin/env bash
# nvme-forecast.sh: rough days until rated wear hits 100%
set -euo pipefail
disk="${1:-/dev/nvme0}"

# smartctl uses non-zero exit codes for warnings, so keep its output anyway
json=$(smartctl -a -j "$disk") || true

jq -r '
  .nvme_smart_health_information_log as $h
  | $h.percentage_used as $used
  | $h.power_on_hours as $hours
  | if $used == 0 then "Too little wear to forecast yet"
    elif $used >= 100 then "Past its rated life. Go shopping."
    else "\($used)% used, roughly \($hours / $used * (100 - $used) / 24 | floor) powered-on days left"
    end' <<<"$json"
```

```bash
bash nvme-forecast.sh /dev/nvme0
```

It assumes the future looks like the past, which is optimistic if you keep adding containers. I do keep adding containers.

Hitting 100% doesn't mean the drive dies at midnight. It means the maker's estimate has run out, and you're now relying on goodwill.

## Who is doing all the writing?

A replacement drive in the same seat will wear the same way, so it's worth finding the culprit. Proxmox keeps a write counter for each guest, and you can turn it into a league table:

```bash
pvesh get /cluster/resources --type vm --output-format json \
  | jq -r '.[] | select((.uptime // 0) > 0)
      | [(.diskwrite / .uptime * 86400 / 1e9 | floor), .vmid, .name]
      | @tsv' \
  | sort -rn | head
```

The first column is gigabytes written per day, averaged since each guest started. Containers on some storage types report zero here, so treat a clean record with suspicion.

For the host's own scribbling, `iotop` can add it up over a minute:

```bash
apt install iotop
iotop -b -o -P -a -d 60 -n 2
```

If one chatty guest tops the list, moving its disk elsewhere may buy more time than any amount of worrying.

## The dashboard had more to say

Pulse was only warming up.

**The error nobody would admit to.** Proxmox was spamming the same error repeatedly. I checked the services and timers on the node, and everything looked innocent:

```bash
systemctl --failed
systemctl list-timers --all
journalctl -p err --since "1 hour ago"
```

My best guess is that a task inside Pulse sets off the lookup that causes it. So the detective I hired may also be the one ringing the doorbell and running away. I haven't got to the bottom of it.

**The container that is never full.** At the bottom of the page sat [Pterodactyl Wings](https://github.com/pterodactyl/wings), which runs game servers, with its disk packed to the ceiling. I'd given it a couple of extra gigabytes *the day before*. It had simply expanded to fit, like me at Christmas.

More space clearly wasn't the answer. Something like this shows where it's going, with `130` swapped for your container's ID:

```bash
pct exec 130 -- du -xh --max-depth=3 /var | sort -h | tail -15
```

None of this was broken yet. That's what sold me on Pulse: it finds the things that are *about* to become problems, while you can still be smug about fixing them.

## My escape plan, and why the motherboard hates it

The grown-up solution is a mirror: two NVMe drives, so one can die without an audience. Sadly, I'd also been really cheap on the motherboard. It *has* the feature. You just can't turn it on.

So the plan is a new NVMe drive on standby, and somewhere for the guests to live during the swap. My idea was to install Proxmox *inside a VM* on another machine, join that to the cluster, and migrate everything across.

It sounds daft, but it can work if the outer machine allows nested virtualisation. If that machine is Intel and also runs Proxmox, the check looks like this, with `900` as the VM that will play host:

```bash
cat /sys/module/kvm_intel/parameters/nested   # Y or 1 means yes
qm set 900 --cpu host
```

With real nodes already in the cluster, borrowing their disks is simpler:

```bash
qm migrate 101 node2 --online --with-local-disks
pct migrate 120 node2 --restart
```

The VM moves while running. The container restarts on the other side. Anything tied to physical hardware, like the GTX 1080 Ti in one of my machines, isn't going anywhere.

Before opening the case, save the host's own configuration to a different machine:

```bash
tar czf /mnt/other-machine/pve-config-$(date +%F).tar.gz \
  /etc/pve /etc/network/interfaces /etc/hosts
```

That archive contains private keys, so keep it somewhere private. It holds settings only, not your guests' disks.

## About those backups

This is where I look at my shoes.

I have a Proxmox Backup Server. It runs on a little thin client. It works. At the time of recording, I had never used it to back anything up.

A worn boot drive makes that considerably less funny. The part I'd been unsure about is who's in charge: Proxmox VE runs the schedule, while the backup server stores, deduplicates, verifies and prunes. Once it's added as storage (called `pbs-home` here), a first backup is one command:

```bash
vzdump 101 --storage pbs-home --mode snapshot
```

Later backups send only what changed, which is the incremental behaviour I was after. The dream is to keep them on my TrueNAS share with another copy in the cloud. The dream should also include restoring one as a test, because a backup you've never restored is a rumour:

```bash
pvesm list pbs-home
qmrestore 'pbs-home:backup/vm/101/TIMESTAMP' 9101 --storage local-lvm --unique
```

That restores to a *new* ID, `9101`, so the original is left alone. Don't start both at once if they share an IP address.

## What I'd build next, if the clock allows

The rest of the lab is behaving. I've switched off a few things I wasn't using. The 64 GB of memory sits around the low to mid 50s with a few things running, which feels about right, though I'd never refuse more.

What I really want is a travel router: tiny enough to strap to the back of a phone, with a VPN home for dodgy Wi-Fi and a couple of M.2 slots. I'd film overseas, drop the footage on it, and let it sync back to the NAS. [Syncthing](https://github.com/syncthing/syncthing) looks like a natural fit for that last part. If you've built one that ties into Proxmox, I'd love to hear about it.

First, though, I have a drive to order.

If you run Proxmox on a cheap SSD, go and ask it how it's feeling. Mine had been trying to tell me for a while. It just needed a dashboard to say it loudly enough.
