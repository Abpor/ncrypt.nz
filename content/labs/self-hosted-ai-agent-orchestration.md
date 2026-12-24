---
title: 'Beyond Paperclip: Why I Moved to ItsAPlan for AI Agent Orchestration'
slug: self-hosted-ai-agent-orchestration
description: 'ItsAPlan has replaced Paperclip as my AI agent orchestration layer. Why deterministic automations use fewer tokens, plus how Octop, Agent Zero and others compare.'
date: 2026-12-31
author: nCrypt Labs
category: AI
tags:
  - AI Agents
  - Orchestration
  - ItsAPlan
  - Paperclip
  - Octop
  - Agent Zero
  - Ollama
  - Local AI
  - Homelab
status: draft
---

I want one intelligence that sits across my personal life, my businesses, my infrastructure, my research and my projects. Something closer to a chief of staff than a chatbot. It should remember, delegate, and tell me what happened without making me manage a swarm of agents.

Paperclip was where I started. It is not where I ended up: **ItsAPlan has now completely replaced it.**

**The short version:**

- **ItsAPlan is markedly more effective with tokens** in my use. That is my experience of running both, not a controlled benchmark.
- **Paperclip is more holistic out of the box.** You get a whole company model on day one.
- **ItsAPlan asks you to build the framework yourself.** Do that, with deterministic automations, and the result can be far more streamlined. It works best as the working system you orchestrate across.

This article covers why I moved, the architecture I am building towards, and the alternatives I researched: Octop, Agent Zero, OpenClaw and Hermes Agent, plus LangGraph and CrewAI as the build-it-yourself route. I have not trialled those six. What I say about them comes from their documentation and source.

## The problem with building an AI organisation

It is easy to build an AI company on paper. A CEO agent, a CTO agent, a researcher, a developer, a project manager. Each has a prompt, a role and a schedule. It looks tidy, and it is also a good way to burn tokens.

Every agent carries its own system prompt. Every delegation copies some context from one agent to another. Every agent that wakes up to check for work makes at least one model call, even if there is nothing to do. None of that is a flaw in any single product. It is what happens when the organisation chart is the unit of design instead of the task.

## Why Paperclip was the starting point

Paperclip's [README](https://github.com/paperclipai/paperclip) describes it as open-source orchestration for teams of AI agents: "If OpenClaw is an employee, Paperclip is the company." Agents have a reporting line, a title and a job description. Work is ticket-based. Tasks link to projects and goals, and run history stays attached. Budgets can be set per company, agent and project. It orchestrates existing runtimes such as Claude Code, Codex, Gemini CLI and OpenCode, plus HTTP bots, rather than replacing them. It is MIT licensed and self-hosted.

That is a strong foundation. I built a real configuration on it, including the [sandboxed job-search agent](/labs/self-host-automated-job-seeker-stack/) described in an earlier note.

Two characteristics pushed me to look further:

- **How agents wake.** They run when woken by assigned work, follow-up messages or configured schedules, and optional timer heartbeats let them check for work periodically. That is sensible for a company simulation. It is a cost to watch if you want a lean personal system.
- **What the unit is.** Paperclip is built around the organisation: roles, tickets, approvals. That is excellent for governance and less obviously suited to a single conversational front door.

> **Observation, not a benchmark.** In an earlier Paperclip workload I saw roughly 487,000 reported tokens across three visible runs. That is a single data point, taken without controlled conditions. It is the reason I started asking questions about overhead.

## Why ItsAPlan replaced it

The two tools start from opposite ends. Paperclip hands you a complete organisation and you work within it. ItsAPlan gives you a working system, and you build the framework you need on top.

| | Paperclip | ItsAPlan |
| --- | --- | --- |
| Out of the box | More holistic: org chart, roles, tickets, budgets | Less complete: you build the framework |
| Token consumption | Heavier in my use | Markedly more effective in my use |
| Where the streamlining comes from | Tuning the organisation you are given | Deterministic automations you define |
| Best suited to | A ready-made company of agents | A working system to orchestrate across |
| Status here | Fully replaced | In use |

### Deterministic automations

