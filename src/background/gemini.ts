// Gemini API integration with function calling for DOM actions

import { GoogleGenerativeAI, type Content, type Part, type FunctionDeclaration, SchemaType } from '@google/generative-ai';

const SETTINGS_KEY = 'donothing_settings';

export interface GeminiSettings {
    apiKey: string;
    model: string;
    actionDelay: number;
    autoConsolidate: boolean;
}

const DEFAULT_SETTINGS: GeminiSettings = {
    apiKey: '',
    model: 'gemini-2.0-flash',
    actionDelay: 800,
    autoConsolidate: true,
};

export async function getSettings(): Promise<GeminiSettings> {
    const result = await chrome.storage.local.get(SETTINGS_KEY);
    return { ...DEFAULT_SETTINGS, ...(result[SETTINGS_KEY] || {}) };
}

export async function saveSettings(settings: Partial<GeminiSettings>): Promise<GeminiSettings> {
    const current = await getSettings();
    const updated = { ...current, ...settings };
    await chrome.storage.local.set({ [SETTINGS_KEY]: updated });
    return updated;
}

// DOM action function declarations for Gemini function calling
const DOM_FUNCTIONS: FunctionDeclaration[] = [
    {
        name: 'dom_click',
        description: 'Click an element on the page. Use CSS selector, XPath, or prefix with "text:" for text-based matching.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'CSS selector, XPath, or "text:Button Text" to find the element' },
            },
            required: ['selector'],
        },
    },
    {
        name: 'dom_type',
        description: 'Type text into an input field, textarea, or contenteditable element.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'CSS selector of the input element' },
                text: { type: SchemaType.STRING, description: 'Text to type into the element' },
                clearFirst: { type: SchemaType.BOOLEAN, description: 'Whether to clear existing text first (default: true)' },
            },
            required: ['selector', 'text'],
        },
    },
    {
        name: 'dom_scroll',
        description: 'Scroll the page in a direction.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                direction: { type: SchemaType.STRING, description: 'Scroll direction: "up", "down", "top", "bottom"' },
                amount: { type: SchemaType.NUMBER, description: 'Pixels to scroll (default: 500)' },
            },
            required: ['direction'],
        },
    },
    {
        name: 'dom_extract',
        description: 'Extract text content from elements matching a selector.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'CSS selector of elements to extract text from' },
                limit: { type: SchemaType.NUMBER, description: 'Maximum number of elements to extract (default: 20)' },
            },
            required: ['selector'],
        },
    },
    {
        name: 'dom_extract_list',
        description: 'Extract structured data from a list of elements.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                containerSelector: { type: SchemaType.STRING, description: 'CSS selector for the container holding list items' },
                fields: {
                    type: SchemaType.ARRAY,
                    items: {
                        type: SchemaType.OBJECT,
                        properties: {
                            name: { type: SchemaType.STRING, description: 'Field name' },
                            selector: { type: SchemaType.STRING, description: 'CSS selector relative to each item' },
                            attribute: { type: SchemaType.STRING, description: 'Extract attribute instead of text (e.g., "href", "src")' },
                        },
                        required: ['name', 'selector'],
                    },
                    description: 'Fields to extract from each list item',
                },
            },
            required: ['containerSelector', 'fields'],
        },
    },
    {
        name: 'dom_wait',
        description: 'Wait for an element to appear on the page.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'CSS selector to wait for' },
                timeout: { type: SchemaType.NUMBER, description: 'Maximum wait time in ms (default: 5000)' },
            },
            required: ['selector'],
        },
    },
    {
        name: 'dom_highlight',
        description: 'Highlight an element on the page with a colored border.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'CSS selector of the element to highlight' },
                color: { type: SchemaType.STRING, description: 'Highlight color (default: "#ff6b35")' },
            },
            required: ['selector'],
        },
    },
    {
        name: 'dom_snapshot',
        description: 'Get a simplified snapshot of the current page DOM.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                maxDepth: { type: SchemaType.NUMBER, description: 'Maximum depth of DOM tree to capture (default: 5)' },
                selector: { type: SchemaType.STRING, description: 'Optional: only snapshot a specific section' },
            },
        },
    },
    {
        name: 'save_memory',
        description: 'Save an important fact to long-term memory for future reference.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                fact: { type: SchemaType.STRING, description: 'The fact to remember (e.g., "User prefers dark mode", "User\'s name is John")' },
            },
            required: ['fact'],
        },
    },
];

