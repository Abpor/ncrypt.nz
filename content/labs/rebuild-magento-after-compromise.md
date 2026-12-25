---
title: 'Rebuild, don''t clean: a hardened Magento 2.4.9 stack in Docker after a compromise'
slug: rebuild-magento-after-compromise
description: 'Why we rebuilt a compromised Magento store from scratch instead of cleaning it, plus the hardened Docker layout, patches and gotchas on Magento 2.4.9.'
date: 2026-12-24
author: nCrypt Labs
category: Security
tags:
  - Magento
  - Docker
  - Incident Response
  - Hardening
  - Ecommerce
status: published
---

## Setup

I keep hearing a version of this from people running online shops: something odd shows up at checkout, and the first question is whether they can "just delete the weird file". Spoiler: they can't.

One of our stores turned up with a card skimmer in its checkout. Everyone's first instinct, mine included, is the same: find the bad file, delete it, go home. It's a lovely plan. It's also how you end up hosting the same attacker for the next two years.

This post covers what we did instead: the decision to rebuild, the target layout, the Magento 2.4.9 specifics, the six gotchas that ate our afternoon (and then some), how we brought content back without bringing the attacker back, and the maintenance routine that keeps the new build honest. If you only want the checklist, skip to "Keeping it healthy". If you want the war stories, stay.

## The problem: you can't prove a clean you can't see

A cleanup is a claim: "everything the attacker planted is gone." To make that claim you need to know everything they planted. You don't. Nobody does. Attackers who get code execution on a PHP host have plenty of places to leave a second door: modified core files, extra files in writable directories, database content that gets rendered as script, scheduled jobs, extra admin users, altered configuration.

When we triaged the media directory it looked like a long run of PHP planting attempts, so "delete three files" stopped being a plan and became a hope. A hope is not something you can tell a customer, an auditor, or yourself at 2am.

The questions that settled it:

1. **Can we enumerate everything that changed?** Not with confidence. File timestamps are trivially edited, and a long-lived foothold means the "known good" baseline is itself in question.
2. **Is the cost of a rebuild bigger than the cost of being wrong?** For a store taking card payments, no. A rebuild is days. Being wrong is a second incident.
3. **What do we actually need from the old host?** Product data, customer-facing content, images, and configuration. Not code.

That third answer is the whole strategy. The rule we set: **never copy code from the old host.** Content and configuration only, and only after inspection. Everything else gets rebuilt from verified sources.

## The solution: a fresh build

### Order of operations

1. **Preserve, then isolate.** The old host's disk was kept as evidence and attached read-only to an isolated analysis environment, not to the new store. Nothing on it was ever executed.
2. **Build the new platform from the bottom up**: VM, OS, firewall, Docker, then Magento.
3. **Install Magento from verified sources** (Composer with pinned versions), apply patches, and harden.
4. **Rebuild configuration by hand**, reading the old values as reference rather than importing the file wholesale.
5. **Restore database content selectively**, then validate it.
6. **Restore media one asset at a time through a sanitising pipeline.**
7. **Test, back up, test the restore, and only then think about reopening.**

### Target layout

One new VM, Debian 13, built from a verified installer (signature and checksum checked). Why a fresh VM rather than reusing the old one: a rebuild on the same host inherits whatever the host remembers.

- **A separate data disk** for the store, mounted by UUID, with Docker waiting on that mount. This keeps the store's state apart from the OS, makes backups simpler, and means a bad mount can't silently make Docker write the database onto the root disk.
- **Key-only SSH** for one admin user, root login off, firewall input policy drop except SSH from one admin workstation. If your admin workstation changes, you change the rule. That friction is the point.
- **Docker Compose**, five containers: nginx, PHP-FPM, MariaDB, OpenSearch, Valkey. One job each, no shared shell.
- **Backend network internal**; nginx published on loopback only. During the rebuild the store was reached through an SSH tunnel, not exposed. We only put a reverse proxy in front once everything else was boring.
- **Container egress firewall**: DNS to the internal resolver only, private ranges dropped, public 80/443 allowed for Composer and updates. A compromised container that can't phone home or poke your LAN is a much less interesting compromised container.
- **Container hardening**: `no-new-privileges`, application code mounted read-only, writable paths limited to `var`, `generated` and `pub/media`. PHP-FPM and nginx run as different UIDs, with nginx read-only on media.
- **Images pinned**, digests recorded in a lock file, so "the same build" means the same bytes.
- **Scheduling**: Magento cron via a systemd timer, plus a guarded startup unit to bring the stack up after reboot. We tested a reboot, then took a protected backup.

