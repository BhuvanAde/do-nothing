// Background service worker — main entry point
// Routes messages between content script, side panel, and Gemini API

import { memoryStore } from './memory';
import { sessionManager, type ChatMessage } from './session';
import { chat, getSettings, saveSettings, simpleGenerate, type GeminiSettings } from './gemini';
import { buildMessages, type PageContext } from './context';
import { SKILLS, getSkillsForUrl, getSkillById } from './skills';

// Initialize on install
chrome.runtime.onInstalled.addListener(() => {
    console.log('Do Nothing extension installed');
});

// Open side panel on action click
chrome.action.onClicked.addListener((tab) => {
    if (tab.id) {
        chrome.sidePanel.open({ tabId: tab.id });
    }
});

// Initialize stores
async function init() {
    await memoryStore.load();
    await sessionManager.load();
    console.log('Do Nothing initialized');
}

init();

// Message types
type MessageType =
    | { type: 'CHAT_MESSAGE'; content: string; skillId?: string }
    | { type: 'GET_SESSIONS' }
    | { type: 'GET_ACTIVE_SESSION' }
    | { type: 'NEW_SESSION' }
    | { type: 'DELETE_SESSION'; sessionId: string }
    | { type: 'GET_MEMORY' }
    | { type: 'UPDATE_MEMORY'; longTerm: string }
    | { type: 'CLEAR_MEMORY' }
    | { type: 'GET_SETTINGS' }
    | { type: 'SAVE_SETTINGS'; settings: Partial<GeminiSettings> }
    | { type: 'GET_SKILLS'; url?: string }
    | { type: 'DOM_ACTION_RESULT'; requestId: string; result: string }
    | { type: 'CANCEL_TASK' };

// Track pending DOM actions
const pendingDomActions = new Map<string, (result: string) => void>();
let currentTaskAborted = false;