export type DOMActionCallback = (
    action: string,
    args: Record<string, unknown>
) => Promise<string>;

export async function chat(
    messages: Array<{ role: string; content: string }>,
    onDomAction: DOMActionCallback,
    onStream?: (chunk: string) => void,
    onToolCall?: (name: string, args: Record<string, unknown>) => void,
): Promise<string> {
    const settings = await getSettings();
    if (!settings.apiKey) {
        throw new Error('Please set your Gemini API key in Settings');
    }

    const genAI = new GoogleGenerativeAI(settings.apiKey);
    const model = genAI.getGenerativeModel({
        model: settings.model,
        tools: [{ functionDeclarations: DOM_FUNCTIONS }],
    });

    // Convert to Gemini Content format
    const contents: Content[] = messages.map(msg => ({
        role: msg.role === 'assistant' ? 'model' : msg.role as 'user' | 'model',
        parts: [{ text: msg.content }] as Part[],
    }));

    let iteration = 0;
    const maxIterations = 30;
    let finalResponse = '';

    while (iteration < maxIterations) {
        iteration++;

        const result = await model.generateContent({ contents });
        const response = result.response;
        const candidate = response.candidates?.[0];

        if (!candidate?.content?.parts) {
            break;
        }

        // Check for function calls
        const functionCalls = candidate.content.parts.filter(
            (p): p is Part & { functionCall: { name: string; args: Record<string, unknown> } } =>
                'functionCall' in p && p.functionCall !== undefined
        );

        if (functionCalls.length > 0) {
            // Add assistant message with function calls
            contents.push({
                role: 'model',
                parts: candidate.content.parts,
            });

            // Execute each function call
            const functionResponses: Part[] = [];
            for (const fc of functionCalls) {
                const { name, args } = fc.functionCall;
                onToolCall?.(name, args);

                let actionResult: string;
                if (name === 'save_memory') {
                    // Handle memory saving directly
                    const { memoryStore } = await import('./memory');
                    const currentMemory = memoryStore.getLongTerm();
                    const fact = args.fact as string;
                    const newMemory = currentMemory
                        ? `${currentMemory}\n- ${fact}`
                        : `- ${fact}`;
                    await memoryStore.setLongTerm(newMemory);
                    actionResult = `Saved to memory: "${fact}"`;
                } else {
                    // Execute DOM action via content script
                    actionResult = await onDomAction(name, args);

                    // Add delay between actions for human-like behavior
                    if (settings.actionDelay > 0) {
                        await new Promise(r => setTimeout(r, settings.actionDelay));
                    }
                }

                functionResponses.push({
                    functionResponse: {
                        name,
                        response: { result: actionResult },
                    },
                } as unknown as Part);
            }

            // Add function responses
            contents.push({
                role: 'user',
                parts: functionResponses,
            });

            continue; // Loop again for more function calls or final response
        }

        // No function calls — extract text response
        const textParts = candidate.content.parts
            .filter((p): p is Part & { text: string } => 'text' in p && typeof p.text === 'string')
            .map(p => p.text);

        finalResponse = textParts.join('');
        if (onStream) onStream(finalResponse);
        break;
    }

    if (!finalResponse && iteration >= maxIterations) {
        finalResponse = `Reached maximum iterations (${maxIterations}). The task may be partially complete.`;
    }

    return finalResponse;
}

export async function simpleGenerate(prompt: string): Promise<string> {
    const settings = await getSettings();
    if (!settings.apiKey) throw new Error('No API key');

    const genAI = new GoogleGenerativeAI(settings.apiKey);
    const model = genAI.getGenerativeModel({ model: settings.model });
    const result = await model.generateContent(prompt);
    return result.response.text();
}
