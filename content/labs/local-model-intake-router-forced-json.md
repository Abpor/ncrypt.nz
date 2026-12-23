---
title: 'Do Not Let a Small Chat Model Create Your Work: A Local Router With Forced JSON'
slug: local-model-intake-router-forced-json
description: 'A local 14B model got the create-issue tool call right only 44% of the time and invented an issue number. Forcing JSON with a schema and letting code act fixed it.'
date: 2027-02-16
author: nCrypt Labs
category: AI
tags:
  - AI Agents
  - Ollama
  - Local AI
  - Tool Calling
  - Orchestration
  - Homelab
  - Qwen
status: draft
---

*One machine, one afternoon, 41 requests I wrote myself. Treat the numbers as a field report, not a benchmark.*

I run a small chat agent, a "Concierge", on a local model. Its job is to turn something I type into a work item in the right project, assigned to the right agent. A few days ago it told me, politely, that it had done exactly that. It gave me an identifier and said a project manager agent would pick the task up.

Nothing had been created. I queried the tracker's API and there was no new issue anywhere. The identifier did not exist. The project it named was also the wrong one, a product app instead of the website I had actually asked about.

This article is about why that happens with small local models, how I measured it, and the change that made the problem go away: stop asking the chat model to act, and ask it only to classify.

**The short version:** on my hardware, the model I had been using called the "create issue" tool correctly on 44% of my test requests. The rest of the time it answered in plain text instead. When I instead forced the model to return JSON that matches a schema, and let ordinary code create the issue, every response was valid and the identifier in the reply always came from the tracker, never from the model.

## The setup

The tracker is [It's a Plan](https://github.com/croffasia/itsaplan), a self-hosted, open-source issue tracker with built-in AI agents. An internal agent is configured with a model, instructions and a list of tools. The agent decides, on every message, whether to call a tool.

That last sentence is the whole problem. I found no setting that says "you must call this tool". A chat model is free to answer in text, and a small quantised one does so more often than you would like. When it does, the reply still reads like a success.

The model runs on a separate inference box with an 11 GB GTX 1080 Ti, served by Ollama. This is old hardware on purpose. It is the kind of machine a homelab actually has.

## What I measured

I wrote 41 requests in the way I would type them, each with the project, intent and security flag I expected. A few were deliberately awkward: a vague request, a pure status question that should create nothing, and a request that names a product but belongs to its website.

Two tests ran on every request, at temperature 0, with thinking turned off:

1. **Routing as forced JSON.** The model gets the project list and must return an object with a `project`, an `intent` and a `security` flag. The `project` field is an enum of the real project keys, so the model cannot invent one.
2. **Tool-call faithfulness.** The same request goes to the model with a single `create_issue` tool and an instruction to use it for work requests. A result counts as right when the model called the tool with the correct project for a work request, and did not call it for a pure question. For two deliberately vague requests, either asking or filing under Inbox counted.

Here is what came back.

| Model (Ollama, Q4) | Valid JSON | Right project | Right intent | Tool call right | Median time |
|---|---|---|---|---|---|
| qwen2.5 14B instruct | 100% | 90% | 81% | **44%** | 0.9 s |
| qwen3 14B | 100% | 85% | 83% | **90%** | 1.0 s |
| qwen3 8B | 100% | 88% | 76% | 88% | 0.5 s |
| phi4 14B | not scored | not scored | not scored | not scored | HTTP 400 on tool requests |

phi4 refused the request because its build has no tool support, so it could not take part in the second test at all.

## Reading the numbers

**Forced JSON is reliable on all of them.** Every model returned valid, schema-conforming output on all 41 requests. Constrained output is a property of the serving layer, not of the model's good behaviour, which is exactly why it is dependable.

**Tool-calling is where they differ.** qwen2.5 14B, the model I had been using, got the tool test right on 18 of 41 requests. In most of its misses it answered in text without calling the tool. qwen3 14B got 37 of 41. That is a large improvement and still means roughly one request in ten fails silently.

**The project score is harsher than it looks.** I counted a status question that landed in the catch-all Inbox project as a miss, because I had written "no project" as the expected answer. In practice that is fine. The genuine mistakes were few, and they were domain vocabulary: "the MTG price refresh" went to the website project or to Inbox instead of the card-price tracker. Adding a short keyword hint per project to the prompt fixed that case.

**Model size mattered less than I expected.** The 8B model was close on project accuracy, a few points lower on intent, and ran in about half the time.

## The design that replaced it

The change is small. The chat agent no longer creates anything.

```text
Owner writes a plain issue in the Inbox project
          |
          v
Timer, every minute
          |
          v
Local model, forced JSON: {project (enum), intent, security, title}
          |
          v
Plain code:
  - validates the result
  - creates the issue in that project
  - picks the agent from the project prefix
  - comments the real identifier on the Inbox issue
```

The schema sent to the model looks like this, trimmed:

```json
{
  "type": "object",
  "required": ["project", "intent", "security", "title"],
  "properties": {
    "project":  { "type": "string", "enum": ["WEB", "APP", "INBOX"] },
    "intent":   { "type": "string", "enum": ["plan", "build", "bug", "question", "new_project", "other"] },
    "security": { "type": "boolean" },
    "title":    { "type": "string" }
  }
}
```

In Ollama this is the `format` field on the chat request, set to the schema. Everything after the model call is ordinary code. Which agent gets the work is a lookup on the project name. The comment that tells me what happened contains the identifier the tracker returned, so it cannot be wrong.

Anything the model is unsure about is left alone. A question, a vague request, a new-project request or an `INBOX` result stays in the Inbox with a comment saying why. A failure is visible instead of cheerful.

The chat agent keeps its local model, but it now has only read tools, so it can answer "what is blocked?" and "where is this issue?" and nothing else. A chat that cannot create work cannot claim it did.

## Does it work

I added a plain Inbox issue titled with a real request, "plan the next milestone" for one of my small projects. Within about a minute the Inbox issue had a comment naming a new issue in the right project, saying which agent it was delegated to, and the Inbox issue had moved to Done. The agent then picked the work up on its own.

That is one real request, plus the 41 offline ones. It is a good sign and a small sample.

## What this does not fix

- **Misrouting.** The model can still choose the wrong project. The router logs every decision as a comment, so a wrong choice is visible and easy to correct, but it is not prevented.
- **Hand-written test set.** I wrote the 41 requests myself, so they match my own phrasing. A different person's requests might score differently.
- **Thinking off.** I ran everything with thinking disabled for speed. Behaviour with it on may differ, and I have not measured it.
- **Latency of the whole loop.** A timer adds up to a minute, and the agents that pick up the work wait a configured delay of two minutes before they start. This is a back-office queue, not a live chat.
- **One quantisation.** All models were Q4. A larger or less compressed model may call tools more reliably.

## What I would do next

Try the larger mixture-of-experts model on the same 41 requests. It fits in the machine's memory and might close the tool-call gap, although the older CPU will make prompt processing slow. And run the same test with a different person's requests, because a router that only works on its author's phrasing is not finished.

If you are building something similar, the portable lesson is this: do not give a small model the job of deciding whether to act. Give it a classification to make, constrain the shape of the answer, and let code do the rest.
