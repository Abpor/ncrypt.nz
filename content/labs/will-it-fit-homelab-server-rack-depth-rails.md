---
title: 'Will it fit? One server rack, one cupboard and ten hours of optimism'
slug: will-it-fit-homelab-server-rack-depth-rails
description: 'A flat-pack server rack, a bolt that could not be tightened, rails that hated me and a cupboard with a sliding door. Plus the depth sums to do before you start.'
date: 2027-02-20
author: nCrypt Labs
category: Homelab
tags:
  - Homelab
  - Server Rack
  - Proxmox
  - MikroTik
  - Hardware
status: draft
---

It is just after nine at night. The rack is built, the server is in it, and I am standing in front of a cupboard, taking bets.

"Looks like a tight squeeze," I tell the camera. "Is it going to fit?"

This is an excellent question. It would have been an even better one at lunchtime, before I assembled the thing.

## Four steps, two of them optional

The day began with a long, heavy box from StarTech. Inside was a four-post open-frame rack: uprights, top and bottom rails, casters, a generous supply of bolts, and beams that slide to set the depth.

The instructions were wonderfully calm. Set your depth. Attach the vertical beams. Build the cube. Then, if you feel like it, add wheels and cable management. I have had sandwiches with more steps.

The depth system is clever. Each beam has numbered positions, and both ends get the same number. On mine, zero gave a 22-inch rack and five gave 32, so every step adds two inches:

```text
rack depth (inches) = 22 + (2 x setting)

setting 0 = 22 inches
setting 3 = 28 inches
setting 5 = 32 inches
```

I wanted the rack as shallow as possible, because it had to live in that cupboard. So I chose zero. I noticed that zero used fewer bolts, felt a flicker of concern, and reminded myself that structural engineers get paid more than I do.

Remember that zero. It comes back twice.

## I sure hope this is the right orientation

There is a clip of me, partway through the frame, saying "I sure hope that this is the right orientation for things." Regular viewers of anyone building anything will know what happened next.

Each corner is a sandwich of three parts, and they can be stacked in more than one order. Several of those orders look right. Mine stood up beautifully. It was also wrong, which I learned when I finally watched the assembly video, some time after it would have been useful.

The correct order, from outside to inside, was:

1. The top or bottom rail, on the absolute outside
2. The vertical post, in the middle
3. The adjustable depth beam, on the absolute inside

I fixed one corner, admired it, and turned to the other seven.

The lesson is cheap, so please have it for free: build one corner, compare it with the video, and leave every bolt finger-tight until the whole frame is standing and square. Loose bolts forgive you. Tight ones make you apologise individually.

## The fourth bolt is a personality test

Next, the casters. Four wheels, four bolts each. One went in, cool. Two, cool. Three, cool.

Four was a skill check.

At the shallowest setting, the parts of the depth beam bunch up, and one of its round posts ends up directly over a caster bolt. There was no room to get the bolt in the way the instructions showed. It would go in upside down, which raised a question I was not qualified to answer: does that matter?

So one bolt stayed out. "If you want to know the psyche of someone," I announced from the floor, "check out the bottom of their StarTech four-post open-frame server rack."

Mine says: tried hard, ran out of angles.

I would not call that a recommendation. If you hit the same thing, fit the casters before the beam gets in the way, or ask the manufacturer whether the bolt can be reversed. A loaded rack on wheels is a poor place to discover the answer yourself.

One levelling foot also refused to thread in. By this point we had stopped being surprised by each other.

## Mr Rack meets Mr Rails

With the rack upright, I introduced it to the server rails. "Did I set the right depth?" I asked. "Maybe. Perhaps."

I had not.

Here is the thing I'd missed. A rack's depth is not just about the server. Sliding rails have their own minimum and maximum length, and they need the front and back posts to be somewhere in that range. My rails could not shrink to 22 inches, however nicely I asked.

So out came the bolts, and the rack split into two halves that both wanted to be held. This is a two-person job. I was one person, and that person was also holding a phone. Progress improved sharply once I put the phone down.

The rails landed at setting three, or 28 inches. That solved the rail problem and handed me a new one: I had picked 22 because of the cupboard. "28 is not going to fit," I told the camera, and carried on building, because apparently that's who I am.

## The sums I should have done at lunchtime

Three depths have to agree: the posts, the rails and the space the rack is going into. It takes a tape measure and about five minutes. Here is a small script that does the arithmetic for a rack with numbered settings like mine:

```python
# rack_fit.py: which depth settings suit both the rails and the cupboard?
# Every value here is an example. Measure your own.

INCH = 25.4

cupboard_depth_mm = 900   # inside, with the door closed
frame_extra_mm = 60       # how far the frame sticks out past the posts
server_depth_mm = 650     # chassis, front to back
cable_space_mm = 75       # plugs and bends behind the server

rail_min_in = 26          # from the rail kit's spec sheet
rail_max_in = 36

smallest_depth_in = 22    # rack depth at setting 0
step_in = 2               # added by each setting
highest_setting = 9       # check your manual

for setting in range(highest_setting + 1):
    posts_in = smallest_depth_in + step_in * setting
    frame_mm = posts_in * INCH + frame_extra_mm
    total_mm = max(frame_mm, server_depth_mm) + cable_space_mm

    problems = []
    if posts_in < rail_min_in:
        problems.append("rails too long")
    if posts_in > rail_max_in:
        problems.append("rails too short")
    if total_mm > cupboard_depth_mm:
        problems.append("too deep for cupboard")

    verdict = ", ".join(problems) or "fits"
    print(f"setting {setting}: {posts_in} in, needs {total_mm:.0f} mm: {verdict}")
```

