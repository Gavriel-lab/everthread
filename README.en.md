# Everthread · Brain 2.0

[简体中文](README.md) · **English**　|　Alpha 6.2　|　[Noncommercial license](LICENSE)

Everthread is a self-hosted memory system for AI applications. Its design draws on how the brain organizes information, retains selected details and recalls them through associations. It selects information from conversations and supplies relevant context in later exchanges.

Memory lives on a computer or server you manage, independently of the chat app or model. **Clients connected to the same Brain instance and profile can share preferences, decisions and verified procedures.** Switching to another compatible model does not require rebuilding the memory store.

![Brain memory cycle: routing, three-dimensional assessment, source and summary storage, and associative recall](docs/media/brain-cycle.gif)

## How memory works

### 01　Routing

Brain uses ten functional areas to describe how it handles information. The names are software analogies. The animation illustrates the design, not neural activity.

| Area | Role in the design |
| --- | --- |
| Thalamus | Routes incoming information by type. |
| Working memory | Holds recent context for short-term handoff between clients. |
| Hippocampus | Records events, timestamps and sources for verification. |
| Amygdala | Marks emotionally significant events and distinguishes them from lasting preferences. |
| Prefrontal cortex | Tracks plans, decisions and corrections to identify the current version. |
| Neocortex | Organizes stable preferences, concepts and long-term rules. |
| Cerebellum | Organizes verified procedures for similar tasks. |
| Synapses | Link records through topics, keywords and association terms. |
| Brainstem | Represents identity, boundaries and basic rules. |
| Dreaming | Consolidates past records and reduces the prominence of less relevant details. |

These are design roles, not ten separate models. Brain 2.0 supports filtering, decay and recall. It does not run the legacy dream-summary generator automatically.

### 02　Three dimensions of memory value

| Dimension | What Brain evaluates |
| --- | --- |
| Practical value | Whether the information could inform a future answer, decision or task. |
| Importance to the user | Whether the user explicitly values the information or asks to retain it. |
| AI perspective (optional) | Whether a passage matters in light of the role and priorities configured for this AI. |

Any one dimension can support retention. Brain also checks source evidence, attribution and privacy rules. It stores moments of purely commemorative value separately rather than treating them as lasting preferences. The third dimension is off unless a perspective is configured.

### 03　Two layers in one record

An automatically selected memory can retain two linked representations:

- **Source:** the user's original sentence or a selected passage, preserving the wording, conditions and speaker.
- **Summary:** a concise version checked against the source. Routine recall prefers the summary. A topic-specific request for the original wording can retrieve the source. If validation fails, Brain falls back to a verified excerpt or the original text.

The two layers count as one memory. The model produces the summary during assessment, without a separate model call.

### 04　Associative recall and forgetting

Brain uses topics, keywords and optional association terms to select up to three relevant records per query. This reduces the need to repeat instructions or include unrelated history in the chat.

- **Selective forgetting:** records marked for gradual decay lose half their weight every three days. After seven days, they leave routine suggestions but can still resurface with matching cues. Long-term records do not fade simply because they have not been used. Decay does not erase files.
- **Corrections:** an explicit lasting correction on the same topic takes precedence while preserving earlier evidence. A temporary exception does not automatically replace a standing preference.
- **Learning from feedback:** Brain links problems, attempted solutions and user-confirmed outcomes across turns on the same task. For matching tasks, it recalls confirmed procedures rather than unverified attempts.

## Connect your own model APIs

Brain runs between the chat client and the model provider. It supports text-based APIs compatible with OpenAI Chat Completions. No local language model is required. Chat and memory assessment can use the same model or separate ones.

| Configure in | Settings |
| --- | --- |
| Brain server · Chat | Provider's full endpoint ending in `/chat/completions`, API key and chat model ID. |
| Brain server · Automatic memory (optional) | Assessment provider's base URL, e.g. `https://example.org/v1`, API key and model ID. The model must support non-streaming JSON output. |
| Any compatible frontend (e.g., a custom frontend, Kelivo, or Aru) | Your Brain base URL ending in `/v1` and the token assigned to this client. Provider keys stay on the server. |

<details>
<summary>Configuration, cross-client access and data handling</summary>

- **Profiles:** assign each client a distinct `token` and `source` in `BRAIN_PORTS`. Use the same `profile` for clients sharing a memory store. Keep different users on separate profiles.
- **Chat:** configure `BRAIN_UPSTREAM`, `BRAIN_PROVIDER_TOKEN` and `BRAIN_CHAT_MODEL`. Select Chat Completions in the client and turn off the Responses API.
- **Automatic memory:** configure `BRAIN_MEMORY_BASE_URL`, `BRAIN_MEMORY_API_KEY`, `BRAIN_MEMORY_MODEL` and `BRAIN_AUTO=1`. Optionally set per-profile priorities with `BRAIN_MEMORY_LENSES`.
- **Short-term handoff:** `BRAIN_SHARE_RECENT=1` shares the end of the previous successful turn within the same profile for up to 15 minutes. This context disappears on restart and is separate from long-term memory.
- **Run the server:** execute `node runtime/brain.mjs serve` from the repository root. By default it listens only on `127.0.0.1:7412`. Access from another device requires a separately secured HTTPS endpoint.
- **Data handling:** records are stored as plain text on the host. The chat provider receives the current request and recalled context. With automatic memory enabled, the assessment provider also receives selected user text and optional perspective information. Providers may charge separately for these calls.

[Full configuration, Kelivo setup and limitations (Chinese)](docs/brain-2.md)

</details>

## Local demo

Install [Node.js 20 or later](https://nodejs.org/), [download and extract the project](https://github.com/Gavriel-lab/everthread/archive/refs/heads/main.zip), then run this command from the repository root:

```bash
node runtime/brain.mjs demo --open
```

The demo simulates three clients on one machine. It supports manual entry, cross-client retrieval, corrections and recall of dormant records. It uses no API key, makes no model calls and does not run automatic assessment. If the browser does not open, visit the local address printed in the terminal. Demo records persist separately in plain text. Use fictional data. Press `Ctrl+C` to stop the service.

## Documentation and contributions

[Brain 2.0 guide (Chinese)](docs/brain-2.md) · [Storage and processing (Chinese)](docs/runtime-storage-flow.zh-CN.md) · [Legacy v0.3 runtime](docs/brain-runtime-v0.3.en.md) · [v0.2 importer (Chinese)](docs/starter-kit-v0.2.zh-CN.md)

[Open an issue](https://github.com/Gavriel-lab/everthread/issues/new) for bugs or suggestions, or [submit a pull request](https://github.com/Gavriel-lab/everthread/compare) with changes. Do not post private conversations, memory files or credentials. See the [contribution guide](CONTRIBUTING.md).

**Commercial use requires express prior written permission from the relevant rights holders.** Noncommercial use, modification and sharing are subject to the [license](LICENSE). [Earlier MIT grants](NOTICE) remain in effect.

<sub>Animation adapted from the Brain portfolio demo. Atlas geometry: OpenNeuro ds006128 v1.0.11 (CC0), via StarKnightt/brain-explorer.</sub>
