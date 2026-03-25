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

// Browser + DOM action function declarations
const DOM_FUNCTIONS: FunctionDeclaration[] = [
    {
        name: 'browser_list_tabs',
        description: 'List open tabs so you can work across tabs before switching or comparing pages.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                currentWindowOnly: { type: SchemaType.BOOLEAN, description: 'List only tabs in the current window (default true)' },
                limit: { type: SchemaType.NUMBER, description: 'Max tabs to return (default 12)' },
            },
        },
    },
    {
        name: 'browser_switch_tab',
        description: 'Switch the working context to another tab by exact tabId or fuzzy title/URL match.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                tabId: { type: SchemaType.NUMBER, description: 'Exact tab id from browser_list_tabs' },
                match: { type: SchemaType.STRING, description: 'Fuzzy title or URL match when tabId is unknown' },
            },
        },
    },
    {
        name: 'browser_open_tab',
        description: 'Open a URL in a new tab and optionally make it active.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                url: { type: SchemaType.STRING, description: 'Absolute URL to open' },
                active: { type: SchemaType.BOOLEAN, description: 'Whether to activate and target the new tab (default true)' },
            },
            required: ['url'],
        },
    },
    {
        name: 'browser_close_tab',
        description: 'Close a tab by exact tabId or fuzzy title/URL match.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                tabId: { type: SchemaType.NUMBER, description: 'Exact tab id to close' },
                match: { type: SchemaType.STRING, description: 'Fuzzy title or URL match when tabId is unknown' },
            },
        },
    },
    {
        name: 'browser_navigate',
        description: 'Navigate the current target tab to a URL.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                url: { type: SchemaType.STRING, description: 'Absolute URL to navigate to' },
            },
            required: ['url'],
        },
    },
    {
        name: 'browser_go_back',
        description: 'Go back in the current target tab history.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {},
        },
    },
    {
        name: 'browser_go_forward',
        description: 'Go forward in the current target tab history.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {},
        },
    },
    {
        name: 'browser_reload',
        description: 'Reload the current target tab and refresh its ARIA snapshot.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {},
        },
    },
    {
        name: 'dom_click',
        description: 'Click an element on the page. Prefer ARIA snapshot refs like "e12"; selectors are fallback.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'ARIA snapshot ref like "e12", CSS selector, XPath, or "text:Button Text"' },
            },
            required: ['selector'],
        },
    },
    {
        name: 'dom_type',
        description: 'Type text into an input, textarea, or contenteditable element. Prefer ARIA refs; optional pressEnter submits searches/composers.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'ARIA snapshot ref or selector for the input' },
                text: { type: SchemaType.STRING, description: 'Text to type' },
                clearFirst: { type: SchemaType.BOOLEAN, description: 'Clear existing text first' },
                pressEnter: { type: SchemaType.BOOLEAN, description: 'Press Enter after typing (useful for search submit)' },
                submit: { type: SchemaType.BOOLEAN, description: 'Alias for pressEnter' },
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
        description: 'Extract text from an ARIA ref or elements matching a selector.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'ARIA snapshot ref or selector' },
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
                containerSelector: { type: SchemaType.STRING, description: 'ARIA snapshot ref or selector for item container' },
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
        description: 'Wait for an element to appear. Accepts an ARIA ref or selector.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'ARIA snapshot ref or selector' },
                timeout: { type: SchemaType.NUMBER, description: 'Max wait ms (default 5000)' },
            },
            required: ['selector'],
        },
    },
    {
        name: 'dom_fill_form',
        description: 'Fill visible form fields/questions using provided profile answers and smart label matching.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                profile: {
                    type: SchemaType.STRING,
                    description: 'JSON object string of profile key-values like name/email/phone/location/experience/salary/workAuth/etc.',
                },
                fieldAnswers: {
                    type: SchemaType.ARRAY,
                    items: {
                        type: SchemaType.OBJECT,
                        properties: {
                            label: { type: SchemaType.STRING, description: 'Label/question text to match' },
                            selector: { type: SchemaType.STRING, description: 'Exact ARIA ref or selector override' },
                            value: { type: SchemaType.STRING, description: 'Answer value' },
                        },
                    },
                    description: 'Explicit question-answer mapping',
                },
                requiredOnly: { type: SchemaType.BOOLEAN, description: 'Fill only required fields (default true)' },
                autoAnswerUnknown: { type: SchemaType.BOOLEAN, description: 'Autofill unknown required questions with defaults' },
            },
        },
    },
    {
        name: 'dom_highlight',
        description: 'Highlight an element visually.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                selector: { type: SchemaType.STRING, description: 'ARIA snapshot ref or selector' },
                color: { type: SchemaType.STRING, description: 'Highlight color' },
            },
            required: ['selector'],
        },
    },
    {
        name: 'dom_snapshot',
        description: 'Get a fresh ARIA snapshot of the current page. Use sparingly (expensive); prefer this after major page changes.',
        parameters: {
            type: SchemaType.OBJECT,
            properties: {
                maxDepth: { type: SchemaType.NUMBER, description: 'ARIA tree depth (default 6)' },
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

export type AgentActionCallback = (action: string, args: Record<string, any>) => Promise<string>;

export interface AgentCallbacks {
    onText: (fullText: string) => void;
    onToolCall: (name: string, args: Record<string, any>) => void;
    onToolResult: (name: string, result: string) => void;
    onStep: (step: string, status: 'start' | 'done' | 'error', detail?: string) => void;
}

interface ExecutedAction {
    round: number;
    name: string;
    args: Record<string, any>;
    result: string;
}

function mergeStreamChunk(current: string, chunk: string): string {
    if (!chunk) return current;
    if (!current) return chunk;
    if (chunk.startsWith(current)) return chunk;
    if (current.endsWith(chunk)) return current;

    const maxOverlap = Math.min(current.length, chunk.length);
    for (let i = maxOverlap; i > 0; i--) {
        if (current.slice(-i) === chunk.slice(0, i)) {
            return current + chunk.slice(i);
        }
    }
    return current + chunk;
}

function appendRoundText(existing: string, addition: string): string {
    const trimmed = addition.trim();
    if (!trimmed) return existing;
    return existing ? `${existing}\n\n${trimmed}` : trimmed;
}

function extractResponseParts(response: any): { functionCalls: FunctionCallPart[]; text: string } {
    const candidate = response?.candidates?.[0];
    if (!candidate?.content?.parts) {
        return { functionCalls: [], text: '' };
    }

    const functionCalls: FunctionCallPart[] = [];
    const textParts: string[] = [];

    for (const part of candidate.content.parts as Part[]) {
        if ('functionCall' in part && part.functionCall) {
            functionCalls.push(part as FunctionCallPart);
        }
        if ('text' in part && part.text) {
            textParts.push(part.text);
        }
    }

    return { functionCalls, text: textParts.join('').trim() };
}

function truncate(text: string, maxLen = 500): string {
    if (text.length <= maxLen) return text;
    return `${text.slice(0, maxLen)}...`;
}

function safeStringify(value: unknown): string {
    try {
        return JSON.stringify(value);
    } catch {
        return String(value);
    }
}

function isFunctionOrderError(err: unknown): boolean {
    const msg = err instanceof Error ? err.message : String(err);
    return msg.toLowerCase().includes('function response turn comes immediately after a function call turn');
}

async function forceFinalAnswer(
    genAI: GoogleGenerativeAI,
    modelName: string,
    systemPrompt: string,
    userQuery: string,
    accumulatedText: string,
    actions: ExecutedAction[],
): Promise<string> {
    const summaryModel = genAI.getGenerativeModel({
        model: modelName,
        toolConfig: {
            functionCallingConfig: { mode: FunctionCallingMode.NONE },
        },
        systemInstruction: `${systemPrompt}

You must now provide a FINAL answer with NO tool calls. Return the best possible answer using available evidence.`,
    });

    const recentActions = actions
        .slice(-20)
        .map((a, i) => `${i + 1}. [round ${a.round}] ${a.name}(${truncate(safeStringify(a.args), 200)}) -> ${truncate(a.result, 300)}`)
        .join('\n');

    const prompt = [
        'Tool-call loop limit was reached. Produce a best-effort final response now.',
        `User request: ${userQuery}`,
        accumulatedText ? `Draft response so far:\n${accumulatedText}` : 'Draft response so far: (none)',
        recentActions ? `Recent action log:\n${recentActions}` : 'Recent action log: (none)',
        'Output format:',
        '1) Synopsis (what was done/found)',
        '2) Direct answer to the user request',
        '3) If blocked, one concise reason',
    ].join('\n\n');

    const result = await summaryModel.generateContent(prompt);
    return result.response.text().trim();
}

interface TaskProfile {
    isSimple: boolean;
    maxRounds: number;
    maxToolCalls: number;
}

function hasBulkIntent(query: string): boolean {
    const text = (query || '').toLowerCase();
    const bulkPatterns = [
        /\ball\b/,
        /\bevery\b/,
        /\beach\b/,
        /\bmultiple\b/,
        /\bbatch\b/,
        /\bmany\b/,
        /\bpeople\b/,
        /\bprofiles\b/,
        /\bnetwork\b/,
        /\blist\b/,
        /\brequests\b/,
        /\bconnections\b/,
        /\bfirst\s+\d+\b/,
        /\b\d+\b/,
    ];
    return bulkPatterns.some((r) => r.test(text));
}

function inferTaskProfile(query: string): TaskProfile {
    const text = (query || '').toLowerCase();
    const wordCount = text.split(/\s+/).filter(Boolean).length;

    const complexPatterns = [
        /\ball\b/,
        /\bevery\b/,
        /\beach\b/,
        /\buntil\b/,
        /\brepeat\b/,
        /\bscroll\b/,
        /\bbatch\b/,
        /\bmultiple\b/,
        /\bfirst\s+\d+\b/,
        /\b\d+\b/,
        /\band then\b/,
        /\bthen\b/,
    ];

    const mediumPatterns = [
        /\bextract\b/,
        /\bfind\b/,
        /\blist\b/,
        /\bsummarize\b/,
        /\bapply\b/,
    ];

    const socialAutomationPatterns = [
        /\bconnect\b/,
        /\bconnection\b/,
        /\binvite\b/,
        /\bfollow\b/,
        /\bmessage\b/,
        /\blinkedin\b/,
    ];

    const complexHits = complexPatterns.filter((r) => r.test(text)).length;
    const mediumHits = mediumPatterns.filter((r) => r.test(text)).length;
    const socialHits = socialAutomationPatterns.filter((r) => r.test(text)).length;
    const bulkIntent = hasBulkIntent(text);

    if (socialHits > 0 && bulkIntent) {
        return { isSimple: false, maxRounds: 35, maxToolCalls: 120 };
    }
    if (socialHits > 0) {
        return { isSimple: false, maxRounds: 22, maxToolCalls: 60 };
    }

    if (complexHits >= 2 || wordCount > 18) {
        return { isSimple: false, maxRounds: 35, maxToolCalls: 90 };
    }
    if (complexHits === 1 || mediumHits >= 2 || wordCount > 10) {
        return { isSimple: false, maxRounds: 22, maxToolCalls: 40 };
    }
    return { isSimple: true, maxRounds: 14, maxToolCalls: 25 };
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
    rawUserQuery: string,
    history: Array<{ role: string; content: string }>,
    executeAction: AgentActionCallback,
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

    const sendTurn = async (
        request: string | Part[],
        currentAccumulatedText: string,
        options?: { allowStream?: boolean },
    ): Promise<{ response: any; streamedText: string }> => {
        const allowStream = options?.allowStream !== false;
        if (allowStream) {
            try {
            const streamResult = await chat.sendMessageStream(request);
            let streamedText = '';
            const baseText = currentAccumulatedText ? `${currentAccumulatedText}\n\n` : '';

            for await (const chunk of streamResult.stream) {
                let chunkText = '';
                try {
                    chunkText = chunk.text();
                } catch {
                    chunkText = '';
                }
                if (!chunkText) continue;

                streamedText = mergeStreamChunk(streamedText, chunkText);
                const roundPreview = streamedText.trim();
                if (roundPreview) callbacks.onText(baseText + roundPreview);
            }

            const response = await streamResult.response;
            return { response, streamedText: streamedText.trim() };
            } catch (err) {
                console.warn('[DoNothing] Streaming unavailable, falling back to non-streaming sendMessage()', err);
                const fallback = await chat.sendMessage(request);
                return { response: fallback.response, streamedText: '' };
            }
        }
        const nonStream = await chat.sendMessage(request);
        return { response: nonStream.response, streamedText: '' };
    };

    // Non-streaming first turn is more reliable for tool-calling session ordering.
    let firstTurn = await sendTurn(userMessage, '', { allowStream: false });
    let response = firstTurn.response;
    let streamedRoundText = firstTurn.streamedText;
    let accumulatedText = '';
    let round = 0;
    const taskProfile = inferTaskProfile(rawUserQuery || userMessage);
    const bulkIntentTask = hasBulkIntent(rawUserQuery || userMessage);
    const maxRounds = taskProfile.maxRounds;
    const maxToolCalls = taskProfile.maxToolCalls;
    const repeatedActionLoopLimitBase = taskProfile.isSimple ? 6 : 10;
    const repeatedNoChangeLimitBase = taskProfile.isSimple ? 3 : 5;
    const repeatedActionLoopLimitBonus = bulkIntentTask ? 8 : 0;
    const repeatedNoChangeLimitBonus = bulkIntentTask ? 4 : 0;
    let consecutiveErrors = 0;
    const maxConsecutiveErrors = bulkIntentTask ? 10 : 6;
    let successfulToolCalls = 0;
    const actionLog: ExecutedAction[] = [];
    let repeatedNoChangeCount = 0;
    let lastNoChangeSignature = '';
    let repeatedCallCount = 0;
    let lastCallSignature = '';
    let stopAndFinalize = false;
    let stopReason = '';
    let suppressStopWarning = false;
    let noExecutionProgressRounds = 0;

    callbacks.onStep('llm', 'done', `Adaptive budget: ${maxRounds} rounds / ${maxToolCalls} actions`);

    // Step 3-5: Agent loop — execute function calls until we get a text response
    while (round < maxRounds) {
        round++;

        const parsed = extractResponseParts(response);

        if (!response?.candidates?.[0]?.content?.parts) {
            const reason = response?.candidates?.[0]?.finishReason || 'unknown';
            console.warn(`[DoNothing] No parts in response, reason: ${reason}`);
            break;
        }

        // If there's text, append and send to the UI
        const thisRoundText = streamedRoundText || parsed.text;
        if (thisRoundText) {
            accumulatedText = appendRoundText(accumulatedText, thisRoundText);
            callbacks.onText(accumulatedText);
        }

        callbacks.onStep('llm', 'done',
            parsed.functionCalls.length > 0
                ? `${parsed.functionCalls.length} action(s) to execute`
                : 'Response ready'
        );

        // No function calls = we're done
        if (parsed.functionCalls.length === 0) {
            break;
        }

        // Too many consecutive errors = bail out
        if (consecutiveErrors >= maxConsecutiveErrors) {
            if (successfulToolCalls > 0) {
                callbacks.onStep('error', 'error', `Transient tool errors (${consecutiveErrors}); continuing with recovery`);
                consecutiveErrors = 0;
            } else {
                stopAndFinalize = true;
                stopReason = `Could not execute actions after ${maxConsecutiveErrors} consecutive failures`;
                callbacks.onStep('error', 'error', stopReason);
                break;
            }
        }

        // Execute function calls and collect responses
        const functionResponses: FunctionResponsePart[] = [];
        let roundActionSuccessCount = 0;
        let roundActionFailureCount = 0;

        for (let i = 0; i < parsed.functionCalls.length; i++) {
            const fc = parsed.functionCalls[i].functionCall;
            const name = fc.name;
            const args = (fc.args || {}) as Record<string, any>;
            const label = name.replace(/^(dom_|browser_)/, '').replace(/_/g, ' ');

            callbacks.onToolCall(name, args);
            callbacks.onStep('action', 'start', `${label} (${i + 1}/${parsed.functionCalls.length})`);

            let actionResult: string;
            try {
                if (name === 'save_memory') {
                    const { memoryStore } = await import('./memory');
                    const fact = args.fact as string;
                    const current = memoryStore.getLongTerm();
                    await memoryStore.setLongTerm(current ? `${current}\n- ${fact}` : `- ${fact}`);
                    actionResult = `Saved to memory: "${fact}"`;
                } else {
                    actionResult = await executeAction(name, args);
                    if (settings.actionDelay > 0) {
                        await new Promise(r => setTimeout(r, settings.actionDelay));
                    }
                }
                callbacks.onStep('action', 'done', actionResult.slice(0, 100));
                consecutiveErrors = 0; // Reset on success
                successfulToolCalls++;
            } catch (err) {
                actionResult = `Error: ${err instanceof Error ? err.message : String(err)}`;
                callbacks.onStep('action', 'error', actionResult.slice(0, 100));
                consecutiveErrors++;
            }

            const noDomProgress = /\[DOM changed:\s*no\]/i.test(actionResult);
            const actionSignature = `${name}:${safeStringify(args)}`;
            const isActionFailure = /^Error:/i.test(actionResult)
                || /Element not found:/i.test(actionResult)
                || /Timeout waiting for element/i.test(actionResult)
                || /Element found but disabled/i.test(actionResult)
                || /Unknown action:/i.test(actionResult);
            const optimisticProgress = /^Clicked:/i.test(actionResult)
                || /^Typed /i.test(actionResult)
                || /^Form fill completed:/i.test(actionResult);
            const repeatedActionLoopLimit = name === 'dom_click'
                ? repeatedActionLoopLimitBase + 4 + repeatedActionLoopLimitBonus
                : repeatedActionLoopLimitBase + repeatedActionLoopLimitBonus;
            const repeatedNoChangeLimit = name === 'dom_click'
                ? repeatedNoChangeLimitBase + 3 + repeatedNoChangeLimitBonus
                : repeatedNoChangeLimitBase + repeatedNoChangeLimitBonus;

            const shouldCountRepeatedCall = actionSignature === lastCallSignature && (isActionFailure || (noDomProgress && !optimisticProgress));
            if (shouldCountRepeatedCall) {
                repeatedCallCount++;
            } else {
                repeatedCallCount = 1;
                lastCallSignature = actionSignature;
            }
            if (repeatedCallCount >= repeatedActionLoopLimit) {
                stopAndFinalize = true;
                stopReason = `Stopped repeated action loop: ${name}`;
                callbacks.onStep('error', 'error', `Stopped repeated action loop: ${name}`);
                break;
            }

            if (noDomProgress && !optimisticProgress) {
                if (actionSignature === lastNoChangeSignature) {
                    repeatedNoChangeCount++;
                } else {
                    repeatedNoChangeCount = 1;
                    lastNoChangeSignature = actionSignature;
                }

                if (repeatedNoChangeCount >= repeatedNoChangeLimit) {
                    stopAndFinalize = true;
                    stopReason = `Stopped repeated no-op action: ${name}`;
                    callbacks.onStep('error', 'error', `Stopped repeated no-op action: ${name}`);
                    break;
                }
            } else {
                repeatedNoChangeCount = 0;
                lastNoChangeSignature = '';
            }

            if (isActionFailure) {
                roundActionFailureCount++;
            } else {
                roundActionSuccessCount++;
            }

            actionLog.push({
                round,
                name,
                args,
                result: truncate(actionResult, 700),
            });
            if (actionLog.length > 100) actionLog.shift();

            callbacks.onToolResult(name, actionResult);

            functionResponses.push({
                functionResponse: {
                    name,
                    response: { result: actionResult },
                },
            });

            if (actionLog.length >= maxToolCalls) {
                stopAndFinalize = true;
                stopReason = `Action budget reached (${maxToolCalls})`;
                callbacks.onStep('error', 'error', stopReason);
                break;
            }
        }

        const bulkIntent = hasBulkIntent(rawUserQuery || userMessage);
        const hadExecutionProgress = !!thisRoundText || roundActionSuccessCount > 0;
        if (hadExecutionProgress) {
            noExecutionProgressRounds = 0;
        } else {
            noExecutionProgressRounds++;
        }

        const maxNoProgressRounds = bulkIntent ? 8 : (taskProfile.isSimple ? 4 : 6);
        if (noExecutionProgressRounds >= maxNoProgressRounds) {
            stopAndFinalize = true;
            stopReason = 'No execution progress across multiple rounds';
            callbacks.onStep('error', 'error', stopReason);
        }

        if (stopAndFinalize) {
            break;
        }

        // Send function responses back to Gemini (ChatSession handles the format)
        callbacks.onStep('llm', 'start', `Round ${round + 1} — processing results...`);

        try {
            const nextTurn = await sendTurn(functionResponses as any as Part[], accumulatedText, { allowStream: false });
            response = nextTurn.response;
            streamedRoundText = nextTurn.streamedText;
        } catch (err) {
            if (isFunctionOrderError(err)) {
                stopAndFinalize = true;
                stopReason = '';
                suppressStopWarning = true;
                callbacks.onStep('error', 'error', 'Recovered from response sequencing issue; finalizing from completed actions');
                break;
            }
            throw err;
        }
    }

    // Extract final text if not already set across rounds
    if (!accumulatedText) {
        const parsed = extractResponseParts(response);
        if (parsed.text) {
            accumulatedText = appendRoundText(accumulatedText, parsed.text);
        }
    }

    const finalParsed = extractResponseParts(response);
    const shouldForceFinal =
        stopAndFinalize ||
        (round >= maxRounds && (finalParsed.functionCalls.length > 0 || !accumulatedText));

    if (shouldForceFinal) {
        const reasonLabel = stopReason || (suppressStopWarning ? 'Recovering response sequence' : `Reached ${maxRounds} rounds`);
        callbacks.onStep('llm', 'start', `${reasonLabel}. Forcing final synopsis...`);
        try {
            const forced = await forceFinalAnswer(
                genAI,
                settings.model,
                systemPrompt,
                rawUserQuery || userMessage,
                accumulatedText,
                actionLog
            );
            if (forced) {
                accumulatedText = appendRoundText(accumulatedText, forced);
            }
            callbacks.onStep('llm', 'done', 'Final synopsis ready');
        } catch (err) {
            console.warn('[DoNothing] Forced final synthesis failed:', err);
            if (!accumulatedText) {
                accumulatedText = `Reached max rounds (${maxRounds}). I could not complete all actions, but I also could not synthesize a final answer.`;
            }
            callbacks.onStep('llm', 'error', 'Final synopsis failed');
        }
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
