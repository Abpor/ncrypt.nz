---
title: 'Dev log: we told Claude to continue, and it had other ideas'
slug: dev-log-claude-stopped-after-continue
description: 'We typed one word, "continue", and Claude appeared to lose its will to live. The story, the likely suspects, and the scripts that make picking work back up less of a gamble.'
date: 2027-02-13
author: nCrypt Labs
category: AI
tags:
  - Dev Log
  - Claude Code
  - AI Assistants
  - Automation
  - Bash
status: draft
---

"Guys, I think my Claude has just lost its will to live."

There are calmer ways to report a software problem. None of them came to mind. We had typed one word, `continue`, and what came back was so far from continuing that the only sensible response was to pick up a phone and film the monitor.

## It had been such a good day

The day before, we had set up a batch of new domains. That day's job was the glamorous follow-up: analytics, Google tags, and getting everything into Search Console. The tags were on. The sites were showing up. Somebody said "wow" about Google Search Console, out loud, and meant it.

That is exactly the mood in which you stop writing proper instructions. When things are going well, prompts get shorter. They start as careful paragraphs with context and constraints. By mid-afternoon they are one word long, and the word is "continue".

## One word, no survivors

So we told it to continue, and, in the words of the recording, "it just gave me this".

"This" was not the next piece of work. It also wasn't a one-off, because by the time the camera came out it had "been doing this a while now". We had moved through the traditional stages of dealing with a stuck tool: patience, asking again, and gathering witnesses.

The odd part was the timing. It happened before our refresh window had expired. Claude plans have usage limits that reset on a schedule, so when an assistant goes quiet, the limit is the first thing you blame. As far as we could tell, our window was still open. The obvious suspect had an alibi.

That left us with the official finding of the investigation, delivered to camera with great scientific care: "Maybe he's done, you know. He's had enough."

Honestly, fair. We have all been asked to continue at that point in the day.

## What "continue" actually asks for

We never caught the cause on camera, so we can't tell you which gremlin did it. But the episode does expose how much weight we had put on that one word.

"Continue" contains no information. It doesn't name the task, say what finished means, or mention that step three failed. It is a pointer to the conversation so far, and it only works if the conversation still makes the next step obvious. There are a few ordinary ways for that to stop being true:

- **The last task looked finished.** If the previous reply wrapped things up neatly, there may be nothing obvious to continue.
- **The conversation got long.** Long sessions get summarised to fit, and a summary can lose the small detail you were relying on.
- **It is a different conversation.** A new session in the same folder has your files, but not yesterday's chat.
- **The last turn was interrupted.** Stopping halfway leaves the next step open to interpretation.
- **A limit or a service problem got in the way.** This is the one everybody checks first, and it is still worth checking.

A person handed a sticky note reading "continue" would ask "continue what?" An assistant may just have a go.

## Before you hold the funeral

