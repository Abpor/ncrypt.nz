---
title: 'I got Herobrined at the worst possible time: modded Lethal Company'
slug: herobrined-modded-lethal-company
description: 'A dead car, a screaming crew and a Minecraft ghost with terrible timing. One night of modded Lethal Company, plus how to find out which mods are really running.'
date: 2027-05-04
author: nCrypt Labs
category: Gaming
tags:
  - Lethal Company
  - Modding
  - Co Op
  - Horror Games
  - Minecraft
status: draft
---

There is a good time to be dragged into another dimension by a Minecraft ghost. It is not while your crew is screaming around a car that needs you in it.

"Oh, there's Herobrine," I said, in the tone you'd use for spotting a neighbour at the supermarket. Then I was gone. When I got back, all I had to offer my colleagues was the least useful incident report ever filed:

> "I just got Herobrined. Minecraft dude sucked me into another dimension."

Something was now eating the car. Everyone was still screaming. To explain how we got here, I need to start with an anvil.

## A promising career in anvils

Lethal Company is a co-op horror game about being the worst-paid people in space. You land on a moon, walk into a building nobody should walk into, carry out scrap, and sell it to meet a quota. Miss the quota and the Company lets you go, in the airlock sense.

That's the normal version. Ours had mods in it: new creatures, new interiors and new scrap, installed with great enthusiasm and very little record keeping.

My night began well. I found an anvil, a broken engine and something else, all of it heavy. I was nearly at the exit, waddling along like a man stealing a kitchen, when I noticed that something was in there with me.

"It is a bug," I decided. It was not a bug.

I have since described it as the most horrifying experience I've had in this game to date. My best identification is "I think it's like a Demogorgon or something", and I'm supposed to be the one who knows what's installed. I didn't stand a chance. I did have an anvil, but it turns out an anvil is only a weapon if you're above the other person.

## All this for a flashlight

Death in Lethal Company comes with a spectator seat, which is the best part of the game. From the afterlife I watched a crewmate struggle on through the dark and did the maths on our finances. We had 15 credits. That's one flashlight.

"How Sisyphus do you have to be?" I asked nobody, because I was dead.

There was a moment when it looked as though he might make it. There was also a moment when I asked if I could pet that dog. You can't pet that dog. It's blind, it hunts by sound, and we are not a quiet team.

## It's a bit of a sauna

The next building was full of steam. I mentioned that it was a bit of a sauna. I then mentioned it roughly nine more times, because fear does different things to different people.

Then the lights went. Somebody had pulled the apparatus, the glowing power unit that's worth good money and also happens to be what keeps the building running. Taking it is the game's best bargain: a lovely payday, in exchange for darkness.

A sensible crew would have left at speed. I offered a large plant a cup of tea.

"Would you like some tea, Mr. Plant?"

Mr. Plant did not want tea. I went back outside, learned what our haul was worth, and immediately announced that we should go back in. A few minutes later I was reporting to command that there was someone on my tail, and that I could not find the way in. This is how the money gets made.

We did get out in the end. One of us carried the apparatus and the other carried a body, and I sang "What a Wonderful World" most of the way.

## Things we found instead of safety

After that the evening became a list. In no particular order:

- **A maze**, from which I retrieved one engine-shaped object, called it a VTEC, and left.
- **A crewmate who vanished**, not to a monster but, we think, to a crash. The scariest entity in modded gaming is still the desktop.
- **A colleague in a bad way**, whom I walked back to the ship while murmuring "somewhere safe and warm", like a vet.
- **The pool rooms**, all echoing water and one door. This is a very effective place to put a horror game. I went "la la la" the whole way through it.
- **A Minecraft torch**, which made exactly the right sound and gave off real light.

Remember that torch. I thought it was charming. I said I'd been considering a Minecraft server for my new home server. In hindsight, this is the bit of the film where someone reads the inscription aloud.

## Have you read the manual?

