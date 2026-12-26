---
title: 'Installing Proxmox VE on a New Server, and the RAID That Refused to Exist'
slug: install-proxmox-ve-new-server-nvme-raid-zfs
description: 'Rufus, a USB stick and two attempts got Proxmox running. Then I tried to mirror two NVMe drives in the BIOS and lost an argument with a chipset.'
date: 2027-04-08
author: nCrypt Labs
category: Homelab
tags:
  - Proxmox
  - Homelab
  - ZFS
  - NVMe
  - RAID
status: draft
---

The BIOS let me choose RAID 1. It let me pick both drives, marking each with a hopeful little X. Then it told me that a PCIe RAID volume was not supported.

It was after midnight. I had two matching NVMe drives, a motherboard with a menu for exactly this, and an error message that made the menu look like a practical joke.

To be fair to the motherboard, things had been going suspiciously well up to then.

## A new server and an empty stick

I had just finished a new server build, and it needed something to run. My choice was Proxmox VE: a free, Debian-based system that turns one computer into many, using virtual machines and containers, all managed from a web page.

It installs on the bare metal. That means it *is* the operating system, not an app you add to one. You need three things:

- the Proxmox VE ISO, from the official download page
- a USB stick you don't love
- a tool to write one to the other, such as [Rufus](https://github.com/pbatard/rufus) on Windows

In Rufus, you pick the stick, pick the ISO, leave the other settings alone and press Start. **This erases everything on the USB stick**, so check that it's the right one. It may also tell you that the image needs a particular write mode. Agree with it.

On Linux, the same job looks like this. `dd` overwrites whatever you point it at without asking, and a wrong letter here can wipe your main drive:

```bash
lsblk -o NAME,SIZE,MODEL,TRAN
sudo dd if=proxmox-ve.iso of=/dev/sdX bs=4M status=progress conv=fsync
```

Afterwards, Windows may claim that the stick is empty or unreadable. It isn't. It's just in a format Windows doesn't recognise, and Windows takes that personally.

## Take one: a server on an island

Plug in the stick, power on, and mash the key for the BIOS. It's probably Delete. It might be F12, F10 or F8. Mash broadly.

You can change the boot order permanently, but a one-time boot override is neater, because you won't be sent back to the installer next time.

I chose the terminal version of the installer, since I only had a keyboard connected. Then I clicked through the licence, which everyone reads, and informed it that I'm not in Austria.

My first go had a flaw: the server wasn't connected to the network. The installer picks up its suggested address, gateway and DNS from your router. With no cable, it fills in guesses. I accepted them, typed two passwords that didn't match, fixed that, and finished with a working server that had only a vague idea of where it lived.

## Take two: with a cable, like a professional

The second attempt was much better. With the network attached, the settings filled themselves in, and I only had to change the important ones:

- **Target disk.** The installer **erases the disk you choose**. Mine was the NVMe drive.
- **Hostname.** The default is `pve`. Choose a proper name now, because renaming a node later is a chore. It should be a full name, such as `server1.example.lan`.
- **IP address.** Pick a fixed one outside the range your router hands out, so nothing else takes it.
- **Email.** This is where alerts go, so use one you read.

Pull out the stick when it reboots, or you'll meet the installer again. Then the server shows you its address, and you can put it back where it belongs, without a monitor.

From another computer, go to `https://`, your server's address, then `:8006`. Your browser will warn you about the certificate. That's expected on a new install, because the server signed its own. Log in as `root` with the password you set.

## No, you don't need to pay

The first thing Proxmox says is that you don't have a valid subscription. This looks alarming, and it isn't. A subscription buys support and a more heavily tested update channel. The software itself is free to use.

What does need fixing is the update source. A new install points at the paid repository, so updates fail until you change it. The [community scripts](https://github.com/community-scripts/ProxmoxVE) project has a post-install script that handles this. Run it in the node's shell:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/community-scripts/ProxmoxVE/main/tools/pve/post-pve-install.sh)"
```

It asks before each step: correct the sources, disable the enterprise repository, enable the free one, remove the reminder, update, reboot. It runs as root, so read it first.

If you'd rather do the important part by hand, open the node's Repositories page, disable the enterprise entries and add the "No-Subscription" one. Then:

```bash
apt update
apt dist-upgrade
```

Use `dist-upgrade` on Proxmox, not plain `upgrade`, which can hold back packages that need to move together.

Mine came back with a green tick and an odd souvenir: the graphs had vanished, and Proxmox seemed to think it was 1970. I checked the clock, and the clock was fine. I logged out, tried a new tab, and glared at it. I never found the cause on camera. If you see the same, this is where I'd begin:

```bash
timedatectl
systemctl status rrdcached pvestatd
```

## Then I got ambitious

A few days later I was back in the BIOS. It was all good news at first. The CPU was idling at about 30 degrees, and both NVMe drives had been detected.

Two drives of the same size suggest one idea: a mirror. Everything is written to both, and if one dies, the server carries on. I just needed to find the switch.

I looked under NVMe configuration. That was a self-test. I looked under SATA. Wrong drives. I toured several menus with names like perfume. Finally I found something called the **VMD controller**, turned it on, rebooted, and a new RAID menu appeared.

RAID 1. Both drives. Create.

*Not supported.*

## Argued with by a chipset

I tried a stripe instead, purely to see if it would. The menu allowed me to select it, which gave me hope, and then nothing useful came of it, which took the hope away.

Next came the forums, where people were arguing about whether this ought to be a feature. That is rarely a sign that it is one. Eventually I found the answer in the small print: the motherboard's Intel B760 chipset doesn't offer RAID for NVMe drives. The menu exists. The ability doesn't.

I said a short word, and that was the end of the BIOS tour.

## The better answer was in the installer

Here's the twist. Losing that argument was probably a good thing.

Motherboard RAID of this kind is mostly software wearing a hardware costume. It ties your data to a particular vendor's setup, and Linux doesn't always enjoy working with it. The Proxmox documentation steers you towards ZFS instead, which does the mirroring in the operating system, on any drives, and doesn't care what your chipset thinks.

It's also already in the installer. On the target disk screen, open the options, change the filesystem from `ext4` to **`zfs (RAID1)`**, and choose your two disks. **Both will be erased**, so if there's an old install on one of them, move your guests and backups off first.

You may want to turn VMD off again in the BIOS, so that the drives show up as ordinary NVMe devices.

Once it's running, check that you truly have a mirror:

```bash
zpool status rpool
proxmox-boot-tool status
```

The first should show both drives as `ONLINE` under a `mirror` heading. The second confirms that both are set up for booting, which matters, because a mirrored system that can only start from the dead drive isn't much comfort.

ZFS also checksums everything, so it can spot damaged data and repair it from the other copy. Ask it to check now and then:

```bash
zpool scrub rpool
```

There are two costs. ZFS uses some memory as a cache, and it writes a bit more than `ext4`, so very cheap SSDs will feel it. And a mirror isn't a backup. If you delete something, it's deleted twice, very reliably.

## The victory lap, with a stumble

In the last clip of the night, Proxmox was up again and I declared it all good to go. Then I corrected myself. I couldn't run my post-install script, because the server couldn't look up any names.

The reason was lovely. My DNS ran on a service hosted on that server. The one I'd just rebuilt. I'd asked the house for directions to the house.

So here's a rescue line for the same hole. It points the node at a public resolver for now, replacing the current setting, so put your own back afterwards:

```bash
cp /etc/resolv.conf /root/resolv.conf.bak
echo "nameserver 1.1.1.1" > /etc/resolv.conf
```

## What I'd tell myself at the start

Plug in the network cable before you install. Decide on the mirror before you install, too, because changing your mind means doing it all again. And check what the chipset supports *before* buying two matching drives, not while sitting in a menu at midnight.

Better still, ignore the chipset. Let the software do it, and let the BIOS keep its little menu.
