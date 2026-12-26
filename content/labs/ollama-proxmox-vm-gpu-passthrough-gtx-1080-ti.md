---
title: 'Ollama in a Proxmox VM: Giving an Old GTX 1080 Ti a New Job'
slug: ollama-proxmox-vm-gpu-passthrough-gtx-1080-ti
description: 'I wanted local AI without leaving the gaming PC on all day. GPU passthrough was the easy part. Then came apt, and a port that ignored me.'
date: 2027-02-27
author: nCrypt Labs
category: AI
tags:
  - Ollama
  - Proxmox
  - GPU Passthrough
  - Self Hosting
  - Homelab
status: draft
---

The model was running. It was answering me, quickly, on a graphics card I'd owned for years. And nothing else on my network could talk to it.

I had passed a real GPU through to a virtual machine, which I'd assumed would be the hard part. I had survived the installer. Now I was being ignored by a port number.

But let me go back to why there was a 1080 Ti in a server at all.

## My gaming PC needed a day off

I'd been running local language models on my gaming rig. It works well, but it means the most power-hungry machine in the house has to stay on so that a chatbot can be available. I like to turn that computer off when I'm finished with it.

Meanwhile, one of my Proxmox nodes had a GTX 1080 Ti in it, alongside a Core i5-4690K. That's four cores, four threads, and a certain vintage charm. Not a monster, but [Ollama](https://github.com/ollama/ollama) mostly cares about the graphics card, and this one has 11 GB of memory.

## VM or container?

I usually reach for containers on Proxmox. They're lighter, and the [community scripts](https://github.com/community-scripts/ProxmoxVE) even have one ready for Ollama.

This time I chose a full VM, for one reason: drivers. A container shares the host's kernel, so the GPU driver has to live on the host. If it has a bad day, the whole node might have one too. In a VM, the driver is sealed inside. If it falls over, I restart one guest and the rest of the node barely notices.

The trade-off is that the VM owns the card completely. Nothing else can use it, and the VM can't be live-migrated to another node while it's attached.

I borrowed the community script's sizing as a guide, then rounded up the disk, because models are large and I'm greedy:

- 4 cores, with the CPU type set to `host`
- 4 GB of memory
- 64 GB of disk
- Debian 12, without a desktop

From the Proxmox shell, a similar VM would look something like this. Your storage names may differ:

```bash
qm create 300 --name ollama --ostype l26 \
  --cores 4 --cpu host --memory 4096 \
  --scsihw virtio-scsi-single --scsi0 local-lvm:64 \
  --net0 virtio,bridge=vmbr0 \
  --cdrom local:iso/debian-12-netinst.iso
```

In the Debian installer, untick the desktop environment and tick **SSH server**. You can add either later, but future you will be grateful for the second one.

## Handing over the graphics card

This was the bit I'd been bracing for. In the web interface, it was a menu: Hardware, Add, PCI Device, Raw Device, and there was the 1080 Ti in the list.

There were several checkboxes. I didn't know what they did. I left them alone, which I recommend as a general policy.

If you prefer to type, find the card and attach it. Leaving off the final digit passes through the whole card, including its audio device:

```bash
lspci -nn | grep -i nvidia
qm set 300 --hostpci0 01:00
```

Swap `01:00` for the address you see. If the card isn't offered, or the VM won't start, check that IOMMU is on. It's a setting in the BIOS, called VT-d on Intel and AMD-Vi on AMD:

```bash
dmesg | grep -e DMAR -e IOMMU
```

One detail caught me. I rebooted the VM and the change was still marked as pending. New hardware needs a full stop and start, not a restart from inside:

```bash
qm shutdown 300
qm start 300
```

## The wrong Debian, by several gigabytes

With the GPU sorted, I tried to install `sudo`, and Debian asked me to insert the disc.

What disc? I had downloaded the DVD image. It was about four gigabytes, which should have been a clue. During setup I'd also skipped the network mirror, so Debian believed that all software came from a drive that no longer existed.

The fix is to tell it about the internet. This replaces the contents of `/etc/apt/sources.list` for Debian 12, so run it as root on a fresh install, not on a machine with repositories you care about:

