// Content script — DOM interaction engine
// Injected into all pages, receives commands from background service worker

// Listen for DOM action commands from background
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'EXECUTE_DOM_ACTION') {
        // Execute the action and send result back via sendResponse
        handleDomAction(message.action, message.args)
            .then(result => {
                sendResponse({ success: true, result });
            })
            .catch(err => {
                sendResponse({ success: false, result: `Error: ${err.message}` });
            });
        return true; // Keep channel open for async sendResponse
    }

    // Respond to ping to check if content script is alive
    if (message.type === 'PING') {
        sendResponse({ alive: true });
        return;
    }
});

function normalizeTextForMatch(value?: string | null): string {
    return (value || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function isCssTokenSafe(token: string): boolean {
    return /^[A-Za-z0-9_-]+$/.test(token);
}

function sanitizeSelector(selector: string): string {
    let s = (selector || '').trim();
    s = s.replace(/[;\s]+$/g, '');
    s = s.replace(/,+$/g, '');
    return s;
}

function isVisibleForMatch(el: Element): boolean {
    const htmlEl = el as HTMLElement;
    if (htmlEl.hidden || htmlEl.getAttribute('aria-hidden') === 'true') return false;
    try {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
            return false;
        }
    } catch { /* ignore */ }
    return true;
}

function isInteractable(el: Element): boolean {
    const htmlEl = el as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (['button', 'a', 'input', 'select', 'textarea', 'label', 'summary'].includes(tag)) return true;
    if (htmlEl.getAttribute('role') === 'button' || htmlEl.getAttribute('role') === 'link') return true;
    if (htmlEl.getAttribute('tabindex') !== null) return true;
    return false;
}

function resolveClickTarget(el: Element): Element {
    if (isInteractable(el)) return el;
    const interactiveAncestor = el.closest('button, a, input, select, textarea, label, summary, [role="button"], [role="link"], [tabindex]');
    return interactiveAncestor || el;
}

function resolveTypeTarget(el: Element): Element {
    const htmlEl = el as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag) || htmlEl.isContentEditable) return el;

    const nested = el.querySelector('input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"]');
    return nested || el;
}

function queryAllSafe(selector: string, root: ParentNode = document): Element[] {
    if (!selector) return [];
    try {
        return Array.from(root.querySelectorAll(selector));
    } catch {
        return [];
    }
}