A deterministic automation follows a fixed rule: when this happens, do that. The rule itself needs no model to decide what comes next.

That matters because much of orchestration is not a reasoning problem. If a step always follows another step, asking a model to work that out each time pays for an answer you already have. Put the predictable steps in automations, and keep model calls for the work that needs judgement.

### A working system to orchestrate across

The other half is where the work lives. I use ItsAPlan as the working system itself, with orchestration running across it, rather than as a simulated company with work passing through it. The task becomes the unit of design, which is the change I was looking for.

### The trade-off

This is not a free win. Paperclip gives you more on the first day, and if a ready-made agent organisation is what you want, that counts for a lot. With ItsAPlan the efficiency depends on the framework and automations you put in place. You do more of the design, and you get a leaner system in return.

## What I actually want: one Concierge, many specialists

This section is my target design, not a description of ItsAPlan or any other product.

I do not want several independent agents each receiving my messages, each deciding for themselves what to do, and each polling for work. I want one user-facing identity, the Concierge, and a controlled path behind it.

```text
User message
     |
     v
+---------------------------+
| Concierge (ingress)       |  the only user-facing identity
+---------------------------+
     |
     v
+---------------------------+
| Small local decision      |  runs on Qosmosa via Ollama
| model                     |  intent, complexity, capability
+---------------------------+
     |
     +--------------------+----------------------+
     |                    |                      |
     v                    v                      v
 Direct answer      Specialist A ...       Specialist N
 (Concierge)        (chosen by class)      (chosen by class)
                          |                      |
                          +----------+-----------+
                                     |
                                     v
                       Concise result to Concierge
                                     |
                                     v
                    Concierge synthesises final reply
```

Potential specialist domains:

- Personal chief of staff and life administration
- Business operations
- Technical operations and infrastructure
- Software development and coding
- Research and analysis
- Strategy and decision support
- Project and task management

Persistent memory should survive across all of this, without every specialist receiving a full copy of everything the Concierge knows.

The design principle: **use the smallest appropriate model for each stage, and invoke expensive or specialised reasoning only when the task warrants it.** A greeting should not wake a large reasoning model. A request to review a firewall change should.

Deterministic automations take that one step further. For a step with a fixed rule, the smallest appropriate model is no model at all.

## Why token efficiency changes the architecture

I am not chasing a smaller bill for its own sake. Token behaviour is an architectural signal. These are the places I expect waste:

- **Repeated system prompts.** Every agent invocation resends its instructions.
- **Context duplication.** Delegation that passes the whole conversation to a specialist pays for the same context twice.
- **Unnecessary model calls.** Anything that calls a model to decide not to do anything.
- **Polling and heartbeats.** Waking an agent to look for work that is not there.
- **Delegation overhead.** Briefing, reporting back and reconciling.
- **The wrong model for the job.** A large-context model used to classify a one-line message.

Even with local models, where nothing is billed per token, these costs show up as latency and GPU contention. Any comparison also has to separate **input, output and cached tokens**, because they behave differently in cost and speed. A single "total tokens" figure hides the interesting part.

LangChain's [multi-agent documentation](https://docs.langchain.com/oss/python/langchain/multi-agent) is one of the few places that puts rough numbers on pattern overhead:

| Pattern | Model calls, one-shot request | Tokens, multi-domain request |
| --- | --- | --- |
| Subagents | 4 | About 9K |
| Handoffs | 3 | 14K or more |
| Router | 3 | About 9K |
| Skills | 3 | Not covered here |

These are the vendor's illustrative figures for its own library, not measurements on my stack. They still make the point: the pattern you pick sets a floor on model calls before any real work happens. The same page notes that a single agent with the right tools "can often achieve similar results".

There is a trap in the other direction. Minimising tokens is easy: do less. The goal is to minimise *unnecessary* consumption while keeping quality and autonomy.

## The environment

The intended setup is deliberately small and local-first:

- **Apex** is a Proxmox host that runs the orchestration environment.
- **Qosmosa** is a separate LAN machine intended to provide local Ollama inference and model routing.
- **Ollama** is the central local inference endpoint.
- **No cloud models** in the initial platform experiment.
- Potential specialist models: a lightweight decision and classification model, a general reasoning model, a coding model, and a less-restricted research model.

