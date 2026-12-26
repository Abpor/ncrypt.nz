---
title: 'One SVG, Every Favicon: Generating Brand Assets With a Script'
slug: one-svg-mark-to-every-brand-asset
description: 'Turning one SVG mark into favicons, touch icons, logos and social banners with Python, a headless browser and fontTools, with no design tool in the loop.'
date: 2027-03-18
author: nCrypt Labs
category: Automation
tags:
  - Automation
  - Branding
  - Python
  - SVG
status: draft
---

I have more brands than a sensible person and fewer icons than any of them needed. One tab showed a blank page symbol. Another showed a different company's idea of me.

The fix was a script, because drawing the same square forty times is how I find out I have other hobbies.

## Let a browser do the rendering

Each brand starts with one `favicon.svg`. A headless Chromium turns it into a PNG, with a transparent background:

```python
subprocess.run([CHROME, "--no-sandbox", f"--screenshot={shot}",
                "--window-size=512,512",
                "--default-background-color=00000000",
                source.as_uri()], check=True, capture_output=True)
```

`--no-sandbox` is there because this renders my own files inside a container. Do not copy it into anything that opens pages you did not write.

One line after that has earned its place:

```python
assert icon.size == (512, 512) and icon.getpixel((256, 4))[3] == 255
```

A failed render is often a perfectly valid, perfectly empty image. The assert checks that something solid is near the top edge, where my tile should be. It is crude and it has no opinion about taste.

Pillow then writes the other sizes:

```python
icon.save(out / "favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
```

The Apple touch icon gets a solid background first. iOS rounds the corners itself, so the artwork needs to reach all four.

## Turn the words into shapes

A logo is a mark plus a name. If the name stays as SVG `<text>`, it renders in whatever font the viewer has, and your careful brand arrives in Times New Roman.

fontTools can convert each letter into a path:

```python
for char in text:
    name = cmap[ord(char)]  # KeyError = font lacks the glyph
    pen = SVGPathPen(glyphs)
    glyphs[name].draw(pen)
    out.append(f'<path transform="translate({x:.2f} {baseline:.2f}) '
               f'scale({scale:.5f} {-scale:.5f})" d="{pen.getCommands()}"/>')
    x += glyphs[name].width * scale + tracking * size
```

The negative vertical scale is there because fonts count upwards and SVG counts downwards. Forget it once and you will have an upside-down company.

This places letters by their width and a fixed tracking value. It applies no kerning, which was fine for short brand names and would not be for a paragraph. Check the font's licence allows this use.

## Banners, and the part that gets cropped

Social platforms each want a different rectangle, then crop it differently on a phone. So every size in the script carries two pairs of numbers: the canvas, and the safe area in the middle.

```python
"banner-youtube-2560x1440": (2560, 1440, 1546, 423),
```

Everything that matters goes inside the second pair. The rest is background that some devices will enjoy and others will never meet.

## Look at the output

The script finishes by building a contact sheet: every logo on light and dark, every icon, every share image, on one page. I look at that, not at a folder of filenames.

"Look at" is doing some work here. I checked a sample of the banners, not every one. The assert caught empty renders, and nothing catches a headline that is technically present and visually sad.

## What it did not solve

Uploading to social platforms is still manual. So is noticing that a share image needs a matching tag in the page's HTML, because a beautiful `og.png` that no page mentions is a private joke.

And I wrote the generator in a temporary folder, which is the traditional home of scripts you will definitely want again. Put it in a repository first. I am saying this to you because I am evidently not listening.
