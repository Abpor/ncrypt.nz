---
title: 'A simulated fruit fly brain walked before GTA 6'
slug: simulated-fruit-fly-brain-walked-before-gta-6
description: 'Researchers copied the wiring of a fruit fly brain and a digital fly went for a walk. How that works, what we oversold, and a tiny version to run at home.'
date: 2027-04-27
author: nCrypt Labs
category: AI
tags:
  - Connectomics
  - Simulation
  - Neuroscience
  - Artificial Intelligence
  - Python
status: draft
---

The fly was walking. It wasn't a very dramatic walk, and nobody would have paid to see it in a cinema. But the thing steering those six little legs was a simulated copy of a real fruit fly's brain, and as far as we understood it, nobody had trained it to do anything.

There was only one responsible way to handle a moment like that. We hit record and announced: "Fellas, we got a simulated clone of a fruit fly brain walking before GTA 6."

That was March 2026, when Grand Theft Auto VI was still the unit of measurement for everything that might happen first. We explained the science in a little over a minute, in portrait mode, with total confidence.

Some of that confidence was even justified. Here is the longer version, including the parts we skated over.

## How to photocopy a brain the size of a poppy seed

On camera, the method was "they scanned a fruit fly brain and made a model of it". Technically correct, and roughly as helpful as explaining a data centre migration with "they moved some computers".

The actual process is gloriously tedious. You preserve a brain, shave it into thousands of slices far thinner than a hair, and photograph each one with an electron microscope. Then you follow every neuron from slice to slice, like tracing one strand of spaghetti through a stack of photos of spaghetti. Software does most of the tracing, and a lot of patient humans fix what it gets wrong.

