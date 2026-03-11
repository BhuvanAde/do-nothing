// Background service worker — main orchestrator
// Implements the 5-step agent loop:
// 1. Read page context → 2. Understand intent → 3. Decide actions → 4. Execute browser/DOM tools → 5. Loop

import { memoryStore } from './memory';
import { sessionManager, type ChatMessage } from './session';
import { runAgent, getSettings, saveSettings, simpleGenerate, type GeminiSettings } from './gemini';
import { buildSystemPrompt, buildUserMessage, type PageContext } from './context';
import { SKILLS, getSkillsForUrl, getSkillById, inferSkillForMessage, type Skill } from './skills';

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

interface DomStatePayload {
    hash: string;
    url: string;
    title: string;
    scrollY: number;
    scrollHeight: number;
    interactiveCount: number;
}

interface DomCacheEntry {
    state?: DomStatePayload;
    snapshot?: string;
}

const domCacheByTab = new Map<number, DomCacheEntry>();

interface DomTaskState {
    pendingDomChange: boolean;
    finalSnapshotCaptured: boolean;
}

interface AgentExecutionState {
    targetTabId: number;
}

type SnapshotStrategy = 'on-change' | 'final-only';

interface DomExecutionPolicy {
    snapshotStrategy: SnapshotStrategy;
    refreshMaxChars: number;
}

function getDomPolicyForSkill(skill?: Skill): DomExecutionPolicy {
    if (skill?.id === 'linkedin-connect' || skill?.id === 'linkedin-comment') {
        return {
            snapshotStrategy: 'final-only',
            refreshMaxChars: 1600,
        };
    }
    return {
        snapshotStrategy: 'on-change',
        refreshMaxChars: 2500,
    };
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function truncateText(value: string | undefined, maxLen = 80): string {
    const text = (value || '').replace(/\s+/g, ' ').trim();
    if (!text) return '';
    return text.length <= maxLen ? text : `${text.slice(0, maxLen)}...`;
}

function normalizeNavigationUrl(input: string): string {
    const trimmed = (input || '').trim();
    if (!trimmed) throw new Error('URL is required');
    if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return trimmed;
    if (trimmed.startsWith('//')) return `https:${trimmed}`;
    return `https://${trimmed}`;
}

function formatTabUrl(url?: string, maxLen = 100): string {
    if (!url) return 'about:blank';
    try {
        const parsed = new URL(url);
        return truncateText(`${parsed.origin}${parsed.pathname}`, maxLen);
    } catch {
        return truncateText(url, maxLen);
    }
}

function scoreTabMatch(tab: chrome.tabs.Tab, query: string): number {
    const q = query.trim().toLowerCase();
    if (!q) return 0;

    const title = (tab.title || '').toLowerCase();
    const url = (tab.url || '').toLowerCase();
    let score = 0;

    if (title === q || url === q) score += 120;
    if (title.startsWith(q) || url.startsWith(q)) score += 80;
    if (title.includes(q)) score += 50;
    if (url.includes(q)) score += 40;
    if (tab.active) score += 5;
    if (tab.pinned) score += 2;
    return score;
}

function buildTabsSummary(tabs: chrome.tabs.Tab[], targetTabId: number, limit = 12): string {
    const filtered = tabs.filter(tab => typeof tab.id === 'number');
    const sorted = filtered.sort((a, b) => {
        const aScore = (a.id === targetTabId ? 1000 : 0) + (a.active ? 100 : 0) + (a.pinned ? 10 : 0) - (a.index || 0);
        const bScore = (b.id === targetTabId ? 1000 : 0) + (b.active ? 100 : 0) + (b.pinned ? 10 : 0) - (b.index || 0);
        return bScore - aScore;
    });
    const selected = sorted.slice(0, limit);
    const lines = selected.map((tab) => {
        const markers: string[] = [];
        if (tab.id === targetTabId) markers.push('target');
        if (tab.active) markers.push('active');
        if (tab.pinned) markers.push('pinned');
        const markerText = markers.length > 0 ? ` [${markers.join(', ')}]` : '';
        return `- tab ${tab.id}${markerText}: "${truncateText(tab.title || '(untitled)', 70)}" - ${formatTabUrl(tab.url)}`;
    });

    if (sorted.length > selected.length) {
        lines.push(`- ... ${sorted.length - selected.length} more tabs`);
    }

    return lines.join('\n');
}

async function openSidePanelForTab(tabId: number): Promise<void> {
    try {
        await chrome.sidePanel.open({ tabId });
    } catch {
        // Ignore sidepanel sync failures
    }
}

async function focusTab(tabId: number): Promise<chrome.tabs.Tab> {
    const updated = await chrome.tabs.update(tabId, { active: true });
    if (typeof updated.windowId === 'number') {
        try {
            await chrome.windows.update(updated.windowId, { focused: true });
        } catch {
            // Ignore focus failures and continue with the tab switch.
        }
    }
    await openSidePanelForTab(tabId);
    return updated;
}

async function waitForTabComplete(tabId: number, timeoutMs = 15000): Promise<chrome.tabs.Tab> {
    const current = await chrome.tabs.get(tabId);
    if (current.status === 'complete') {
        await sleep(250);
        return current;
    }

    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            cleanup();
            reject(new Error(`Timed out waiting for tab ${tabId} to finish loading`));
        }, timeoutMs);

        const cleanup = () => {
            clearTimeout(timer);
            chrome.tabs.onUpdated.removeListener(onUpdated);
            chrome.tabs.onRemoved.removeListener(onRemoved);
        };

        const onUpdated = (updatedTabId: number, changeInfo: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
            if (updatedTabId !== tabId) return;
            if (changeInfo.status === 'complete' || tab.status === 'complete') {
                cleanup();
                resolve(tab);
            }
        };

        const onRemoved = (removedTabId: number) => {
            if (removedTabId !== tabId) return;
            cleanup();
            reject(new Error(`Tab ${tabId} was closed before navigation completed`));
        };

        chrome.tabs.onUpdated.addListener(onUpdated);
        chrome.tabs.onRemoved.addListener(onRemoved);
    });
}

