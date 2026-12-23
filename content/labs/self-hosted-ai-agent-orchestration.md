---
title: 'Beyond Paperclip: Finding the Right Architecture for a Self-Hosted AI Chief of Staff'
slug: self-hosted-ai-agent-orchestration
description: 'Paperclip vs Octop vs Agent Zero for self-hosted AI agent orchestration: a Concierge-first design, a local Ollama decision model, and the token tests still to run.'
date: 2026-12-31
author: nCrypt Labs
category: AI
tags:
  - AI Agents
  - Orchestration
  - Octop
  - Agent Zero
  - Paperclip
  - Ollama
  - Local AI
  - Homelab
status: draft
---

*An investigation, not a verdict. Nothing here has passed the experiment yet.*

I want one intelligence that sits across my personal life, my businesses, my infrastructure, my research and my projects. Something closer to a chief of staff than a chatbot. It should remember, delegate, and tell me what happened without making me manage a swarm of agents.

Paperclip was where I started. This article documents what I learned from it, what I actually need, and why two other projects, Octop and Agent Zero, are next in line for a real trial. A second pass found two close relatives worth keeping on the shortlist, OpenClaw and Hermes Agent, so the comparison covers five platforms. Because the honest alternative to adopting a platform is building on a framework, two of those, LangGraph and CrewAI, get a shorter comparison of their own. Self-hosted AI agent orchestration is a young field, so I have tried to keep four things apart throughout: what the products verifiably do, what I require, what I have observed, and what I only suspect.

**The short version:** I will trial Octop first and Agent Zero second. Neither has been tested against my architecture yet. This is the plan and the reasoning, not a result.

## The problem with building an AI organisation

It is easy to build an AI company on paper. A CEO agent, a CTO agent, a researcher, a developer, a project manager. Each has a prompt, a role and a schedule. It looks tidy, and it is also a good way to burn tokens.

Every agent carries its own system prompt. Every delegation copies some context from one agent to another. Every agent that wakes up to check for work makes at least one model call, even if there is nothing to do. None of that is a flaw in any single product. It is what happens when the organisation chart is the unit of design instead of the task.

## Why Paperclip was the starting point

Paperclip's [README](https://github.com/paperclipai/paperclip) describes it as open-source orchestration for teams of AI agents: "If OpenClaw is an employee, Paperclip is the company." Agents have a reporting line, a title and a job description. Work is ticket-based. Tasks link to projects and goals, and run history stays attached. Budgets can be set per company, agent and project. It orchestrates existing runtimes such as Claude Code, Codex, Gemini CLI and OpenCode, plus HTTP bots, rather than replacing them. It is MIT licensed and self-hosted.

That is a strong foundation, and it is why I started there. I built a real configuration on it, including the [sandboxed job-search agent](/labs/self-host-automated-job-seeker-stack/) described in an earlier note. The infrastructure and configuration I have are not going away.

Two characteristics shaped this investigation. First, agents run when woken by assigned work, follow-up messages or configured schedules, and optional timer heartbeats let them check for work periodically. That is sensible for a company simulation. It is a cost to watch if you want a lean personal system. Second, the unit is the organisation: roles, tickets, approvals. That is excellent for governance and less obviously suited to a single conversational front door.

> **Observation, not a benchmark.** In an earlier Paperclip workload I saw roughly 487,000 reported tokens across three visible runs. That is a single anecdotal data point, taken without controlled conditions. I am not using it to claim Paperclip is inefficient. It is the reason I started asking questions about overhead.

## What I actually want: one Concierge, many specialists

This section is my requirement, not a description of any product. The system does not exist yet in this form.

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

The design principle is simple: **use the smallest appropriate model for each stage, and invoke expensive or specialised reasoning only when the task warrants it.** A greeting should not wake a large reasoning model. A request to review a firewall change should.

## Why token efficiency changes the architecture

I am not chasing a smaller bill for its own sake. Token behaviour is an architectural signal. These are the places I expect waste:

- **Repeated system prompts.** Every agent invocation resends its instructions.
- **Context duplication.** Delegation that passes the whole conversation to a specialist pays for the same context twice.
- **Unnecessary model calls.** Anything that calls a model to decide not to do anything.
- **Polling and heartbeats.** Waking an agent to look for work that is not there.
- **Delegation overhead.** Briefing, reporting back and reconciling.
- **The wrong model for the job.** A large-context model used to classify a one-line message.

