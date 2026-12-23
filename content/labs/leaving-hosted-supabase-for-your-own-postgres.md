---
title: 'Leaving Hosted Supabase for Your Own Postgres'
slug: leaving-hosted-supabase-for-your-own-postgres
description: 'Why a small app moved from hosted Supabase to self-hosted Postgres and PostgREST, what stayed the same, and what you now own.'
date: 2027-02-18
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

At a neighbour's barbecue, tongs in one hand, I was asked what I do. I was halfway through explaining when a client rang about their database bill.

The client's app is a price comparison site on hosted Supabase. Its database was small. Its data transfer was not.

## The cause

The app rebuilt a full snapshot of current offers from the database every few minutes. With the database across the internet, every rebuild was billable transfer. The code was doing what it was told.

Fix that first. A cheaper host does not repair a wasteful query.

## The move

They already had a server of their own, so the database moved home:

- PostgreSQL 17 on its own virtual machine.
- PostgREST in front of it, so the app kept using the same Supabase client library.
- TLS between app and database, on a private network.
- Encrypted backups with pgBackRest to off-site object storage: a full backup weekly and a differential daily.

Keeping PostgREST mattered. The application code barely noticed the move.

## What you now own

Hosted services sell you the chores. After the move they are yours:

- **Backups.** Check that they are scheduled and that change-log archiving is current, not just that one backup exists once.
- **Restores.** A backup you have not restored is a hope. At the time of writing I have not done a test restore of this one, and it is next on the list.
- **Updates, disk space and alerts.** Nobody else will notice.

## Would I do it again?

For an app with a single database, on hardware that already exists, with someone who will own the chores: yes. Without that someone, pay the bill.

The sausages did not survive the phone call.
