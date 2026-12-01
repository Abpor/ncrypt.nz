---
title: "[FIXTURE] Labs article template"
slug: template-fixture
description: "Placeholder template-test content used to exercise the nCrypt Labs build without standing in for a real article."
date: 2026-11-29
author: nCrypt Labs
category: Reliability
tags:
  - build-test
  - Fixture
status: draft
---

This is placeholder template-test content. It is not the unavailable real article and must not be treated as editorial copy.

## Prepare the test

The fixture exercises a short unordered list:

- Confirm the content is visibly marked as a fixture.
- Keep the source in Git.
- Replace it only when approved editorial content is available.

### A smaller check

1. Build the site.
2. Inspect the preview.
3. Keep drafts out of production.

> A draft fixture is test material, not a publication.

## Inspect the output

| Check | Expected result |
| --- | --- |
| Status | Draft |
| Production route | Absent |

```bash
LABS_PREVIEW=1 node scripts/build-labs.mjs
```

![A small nCrypt Labs fixture grid](media/template-fixture.svg "Fixture image used by the template test")

## Follow the references

Read the [Labs landing page](/labs/) or visit the [nCrypt homepage](https://ncrypt.nz/). Use `status: published` only after review.

---

End of placeholder template-test content.
