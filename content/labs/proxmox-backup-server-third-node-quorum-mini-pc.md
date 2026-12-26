---
title: 'Proxmox Backup Server on a Third Cluster Node: Fixing Quorum With a Mini PC'
slug: proxmox-backup-server-third-node-quorum-mini-pc
description: 'Two Proxmox nodes make a cluster that panics when one naps. An idle mini PC fixed the voting and became the backup server too.'
date: 2027-04-13
author: nCrypt Labs
category: Homelab
tags:
  - Proxmox
  - Proxmox Backup Server
  - Homelab
  - Quorum
  - Mini PC
status: draft
---

I had just built my first Proxmox cluster, and I was very pleased with it for as long as it took to learn that two is the worst possible number of nodes.

One server is simple. Three is a democracy. Two is a couple trying to choose a restaurant, and if one of them stops answering, nobody eats.

Meanwhile, a mini PC was sitting nearby, doing nothing. I had been meaning to turn it into a backup server. It was about to get two jobs.

## Why two servers can't agree on anything

A Proxmox cluster shares its configuration between nodes, and it has to be sure that two halves of the cluster never make conflicting decisions. So it votes. Each node normally gets one vote, and changes need a strict majority, known as quorum.

The arithmetic is where two nodes come unstuck:

| Nodes | Votes needed | Nodes you can lose |
| --- | --- | --- |
| 2 | 2 | 0 |
| 3 | 2 | 1 |
| 4 | 3 | 1 |
| 5 | 3 | 2 |

With two nodes, the majority of two is two. Reboot one for updates and the other loses quorum. Its running guests generally carry on, but the cluster configuration goes read-only, so you can't start or change much until its partner returns. If you've switched on high availability, it's more dramatic: a node that loses quorum can restart itself on purpose.

You can see the state of the vote from any node:

```bash
pvecm status
```

Look for `Expected votes`, `Total votes` and `Quorate`. If it says `Quorate: No`, that explains your afternoon.

## The two ways to buy a tie-breaker

The first option is a **QDevice**. That's a small service on some other Linux machine, which casts a vote without being a full Proxmox node. It's light, it's officially supported, and it suits a two-node cluster well.

The second is a **real third node**. More to install, but it's an ordinary cluster member that behaves like the others.

I had read a few grumbles about QDevices being less bulletproof than a proper node. I can't claim to have tested that. But I did have a whole spare computer, and I like solutions with fewer unusual parts.

There was one snag. I wanted that computer to run [Proxmox Backup Server](https://github.com/proxmox/proxmox-backup), and I had planned to install that on the bare metal. One box, two operating systems, and a flash drive waiting for me to make up my mind.

## The Reddit thread that saved a flash drive

Then I found somebody on Reddit pointing out the obvious thing I hadn't considered. Proxmox VE and Proxmox Backup Server are both built on Debian. You can install VE, add the Backup Server repository, and run both on the same machine.

Two birds, one small and underemployed stone.

Before you copy me, the grown-up warning: the Proxmox documentation supports this but doesn't recommend it, because backups are safer on a separate physical machine. My compromise was that this node would do nothing else. No VMs, no containers, just voting and backups.

## Adding Backup Server to a Proxmox node

I put a fresh Proxmox VE on the mini PC, then ran the post-install script from the [community scripts](https://github.com/community-scripts/ProxmoxVE) to swap the subscription repositories for the free ones.

Next came the part where I wandered around in search of the right button. I found a script that makes a container. Not that. I found one that triggers a backup. Not that either. I installed the backup *client*, admired it, and wondered why there was no server. The client sends backups. The server is, and I cannot stress this enough, a different package.

What it needed was one repository and one install. For Proxmox VE 8, which is based on Debian Bookworm, it looks like this, run as root on the mini PC:

```bash
echo "deb http://download.proxmox.com/debian/pbs bookworm pbs-no-subscription" \
  > /etc/apt/sources.list.d/pbs-no-subscription.list
apt update
apt install proxmox-backup-server
```

On Proxmox VE 9, the Debian release is Trixie, so use `trixie` in place of `bookworm`. The two must match, so check first if you're unsure:

```bash
grep VERSION_CODENAME /etc/os-release
```

The repository comes with a note that it isn't recommended for production. I read this aloud, and then announced that I was totally going to use it in production.

## Two web pages, one small box

Now I was scared, alone, and unable to find the thing I had installed. The Proxmox page looked exactly as before. Had it worked?

It had. It just lives next door:

- Proxmox VE answers on port `8006`
- Proxmox Backup Server answers on port `8007`

Both use `https`, both show a certificate warning at first because they sign their own certificates, and both accept the machine's root login. If yours isn't answering, ask the service directly:

```bash
systemctl status proxmox-backup-proxy
ss -tlnp | grep 8007
```

And there it was: a dashboard, storage usage, task logs, and support for tape drives. I don't own a tape drive. I briefly wanted one.

The appeal is how it stores things. Backups are split into chunks, and a chunk that already exists isn't stored twice. After the first big one, later backups are mostly just the differences.

## Joining the cluster without losing anything

With backups installed, it was time to give the mini PC its vote.

One warning matters here. **Joining a cluster replaces the joining node's own Proxmox configuration** with the cluster's, and a node that already holds guests can't join. So do this while the node is empty. Mine was, which I'll describe as planning.

In the web interface, it goes like this:

1. On an existing node, open Datacenter, Cluster, Join Information, and copy it.
2. On the new node, open Datacenter, Cluster, Join Cluster, and paste.
3. Enter the root password of the *existing* node, which is the step that catches people.
4. Pick the network for cluster traffic, and join.

The command-line version is run on the new node, pointing at an existing one:

```bash
pvecm add pve1.example.lan
```

I had set up a second network link for the cluster ahead of time, so I filled that in as well. A steady, low-delay network matters more to a cluster than a fast one. A backup job hogging the only cable is a classic way to make nodes think their friends have died.

The page may stop responding while it joins, since the node is getting a new certificate. Reload, log in, and say hello.

## Three nodes and one last red mark

The new node appeared in the list as number three. Then an update failed.

The culprit was a leftover enterprise repository, which wants a subscription key I don't have. Repositories are set per node, so check each one rather than fixing the first and declaring victory. This finds the stragglers:

```bash
grep -rn "enterprise.proxmox.com" /etc/apt/sources.list /etc/apt/sources.list.d/
```

You can disable them in each node's Repositories page. After that and a round of updates, the cluster page finally showed what I had come for: three nodes, quorate, healthy.

Now one can go down and the other two still agree on dinner.

## The button I didn't know I wanted

A cluster comes with a gift. Open any VM and there's a Migrate button. You choose a node, press it, and Proxmox moves the whole machine over there.

```bash
qm migrate 101 pve2 --online --with-local-disks
```

A live migration keeps the VM running, with only a very brief pause at the end. Guests with a passed-through graphics card have to stay home.

High availability is a different tool, and I had the two muddled. If a node dies *unexpectedly*, there's nothing left to migrate from. The cluster waits until it's certain the node is gone, then restarts its guests elsewhere. That takes minutes, not milliseconds, and it needs the guest's disk to be reachable from the surviving node, through shared storage or replication.

If downtime costs you money, look into it. If your workload is mostly batch jobs that don't care when they finish, you can probably skip it. I did.

## Was it worth it?

For an idle mini PC and some confused clicking, I got a cluster that survives a reboot and somewhere sensible to send backups. I'd do it again, ideally installing the right package first.

Just remember what this box now is. If it dies, the cluster keeps its majority, but your backups go with it. Keep a second copy somewhere else. Democracy is lovely. It isn't a backup strategy.