// Execute a DOM action on the active tab's content script
async function executeDomAction(
    action: string,
    args: Record<string, unknown>
): Promise<string> {
    if (currentTaskAborted) {
        throw new Error('Task was cancelled');
    }

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error('No active tab');

    const requestId = `dom_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

    return new Promise<string>((resolve, reject) => {
        const timeout = setTimeout(() => {
            pendingDomActions.delete(requestId);
            reject(new Error(`DOM action timed out: ${action}`));
        }, 30000);

        pendingDomActions.set(requestId, (result) => {
            clearTimeout(timeout);
            pendingDomActions.delete(requestId);
            resolve(result);
        });

        chrome.tabs.sendMessage(tab.id!, {
            type: 'EXECUTE_DOM_ACTION',
            requestId,
            action,
            args,
        }).catch(err => {
            clearTimeout(timeout);
            pendingDomActions.delete(requestId);
            reject(new Error(`Failed to send DOM action: ${err.message}`));
        });
    });
}

// Get current page context
async function getPageContext(): Promise<PageContext | undefined> {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || !tab?.title) return undefined;

    // Try to get DOM snapshot from content script
    let snapshot: string | undefined;
    try {
        if (tab.id) {
            const response = await chrome.tabs.sendMessage(tab.id, {
                type: 'EXECUTE_DOM_ACTION',
                requestId: `snapshot_${Date.now()}`,
                action: 'dom_snapshot',
                args: { maxDepth: 4 },
            });
            // Snapshot comes back via the pending actions mechanism
            // For initial context, we just use URL and title
        }
    } catch {
        // Content script may not be loaded yet
    }

    return {
        url: tab.url,
        title: tab.title,
        snapshot,
    };
}

// Broadcast message to side panel
function notifySidePanel(message: unknown) {
    chrome.runtime.sendMessage(message).catch(() => {
        // Side panel might not be open
    });
}

// Handle messages from side panel and content script
chrome.runtime.onMessage.addListener((message: MessageType & { type: string }, sender, sendResponse) => {
    // Handle DOM action results from content script
    if (message.type === 'DOM_ACTION_RESULT') {
        const msg = message as { type: string; requestId: string; result: string };
        const resolver = pendingDomActions.get(msg.requestId);
        if (resolver) {
            resolver(msg.result);
        }
        return;
    }

    // Handle async messages
    handleMessage(message).then(sendResponse).catch(err => {
        sendResponse({ error: err.message });
    });

    return true; // Keep channel open for async response
});

async function handleMessage(message: MessageType): Promise<unknown> {
    switch (message.type) {
        case 'CHAT_MESSAGE': {
            currentTaskAborted = false;
            const session = sessionManager.getActive();
            const pageContext = await getPageContext();

            // Update session with page info
            if (pageContext) {
                session.pageUrl = pageContext.url;
                session.pageTitle = pageContext.title;
            }

            // Add user message
            const userMsg: ChatMessage = {
                id: `msg_${Date.now()}_user`,
                role: 'user',
                content: message.content,
                timestamp: new Date().toISOString(),
                status: 'complete',
            };
            sessionManager.addMessage(session.id, userMsg);

            // Create assistant message placeholder
            const assistantMsgId = `msg_${Date.now()}_assistant`;
            const assistantMsg: ChatMessage = {
                id: assistantMsgId,
                role: 'assistant',
                content: '',
                timestamp: new Date().toISOString(),
                status: 'streaming',
                toolCalls: [],
            };
            sessionManager.addMessage(session.id, assistantMsg);

            // Notify side panel of streaming start
            notifySidePanel({
                type: 'CHAT_UPDATE',
                sessionId: session.id,
                messageId: assistantMsgId,
                status: 'streaming',
                content: '',
            });

            try {
                // Build context with skill if specified
                let skillContext = '';
                if (message.skillId) {
                    const skill = getSkillById(message.skillId);
                    if (skill) {
                        skillContext = `\n\n[Active Skill: ${skill.name}]\n${skill.systemPrompt}`;
                    }
                }

                const history = sessionManager.getHistory(session.id);
                const contextMessages = buildMessages(
                    history.slice(0, -1), // Exclude current message (already in history)
                    message.content + skillContext,
                    pageContext
                );

                const response = await chat(
                    contextMessages,
                    executeDomAction,
                    (chunk) => {
                        // Stream update
                        notifySidePanel({
                            type: 'CHAT_UPDATE',
                            sessionId: session.id,
                            messageId: assistantMsgId,
                            status: 'streaming',
                            content: chunk,
                        });
                    },
                    (toolName, toolArgs) => {
                        // Tool call update
                        notifySidePanel({
                            type: 'TOOL_CALL',
                            sessionId: session.id,
                            messageId: assistantMsgId,
                            toolName,
                            toolArgs,
                        });
                    }
                );

                // Update assistant message with final response
                sessionManager.updateMessage(session.id, assistantMsgId, {
                    content: response,
                    status: 'complete',
                });

                // Save session
                await sessionManager.save();

                // Consolidate memory if needed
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
                    messageId: assistantMsgId,
                    status: 'complete',
                    content: response,
                });

                return { success: true, messageId: assistantMsgId, content: response };
            } catch (err) {
                const errorMsg = err instanceof Error ? err.message : 'Unknown error';
                sessionManager.updateMessage(session.id, assistantMsgId, {
                    content: `Error: ${errorMsg}`,
                    status: 'error',
                });
                await sessionManager.save();

                notifySidePanel({
                    type: 'CHAT_UPDATE',
                    sessionId: session.id,
                    messageId: assistantMsgId,
                    status: 'error',
                    content: `Error: ${errorMsg}`,
                });

                return { success: false, error: errorMsg };
            }
        }

        case 'GET_SESSIONS':
            return { sessions: sessionManager.listSessions() };

        case 'GET_ACTIVE_SESSION':
            return { session: sessionManager.getActive() };

        case 'NEW_SESSION': {
            const newSession = await sessionManager.newSession();
            return { session: newSession };
        }

        case 'DELETE_SESSION':
            await sessionManager.deleteSession(message.sessionId);
            return { success: true };

        case 'GET_MEMORY':
            return {
                longTerm: memoryStore.getLongTerm(),
                history: memoryStore.getHistory(),
                stats: memoryStore.getStats(),
            };

        case 'UPDATE_MEMORY':
            await memoryStore.setLongTerm(message.longTerm);
            return { success: true };

        case 'CLEAR_MEMORY':
            await memoryStore.clearAll();
            return { success: true };

        case 'GET_SETTINGS':
            return await getSettings();

        case 'SAVE_SETTINGS':
            return await saveSettings(message.settings);

        case 'GET_SKILLS': {
            const url = message.url || '';
            return {
                all: SKILLS.map(s => ({ id: s.id, name: s.name, description: s.description, icon: s.icon, category: s.category, examplePrompts: s.examplePrompts })),
                relevant: url ? getSkillsForUrl(url).map(s => s.id) : [],
            };
        }

        case 'CANCEL_TASK':
            currentTaskAborted = true;
            return { success: true };

        default:
            return { error: 'Unknown message type' };
    }
}
