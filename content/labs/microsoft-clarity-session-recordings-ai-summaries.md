---
title: 'Microsoft Clarity Recorded My Visitor, Then Explained Them in Gen Z Slang'
slug: microsoft-clarity-session-recordings-ai-summaries
description: 'Microsoft Clarity replays a visitor''s mouse, scrolls and clicks, then has AI sum up the visit. What it showed on my own site, how it works, and how to block it.'
date: 2027-01-14
author: nCrypt Labs
category: Security
tags:
  - Privacy
  - Analytics
  - Microsoft Clarity
  - Heatmaps
  - Ad Blocking
  - Web Development
status: draft
---

Somebody visited my website, and an AI told me about it like this:

> This user pulled up the nCrypt home page, then literally dipped for a bit, came back and clicked on like they just remembered why they were here. They scrolled through CreatorOps for a hot sec, then bounced back to the home page and instantly tapped on LithoTrak, low-key speedrunning the site for real. Ended their run on the LithoTrak page, no extra moves, just vibes. It's giving mission complete energy.

There were emojis as well. I've spared you those.

I laughed. Then I read it again without the slang. It said where a stranger went on my site, in what order, how long they lingered and where they stopped. That is a surprisingly complete account of somebody who only came to look at a web page.

## I only came in to look at the numbers

If you run a website, you end up with a small collection of dashboards. Google Search Console tells you how you're doing in search: your position, your clicks, your reasons to be sad. Google Analytics tells you how many people turned up and roughly what they did.

Microsoft Clarity starts where those leave off. It shows you what a person did on the page after they arrived. It has heat maps, which show the parts of a page that get clicked the most, and it has recordings.

I knew it had recordings. Knowing that and watching one are different experiences.

## The cursor that wasn't mine

I opened a recording of a visit to my own site. There was a little media player along the bottom, and I pressed play.

Nothing happened. I'd forgotten where the activity started, so I did what anyone does with a slow film and dragged it forward. Still nothing. I dragged it again.

Then a cursor shot across the page.

It wasn't my cursor. Somebody had really sat there, moved their mouse like that, scrolled down, scrolled back up and clicked a link. I narrated it out loud like a wildlife documentary: they've clicked on something, they've changed page, oh no, it's gone back to the start.

It's spooky, and a bit dystopian. It's also extremely useful, which is the annoying part.

## It isn't a video, and that's the clever bit

Nobody is filming your screen. Tools like this generally note down what the page looked like and what changed, then act it out again later. Microsoft publishes Clarity's tracking code as [microsoft/clarity](https://github.com/microsoft/clarity), and [rrweb](https://github.com/rrweb-io/rrweb) is a well-known open source library built on the same idea.

The principle is small enough to try yourself. This is my toy version, not Clarity's code. Paste it into the browser console on a page of your own, and it keeps everything in that tab:

```js
const tape = [];
const began = performance.now();

const note = (type, data) =>
  tape.push({ t: performance.now() - began, type, ...data });

let lastMove = 0;
addEventListener('pointermove', (e) => {
  if (performance.now() - lastMove < 50) return;
  lastMove = performance.now();
  note('move', { x: e.clientX, y: e.clientY });
});

addEventListener('scroll', () => note('scroll', { top: window.scrollY }));

addEventListener('click', (e) => {
  const target = e.target.closest('a, button') ?? e.target;
  note('click', {
    x: e.clientX,
    y: e.clientY,
    on: target.textContent.trim().slice(0, 40) || target.tagName,
  });
}, true);
```

Wiggle the mouse, scroll about and click something that doesn't leave the page. Then play yourself back:

```js
function replay(events) {
  const dot = document.createElement('div');
  dot.style.cssText = `position:fixed;width:14px;height:14px;
    border-radius:50%;background:crimson;pointer-events:none;z-index:99999`;
  document.body.append(dot);

  const first = events[0].t; // skip the boring bit at the start
  for (const e of events) {
    setTimeout(() => {
      if (e.type === 'scroll') return window.scrollTo(0, e.top);
      dot.style.left = `${e.x}px`;
      dot.style.top = `${e.y}px`;
      if (e.type === 'click') {
        dot.animate([{ transform: 'scale(3)' }, { transform: 'scale(1)' }], 300);
      }
    }, e.t - first);
  }
}

replay([...tape]);
```

That red dot is you, a minute ago. A real product also has to capture the page itself, follow you between pages and send it all to a server, but the uncanny feeling is included free of charge.

The same tape gives you a crude heat map. Count the clicks:

```js
const heat = {};
for (const e of tape.filter((e) => e.type === 'click')) {
  heat[e.on] = (heat[e.on] ?? 0) + 1;
}
console.table(heat);
```

This is the honest case for the tool. If everyone clicks one thing, make it easier to reach. If people keep abandoning the checkout, take out some clicks. For people who do search optimisation or interface design, that's gold.

## Then I found a button marked "slang"

Off to the side of the recording was a toggle: *slang on*.

What the hell was that?