async function getWorkingTab(execution: AgentExecutionState): Promise<chrome.tabs.Tab> {
    try {
        return await chrome.tabs.get(execution.targetTabId);
    } catch {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!activeTab?.id) {
            throw new Error('No working tab available');
        }
        execution.targetTabId = activeTab.id;
        return activeTab;
    }
}

async function resolveTabByArgs(
    args: Record<string, any>,
    execution: AgentExecutionState,
): Promise<chrome.tabs.Tab> {
    const explicitTabId = Number(args.tabId);
    if (Number.isFinite(explicitTabId) && explicitTabId > 0) {
        return chrome.tabs.get(explicitTabId);
    }

    const match = typeof args.match === 'string' ? args.match.trim() : '';
    if (!match) {
        return getWorkingTab(execution);
    }

    const tabs = await chrome.tabs.query({});
    let best: chrome.tabs.Tab | null = null;
    let bestScore = 0;
    for (const tab of tabs) {
        const score = scoreTabMatch(tab, match);
        if (score > bestScore) {
            best = tab;
            bestScore = score;
        }
    }

    if (!best?.id || bestScore === 0) {
        throw new Error(`No tab matched "${match}"`);
    }

    return best;
}

function formatPageRefresh(
    page: PageContext | undefined,
    maxSnapshotLen: number,
    includeTabsSummary = false,
): string {
    if (!page) return 'Page context unavailable';

    const lines = [
        `[Target tab: ${page.tabId ?? '?'}] ${page.title}`,
        `[URL] ${page.url}`,
    ];

    if (includeTabsSummary && page.tabsSummary) {
        lines.push('[Open tabs]');
        lines.push(page.tabsSummary);
    }

    if (page.snapshot) {
        const trimmed = page.snapshot.length > maxSnapshotLen
            ? `${page.snapshot.slice(0, maxSnapshotLen)}\n... (truncated refresh)`
            : page.snapshot;
        lines.push('[ARIA snapshot refresh]');
        lines.push(trimmed);
    }

    return lines.join('\n');
}

