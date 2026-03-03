// Background service worker — main orchestrator
// Implements the 5-step agent loop:
// 1. Read DOM → 2. Understand intent → 3. Decide actions → 4. Execute → 5. Loop

import { memoryStore } from './memory';
import { sessionManager, type ChatMessage } from './session';
import { runAgent, getSettings, saveSettings, simpleGenerate, type GeminiSettings } from './gemini';
import { buildSystemPrompt, buildUserMessage, type PageContext } from './context';
import { SKILLS, getSkillsForUrl, getSkillById } from './skills';

// ─── Lifecycle ───────────────────────────────────────────────

chrome.runtime.onInstalled.addListener(() => {
    console.log('[DoNothing] Extension installed');
});

chrome.action.onClicked.addListener((tab) => {
    if (tab.id) chrome.sidePanel.open({ tabId: tab.id });
});

async function init() {
    await memoryStore.load();
    await sessionManager.load();
    console.log('[DoNothing] Initialized');
}
init();

let currentTaskAborted = false;

// ─── DOM Action Execution ────────────────────────────────────

async function executeDomAction(tabId: number, action: string, args: Record<string, any>): Promise<string> {
    if (currentTaskAborted) throw new Error('Task cancelled');

    // Ensure content script is loaded
    await ensureContentScript(tabId);

    try {
        const response = await chrome.tabs.sendMessage(tabId, {
            type: 'EXECUTE_DOM_ACTION',
            action,
            args,
        });
        return response?.result ?? 'Action completed (no data returned)';
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error(`[DoNothing] DOM "${action}" failed:`, msg);

        // Auto-inject and retry if content script disconnected
        if (msg.includes('Receiving end') || msg.includes('Could not establish')) {
            await injectContentScript(tabId);
            const retry = await chrome.tabs.sendMessage(tabId, {
                type: 'EXECUTE_DOM_ACTION',
                action,
                args,
            });
            return retry?.result ?? 'Action completed after re-injection';
        }
        throw new Error(msg);
    }
}

async function ensureContentScript(tabId: number): Promise<void> {
    try {
        const resp = await chrome.tabs.sendMessage(tabId, { type: 'PING' });
        if (resp?.alive) return;
    } catch {
        await injectContentScript(tabId);
    }
}

async function injectContentScript(tabId: number): Promise<void> {
    try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
        await new Promise(r => setTimeout(r, 300));
        console.log('[DoNothing] Content script injected');
    } catch (err) {
        console.error('[DoNothing] Injection failed:', err);
    }
}

// ─── Step 1: Read the fully rendered DOM ─────────────────────

async function readPage(tabId: number): Promise<PageContext | undefined> {
    const tab = await chrome.tabs.get(tabId);
    if (!tab?.url || !tab?.title) return undefined;

    let snapshot: string | undefined;

    try {
        await ensureContentScript(tabId);
        const resp = await chrome.tabs.sendMessage(tabId, {
            type: 'EXECUTE_DOM_ACTION',
            action: 'dom_snapshot',
            args: { maxDepth: 6 },
        });
        if (resp?.result) {
            snapshot = resp.result;
            console.log(`[DoNothing] DOM snapshot: ${snapshot!.length} chars`);
        }
    } catch (err) {
        console.warn('[DoNothing] Snapshot failed:', err);
    }

    return { url: tab.url, title: tab.title, snapshot };
}

// ─── Message Passing ─────────────────────────────────────────

function notifySidePanel(msg: unknown) {
    chrome.runtime.sendMessage(msg).catch(() => { });
}

chrome.runtime.onMessage.addListener((message: any, _sender, sendResponse) => {
    handleMessage(message)
        .then(sendResponse)
        .catch(err => {
            console.error('[DoNothing] Handler error:', err);
            sendResponse({ error: err.message });
        });
    return true;
});

// ─── Message Handler ─────────────────────────────────────────