If you use [Claude Code](https://github.com/anthropics/claude-code), the terminal version, a few built-in commands help narrow it down. Inside the session:

```text
/usage
/context
```

The first shows where you stand against your plan's limits. The second shows what is filling the conversation's working memory. Between them, they cover two of the suspects in about ten seconds, which is less time than it takes to film a monitor.

Next, look at what really changed on disk. The chat is a story about the work. Git is the work:

```bash
git status --short
git diff --stat
git log --oneline -5
```

Then make sure you are in the conversation you think you are in. From the terminal, this reopens the most recent one in the current folder:

```bash
claude --continue
```

And this lets you choose from earlier sessions:

```bash
claude --resume
```

Yes, there is a flag called `--continue`. It reopens the conversation. It doesn't decide what should happen next. That part is still your job, which feels unfair but is probably healthy.

## A better word than "continue"

The cheapest fix is to replace the one-word prompt with one that makes the assistant prove it knows where it is:

```text
Before changing anything, look at git status and the recent commits.
Tell me in three lines: what is finished, what is half done, what is next.
Then do only the next step, and stop.
If you are not sure what the next step is, ask me.
```

If those three lines are wrong, you have found your problem before it touched a file. If they are right, off it goes.

## Leave a note for the next shift

The sturdier fix is to stop keeping the plan in the conversation at all. Put it in a file. Something like this, saved as `HANDOFF.md` in the project:

```markdown
# Handoff

Status: in progress

## Goal
Every site has its analytics tag and a working sitemap.

## Done
- Tag added to the shared layout on site-one.example

## Next
- Add the same tag to site-two.example, then check the built page

## Watch out for
- Each site has its own measurement ID. Do not reuse them.
```

Claude Code reads a file called `CLAUDE.md` at the start of a session, so that is the place for the standing rule:

```markdown
## Picking up work

- Read HANDOFF.md before starting.
- Update Done and Next after each completed step.
- When everything is finished, change the status line to exactly: Status: done
- If "continue" is ambiguous, say what you think is next and ask.
```

You can go one better and load the note automatically. Claude Code supports hooks, which are commands it runs at set moments. Output from a `SessionStart` hook is added to the conversation, so a typical version in `.claude/settings.json` looks like this:

```json
{
  "hooks": {
    "SessionStart": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "cat HANDOFF.md 2>/dev/null || true; git status --short"
          }
        ]
      }
    ]
  }
}
```

Now each session starts with the plan and the state of the code already on the table. "Continue" finally has something to point at.

## Teaching a script to notice the sulking

What really stung was "it's been doing this a while now". A human had to notice that nothing was happening, and the human was busy being impressed by Search Console.

Spotting a lack of progress is a job for a script. Here is a sketch of one. It runs Claude Code without the interactive screen, one step at a time, and gives up if a round changes nothing. It needs Git and [jq](https://github.com/jqlang/jq):

```bash
#!/usr/bin/env bash
# keep-going.sh: run one step at a time, stop when nothing changes
set -uo pipefail

MAX_ROUNDS=5
PROMPT="Read HANDOFF.md. Do only the next step, then update HANDOFF.md.
If everything is finished, set the status line to exactly: Status: done"

# A fingerprint of the project, ignoring the handoff note itself
fingerprint() {
  {
    git rev-parse HEAD
    git status --porcelain -- . ':!HANDOFF.md'
    git diff HEAD -- . ':!HANDOFF.md'
  } | sha256sum
}

for ((round = 1; round <= MAX_ROUNDS; round++)); do
  echo "== Round $round of $MAX_ROUNDS =="
  before=$(fingerprint)

  if ! reply=$(claude -p "$PROMPT" \
      --permission-mode acceptEdits \
      --max-turns 20 \
      --output-format json); then
    echo "Claude exited with an error. Check usage and login."
    exit 1
  fi

  jq -r '.result // "(no text came back)"' <<<"$reply"

  if grep -qx "Status: done" HANDOFF.md; then
    echo "All done."
    exit 0
  fi

  if [[ "$before" == "$(fingerprint)" ]]; then
    echo "Nothing changed this round. It may have had enough."
    exit 2
  fi
done

echo "Reached the round limit. Time for a human to look."
```

Two details matter here. The note is left out of the fingerprint, because otherwise an assistant that only updates its own to-do list looks terribly productive. We have worked with people like that. We have been people like that.

The other is the round limit. `acceptEdits` lets Claude change files without asking each time, so run this on a separate branch with your own work committed first, and read the diff afterwards:

```bash
git switch -c claude-keep-going
bash keep-going.sh
git diff main
```

If your main branch has another name, use that in the last line.

## So, had he had enough?

We still don't know. The recording ends on the diagnosis, not a cure, and the next clip is us wrestling with a network drive instead. That is how dev days go: one mystery gets parked because another has arrived.

But the lesson travels well. When an assistant loses the thread, check the limit, check the conversation, check the diff, and then look hard at the last thing you typed. Ours was one word long, and we were relying on it to carry an entire afternoon.

Next time we'll leave a note. It's only polite, at the end of a long shift.