I am not publishing hardware specifications or model benchmark results, because I have none worth publishing yet.

## The alternatives I researched

Before settling on ItsAPlan as the replacement, I looked at what else could fill the role. The findings are still useful if you are choosing a platform, particularly if you want a chat assistant with a single front door.

### Octop: the closest match to a Concierge

[Octop](https://github.com/TencentCloud/Octop) is an MIT-licensed, self-hosted, multi-user, multi-agent assistant from Tencent Cloud, with a Python backend and a React front end. Its [documentation](https://docs.octop.cloud/en/guide/quickstart) lists built-in presets for several providers including Ollama.

What caught my attention is its team model. From the [expert teams page](https://docs.octop.cloud/en/guide/concepts/expert-teams): a team is a host that assigns work to members. "Your message goes to the host first." The host can answer simple questions itself, and specialist work goes to the member who fits it. When you create a team you choose the host model and at least two members. Channels bind to the host only, which maps well to the idea of a single front door.

On models, the [provider guide](https://docs.octop.cloud/en/guide/guides/llm-providers) says every model from an enabled provider joins a shared pool, that agents fall back to a global default unless you assign one, and that you can run, for example, a cheaper model for everyday chat and a stronger one for complex work. The Ollama preset connects to `http://localhost:11434/v1` with no API key. Expert memory is kept per expert, and the cluster docs say it goes to PostgreSQL when no separate backend is set.

> **The discovery, and its limits.** The documentation says decision-model settings on the Models page are "used when the product picks among skills, tools, or team routing." That is the closest thing I have found to a configurable small router. But it is a single sentence. It does **not** tell me that a separate decision model runs on every incoming message before the host's normal model is called. That is the behaviour I need, and I have not verified it.

Three more things to keep straight:

- **Octop's decision model is not Ollama's SystemOne.** Ollama 0.35 added a [`/v1/systemone` endpoint](https://ollama.com/blog/ollama-now-supports-jev-style-decision-models) that answers `choice`, `noul` and `score` questions with structured output from small models. That is a feature of Ollama. I have found nothing saying Octop calls it, so I am not assuming it does.
- **The "Concierge only" rule needs testing.** Octop's documentation says member replies appear on the same timeline as the host's. I do not know whether the host synthesises the final answer or the member speaks directly. For a single consistent identity, that matters.
- **Tool calling is an open question.** The provider guide does not cover it for Ollama models, so I cannot say whether my chosen local models could drive the host's delegation reliably.

### Agent Zero: the most autonomous

[Agent Zero](https://github.com/agent0ai/agent-zero) is an MIT-licensed agent framework that runs in Docker. Its README describes subordinate agents that work with their own instructions and conversation and report back, tools that live in a `tools/` folder or plugins, MCP and A2A connectivity, and projects that isolate workspaces, instructions, memory, secrets, knowledge and model-preset choices.

The [installation guide](https://www.agent-zero.ai/p/docs/installation/) covers Ollama directly. It points Docker deployments at `http://host.docker.internal:11434`, and it defines model roles: a main chat model, a utility model for summaries and memory tasks, an embedding model, and an optional browser preset. Persistent data lives in a single `a0_usr` volume.

The utility model is the closest analogue to a cheap helper. But it is documented for summaries, chat names and memory tasks, not for per-message routing. In the [source](https://github.com/agent0ai/agent-zero/blob/main/agent.py), superior and subordinate links are explicit and each agent has a profile, but model getters are extension points, so I cannot confirm per-subagent model selection from what I read.

Agent Zero's strength is autonomy: any agent can create subordinates and use tools dynamically. For my architecture, that is also the risk. A strict "Concierge decides, specialists execute" rule is probably something I would have to enforce through profiles, prompts or extensions rather than get by default.

### OpenClaw: a single gateway

Paperclip's own README frames itself as the company around an agent like [OpenClaw](https://github.com/openclaw/openclaw), so it would have been odd to ignore the thing it was built to manage. It is MIT licensed, and it is an assistant first and an organisation second.

OpenClaw runs on your own hardware and is reached through messaging apps. Its README describes the Gateway as "the local control plane for sessions, tools, events, and channel connections", which is close to the single front door I want. The [multi-agent documentation](https://docs.openclaw.ai/concepts/multi-agent) says inbound messages route to an agent through bindings that map a channel account to an agent, with separate auth and sessions per agent and an `allowAgents` setting for explicit spawn targets. Its [Ollama provider guide](https://docs.openclaw.ai/providers/ollama) is specific: use the native Ollama root (no `/v1`), because the OpenAI-compatible URL can break tool calling.

Two caveats. Bindings route by channel, not by what a message means, so I have not found per-message intent routing. And the warning about `/v1` is a useful hypothesis to test against Octop, whose preset uses a `/v1` URL. I have not tested either.

### Hermes Agent: self-improving, with subagents

Nous Research's [Hermes Agent](https://github.com/NousResearch/hermes-agent) kept surfacing in a broader search for self-hosted assistants with a coordinator-and-specialists shape. It is also MIT licensed and assistant first.

It is described as a self-improving agent. Its README lists subagents for parallel workstreams, agent-curated memory with cross-session search, a built-in scheduler, and one gateway process for several messaging platforms. The desktop app can set a provider, model and limits per subagent. Ollama is not named in the README, only "your own endpoint", so local support is documented generally rather than specifically. The README does not describe a coordinator pattern.

I could not find a separate decision model documented for either OpenClaw or Hermes Agent. Third-party write-ups disagree about which of the two is stronger at orchestration, so I am treating those as leads, not evidence.

## Comparing the researched platforms

Paperclip is included as the baseline I moved from. ItsAPlan is not in this table, because the table records a documentation review and my view of ItsAPlan comes from using it.

The labels mean: **Confirmed** (I found it in primary documentation or source), **Partial** (some of it is documented), **Requires customisation** (likely achievable with my own configuration), **Unverified** (I have not established it).

| Capability | Paperclip | Octop | Agent Zero | OpenClaw | Hermes Agent |
| --- | --- | --- | --- | --- | --- |
| Primary architecture | Confirmed: company with org chart, tickets and heartbeats | Confirmed: multi-user, multi-agent assistant with expert teams | Confirmed: autonomous agent with subordinates, tools and projects | Confirmed: personal assistant with a local Gateway as control plane | Confirmed: self-improving agent with gateway, scheduler and subagents |
| Concierge/Host pattern | Requires customisation | Partial: team host receives messages first | Requires customisation | Partial: Gateway routes by channel binding, intent routing unverified | Unverified: no coordinator described |
| Separate decision model | Unverified | Partial: documented settings, per-message use unverified | Partial: utility model exists, routing use unverified | Unverified | Unverified |
| Local Ollama support | Unverified | Confirmed: built-in preset | Confirmed: documented setup | Confirmed: native Ollama provider guide | Partial: custom endpoint documented, Ollama not named |
| Specialist agents | Confirmed | Confirmed: experts and team members | Confirmed: subordinates and profiles | Confirmed: isolated agents with separate sessions | Partial: subagents for parallel work |
| Delegation | Confirmed: via org chart and tasks | Confirmed: host assigns to members | Confirmed: superior and subordinate | Confirmed: explicit spawn targets | Confirmed: spawns isolated subagents |
| Persistent memory | Partial: task and run history | Confirmed: per-expert memory | Confirmed: persistent volume and project memory | Partial: state and memory kept locally, detail unverified | Confirmed: agent-curated, with cross-session search |
| Token efficiency controls | Partial: budgets and spend tracking | Unverified | Unverified | Unverified | Unverified |
| Self-hosting | Confirmed | Confirmed | Confirmed | Confirmed | Confirmed |
| Configuration complexity | Unverified | Unverified | Unverified | Unverified | Unverified |
| Fit for intended architecture | Requires customisation | Partial: promising, untested | Requires customisation | Partial: promising, untested | Requires customisation |

I left configuration complexity as **Unverified** on purpose. I would rather publish a gap than invent a score. "Unverified" for Paperclip's Ollama support means I did not check it for this article; Paperclip works through agent adapters, so the answer depends on the runtime behind the agent.

## The build-it-yourself baseline: LangGraph and CrewAI

ItsAPlan already asks you to build your own framework on top of a working system. LangGraph and CrewAI go a level lower. They are libraries, not assistants: there is no Concierge to install, so each would need me to write one.

**LangGraph** is an MIT-licensed, low-level orchestration framework for stateful agents.

- **Patterns.** The [LangChain multi-agent guide](https://docs.langchain.com/oss/python/langchain/multi-agent) names the ones I care about: subagents (a main agent calls specialists as tools), handoffs, skills, and a **router** that sends input to specialised agents and synthesises their results. That last one is very close to my Concierge flow. The guide says subagents are stateless per invocation, which isolates context and also repeats the full flow each time.
- **Persistence.** [Checkpointers](https://docs.langchain.com/oss/python/langgraph/persistence) include in-memory, SQLite for development and PostgreSQL for production, scoped per thread, plus a long-term store for data shared across threads.
- **Local models.** The [Ollama integration](https://docs.langchain.com/oss/python/integrations/chat/ollama) provides `ChatOllama` with tool binding.
- **One thing to watch.** The self-hosted [LangSmith](https://docs.langchain.com/langsmith/self-hosted) platform is documented as an add-on to the Enterprise plan running on Kubernetes. That page does not say whether the open-source library needs it, and I have not tested running the library without it.

**CrewAI** is MIT licensed and models work as crews of role-based agents plus event-driven flows.

- **Patterns.** Its [crews documentation](https://docs.crewai.com/en/concepts/crews) describes a hierarchical process in which "a manager agent coordinates the crew, delegating tasks and validating outcomes", with a separate `manager_llm` setting, and says each agent can have its own LLM. The `manager_llm` is the nearest thing I found to a configurable manager model, though it is a delegating manager, not a lightweight classifier.
- **Local models.** The [Ollama setup](https://docs.crewai.com/en/learn/llm-connections) is a model string and base URL per agent.
- **One thing to watch.** The [README](https://github.com/crewAIInc/crewAI) says anonymous telemetry is collected by default and can be turned off with `OTEL_SDK_DISABLED`. A commercial AMP Suite sits alongside the open-source framework.

| Capability | LangGraph | CrewAI |
| --- | --- | --- |
| Primary architecture | Confirmed: low-level graph framework for stateful agents | Confirmed: role-based crews plus event-driven flows |
| Concierge/Host pattern | Requires customisation: router and subagent patterns documented | Partial: hierarchical manager agent, still a library to assemble |
| Separate decision model | Requires customisation: any node can use its own model | Partial: `manager_llm` and per-agent LLM documented |
| Local Ollama support | Confirmed: `langchain-ollama` integration | Confirmed: documented model string and base URL |
| Specialist agents and delegation | Confirmed: subagents, handoffs, router | Confirmed: crews with hierarchical delegation |
| Persistent memory | Confirmed: checkpointers and long-term store | Partial: short-term, long-term and entity memory, backends unverified |
| Token efficiency controls | Partial: pattern choice sets call counts, vendor figures only | Unverified |
| Self-hosting | Partial: library is MIT, self-hosted platform is Enterprise | Confirmed: open-source library, with optional commercial suite |
| Configuration complexity | Unverified | Unverified |
| Fit for intended architecture | Requires customisation: strongest control, most to build | Requires customisation: faster start, less control |

A framework gives exact control over when the cheap decision model runs and what context each specialist sees. It also means writing and maintaining the Concierge, the memory layer and the interfaces yourself.

## What still needs to be tested

Replacing Paperclip settled which system I work in. It did not answer every question about the Concierge design or the other platforms.

For ItsAPlan:

1. How large is the token difference against Paperclip on the same tasks, with input, output and cached tokens separated?
2. How much of the orchestration can be deterministic before a model has to decide?
3. How should the Concierge and its small local decision model sit on top of it?

For Octop:

1. Does a decision model run on every incoming message, only on some, or never for plain chat?
2. If it runs, is it a distinct model call, and can it be pointed at a small Ollama model on Qosmosa?
3. Does the host synthesise the final reply, or do members reply directly?
4. Can the host delegate reliably using local models, given the tool-calling question?
5. How much context does a member receive when the host delegates?

For Agent Zero:

1. Can subordinates be given their own model, or does everything share the main model?
2. Can the utility model be repurposed as a router without modifying the source?
3. How do I stop an agent from spawning its own subordinates outside my routing rules?

For OpenClaw and Hermes Agent:

1. Can OpenClaw route on message intent, rather than only by channel binding?
2. Does a local model drive OpenClaw's tool calls reliably on the native Ollama API, and does Octop's `/v1` preset suffer the problem OpenClaw warns about?
3. Does Hermes Agent have a coordinator pattern, or would I be building one?

For LangGraph and CrewAI:

1. Can the open-source LangGraph library run a router pattern fully self-hosted, without the LangSmith platform?
2. How much code is the Concierge, memory and channel layer, compared with configuring a platform?
3. Does CrewAI's `manager_llm` work with a small local model, or does the manager need a stronger one to delegate reliably?

Two Paperclip questions were still open when I moved off it: the overhead of an idle company with heartbeats disabled, and whether a Concierge agent could be the only assignee that talks to me. They are worth checking if you plan to stay on it.

## How I would measure it

A fair comparison runs the same set of tasks on each platform, with the same local models where possible: a greeting, a simple lookup, a research request, a coding task and a multi-step infrastructure question. For each run, record:

- Total tokens per completed task
- Input, output and cached tokens, separately
- Number of model invocations
- Task completion quality
- Human intervention required
- Execution time

I have not run this yet, so I am not quoting a percentage for ItsAPlan over Paperclip. The difference was clear enough in use for me to switch. Putting a number on it needs the measurements.

## Verdict: ItsAPlan is the working system

**Choose Paperclip** if you want a complete agent organisation from the start, with roles, tickets, approvals and budgets already in place.

**Choose ItsAPlan** if you are willing to build the framework and want a leaner result. Deterministic automations handle the predictable steps, models handle the judgement, and the work lives in one system you can orchestrate across.

I chose the second, and Paperclip is fully retired here.

Of the platforms I only researched, Octop is the one I would trial first, because its host-and-team model is closest to the Concierge idea. Agent Zero is second, with OpenClaw and Hermes Agent in reserve and LangGraph as the fallback for full control. Any of them would now have to improve on ItsAPlan, not on Paperclip.

## References

- [Paperclip repository](https://github.com/paperclipai/paperclip) and [documentation](https://docs.paperclip.ing/)
- [Octop repository](https://github.com/TencentCloud/Octop), [quickstart](https://docs.octop.cloud/en/guide/quickstart), [expert teams](https://docs.octop.cloud/en/guide/concepts/expert-teams), [LLM providers and models](https://docs.octop.cloud/en/guide/guides/llm-providers)
- [Agent Zero repository](https://github.com/agent0ai/agent-zero), [installation guide](https://www.agent-zero.ai/p/docs/installation/), [agent.py](https://github.com/agent0ai/agent-zero/blob/main/agent.py)
- [OpenClaw repository](https://github.com/openclaw/openclaw), [multi-agent routing](https://docs.openclaw.ai/concepts/multi-agent), [Ollama provider](https://docs.openclaw.ai/providers/ollama)
- [Hermes Agent repository](https://github.com/NousResearch/hermes-agent)
- LangGraph: [repository](https://github.com/langchain-ai/langgraph), [multi-agent patterns](https://docs.langchain.com/oss/python/langchain/multi-agent), [persistence](https://docs.langchain.com/oss/python/langgraph/persistence), [Ollama integration](https://docs.langchain.com/oss/python/integrations/chat/ollama), [self-hosted LangSmith](https://docs.langchain.com/langsmith/self-hosted)
- CrewAI: [repository](https://github.com/crewAIInc/crewAI), [crews](https://docs.crewai.com/en/concepts/crews), [LLM connections](https://docs.crewai.com/en/learn/llm-connections)
- [Ollama: decision models and the `/v1/systemone` endpoint](https://ollama.com/blog/ollama-now-supports-jev-style-decision-models)