```bash
cat > /etc/apt/sources.list <<'EOF'
deb http://deb.debian.org/debian bookworm main contrib non-free non-free-firmware
deb http://deb.debian.org/debian bookworm-updates main contrib non-free non-free-firmware
deb http://security.debian.org/debian-security bookworm-security main contrib non-free non-free-firmware
EOF
apt update
apt install sudo curl
```

Then came the command I have looked up more often than any other, and should probably get tattooed:

```bash
usermod -aG sudo youruser
```

Log out and in again for it to take effect. Or download the small network installer in the first place, and skip this section of your life.

## One line that does an evening's work

Ollama's Linux install is a single command:

```bash
curl -fsSL https://ollama.com/install.sh | sh
```

As ever, that runs somebody else's script with a lot of power, so have a read before you paste.

I hadn't installed the NVIDIA driver, and I winced when I remembered. I needn't have. The script spotted the card, fetched the driver and built it for my kernel. Not so many years ago, that was an evening of unpacking archives and chasing dependencies. I just watched the text go by.

After a reboot, make sure the card is really in use:

```bash
nvidia-smi
ollama run llama3.2
ollama ps
```

`ollama ps` has a column showing whether a model is on the GPU or the CPU. If it says CPU, you have a driver problem and a very slow chatbot.

One caution for this generation of card: NVIDIA is winding down support for it in new drivers. If the newest one refuses to see a 1080 Ti, you want an older branch, such as 580, rather than a new graphics card.

## What fits in 11 GB?

Llama 3.2, in its three-billion-parameter size, is about a 2 GB download, and it ran happily. Models of seven or eight billion parameters are a comfortable fit in their usual compressed form. The 70-billion class I'd flirted with on the gaming rig is not happening here.

I also noticed that every model ever released is, according to its own page, the best one. Try two or three on your real work and ignore the charts.

## The port that wouldn't talk to strangers

So, back to the silence. I wanted [Continue](https://github.com/continuedev/continue), an AI coding assistant for VS Code, to use my shiny new server. I gave it the address. Nothing.

I tried autodetect. I reloaded the config. For a moment I got a strange half-answer, then a connection reset. I even discovered an old copy of Ollama lurking on my own PC, muddying the results.

The VM had the answer all along:

```bash
ss -tlnp | grep 11434
```

It was listening on `127.0.0.1`, which means "only this machine". Ollama was perfectly healthy and politely refusing to speak to anyone outside. That's a sensible default. It just wasn't what I wanted.

The setting belongs in the service. This opens an override file, so an upgrade won't erase it:

```bash
sudo systemctl edit ollama.service
```

Add these two lines in the space *between* the comments at the top, because anything below them is thrown away:

```ini
[Service]
Environment="OLLAMA_HOST=0.0.0.0"
```

Then restart it, and test from another computer:

```bash
sudo systemctl daemon-reload
sudo systemctl restart ollama
```

```bash
curl http://ollama.example.lan:11434/api/tags
```

If you get a list of models, you've won. Now be careful with your winnings: Ollama has **no password** by default. Anyone who can reach that port can use it. Keep it on your home network, never forward it from your router, and use a firewall to limit who gets in:

```bash
sudo apt install ufw
sudo ufw allow OpenSSH
sudo ufw allow from 192.0.2.0/24 to any port 11434 proto tcp
sudo ufw enable
```

Replace `192.0.2.0/24` with your own network's range.

## The answer, at last

With the port open, the Continue settings are short. A typical version:

```yaml
name: Home Lab
version: 1.0.0
schema: v1
models:
  - name: Llama 3.2 on the server
    provider: ollama
    model: llama3.2
    apiBase: http://ollama.example.lan:11434
    roles:
      - chat
```

I asked it something, and it replied. I checked that Ollama wasn't running on my own machine. It wasn't. The words were coming from the old card in the other box, and I felt an unreasonable amount of pride for somebody who had changed one line.

## Write it down while you're still smug

The last thing I did was put the useful bits into my notes: the links I'd followed and the two steps that mattered. I keep a little wiki in Obsidian for this. In six months I'll have forgotten all of it, and past me will look like a genius.

Next, I want to point my [n8n](https://github.com/n8n-io/n8n) automations at this server, so they no longer depend on my gaming PC being awake. The old 1080 Ti is on call around the clock now. The gaming rig finally gets to sleep.
