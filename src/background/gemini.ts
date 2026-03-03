// Gemini API — Agent loop with function calling via ChatSession
// Uses model.startChat() which handles function response format correctly

import {
    GoogleGenerativeAI,
    type Part,
    type FunctionDeclaration,
    type FunctionResponsePart,
    type FunctionCallPart,
    SchemaType,
    FunctionCallingMode,
} from '@google/generative-ai';

const SETTINGS_KEY = 'donothing_settings';

export interface GeminiSettings {
    apiKey: string;
    model: string;
    actionDelay: number;
    autoConsolidate: boolean;
}

const DEFAULT_SETTINGS: GeminiSettings = {
    apiKey: '',
    model: 'gemini-2.5-flash',
    actionDelay: 500,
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

// DOM action function declarations
const DOM_FUNCTIONS: FunctionDeclaration[] = [
    {
        name: 'dom_click',
        description: 'Click an element on the page. Use CSS selector, XPath, or prefix with "text:" for text-based matching.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'CSS selector, XPath, or "text:Button Text"' },
            },
            required: ['selector'],
        },
    },
    {
        name: 'dom_type',
        description: 'Type text into an input, textarea, or contenteditable element.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'CSS selector of the input' },
                text: { type: SchemaType.STRING, description: 'Text to type' },
                clearFirst: { type: SchemaType.BOOLEAN, description: 'Clear existing text first' },
            },
            required: ['selector', 'text'],
        },
    },
    {
        name: 'dom_scroll',
        description: 'Scroll the page.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                direction: { type: SchemaType.STRING, description: '"up", "down", "top", or "bottom"' },
                amount: { type: SchemaType.NUMBER, description: 'Pixels to scroll (default 500)' },
            },
            required: ['direction'],
        },
    },
    {
        name: 'dom_extract',
        description: 'Extract text from elements matching a selector.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'CSS selector' },
                limit: { type: SchemaType.NUMBER, description: 'Max elements (default 20)' },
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
                containerSelector: { type: SchemaType.STRING, description: 'CSS selector for item container' },
                fields: {
                    type: SchemaType.ARRAY,
                    items: {
                        type: SchemaType.OBJECT,
                        properties: {
                            name: { type: SchemaType.STRING, description: 'Field name' },
                            selector: { type: SchemaType.STRING, description: 'CSS selector within each item' },
                            attribute: { type: SchemaType.STRING, description: 'Attribute name (or text)' },
                        },
                        required: ['name', 'selector'],
                    },
                    description: 'Fields to extract per item',
                },
            },
            required: ['containerSelector', 'fields'],
        },
    },
    {
        name: 'dom_wait',
        description: 'Wait for an element to appear.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'CSS selector' },
                timeout: { type: SchemaType.NUMBER, description: 'Max wait ms (default 5000)' },
            },
            required: ['selector'],
        },
    },
    {
        name: 'dom_highlight',
        description: 'Highlight an element visually.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'CSS selector' },
                color: { type: SchemaType.STRING, description: 'Highlight color' },
            },
            required: ['selector'],
        },
    },
    {
        name: 'dom_snapshot',
        description: 'Get a fresh DOM snapshot of the current page.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                maxDepth: { type: SchemaType.NUMBER, description: 'DOM tree depth (default 6)' },
            },
        },
    },
    {
        name: 'save_memory',
        description: 'Save an important fact to long-term memory.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                fact: { type: SchemaType.STRING, description: 'Fact to save' },
            },
            required: ['fact'],
        },
    },
];

export type DOMActionCallback = (action: string, args: Record<string, any>) => Promise<string>;

export interface AgentCallbacks {
    onText: (fullText: string) => void;
    onToolCall: (name: string, args: Record<string, any>) => void;
    onToolResult: (name: string, result: string) => void;
    onStep: (step: string, status: 'start' | 'done' | 'error', detail?: string) => void;
}

/**
 * Core agent loop:
 * 1. Send user message (with DOM snapshot in context) to Gemini
 * 2. If Gemini responds with function calls → execute them
 * 3. Send function results back to Gemini
 * 4. Repeat until Gemini gives a text response (task complete)
 */