function parseHasTextSelector(selector: string): { base: string; text: string } | null {
    const s = sanitizeSelector(selector);
    const m = s.match(/^(.*?):has-text\((["'])(.*?)\2\)\s*$/i);
    if (!m) return null;
    const base = (m[1] || '*').trim() || '*';
    const text = normalizeTextForMatch(m[3]);
    if (!text) return null;
    return { base, text };
}

function selectByHasText(selector: string, root: ParentNode = document, limit = 200): Element[] {
    const parsed = parseHasTextSelector(selector);
    if (!parsed) return [];
    const candidates = queryAllSafe(parsed.base, root).slice(0, limit);
    return candidates
        .filter(isVisibleForMatch)
        .filter((el) => {
            const text = normalizeTextForMatch((el as HTMLElement).innerText || el.textContent);
            const aria = normalizeTextForMatch(el.getAttribute('aria-label'));
            const title = normalizeTextForMatch(el.getAttribute('title'));
            return text.includes(parsed.text) || aria.includes(parsed.text) || title.includes(parsed.text);
        });
}

function findInScope(root: ParentNode, selector: string): Element | null {
    const normalizedSelector = sanitizeSelector(selector);
    if (!normalizedSelector) return null;

    if (normalizedSelector.startsWith('text:')) {
        const searchText = normalizeTextForMatch(normalizedSelector.slice(5));
        if (!searchText) return null;
        const nodes = queryAllSafe('*', root).slice(0, 400);
        for (const node of nodes) {
            const text = normalizeTextForMatch((node as HTMLElement).innerText || node.textContent);
            const aria = normalizeTextForMatch(node.getAttribute('aria-label'));
            const title = normalizeTextForMatch(node.getAttribute('title'));
            if (text.includes(searchText) || aria.includes(searchText) || title.includes(searchText)) {
                return node;
            }
        }
        return null;
    }

    if (normalizedSelector.startsWith('//') || normalizedSelector.startsWith('(//')) {
        try {
            const doc = root instanceof Document ? root : document;
            const xpathResult = doc.evaluate(
                normalizedSelector,
                root as Node,
                null,
                XPathResult.FIRST_ORDERED_NODE_TYPE,
                null
            );
            return xpathResult.singleNodeValue as Element | null;
        } catch {
            return null;
        }
    }

    const hasTextMatches = selectByHasText(normalizedSelector, root, 250);
    if (hasTextMatches.length > 0) return hasTextMatches[0];

    try {
        return (root as Element | Document).querySelector(normalizedSelector);
    } catch {
        return null;
    }
}

function buildClassContainsSelector(selector: string): string | null {
    const tagMatch = selector.match(/^[a-zA-Z][a-zA-Z0-9-]*/);
    const tag = tagMatch ? tagMatch[0] : '*';
    const classTokens = Array.from(selector.matchAll(/\.([A-Za-z0-9_-]+)/g))
        .map(m => m[1])
        .filter(Boolean);

    if (classTokens.length === 0) return null;

    const normalized = classTokens.map(t => t.length > 24 ? t.slice(0, 24) : t);
    return `${tag}${normalized.map(t => `[class*="${t}"]`).join('')}`;
}

function inferContainerElementsFromFields(
    fields: Array<{ name: string; selector: string; attribute?: string }>,
    limit: number,
): Element[] {
    const scoreByContainer = new Map<Element, number>();

    for (const field of fields) {
        const fieldMatches = findElements(field.selector, 120);
        for (const match of fieldMatches) {
            let current: Element | null = match;
            let hops = 0;

            while (current && hops < 7) {
                if (
                    current.matches('li, article, [role="listitem"], .entity-result, .reusable-search__result-container, .mn-discovery-entity-card')
                    || (current.tagName.toLowerCase() === 'div' && current.children.length >= 2)
                ) {
                    scoreByContainer.set(current, (scoreByContainer.get(current) || 0) + 1);
                    break;
                }
                current = current.parentElement;
                hops++;
            }
        }
    }

    return Array.from(scoreByContainer.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([el]) => el)
        .filter(isVisibleForMatch)
        .slice(0, limit);
}

function findListContainers(
    containerSelector: string,
    fields: Array<{ name: string; selector: string; attribute?: string }>,
    limit = 50,
): { containers: Element[]; strategy: string; attempted: string[] } {
    const attempted: string[] = [];
    const seen = new Set<Element>();

    const add = (elements: Element[]): Element[] => {
        const out: Element[] = [];
        for (const el of elements) {
            if (seen.has(el)) continue;
            seen.add(el);
            out.push(el);
            if (seen.size >= limit) break;
        }
        return out;
    };

    attempted.push(containerSelector);
    let containers = add(findElements(containerSelector, limit));
    if (containers.length > 0) return { containers, strategy: 'exact', attempted };

    const fuzzyClassSelector = buildClassContainsSelector(containerSelector);
    if (fuzzyClassSelector) {
        attempted.push(fuzzyClassSelector);
        containers = add(findElements(fuzzyClassSelector, limit));
        if (containers.length > 0) return { containers, strategy: 'fuzzy-class', attempted };
    }

    const genericListSelector = 'li, article, [role="listitem"], .entity-result, .reusable-search__result-container, .mn-discovery-entity-card';
    attempted.push(genericListSelector);
    const genericCandidates = queryAllSafe(genericListSelector).filter(isVisibleForMatch);
    if (genericCandidates.length > 0) {
        const ranked = genericCandidates
            .map(el => {
                let score = 0;
                for (const field of fields) {
                    if (findInScope(el, field.selector)) score++;
                }
                return { el, score };
            })
            .filter(x => x.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, limit)
            .map(x => x.el);
        containers = add(ranked);
        if (containers.length > 0) return { containers, strategy: 'generic+fields', attempted };
    }

    const inferred = inferContainerElementsFromFields(fields, limit);
    attempted.push('inferred-from-fields');
    containers = add(inferred);
    if (containers.length > 0) return { containers, strategy: 'inferred', attempted };

    return { containers: [], strategy: 'none', attempted };
}

function collectElementsIncludingShadow(root: ParentNode = document, limit = 5000): Element[] {
    const out: Element[] = [];

    const walk = (nodeRoot: ParentNode): void => {
        const walker = document.createTreeWalker(nodeRoot, NodeFilter.SHOW_ELEMENT);
        let node: Node | null = walker.nextNode();

        while (node) {
            const el = node as Element;
            out.push(el);
            if (out.length >= limit) return;

            const shadowRoot = (el as HTMLElement).shadowRoot;
            if (shadowRoot) {
                walk(shadowRoot);
                if (out.length >= limit) return;
            }

            node = walker.nextNode();
        }
    };

    walk(root);
    return out;
}

// Smart element finder — supports CSS, XPath, and text-based selection
function findElement(selector: string): Element | null {
    const normalizedSelector = sanitizeSelector(selector);
    if (!normalizedSelector) return null;

    // Text-based matching
    if (normalizedSelector.startsWith('text:')) {
        const searchText = normalizeTextForMatch(normalizedSelector.slice(5));
        if (!searchText) return null;

        const candidates = collectElementsIncludingShadow(document, 6000);
        let best: { element: Element; score: number } | null = null;

        for (const candidate of candidates) {
            if (!isVisibleForMatch(candidate)) continue;

            const fields = [
                normalizeTextForMatch((candidate as HTMLElement).innerText || candidate.textContent),
                normalizeTextForMatch(candidate.getAttribute('aria-label')),
                normalizeTextForMatch(candidate.getAttribute('title')),
                normalizeTextForMatch(candidate.getAttribute('placeholder')),
            ].filter(Boolean);
            if (fields.length === 0) continue;

            let score = 0;
            for (const field of fields) {
                if (field === searchText) score = Math.max(score, 100);
                else if (field.startsWith(searchText)) score = Math.max(score, 80);
                else if (field.includes(searchText)) score = Math.max(score, 60);
            }
            if (score === 0) continue;

            const clickTarget = resolveClickTarget(candidate);
            if (isInteractable(clickTarget)) score += 25;
            if (clickTarget !== candidate) score += 8;
            if (['BUTTON', 'A'].includes(clickTarget.tagName)) score += 10;

            const htmlEl = clickTarget as HTMLInputElement;
            if (htmlEl.disabled || clickTarget.getAttribute('aria-disabled') === 'true') score -= 40;

            if (!best || score > best.score) {
                best = { element: clickTarget, score };
            }
        }

        return best?.element || null;
    }

    // XPath
    if (normalizedSelector.startsWith('//') || normalizedSelector.startsWith('(//')) {
        const result = document.evaluate(
            normalizedSelector, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null
        );
        return result.singleNodeValue as Element | null;
    }

    const hasTextMatches = selectByHasText(normalizedSelector, document, 300);
    if (hasTextMatches.length > 0) {
        return resolveClickTarget(hasTextMatches[0]);
    }

    // CSS selector
    try {
        return document.querySelector(normalizedSelector);
    } catch {
        return null;
    }
}

// Find all matching elements
function findElements(selector: string, limit = 20): Element[] {
    const normalizedSelector = sanitizeSelector(selector);
    if (!normalizedSelector) return [];

    if (normalizedSelector.startsWith('text:')) {
        const searchText = normalizeTextForMatch(normalizedSelector.slice(5));
        const results: Element[] = [];
        for (const el of collectElementsIncludingShadow(document, 6000)) {
            if (results.length >= limit) break;
            if (!isVisibleForMatch(el)) continue;

            const text = normalizeTextForMatch((el as HTMLElement).innerText || el.textContent);
            const aria = normalizeTextForMatch(el.getAttribute('aria-label'));
            const title = normalizeTextForMatch(el.getAttribute('title'));
            const placeholder = normalizeTextForMatch(el.getAttribute('placeholder'));
            if (text.includes(searchText) || aria.includes(searchText) || title.includes(searchText) || placeholder.includes(searchText)) {
                results.push(resolveClickTarget(el));
            }
        }
        return results;
    }

    const hasTextMatches = selectByHasText(normalizedSelector, document, Math.max(limit * 20, 200));
    if (hasTextMatches.length > 0) {
        return hasTextMatches.slice(0, limit).map(resolveClickTarget);
    }

    try {
        return Array.from(document.querySelectorAll(normalizedSelector)).slice(0, limit);
    } catch {
        return [];
    }
}

function deriveFallbackSelectors(selector: string): string[] {
    const out: string[] = [];
    const s = selector.toLowerCase();
    const quoted = Array.from(selector.matchAll(/["']([^"']+)["']/g))
        .map((m) => normalizeTextForMatch(m[1]))
        .filter(Boolean);

    for (const q of quoted) {
        if (q.length >= 3) out.push(`text:${q}`);
    }

    if (s.includes('connect')) {
        out.push('text:connect');
        out.push('button[aria-label*="Connect"]');
        out.push('button[aria-label*="Invite"]');
    }

    if (s.includes('message')) {
        out.push('text:message');
    }

    return Array.from(new Set(out.map(sanitizeSelector))).filter(Boolean);
}

// Simulate human-like click
async function simulateClick(element: Element): Promise<void> {
    const el = element as HTMLElement;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await sleep(200);

    const rect = el.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;

    for (const eventType of ['mousedown', 'mouseup', 'click']) {
        el.dispatchEvent(new MouseEvent(eventType, {
            bubbles: true,
            cancelable: true,
            view: window,
            clientX: x,
            clientY: y,
        }));
    }

    if (el.click) el.click();
}

// Simulate human-like typing
async function simulateType(element: Element, text: string, clearFirst = true): Promise<void> {
    const htmlEl = element as HTMLElement;
    htmlEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    htmlEl.focus();
    await sleep(100);

    const isInput = 'value' in htmlEl;
    const inputEl = htmlEl as unknown as HTMLInputElement;

    if (clearFirst) {
        if (isInput) {
            inputEl.value = '';
        } else if (htmlEl.isContentEditable) {
            htmlEl.textContent = '';
        }
        htmlEl.dispatchEvent(new Event('input', { bubbles: true }));
        await sleep(50);
    }

    if (htmlEl.isContentEditable) {
        for (const char of text) {
            htmlEl.textContent = (htmlEl.textContent || '') + char;
            htmlEl.dispatchEvent(new InputEvent('input', { bubbles: true, data: char, inputType: 'insertText' }));
            await sleep(30 + Math.random() * 50);
        }
    } else if (isInput) {
        inputEl.value = text;
        inputEl.dispatchEvent(new Event('input', { bubbles: true }));
        inputEl.dispatchEvent(new Event('change', { bubbles: true }));
    }
}

// DOM snapshot — captures useful, visible structure with selector hints while controlling size.
interface SnapshotState {
    nodes: number;
    chars: number;
    truncated: boolean;
}

const SNAPSHOT_MAX_NODES = 900;
const SNAPSHOT_MAX_CHARS = 32000;
const SNAPSHOT_MAX_CHILDREN = 40;

function normalizeValue(value: string, maxLen = 80): string {
    const compact = value.replace(/\s+/g, ' ').trim().replace(/"/g, "'");
    if (compact.length <= maxLen) return compact;
    return `${compact.slice(0, maxLen)}...`;
}

function directText(el: Element, maxLen = 120): string {
    return Array.from(el.childNodes)
        .filter(n => n.nodeType === Node.TEXT_NODE)
        .map(n => n.textContent?.trim())
        .filter(Boolean)
        .join(' ')
        .slice(0, maxLen);
}

function selectorHint(el: Element): string {
    const htmlEl = el as HTMLElement;
    if (htmlEl.id) return `${el.tagName.toLowerCase()}#${normalizeValue(htmlEl.id, 40)}`;

    const name = htmlEl.getAttribute('name');
    if (name) return `${el.tagName.toLowerCase()}[name="${normalizeValue(name, 30)}"]`;

    const classes = (htmlEl.className || '')
        .split(/\s+/)
        .filter(c => Boolean(c) && isCssTokenSafe(c) && c.length <= 80)
        .slice(0, 2)
        .map(c => normalizeValue(c, 80));
    if (classes.length > 0) return `${el.tagName.toLowerCase()}.${classes.join('.')}`;

    return el.tagName.toLowerCase();
}

function fastHash(input: string): string {
    let hash = 2166136261;
    for (let i = 0; i < input.length; i++) {
        hash ^= input.charCodeAt(i);
        hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }
    return (hash >>> 0).toString(16);
}

interface DomStatePayload {
    hash: string;
    url: string;
    title: string;
    scrollY: number;
    scrollHeight: number;
    interactiveCount: number;
}

function getDomStatePayload(): DomStatePayload {
    const keyNodes = Array.from(document.querySelectorAll('h1, h2, h3, a, button, input, textarea, select, [role="button"]'))
        .slice(0, 180);

    const signature = keyNodes
        .map((el) => {
            const htmlEl = el as HTMLElement;
            const text = normalizeTextForMatch(htmlEl.innerText || htmlEl.textContent).slice(0, 50);
            const href = normalizeTextForMatch(el.getAttribute('href')).slice(0, 60);
            const aria = normalizeTextForMatch(el.getAttribute('aria-label')).slice(0, 40);
            return `${el.tagName.toLowerCase()}|${selectorHint(el)}|${text}|${href}|${aria}`;
        })
        .join('||');

    const signatureSeed = [
        location.href,
        document.title,
        String(Math.round(window.scrollY)),
        String(document.body?.scrollHeight || 0),
        signature,
    ].join('::');

    return {
        hash: fastHash(signatureSeed),
        url: location.href,
        title: document.title,
        scrollY: Math.round(window.scrollY),
        scrollHeight: document.body?.scrollHeight || 0,
        interactiveCount: document.querySelectorAll('a, button, input, textarea, select, [role="button"]').length,
    };
}

function isLikelyVisible(el: Element): boolean {
    return isVisibleForMatch(el);
}

function isRelevantNode(el: Element): boolean {
    const tag = el.tagName.toLowerCase();
    const interactiveTags = ['a', 'button', 'input', 'textarea', 'select', 'option', 'label', 'form', 'summary'];
    const structuralTags = ['main', 'nav', 'header', 'footer', 'section', 'article', 'aside', 'table', 'ul', 'ol', 'li'];
    const headingTags = ['h1', 'h2', 'h3'];

    if (interactiveTags.includes(tag) || structuralTags.includes(tag) || headingTags.includes(tag)) return true;

    const role = el.getAttribute('role');
    if (role && ['button', 'link', 'textbox', 'menuitem', 'tab', 'checkbox', 'dialog'].includes(role)) return true;

    if (el.getAttribute('data-testid') || el.getAttribute('aria-label')) return true;

    const text = directText(el, 180);
    return text.length >= 3 && text.length <= 120;
}

function appendSnapshotLine(lines: string[], state: SnapshotState, line: string): void {
    if (state.truncated) return;
    if (state.chars + line.length + 1 > SNAPSHOT_MAX_CHARS) {
        state.truncated = true;
        return;
    }
    lines.push(line);
    state.chars += line.length + 1;
}

function walkSnapshot(
    node: Element,
    maxDepth: number,
    depth: number,
    state: SnapshotState,
    lines: string[],
): void {
    if (state.truncated) {
        return;
    }
    if (state.nodes >= SNAPSHOT_MAX_NODES) {
        state.truncated = true;
        return;
    }
    if (depth > maxDepth) return;

    const tag = node.tagName.toLowerCase();
    const skipTags = ['script', 'style', 'noscript', 'svg', 'path', 'meta', 'link', 'br', 'hr', 'iframe', 'canvas'];
    if (skipTags.includes(tag)) return;
    if (!isLikelyVisible(node)) return;

    const includeNode = depth <= 2 || isRelevantNode(node);
    const children = Array.from(node.children) as Element[];

    if (includeNode) {
        state.nodes++;

        const attrs: string[] = [];
        const importantAttrs = ['id', 'class', 'href', 'type', 'name', 'placeholder', 'aria-label', 'role', 'title', 'data-testid'];
        for (const attr of importantAttrs) {
            const val = node.getAttribute(attr);
            if (!val) continue;

            if (attr === 'class') {
                const classes = val
                    .split(/\s+/)
                    .filter(c => Boolean(c) && isCssTokenSafe(c) && c.length <= 80)
                    .slice(0, 4)
                    .join(' ');
                if (classes) attrs.push(`class="${classes}"`);
                continue;
            }

            if (attr === 'href') {
                attrs.push(`href="${normalizeValue(val.split('?')[0], 80)}"`);
                continue;
            }

            attrs.push(`${attr}="${normalizeValue(val, 80)}"`);
        }

        attrs.push(`sel="${selectorHint(node)}"`);

        const text = directText(node);
        const textSuffix = text ? ` "${normalizeValue(text, 120)}"` : '';
        const indent = '  '.repeat(depth);
        appendSnapshotLine(lines, state, `${indent}<${tag}${attrs.length ? ` ${attrs.join(' ')}` : ''}>${textSuffix}`);
    }

    const childLimit = depth <= 1 ? SNAPSHOT_MAX_CHILDREN * 2 : SNAPSHOT_MAX_CHILDREN;
    let visited = 0;
    for (const child of children) {
        if (visited >= childLimit) break;
        visited++;
        walkSnapshot(child, maxDepth, depth + 1, state, lines);
        if (state.truncated) break;
    }

    if (children.length > visited && includeNode && !state.truncated) {
        const indent = '  '.repeat(depth);
        appendSnapshotLine(lines, state, `${indent}  ... (${children.length - visited} more children)`);
    }
}

function getSnapshot(root: Element = document.body, maxDepth = 5): string {
    const state: SnapshotState = { nodes: 0, chars: 0, truncated: false };
    const lines: string[] = [];

    walkSnapshot(root, maxDepth, 0, state, lines);

    if (state.truncated) {
        lines.push('... (snapshot truncated for efficiency)');
    }

    return lines.join('\n');
}

// Highlight element with visual indicator
function highlightElement(element: Element, color = '#ff6b35'): void {
    const el = element as HTMLElement;
    const originalOutline = el.style.outline;
    const originalTransition = el.style.transition;

    el.style.transition = 'outline 0.3s ease';
    el.style.outline = `3px solid ${color}`;

    setTimeout(() => {
        el.style.outline = originalOutline;
        el.style.transition = originalTransition;
    }, 3000);
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// Main action handler
async function handleDomAction(
    action: string,
    args: Record<string, unknown>,
): Promise<string> {
    switch (action) {
        case 'dom_click': {
            const selector = sanitizeSelector(args.selector as string);
            let found = findElement(selector);
            if (!found) {
                for (const fallback of deriveFallbackSelectors(selector)) {
                    found = findElement(fallback);
                    if (found) break;
                }
            }
            const element = found ? resolveClickTarget(found) : null;
            if (!element) return `Element not found: ${selector}`;
            const htmlEl = element as HTMLInputElement;
            if (htmlEl.disabled || element.getAttribute('aria-disabled') === 'true') {
                return `Element found but disabled: ${selector}`;
            }
            highlightElement(element, '#4ade80');
            await simulateClick(element);
            const text = (element as HTMLElement).textContent?.trim().slice(0, 50) || element.tagName;
            return `Clicked: "${text}" (${element.tagName.toLowerCase()})`;
        }

        case 'dom_type': {
            const selector = sanitizeSelector(args.selector as string);
            const text = args.text as string;
            const clearFirst = args.clearFirst !== false;
            const found = findElement(selector);
            const element = found ? resolveTypeTarget(found) : null;
            if (!element) return `Element not found: ${selector}`;
            highlightElement(element, '#60a5fa');
            await simulateType(element, text, clearFirst);
            return `Typed "${text.slice(0, 40)}${text.length > 40 ? '...' : ''}" into ${element.tagName.toLowerCase()}`;
        }

        case 'dom_scroll': {
            const direction = args.direction as string;
            const amount = (args.amount as number) || 500;
            switch (direction) {
                case 'up': window.scrollBy({ top: -amount, behavior: 'smooth' }); break;
                case 'down': window.scrollBy({ top: amount, behavior: 'smooth' }); break;
                case 'top': window.scrollTo({ top: 0, behavior: 'smooth' }); break;
                case 'bottom': window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); break;
            }
            await sleep(500);
            return `Scrolled ${direction} by ${amount}px. Page: ${document.body.scrollHeight}px total, at ${window.scrollY}px`;
        }

        case 'dom_extract': {
            const selector = sanitizeSelector(args.selector as string);
            const limit = (args.limit as number) || 20;
            const elements = findElements(selector, limit);
            if (elements.length === 0) return `No elements found: ${selector}`;
            const rows = elements.map((el, i) => {
                const htmlEl = el as HTMLElement;
                const text = normalizeValue((htmlEl.innerText || htmlEl.textContent || '').trim(), 220);
                const href = (el as HTMLAnchorElement).href || el.getAttribute('href') || '';
                const src = (el as HTMLImageElement).src || el.getAttribute('src') || '';
                const value = 'value' in htmlEl ? ((htmlEl as HTMLInputElement).value || '') : '';
                return {
                    index: i + 1,
                    tag: el.tagName.toLowerCase(),
                    selector: selectorHint(el),
                    text,
                    href: normalizeValue(href, 120),
                    src: normalizeValue(src, 120),
                    value: normalizeValue(value, 120),
                };
            });
            return `Found ${elements.length} elements:\n${rows.map(r => JSON.stringify(r)).join('\n')}`;
        }

        case 'dom_extract_list': {
            const containerSelector = sanitizeSelector(args.containerSelector as string);
            const fields = args.fields as Array<{ name: string; selector: string; attribute?: string }>;
            const { containers, strategy, attempted } = findListContainers(containerSelector, fields, 50);
            if (containers.length === 0) {
                const attemptedStr = attempted.slice(0, 4).join(' | ');
                return `No containers found for "${containerSelector}". Tried: ${attemptedStr}`;
            }

            const items = containers.map((container, i) => {
                const item: Record<string, string> = {};
                for (const field of fields) {
                    const el = findInScope(container, field.selector);
                    if (el) {
                        item[field.name] = field.attribute
                            ? normalizeValue(el.getAttribute(field.attribute) || '', 200)
                            : normalizeValue((el.textContent?.trim() || ''), 200);
                    }
                }
                return `[${i + 1}] ${JSON.stringify(item)}`;
            });

            return `Extracted ${items.length} items (strategy: ${strategy}):\n${items.join('\n')}`;
        }

        case 'dom_wait': {
            const selector = sanitizeSelector(args.selector as string);
            const timeout = (args.timeout as number) || 5000;
            const start = Date.now();

            while (Date.now() - start < timeout) {
                const el = findElement(selector);
                if (el) {
                    return `Element found: ${selector} (waited ${Date.now() - start}ms)`;
                }
                await sleep(200);
            }
            return `Timeout waiting for element: ${selector} (${timeout}ms)`;
        }

        case 'dom_highlight': {
            const selector = args.selector as string;
            const color = (args.color as string) || '#ff6b35';
            const element = findElement(selector);
            if (!element) return `Element not found: ${selector}`;
            highlightElement(element, color);
            return `Highlighted: ${selector}`;
        }

        case 'dom_snapshot': {
            const maxDepth = (args.maxDepth as number) || 5;
            const selectorArg = args.selector as string | undefined;
            const root = selectorArg ? (document.querySelector(selectorArg) || document.body) : document.body;
            const snapshot = getSnapshot(root as Element, maxDepth);
            const maxLen = 30000;
            const truncated = snapshot.length > maxLen
                ? snapshot.slice(0, maxLen) + '\n... (truncated)'
                : snapshot;
            return truncated;
        }

        case 'dom_state': {
            const payload = getDomStatePayload();
            return JSON.stringify(payload);
        }

        default:
            return `Unknown action: ${action}`;
    }
}

console.log('[DoNothing] Content script loaded on', window.location.href);
