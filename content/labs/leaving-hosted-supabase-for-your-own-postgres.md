---
title: 'Leaving Hosted Supabase for Your Own Postgres'
slug: leaving-hosted-supabase-for-your-own-postgres
description: 'A small database with a big transfer bill: finding the cause, moving to self-hosted Postgres and PostgREST, and the chores that came home with it.'
date: 2027-02-04
author: nCrypt Labs
category: Automation
tags:
  - Supabase
  - PostgreSQL
  - PostgREST
  - Self Hosting
  - Backups
status: draft
---

I was at a neighbour's barbecue, tongs in one hand, trying to explain what I do for a living. I'd got as far as "well, it's sort of computers" when my phone rang. It was a client, and they wanted to talk about their database bill.

"Sorry," I said to the neighbour. "It's this. This is what I do."

The client runs a price comparison site, with its data on hosted [Supabase](https://github.com/supabase/supabase). I put them on one ear, kept an eye on the sausages, and asked the obvious question: how big is the database?

Small, it turned out. Small enough that the bill made no sense.

## The database was tiny. The commute was enormous

A hosted database bill can cover more than storage. It can also cover egress, which is the data that leaves the database and travels to whoever asked for it. The client's data wasn't large. It just never stayed home.

To answer visitors quickly, the app kept a full snapshot of current offers in memory, and rebuilt it every few minutes. In code, something like this:

```ts
import { createClient } from "@supabase/supabase-js";

const db = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_KEY!, {
  auth: { persistSession: false },
});

let snapshot: unknown[] = [];

async function loadOffers() {
  const rows: unknown[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("offers")
      .select("*")
      .order("id")
      .range(from, from + 999);
    if (error) throw error;
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}

async function refresh() {
  snapshot = await loadOffers();
}

await refresh();
setInterval(() => refresh().catch(console.error), 5 * 60 * 1000);
```

I'd have nodded that through a code review. It's even careful: it pages, it checks for errors, it keeps the old snapshot if a refresh fails.

Now do the sum. Every five minutes is 288 times a day, or 8,640 times in a 30-day month. If the snapshot were just 1 MB, that would be over 8 GB a month, for one copy of the app, with nobody visiting. It's like posting yourself the whole encyclopaedia every five minutes in case a page has changed.

Nothing was broken. The code was doing exactly what it had been told, at all hours, with great enthusiasm.

## Before you move house, turn off the tap

The tempting conclusion is "hosting is expensive, let's leave". But a cheaper host doesn't repair a wasteful query. It just stops telling you about it.

So start with the query. Ask whether anything has changed before asking for everything. One way is a table holding a single number, which goes up whenever the offers change:

```sql
CREATE TABLE public.snapshot_version (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  version bigint NOT NULL DEFAULT 1
);
INSERT INTO public.snapshot_version DEFAULT VALUES;

-- Readable through the API, but not writable
ALTER TABLE public.snapshot_version ENABLE ROW LEVEL SECURITY;
CREATE POLICY anyone_can_read ON public.snapshot_version
  FOR SELECT USING (true);

CREATE FUNCTION public.bump_snapshot_version() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.snapshot_version SET version = version + 1 WHERE id;
  RETURN NULL;
END;
$$;

CREATE TRIGGER offers_changed
AFTER INSERT OR UPDATE OR DELETE ON public.offers
FOR EACH STATEMENT EXECUTE FUNCTION public.bump_snapshot_version();
```

Then `refresh` learns to knock first:

```ts
let seen: number | null = null;

async function refresh() {
  const { data, error } = await db
    .from("snapshot_version")
    .select("version")
    .single();
  if (error) throw error;
  if (data.version === seen) return; // nothing new, go back to sleep

  snapshot = await loadOffers();
  seen = data.version;
}
```

The version is read before the offers, so a change that lands halfway through gets picked up next time.

While you're in there, swap `select("*")` for the columns you use. And if your offers change constantly, this check will always say yes, so fetch only the changed rows instead.

## So why move at all?

Because the client already had a server of their own, sitting there, paid for, with room to spare. The database didn't need to live across the internet from the app. It could live down the hall.

What made me nervous was the app. It spoke to its database through the Supabase client library, everywhere, and I didn't fancy rewriting every query between the salad and the pudding.

Here's the lovely part. When that library reads a table, it's talking to [PostgREST](https://github.com/PostgREST/postgrest), an open source server that turns a Postgres database into a web API. Supabase runs one for you. You can run one yourself.

So the plan was PostgreSQL 17 on its own virtual machine, PostgREST in front, and an app that hopefully wouldn't notice.

## Packing the boxes

PostgREST logs in as a role with almost no powers, then switches to another role depending on who's asking. Create those before restoring anything:

```sql
CREATE ROLE authenticator LOGIN NOINHERIT PASSWORD 'CHANGE_ME';
CREATE ROLE anon NOLOGIN;
CREATE ROLE web_app NOLOGIN;
GRANT anon, web_app TO authenticator;
```

Next, copy the data. Pause anything that writes to the old database first, or you'll leave rows behind. Your `pg_dump` must be at least as new as the server it's reading from:

```bash
pg_dump "$OLD_DATABASE_URL" \
  --schema=public --no-owner --no-privileges \
  --format=custom --file=shop.dump

createdb shop
pg_restore --dbname=shop --no-owner --no-privileges shop.dump
```

You may be told that the `public` schema already exists, which is fine. Read every other complaint properly. Security policies, for instance, can mention roles or `auth` functions that Supabase provides and your new server has never heard of.

We left the old permissions behind, so hand out new ones in the `shop` database:

```sql
GRANT USAGE ON SCHEMA public TO web_app;
GRANT SELECT ON public.offers, public.snapshot_version TO web_app;

CREATE POLICY web_app_reads ON public.offers
  FOR SELECT TO web_app USING (true);
```

Don't skip the policy. If row level security came across with the table and no policy covers your new role, you don't get an error. You get a cheerful, successful, empty list. A price comparison site with no prices is technically very fast.

## The client library that didn't notice

PostgREST's configuration is pleasingly short:

```ini
db-uri = "postgres://authenticator:CHANGE_ME@127.0.0.1:5432/shop"
db-schemas = "public"
db-anon-role = "anon"
db-max-rows = 1000
jwt-secret = "CHANGE_ME_to_a_long_random_string_of_32_or_more"
server-host = "127.0.0.1"
server-port = 3000
```

There's one trap. The Supabase library adds `/rest/v1` to every address, and plain PostgREST answers at `/`. Something has to stand in the doorway and translate. [Caddy](https://github.com/caddyserver/caddy) can do that, and handle TLS as well:

```text
db.example.internal {
	tls internal

	handle_path /rest/v1/* {
		reverse_proxy 127.0.0.1:3000
	}

	handle {
		respond 404
	}
}
```

The app also needs a key. On your own server that's a token you sign yourself, naming the role to use:

```js
// make-key.mjs, run with: JWT_SECRET='...' node make-key.mjs
import { createHmac } from "node:crypto";

const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

const now = Math.floor(Date.now() / 1000);
const header = encode({ alg: "HS256", typ: "JWT" });
const payload = encode({ role: "web_app", iat: now, exp: now + 365 * 86400 });
const signature = createHmac("sha256", process.env.JWT_SECRET)
  .update(`${header}.${payload}`)
  .digest("base64url");

console.log(`${header}.${payload}.${signature}`);
```

That one lasts a year. Put the date in your calendar, or your future self will get a phone call at a barbecue.

Then the great application rewrite, in full:

```bash
SUPABASE_URL=https://db.example.internal
SUPABASE_KEY=the-token-you-just-made
NODE_EXTRA_CA_CERTS=/etc/ssl/private-ca/caddy-root.crt
```

The last line tells Node to trust Caddy's private certificate authority. The queries stayed as they were. The application code barely noticed the move, which is the nicest thing a migration can say about you.

One caution: this replaces the database API only. If your app uses Supabase's logins, file storage or realtime updates, those need new homes too, and you should look at self-hosting the whole stack instead.

## Congratulations, you are now the hosting company

Hosted services sell you the chores. That's what the bill was for. Once the database is yours, so is every dull job that somebody else had been quietly doing.

Backups come first. We used [pgBackRest](https://github.com/pgbackrest/pgbackrest), sending encrypted copies to object storage somewhere else entirely, because a backup on the same machine is just a second thing to lose. A typical `/etc/pgbackrest/pgbackrest.conf`:

```ini
[global]
repo1-type=s3
repo1-s3-endpoint=s3.example.com
repo1-s3-region=example-region
repo1-s3-bucket=example-db-backups
repo1-s3-key=CHANGE_ME
repo1-s3-key-secret=CHANGE_ME
repo1-path=/pgbackrest
repo1-cipher-type=aes-256-cbc
repo1-cipher-pass=CHANGE_ME
repo1-retention-full=4
start-fast=y

[main]
pg1-path=/var/lib/postgresql/17/main
```

Keep a copy of that passphrase away from the server. If the server dies with the only copy, your backups will be perfectly secure, including from you.

Postgres also needs to hand over its change log (the WAL) as it goes, so you can recover to a moment between backups. In `postgresql.conf`, followed by a restart:

```ini
archive_mode = on
archive_command = 'pgbackrest --stanza=main archive-push %p'
```

Then introduce the two and take the first backup:

```bash
sudo -u postgres pgbackrest --stanza=main stanza-create
sudo -u postgres pgbackrest --stanza=main check
sudo -u postgres pgbackrest --stanza=main --type=full backup
```

And schedule the rest, with a full backup weekly and a differential on the other days, in `/etc/cron.d/pgbackrest`:

```text
0 2 * * 0    postgres  pgbackrest --stanza=main --type=full backup
0 2 * * 1-6  postgres  pgbackrest --stanza=main --type=diff backup
```

## One backup is a souvenir

It's easy to run that first backup, see it succeed, and feel like a responsible adult. But one backup only proves that things worked once. The useful questions are whether the schedule is running, and whether the change log is still flowing:

```bash
sudo -u postgres pgbackrest --stanza=main info
sudo -u postgres psql -x -c "
  SELECT last_archived_time, last_failed_time, failed_count
  FROM pg_stat_archiver;"
```

If the last failure is newer than the last success, stop reading and go and look.

Now the confession. A backup you haven't restored is a hope, and at the time of writing I haven't done a test restore of this one. It's next on the list. I'm telling you so that I'm too embarrassed to leave it there.

The rehearsal belongs on a spare machine with the same Postgres version, restoring into an empty directory:

```bash
sudo -u postgres pgbackrest --stanza=main \
  --pg1-path=/var/lib/postgresql/17/restore-test \
  --archive-mode=off restore
```

Turning archiving off stops the rehearsal copy from writing into the real backup store. After that, start it up, count the rows, and compare them with the live database. Only then is it a backup.

The other chores are updates, disk space and alerts. They're not hard. They're just yours, and nobody else will notice if you forget.

## Would I do it again?

For an app with one database, on hardware that already exists, with someone who will own the chores: yes, happily.

Without that someone, fix the query and pay the bill. A good hosted service is cheaper than a neglected server, and it doesn't need you to remember anything.

I finished the call, rather pleased with myself, and turned back to the neighbour to finish explaining. I had a much better answer now. I look after things that go wrong quietly when nobody's watching.

They were looking past me, at the grill.

The sausages did not survive the phone call.
