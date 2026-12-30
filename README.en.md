# Everthread

[简体中文](README.md) · **English**　|　Brain 2.0 · Alpha 6.2　|　[Noncommercial license](LICENSE)

## Pick up where you left off.

Why should switching chat apps mean introducing yourself to your AI all over again?

Everthread is a source-available memory tool for AI. We call it Brain. It lets you take your shared memories with you when you change apps or models.

Say you're sending a postcard to yourself a year from now.

> **On your laptop** — “Let's use the moon stamp. Leave the signature blank.”
>
> **Later, on your phone** — “I changed my mind. Let's go with the lighthouse stamp instead. Still no signature.”
>
> **Back at your laptop a few days later** — “Which stamp did we pick?”
>
> **AI** — “The lighthouse. And you wanted to leave the signature blank.”

**Think of Brain as a notebook the two apps share.** Connect both to the same Brain, and your AI can see the change you made on your phone before it answers on your laptop. Everthread can't see conversations in apps you haven't connected.

## What's worth remembering?

Some things come in handy later. Others matter because you said they did. Your AI can also pick out moments worth keeping from its own perspective as your collaborator.

- **A preference.** “I don't drink coffee at night” shouldn't rule out coffee with breakfast.
- **A lesson learned.** Last month's report missed a few refunds. You confirmed that checking refunds before adding up revenue fixed it. Your AI can bring up that fix next time you work on a similar report.
- **A little milestone.** “Our first art book came off the press today!” It might never help you finish a task. Years from now, you might still want to hear how excited you were.

Brain saves selected moments, not every line. A short summary is often enough. When the wording matters, ask about the topic: **“What were my exact words when the art book came out?”** If Brain saved that passage, it can bring back the original.

## Try the postcard demo

You'll need a computer, but no account, API key or paid model. The three tabs simulate different devices. The memories are real files on your computer.

