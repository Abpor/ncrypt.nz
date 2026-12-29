---
title: 'The secretary stepped down and took the club email with them'
slug: club-committee-handover-logins
description: 'A committee handover, and how a club or charity keeps its domain, email and accounts when volunteers move on.'
date: 2027-04-15
author: nCrypt Labs
category: Reliability
tags:
  - Small Business
  - Charities
  - Accounts
status: draft
---

The annual general meeting goes well. The outgoing secretary gets a bottle of wine and a round of applause, and moves to another town. Two weeks later the new secretary tries to sign in to the club's email.

The password reset goes to the old secretary's personal address. So does the one for the website. The domain renewal notice goes there too, and nobody on the new committee knows when it is due.

## Nobody did anything wrong

Volunteers solve problems with whatever is in their pocket. Six years ago someone generous set up a free email account with the club's name in it, using their own phone for the codes. It worked, so nobody touched it.

The catch is that a free personal account with your club's name on it still belongs to the person who made it. The club is borrowing it.

## Step one: find out what you are borrowing

Before the next handover, sit down with a cup of tea and list every login the club relies on. Typical ones:

- Domain name and website
- Email addresses
- Bank access and payment services
- Membership list and mailing tool
- Social pages
- Shared files: minutes, accounts, grant applications

For each one, write down the email address it is registered to. Not the password. The address. If it is somebody's personal address, circle it.

If you have your own domain, these show who the registrar is and where your mail goes. Swap in yours:

```bash
whois example.org.nz
dig +short MX example.org.nz
```

## Step two: give roles the accounts, not people

An address such as `secretary@` your own domain can be handed from one person to the next. A volunteer's personal address cannot.

A service such as Google Workspace or Microsoft 365 lets an administrator create and remove each person's access. Both have offered discounted or free plans to some non-profits; check what you qualify for, as the terms change.

Then name a second administrator. One administrator is the same problem wearing a lanyard.

## Step three: make the handover a list, not a memory

Put it on the agenda for the meeting before the election, not the one after. For each job: who is responsible, who covers, where the login is kept, and when it was last checked.

| Job | Responsible | Backup |
| --- | --- | --- |
| Domain renewal | | |
| Email accounts | | |
| Bank and payment access | | |
| Membership list | | |
| Social pages | | |
| Privacy officer | | |

Keep passwords out of this list. It will be emailed around, printed and left on a hall table. Use a shared password manager for the secrets and let the list say where to look.

That last row is not optional in New Zealand: the Privacy Act 2020 requires every organisation to have a privacy officer, and a membership list is personal information.

## Step four: when someone leaves

Do it while the wine is still on the table.

1. Change the recovery email and phone on every account they set up.
2. Add the new person, confirm they can sign in, and only then remove the old one.
3. Check that the domain renewal will be paid by a card the club controls.

The order in step two matters. Removing the old administrator before the new one has signed in can lock the club out of its own account.

## The next AGM

The outgoing treasurer hands over a single page. The new one signs in the same evening. It is, by committee standards, suspiciously quick.

## If you want the page ready made

The table above is a fine start. We also made the [IT Ownership Register](https://ncrypt.nz/it-ownership-register/?utm_source=labs&utm_medium=article&utm_campaign=ownership-clubs): 18 common jobs with room for your own, a one-page summary to agree and sign, and a guide to giving a team accounts the organisation controls. It was written with businesses in mind and costs NZ$19. It records what you tell it, and it is not an audit or a certification.
