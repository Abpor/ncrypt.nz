---
title: 'We are not a reliable delivery company: Totally Reliable Delivery Service'
slug: totally-reliable-delivery-service-co-op-chaos
description: 'Two couriers, one blimp, a barrel of crude and very little dignity. What an evening of Totally Reliable Delivery Service taught us about teamwork, retries and forklifts.'
date: 2027-03-25
author: nCrypt Labs
category: Gaming
tags:
  - Totally Reliable Delivery Service
  - Co Op
  - Physics Games
  - Gameplay
status: draft
---

"I'm falling right out of the sky."

That was the delivery update, about twenty-five minutes into our shift. The parcel was supposed to go to the top of a blimp. The steering had stopped being something we had and become something we used to have. One of us was shouting "wait for me" at the other, over and over, as if gravity takes requests.

It did not wait. "I couldn't save you," came the report, followed shortly by the most honest sentence in logistics: "Like, we need a new package."

This is the story of how two people joined a courier company, and why you should collect your parcel in person.

## The job interview was a head injury

Totally Reliable Delivery Service is a co-op physics game about delivering packages with a body that has only a passing interest in helping you. You pick up a job, you get the box to the marked spot, you get paid. A child could explain it.

The catch is that your courier is a ragdoll. Each arm grabs separately, momentum is always slightly ahead of you, and a modest bump puts you flat on the floor. We had been playing for a little over a minute when the first workplace incident was logged: "I knocked myself out."

Then we went online, met up, and found that we had turned up to work as the same person. "Why do you look exactly like me?" is not a great first question for a new colleague, but it was a fair one.

## Pull the lever, mate

Our early deliveries were less about parcels and more about industrial relations. One job had a lever. One of us could see that the lever was important. The other was, at that moment, "literally inside yourself", which is a sentence that makes sense only in a physics game.

"Give the lever a tug, mate."

"You have to pull the lever, mate."

"All right, there's a lever, right?"

This is the real game. The boxes are just there to give you something to argue about. Any task that needs one person to operate a thing while another person stands on the thing becomes a small management crisis, and we handled ours with the calm authority of two people who had also not read the instructions.

"This is the intended experience," one of us said. I still think that might be true.

## Marooned at the Happy Clam Resort

Next came a helicopter, because the game will happily hand aircraft to people who have just lost an argument with a lever. The plan was simple: get in, fly, earn us some quid.

What happened was that someone couldn't use both hands, someone froze up, and then there was swimming. We washed up on the shore of a place called the Happy Clam Resort. One of us had acquired a fish. One of us had lost their pants. The other appeared to be wearing them, and there is no polite way to raise that with a colleague.

It was there, damp and under-dressed, that we held our first performance review:

> "I don't know if we really are a reliable delivery company, you know."

Nobody argued.

## The blimp, and other career-limiting moves

By now we had developed a technique, which was to say "lift with your knees" and then not do that. We had learned that some boxes are a "twofer", needing both of us. We had learned to do stretches first. We were, by our own standards, professionals.

So we took the blimp job.

You know how that ended. For the record, the pilot had identified the root cause in advance ("I don't have very powerful steering") and had even found the mitigation ("it is much easier to control with two hands"). Then the steering went, the sky went, and the package went with them. Good analysis is no substitute for altitude.

## A short detour into actual reliable delivery

This is a tech site, so I have to point out that "reliable delivery" is a real engineering problem, and that we had accidentally built one of the standard answers to it.

When one system sends a message to another, things get lost. The usual fix is **at-least-once delivery**: keep sending until somebody confirms it arrived. Message brokers such as [RabbitMQ](https://github.com/rabbitmq/rabbitmq-server) support this with acknowledgements. If the consumer disappears before confirming, the message goes back in the queue for another go.

Our method, sketched in Python, looks something like this:

```python
import random
import time


class FellOutOfTheSky(Exception):
    """The courier is no longer attached to the vehicle."""


def attempt_delivery(package: str) -> str:
    if random.random() < 0.7:  # a generous estimate of our skill
        raise FellOutOfTheSky(package)
    return f"{package}: delivered, technically"


def deliver(package: str, max_attempts: int = 5) -> str:
    for attempt in range(1, max_attempts + 1):
        try:
            return attempt_delivery(package)
        except FellOutOfTheSky:
            if attempt == max_attempts:
                raise
            print("Like, we need a new package.")
            time.sleep(2 ** attempt)  # do some stretches


print(deliver("teddy bear"))
```

Three details matter in real systems, and we got all of them wrong in the game:

- **Back off between attempts.** The growing pause gives whatever broke a chance to recover. We preferred to run straight back at it.
- **Set a limit.** After enough failures, stop and tell someone. In messaging, the failures often go to a dead-letter queue. Ours went into the sea.
- **Make repeats harmless.** At-least-once means sometimes twice. The receiver should cope with a duplicate, which engineers call being *idempotent*. A second barrel of crude is not idempotent.

## The golden hook changes everything

The breakthrough came just past the half-hour mark. "You can strap delivery parcels onto the side. On the hooks."

It was a revelation. Until then, our cargo policy had been hope. Now we could attach the box to the vehicle, like a company that had met a box before.

Naturally, we then forgot how to do it. "How do you strap it to the side?" was followed by "I did it before, but...", and a long investigation into a blue ring whose purpose we never worked out. Eventually, with real wonder: "Oh wait, is that strapped on now?"

"It does appear to be strapped on."

Moments later, the same courier was unconscious. The cargo was secure. The staff were not.

## That is a log

With our new skills we took on more ambitious freight. There was a job that ended with "What exploded?" and a quiet agreement to start that one again. There was a delivery that turned out to be a log ("I was not expecting a log"). There was a barrel of crude, which we suspected "could be dangerous" and hooked on anyway.

Along the way we also picked up our one solid control tip: **hold Ctrl to lift**. We found this out more than forty minutes in. Please learn from us, since nobody else should have to.

## Moving the needle, with a forklift

Then came the forklift.

"This forklift is not very good at this box," said the driver, which is what I will be saying about all my tools from now on. When their qualifications were questioned, they pointed out that if they were forklift certified, we would already know about it.

But something odd happened. We looked at the job and made a plan. The box didn't have far to go. A truck was in the way. So one person would move the truck while the other drove the forklift. Two people, two tasks, both at the same time.

We nearly got gold.

Nearly getting gold is a dangerous thing to do to people like us. Within a minute we were talking about optimising workflows, a customer-first experience and really moving the needle. We had been competent once, briefly, and had gone straight into management.

## Should you apply?

Yes, with a friend, and ideally one who will forgive you. A few things we would tell a new starter:

- **Hold Ctrl to lift**, and find that out before minute forty.
- **Use the hooks.** Strapped cargo survives your driving. You may not.
- **Use both hands**, especially in anything that flies.
- **Clear the route first.** Moving the truck before the box turned chaos into nearly gold.
- **Restart without shame.** A battered package is a lesson. Get another one.

The physics are, as one of us put it, "certainly something". The controls are awkward on purpose, and the fun is in the gap between the simple thing you meant to do and what your arms did instead. Played for efficiency, it would be maddening. Played with someone who is currently wearing your pants, it's a great evening.

We never became a reliable delivery company. But we did turn up, we did keep trying, and at least one box was strapped on properly.

If you were expecting a parcel, try the sea.
