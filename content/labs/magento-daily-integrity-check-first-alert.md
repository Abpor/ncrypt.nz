---
title: 'My Shop Raised a Security Alert. The Intruder Was Me'
slug: magento-daily-integrity-check-first-alert
description: 'A small daily integrity check for a Magento shop: hash the code, fingerprint the database, compare with a known-good baseline, and expect to catch yourself first.'
date: 2027-03-13
author: nCrypt Labs
category: Security
tags:
  - Magento
  - Security
  - Self Hosting
  - Reliability
status: draft
---

The message said the security check had found 15 changed lines on my shop.

That is a sentence with real power. It can end an evening. It makes you sit up straight, put down whatever you're holding and start composing the email you'd have to send to customers.

I had built this alarm myself, and this was the first time it had gone off for real. Somebody had been in the shop. They had touched the page titles, the content and some of the files. They'd had full access, they knew their way around, and they had a suspicious interest in branding.

I had a very short list of suspects, and I was having breakfast with all of them.

## Why a shop needs somebody to count the spoons

Nobody breaks into a small online shop to put a skull on the home page any more. The profitable version is quiet: one extra script on the checkout, copying card details as customers type them. The shop still works. Orders still arrive. The owner has no reason to look.

That bothered me about my own [Magento](https://github.com/magento/magento2) shop. If a file changed overnight, how would I find out? I went looking for the answer, and the answer was that I wouldn't.

The fix is older than Magento, and older than the web. Write down what everything looks like while you believe it's good. Later, write it down again and compare. It's how a suspicious housekeeper counts the silver after a party.

Tools such as [AIDE](https://github.com/aide/aide) do this properly for whole servers. But a shop has a second hiding place that a file checker never sees, so I ended up with a script of my own. What follows is a tidied reconstruction of it, with placeholder names and paths.

## Step one: fingerprint 78,000 things you've never read

Files are the easy half. A SHA-256 hash is a fingerprint of a file's contents: change one character and the fingerprint is completely different.

```bash
cd /srv/shop/src

find app bin lib pub setup vendor composer.json composer.lock \
  \( -path pub/static -o -path pub/media \) -prune \
  -o -type f -print0 | xargs -0r sha256sum
```

You might wonder why I don't just look at modification dates, which would be much quicker. Dates are only labels, and anybody who can write to a file can change its label:

```bash
echo 'something new' > example.txt
touch -d '2020-01-01' example.txt
ls -l example.txt        # looks years old
sha256sum example.txt    # not so easily charmed
```

Symbolic links get their own line, recording where they point. A link quietly redirected somewhere else is a change too, even if no file was edited:

```bash
find app bin lib pub setup vendor \
  \( -path pub/static -o -path pub/media \) -prune \
  -o -type l -printf 'LINK %p -> %l\n'
```

## The hole I cut in my own fence

Look at those `-prune` lines. Built assets and product images change during normal trading, so I left out `pub/static` and `pub/media`. Otherwise every new product photo would be a security incident.

Sensible. It also excludes the exact folder where an uploaded file would land. I had built a fence with a gap in it, and the gap was where the path goes.

So a second pass goes back to those folders and ignores the pictures. It looks only for things with no business being there:

```bash
find pub/media pub/static -type f \
  \( -iname '*.ph*' -o -iname '.htaccess' \) \
  -print0 | xargs -0r sha256sum

find pub/media -type f \
  \( -iname '*.js' -o -iname '*.htm*' -o -iname '*.svg' \) \
  -print0 | xargs -0r sha256sum
```

A PHP file among the product photos is like a man in a balaclava among the wedding guests. There may be an explanation, but I'd like to hear it. SVG is on the list because it looks like an image and can carry a script.

A few results are normal, as Magento ships some `.htaccess` files of its own. Those go into the baseline. The point is to notice the next one.

## The half of the shop that isn't in any file

At this point I could have congratulated myself and stopped. Every file accounted for!

But you can change a Magento shop thoroughly without touching a single file. Page content lives in the database. So do the header and footer snippets, which exist precisely so that you can paste a script into every page. So do the admin accounts. An intruder with an admin login could do all their work through the front office, and my beautiful list of hashes would report a perfect day.

So a short PHP script prints one line for each thing an intruder would want to change. A typical version looks like this:

```php
<?php
// db-snapshot.php: reads the database, prints fingerprints, changes nothing
try {
    $env = include '/var/www/html/app/etc/env.php';
    $c = $env['db']['connection']['default'];
    $p = $env['db']['table_prefix'] ?? '';

    $db = new PDO(
        "mysql:host={$c['host']};dbname={$c['dbname']};charset=utf8mb4",
        $c['username'],
        $c['password'],
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]
    );
    $db->exec('SET SESSION TRANSACTION READ ONLY');

    $hash = fn(array $row) => hash('sha256', serialize($row));
    $flag = fn($text) => preg_match('/<(script|iframe)/i', (string) $text) ? 'yes' : 'no';

    // Settings: anything with a script in it, plus design and base URLs
    $sql = "SELECT scope, scope_id, path, value FROM {$p}core_config_data
            WHERE path LIKE 'design/%'
               OR path LIKE 'web/%/base%url'
               OR value LIKE '%<script%'
               OR value LIKE '%<iframe%'";
    foreach ($db->query($sql) as $r) {
        echo "DB config {$r['scope']}/{$r['scope_id']} {$r['path']} "
            . "script={$flag($r['value'])} {$hash($r)}\n";
    }

    // Pages and blocks
    $sql = "SELECT page_id, identifier, title, content, layout_update_xml, is_active
            FROM {$p}cms_page";
    foreach ($db->query($sql) as $r) {
        echo "DB cms_page {$r['page_id']} {$r['identifier']} "
            . "script={$flag($r['content'])} {$hash($r)}\n";
    }

    $sql = "SELECT block_id, identifier, title, content, is_active FROM {$p}cms_block";
    foreach ($db->query($sql) as $r) {
        echo "DB cms_block {$r['block_id']} {$r['identifier']} "
            . "script={$flag($r['content'])} {$hash($r)}\n";
    }

    // Who has keys?
    $sql = "SELECT user_id, username, email, is_active FROM {$p}admin_user";
    foreach ($db->query($sql) as $r) {
        echo "DB admin_user {$r['user_id']} active={$r['is_active']} {$hash($r)}\n";
    }

    $sql = "SELECT integration_id, name, status FROM {$p}integration";
    foreach ($db->query($sql) as $r) {
        echo "DB integration {$r['integration_id']} status={$r['status']} {$hash($r)}\n";
    }
} catch (Throwable $e) {
    // Say nothing useful: error details can contain connection settings
    file_put_contents('php://stderr', "database snapshot failed\n");
    exit(1);
}
```

Notice what it doesn't print. Settings, content and account names are hashed, never shown, because this report will end up in a chat channel. A security tool that posts your configuration into chat every morning has rather lost sight of the brief.

## The detective is deliberately dim

Now the two halves meet. This is the whole investigation department, in `/usr/local/sbin/shop-check`:

```bash
#!/usr/bin/env bash
set -Eeuo pipefail
trap 'exit 2' ERR          # 2 means "the check broke", not "something changed"
export LC_ALL=C
umask 077

ROOT=/srv/shop/src
STATE=/var/lib/shop-check
CONTAINER=shop-php
DB_SCRIPT=/usr/local/lib/shop-check/db-snapshot.php

snapshot() {
  cd "$ROOT"

  find app bin lib pub setup vendor composer.json composer.lock \
    \( -path pub/static -o -path pub/media \) -prune \
    -o -type f -print0 | xargs -0r sha256sum

  find app bin lib pub setup vendor \
    \( -path pub/static -o -path pub/media \) -prune \
    -o -type l -printf 'LINK %p -> %l\n'

  find pub/media pub/static -type f \
    \( -iname '*.ph*' -o -iname '.htaccess' \) \
    -print0 | xargs -0r sha256sum

  find pub/media -type f \
    \( -iname '*.js' -o -iname '*.htm*' -o -iname '*.svg' \) \
    -print0 | xargs -0r sha256sum

  docker exec -i -u www-data "$CONTAINER" php < "$DB_SCRIPT"
}

mkdir -p "$STATE"

if [[ ${1:-} == accept ]]; then
  if [[ -e $STATE/baseline ]]; then
    cp -p "$STATE/baseline" "$STATE/baseline.$(date +%F-%H%M%S)"
  fi
  cp "$STATE/latest" "$STATE/baseline"
  echo "Baseline recorded: $(wc -l < "$STATE/baseline") items."
  echo 'If the shop was already compromised, that now looks normal. You did read it?'
  exit 0
fi

snapshot | sort -k 2 > "$STATE/latest.tmp"
mv "$STATE/latest.tmp" "$STATE/latest"

if [[ ! -e $STATE/baseline ]]; then
  echo 'No baseline yet. Review the shop, then run: shop-check accept'
  exit 2
fi

rc=0
diff "$STATE/baseline" "$STATE/latest" > "$STATE/changes" || rc=$?

case $rc in
  0) echo 'No changes.' ;;
  1) echo "Security check: $(grep -c '^[<>]' "$STATE/changes") changed lines"
     grep '^[<>]' "$STATE/changes" | sed -n '1,40p'
     exit 1 ;;
  *) exit 2 ;;
esac
```

There is no scoring, no machine learning and no cleverness. `<` is what was there, `>` is what is there now.

Two details earn their keep. A check that breaks exits with 2, so a database that didn't answer can't pass itself off as a quiet day. And `accept` promotes the snapshot I've just read, instead of taking a fresh one, so nothing can slip in between the reading and the signing.

## Somebody has to ring the bell

A check you run by hand is a check you run twice. So [systemd](https://github.com/systemd/systemd) does it. Here's a typical service, `/etc/systemd/system/shop-check.service`:

```ini
[Unit]
Description=Compare the shop with its known-good baseline
OnFailure=shop-check-alert.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/shop-check
```

And its timer, `shop-check.timer`:

```ini
[Unit]
Description=Run the shop check every day

[Timer]
OnCalendar=*-*-* 06:00:00
Persistent=true

[Install]
WantedBy=timers.target
```

Any exit code other than zero counts as a failure, which starts the alert service:

```ini
[Unit]
Description=Tell me the shop check found something

[Service]
Type=oneshot
EnvironmentFile=/etc/default/shop-check
ExecStart=/usr/local/sbin/shop-check-alert
```

The alert itself is a few lines. This one uses [jq](https://github.com/jqlang/jq) to wrap the report in JSON for a chat webhook. Some chat services want a field other than `text`:

```bash
#!/usr/bin/env bash
set -euo pipefail

journalctl -u shop-check.service -n 45 -o cat --no-pager |
  jq -Rs '{text: .}' |
  curl -fsS -H 'Content-Type: application/json' --data-binary @- "$WEBHOOK_URL"
```

The webhook address goes in `/etc/default/shop-check`, readable by root only, since anybody who has it can post to your channel. Then switch it on:

```bash
sudo chmod 700 /usr/local/sbin/shop-check /usr/local/sbin/shop-check-alert
sudo chmod 600 /etc/default/shop-check
sudo systemctl daemon-reload
sudo systemctl enable --now shop-check.timer
```

I recorded a baseline, felt extremely secure, and went off to improve the shop's branding.

You can see where this is going.

## Fifteen lines and one suspect

Which brings us back to the message, and to me, sitting up very straight.

The report was a list, roughly in this style (invented lines, shortened hashes):

```text
Security check: 15 changed lines
< 1f0c...  app/design/frontend/Acme/storefront/web/css/source/_extend.less
> 8ab2...  app/design/frontend/Acme/storefront/web/css/source/_extend.less
< DB cms_page 2 home script=no 77de...
> DB cms_page 2 home script=no c041...
> DB config default/0 design/head/default_title script=no 5e19...
```

An edited item shows up as a pair, the old line and the new one. Fifteen is an odd number, so at least one thing had appeared or vanished outright. That is just the sort of detail you don't want to work out on an adrenaline rush.

So I went through it line by line. For the pages, the database remembers when each was last saved:

```sql
SELECT page_id, identifier, update_time
FROM cms_page
ORDER BY update_time DESC
LIMIT 10;
```

For a file, you can compare the live copy with the one in git:

```bash
diff <(git show origin/main:app/design/frontend/Acme/storefront/web/css/source/_extend.less) \
     <(ssh shop-host cat /srv/shop/src/app/design/frontend/Acme/storefront/web/css/source/_extend.less)
```

Page titles. Page content. A few files. Slowly, a profile of the intruder emerged. They wanted the shop to have a consistent brand. They cared about search engines. They had been at it the whole of the previous day, and they'd made the shop slightly better.

It was me. I had done a day of brand and search-engine edits, gone to bed, and been reported to myself by my own burglar alarm.

## The case is closed, and the paperwork begins

Every line matched something I'd meant to do. So I signed it off:

```bash
sudo shop-check accept
sudo shop-check
```

The new baseline held 78,392 items, and the next check came back clean.

It's tempting to call that a false alarm, but it wasn't one. The shop **had** changed, and the check noticed. It can't tell a deployment from a break-in, and it doesn't pretend to. It says that something is different, then hands the question to the one person who knows what was supposed to change. Who had, admittedly, forgotten.

If you'd rather not wait for your own bad memory to test yours, plant something harmless:

```bash
echo 'just a test' | sudo tee /srv/shop/src/pub/media/canary.phtml
sudo systemctl start shop-check.service
sudo rm /srv/shop/src/pub/media/canary.phtml
```

The middle command should report a failure, and your phone should buzz. The last one deletes only the test file. An alarm you've never heard is really just a decoration.

## Notes to the intruder

**Finish every deploy with a check and an accept.** Otherwise tomorrow's alert is only a reminder that you did some work. Get enough of those and you'll learn to swipe them away, including the one that matters.

**Read before you accept.** A baseline taken from a compromised shop makes the compromise look normal, for good. My script says so every time, which is mildly insulting and entirely correct.

**Keep a copy of the baseline somewhere else.** Anybody with root on the server could edit the baseline to match their handiwork. Pull a copy from another machine now and then, and compare.

**Keep it read-only.** The check writes its own notes and changes nothing on the shop. Something that runs as root every day should have as few ways to surprise me as possible. It already has one, and I am it.

## What the alarm can't hear

It won't stop an attack. It only tells you about one, up to a day late. It won't see something that lives only in memory or in a session store, and this version doesn't look inside Magento's `generated` folder or at which role each admin holds. Both are worth adding. It doesn't replace patching, backups or a firewall.

It answers one narrow question, once a day: has anything changed since I last looked properly?

For a small shop with one owner, that question used to have no answer at all. Now it does, even when the answer is "yes, and it was you, and you should really write these things down".