Run it with:

```bash
python3 rack_fit.py
```

If nothing says "fits", you have found out before lifting anything, which is the best time.

Two traps the script can't see. The advertised depth is measured between the posts, so the outside of the frame is bigger. And the inside of the cupboard is not the opening: a sliding door covers part of the gap even when it's open, so measure the narrowest point the rack must pass through.

## A significant chance of dropped packets

Then came the fun part, putting things in the rack. The cage nuts went in at the top, followed by the patch panel. I don't need anything like 24 ports, but a patch panel is mostly there to make you feel like a professional.

Next, the [MikroTik](https://mikrotik.com/) router. Ears on, line up the holes, screws in. "It's as simple as that," I said, moments before discovering that the ear screws needed a hex key. I did not have the right one, and there wasn't one in my box. The screws already on the router's case were Phillips, of course. I had a screwdriver ready and nowhere to use it.

So the router went in slightly floppy, resting on its ears. "There's a significant chance of dropped packets," I said, very pleased with myself.

It's a joke, but it is also testable. On RouterOS, this shows the traffic, drop and error counters for each interface:

```text
/interface print stats
```

A floppy router doesn't lose packets. A cable that got tugged while you were fitting it might.

## If only there was a way to clone myself

The server uses SilverStone rails that clip on, with a single screw to steady each one. Lovely. Then I had to get the server, with its rails, into the rack.

Sliding rails are designed to slide. That's marvellous once they're installed. Before that, you push one end and the other end leaves. Pushing one way achieved nothing, pushing the other way made the rail glide off, and I began to consider a pulley system. Or a second me.

About an hour later I found the answer: **the rails come apart.** The inner section detaches and stays on the server. The outer section gets fixed to the rack on its own, at its own weight, with both your hands. Then you lift the server, line up the two halves and slide it home until the catches click.

It turns out this is how a lot of sliding rails work. The full quote from the footage is "Man, I hate rails so much," and I stand by it, but in fairness the rails had been waiting for me to look at them properly.

Do get a second person for the lift. The rails will hold the server eventually. They won't hold it while you're finding the slot.

## Square peg, round hole

Which brings us back to the cupboard, just after nine, taking bets.

It went in at an angle of pure hope. "Quite tight," I reported. "Now, it may fit with the door on. We'll see."

And then, a minute later: "Wow! Perfect!"

The 28 inches that was definitely not going to fit had fitted. I'd like to say I knew. The recording says otherwise.

## Lights on, then check everything

Half an hour later it was racked up and powered on, with activity lights blinking away. Activity lights are lovely, but they only prove that something is happening. If you're moving servers, take a note of the disks before you shut down:

```bash
lsblk -dn -o SERIAL,SIZE,MODEL | sort > ~/disks-before.txt
```

Then compare once it's back up. No output means the same disks came back:

```bash
lsblk -dn -o SERIAL,SIZE,MODEL | sort | diff ~/disks-before.txt -
```

One of my machines is a [Proxmox](https://github.com/proxmox/pve-manager) node, so here is a typical after-the-move check for one of those. It only reads, and it skips [ZFS](https://github.com/openzfs/zfs) or Proxmox if they aren't installed. Save it as `after-move.sh`:

```bash
#!/usr/bin/env bash
# after-move.sh: did everything survive being carried?
set -u

echo "== Network ports =="
for dev in /sys/class/net/*; do
  [[ -e "$dev/device" ]] || continue   # skip bridges and other virtual ports
  name=${dev##*/}
  state=$(cat "$dev/operstate")
  speed=$(cat "$dev/speed" 2>/dev/null || echo "unknown")
  errors=$(cat "$dev/statistics/rx_errors")
  echo "$name: $state, speed $speed, receive errors $errors"
done

echo "== Failed services =="
systemctl --failed --no-legend

if command -v zpool >/dev/null; then
  echo "== ZFS =="
  zpool status -x
fi

if command -v qm >/dev/null; then
  echo "== Virtual machines =="
  qm list
fi
```

Run it as root:

```bash
bash after-move.sh
```

The line to look at is the speed. A port that used to run at 1000 and now says 100 often has a cable that isn't quite seated or got damaged in the move. Everything will seem to work, only slower, and you'll blame something else for a month.

## Like nothing ever happened

It isn't finished. There's no power distribution unit yet, so the power is "a bit screwy". The cable clips mount on the outside, where they'd stop the door sliding, so the cable management is best described as present. Two machines are sitting inside the rack until their shelves arrive.

But by half past ten, the junk was back in, the doors were on, and you couldn't tell that a day had vanished into that cupboard. Ten hours of work, and the finished result is a closed door.

"Like nothing ever happened," I said. "Beautiful. No noise."

Somewhere under there, one bolt is still missing. Now you know everything about me.
