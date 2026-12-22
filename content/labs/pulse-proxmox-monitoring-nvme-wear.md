---
title: 'Pulse, a Free Proxmox Monitor, Caught My Boot NVMe Wearing Out'
slug: pulse-proxmox-monitoring-nvme-wear
description: 'I installed Pulse to watch a three-node Proxmox cluster. Within a day it flagged a cheap NVMe boot drive wearing fast, plus a disk that keeps filling. What it showed and what I am doing about it.'
date: 2026-12-24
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

*Notes from a short video diary about running a small Proxmox cluster at home. Everything marked "observed" I saw on screen in the video. Everything marked "unverified" I have not checked, and the list at the end says what still needs confirming before you rely on it.*

A homelab fails quietly. A drive wears out, a disk fills up, a service logs an error every minute, and none of it matters until the day it does. I installed a monitoring tool called Pulse to get that information in one place, and it paid for itself quickly.

## What Pulse is

Pulse is a tool for watching Proxmox that is free to use, including commercially. You install it somewhere on your network, then install agents on your Proxmox nodes. The agents report back to it, so one screen shows what virtual machines and containers are running, what they are doing, and whether any of them have alerts. The alerts are configurable.

**Observed:** all three nodes of my cluster were reporting in. I had not set up the Docker and hosts parts yet, and I had a Proxmox Backup Server running that I was not using at the time.

I was wary at first. The Proxmox community helper scripts make it easy to install all kinds of containers, and I already had a convenient routine. Pulse earned its place anyway, because it shows problems that are close to becoming problems, not only ones that have already happened.

## Finding one: a cheap boot drive wearing fast

The first thing Pulse surfaced was drive wear. **Observed:** the 1 TB Crucial NVMe drive in my main node, the one that runs the production workload, showed roughly 18% of its health left. I had expected a different, cheaper Netac drive in the cluster to wear out first. One reason it may have gone first is that this node writes far more than the others, because it does most of the work. I also suspect the Crucial drive was already heavily used, or just poor quality, before I bought it.

In the video I called it a doomsday clock. Under a fifth of a drive's rated life left, on the host that runs everything, is not something to leave for later.

The practical consequences, from what I said in the video:

- With the holidays and travel coming, this needs sorting out now, not in the new year.
- I will probably buy another NVMe drive and have it ready.
- Because the machines are clustered, a possible route is to install Proxmox inside a VM on another machine and migrate the guests off the worn drive.
- I would have preferred to mirror the boot drives, but the cheap motherboard only allows a single NVMe boot drive. It has a related feature that cannot be turned on.

The lesson is that a consumer NVMe drive running a busy Proxmox host is a consumable. Watching its wear is cheaper than finding out from a failure.

## Finding two: an error I have not explained

Pulse also showed a red alert for a stream of repeated errors coming from Proxmox. **Observed:** the alert message in Pulse. I checked the services and timers running on the node and they looked fine, so I could not trace the cause. My guess, and it is only a guess, is that a task fired from inside Pulse triggers the lookup that generates them. **Unverified.** If you run Pulse and see the same pattern, check what it queries on the node.

Pulse also showed one guest, the Pterodactyl Wings component, whose disk keeps reaching its limit. I gave it a couple of extra gigabytes the day before, and by the next day it had grown to fill them. That is exactly the kind of near-problem a dashboard should catch.

## The backup server I have not used yet

Proxmox Backup Server is running on a small thin client. I have logged in and it works, but I have not used it for real backups yet. What I want is incremental backups of VMs and containers, saved to a share on my TrueNAS machine, with scheduling and snapshot management handled by the backup server, and ideally an off-site cloud copy as well. My understanding is that the backup server is best used to trigger Proxmox to take and restore backups. I am not certain how to set that up, so treat that as a plan, not a recipe.

## Memory sizing

I ended up with 64 GB of RAM in the main machine. **Observed:** with a few things running it sits in the low to mid 50s of gigabytes used. I would not mind more, but 64 GB has been enough, and I expect to keep this machine for a while.

## What I would do differently

Install the monitor before the hardware gets old, not after. If you buy cheap NVMe drives for a host that writes constantly, expect to replace them, and put the replacement date in your calendar. And do not assume a quiet log means a healthy system.

## Unverified, and to confirm before publishing

- **The wear figure.** "Roughly 18% health left" is the author's recollection, not read from the drive for this article. Check the SMART value (percentage used and available spare) on the drive and use the exact number. The video also says a figure was "only 12" the day before, which does not fit 18%, so leave that out unless you know what it measured.
- **The cause of the error spam.** The Pulse theory is a guess, with nothing in the video to back it.
- **Backup server behaviour.** Proxmox Backup Server stores and manages backups, and I believe the backup schedule itself is normally set on the Proxmox side, with the backup server receiving the data and handling its own pruning and verification. Check this against the Proxmox documentation before you rely on the "backup server triggers backups" idea.
- **The drive suspicion.** "The Crucial may have been worn or poor quality when bought" is the author's suspicion, with no evidence behind it.
- **The travel router idea.** Mentioned at the end of the video as a wish, not built, so it is left out of this article.