export async function runAgent(
    systemPrompt: string,
    userMessage: string,
    history: Array<{ role: string; content: string }>,
    executeDomAction: DOMActionCallback,
    callbacks: AgentCallbacks,
): Promise<string> {
    const settings = await getSettings();
    if (!settings.apiKey) {
        throw new Error('No API key. Go to Settings and add your Gemini API key.');
    }

    // Step 1: Initialize
    callbacks.onStep('init', 'start', 'Connecting to Gemini...');

    const genAI = new GoogleGenerativeAI(settings.apiKey);
    const model = genAI.getGenerativeModel({
        model: settings.model,
        tools: [{ functionDeclarations: DOM_FUNCTIONS }],
        toolConfig: {
            functionCallingConfig: { mode: FunctionCallingMode.AUTO },
        },
        systemInstruction: systemPrompt,
    });

    callbacks.onStep('init', 'done', `Model: ${settings.model}`);

    // Build chat history from prior messages
    const chatHistory = history.map(msg => ({
        role: msg.role === 'assistant' ? 'model' as const : 'user' as const,
        parts: [{ text: msg.content }] as Part[],
    }));

    // Step 2: Start chat session
    const chat = model.startChat({ history: chatHistory });

    callbacks.onStep('llm', 'start', 'Sending to Gemini...');

    let result = await chat.sendMessage(userMessage);
    let response = result.response;
    let accumulatedText = '';
    let round = 0;
    const maxRounds = 10;
    let consecutiveErrors = 0;
    const maxConsecutiveErrors = 3;

    // Step 3-5: Agent loop — execute function calls until we get a text response
    while (round < maxRounds) {
        round++;

        // Extract function calls from the response
        const candidate = response.candidates?.[0];
        if (!candidate?.content?.parts) {
            const reason = candidate?.finishReason || 'unknown';
            console.warn(`[DoNothing] No parts in response, reason: ${reason}`);
            break;
        }

        const functionCalls: FunctionCallPart[] = [];
        const textParts: string[] = [];

        for (const part of candidate.content.parts) {
            if ('functionCall' in part && part.functionCall) {
                functionCalls.push(part as FunctionCallPart);
            }
            if ('text' in part && part.text) {
                textParts.push(part.text);
            }
        }

        // If there's text, append and send to the UI
        if (textParts.length > 0) {
            const thisRoundText = textParts.join('').trim();
            if (thisRoundText) {
                accumulatedText += (accumulatedText ? '\n\n' : '') + thisRoundText;
                callbacks.onText(accumulatedText);
            }
        }

        callbacks.onStep('llm', 'done',
            functionCalls.length > 0
                ? `${functionCalls.length} action(s) to execute`
                : 'Response ready'
        );

        // No function calls = we're done
        if (functionCalls.length === 0) {
            break;
        }

        // Too many consecutive errors = bail out
        if (consecutiveErrors >= maxConsecutiveErrors) {
            const errMsg = `\n\n⚠️ Stopped after ${maxConsecutiveErrors} consecutive failed actions. The page structure may not support this task, or the selectors couldn't match. Try rephrasing or navigating to the correct page.`;
            accumulatedText = (accumulatedText || '') + errMsg;
            callbacks.onText(accumulatedText);
            callbacks.onStep('error', 'error', 'Too many failures');
            break;
        }

        // Execute function calls and collect responses
        const functionResponses: FunctionResponsePart[] = [];

        for (let i = 0; i < functionCalls.length; i++) {
            const fc = functionCalls[i].functionCall;
            const name = fc.name;
            const args = (fc.args || {}) as Record<string, any>;
            const label = name.replace('dom_', '').replace(/_/g, ' ');

            callbacks.onToolCall(name, args);
            callbacks.onStep('action', 'start', `${label} (${i + 1}/${functionCalls.length})`);

            let actionResult: string;
            try {
                if (name === 'save_memory') {
                    const { memoryStore } = await import('./memory');
                    const fact = args.fact as string;
                    const current = memoryStore.getLongTerm();
                    await memoryStore.setLongTerm(current ? `${current}\n- ${fact}` : `- ${fact}`);
                    actionResult = `Saved to memory: "${fact}"`;
                } else {
                    actionResult = await executeDomAction(name, args);
                    if (settings.actionDelay > 0) {
                        await new Promise(r => setTimeout(r, settings.actionDelay));
                    }
                }
                callbacks.onStep('action', 'done', actionResult.slice(0, 100));
                consecutiveErrors = 0; // Reset on success
            } catch (err) {
                actionResult = `Error: ${err instanceof Error ? err.message : String(err)}`;
                callbacks.onStep('action', 'error', actionResult.slice(0, 100));
                consecutiveErrors++;
            }

            callbacks.onToolResult(name, actionResult);

            functionResponses.push({
                functionResponse: {
                    name,
                    response: { result: actionResult },
                },
            });
        }

        // Send function responses back to Gemini (ChatSession handles the format)
        callbacks.onStep('llm', 'start', `Round ${round + 1} — processing results...`);

        result = await chat.sendMessage(functionResponses as any as Part[]);
        response = result.response;
    }

    // Extract final text if not already set across rounds
    if (!accumulatedText) {
        const candidate = response.candidates?.[0];
        if (candidate?.content?.parts) {
            accumulatedText = candidate.content.parts
                .filter((p: Part) => 'text' in p && p.text)
                .map((p: any) => p.text)
                .join('');
        }
    }

    if (!accumulatedText && round >= maxRounds) {
        accumulatedText = `Reached max rounds (${maxRounds}). Task may be incomplete.`;
    }

    if (!accumulatedText) {
        accumulatedText = 'I was unable to generate a response. Please try again.';
    }

    callbacks.onText(accumulatedText);
    callbacks.onStep('complete', 'done', 'Done');
    return accumulatedText;
}

export async function simpleGenerate(prompt: string): Promise<string> {
    const settings = await getSettings();
    if (!settings.apiKey) throw new Error('No API key');
    const genAI = new GoogleGenerativeAI(settings.apiKey);
    const model = genAI.getGenerativeModel({ model: settings.model });
    const result = await model.generateContent(prompt);
    return result.response.text();
}
