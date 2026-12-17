---
title: '"Just Fill In the PDF and Send It": A Simple, Easy Task in 2026'
slug: flatten-pdf-form-linux-mutool-clean-aa
description: 'AcroForm values showing on screen but missing when printing? How mutool clean -AA regenerated the appearance streams so mutool bake could flatten the PDF form on Linux.'
date: 2026-12-17
author: nCrypt Labs
category: Homelab
tags:
  - Linux
  - PDF
  - MuPDF
  - CachyOS
  - Troubleshooting
  - Command Line
  - Documents
status: draft
---

*A modern tale of legal paperwork, broken form fields, Linux command-line archaeology, and the extraordinary technological achievement of making a PDF print what it already knows.*

## The deceptively simple request

I needed to complete a creditor claim form and send it to a lawyer. The request was simple. Easy, even. The sort of thing that, in a sensible universe, takes five minutes:

1. Open the PDF.
2. Fill in the fields.
3. Save it.
4. Print or export it.
5. Send it to the lawyer.

I run containers, local inference and a small pile of self-hosted infrastructure. I assumed a form would be the easy part of my week.

That assumption did not survive contact with the PDF.

## It looks fine on my screen

The form opened. I filled it in. The values sat there in their little boxes in Zen (the Firefox-based browser I use) and in Okular, looking exactly as a completed form should look.

Then I tried to print it, and later to produce a flattened copy. The values were gone.

Not wrong. Not garbled. Absent. The boxes were there, the labels were there, and the answers I had just typed were not. The PDF had one job, and it had apparently read a different job description.

At this point the "simple" task acquired a second, unlisted step: find out why a document that clearly knows the answers refuses to show them to a printer.

## The PDF knows the answers. It just won't show them.

I did not make this up, and I did not imagine the saved values. Two checks showed the data was really in the file:

- The document was an **AcroForm** PDF, not an XFA form. That matters, because AcroForm is the older, more widely supported kind, and it ruled out one family of explanations.
- `pdftk` could read the saved field values and export them to FDF. The PDF knew the answers.

So the information existed. The problem was how it was being drawn.

Here is the useful bit of background. An AcroForm field stores two separate things:

- the **value**, which is the data you typed, and
- the **appearance**, a small drawing instruction (an appearance stream) that says how that value should look on the page.

A viewer can show you the value interactively even when the appearance is missing or broken, because it can draw the text itself. Printing and flattening are less forgiving. They tend to rely on the appearance streams that are actually in the file. If those are missing or wrong, you get a page with all the boxes and none of the content.

I should be honest about the limits of this diagnosis. I did not dig into the original file's internals to prove exactly which appearance streams were missing or broken. That explanation fits what I saw and what fixed it, but it is not a forensic report. And I am not claiming every PDF form behaves this way. This was one form.

```text
form value        "what you typed"
     |
appearance stream "how that value is drawn"   <- the part printing wants
     |
page content      "static, flattened result"  <- the part I needed
```

## A tour of increasingly unhelpful solutions

What follows is what I tried, in roughly the order I tried it. None of these are bad tools. They simply did not fix this particular file, on this particular afternoon.

- **Print straight from the viewers.** The values vanished.
- **Flatten the form in various ways.** The values vanished again, with more steps.
- **Ghostscript.** It processed the document, but it did not produce the result I needed.
- **LibreOffice Draw.** No help.
- **PyMuPDF.** Considered, until the local system package turned out to have a dependency problem.
- **MuPDF's command-line tools.** Also hit a dependency problem at first, on CachyOS. Once that was sorted, `mutool bake` on its own did not fix it. Neither did `mutool clean -O appearance=all`.

I want to pause on that last one, because the failures are part of the story. In hindsight, the `mutool clean` manual documents `-A` and `-AA` for appearance streams, and describes `-O` as an owner password for encryption. I had reached for an option that did not mean what I hoped. That is a fine illustration of how a simple task quietly turns into reading manuals.

By now "just fill in the form" had become a document forensics exercise. The lawyer wanted a PDF. I had accidentally become a PDF engineer.

## The breakthrough: `-AA`

The fix was two commands. The documentation for `mutool clean` describes `-A` as creating appearance streams for annotations that are missing them, and `-AA` as recreating appearance streams for **all** annotations. That was the part I needed.

### The fix

Work on a copy of your original, never the original itself.

```bash
mutool clean -AA \
    CCF---Creditor---2026.pdf \
    CCF---Creditor---2026-appearances.pdf

mutool bake \
    CCF---Creditor---2026-appearances.pdf \
    CCF---Creditor---2026-FINAL.pdf
```

What each command does:

- `mutool clean -AA` rewrites the file and regenerates the appearance streams for all annotations and form widgets.
- `mutool bake` takes that result and bakes the form into static page content. Per the MuPDF documentation, annotations and widgets are drawn into the page contents and are no longer separate, editable objects.

The final PDF kept the values I had entered. The form was simple again, in the sense that it was finally a flat page that printed what it contained.

## Why this worked

Putting the pieces together: the viewers were showing me the stored values, and printing and flattening were relying on appearance streams that did not give them anything to draw. Running `clean -AA` first gave every widget a fresh appearance. Running `bake` second then had something real to fold into the page.

That is also why `bake` alone failed. It can only bake what a widget currently looks like. If the appearance is not usable, the baked page inherits the blank.

I did not inspect the intermediate file in detail, so treat this as a working explanation, not a proven one. It matches the documentation and the result.

## Lessons learned

If you are facing something similar, this is the short checklist I would follow:

- **Check whether the form is AcroForm or XFA first.** It narrows the tools that can help.
- **Confirm the values are really saved.** A tool such as `pdftk` can read the fields back and export them to FDF.
- **Suspect appearance streams when values show on screen but not in print.** A viewer displaying a value is not proof that a printer can.
- **Try `mutool clean -AA`, then `mutool bake`, on a copy.** Do not assume it works for every PDF.
- **Check the result before you send it.** Open the output and verify every page and every important field.
- **Keep confidential documents off random online converters.** A legal or financial form is exactly the wrong thing to upload to a free "PDF fixer" website. A local command-line tool means the file never leaves your machine.

## The conclusion

We have container orchestration, local inference and distributed systems. Somewhere along the way, we forgot to make a text box print.

The task was described to me as simple, and in the end it was: two commands. The simple part was just buried under an afternoon of finding out which two. If your PDF form shows its answers politely on screen and then refuses to print them, you are not imagining it, and you are not alone.

If you enjoy this kind of unglamorous Linux problem solving, the [sandboxed Windows games on Linux write-up](/labs/sandbox-windows-games-linux/) and the [Proxmox backup restore verification note](/labs/proxmox-backup-restore-verification/) are in the same spirit: command-line tools, checked results, and no faith in anything that merely says "OK".

*Complexity achieved: one form, one lawyer, two commands.*

## References

- [mutool clean (MuPDF documentation)](https://mupdf.readthedocs.io/en/latest/tools/mutool-clean.html)
- [mutool bake (MuPDF documentation)](https://mupdf.readthedocs.io/en/latest/tools/mutool-bake.html)
