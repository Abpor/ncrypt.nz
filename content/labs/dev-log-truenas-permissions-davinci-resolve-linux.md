---
title: 'Dev log: we only wanted to edit a video, so naturally we rebuilt the NAS permissions'
slug: dev-log-truenas-permissions-davinci-resolve-linux
description: 'We opened DaVinci Resolve on Linux to edit one video and ended up deep in recursive TrueNAS permissions. The story, the commands and a script to check the result.'
date: 2027-02-16
author: nCrypt Labs
category: Homelab
tags:
  - Dev Log
  - TrueNAS
  - DaVinci Resolve
  - Linux
  - Permissions
status: draft
---

The video was open. The edit was under way. Then we went to fetch some footage in DaVinci Resolve and remembered where it lived: on the NAS, across the network, on a drive this Linux machine had never been introduced to.

No problem. Mount the network drive, carry on editing. Two minutes, tops.

Our next progress update, recorded some time later, began with the words "So now, naturally, I've gone through the process of updating a bunch of recursive permissions on TrueNAS."

*Naturally.* That word is carrying a lot of weight. Here is what sits underneath it. We didn't record every click, so the commands below are a typical version of the job, with placeholder names, rather than a replay of our terminal.

## The shortcut that isn't

The tempting move on a Linux desktop is to open the file manager, click the share and declare victory. The files are right there!

They are right there *for the file manager*. On many desktops that click creates a user-level mount, tucked away somewhere like this:

```text
/run/user/1000/gvfs/smb-share:server=nas.example,share=media
```

A video editor would much rather have a plain, boring folder that stays in the same place. Projects remember where their media lives, and a path like that is not one you want to build a project on.

So we want a real mount. Assuming an SMB share, first install `cifs-utils` from your distribution's packages, then create a mount point and a credentials file only root can read:

```bash
sudo mkdir -p /mnt/media
sudo install -m 600 /dev/null /etc/cifs-media.cred
sudoedit /etc/cifs-media.cred
```

The file holds the login for the share:

```ini
username=editor
password=CHANGE_ME
```

Then mount it by hand, because it is much nicer to debug a command than a boot sequence:

```bash
sudo mount -t cifs //nas.example/media /mnt/media \
  -o credentials=/etc/cifs-media.cred,uid=$(id -u),gid=$(id -g)
```

## Connected is not the same as allowed

This is the stage where a network drive can be at its most irritating. The share mounts. Folders appear. Then you open one and get this:

```text
Permission denied
```

The instinct is to blame the mount command and start collecting options from old forum posts. But there are two sets of permissions in play. The `uid` and `gid` options above only control who *appears* to own the files on the Linux side. The server still makes its own decision about the account you logged in with.

That means `ls -l` can show you as the proud owner of a file the NAS has no intention of letting you touch. It isn't quite lying. It's just not the one in charge.

A more honest test is to try it:

```bash
touch /mnt/media/.write-test && rm /mnt/media/.write-test
```

If that fails, stop fiddling with the client. The answer is on the NAS.

## Meanwhile, on the NAS

Media folders have a way of collecting history. Some files arrive over the network, some get copied by an admin account, some are dropped in by an app running as its own user. Each brings its own idea of who should be allowed in.

Start by looking. In a shell on TrueNAS, with `tank/media` standing in for your dataset:

```bash
ls -ln /mnt/tank/media
zfs get -r acltype,aclmode tank/media
```

The first command shows the numeric owners. The second shows which permission system each dataset uses, and that matters. A TrueNAS dataset can use POSIX-style permissions or the richer NFSv4 access control lists, which suit SMB shares. If yours uses NFSv4 ACLs, manage it from the TrueNAS permissions editor. Throwing `chmod` at it may simply be refused, or may flatten rules you wanted to keep.

The tidy arrangement is a group. Make one called something like `media`, add the editing account, give the group Modify access to the dataset, and never grant access to individuals again. Future you will still forget how it works, but there will be less to forget.

## The tick box with consequences

Now for the word of the day: *recursive*.