Even with local models, where nothing is billed per token, these costs show up as latency and GPU contention. And any comparison has to separate **input, output and cached tokens**, because they behave differently in cost and speed. A single "total tokens" figure hides the interesting part.

LangChain's [multi-agent documentation](https://docs.langchain.com/oss/python/langchain/multi-agent) is one of the few places that puts rough numbers on pattern overhead. For a one-shot request it lists 4 model calls for a subagents pattern, 3 for handoffs, 3 for a router, and 3 for skills. For a multi-domain request it lists about 9K tokens for subagents and router, and 14K or more for handoffs. These are the vendor's illustrative figures for its own library, not measurements on my stack, but they make the point: the pattern you pick sets a floor on model calls before any real work happens. The same page also notes that a single agent with the right tools "can often achieve similar results".

There is a trap in the other direction. Minimising tokens is easy: do less. The goal is to minimise *unnecessary* consumption while keeping quality and autonomy.

## The environment

The intended setup is deliberately small and local-first:

- **Apex** is a Proxmox host and currently runs the orchestration environment.
- **Qosmosa** is a separate LAN machine intended to provide local Ollama inference and model routing.
- **Ollama** is the central local inference endpoint.
- **No cloud models** in the initial experiment.
- Potential specialist models: a lightweight decision and classification model, a general reasoning model, a coding model, and a less-restricted research model.

I am not publishing hardware specifications or model benchmark results, because I have none worth publishing yet.

## Octop: an interesting discovery

