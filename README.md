# Do Nothing

AI-powered Chrome extension that can read pages, reason with Gemini, and execute real DOM actions (click, type, extract, scroll, fill forms, and more).

## Why This Exists

Most browser assistants stop at suggestions. Do Nothing executes actions directly on the current page through a controlled tool loop.

## What It Can Do

- Run browser automation from natural language prompts.
- Open, switch, close, and navigate across tabs inside the same agent loop.
- Feed Gemini a compact ARIA snapshot with stable element refs for lower-token DOM context.
- Auto-select domain-specific skills (for LinkedIn, jobs, extraction, summaries, etc.).
- Stream progress via pipeline steps and tool call states.
- Keep session history and long-term memory in local extension storage.
- Support voice typing in the sidepanel chat input.

## How It Works (High Level)

```mermaid
flowchart LR
    U[User Prompt in Sidepanel] --> BG[Background Service Worker]
    BG --> CTX[Context Builder<br/>+ Memory + Skills]
    CTX --> LLM[Gemini Model]
    LLM -->|Function Calls| BROWSER[Background Browser Controls]
    BROWSER --> DOM[Content Script DOM Engine]
    DOM -->|Action Results| LLM
    LLM -->|Final Text| BG
    BG --> UI[Sidepanel Updates<br/>chat, pipeline, tools]
```

Read deeper architecture docs in [ARCHITECTURE.md](./ARCHITECTURE.md).

## Built-In Skills

The registry lives in `src/background/skills.ts` and includes skills such as:

- LinkedIn Connect / Message / Follow / Comment
- X/Twitter Follow + X Growth Automation + X Relatable Commenter
- Job Applier
- Price Arbitrage + Shopping Assistant
- Meeting Scheduler
- Research Agent
- Bulk Email Personalizer
- Travel Planner
- Government Form Filler
- Inbox Cleanup Agent
- Multi-Site Data Scraper
- Dinner Ordering
- Startup Morning Routine
- Page Summarizer
- Data Extractor
- Form Filler
- Auto Scroller
- Email Drafter

Skills are matched by URL + intent score and can be explicitly selected from the Skills tab.

## Quick Start

### 1. Install dependencies

```bash
npm install
```

### 2. Build extension

```bash
npm run build
```

### 3. Load in Chrome

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked**
4. Select the `dist/` folder

### 4. Configure API key

1. Open extension sidepanel
2. Go to **Settings**
3. Add your Gemini API key
4. Save settings

## Usage Guide

### Chat panel

- Ask with direct intent: `Extract all job titles and company names from this page`.
- Use explicit constraints: `Apply only to remote React roles with Easy Apply`.
- If tasks are complex, split into smaller prompts.

### Skills panel

- Pick a specific skill when you need deterministic behavior.
- Use sample prompts from each skill card as templates.

### Memory panel

- Store durable facts you want future tasks to reuse.
- Keep memory concise and structured for better reuse.

### Voice typing

- Click the mic icon in chat input.
- Allow microphone permission when prompted.
- Speak in short phrases for cleaner transcripts.

## Use It Better (Practical Tips)

- Start with a dry run prompt: `Show me what you'd do first, then execute`.
- Prefer exact targets in prompts when possible; the agent now prefers ARIA refs from the snapshot when available.
- For bulk actions, define limits: `first 10`, `top 5`, `only visible`.
- For form tasks, provide profile data once in memory, then reuse.
- Tune `Action Delay` in Settings to reduce rate-limit or anti-bot triggers.

## Project Structure

```text
src/
  background/    Service worker, Gemini loop, skills, memory, session
  content/       DOM interaction engine injected into pages
  sidepanel/     React UI (chat, skills, memory, history, settings)
dist/            Webpack build output for unpacked extension loading
```

## Development

```bash
npm run dev     # watch mode
npm run build   # production build
npm run clean   # remove dist
```

## Security & Privacy Notes

- Memory and session data are stored in `chrome.storage.local`.
- API key is stored locally via extension settings.
- The extension executes browser-level tab/navigation actions from the background and DOM actions only on pages where content scripts run.

## Troubleshooting

- **No response / errors**: verify API key and selected model in Settings.
- **Action fails repeatedly**: ask for smaller scoped actions and clearer targets.
- **Voice typing not starting**: check browser microphone permissions for extensions.
- **Content script issues**: reload the extension and the relevant target tab.

## Contributing

Contributions are welcome, especially new day-to-day automation skills.

- Contribution guide: [CONTRIBUTING.md](./CONTRIBUTING.md)
- Architecture details: [ARCHITECTURE.md](./ARCHITECTURE.md)

---

## Support & Community

- Buy me a coffee: [☕ buymeacoffee.com/bhuvan_ade](https://buymeacoffee.com/bhuvan_ade)
- Star this repo: [⭐ github.com/BhuvanAde/do-nothing](https://github.com/BhuvanAde/do-nothing)