With a pile of loot and a quota of 400 in mind, we got ourselves a car.

"There she is," I said. "Have you read the manual?"

Nobody had read the manual. The engine wouldn't turn over. I discovered that you could push the car from inside the car, which offends physics but suits my work ethic. I asked our driver which driving school they went to. Then I got out and pushed, and shortly afterwards was in the back, scared for my life, sharing my feeling that we were about to blow up.

And there, off to the side, was somebody just standing.

"What's his deal?" I said. "I'm sure he's an all right dude."

He was not an all right dude.

## The gentleman with the white eyes

If you missed that era of the internet: Herobrine is a Minecraft ghost story from around 2010. He looks like the default player, but with blank white eyes, and he stands at the edge of the fog and watches you. He was never in the game. The developers enjoyed the legend so much that "Removed Herobrine" became a running joke in the patch notes.

Which is how he ended up as a mod in a completely different game, at the edge of our car park, waiting for the moment when I'd be most missed.

So: I'm in another dimension. The car is without a useful crew member. By the time I'm back, a monster is chewing on the vehicle, and I'm asking, with real curiosity, "Why are you guys still screaming?"

I'd like it noted that I had been sucked into Minecraft world at a very inopportune time. That's my whole defence. The Company has not replied.

## So what was actually installed?

The most honest thing I said all night came early: "I don't actually know what mods are working or not." I was expecting one of them to use LethalLevelLoader, and it apparently didn't. That's a very common place to be, and it's fixable.

Most Lethal Company mods run on [BepInEx](https://github.com/BepInEx/BepInEx), a loader that starts with the game and loads each plugin. Custom moons and interiors often build on [LethalLevelLoader](https://github.com/IAmBatby/LethalLevelLoader). A manager such as [r2modman](https://github.com/ebkr/r2modmanPlus) keeps it all in profiles, so you can break one without breaking the others.

BepInEx writes down everything it loads. On Windows with r2modman, a typical way to read that list looks something like this. Change `Default` to your profile name:

```powershell
$log = "$env:APPDATA\r2modmanPlus-local\LethalCompany\profiles\Default\BepInEx\LogOutput.log"

# What loaded?
Select-String -Path $log -Pattern "Loading \["

# What fell over?
Select-String -Path $log -Pattern "Error|Exception"
```

If you'd rather watch it happen live, turn on the console in `BepInEx/config/BepInEx.cfg`:

```ini
[Logging.Console]
Enabled = true
```

Three habits would have saved us some confusion:

- **Share one profile.** r2modman can export a profile as a code, so the whole crew runs the same mods at the same versions. Mismatches are a classic source of odd behaviour.
- **Add mods a few at a time.** If you add thirty and it crashes, you have thirty suspects.
- **Write down the monsters.** Or don't. Not knowing was awful, and also the best part.

## Inviting him in properly

I did say I was thinking about that Minecraft server. If you have a home server with Docker on it, the popular [docker-minecraft-server](https://github.com/itzg/docker-minecraft-server) image makes it a short job. A typical starting point:

```yaml
services:
  minecraft:
    image: itzg/minecraft-server
    ports:
      - "25565:25565"
    environment:
      EULA: "TRUE"
      MEMORY: "4G"
      WHITELIST: "YourPlayerName"
    volumes:
      - ./data:/data
    restart: unless-stopped
```

Setting `EULA` to `TRUE` means you accept Minecraft's licence terms, and the `data` folder holds your world, so back it up. The whitelist keeps strangers out. It makes no promises about anyone with white eyes.

## Would I go back in?

Obviously. Vanilla Lethal Company is scary because you learn what's in the dark. Modded Lethal Company is scary because you installed what's in the dark, forgot, and then offered it tea.

We lost an anvil, a car and most of our dignity. But if you see somebody standing quietly at the edge of the landing zone, take it from me: he's not an all right dude. Get in the car.

If it starts.
