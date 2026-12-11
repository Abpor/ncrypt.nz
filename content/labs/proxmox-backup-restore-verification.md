---
title: '"Verify OK" is not a restore: how to actually test Proxmox Backup Server snapshots'
slug: proxmox-backup-restore-verification
description: 'Proxmox Backup Server''s verify job checks stored chunks, not whether your VM boots. Here''s how to prove a restore with a hash check and a boot test.'
date: 2026-12-15
author: nCrypt Labs
category: Reliability
tags:
  - Proxmox
  - Proxmox Backup Server
  - Backups
  - Restore Testing
  - Homelab
status: published
---

## Setup

At a friend's BBQ, a CTO was griping that their backups were all green and nobody had ever tried a restore. I keep hearing a version of that story, and it never ends with a long, confident silence.

I'm a big fan of green ticks. They feel like progress. They're also the most dangerous thing in a backup system, because a green tick answers a much smaller question than you think it does.

## The problem: four checks that sound alike

| Check | Proves | Doesn't prove |
|---|---|---|
| Backup job completed | A snapshot was written | That it's readable |
| PBS **verify** job | Backup data is intact (PBS docs: "ensure backup data is intact") | That the guest boots, or the app inside works |
| **Restore + hash compare** | The restored disk is byte-identical to what you expect | That the application works |
| **Restore + boot + app check** | Service-level recovery | That your runbook survives a bad day |

Going down the table costs more and tells you more. Most people stop at row two and call it a day. A verify job tells you the pieces are intact. It does not tell you the puzzle is a picture of your server.

## The solution: a restore test with receipts

I got to test this properly the hard way. We had a compromised VM that had to be preserved as evidence, and the whole plan hung on one backup snapshot being as good as it looked. So:

1. Take a **protected** snapshot (protection stops prune from deleting it). Then check the flag is actually set. Recommending protection and doing it are different things.
```bash
# mark the snapshot protected, then read it back
proxmox-backup-client snapshot protected update vm/<vmid>/<timestamp> true \
  --repository <user>@pbs@<pbs-host>:<datastore>

proxmox-backup-client snapshot list --repository <user>@pbs@<pbs-host>:<datastore> \
  | grep <vmid>      # a protected snapshot shows the flag in the listing
```
2. Run verify on it. Ours came back OK, 0 errors.
3. **Restore** into a fresh, empty VM shell, then make sure it has **no network card** (that is a Proxmox VE guest setting, not a PBS one).
```bash
# on the Proxmox VE host
qmrestore <storage>:backup/vm/<vmid>/<timestamp> <new-vmid> --storage <target-storage>

qm set <new-vmid> --delete net0      # no NIC before first boot
qm config <new-vmid> | grep -c '^net'   # expect 0
```
4. Attach the restored disk to a separate forensic VM as a read-only device and record a SHA-256 baseline.
```bash
# whole-device hash, saved somewhere that is not this box
sha256sum /dev/<evidence-disk> | tee evidence.sha256

# later, after any host event
sha256sum -c evidence.sha256
```
5. Re-run the hash after any host event. Ours came in handy almost immediately: the hypervisor got power-cycled by accident mid-investigation (yes, really), and the hash matched afterwards. That's the difference between "I think it's fine" and "here's the proof".

A cheap yes/no that survives future surprises is the best thing in the whole process.

### The same idea, as a routine restore test

1. Pick a snapshot at random, not the newest.
```bash
pvesm list <pbs-storage> --content backup | tail -n +2 | shuf -n 1
```
2. Restore to a new VMID with the NIC removed or on an isolated bridge. Make sure it doesn't reuse the original's MAC or IP.
3. Boot it and check the guest agent responds.
4. Run one application check: a login, a query, a known record.
5. Write down snapshot ID, restore time, result, who did it.
6. Delete the test VM. Keep the notes.

### Details that bite

- **Guard your restore command.** A repeat restore into the same target is destructive. A guard that refused a re-run saved us once. Make scripts require the VMID typed back.
```bash
#!/usr/bin/env bash
set -euo pipefail
vmid="${1:?usage: restore.sh <vmid> <backup-volid>}"
if qm status "$vmid" >/dev/null 2>&1; then
  echo "VM $vmid already exists. Refusing to overwrite." >&2; exit 1
fi
read -rp "Type the VMID to confirm restore: " typed
[ "$typed" = "$vmid" ] || { echo "Mismatch, aborting." >&2; exit 1; }
qmrestore "$2" "$vmid" --storage <target-storage>
qm set "$vmid" --delete net0
```
- **Restore speed is your real RTO input.** Measure it, don't guess it.
- **Keep a copy that isn't on the box it protects.** If the datastore lives on a VM on the same host it backs up, that's one failure, not two.
- **Verify the other snapshots too.** In our case independent verification of the remaining backups was still open when the notes ended.

## Keeping it healthy

- **Monthly:** the random-snapshot restore test above. Put it in the calendar like a bill.
- **Quarterly:** a full boot + application check, timed. Compare against last quarter.
- **After any change** to storage, hypervisor or PBS version: one test restore.
- **Keep a recovery record:** date, snapshot, restore time, hash match, app check, known gaps. A customer or auditor can read that. A green tick they can't.
```text
date:        2027-01-15
snapshot:    vm/<vmid>/<timestamp>        (protected: yes)
verify job:  OK, 0 errors
restore:     new VMID <n>, NIC removed
hash match:  yes
app check:   login + one known record: pass
known gaps:  second datastore not yet verified
done by:     <initials>
```

Takeaway: a backup you haven't restored is a rumour.