async function handleMessage(message: any): Promise<unknown> {
    switch (message.type) {

        // ═══════════════════════════════════════════════════════
        // CORE: 5-step agent loop
        // ═══════════════════════════════════════════════════════
        case 'CHAT_MESSAGE': {
            currentTaskAborted = false;
            const session = sessionManager.getActive();

            // Pin task to the currently active tab right now
            const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (!activeTab?.id) {
                return { success: false, error: 'No active tab found to start task.' };
            }
            const targetTabId = activeTab.id;

            // STEP 1: Read DOM
            notifySidePanel({ type: 'PIPELINE_STEP', step: 'page', status: 'start', detail: 'Reading page DOM...' });
            const page = await readPage(targetTabId);
            if (page) {
                session.pageUrl = page.url;
                session.pageTitle = page.title;
            }
            notifySidePanel({
                type: 'PIPELINE_STEP',
                step: 'page',
                status: 'done',
                detail: page?.snapshot ? `DOM captured (${page.snapshot.length} chars)` : 'Page info only',
            });

            // Add user message to session
            const userMsg: ChatMessage = {
                id: message.userMessageId || `msg_${Date.now()}_u`,
                role: 'user',
                content: message.content,
                timestamp: new Date().toISOString(),
                status: 'complete',
            };
            sessionManager.addMessage(session.id, userMsg);

            // Create assistant message placeholder
            const aId = message.assistantMessageId || `msg_${Date.now() + 1}_a`;
            const assistantMsg: ChatMessage = {
                id: aId,
                role: 'assistant',
                content: '',
                timestamp: new Date().toISOString(),
                status: 'streaming',
                toolCalls: [],
            };
            sessionManager.addMessage(session.id, assistantMsg);

            notifySidePanel({
                type: 'CHAT_UPDATE',
                sessionId: session.id,
                messageId: aId,
                status: 'streaming',
                content: '',
            });

            try {
                // STEP 2: Build context (system prompt + user message with DOM)
                notifySidePanel({ type: 'PIPELINE_STEP', step: 'context', status: 'start', detail: 'Building context...' });

                let skillContext = '';
                if (message.skillId) {
                    const skill = getSkillById(message.skillId);
                    if (skill) skillContext = `\n\n[Active Skill: ${skill.name}]\n${skill.systemPrompt}`;
                }

                const systemPrompt = buildSystemPrompt(page);
                const userContent = buildUserMessage(message.content + skillContext, page);
                const history = sessionManager.getHistory(session.id).slice(0, -2); // Exclude current pair

                notifySidePanel({ type: 'PIPELINE_STEP', step: 'context', status: 'done', detail: `${history.length} prior messages${page?.snapshot ? ' + DOM' : ''}` });

                // STEPS 3-4-5: Gemini decides actions → execute → loop
                const response = await runAgent(
                    systemPrompt,
                    userContent,
                    message.content,
                    history,
                    (action, args) => executeDomAction(targetTabId, action, args),
                    {
                        onText: (text) => {
                            notifySidePanel({
                                type: 'CHAT_UPDATE',
                                sessionId: session.id,
                                messageId: aId,
                                status: 'streaming',
                                content: text,
                            });
                        },
                        onToolCall: (name, args) => {
                            notifySidePanel({
                                type: 'TOOL_CALL',
                                sessionId: session.id,
                                messageId: aId,
                                toolName: name,
                                toolArgs: args,
                                status: 'running',
                            });
                        },
                        onToolResult: (name, result) => {
                            notifySidePanel({
                                type: 'TOOL_RESULT',
                                sessionId: session.id,
                                messageId: aId,
                                toolName: name,
                                result: result.slice(0, 200),
                            });
                        },
                        onStep: (step, status, detail) => {
                            notifySidePanel({ type: 'PIPELINE_STEP', step, status, detail });
                        },
                    }
                );

                // Save final response
                sessionManager.updateMessage(session.id, aId, { content: response, status: 'complete' });
                await sessionManager.save();

                // Auto-consolidate memory
                const settings = await getSettings();
                if (settings.autoConsolidate && session.messages.length > 30) {
                    memoryStore.consolidate(
                        session.messages.map(m => ({ role: m.role, content: m.content, timestamp: m.timestamp })),
                        simpleGenerate
                    ).catch(console.error);
                }

                notifySidePanel({
                    type: 'CHAT_UPDATE',
                    sessionId: session.id,
                    messageId: aId,
                    status: 'complete',
                    content: response,
                });

                return { success: true, messageId: aId, content: response };

            } catch (err) {
                const errMsg = err instanceof Error ? err.message : 'Unknown error';
                console.error('[DoNothing] Agent error:', errMsg);

                sessionManager.updateMessage(session.id, aId, { content: `Error: ${errMsg}`, status: 'error' });
                await sessionManager.save();

                notifySidePanel({ type: 'CHAT_UPDATE', sessionId: session.id, messageId: aId, status: 'error', content: `Error: ${errMsg}` });
                notifySidePanel({ type: 'PIPELINE_STEP', step: 'error', status: 'error', detail: errMsg });

                return { success: false, error: errMsg };
            }
        }

        // ═══════════════════════════════════════════════════════
        // Session, Memory, Settings, Skills
        // ═══════════════════════════════════════════════════════
        case 'GET_SESSIONS': return { sessions: sessionManager.listSessions() };
        case 'GET_ACTIVE_SESSION': return { session: sessionManager.getActive() };
        case 'NEW_SESSION': return { session: await sessionManager.newSession() };
        case 'DELETE_SESSION': { await sessionManager.deleteSession(message.sessionId); return { success: true }; }

        case 'GET_MEMORY': return { longTerm: memoryStore.getLongTerm(), history: memoryStore.getHistory(), stats: memoryStore.getStats() };
        case 'UPDATE_MEMORY': { await memoryStore.setLongTerm(message.longTerm); return { success: true }; }
        case 'CLEAR_MEMORY': { await memoryStore.clearAll(); return { success: true }; }

        case 'GET_SETTINGS': return await getSettings();
        case 'SAVE_SETTINGS': return await saveSettings(message.settings);

        case 'GET_SKILLS': {
            const url = message.url || '';
            return {
                all: SKILLS.map(s => ({ id: s.id, name: s.name, description: s.description, icon: s.icon, category: s.category, examplePrompts: s.examplePrompts })),
                relevant: url ? getSkillsForUrl(url).map(s => s.id) : [],
            };
        }

        case 'CANCEL_TASK': { currentTaskAborted = true; return { success: true }; }

        default: return { error: 'Unknown message type' };
    }
}