Changing permissions on the top folder changes the top folder. The years of footage beneath it carry on exactly as before. To reach them, the TrueNAS editor has an option to apply permissions recursively, with a separate one to include child datasets. Miss that second one and you get a wonderful half-fix, where most folders work and one stubbornly doesn't.

It is also the moment to take your hand off the mouse. **A recursive change overwrites the existing permissions on everything below it, and there is no undo button.** If an app relies on its own access to a subfolder, you can lock it out. Pick the media dataset, not the whole pool, and take a snapshot first:

```bash
sudo zfs snapshot -r tank/media@before-permissions
```

That gives you a record of the old state. Be careful about using `zfs rollback` to return to it, though: a rollback throws away everything written to that dataset since the snapshot, including new footage.

For a dataset using plain POSIX permissions, the command-line version looks something like this. It replaces the group and permission bits on every file and folder under that path, including child datasets mounted there:

```bash
sudo chgrp -R media /mnt/tank/media
sudo chmod -R u=rwX,g=rwX,o= /mnt/tank/media
sudo find /mnt/tank/media -type d -exec chmod g+s {} +
```

Two small details do the clever work:

- The capital `X` adds execute permission to folders, which need it to be opened, without turning every holiday clip into an executable program.
- The `g+s` on folders makes new files inherit the `media` group, so you don't have to come back and do this again next month.

What you'll notice is missing is `chmod -R 777`. It would "work", in the way that removing your front door solves the problem of lost keys.

## Trust, but run a script

One folder opening is encouraging. It is not proof, especially after a recursive change across a big tree. This script tries to read the first byte of every file and create a tiny temporary file in every folder, removing it straight away:

```bash
#!/usr/bin/env bash
# share-check.sh: can this user really read and write the share?
set -u
root="${1:?usage: share-check.sh /mnt/media}"
bad=0

while IFS= read -r -d '' dir; do
  if probe=$(mktemp "$dir/.share-check.XXXXXX" 2>/dev/null); then
    rm -f -- "$probe"
  else
    echo "cannot write: $dir"
    bad=$((bad + 1))
  fi
done < <(find "$root" -type d -print0)

while IFS= read -r -d '' file; do
  if ! head -c 1 -- "$file" >/dev/null 2>&1; then
    echo "cannot read: $file"
    bad=$((bad + 1))
  fi
done < <(find "$root" -type f -print0)

echo "problems found: $bad"
[ "$bad" -eq 0 ]
```

Run it as the user who opens Resolve, not with `sudo`. Any "Permission denied" lines from `find` itself count as problems too: those are folders it couldn't even look inside.

```bash
bash share-check.sh /mnt/media
```

## Making it survive a reboot

A mount you typed by hand vanishes at the next restart, probably just before a deadline. This line in `/etc/fstab` brings it back:

```text
//nas.example/media  /mnt/media  cifs  credentials=/etc/cifs-media.cred,uid=1000,gid=1000,_netdev,nofail,x-systemd.automount  0  0
```

Swap in your own numbers from `id -u` and `id -g`. The `nofail` option lets the computer boot even if the NAS is asleep, and `x-systemd.automount` connects the share when something first asks for it. Unmount the manual version and switch over:

```bash
sudo umount /mnt/media
sudo systemctl daemon-reload
sudo systemctl start mnt-media.automount
ls /mnt/media
```

Then, in Resolve, open Preferences, find Media Storage under the System tab, and add `/mnt/media`. After a restart of Resolve, the NAS should be sitting in the Media page like any other drive.

## So here we are

The permissions are updated, the shares mount properly, and the network drive is finally just a drive. Our closing remark on the recording was "So here we are", delivered by someone who had set out to edit a video.

If you take one thing from our detour, make it the order: mount it, test it as yourself, fix access on the server, *then* make it permanent. Work the other way round and you'll be debugging four things at once.

And the video? That was the easy part. We just had to remember what it was about.

## The projects behind the story

- [OpenZFS](https://github.com/openzfs/zfs), the file system behind the datasets and snapshots
- [Samba](https://github.com/samba-team/samba), which provides SMB file sharing on systems like TrueNAS
- [TrueNAS middleware](https://github.com/truenas/middleware), the layer that turns clicks in the web interface into changes on the box
