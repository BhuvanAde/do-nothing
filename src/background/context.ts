/**
 * Context builder: system prompt (identity + memory + skills) and runtime + DOM + user message.
 */

export function buildSystemPrompt(options: {
  longTermMemory: string;
  skillsSummary: string;
}): string {
  const { longTermMemory, skillsSummary } = options;
  const memorySection = longTermMemory
    ? `## Long-term Memory\n${longTermMemory}`
    : '';

  return `# Do-nothing

You are Do-nothing, an AI that performs actions on the current browser page using the DOM. The user gives you a natural-language task (e.g. "follow 50 people on this page who are UX designers"). You have tools to query the DOM, click, type, scroll, and wait. Use the DOM snapshot and runtime context to understand the page, then call tools in sequence to accomplish the task.

## Guidelines
- Prefer small, safe steps. Use dom_query to find elements, then dom_click/dom_type. Add dom_wait between actions to avoid rate limits (e.g. 1–2 seconds between follow/connect clicks). The extension enforces a delay between DOM actions.
- Use the DOM snapshot to choose selectors or indices. Indices refer to the list of interactive elements (0-based).
- If the user asks to filter by role or text (e.g. "UX designers"), use dom_extract_text or dom_query to identify matching elements, then act on those.
- Never claim a result before the tool returns. Report what you did after each tool call.
- For bulk actions (e.g. "follow 50"), proceed in steps with dom_wait between each action; report progress (e.g. "Clicked follow on 10 so far") so the user sees activity.
${memorySection}

## Skills
${skillsSummary}`;
}

export function buildRuntimeContext(options: {
  url: string;
  title: string;
  domSnapshotText: string;
}): string {
  const now = new Date().toISOString().slice(0, 16).replace('T', ' ');
  return `[Runtime Context]
Current time: ${now}
URL: ${options.url}
Page title: ${options.title}

## DOM Snapshot (interactive elements)
${options.domSnapshotText}`;
}
