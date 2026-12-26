---
title: 'Proxmox Backup Server on a TrueNAS SMB Share: Unauthorized, Unauthorized, Snapshot'
slug: proxmox-backup-server-truenas-smb-datastore
description: 'My SSD was wearing out and I was meant to be packing. How I pointed Proxmox Backup Server at a TrueNAS share, and every error on the way.'
date: 2027-02-25
author: nCrypt Labs
category: Reliability
tags:
  - Proxmox Backup Server
  - TrueNAS
  - SMB
  - Backups
  - Homelab
status: draft
---

The drive had been at 11%. Now it was at 10%, and I was supposed to be packing a suitcase.

I had a trip coming up, a few weeks away from home, and a budget SSD in my server that was running out of life. Any sensible person would have ordered a replacement and gone to find their socks. I decided this was the night to finally set up backups.

It was past eleven. What could go wrong?

## A backup server with nowhere to put backups

I already had [Proxmox Backup Server](https://github.com/proxmox/proxmox-backup) running. It lives on a little mini PC, which is also the third node in my Proxmox cluster. The software was there. The storage was not: the mini PC has a drive of around 128 GB, which is less a backup target than a scratchpad.

I did try it. I ran a job that backed up nearly everything to the local disk, watched the boot drive fill up, and stopped it. That left five containers and one VM safely backed up, and one mini PC feeling unwell.

What I did have was [TrueNAS](https://github.com/truenas/middleware), with four drives arranged as two mirrored pairs. Any one drive can fail. A second failure is survivable too, unless it's the partner of the first, so you'd have a one-in-three chance of a very bad day.

So the plan was simple. Mount a TrueNAS share on the backup server, and tell it that's where backups go.

## The part where I admit this isn't recommended

Proxmox recommends fast local storage for backups, ideally flash. There's a good reason. Backup Server doesn't write one big file per backup. It splits everything into chunks, stores each unique chunk once, and ends up with an enormous number of small files. Tidying up means touching all of them, and doing that across a network share is slow.

But a home lab works with what it's got. A slow backup beats a fast nothing.

## Mounting the share so it survives a reboot

Backup Server wants a datastore to be a path on disk. It doesn't care that the disk is really a NAS down the hall, so a normal mount in `/etc/fstab` does the job.

First, the tools, a mount point and somewhere private for the login. Run these as root on the backup server:

```bash
apt install cifs-utils
mkdir -p /mnt/truenas-pbs
install -m 600 /dev/null /root/.smb-pbs
```

Put the share's login in `/root/.smb-pbs`. Please use a dedicated account that can only reach this share:

```ini
username=pbs-share
password=CHANGE_ME
```

Then add one line to `/etc/fstab`. This is a typical version of what I ended up with:

```text
//nas.example.lan/pbs  /mnt/truenas-pbs  cifs  credentials=/root/.smb-pbs,uid=34,gid=34,file_mode=0660,dir_mode=0770,_netdev,nofail  0  0
```

Mount it, and check that it's really there:

```bash
systemctl daemon-reload
mount /mnt/truenas-pbs
findmnt /mnt/truenas-pbs
```

`_netdev` tells Linux to wait for the network, and `nofail` stops a sleeping NAS from holding up the boot. As for `uid=34`, remember that number. I didn't know about it yet, and it was about to cost me.

Now create the datastore, either in the web interface or like this:

```bash
proxmox-backup-manager datastore create truenas /mnt/truenas-pbs
```

It creates tens of thousands of folders for the chunks, so over a network it takes a while. Good time to pack a shirt.

## The sync job that wasn't what I thought

I had a datastore. I had some old backups on the local disk. There was a button called Sync Job. Surely that was the one.

It asked me about namespaces. It said none were available. I stared at it, and it stared back.

The thing I'd missed is who does what:

- **Proxmox VE** decides what gets backed up and when, then sends it.
- **Proxmox Backup Server** receives, stores, checks and prunes.
- **A sync job** copies *existing* backups from one datastore to another.

I was asking the warehouse to go and collect the parcels. To make new backups, I had to go back to Proxmox VE and introduce it to its own backup server.

## Unauthorized. Unauthorized. Unauthorized.

In Proxmox VE, you add Backup Server as storage under Datacenter, Storage. It wants a server, a datastore, a login and a fingerprint, which is how it knows it's talking to the right machine.

I couldn't find the fingerprint. I looked everywhere, gave up, came back, and found it exactly where it should be: on the datastore's page, under Show Connection Information. You can also ask for it on the backup server:

```bash
proxmox-backup-manager cert info | grep -i fingerprint
```

I pasted it in. *Unauthorized.*

I tried a different arrangement of the same details. *Unauthorized.* I tried it with more feeling. *Unauthorized.*

By then I was muttering to myself. I stopped the recording, and a few minutes later I was back, saying "no no no, we're gonna sort this out". Reader, it was the permissions.

An API token was the way in, but a new token can't do anything. You must also give it a role on the datastore. The tidy version uses a separate user, so your cluster isn't logging in as root:

```bash
proxmox-backup-manager user create pve@pbs
proxmox-backup-manager user generate-token pve@pbs cluster
```

The second command prints a secret *once*, so save it. Then grant access to both the user and the token, because a token can never do more than its owner:

```bash
proxmox-backup-manager acl update /datastore/truenas DatastoreBackup --auth-id 'pve@pbs'
proxmox-backup-manager acl update /datastore/truenas DatastoreBackup --auth-id 'pve@pbs!cluster'
```

On the night, I went for the datastore admin role, because it was late. `DatastoreBackup` is the better habit. It lets the cluster create and restore its own backups, and not much else. It can't delete old ones, so with this role, leave the backup job on "keep all" and set up a prune job on the backup server instead.

Finally, on a Proxmox VE node:

```bash
pvesm add pbs pbs-truenas \
  --server pbs.example.lan \
  --datastore truenas \
  --username 'pve@pbs!cluster' \
  --fingerprint 'YOUR:CERT:FINGERPRINT' \
  --password 'YOUR_TOKEN_SECRET'
```

The storage appeared in the sidebar. No error. I looked at it the way you look at a cat that has finally sat on your lap.

## One snapshot, and some shouting

I pressed Run Now, and a snapshot landed. What I said next isn't suitable for a family website, but it expressed joy.

So I set up a nightly job for everything at 3 a.m., keeping the last three, and ran it. It promptly fell over.

The message was about registering an image and failing to update the *atime*, which is the "last accessed" time on a file. That sounds like trivia. To Backup Server it's essential. When it cleans up, it marks every chunk still in use by updating that time, then deletes the ones that haven't been touched. If it can't update the time, it can't tell rubbish from backups.

Two things in my mount were suspicious:

- **Ownership.** Backup Server runs as a user called `backup`, which is number 34 on Debian. If the share is mounted as somebody else, it isn't allowed to touch those times. Hence `uid=34,gid=34`.
- **`noatime`.** I had this option set, and I'll be honest, I didn't know what it meant. It means "don't record access times", which is an awkward thing to tell software that relies on them. Out it came.

You can test it as the right user before trusting it with anything:

```bash
id backup
runuser -u backup -- touch /mnt/truenas-pbs/write-test
runuser -u backup -- touch -a /mnt/truenas-pbs/write-test
runuser -u backup -- rm /mnt/truenas-pbs/write-test
```

If you change the mount options, unmount and mount again while no backup is running.

## Progress is a different error

I ran it again, and got a *new* error, this time about name resolution. In home lab terms, that's a promotion.

It means a machine couldn't turn a name into an address. The check is quick, and it has to be run on the node that's doing the backup:

```bash
getent hosts pbs.example.lan
cat /etc/resolv.conf
```

I'd love to give you the triumphant finish. What happened is that I had other things to do, and I closed the recording by hoping my server wouldn't blow up. The mount worked, the login worked, and a real snapshot was sitting on mirrored drives. An hour earlier I'd had none of that.

## Before you copy me

There's a trap in my design. My TrueNAS is a VM on the same cluster it's protecting. If that server dies, the backups are on healthy drives inside a machine that won't start. It guards well against a failed SSD, and badly against a failed *server*.

The missing piece is a copy somewhere else. I want to push one to cloud storage on a schedule, and something like [rclone](https://github.com/rclone/rclone) suits that. If you do it, copy when no backup or cleanup is running, and consider encrypting your backups in Proxmox first. Then keep the encryption key somewhere other than the server, for reasons you can imagine.

Then restore something. Pick a small container, restore it under a new number, and see if it starts. Until you've done that, you don't have a backup. You have a rumour.

And do it before the drive says 10%, on a night when you don't have a suitcase open.