A sketch of the intent (illustrative, not our literal file):

```yaml
services:
  php:
    read_only: true            # code is not writable at runtime
    security_opt: ["no-new-privileges:true"]
    volumes:
      - ./app:/var/www/html:ro
      - magento_var:/var/www/html/var
      - magento_generated:/var/www/html/generated
      - magento_media:/var/www/html/pub/media
  nginx:
    ports: ["127.0.0.1:8080:8080"]   # loopback only
    volumes:
      - magento_media:/var/www/html/pub/media:ro
networks:
  backend:
    internal: true
```

The idea to take away: **code is read-only, state lives in three named places, and anything that writes anywhere else is a bug or an intruder.**

### Magento 2.4.9 specifics

Pin first, then install. The install is a Composer command, and the version in it is the version you mean:

```bash
# from an empty, non-root-owned app directory
composer create-project --repository-url=https://repo.magento.com/ \
  magento/project-community-edition=2.4.9 .

# ask Magento what it is, don't trust composer.json
bin/magento --version
composer show magento/product-community-edition | grep -i versions
```

Then check the patch state with the tool, not with memory:

```bash
vendor/bin/magento-patches status
# read the output line by line; "Applied" is the only answer that counts
```


- **Patches.** Five security patches applied for the Open Source edition (Commerce/B2B ones skipped), confirmed with the patch status tool. Don't trust "I ran the patch script"; run the status check and read the output.
- **Admin.** Non-default admin URI, 2FA forced. Neither is a silver bullet. Both remove the cheapest attacks.
- **Version string.** `composer.json` still said 2.4.8 after the 2.4.9 install. Audit against the installed version (ask Magento, not the file), or your patch audit will lie to you.
- **Modules.** Every third-party module is code you didn't write and now run with write access to your checkout. Reinstall only what you can justify, from the vendor's own source, and pin versions.

### The gotchas (a.k.a. where the afternoon went)

1. **OpenSearch refused to start: "CPU does not support x86-64-v2".** Proxmox's default virtual CPU model is a time capsule. Setting the guest CPU type to `x86-64-v2-AES` fixed it. If you're on any hypervisor with a conservative default CPU, check this before blaming OpenSearch.
```bash
# on the Proxmox host (guest must be fully stopped and started again)
qm set <vmid> --cpu x86-64-v2-AES

# inside the guest: confirm the flags are there
grep -o -m1 -E 'sse4_2|popcnt|ssse3' /proc/cpuinfo | sort -u
```

2. **Valkey cache move failed: "Missing write permissions /app/pub/static".** The script rolled back cleanly, which is the reason to always script config changes with rollback. Second attempt worked: cache on DB 0, full-page cache on DB 1, sessions deferred until later. Moving one thing at a time means you know what broke.
```bash
bin/magento setup:config:set \
  --cache-backend=redis --cache-backend-redis-server=valkey \
  --cache-backend-redis-db=0 --no-interaction
bin/magento setup:config:set \
  --page-cache=redis --page-cache-redis-server=valkey \
  --page-cache-redis-db=1 --no-interaction
bin/magento cache:clean
```

3. **A phone stole our IP.** Our VM-ID-based address scheme overlapped the router's DHCP pool, and a phone was happily sitting on the address. Symptoms were intermittent and bizarre. Carve static ranges out of DHCP before you assign them. A ten-second check before you commit an address:
```bash
# does anything already answer on the address you're about to use?
ping -c 2 -W 1 <planned-ip> && echo "TAKEN: pick another"
ip neigh show | grep <planned-ip>     # a MAC here means someone has it
```

4. **Umask whack-a-mole.** PHP-FPM ran with umask 0022 but Magento's bootstrap sets 0002, so files from the image gallery service came out group-writable (775). Fix: process umask 0027, normalise files to 640 and dirs to 750. No core patch. The lesson: set the umask where the process starts, not where you hope it ends up.
```bash
# container entrypoint: set it before PHP-FPM starts
umask 027
exec php-fpm

# one-off normalisation of the writable paths
find var generated pub/media -type d -exec chmod 750 {} +
find var generated pub/media -type f -exec chmod 640 {} +
```

