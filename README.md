# Do-nothing

A Chrome extension that uses AI to perform actions on any web page via the DOM. Give it a natural-language task (e.g. “Follow 50 people on this page who are UX designers”) and it will use the current page’s DOM to carry it out.

## Features

- **DOM-based execution**: Query, click, type, scroll, and wait on the current page.
- **Memory and context**: Long-term memory and history (consolidated via the LLM) so the assistant can remember preferences and past actions. Session history is used for multi-turn context.
- **Skills**: Use-case skills (LinkedIn outreach, Behance, hiring, job boards, generic DOM) that describe DOM patterns and workflows so the LLM can act correctly on each site.
- **Settings**: Choose **OpenAI** or **Google Gemini**, set your API key, and optionally override the model. Keys are stored locally and only sent to the selected provider.

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Build the extension**
   ```bash
   npm run build
   ```

3. **Load in Chrome**
   - Open `chrome://extensions/`
   - Enable “Developer mode”
   - Click “Load unpacked” and select the `extension` folder inside this repo

4. **Configure provider and API key**
   - Click the extension icon and open **Options** (or right-click the icon → Options)
   - Choose **Provider**: OpenAI (GPT-4o, etc.) or **Google Gemini**
   - Enter the API key for that provider (OpenAI: platform.openai.com; Gemini: aistudio.google.com)
   - Optionally set **Model** (e.g. `gpt-4o`, `gemini-2.0-flash`); leave blank to use the default
   - Click **Save**

## Use cases

- **LinkedIn**: Follow or connect with people on the current page; filter by job title (e.g. “UX designers”); message/InMail workflows.
- **LinkedIn hiring**: Job search, save jobs, apply, candidate search.
- **Behance**: Follow users, like projects, message; filter by role/description.
- **Job boards**: Apply, save jobs, add notes (Indeed, etc.).
- **Recruiting / ATS**: Application and outreach flows on recruiting sites.
- **Generic**: Any DOM task on any page (click, fill forms, scroll, extract text).

Example queries:

- “Follow 50 people on this page who are UX designers”
- “Click the Connect button on the first 10 profiles”
- “Fill the search box with ‘product designer’ and click Search”
- “Scroll down and like the first 5 projects”

## Architecture

- **Popup**: Query input and response/status display.
- **Options**: Provider (OpenAI / Gemini), model override, and API key (Chrome storage).
- **Background (service worker)**: Builds context (memory, history, skills, DOM snapshot), calls the LLM, dispatches DOM tool calls to the content script.
- **Content script**: Injects into the active tab; captures a DOM snapshot and runs DOM actions (query, click, type, scroll, wait) with rate limiting.

Memory is two-layer: long-term (a single blob) and an append-only history. When the session grows, the LLM is asked to consolidate recent turns into a short history entry and an updated long-term memory.

## Development

- `npm run build` – build the extension into the `extension` folder.
- Load the `extension` folder as an unpacked extension in Chrome. Rebuild and refresh the extension after code changes.

## License

MIT
