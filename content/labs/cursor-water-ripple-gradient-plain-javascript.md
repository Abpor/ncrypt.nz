---
title: 'A Cursor Water Ripple and Gradient Effect in Plain JavaScript'
slug: cursor-water-ripple-gradient-plain-javascript
description: 'A canvas water ripple that flows around page elements, plus a gradient that follows the pointer. No libraries, and it backs off for touch and reduced motion.'
date: 2027-01-26
author: nCrypt Labs
category: Automation
tags:
  - JavaScript
  - Canvas
  - Animation
  - Accessibility
  - Web Design
status: draft
---

*Code taken from a snapshot of a live shop home page, with two class names made generic. I have not measured its performance or tested it across browsers.*

Moving the mouse across the page leaves ripples, like dragging a finger through water. The ripples bounce off the header, images, cards and buttons. Behind them, a soft gradient shifts with the pointer. Both are plain JavaScript with no libraries.

## The ripple idea

The classic water effect keeps two grids of heights: the current one and the previous one. For each cell, the next height is half the sum of its four neighbours, minus the cell's previous height. Multiply by a number just under 1 so the waves die out.

Three choices keep it small:

- The grid is coarse: one cell per 6 by 6 pixels.
- The grid is drawn into a small offscreen canvas, then stretched over the window. Positive heights are white, negative heights are dark blue, and the alpha is capped so it stays faint.
- The visible canvas is `position: fixed` with `pointer-events: none`, so it never blocks a click. It is `aria-hidden`.

## Walls

Elements matching the `WALLS` selector are turned into blocked cells. A blocked cell is held at zero, so waves reflect off it, and its rectangle is cleared from the canvas so nothing is drawn over the element.

The rectangles are read again on every animation frame, so scrolling keeps the walls in the right place. That is a layout read per element per frame. It is fine to start with for a few elements. Measure it before using a selector that matches hundreds.

## Stopping when the water is still

The loop adds up the wave energy each frame. After 30 quiet frames in a row it clears the canvas and stops asking for frames. The next pointer movement starts it again.

## The ripple code

Set `WALLS` to match your own page.

```js
(function () {
    if (matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse)').matches) return;

    var CELL = 6, WALLS = 'header, footer, img, .card, .button';
    var c = document.createElement('canvas'), g = c.getContext('2d');
    var sim = document.createElement('canvas'), sg = sim.getContext('2d');
    var w, h, now, prev, wall, pix, rects = [], running = false, quiet = 0;
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:20';
    document.body.appendChild(c);

    function resize() {
        c.width = innerWidth; c.height = innerHeight;
        w = sim.width = Math.ceil(innerWidth / CELL);
        h = sim.height = Math.ceil(innerHeight / CELL);
        now = new Float32Array(w * h); prev = new Float32Array(w * h); wall = new Uint8Array(w * h);
        pix = sg.createImageData(w, h);
    }

    function findWalls() {
        wall.fill(0);
        rects = [].map.call(document.querySelectorAll(WALLS), function (e) { return e.getBoundingClientRect(); })
            .filter(function (r) { return r.width && r.bottom > 0 && r.top < innerHeight; });
        rects.forEach(function (r) {
            for (var y = Math.max(0, r.top / CELL | 0); y < Math.min(h, Math.ceil(r.bottom / CELL)); y++)
                wall.fill(1, y * w + Math.max(0, r.left / CELL | 0), y * w + Math.min(w, Math.ceil(r.right / CELL)));
        });
    }

    function frame() {
        var x, y, i, v, energy = 0;
        findWalls();
        for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) {
            i = y * w + x;
            if (wall[i]) { prev[i] = 0; continue; }
            v = ((now[i - 1] + now[i + 1] + now[i - w] + now[i + w]) / 2 - prev[i]) * 0.965;
            prev[i] = v;
            energy += Math.abs(v);
        }
        var t = now; now = prev; prev = t;
        for (i = 0; i < w * h; i++) {
            v = wall[i] ? 0 : now[i];
            var p = i * 4, light = v > 0;
            pix.data[p] = light ? 255 : 40;
            pix.data[p + 1] = light ? 255 : 55;
            pix.data[p + 2] = light ? 255 : 90;
            pix.data[p + 3] = Math.min(110, Math.abs(v) * 90);
        }
        sg.putImageData(pix, 0, 0);
        g.clearRect(0, 0, c.width, c.height);
        g.drawImage(sim, 0, 0, w * CELL, h * CELL);
        rects.forEach(function (r) { g.clearRect(r.left, r.top, r.width, r.height); });
        quiet = energy < 1 ? quiet + 1 : 0;
        if (quiet < 30) requestAnimationFrame(frame);
        else { running = false; g.clearRect(0, 0, c.width, c.height); }
    }

    addEventListener('pointermove', function (e) {
        var x = e.clientX / CELL | 0, y = e.clientY / CELL | 0;
        if (x < 1 || y < 1 || x >= w - 1 || y >= h - 1 || wall[y * w + x]) return;
        for (var j = -1; j <= 1; j++) for (var k = -1; k <= 1; k++) if (!wall[(y + j) * w + x + k]) now[(y + j) * w + x + k] += j || k ? 0.3 : 0.9;
        quiet = 0;
        if (!running) { running = true; requestAnimationFrame(frame); }
    }, { passive: true });
    addEventListener('resize', resize);
    resize();
    findWalls();
})();
```

The simulation advances once per animation frame, so from reading the code, waves should travel faster on a high refresh rate screen.

## The gradient

Three large radial gradients sit on the `body` background. Their centres and strengths follow the pointer. Updates are limited to one per animation frame.

```js
(function () {
    var s = document.body.style, x = 0.5, y = 0.3, queued = false;

    function paint() {
        queued = false;
        function glow(cx, cy, rgb, a) {
            return 'radial-gradient(60vmax circle at ' + cx + '% ' + cy + '%, rgba(' + rgb + ',' + a.toFixed(3) + '), transparent 70%)';
        }
        s.backgroundImage = [
            glow(10 + x * 30, 10 + y * 30, '112,87,255', 0.07 + 0.07 * (1 - x)),
            glow(60 + x * 30, 20 + y * 30, '21,46,255', 0.035 + 0.05 * x),
            glow(30 + x * 40, 70 + y * 30, '222,217,208', 0.35 + 0.4 * y)
        ].join(',');
        s.backgroundAttachment = 'fixed';
    }

    function show() {
        [].forEach.call(document.querySelectorAll('.page-wrapper, .page-main'), function (e) { e.style.backgroundColor = 'transparent'; });
        paint();
    }
    if (document.readyState === 'loading') addEventListener('DOMContentLoaded', show); else show();
    if (matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse)').matches) return;
    addEventListener('pointermove', function (e) {
        x = e.clientX / innerWidth; y = e.clientY / innerHeight;
        if (!queued) { queued = true; requestAnimationFrame(paint); }
    }, { passive: true });
})();
```

`.page-wrapper` and `.page-main` are Magento's wrappers. They are made transparent so the `body` background shows through. Change those selectors for your own layout.

## Restraint

Both scripts check `(prefers-reduced-motion: reduce), (pointer: coarse)` when the page loads:

- The ripple does not start at all. No canvas is added.
- The gradient is painted once and then left still.

The check runs at load time only. Changing the setting takes effect on the next page load.

## Trying it

Put each script before the closing `body` tag. Then check it on your own page: scroll while the water moves, resize the window, click through the elements under the canvas, and turn on reduced motion and reload.