What you end up with is a **connectome**: a list of which neurons connect to which, and how strongly. A complete one for an adult fruit fly brain, from the FlyWire project, was published in 2024. It covers roughly 140,000 neurons and tens of millions of connections, and [its annotations are on GitHub](https://github.com/flyconnectome/flywire_annotations).

For a sense of the leap, the first animal to have its nervous system mapped was a tiny worm with 302 neurons, back in the 1980s. People have been trying to bring that worm to life in software for years, in the open, through [OpenWorm](https://github.com/openworm/OpenWorm).

Anyone who runs a homelab should feel a little ashamed at this point. Somebody has documented every cable in a fly, and we still have a switch port labelled "???".

## The diagram just sits there

Here is the first problem. A perfect wiring diagram does nothing. You can print out your network map and stare at it all day, and it won't route a single packet.

To get behaviour, you need rules for what happens when a signal arrives. One published [fruit fly brain model](https://github.com/philshiu/Drosophila_brain_model) uses about the simplest rule that still resembles a neuron, called "leaky integrate-and-fire". Think of a leaky bucket:

- Signals from other neurons pour water in, or scoop some out.
- The water dribbles away over time.
- If the bucket fills to the line, the neuron fires, the bucket empties, and everyone downstream gets splashed.

Now make one bucket per neuron and connect them the way the fly did. If you want to see how that is written, the simulator underneath is [Brian2](https://github.com/brian-team/brian2), and a single leaky neuron looks something like this:

```python
from brian2 import *

tau = 20 * ms

# The bucket leaks towards 0, while a steady input pushes it towards 1.2.
neuron = NeuronGroup(
    1,
    "dv/dt = (1.2 - v) / tau : 1",
    threshold="v > 1",
    reset="v = 0",
    method="exact",
)

spikes = SpikeMonitor(neuron)
run(200 * ms)
print(spikes.t)
```

It is a cartoon of a neuron. Real ones have chemistry, moods and paperwork. The gamble is that, for some behaviours, the *wiring* matters more than the details of each cell.

The surprise is how often that gamble pays off. When the researchers stimulated the model's sugar-sensing neurons, the activity found its way to the neurons that extend the fly's mouthparts to eat. Nobody had explained sugar to it. The answer was already in the cables.

## Same parts, different wires, different animal

"The wiring is the program" sounds like something you would find on a poster, so here is a version you can poke. It is a pretend fly with two smell sensors and two sets of legs. There is no training, no data and nothing to install.

```python
import math

SUGAR = (5.0, 3.0)

def smell(x, y):
    """Stronger when closer to the sugar."""
    return 1 / (1 + math.dist((x, y), SUGAR))

def walk(crossed):
    x, y, heading = 0.0, 0.0, 0.0
    for step in range(400):
        # One sensor sits to the left of the nose, one to the right.
        left = smell(x + 0.5 * math.cos(heading + 0.5),
                     y + 0.5 * math.sin(heading + 0.5))
        right = smell(x + 0.5 * math.cos(heading - 0.5),
                      y + 0.5 * math.sin(heading - 0.5))

        # The entire "brain" is this choice of wiring.
        if crossed:
            left_legs, right_legs = right, left
        else:
            left_legs, right_legs = left, right

        # Faster right legs turn the fly left, and vice versa.
        heading += 10 * (right_legs - left_legs)
        x += 0.05 * math.cos(heading)
        y += 0.05 * math.sin(heading)

        if math.dist((x, y), SUGAR) < 0.3:
            return f"found the sugar in {step + 1} steps"
    return "wandered off, still hungry"

print("Crossed wires: ", walk(crossed=True))
print("Straight wires:", walk(crossed=False))
```

Cross the two wires and the fly turns towards the sugar. Run them straight and it turns its back on dinner and leaves. The sensors and legs are identical in both cases. Only the connections changed.

This is an old idea, known as a Braitenberg vehicle, and it is nowhere near a real fly. But it shows how something can look as if it *wants* sugar when all it has is two wires in the right order. Now imagine tens of millions of them, arranged by evolution.

## Giving the brain somewhere to go

A simulated brain on its own has nothing to walk with. It needs a body, and the body needs a world, joined in a loop:

1. The body senses something.
2. That becomes activity in the matching neurons.
3. The activity spreads through the wiring.
4. Certain output neurons are read as commands, such as "forward" or "turn".
5. The body moves, senses something new, and round it goes.

In the video we said the model had been put in Unreal Engine. Take that with a pinch of salt. We see a 3D creature on a floor and our brains, trained on an unreasonable number of games, say "game engine".

Research of this kind more often uses a physics simulator such as [MuJoCo](https://github.com/google-deepmind/mujoco), where the goal is getting the forces on each leg right and not making the puddles shiny. There is even a ready-made virtual fly called [FlyGym](https://github.com/NeLy-EPFL/flygym). To meet it, a typical setup would be:

```bash
python3 -m venv fly-env
source fly-env/bin/activate
pip install flygym
```

After that, follow the project's own tutorials, which will match the version you just installed.

## The bit where we oversold the fly

Our big line was that the fly worked out how to walk "without learning the skill to do so". We said it twice, which is how you know we liked it.

Half of it holds up nicely. A model built this way isn't trained on examples of walking. Real flies don't take lessons either. They climb out of the pupal case with the basics already installed.

The other half needs a footnote, and the footnote is located in the neck. The map described above is of the *brain*. Much of the work of coordinating a fly's legs happens in the ventral nerve cord, its rough equivalent of a spinal cord, and that is further down the body. A brain-only model can call for "forward", but something else has to decide which foot goes next. In simulations, that is often a separate walking controller that comes with the body.

So picture a rider on a horse. The rider picks the direction, and the horse handles the hooves. Our fly brain was very likely the rider, and we gave it credit for the hooves too.

The careful version of our headline would be: **a copy of a real brain's wiring, never trained on the task, steered a virtual body around.** It won't fit on a T-shirt. It is still one of the strangest sentences we have had the pleasure of typing.

## What a fly can teach a room full of GPUs

Most AI in the news works the other way round. You start with a network that knows nothing, then feed it examples until it stops embarrassing you. The structure is generic, and the knowledge arrives through training.

The fly turns up with the knowledge already built into its structure. Evolution did the training, over an outrageous number of flies, and saved the result as wiring. Copy the wiring and some of the behaviour comes along with it.

That doesn't mean your next chatbot will be an insect. It also doesn't mean anyone has uploaded a mind: this is a simplified model of one small brain. But it is a lovely reminder that learning isn't the only way to be good at something. Sometimes you are just put together well.

We were not, which is why the opening line took us two takes. The fly only needed the one.