// ─── DOM Action Execution ────────────────────────────────────

async function sendDomAction(tabId: number, action: string, args: Record<string, any>): Promise<string> {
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

async function readDomState(tabId: number): Promise<DomStatePayload | undefined> {
    try {
        const raw = await sendDomAction(tabId, 'dom_state', {});
        const parsed = JSON.parse(raw) as DomStatePayload;
        if (!parsed?.hash) return undefined;
        return parsed;
    } catch (err) {
        console.warn('[DoNothing] Failed to read DOM state:', err);
        return undefined;
    }
}

async function readDomSnapshot(tabId: number, maxDepth = 6): Promise<string | undefined> {
    try {
        const snapshot = await sendDomAction(tabId, 'dom_snapshot', { maxDepth });
        return snapshot || undefined;
    } catch (err) {
        console.warn('[DoNothing] Failed to read ARIA snapshot:', err);
        return undefined;
    }
}

async function executeDomAction(
    tabId: number,
    action: string,
    args: Record<string, any>,
    policy: DomExecutionPolicy,
    taskState: DomTaskState,
): Promise<string> {
    const isMutationCandidate = ['dom_click', 'dom_type', 'dom_scroll', 'dom_wait'].includes(action);
    const previousCache = domCacheByTab.get(tabId) || {};
    const beforeState = isMutationCandidate ? (previousCache.state || await readDomState(tabId)) : previousCache.state;

    const result = await sendDomAction(tabId, action, args);

    if (action === 'dom_snapshot') {
        const nextState = await readDomState(tabId);
        domCacheByTab.set(tabId, { state: nextState, snapshot: result });
        return result;
    }

    if (!isMutationCandidate) {
        return result;
    }

    await new Promise(r => setTimeout(r, 250));
    const afterState = await readDomState(tabId);

    if (!afterState) {
        return `${result}\n[DOM changed: unknown]`;
    }

    const changed = !beforeState || beforeState.hash !== afterState.hash;
    const cacheEntry: DomCacheEntry = { ...previousCache, state: afterState };

    if (!changed) {
        domCacheByTab.set(tabId, cacheEntry);
        return `${result}\n[DOM changed: no]`;
    }

    taskState.pendingDomChange = true;

    if (policy.snapshotStrategy === 'final-only') {
        domCacheByTab.set(tabId, cacheEntry);
        return `${result}\n[DOM changed: yes, hash ${beforeState?.hash?.slice(0, 8) || 'none'} -> ${afterState.hash.slice(0, 8)}]\n[ARIA snapshot deferred: final evaluation mode]`;
    }

    const snapshot = await readDomSnapshot(tabId, 6);
    if (snapshot) {
        cacheEntry.snapshot = snapshot;
    }
    domCacheByTab.set(tabId, cacheEntry);

    if (!snapshot) {
        return `${result}\n[DOM changed: yes, hash ${beforeState?.hash?.slice(0, 8) || 'none'} -> ${afterState.hash.slice(0, 8)}]`;
    }

    const maxSnapshotLen = policy.refreshMaxChars;
    const trimmed = snapshot.length > maxSnapshotLen
        ? `${snapshot.slice(0, maxSnapshotLen)}\n... (truncated refresh)`
        : snapshot;

    return `${result}
[DOM changed: yes, hash ${beforeState?.hash?.slice(0, 8) || 'none'} -> ${afterState.hash.slice(0, 8)}]
[ARIA snapshot refresh]
${trimmed}`;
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

// ─── Page Context ────────────────────────────────────────────

async function readPage(tabId: number, options?: { includeTabsSummary?: boolean }): Promise<PageContext | undefined> {
    const tab = await chrome.tabs.get(tabId);
    if (!tab?.url) return undefined;

    let snapshot: string | undefined;

    try {
        snapshot = await readDomSnapshot(tabId, 6);
        const state = await readDomState(tabId);
        domCacheByTab.set(tabId, { snapshot, state });
        if (snapshot) {
            console.log(`[DoNothing] ARIA snapshot: ${snapshot!.length} chars`);
        }
    } catch (err) {
        console.warn('[DoNothing] Snapshot failed:', err);
    }

    const pageContext: PageContext = {
        url: tab.url,
        title: tab.title || '(untitled)',
        snapshot,
        tabId,
    };

    if (options?.includeTabsSummary && typeof tab.windowId === 'number') {
        const tabs = await chrome.tabs.query({ windowId: tab.windowId });
        pageContext.tabsSummary = buildTabsSummary(tabs, tabId);
    }

    return pageContext;
}

async function executeBrowserAction(
    execution: AgentExecutionState,
    action: string,
    args: Record<string, any>,
    policy: DomExecutionPolicy,
    taskState: DomTaskState,
): Promise<string> {
    switch (action) {
        case 'browser_list_tabs': {
            const currentWindowOnly = args.currentWindowOnly !== false;
            const limit = Math.max(1, Math.min(Number(args.limit) || 12, 20));
            const workingTab = await getWorkingTab(execution);
            const tabs = currentWindowOnly && typeof workingTab.windowId === 'number'
                ? await chrome.tabs.query({ windowId: workingTab.windowId })
                : await chrome.tabs.query({});
            return `Open tabs (${tabs.length} total):\n${buildTabsSummary(tabs, execution.targetTabId, limit)}`;
        }

        case 'browser_switch_tab': {
            const targetTab = await resolveTabByArgs(args, execution);
            if (!targetTab.id) throw new Error('Resolved tab has no id');

            execution.targetTabId = targetTab.id;
            const focusedTab = await focusTab(targetTab.id);
            if (focusedTab.status === 'loading') {
                await waitForTabComplete(targetTab.id);
            } else {
                await sleep(200);
            }

            taskState.pendingDomChange = true;
            const page = await readPage(targetTab.id, { includeTabsSummary: true });
            return `Switched to tab ${targetTab.id}: "${truncateText(targetTab.title || '(untitled)', 70)}"\n${formatPageRefresh(page, policy.refreshMaxChars, true)}`;
        }

        case 'browser_open_tab': {
            const url = normalizeNavigationUrl(String(args.url || ''));
            const active = args.active !== false;
            const created = await chrome.tabs.create({ url, active });
            if (!created.id) throw new Error('Failed to open new tab');

            if (active) {
                execution.targetTabId = created.id;
                await openSidePanelForTab(created.id);
                await sleep(150);
                await waitForTabComplete(created.id);
                taskState.pendingDomChange = true;
                const page = await readPage(created.id, { includeTabsSummary: true });
                return `Opened and targeted new tab ${created.id}: ${url}\n${formatPageRefresh(page, policy.refreshMaxChars, true)}`;
            }

            const workingTab = await getWorkingTab(execution);
            const tabs = await chrome.tabs.query({ windowId: workingTab.windowId });
            return `Opened background tab ${created.id}: ${url}\n[Open tabs]\n${buildTabsSummary(tabs, execution.targetTabId)}`;
        }

        case 'browser_close_tab': {
            const targetTab = await resolveTabByArgs(args, execution);
            if (!targetTab.id) throw new Error('Resolved tab has no id');

            const wasTarget = targetTab.id === execution.targetTabId;
            const closedTabLabel = `tab ${targetTab.id}: "${truncateText(targetTab.title || '(untitled)', 70)}"`;
            await chrome.tabs.remove(targetTab.id);
            domCacheByTab.delete(targetTab.id);

            if (!wasTarget) {
                const workingTab = await getWorkingTab(execution);
                const tabs = await chrome.tabs.query({ windowId: workingTab.windowId });
                return `Closed ${closedTabLabel}\n[Open tabs]\n${buildTabsSummary(tabs, execution.targetTabId)}`;
            }

            await sleep(200);
            const sameWindowTabs = typeof targetTab.windowId === 'number'
                ? await chrome.tabs.query({ windowId: targetTab.windowId })
                : [];
            const fallbackTab = sameWindowTabs.find(tab => tab.active && typeof tab.id === 'number')
                || sameWindowTabs.find(tab => typeof tab.id === 'number')
                || (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
                || (await chrome.tabs.query({}))[0];

            if (!fallbackTab?.id) {
                return `Closed ${closedTabLabel}\nNo tabs remain available.`;
            }

            execution.targetTabId = fallbackTab.id;
            await focusTab(fallbackTab.id);
            taskState.pendingDomChange = true;
            const page = await readPage(fallbackTab.id, { includeTabsSummary: true });
            return `Closed ${closedTabLabel}\n${formatPageRefresh(page, policy.refreshMaxChars, true)}`;
        }

        case 'browser_navigate': {
            const workingTab = await getWorkingTab(execution);
            const url = normalizeNavigationUrl(String(args.url || ''));
            await focusTab(workingTab.id!);
            await chrome.tabs.update(workingTab.id!, { url });
            await sleep(150);
            await waitForTabComplete(workingTab.id!);
            taskState.pendingDomChange = true;
            const page = await readPage(workingTab.id!, { includeTabsSummary: true });
            return `Navigated tab ${workingTab.id} to ${url}\n${formatPageRefresh(page, policy.refreshMaxChars, true)}`;
        }

        case 'browser_go_back': {
            const workingTab = await getWorkingTab(execution);
            await focusTab(workingTab.id!);
            await chrome.tabs.goBack(workingTab.id!);
            await sleep(150);
            await waitForTabComplete(workingTab.id!);
            taskState.pendingDomChange = true;
            const page = await readPage(workingTab.id!, { includeTabsSummary: true });
            return `Went back in tab ${workingTab.id}\n${formatPageRefresh(page, policy.refreshMaxChars, true)}`;
        }

        case 'browser_go_forward': {
            const workingTab = await getWorkingTab(execution);
            await focusTab(workingTab.id!);
            await chrome.tabs.goForward(workingTab.id!);
            await sleep(150);
            await waitForTabComplete(workingTab.id!);
            taskState.pendingDomChange = true;
            const page = await readPage(workingTab.id!, { includeTabsSummary: true });
            return `Went forward in tab ${workingTab.id}\n${formatPageRefresh(page, policy.refreshMaxChars, true)}`;
        }

        case 'browser_reload': {
            const workingTab = await getWorkingTab(execution);
            await focusTab(workingTab.id!);
            await chrome.tabs.reload(workingTab.id!);
            await sleep(150);
            await waitForTabComplete(workingTab.id!);
            taskState.pendingDomChange = true;
            const page = await readPage(workingTab.id!, { includeTabsSummary: true });
            return `Reloaded tab ${workingTab.id}\n${formatPageRefresh(page, policy.refreshMaxChars, true)}`;
        }

        default:
            throw new Error(`Unknown browser action: ${action}`);
    }
}

async function executeAgentAction(
    execution: AgentExecutionState,
    action: string,
    args: Record<string, any>,
    policy: DomExecutionPolicy,
    taskState: DomTaskState,
): Promise<string> {
    if (action.startsWith('browser_')) {
        return executeBrowserAction(execution, action, args, policy, taskState);
    }

    const workingTab = await getWorkingTab(execution);
    if (!workingTab.id) throw new Error('No working tab available');
    execution.targetTabId = workingTab.id;
    return executeDomAction(workingTab.id, action, args, policy, taskState);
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

            // Start from the currently active tab; the agent may switch targets later.
            const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
            if (!activeTab?.id) {
                return { success: false, error: 'No active tab found to start task.' };
            }
            const execution: AgentExecutionState = {
                targetTabId: activeTab.id,
            };

            // STEP 1: Read page accessibility tree
            notifySidePanel({ type: 'PIPELINE_STEP', step: 'page', status: 'start', detail: 'Reading page ARIA snapshot...' });
            const page = await readPage(execution.targetTabId, { includeTabsSummary: true });
            if (page) {
                session.pageUrl = page.url;
                session.pageTitle = page.title;
            }
            notifySidePanel({
                type: 'PIPELINE_STEP',
                step: 'page',
                status: 'done',
                detail: page?.snapshot ? `ARIA snapshot captured (${page.snapshot.length} chars)` : 'Page info only',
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
                // STEP 2: Build context (system prompt + user message with ARIA snapshot)
                notifySidePanel({ type: 'PIPELINE_STEP', step: 'context', status: 'start', detail: 'Building context...' });

                const explicitSkill = message.skillId ? getSkillById(message.skillId) : undefined;
                const inferredSkill = !explicitSkill
                    ? inferSkillForMessage(page?.url || activeTab.url || '', message.content || '')
                    : undefined;
                const activeSkill = explicitSkill || inferredSkill;

                let skillContext = '';
                if (activeSkill) {
                    skillContext = `\n\n[Active Skill: ${activeSkill.name}]\n${activeSkill.systemPrompt}`;
                    notifySidePanel({
                        type: 'ACTIVE_SKILL',
                        skillId: activeSkill.id,
                        skillName: activeSkill.name,
                        inferred: !!inferredSkill,
                    });
                    if (inferredSkill) {
                        notifySidePanel({
                            type: 'PIPELINE_STEP',
                            step: 'context',
                            status: 'done',
                            detail: `Auto-selected skill: ${activeSkill.name}`,
                        });
                    }
                } else {
                    notifySidePanel({
                        type: 'ACTIVE_SKILL',
                        skillId: null,
                        skillName: null,
                        inferred: false,
                    });
                }

                const systemPrompt = buildSystemPrompt(page);
                const userContent = buildUserMessage(message.content + skillContext, page);
                const history = sessionManager.getHistory(session.id).slice(0, -2); // Exclude current pair

                notifySidePanel({
                    type: 'PIPELINE_STEP',
                    step: 'context',
                    status: 'done',
                    detail: `${history.length} prior messages${page?.snapshot ? ' + ARIA' : ''}${activeSkill ? ` + skill:${activeSkill.id}` : ''}`,
                });

                const domPolicy = getDomPolicyForSkill(activeSkill);
                const domTaskState: DomTaskState = {
                    pendingDomChange: false,
                    finalSnapshotCaptured: false,
                };

                // STEPS 3-4-5: Gemini decides actions → execute → loop
                const response = await runAgent(
                    systemPrompt,
                    userContent,
                    message.content,
                    history,
                    (action, args) => executeAgentAction(execution, action, args, domPolicy, domTaskState),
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

                if (domPolicy.snapshotStrategy === 'final-only' && domTaskState.pendingDomChange && !domTaskState.finalSnapshotCaptured) {
                    notifySidePanel({ type: 'PIPELINE_STEP', step: 'page', status: 'start', detail: 'Final ARIA snapshot evaluation...' });
                    const finalSnapshot = await readDomSnapshot(execution.targetTabId, 6);
                    const finalState = await readDomState(execution.targetTabId);
                    domCacheByTab.set(execution.targetTabId, { snapshot: finalSnapshot, state: finalState });
                    domTaskState.finalSnapshotCaptured = true;
                    notifySidePanel({
                        type: 'PIPELINE_STEP',
                        step: 'page',
                        status: 'done',
                        detail: finalSnapshot ? `Final ARIA snapshot captured (${finalSnapshot.length} chars)` : 'Final ARIA snapshot evaluation complete',
                    });
                }

                const finalPage = await readPage(execution.targetTabId).catch(() => undefined);
                if (finalPage) {
                    session.pageUrl = finalPage.url;
                    session.pageTitle = finalPage.title;
                }

                // Save final response
                sessionManager.updateMessage(session.id, aId, { content: response, status: 'complete' });
                await sessionManager.save();

                // Auto-consolidate memory
                const settings = await getSettings();
                if (settings.autoConsolidate && session.messages.length >= 4) {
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
        case 'SET_ACTIVE_SESSION': { sessionManager.setActive(message.sessionId); return { success: true }; }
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