I turned it off first, like a responsible adult, and generated the ordinary version. Clarity calls these session insights. It had a think and gave me a sensible paragraph: the visitor arrived from Google, went to this page, then that one.

Then I turned the slang on, and it broke.

Nothing came back. I tried again. I put forward several theories, all of them worthless, including high traffic and a failure in the bot's slang module. I was surprisingly upset. I'd known about this feature for about a minute, and I was already grieving it.

Then it loaded, and I got the paragraph at the top of this article.

I can't see how Clarity does it. But if you built one yourself, the slang switch could be about this complicated:

```js
const slang = true;

const prompt = [
  'Summarise this website visit in one short paragraph.',
  'Say where the visitor came from, what they looked at and where they left.',
  slang ? 'Write it in Gen Z slang, with emojis.' : 'Write it in plain English.',
  JSON.stringify(tape.filter((e) => e.type !== 'move')),
].join('\n');

console.log(prompt);
```

One line for the comedy. The rest is the part to think about.

## The joke is carrying something heavier

Watching recordings is slow. I'd just proved that by failing to find the interesting part of one. That tedium was, by accident, a sort of privacy protection: nobody has the patience to sit through every visit.

A summary removes the tedium. You can skim visits like emails.

It isn't a name and address. I didn't see an IP address in what I was looking at, and I don't know who that visitor was. But it was one person's visit, told as a story, and I doubt they knew there was a narrator.

Also, somewhere, litres of water are cooling a data centre so that an analytics tool can say "just vibes". I don't have a joke for that. It already is one.

## How to stay out of the film

The good news is that the whole trick depends on your browser fetching a script. A typical Clarity tag looks like this, with a placeholder for the project ID:

```html
<script type="text/javascript">
  (function(c,l,a,r,i,t,y){
    c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
    t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
    y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
  })(window, document, "clarity", "script", "YOUR_PROJECT_ID");
</script>
```

All that punctuation boils down to "go and get the recorder from `clarity.ms`". If that request fails, there's no recorder.

So an ordinary content blocker does the job. [uBlock Origin](https://github.com/gorhill/uBlock) and [Ghostery](https://github.com/ghostery/ghostery-extension) are both good places to start. If your browser no longer supports the full uBlock Origin, there's [uBlock Origin Lite](https://github.com/uBlockOrigin/uBOL-home).

Your blocker's standard lists may well cover Clarity already. To be certain in uBlock Origin, add this under "My filters":

```text
||clarity.ms^
```

If you run [Pi-hole](https://github.com/pi-hole/pi-hole), you can refuse the domain and its subdomains for everything that uses it for DNS:

```bash
pihole --wild clarity.ms
```

Then ask your Pi-hole for the address, using its own hostname here. With default settings, a blocked name comes back as `0.0.0.0`:

```bash
dig +short www.clarity.ms @pihole.example.lan
```

## Don't trust the obvious check

It's tempting to open the console and see whether Clarity exists:

```js
typeof window.clarity
```

That can say `function` even when your blocker is working perfectly. Look at the second line of the tag: the page creates a stand-in `clarity` function before it fetches anything. The stand-in only queues up calls for a recorder that never arrives.

Use the Network tab instead. Open the developer tools, type `clarity` into the filter and reload. You want to see the request blocked, or no request at all.

## If you're the one holding the camera

That's me, in this story, so this section is aimed squarely at my own forehead.

First, find out where you're using it. This checks one page's HTML, though it will miss a tag added by a tag manager:

```bash
curl -fsSL https://www.example.com/ | grep -o 'clarity\.ms/tag' || echo 'not in the HTML'
```

Next, hide what you have no business seeing. Clarity has masking settings for the whole project, and you can mark individual elements too:

```html
<section data-clarity-mask="true">
  <h2>Your order</h2>
  <p>Delivery details go here</p>
</section>
```

Better still, leave the tag off account and payment pages altogether. You can't leak a recording you never made.

Finally, ask before you press record. A simple version is to hold the tag back until somebody agrees:

```js
function loadClarity(projectId) {
  window.clarity = window.clarity || function () {
    (window.clarity.q = window.clarity.q || []).push(arguments);
  };
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.clarity.ms/tag/${projectId}`;
  document.head.append(script);
}

document.querySelector('#allow-recording')
  ?.addEventListener('click', () => loadClarity('YOUR_PROJECT_ID'), { once: true });
```

A real site also needs to remember the answer, pass it on to Clarity and let people change their mind. Say in your privacy policy that you use session recording, and name the tool. The consent rules depend on where your visitors are, so check those properly and not in an article containing the phrase "hot sec".

## Mission complete energy

I went in to look at a dashboard and came out having watched a stranger's mouse, which wasn't on the to-do list.

I still think Clarity is a very good tool. It's also very spy-ey, and both can be true. If you build sites, it will show you things that visitor counts can't. If you merely visit them, a content blocker takes a couple of minutes to install.

And if you were the one who pulled up my home page, dipped, and came back: thank you for stopping by. I hope you found what you were after. The robot seemed to think so.
