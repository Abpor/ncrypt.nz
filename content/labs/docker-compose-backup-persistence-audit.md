---
title: 'What does your Docker backup actually protect? A compose persistence audit'
slug: docker-compose-backup-persistence-audit
description: 'Your Docker backup job says green. But does it include the volumes, bind mounts, databases and secrets? A compose persistence audit and a real restore test.'
date: 2026-12-29
author: nCrypt Labs
category: Reliability
tags:
  - Docker
  - Docker Compose
  - Backups
  - Restore Testing
  - Homelab
status: draft
---

## Setup

At a meetup a CTO I know was griping that their backup job reported success every morning and nobody could say what it was actually copying. I keep hearing a version of this one.

If that made your stomach drop slightly, good. This post is the audit I wish that client had run at month one.

## The problem: green means "a job ran"

"Backup succeeded" means a job ran and copied what it was told to copy. It says nothing about whether it was told to copy the right things. Container setups are especially good at hiding this, because the state of an app is scattered across places that look nothing alike:

- named volumes, which Docker manages and stashes in its own directory;
- bind mounts, which are folders on the host that your compose file points at;
- databases, which are not safe to back up by copying the live files;
- environment files and secrets, which sit next to the compose file and are often git-ignored (so they're missing from the repo backup too);
- external mounts (network shares and other disks) that your container uses but a VM-level backup may not include.

The public record is full of people finding out the hard way. I went through a pile of public incident reports from forums and issue trackers, and the same four patterns keep showing up:

1. **The database and the files are backed up separately** and don't match. People restore one and find the app full of empty thumbnails or attachments that are gone.
2. **The backup boundary is misunderstood.** A guest or container backup doesn't include storage that lives outside it. One person restored a media server and found its multi-terabyte media folder empty, because that disk had never been part of the backup.
3. **Restores fail during migrations.** Database roles, versions, permissions and paths all quietly assume the old machine.
4. **Nobody did a restore test.** Which is how you end up learning all of the above on the worst day of the quarter.

The ones I'd tattoo on a monitor: someone whose scheduled export had silently saved nothing; someone who tested the app's own restore and got the vault back but not the attachments; someone who removed a packaged Docker install and took their only copy of two years of configuration with it. (Public cases, third-party, details removed.) (No links cited; if any are added, re-check each source and date.)

## The fix: a 30-minute persistence audit

You can do this without any tooling. You need your compose project, a shell and a notebook.

### 1. Inventory every mount

For each service, list where state lives. `docker compose config` shows the effective configuration after overrides and profiles; `docker inspect <container>` shows what's actually mounted.
```bash
# effective config after overrides and profiles
docker compose config

# every mount, per container: type, source, destination
for c in $(docker compose ps -q); do
  docker inspect -f '{{.Name}}{{range .Mounts}}
  {{.Type}}  {{.Source}} -> {{.Destination}}{{end}}' "$c"
done

# volumes nobody named (anonymous volumes have long hex names)
docker volume ls -q | grep -E '^[0-9a-f]{64}$'

# what image tags are we actually running?
docker compose images
```

| Where state hides | How to find it | Typical miss |
|---|---|---|
| Named volumes | `docker volume ls`, mounts in `docker compose config` | Volume exists but isn't in backup scope |
| Anonymous volumes | `docker inspect` mounts with no name | Created silently by an image, never noticed |
| Bind mounts | `volumes:` entries with a host path | Host folder not covered; path doesn't exist on the new box |
| Compose + override files | The project folder | Override file or profile left out |
| `.env` and secret files | Next to the compose file | Git-ignored, so absent from the repo |
| External mounts | Network shares, extra disks | Backed up as an empty mount point |
| Image versions | `image:` tags | `latest`, so the restore pulls something newer |

### 2. For each item, write down three things

1. Is it in a backup? Which one, and where does that copy live?
2. Is that copy **independent** of this machine? (A snapshot on the failed disk is a very well-organised way to lose both.)
3. When was the last time anyone restored it?

Blank cells are your findings. Don't fill them in with "probably".

### 3. Treat databases specially

Never call a copy of a live database directory application-consistent. Use the database's own tool.
```bash
# PostgreSQL: logical dump from inside the container
docker compose exec -T db pg_dump -U <user> -Fc <dbname> > app.pgdump

# MariaDB: consistent snapshot for InnoDB tables
docker compose exec -T db mariadb-dump --single-transaction \
  -u <user> -p"$DB_PASS" <dbname> > app.sql

# SQLite: online backup, safe while the app is running
sqlite3 /data/app.db ".backup '/backup/app.db'"
sqlite3 /backup/app.db "PRAGMA integrity_check;"   # expect: ok
```

| Database | Safer backup | Check it by |
|---|---|---|
| PostgreSQL | Logical dump, or a coordinated base backup | Restoring the dump into a throwaway database |
| SQLite | The official online backup mechanism (watch WAL files) | Running an integrity check on the copy |
| MariaDB / MySQL | Logical dump with a consistent-snapshot option for transactional tables | Restoring into a disposable instance |

(Tool and option names checked against current docs: pg_dump, mariadb-dump/mysqldump --single-transaction, SQLite online backup API.)

### 4. Do the restore test

Don't restore over the original. Do this on a clean machine, a spare VM, or at least a different folder and different ports.

1. Pick a backup that isn't the newest.
2. Restore the compose project, env files, volumes, bind-mount data and the database dump to a fresh location.
3. Bring the stack up. Time it.

```bash
# scratch location, different ports, never over the original
mkdir -p /srv/restore-test && cd /srv/restore-test
# ... restore compose project, .env, volumes, bind-mount data here ...

time docker compose up -d
docker compose exec -T db pg_restore -U <user> -d <dbname> --clean --if-exists < app.pgdump
docker compose ps
docker compose logs --tail=50 app
```
4. Check **application-level** facts, not just "the container started": log in, open a record you know exists, open an old attachment, count rows.
```bash
# a restored app that boots against an empty DB will still say "healthy"
docker compose exec -T db psql -U <user> -d <dbname> -Atc \
  "SELECT count(*) FROM <important_table>;"      # compare with production

curl -fsS -o /dev/null -w '%{http_code}\n' http://localhost:<test-port>/<known-attachment-path>
```
5. Write down what broke: roles missing, permissions off, paths wrong, a secret nobody remembered.
6. Fix the backup, not just the restore. Then run it again.

Five levels of evidence, in order of how much each tells you: a backup exists; you know what it covers; its integrity checks out; a restore succeeds; the application is demonstrably correct. Most people sit at level one and feel like they're at level four.

And please keep one extra state in your notes: **UNKNOWN / NOT TESTED**. Missing evidence is not a pass.

### Gotchas that cost time

- **Container started is not data restored.** An app can boot happily against an empty database.
- **Ownership and permissions.** The restored files might belong to the wrong user ID and the app won't tell you why.
- **Version drift.** A database restored under a newer major version may not start. Pin your image tags.
- **Secrets are data.** Losing the encryption key or repository password turns a perfect backup into a very heavy paperweight.
- **Restore speed is your real recovery time.** Measure it once, and then believe it.

## Keeping it healthy

- **Monthly:** restore one service from a random backup into a scratch location, with an application-level check.
- **Quarterly:** a full clean-machine restore of your most important stack, timed. Compare with last time.
- **After any change:** new service, new volume, moved disk, upgraded database, changed backup tool. Re-run the mount inventory (step 1) before you trust the old one.
- **Keep a recovery record:** date, backup used, time to restore, what broke, what you fixed. It's boring, and it's the only thing that turns "I think it works" into evidence.
```text
service:        <name>
backup used:    <id / date>   (independent of this host: yes/no)
restore time:   <mm:ss>
app-level check: login ok, record ok, attachment ok, row count matches
broke:          <e.g. file ownership, missing secret>
fixed in backup: <what changed>
status:         PASS | FAIL | UNKNOWN / NOT TESTED
```
- **Don't rely on a single copy.** At least one backup must live somewhere your failed machine can't take with it.
- **Refresh this article** every six months or when container, backup-tool or database majors change; add a changelog line at the bottom.

Takeaway: a backup is a claim about the future, and a restore test is the only way to check the claim.
