# Architecture

This document explains how Do Nothing is structured and how a prompt becomes real browser actions.

## System Components

```mermaid
flowchart TB
    subgraph Chrome Extension
        UI[Sidepanel UI<br/>React]
        BG[Background Service Worker<br/>Orchestrator]
        CS[Content Script<br/>DOM Engine]
        ST[(chrome.storage.local)]
    end

    LLM[Gemini API]
    PAGE[Active Web Page DOM]

    UI <--> BG
    BG <--> LLM
    BG <--> CS
    CS <--> PAGE
    BG <--> ST
```

## Runtime Request Lifecycle

```mermaid
sequenceDiagram
    participant User
    participant Sidepanel
    participant Background
    participant Gemini
    participant ContentScript
    participant Page

    User->>Sidepanel: Enter prompt
    Sidepanel->>Background: CHAT_MESSAGE
    Background->>Background: browser tab/navigation control
    Background->>ContentScript: dom_snapshot + dom_state
    ContentScript->>Page: Read accessibility-relevant DOM
    ContentScript-->>Background: ARIA snapshot + state
    Background->>Gemini: System prompt + user message + ARIA snapshot
    Gemini-->>Background: function calls (browser_* / dom_* / save_memory)
    loop Tool execution loop
        Background->>ContentScript: EXECUTE_DOM_ACTION
        ContentScript->>Page: Perform action
        ContentScript-->>Background: Result
        Background->>Gemini: functionResponse
        Gemini-->>Background: more calls or final text
    end
    Background-->>Sidepanel: CHAT_UPDATE + PIPELINE_STEP + TOOL_*
    Sidepanel-->>User: Streamed progress + final answer
```

## Core Modules

- `src/background/index.ts`
  - Main message router and orchestration loop.
  - Sends pipeline/tool updates to sidepanel.
  - Starts from the active tab, then maintains a mutable target tab across switches/navigation.

- `src/background/gemini.ts`
  - Agent loop with function-calling.
  - Browser-level tools for cross-tab work and navigation.
  - Adaptive round/tool-call budgets.
  - Loop-stopping safeguards for repeated no-progress actions.

- `src/content/index.ts`
  - Executes DOM tools.
  - Selector handling (`CSS`, `text:`, `XPath`) with fallback strategies.
  - Compact ARIA snapshot generation with stable element refs (`e12`, `e13`, ...).
  - Form filling, extraction, scrolling, clicking, typing.

- `src/background/context.ts`
  - Builds system prompt from identity + memory + page context + skills.

- `src/background/skills.ts`
  - Skill registry and inference logic.
  - URL matching + intent scoring.

- `src/background/session.ts`
  - Session/message state management with debounced persistence.

- `src/background/memory.ts`
  - Long-term memory + history summaries.
  - Optional consolidation through model-generated structured output.

## Agent Loop Details

```mermaid
flowchart TD
    A[Receive user prompt] --> B[Capture page ARIA snapshot/state]
    B --> C[Build prompt context<br/>memory + skills + ARIA tree]
    C --> D[Call Gemini]
    D --> E{Function calls returned?}
    E -- No --> Z[Finalize response]
    E -- Yes --> F[Execute each tool call]
    F --> G{Progress made?}
    G -- Yes --> H[Send tool results back to Gemini]
    G -- No --> I[Increment no-progress counters]
    I --> J{Safety threshold reached?}
    J -- No --> H
    J -- Yes --> K[Stop loop and force best-effort final answer]
    H --> D
    K --> Z
```

## Data & Persistence

```mermaid
flowchart LR
    UI[Sidepanel] --> BG[Background]
    BG --> S[(chrome.storage.local)]
    S --> BG
    BG --> UI

    BG -->|sessions| SS[SessionManager]
    BG -->|memory| MM[MemoryStore]
    BG -->|settings| GS[Gemini Settings]
```

Stored keys include:

- Sessions (`donothing_sessions`, `donothing_active_session`)
- Memory (`donothing_memory`)
- Settings (`donothing_settings`)

## Skill Architecture

- Skills are declarative objects in `skills.ts`.
- Each skill contributes:
  - domain matching (`matchUrls`)
  - intent examples (`examplePrompts`)
  - execution guidance (`systemPrompt`)
- Auto-skill selection uses URL filtering + message intent scoring.
- Manual skill selection is exposed through the sidepanel Skills tab.

See contribution flow for adding skills in [CONTRIBUTING.md](./CONTRIBUTING.md).

## Build & Packaging

```mermaid
flowchart LR
    SRC[src/* TypeScript + React] --> WEBPACK[Webpack Build]
    WEBPACK --> DIST[dist/* extension bundle]
    DIST --> CHROME[Load unpacked in Chrome]
```

## Reliability Strategies

- Content script reinjection when message channel is missing.
- DOM hash/state checks to detect no-change loops.
- Skill-specific DOM policies (e.g., deferred snapshot mode).
- Hard stop conditions with best-effort finalization.

## Extension Points

- Add new skills (`skills.ts` + optional icon mapping).
- Improve selector heuristics in content script.
- Expand tool set in Gemini function declarations.
- Add telemetry/debug views in sidepanel.

---

## Support & Community

- Buy me a coffee: [☕ buymeacoffee.com/bhuvan_ade](https://buymeacoffee.com/bhuvan_ade)
- Star this repo: [⭐ github.com/BhuvanAde/do-nothing](https://github.com/BhuvanAde/do-nothing)
