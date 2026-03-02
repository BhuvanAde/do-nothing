// Context builder — assembles system prompt for Gemini
// Inspired by nanobot's ContextBuilder

import { memoryStore } from './memory';
import { buildSkillsContext, getSkillsForUrl, SKILLS, type Skill } from './skills';

const IDENTITY = `# Do Nothing 🚀

You are Do Nothing, an AI assistant that lives inside the user's Chrome browser. You can see and interact with any web page the user is viewing through DOM manipulation.

## Capabilities
- **See Pages**: You receive a snapshot of the current page's DOM structure
- **Click Elements**: Click buttons, links, checkboxes, etc.
- **Type Text**: Enter text into inputs, textareas, contenteditable elements
- **Scroll Pages**: Scroll up, down, or to specific elements
- **Extract Data**: Pull text, links, images, tables from pages
- **Wait**: Wait for elements to appear or pages to load
- **Highlight**: Visually highlight elements for the user

## Guidelines
- Always explain what you're about to do before doing it
- Report progress during multi-step tasks (e.g., "Connected with 3/20 people...")
- If an action fails, try an alternative approach before giving up
- Add human-like delays between actions to avoid detection
- Never perform destructive actions without confirming with the user first
- Remember user preferences and context from memory

## DOM Actions
When you need to interact with the page, use these function calls:
- \`dom_click(selector)\` — Click an element
- \`dom_type(selector, text)\` — Type text into an element
- \`dom_scroll(direction, amount)\` — Scroll the page
- \`dom_extract(selector)\` — Extract text from elements
- \`dom_extract_list(selector, fields)\` — Extract structured data
- \`dom_wait(selector, timeout)\` — Wait for an element
- \`dom_highlight(selector)\` — Highlight an element
- \`dom_snapshot()\` — Get current page DOM snapshot

Selectors can be CSS selectors, XPath, or natural language descriptions prefixed with "text:".`;

export interface PageContext {
    url: string;
    title: string;
    snapshot?: string;
}

export function buildSystemPrompt(pageContext?: PageContext): string {
    const parts: string[] = [IDENTITY];

    // Memory
    const memoryContext = memoryStore.getMemoryContext();
    if (memoryContext) {
        parts.push(`# Memory\n\n${memoryContext}`);
    }

    // Page context
    if (pageContext) {
        parts.push(`# Current Page\n- **URL**: ${pageContext.url}\n- **Title**: ${pageContext.title}`);

        // Add relevant skills
        const relevantSkills = getSkillsForUrl(pageContext.url);
        if (relevantSkills.length > 0) {
            const skillsContext = buildSkillsContext(relevantSkills);
            parts.push(`# Relevant Skills for This Page\n\n${skillsContext}`);
        }
    }

    // Skills overview
    const skillsSummary = SKILLS
        .map(s => `- **${s.name}** (${s.icon}): ${s.description}`)
        .join('\n');
    parts.push(`# Available Skills\n\n${skillsSummary}`);

    // Runtime context
    const now = new Date().toLocaleString();
    parts.push(`# Runtime\n- Current Time: ${now}\n- Platform: Chrome Extension`);

    return parts.join('\n\n---\n\n');
}

export function buildMessages(
    history: Array<{ role: string; content: string }>,
    currentMessage: string,
    pageContext?: PageContext
): Array<{ role: string; content: string }> {
    const systemPrompt = buildSystemPrompt(pageContext);

    const messages: Array<{ role: string; content: string }> = [
        { role: 'user', content: `[SYSTEM PROMPT]\n${systemPrompt}` },
        { role: 'model', content: 'Understood. I am Do Nothing, ready to help you interact with web pages. What would you like me to do?' },
    ];

    // Add history
    for (const msg of history) {
        messages.push({
            role: msg.role === 'assistant' ? 'model' : msg.role,
            content: msg.content,
        });
    }

    // Add page snapshot if available
    let userContent = currentMessage;
    if (pageContext?.snapshot) {
        userContent = `[Current Page DOM Snapshot]\n${pageContext.snapshot}\n\n[User Message]\n${currentMessage}`;
    }

    messages.push({ role: 'user', content: userContent });

    return messages;
}
