---
title: 'The Meta Token That Could See Nothing: System Users, Insights and a Greyed-Out Button'
slug: meta-system-user-token-no-pages-insights
description: 'My Meta system user token was valid, had every scope I asked for and could reach no Pages at all. How I found out why, with the Python checks and the portfolio fix.'
date: 2027-03-02
author: nCrypt Labs
category: Automation
tags:
  - Meta
  - Instagram
  - Facebook
  - Graph API
  - Analytics
  - Python
  - Self Hosting
status: draft
---

The token was valid. It had all four permissions I had asked for. It was, by every measure on the screen, an excellent token.

It could see nothing. No Pages, no Instagram accounts, not a single like. I had been issued a beautifully printed key to a building with no doors.

All I wanted was to read my own numbers. I was building a [small self-hosted analytics stack](/labs/self-hosted-social-analytics-youtube-meta-tiktok/) for the videos I post, and Instagram and Facebook were next on the list. I had braced myself for app review. For reading my own accounts, app review turned out not to be the obstacle. The obstacle was a permissions model with more layers than I had patience.

## Who is this token, anyway?

A normal Meta token belongs to a person. It expires, and it's tied to your own login, which isn't what you want in a job that runs at night while you're asleep.

The better fit is a **system user**: a sort of robot employee in Business settings. Its token can be set never to expire, so nobody has to click "Continue as..." at two in the morning.

The recipe goes like this:

1. Use an existing developer app, or create a Business-type one. If Meta asks for a "use case", look for **Other**, which leads to the classic product list.
2. Add **Instagram**, using the **API setup with Facebook login**.
3. In Business settings, add the app to your portfolio.
4. Create a system user with the **Employee** role.
5. Give that system user a role on the app.
6. Generate a token with the scopes you need.

Step 2 comes with a label that says "legacy", and Meta would rather you used its newer Instagram login. I stayed with the old one on purpose, because it works with a system user token. If it's retired one day, my API calls will change and the rest of the system won't notice.

Step 5 is the one you'll forget. I know because the token screen told me "No permissions available", which sounds like a verdict on your character and actually means "this robot has no role on this app".

I asked for four scopes:

```text
instagram_basic
instagram_manage_insights
pages_read_engagement
read_insights
```

`instagram_manage_insights` sounds as if it lets you *manage* insights, perhaps by improving them. Sadly, it only reads.

## Error 400, and not another word

I wrote a check that looked up each account, ran it, and got HTTP 400. For everything. With no explanation.

I grumbled about unhelpful APIs for a bit before noticing that the unhelpful party was me. Meta's Graph API *does* explain itself, in the body of the error response. Python's `urllib` raises an exception on a 400, and my code was catching it, printing the number and throwing the explanation in the bin.

Something like this fixes it:

```python
import json, urllib.error, urllib.request
from urllib.parse import urlencode

GRAPH = "https://graph.facebook.com/vXX.X"   # use the current version

class GraphError(Exception):
    pass

def graph(path, token, **params):
    request = urllib.request.Request(
        f"{GRAPH}/{path}?{urlencode(params)}",
        headers={"Authorization": f"Bearer {token}"})
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)
    except urllib.error.HTTPError as err:
        try:
            detail = json.load(err).get("error", {})
        except ValueError:
            detail = {}
        raise GraphError(
            f"{path}: HTTP {err.code}, code {detail.get('code')}: "
            f"{detail.get('message', 'no message')}") from None
```

The token goes in a header, not in the address, so it can't sneak into a log along with the URL.

Now the errors could talk. Facebook gave me code 10, a missing permission. Instagram said the object did not exist *or* could not be loaded due to missing permissions, which is a wonderful sentence. It's the API equivalent of a receptionist saying "there's no one here by that name, and if there were, I couldn't tell you".

## Stop asking what it can do. Ask what it can see

Missing permissions? I had four! I'd ticked them myself! I went back and looked at the ticks. They were still ticked.

Eventually I stopped asking the token for things and started asking it about itself. There are two questions, and the difference between them is the whole article:

```python
def describe(token):
    perms = graph("me/permissions", token)["data"]
    print("scopes:", [p["permission"] for p in perms if p["status"] == "granted"])

    pages = graph("me/accounts", token,
                  fields="id,name,instagram_business_account")["data"]
    if not pages:
        print("pages: NONE. The token works, but no assets are assigned to it.")
    for page in pages:
        instagram = page.get("instagram_business_account", {}).get("id", "none linked")
        print(f"page: {page['name']} ({page['id']}), instagram: {instagram}")
```

The first answer was perfect: four scopes, all granted. The second was an empty list.

There it was. **Scopes say what a token may do. Assets say what it may do it to.** I had hired a robot, given it a job description, and never told it where the office was.

