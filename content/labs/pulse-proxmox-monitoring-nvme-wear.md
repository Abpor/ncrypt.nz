---
title: 'Pulse, a Free Proxmox Monitor, Caught My Boot NVMe Wearing Out'
slug: pulse-proxmox-monitoring-nvme-wear
description: 'I installed Pulse to admire my Proxmox cluster. It showed me a worn boot drive, a flood of errors and a disk that eats every gigabyte I give it.'
date: 2027-01-19
author: nCrypt Labs
category: Homelab
tags:
  - Proxmox
  - Homelab
  - Monitoring
  - Pulse
  - NVMe
  - Proxmox Backup Server
status: draft
---

Yesterday the number said 12. Today it didn't.

They grow up so fast.

The number was the wear reading on the NVMe drive in my main Proxmox server, the one that does everything. I had bought that drive because it was cheap. I was now looking at a small doomsday clock, just before the Christmas holidays, on a dashboard I had nearly not bothered to install.

## I only wanted a nice dashboard

[Pulse](https://github.com/rcourtman/Pulse) is a self-hosted monitor for Proxmox. It runs somewhere on your network, your nodes report to it, and one page shows which virtual machines and containers are running, what they're up to and which ones are unhappy.

I was apprehensive. The [Proxmox community scripts](https://github.com/community-scripts/ProxmoxVE) make installing a new container so easy that you can acquire a dozen services before asking whether you need one. But a dashboard is hard to resist. It looks like work.

A typical install, run as root on a Proxmox node, is one line:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/community-scripts/ProxmoxVE/main/ct/pulse.sh)"
```

That runs a script from the internet as root on your hypervisor, so read it first. If you'd rather keep it in Docker, something like this does the job:

```yaml
services:
  pulse:
    image: rcourtman/pulse:latest
    ports:
      - "7655:7655"
    volumes:
      - pulse_data:/data
    restart: unless-stopped

volumes:
  pulse_data:
```

Then you open port 7655 in a browser and connect your nodes. Soon all three of mine were reporting in. I sat back to admire my empire, and the empire handed me a list of complaints.

## The wrong drive was dying

I did have a drive I was worried about. It was a Netac, and I fully expected it to go first.

It was fine. The one running low was the 1 TB Crucial.

In hindsight, that's less a verdict on the brand than on its job. The Crucial lived in my production node, and Proxmox is never truly idle. It writes logs, metrics and cluster state, and every guest on top adds its own databases and logs. Flash memory only takes so many writes, and I'd put a budget drive in the busiest seat in the house.

If you want to see who is doing the writing on your own node, `pidstat` will watch for a minute and name names:

```bash
apt install sysstat
pidstat -d 60 1
```

## Is 12 good or bad?

Here is a trap worth knowing about. Some tools show how much of a drive's life has been *used*. Others show how much is *left*. So "12%" is either a drive in its youth or a drive writing its will, and a dashboard glance won't always tell you which.

Ask the drive itself:

```bash
apt install smartmontools
smartctl -a /dev/nvme0
```

Three lines matter most:

- **Percentage Used** counts up from zero. It's the maker's estimate of rated life consumed, and it can go past 100.
- **Available Spare** counts down from 100. These are the spare blocks that replace worn ones.
- **Media and Data Integrity Errors** should be zero, and you'd like it to stay there.

Reaching 100% used doesn't mean the drive stops that afternoon. It means you've had what you paid for, and everything after that is a favour.

The single reading isn't what rattled me, though. It was the *movement*. A drive that sits at the same figure for months is furniture. A drive that changes overnight is a calendar.

So here's a small script to keep that calendar. I wrote it for this article, so treat it as a starting point:

```bash
#!/usr/bin/env bash
# /usr/local/bin/nvme-wear.sh (needs smartmontools and jq)
set -euo pipefail
LOG=/var/log/nvme-wear.csv

for disk in /dev/nvme[0-9]; do
  [[ -e $disk ]] || continue
  # smartctl exits non-zero for warnings too, so keep its output anyway
  json=$(smartctl -a -j "$disk") || true
  jq -r --arg day "$(date +%F)" '
    . as $d
    | .nvme_smart_health_information_log
    | [ $day, $d.model_name, .percentage_used, .available_spare,
        (.data_units_written * 512000 / 1e12 | floor) ]
    | @csv' <<<"$json" >>"$LOG"
done
```

The last column is terabytes written, because NVMe counts in units of 512,000 bytes. Make it executable, then run it daily from `/etc/cron.d/nvme-wear`:

```bash
0 6 * * * root /usr/local/bin/nvme-wear.sh
```

After a few weeks you can stop guessing and draw a line.

## The mystery of the shouting node

Pulse had a second complaint: Proxmox was spamming the same error, over and over.

I did the responsible thing and went through the services and timers on the node. They looked fine. Everybody had an alibi. The usual line-up goes something like this:

```bash
systemctl --failed
systemctl list-timers --all
journalctl -p err --since "1 hour ago" -o cat | sort | uniq -c | sort -rn | head
```

That last one groups identical errors and counts them, so the loudest offender floats to the top.

With the obvious suspects cleared, my eye drifted to the newest arrival. My best guess is that a task inside Pulse was triggering the lookup that caused the error. In other words, the smoke alarm may have been holding the matches.

I never proved it. The fair test would be to count errors, pause Pulse for ten minutes, and count again. If it lives in container 120 (yours will differ):

```bash
journalctl -p err --since "10 min ago" -o cat | wc -l
pct stop 120
sleep 600
journalctl -p err --since "10 min ago" -o cat | wc -l
pct start 120
```

If you also installed an agent on the node, pause that too, or you've only silenced half the suspect.

## The container that eats disks

At the bottom of the page sat my third problem: [Pterodactyl Wings](https://github.com/pterodactyl/wings), the part of the Pterodactyl panel that runs the game servers. Its disk was full.

This was odd, because I had given it a couple of extra gigabytes *the day before*. It had said thank you and eaten them.

Adding space is wonderfully easy, which is the problem:

```bash
pct resize 130 rootfs +2G
```

It's also mostly one-way, since Proxmox won't shrink a container's disk for you. The better move is to ask what's growing. For a typical Wings install, look here:

```bash
pct exec 130 -- df -h /
pct exec 130 -- du -xh --max-depth=2 /var/lib/pterodactyl
pct exec 130 -- docker system df
```

Game worlds, forgotten backups and old Docker images are the classic culprits. I had been treating hunger with snacks.

This is where Pulse won me over. None of these things were broken yet. They were *about* to be, which is the only time a warning is any use.

## Every escape route had a catch

Back to the clock. The neat answer was to mirror two NVMe drives, so that one could die without ceremony. But I'd been really cheap on the motherboard too. It has the feature. You just can't turn it on. There may be a theme developing in my purchasing.

My next idea was creative: install Proxmox inside a VM on another machine, join it to the cluster, and migrate everything over. Since I already had other nodes, the simpler version is to borrow their disks:

```bash
pvecm status
qm migrate 101 node2 --online --with-local-disks
pct migrate 120 node2 --restart
```

The first line checks that the cluster is healthy. The second moves a running VM and its disks. Containers can't move live, so the third restarts one on the other side. Anything tied to physical hardware, such as a passed-through GPU or disk controller, is staying put.

## The backup server that had never backed anything up

There was one more confession on that dashboard. Pulse shows backup status, and I had a Proxmox Backup Server running happily on a little thin client. Installed. Functional. Completely unused. A gym membership with a web interface.

I wasn't even sure which side did the scheduling. The answer is that Proxmox VE decides when backups run, while the backup server stores and deduplicates them, and handles pruning and verification. Connecting them looks something like this, on a Proxmox node:

```bash
pvesm add pbs pbs-home \
  --server pbs.example.com \
  --datastore homelab \
  --username backup@pbs \
  --fingerprint 'YOUR:CERT:FINGERPRINT' \
  --password

pvesh create /cluster/backup \
  --schedule '02:30' --storage pbs-home --all 1 --mode snapshot
```

Then, on the backup server, a prune job decides what to keep. It permanently removes older snapshots outside these limits:

```bash
proxmox-backup-manager prune-job create nightly \
  --store homelab --schedule daily \
  --keep-daily 7 --keep-weekly 4 --keep-monthly 3
```

My grand plan was to store it all on [TrueNAS](https://github.com/truenas/middleware), with a copy in the cloud. Hold that thought, because it has a hole in it.

## Three months later, I finally opened the case

I'd love to say I replaced the drive that weekend. It was March.

I pulled the NVMe drives, put Proxmox on a spare SATA SSD, and met the fresh install with a smile. Then I tried to open TrueNAS. TrueNAS was a VM. On that server. Which I had just wiped the floor from under.

Fine, restore it from the backup server, which by now had thankfully been to the gym. Except its web address didn't load, because AdGuard provides my DNS, and AdGuard was *also* on that server. I got in by the back door, using its IP address.

So here is the hole in the plan. If your backups live on a NAS that runs inside the machine you're rebuilding, you've locked the spare key in the car. Keep at least one copy elsewhere, and write the backup server's IP address on something made of paper.

The cluster had opinions as well. A lone node without a majority of votes won't let you change much. The usual emergency lever is this:

```bash
pvecm expected 1
```

It tells the node that its own vote is enough. Only use it when the other nodes are truly offline, because two halves that both think they're in charge can damage shared data.

After many reboots, one flood of copied disks (I forgot to tick thin provisioning) and a very late night, TrueNAS came back with no errors. The next day a second drive went in, and the VM storage finally became a mirror. With ZFS that is roughly:

```bash
zpool status tank
zpool attach tank EXISTING-DISK NEW-DISK
```

Attaching overwrites whatever is on the new disk, so check the names twice. The new one must also be at least as big as the old one. ZFS rejected mine at first for being *slightly* too small, which felt personal.

## What else is living in there

The rest of the lab is less dramatic. There's a GTX 1080 Ti, some [n8n](https://github.com/n8n-io/n8n) automation, CloudPanel for a few web apps, and Plex. I've switched off several things I wasn't using, which is the cheapest upgrade available. With a few things running, the 64 GB of memory sits in the low to mid 50s. I wouldn't refuse more, but it's about right.

Next on the wish list is a travel router: something tiny with a VPN home for dodgy Wi-Fi, a couple of M.2 slots, and a way to sync footage back to the NAS. The sync, at least, I can picture. The `n` makes this a rehearsal that copies nothing:

```bash
rsync -avhn --partial /mnt/travel/footage/ nas.example.com:/mnt/tank/footage/
```

If you've built one, I'd like to hear how.

## Look before it's interesting

I installed Pulse for the graphs. What I got was a worn drive, a noisy node, a greedy container and a backup server with nothing in it, all while there was still time to do something.

Go and check your drives today. It takes one command. And if the number is different tomorrow, don't wait until March.