5. **A category tree ten levels deep.** Restored categories had broken `path`, `level` and `children_count` values; the tree sat 10 levels deep when it should have been 3. Fixed in a single DB transaction (print before and after), then full reindex and cache clean. Broken or empty nav after a restore? Check those columns first.
```sql
-- how deep is the tree, really?
SELECT MAX(level) AS deepest FROM catalog_category_entity;

-- spot rows whose path depth disagrees with their level
SELECT entity_id, path, level, children_count
FROM catalog_category_entity
WHERE level <> (LENGTH(path) - LENGTH(REPLACE(path, '/', '')) + 1)
ORDER BY level DESC
LIMIT 20;
```
Print the before, wrap the fix in one transaction, print the after. Then `bin/magento indexer:reindex && bin/magento cache:clean`.

6. **No checkout after restoring the theme.** Hyvä needs a checkout module. We went with the free Luma-checkout fallback over paid Hyvä Checkout for the first release. Static content deploy then died with "The default website isn't defined" until we exported the store scopes into the build's `config.php`.
```bash
bin/magento app:config:dump scopes themes
git diff app/etc/config.php     # review what landed before you commit it
```


### Bringing content back safely

Content is where attackers hide things that survive a code rebuild, so it goes through a pipeline. We restored one product image as a test, end to end:

1. **Extract** from the isolated evidence disk.
2. **Review visually.** A human looks at it.
3. **Sanitise.** Re-encode so only image data survives; metadata and trailing bytes are dropped.
4. **Validate.** Marker allowlist, decode check, ClamAV.
5. **Import** through Magento's own gallery service, never by copying files into the media directory.
6. **Record hashes** at every step so the chain is auditable.

```bash
# 3-4: re-encode, then validate (ImageMagick + ClamAV)
convert in.jpg -auto-orient -strip -quality 90 clean.jpg
identify -verbose clean.jpg > /dev/null && echo "decodes OK"
clamscan --no-summary clean.jpg

# 6: hash before and after, append to the case log
sha256sum in.jpg clean.jpg | tee -a restore-chain.log
```

We also started building a general recovery toolkit for this, and abandoned it when it grew into cryptographic approval workflows. Lesson: for one store, "lift content and config only" is a complete scope. Resist building a platform when you have a project.

### What we'd do before reopening

- Payment, tax and legal pages configured and tested end to end.
- A test order, refund and cancellation.
- Confirm that no admin users or API integrations exist that you didn't create.
- Confirm outbound traffic from the containers is only what you expect.
- Take a protected backup of this exact baseline.

## Keeping it healthy

- Re-apply security patches as they land; re-run the patch status check each time.
- Re-pull and re-pin images on a schedule; update the digest lock file.
- Rotate every secret the old host held, then record that you did. Don't skip the boring ones (mail credentials, API keys, session secrets).
- Protected backup of the clean baseline, then a restore test on a schedule (see the PBS restore post).
- Watch for file-permission drift outside `var`, `generated` and `pub/media`; alert on any write elsewhere.
- Review admin users and API tokens monthly.
- Keep a one-page runbook: how to rebuild from scratch, in order, with the commands. The second rebuild should be boring.

A tiny scheduled check for the "admin users you didn't create" item, run from cron or a timer and diffed against last month:

```sql
SELECT user_id, username, email, is_active, created, logdate
FROM admin_user
ORDER BY created DESC;
```

And the systemd timer that replaces the classic crontab line for Magento's scheduled jobs:

```ini
# /etc/systemd/system/magento-cron.service
[Service]
Type=oneshot
WorkingDirectory=/srv/store
ExecStart=/usr/bin/docker compose exec -T php bin/magento cron:run

# /etc/systemd/system/magento-cron.timer
[Timer]
OnBootSec=2min
OnUnitActiveSec=1min
[Install]
WantedBy=timers.target
```

## FAQ

**Can't I just clean it?** You can try. You can't prove it worked. If the store handles payments, the risk calculation usually favours a rebuild.

**Does a rebuild mean losing data?** No. Content and configuration come across; code doesn't.

**How long does a rebuild take?** Depends on how much you script. The second one is much faster than the first, which is the argument for writing it down.

Takeaway: if you can't prove it's clean, rebuild it.
