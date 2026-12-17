---
title: 'PDF Forms Not Printing Correctly? The -AA Fix'
slug: pdf-forms-not-printing-correctly
description: 'PDF form values showing on screen but vanishing when printed? How mutool clean -AA and mutool bake fixed it, and why reliable document workflows matter.'
date: 2026-12-17
author: nCrypt Labs
category: Reliability
tags:
  - PDF
  - Linux
  - MuPDF
  - CachyOS
  - Troubleshooting
  - Document Workflows
  - Professional Services
status: published
---

*A short story about a lawyer, a creditor claim form, and the quietly absurd amount of engineering required to make a text box print.*

## "Just fill in the PDF and send it"

In December 2026 I needed to complete a creditor claim form and send it to a lawyer. The task was simple. I know it was simple, because everyone said so:

1. Open the PDF.
2. Fill in the fields.
3. Save it.
4. Print or flatten it.
5. Send it to the lawyer.

I run containers, local AI inference and a small empire of self-hosted services. A form was going to be the easy part of my week.

The PDF had other plans.

## The PDF knows the answers. It just won't print them.

The document was an AcroForm PDF. Filled in, it looked perfect in Zen (a Firefox-based browser) and in Okular. The values were saved, and `pdftk` confirmed it: the field values were in the file, and it could export them to FDF.

Then I printed it, and later flattened it. The values vanished. The boxes stayed, the labels stayed, and the answers I had typed were nowhere to be seen.

The values were present. They were simply declining to participate in printing.

> **Simple task → unexpected complexity.** One form. One lawyer. One afternoon I did not budget for.

## A brief introduction to PDF archaeology

Three ideas explain what was probably going on.

**Stored form values.** An AcroForm PDF keeps a field's value separately from how that field looks. The value can sit in the file perfectly happily even when the document cannot reliably draw it.

**Appearance streams.** Each form field or annotation can carry an appearance stream (`/AP`), a small set of drawing instructions saying how it should look on the page. A viewer can render a field's value on the fly even when the saved appearance stream is missing, stale or malformed. That is how a document can look right on screen and lose its contents in print.

**Flattening.** Flattening turns interactive form elements into ordinary page content. It is what you want when a completed document must be sent, archived or submitted without depending on every recipient's form support.

```text
stored value      "what you typed"
      |
appearance stream "how that value is drawn"    <- what print and flatten rely on
      |
flattened page    "static content on the page" <- what I needed to send
```

My best explanation is that the form's appearance information was the weak link, and that different PDF renderers handle that differently. I did not inspect the file's internals, and I do not know how the form was produced, so I am not blaming its author or any particular viewer. It is a working explanation that fits what I saw and what fixed it.

## An afternoon of making computers do computer things

Here is what I tried, without embellishment:

- **`pdftk`** confirmed the stored values and exported them to FDF. Useful evidence, but not a fix.
- **Ghostscript** processed the PDF but did not preserve the values.
- **LibreOffice Draw** was not useful for this document.
- **PyMuPDF** was an option, but the local CachyOS package had a dependency problem.
- **MuPDF** had a dependency issue of its own at first. Once it worked, the first `mutool bake` attempt did not solve the problem.
- **`mutool clean -O appearance=all`**, followed by baking, also failed. In hindsight, the `mutool clean` documentation describes `-O` differently from what I had assumed, which is a good reminder that desperate command-line guessing is not a method.

By then "just fill in the form" had become a document forensics exercise. The lawyer wanted a PDF. I had accidentally become a PDF engineer.

## The magic of `-AA`

The breakthrough was `mutool clean -AA` followed by `mutool bake`.

### The two commands that finally worked

```bash
mutool clean -AA \
    CCF---Creditor---2026.pdf \
    CCF---Creditor---2026-appearances.pdf

mutool bake \
    CCF---Creditor---2026-appearances.pdf \
    CCF---Creditor---2026-FINAL.pdf
```

- `mutool clean -AA` forces regeneration of all annotation and widget appearance streams.
- `mutool bake` then incorporates those appearances into the page content and removes the interactive widgets.

That also explains why `bake` alone failed: it can only bake what a widget currently looks like. If the appearance is unusable, the flattened page inherits the blank.

The final output kept the values I had entered.

> **Technical takeaway.** This fixed the problem I had, on the file I had. It is not a universal cure for broken PDFs. Always work on a copy, check every page of the result, verify the important fields before you submit anything, and do not upload confidential legal or financial documents to unknown online converters. A local command-line tool means the file never leaves your machine.

## About the form

The form was supplied through [BLR](https://blr.co.nz/). After eventually getting it to behave, I sent them feedback about what I had seen. This is not a complaint about the people involved or the legal process, and I am not suggesting their other documents behave this way. I have no idea how this particular file was authored. It is a technical observation about PDF interoperability, and a reminder that document workflows deserve a little more testing than they sometimes receive.

## Why this matters beyond one annoying PDF

Legal practices run on documents. Files are created, edited, completed, signed, converted, printed, shared, archived and submitted across different applications and operating systems. A small compatibility problem can turn an ordinary administrative task into an unplanned interruption.

One incident proves nothing about any particular firm. But it is a relatable example of questions worth asking:

- Are people spending time troubleshooting documents instead of serving clients?
- Do PDF forms behave the same way across the firm's devices and software?
- Are conversion and printing workflows reliable, or do they work until someone uses a different viewer?
- Are repetitive administrative tasks good candidates for automation?
- Does a critical workflow depend on one application, or on one person who knows the workaround?
- Are confidential client documents being handled securely, or are staff reaching for a free online converter because nothing else works?

Billable hours are expensive. Debugging a missing appearance stream should not be part of them.

## Technology shouldn't become the work

The practical lessons from the afternoon were not exotic:

- Confirm the data exists before assuming it is lost.
- Compare more than one renderer, because disagreement between them is a clue.
- Change one thing at a time and keep the original untouched.
- Verify the final output on the page, not in your head.
- Write the working steps down so the next person does not repeat the afternoon.

That last point is most of the job. Troubleshooting, cross-platform compatibility, document workflows and a bit of automation are the unglamorous parts of running a business on technology. They are what nCrypt does for clients: [fixed-scope technical projects and ongoing remote support](https://ncrypt.nz/) across Linux, Microsoft 365 and business systems, with the findings documented.

## The conclusion

We have container orchestration, local inference and distributed systems. Somewhere along the way we forgot to make a text box print. Somewhere, a PDF specification author is having a very different afternoon.

Your team should be spending its time helping clients, not negotiating with PDFs. If document workflows, business systems or everyday technology are creating friction in your practice or business, [book a free project scoping call](https://ncrypt.nz/#audit) or email [hello@ncrypt.nz](mailto:hello@ncrypt.nz). We will help you work out what is going wrong and find a practical fix.

If you like this kind of unglamorous problem solving, the [sandboxed Windows games on Linux write-up](/labs/sandbox-windows-games-linux/) and the [Proxmox backup restore verification note](/labs/proxmox-backup-restore-verification/) are in the same spirit: command-line tools, checked results, and no faith in anything that merely says "OK".

## References

- [mutool clean (MuPDF documentation)](https://mupdf.readthedocs.io/en/latest/tools/mutool-clean.html)
- [mutool bake (MuPDF documentation)](https://mupdf.readthedocs.io/en/latest/tools/mutool-bake.html)