[Octop](https://github.com/TencentCloud/Octop) is an MIT-licensed, self-hosted, multi-user, multi-agent assistant from Tencent Cloud, with a Python backend and a React front end. Its [documentation](https://docs.octop.cloud/en/guide/quickstart) lists built-in presets for several providers including Ollama.

What caught my attention is its team model. From the [expert teams page](https://docs.octop.cloud/en/guide/concepts/expert-teams): a team is a host that assigns work to members. "Your message goes to the host first." The host can answer simple questions itself, and specialist work goes to the member who fits it. When you create a team you choose the host model and at least two members. Channels bind to the host only, which maps well to the idea of a single front door.

On models, the [provider guide](https://docs.octop.cloud/en/guide/guides/llm-providers) says every model from an enabled provider joins a shared pool, that agents fall back to a global default unless you assign one, and that you can run, for example, a cheaper model for everyday chat and a stronger one for complex work. The Ollama preset connects to `http://localhost:11434/v1` with no API key. Expert memory is kept per expert, and the cluster docs say it goes to PostgreSQL when no separate backend is set.

> **The discovery, and its limits.** The documentation says decision-model settings on the Models page are "used when the product picks among skills, tools, or team routing." That is the closest thing I have found to a configurable small router. But that is a single sentence. It does **not** tell me that a separate decision model runs on every incoming message before the host's normal model is called. That is exactly the behaviour I need, and I have not verified it.

Two more things to keep straight:

- **Octop's decision model is not Ollama's SystemOne.** Ollama 0.35 added a [`/v1/systemone` endpoint](https://ollama.com/blog/ollama-now-supports-jev-style-decision-models) that answers `choice`, `noul` and `score` questions with structured output from small models. That is a feature of Ollama. Octop's decision model is a feature of Octop. I have found nothing saying Octop calls SystemOne, so I am not assuming it does.
- **The "Concierge only" rule needs testing.** Octop's documentation says member replies appear on the same timeline as the host's. I need to find out whether the host synthesises the final answer or the member speaks directly. For a single consistent identity, that matters.

The Octop provider guide does not cover tool-calling for Ollama models, so whether my chosen local models can drive the host's delegation reliably is an open question.

## Agent Zero: the alternative

[Agent Zero](https://github.com/agent0ai/agent-zero) is an MIT-licensed agent framework that runs in Docker. Its README describes subordinate agents that work with their own instructions and conversation and report back, tools that live in a `tools/` folder or plugins, MCP and A2A connectivity, and projects that isolate workspaces, instructions, memory, secrets, knowledge and model-preset choices.

The [installation guide](https://www.agent-zero.ai/p/docs/installation/) covers Ollama directly. It points Docker deployments at `http://host.docker.internal:11434`, and it defines model roles: a main chat model, a utility model for summaries and memory tasks, an embedding model, and an optional browser preset. Persistent data lives in a single `a0_usr` volume.

The utility model is the closest analogue to a cheap helper. But it is documented for summaries, chat names and memory tasks, not for per-message routing. In the [source](https://github.com/agent0ai/agent-zero/blob/main/agent.py), superior and subordinate links are explicit and each agent has a profile, but model getters are extension points, so I cannot confirm per-subagent model selection from what I read.

Agent Zero's strength is autonomy: any agent can create subordinates and use tools dynamically. For my architecture, that is also the risk. A strict "Concierge decides, specialists execute" rule is probably something I would have to enforce through profiles, prompts or extensions rather than get by default. That is **Requires customisation** until I prove otherwise.

## Two close relatives: OpenClaw and Hermes Agent

Paperclip's own README frames itself as the company around an agent like [OpenClaw](https://github.com/openclaw/openclaw), so it would have been odd to ignore the thing it was built to manage. A broader search for self-hosted assistants with a coordinator-and-specialists shape also kept surfacing Nous Research's [Hermes Agent](https://github.com/NousResearch/hermes-agent). Both are MIT licensed. Both are closer to Octop and Agent Zero than to Paperclip, because they are assistants first and organisations second.

**OpenClaw** runs on your own hardware and is reached through messaging apps. Its README describes the Gateway as "the local control plane for sessions, tools, events, and channel connections", which is close to the single front door I want. The [multi-agent documentation](https://docs.openclaw.ai/concepts/multi-agent) says inbound messages route to an agent through bindings that map a channel account to an agent, with separate auth and sessions per agent and an `allowAgents` setting for explicit spawn targets. Its [Ollama provider guide](https://docs.openclaw.ai/providers/ollama) is specific: use the native Ollama root (no `/v1`), because the OpenAI-compatible URL can break tool calling.

Two caveats. Bindings route by channel, not by what a message means, so I have not found per-message intent routing. And OpenClaw's warning about `/v1` is a useful hypothesis to test against Octop, whose preset uses a `/v1` URL. I have not tested either.

**Hermes Agent** is described as a self-improving agent. Its README lists subagents for parallel workstreams, agent-curated memory with cross-session search, a built-in scheduler, and one gateway process for several messaging platforms. The desktop app can set a provider, model and limits per subagent. Ollama is not named in the README, only "your own endpoint", so local support is documented generally rather than specifically. The README does not describe a coordinator pattern.

Neither project documents a separate decision model that I could find. Third-party write-ups disagree about which of the two is stronger at orchestration, so I am treating those as leads, not evidence.

## Comparing the five platforms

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
| Configuration complexity | Unverified in this comparison | Unverified | Unverified | Unverified | Unverified |
| Fit for intended architecture | Requires customisation | Partial: promising, untested | Requires customisation | Partial: promising, untested | Requires customisation |

I left configuration complexity as **Unverified** on purpose. I would rather publish a gap than invent a score. "Unverified" for Paperclip's Ollama support means I have not checked it for this article; Paperclip works through agent adapters, so the answer depends on the runtime behind the agent.

## The build-it-yourself baseline: LangGraph and CrewAI

I said I would rather not start with a bespoke orchestration framework. That is a fair thing to check against the frameworks themselves, because they are what a bespoke build would sit on. These are libraries, not assistants: there is no Concierge to install, so each would need me to write one.

**LangGraph** is an MIT-licensed, low-level orchestration framework for stateful agents. The [LangChain multi-agent guide](https://docs.langchain.com/oss/python/langchain/multi-agent) names the patterns I care about: subagents (a main agent calls specialists as tools), handoffs, skills, and a **router** that sends input to specialised agents and synthesises their results. That last one is very close to my Concierge flow. The guide says subagents are stateless per invocation, which isolates context and also repeats the full flow each time. Persistence is documented: [checkpointers](https://docs.langchain.com/oss/python/langgraph/persistence) include in-memory, SQLite for development and PostgreSQL for production, scoped per thread, plus a long-term store for data shared across threads. The [Ollama integration](https://docs.langchain.com/oss/python/integrations/chat/ollama) provides `ChatOllama` with tool binding. One thing to watch: the self-hosted [LangSmith](https://docs.langchain.com/langsmith/self-hosted) platform is documented as an add-on to the Enterprise plan running on Kubernetes. That page does not say whether the open-source library needs it, and I have not tested running the library without it.

**CrewAI** is MIT licensed and models work as crews of role-based agents plus event-driven flows. Its [crews documentation](https://docs.crewai.com/en/concepts/crews) describes a hierarchical process in which "a manager agent coordinates the crew, delegating tasks and validating outcomes", with a separate `manager_llm` setting, and says each agent can have its own LLM. The [Ollama setup](https://docs.crewai.com/en/learn/llm-connections) is a model string and base URL per agent. The `manager_llm` is the nearest thing I found to a configurable manager model, though it is a delegating manager, not a lightweight classifier. The [README](https://github.com/crewAIInc/crewAI) says anonymous telemetry is collected by default and can be turned off with `OTEL_SDK_DISABLED`; a commercial AMP Suite sits alongside the open-source framework.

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

The trade is plain. A framework gives me exact control over when the cheap decision model runs and what context each specialist sees, which is the thing the whole design depends on. It also means I write and maintain the Concierge, the memory layer and the interfaces myself. That is the cost the platforms are meant to remove, so the frameworks stay the fallback if no platform can enforce the routing rule.

## What still needs to be tested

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
2. Does a local model drive OpenClaw's tool calls reliably on the native Ollama API, and does Octop's `/v1` preset suffer the same problem?
3. Does Hermes Agent have a coordinator pattern, or would I be building one?

For LangGraph and CrewAI:

1. Can the open-source LangGraph library run a router pattern fully self-hosted, without the LangSmith platform?
2. How much code is the Concierge, memory and channel layer, compared with configuring a platform?
3. Does CrewAI's `manager_llm` work with a small local model, or does the manager need a stronger one to delegate reliably?

For Paperclip:

1. What is the overhead of an idle company with heartbeats disabled?
2. Can a Concierge agent be the only assignee that talks to me?

## The planned experiment and measurement criteria

The same set of tasks, run on each platform with the same local models where possible, covering a greeting, a simple lookup, a research request, a coding task and a multi-step infrastructure question. For each run I will record:

- Total tokens per completed task
- Input, output and cached tokens, separately
- Number of model invocations
- Task completion quality
- Human intervention required
- Execution time

I will publish the method and the numbers, including the unflattering ones. Until then I am not making any efficiency claims, and I will not quote percentage improvements for either platform without measurements behind them.

## Current verdict: Octop first, Agent Zero second

This is provisional. Octop's host-and-team model matches the shape of my Concierge idea more directly, and its decision-model setting is the most promising lead for a cheap router. So I will trial it first. If it cannot satisfy the required architecture, particularly per-message routing and a single user-facing voice, Agent Zero is next.

OpenClaw and Hermes Agent are the reserve. OpenClaw in particular has the single-Gateway shape and a thorough Ollama guide, so if both leading candidates fail, it is the next trial rather than a custom framework. I have not changed the order of the first two because of them. LangGraph is the fallback behind all four: if no platform can enforce the routing rule, a router built on it gives the most control, at the cost of writing the Concierge myself.

Paperclip stays where it is. Its configuration works, and it may still be the right layer for task governance behind a Concierge. This is not a replacement story yet.

Neither Octop nor Agent Zero has passed the experiment. Follow-up notes will report what actually happened.

## References

- [Paperclip repository](https://github.com/paperclipai/paperclip) and [documentation](https://docs.paperclip.ing/)
- [Octop repository](https://github.com/TencentCloud/Octop), [quickstart](https://docs.octop.cloud/en/guide/quickstart), [expert teams](https://docs.octop.cloud/en/guide/concepts/expert-teams), [LLM providers and models](https://docs.octop.cloud/en/guide/guides/llm-providers)
- [Agent Zero repository](https://github.com/agent0ai/agent-zero), [installation guide](https://www.agent-zero.ai/p/docs/installation/), [agent.py](https://github.com/agent0ai/agent-zero/blob/main/agent.py)
- [OpenClaw repository](https://github.com/openclaw/openclaw), [multi-agent routing](https://docs.openclaw.ai/concepts/multi-agent), [Ollama provider](https://docs.openclaw.ai/providers/ollama)
- [Hermes Agent repository](https://github.com/NousResearch/hermes-agent)
- LangGraph: [repository](https://github.com/langchain-ai/langgraph), [multi-agent patterns](https://docs.langchain.com/oss/python/langchain/multi-agent), [persistence](https://docs.langchain.com/oss/python/langgraph/persistence), [Ollama integration](https://docs.langchain.com/oss/python/integrations/chat/ollama), [self-hosted LangSmith](https://docs.langchain.com/langsmith/self-hosted)
- CrewAI: [repository](https://github.com/crewAIInc/crewAI), [crews](https://docs.crewai.com/en/concepts/crews), [LLM connections](https://docs.crewai.com/en/learn/llm-connections)
- [Ollama: decision models and the `/v1/systemone` endpoint](https://ollama.com/blog/ollama-now-supports-jev-style-decision-models)
