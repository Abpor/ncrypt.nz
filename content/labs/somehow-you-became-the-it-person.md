---
title: 'Somehow you became the IT person, and you only came in to fit heat pumps'
slug: somehow-you-became-the-it-person
description: 'A familiar week in a small trade business, and how to find the IT jobs that only one person can do.'
date: 2027-04-20
author: nCrypt Labs
category: Reliability
tags:
  - Small Business
  - Accounts
  - Backups
status: draft
---

It started with a printer. Somebody had to get it talking to the new laptop, and you were standing nearest. Three years later you hold the domain password in your head, the accounting login in your browser, and the Wi-Fi code on a sticky note that only you can read. Your job title says installer.

## Monday: the quote that never arrived

A customer rings to ask where their quote is. It was sent. It is sitting in their spam folder, or it bounced, and the only person who knows how to look is you. You are on a roof.

Nobody did anything wrong. The office manager did exactly what they always do. The trouble is that "email" was never anyone's job. It was something you set up once.

## Tuesday: who actually owns the website?

The owner wants the phone number changed on the website. Easy, you think, and then you remember that a friend of a friend built it. The domain may be registered to them. It may be registered to you. You have never looked.

Look. These two commands tell you who the registrar is and who runs your email. Swap in your own domain:

```bash
whois example.co.nz
dig +short MX example.co.nz
```

The first shows the registrar and, depending on the domain, the registrant's details. The second lists the servers that receive your mail. If either answer surprises you, you have found your first job with no owner.

If the domain is in someone else's name, ask them to transfer it while you are all still on good terms. It is a short, friendly conversation now and a slow one later.

## Wednesday: the phone in the river

Imagine your phone goes off a jetty. Which business accounts send their sign-in code to it? Email, bank feed, accounting, the supplier portal, the social pages.

You do not need to stop using two-step sign-in. It is one of the best things you have. What you need is a second way in:

- A second administrator on every service that allows one.
- Recovery codes printed and kept somewhere the owner can get to.
- A shared password manager, so a login is not trapped in one browser.

## Thursday: the backup everybody believes in

Ask around the office and someone will tell you it is all backed up. Ask where, and it gets quiet. Ask when a file was last restored from it, and it gets very quiet.

A file sync service is handy, but a file deleted or overwritten on one machine can be deleted or overwritten everywhere. Check what your plan keeps and for how long. Then restore one real file, today, and write down that it worked. That note is worth more than any amount of confidence.

## Friday: the conversation you have been avoiding

You do not want to say "this is not my job". It sounds like sulking. So do not say that. Put a list in front of the owner instead.

For each IT job, write two names: who is responsible, and who covers when they are away. Leave the gaps empty on purpose. Then count them.

| Job | Responsible | Backup |
| --- | --- | --- |
| Domain name and renewal | | |
| Email accounts, adding and removing | | |
| Accounting and bank feed access | | |
| Website and social pages | | |
| Backups, and testing a restore | | |
| Privacy officer | | |

That last row matters in New Zealand: the Privacy Act 2020 requires every organisation to have a privacy officer. It does not need to be a new hire. It needs to be a named person.

You can outsource the work. You cannot outsource answering for it. Someone inside the business still needs their name next to the job, even if a contractor does the clicking.

## The payoff

The owner reads the page. It takes two minutes. They see that you are doing most of it, and that almost none of it has a backup. Now it is a business decision rather than a favour you keep doing.

You might still be the IT person on Monday. The difference is that somebody else can be it on Tuesday.

## If you want the list ready made

You can copy the table above into a spreadsheet, and that is a good afternoon's work. We also made the [IT Ownership Register](https://ncrypt.nz/it-ownership-register/?utm_source=labs&utm_medium=article&utm_campaign=ownership-trades): 18 common jobs, a one-page summary to agree and sign, and a completed example. It is NZ$19. It records what you tell it, and it is not a security audit or a certification.

Either way, do the two commands and the one test restore this week.