The fix is in Business settings: assign each Page and Instagram account to the system user. I ran the check again, and there were my accounts, listed by their proper names. I was unreasonably happy to see them.

## Give the robot the smallest key

When you assign an asset, Meta offers a menu of access: content, messages, ads, insights and so on. It's tempting to tick the lot and never think about it again.

Tick **Insights**, and only Insights. The Content option would let the system user create and delete posts. My scopes were read-only anyway, but a job that counts likes has no business being *able* to delete a video, and I'd rather have two locks than one good intention. Insights alone was enough for the account lookups.

## "Come back in some weeks"

One brand worked. The rest were invisible, because over the years I had managed to spread my brands across several business portfolios. A system user only sees assets in its own.

I could have made a robot for each portfolio, each with its own token to look after. But Meta lets portfolios share assets as **partners**, so I went to my main portfolio to add the others.

The button was grey. A message told me I'd have to wait some weeks.

I've dealt with enough forms in my life to accept this sort of thing. I very nearly closed the tab and put a reminder in the calendar. Then, mostly out of stubbornness, I tried it from the other end:

1. Open the *other* portfolio, the one that owns the Page.
2. Add the main portfolio as its partner.
3. Share the Page and the Instagram account, with Insights only.
4. Go back to the main portfolio and assign them to the system user.

It worked immediately. No wait, no message. The front door was locked for weeks and the side door was open the whole time.

As far as I can tell, the wait is a restriction on newer portfolios adding partners, and it didn't apply to sharing from the other side. Your portfolios may behave differently, but the other direction takes five minutes to try and "some weeks" takes some weeks.

## One token, every brand

The credentials file is delightfully dull. Every brand carries the same token, with its own account IDs:

```json
{"brands": {
  "orbit": {"token": "SYSTEM_USER_TOKEN", "ig_user_id": "IG_USER_ID_1", "fb_page_id": "PAGE_ID_1"},
  "pulse": {"token": "SYSTEM_USER_TOKEN", "ig_user_id": "IG_USER_ID_2", "fb_page_id": "PAGE_ID_2"}
}}
```

A token that never expires deserves some respect, so keep the file outside your repository and readable only by root:

```bash
sudo chown root:root /etc/social-stats/meta.json
sudo chmod 600 /etc/social-stats/meta.json
```

Then one loop confirms that each ID belongs to the brand you think it does:

```python
def check_brands(path="/etc/social-stats/meta.json"):
    with open(path) as handle:
        brands = json.load(handle)["brands"]
    for brand, cfg in brands.items():
        try:
            page = graph(cfg["fb_page_id"], cfg["token"], fields="name")
            insta = graph(cfg["ig_user_id"], cfg["token"], fields="username")
            print(f"{brand}: {page['name']} / {insta['username']}")
        except GraphError as err:
            print(f"{brand}: FAILED, {err}")
```

Read the names, don't just count the successes. On the YouTube side of this project I had a perfectly healthy token attached to the wrong brand, and I have trusted nothing since.

## The numbers themselves are fussy

There's one more wrinkle waiting. For a single post, these insights come as lifetime totals, not daily figures. So my collector saves each night's total and stores the difference from the one before.

The available metrics also vary by media type, and one unsupported name can sink the whole request. So the collector asks for everything at once, and if that's refused, it asks for one at a time and keeps what it gets:

```python
WANTED = ["views", "reach", "likes", "comments", "shares", "saved"]

def media_insights(media_id, token):
    def fetch(names):
        data = graph(f"{media_id}/insights", token, metric=",".join(names))["data"]
        return {m["name"]: m["values"][0]["value"] for m in data}

    try:
        return fetch(WANTED)
    except GraphError:
        found, problems = {}, []
        for name in WANTED:
            try:
                found.update(fetch([name]))
            except GraphError as err:
                problems.append(str(err))
        if not found:
            raise GraphError("; ".join(problems))
        return found
```

Look at the end of that function. If *every* metric fails, it raises an error and doesn't return an empty result. An empty result looks like a quiet day on Instagram. A dead token should never be able to pass for a quiet day.

I should be honest that this last part hasn't met a live post yet. The account lookups work for every brand; the per-post numbers are the next thing to prove.

## If you're staring at error 10 right now

Go through these in order:

1. Print the error *body*, not just the status code.
2. Call `/me/permissions`. If scopes are missing, make a new token.
3. Call `/me/accounts`. If it's empty, assign the assets.
4. If the assets aren't there to assign, they're probably in another portfolio. Share them from that side.
5. If a button tells you to wait for weeks, check whether there's a side door.

I spent my time suspecting the token, and the token was innocent. It had been standing there with its credentials in order, waiting for someone to tell it where to go.