1. Install [Node.js](https://nodejs.org/) version 20 or later. [Download the ZIP](https://github.com/Gavriel-lab/everthread/archive/refs/heads/main.zip) and unzip it.
2. Open a terminal in the folder containing `README.md` and run:

```bash
node runtime/brain.mjs demo --open
```

On Windows the page opens automatically. Otherwise, open the `http://127.0.0.1:…` address printed in the terminal.

The demo is in Chinese. Here's how to try it:

- **网页端 (web)** — Click **记住这一条** to save the moon stamp.
- **手机端 (phone)** — Keep the topic unchanged, type “Use the lighthouse stamp. Leave the signature blank.” and save again.
- **桌面端 (desktop)** — Which stamp do you see now?

The demo saves what you choose manually. It makes no model calls. Use fictional examples: the files are stored as plain text. Press `Ctrl+C` in the terminal to stop the demo. Your entries will still be there next time.

## Connect your own chat app

This is an experimental release you run on your own computer or server. For automatic memory, connect a compatible model provider. You can use different models for conversation and for deciding what to remember.

**What can my model providers see?** The chat provider receives the conversation you send and relevant memories. If you enable automatic memory, the model that sorts memories also receives the text it needs to evaluate. You can try the offline demo before deciding whether to connect either service.

[Setup guide, including Kelivo (Chinese)](docs/brain-2.md) · [Developer guide for v0.3](docs/brain-runtime-v0.3.en.md)

## Can I change it? How can I help?

Yes. You can use Brain personally, learn from it, modify it and share it for noncommercial purposes. Keep the credits, license and historical notice, and identify your changes.

- **Have an idea or found a problem?** [Open an issue](https://github.com/Gavriel-lab/everthread/issues/new). It's a public note, not a coding task. Use fictional examples, never real memories or keys.
- **Already made a change?** [Open a pull request (PR)](https://github.com/Gavriel-lab/everthread/compare) for review. Even a typo fix helps. You keep copyright in your contributions.

**Commercial use requires express prior written permission from the relevant rights holders.** This includes paid setup, integration into commercial products and internal business use. Paying your own model or hosting bill for personal use is fine.

[Contributions and permissions](CONTRIBUTING.md) · [Noncommercial license](LICENSE) · [Historical MIT notice](NOTICE) (prior MIT grants remain in effect)

<details>
<summary>For developers: memory design and legacy tools</summary>

These are earlier design notes and standalone tools. Neither the v0.3 runtime nor the v0.2 Python importer is required for the demo. They do not automatically populate Brain 2.0.

## v0.3 Brain Runtime Kit

v0.3 adds a runnable, zero-dependency Node.js 20+ implementation of the reusable Brain architecture and memory flow:

```text
Capture -> Validate / Quarantine -> Thalamus routing -> Candidate queue
        -> Four-way review -> Life Rings / REM -> Ordered read path
        -> Optional shadow vector -> Status -> Stop
```

The runtime is queue-only, workspace-scoped, idempotent, and one-shot. Guarded or high-privacy content is held for human review and is never exposed in active context. Snapshot writes are atomic, and a failed vector provider cannot replace the previous valid index.

The v0.3 kit does not include a private Studio framework, UI, real memories, deployment addresses, credentials, daemons, Heartbeats, or a public API.

```bash
node runtime/cli.mjs init ./my-runtime
node runtime/cli.mjs capture ./my-runtime examples/runtime/capture-event.example.json
node runtime/cli.mjs run ./my-runtime
node runtime/cli.mjs status ./my-runtime
```

See `docs/brain-runtime-v0.3.en.md` for the complete runtime guide.

## Problem

AI companion users often lose continuity when they move to a new endpoint:

- The new app does not share the old memory.
- The new model receives only a dry summary.
- Full chat archives are too large to fit into context.
- Search results sound like reports instead of natural memories.
- Raw logs, summaries, vectors, and diaries are not connected.

## Architecture

Everthread uses five layers:

1. **Hot Brain**: accepted memory, current state, stable preferences, active identity.
2. **Cold Warehouse**: raw chats, exports, attachments, long history.
3. **Dream Layer**: daily or monthly emotional consolidation.
4. **Recall Gate**: controlled retrieval budgets and natural recall style.
5. **Port Adapter**: shared protocol for bots, apps, and frontends.

## Ten Brain Areas

- Brainstem: identity and core boundaries.
- Hippocampus: events, timeline, relational anchors.
- Neocortex: stable knowledge, concepts, preferences.
- Prefrontal: decisions, plans, project state.
- Amygdala: emotional significance.
- Cerebellum: habits and repeated workflows.
- Thalamus: routing and indexes.
- Working Memory: current conversation and active tasks.
- Synapses: links, similarity, conflicts.
- Dreaming: diary, consolidation, compression, soft forgetting.

## Data Ownership

Raw companion chats belong to the user. A private deployment may preserve full raw conversations. Public repositories and examples should use fictional data only.

## Frontend / Bot Connection

Everthread is not a chat frontend. It sits between a frontend or bot and the
model call.

```text
user message
  -> frontend or bot
  -> get recall context from Everthread
  -> call model
  -> show assistant reply
  -> capture the turn back into Everthread
```

This keeps Telegram bots, custom web frontends, local clients, and future
endpoints connected to the same memory flow.

See `docs/frontend-port-adapter.zh-CN.md` and
`examples/frontend-turn.example.json`.

## Python Starter Kit (preserved from v0.2)

Everthread includes a small Python CLI:

```bash
python -m everthread init ./my-memory
python -m everthread import chatgpt ./chatgpt-export --workspace ./my-memory
python -m everthread digest monthly --workspace ./my-memory
python -m everthread recall-budget --workspace ./my-memory --force
```

The `chatgpt` command is the first import adapter, not a product boundary.
Everthread can support Claude, Gemini, Telegram logs, SillyTavern chats, and
other raw chat sources through additional adapters.

The current adapter scans `conversations*.json` exports, writes manifests and
dedupe hashes, creates per-conversation Markdown files, and generates monthly
digest maps. It does not delete or rewrite the original export.

## Forgetting Model

Forgetting in Everthread means controlled memory flow, not careless deletion.

- `soft_forget`: keep the raw record, but reduce active recall.
- `sink`: move low-priority material into slower storage.
- `compress`: preserve meaning in diaries, digests, or stable memory objects.
- `delete`: physically remove data only when the user intentionally chooses it.

</details>
