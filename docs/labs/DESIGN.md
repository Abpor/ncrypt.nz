# nCrypt Labs design context

## North star

Labs is a calm technical field notebook for practitioners evaluating or implementing real systems. Its single job is to make detailed, source-controlled technical writing easy to scan and comfortable to read. It extends the homepage identity rather than introducing a publication sub-brand.

## Tokens and ownership

`labs/labs.css` is the runtime owner. It maps the homepage's established dark values: background `#080c0b`, surface `#0e1512`, accent `#00ffa0`, text `#e8f0ec`, and a contrast-adjusted Labs muted text `#91aa9f`. Space Grotesk is the restrained display face; a system sans stack carries long-form prose at 17px/1.7; DM Mono is reserved for metadata, code, and labels. There is no light theme.

## Layout and signature

Article prose is capped near 68 characters. The title header may use up to 52rem so display type can balance a CMS title without splitting ordinary words. The header, prose, table of contents, related notes, and CTA share a deliberate left edge inside that centred 52rem track; prose remains the narrower 68ch measure. The index uses ruled rows rather than cards. The signature element is a low-key field-note metadata rail—category, reading time, status-aware dates, and tags—which connects operational context to the article without decoration. Borders encode boundaries; no gradients, ornamental cards, or ambient animation are used.

## Accessibility and resilience

WCAG 2.2 AA is the target. Semantic landmarks, a skip link, visible `:focus-visible` outlines, native link behavior, sufficient muted-text contrast, reserved image geometry where available, and labelled horizontal scroll regions are mandatory. Tables and code own their mobile overflow. Scrollbars remain visible and themed with forced-colour fallback. Reduced-motion disables transitions and smooth scrolling. Pages remain fully usable without JavaScript.

## Responsive behavior

Wide screens keep index summaries in a second column. Article titles use explicit mobile (≤720px), tablet (721–1023px), and desktop (≥1024px) scales; negative tracking relaxes on small screens. Headings use normal word boundaries, manual hyphenation only, and progressive `text-wrap: balance`. Narrow screens linearise all information in source order and remove only the duplicate nav CTA, never content or primary navigation. Breadcrumbs wrap. Long code and tables scroll inside their own regions rather than widening the page.
