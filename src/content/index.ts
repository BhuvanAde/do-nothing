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

function isTypeableElement(el: Element): boolean {
    const htmlEl = el as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (['input', 'textarea', 'select'].includes(tag)) return true;
    if (htmlEl.isContentEditable) return true;
    if (el.getAttribute('role') === 'textbox' && htmlEl.getAttribute('contenteditable') === 'true') return true;
    return false;
}

function isTypingBlocked(el: Element): boolean {
    const htmlEl = el as HTMLElement;
    if (htmlEl.getAttribute('aria-disabled') === 'true') return true;
    if (htmlEl.getAttribute('contenteditable') === 'false') return true;

    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
        return el.disabled || ('readOnly' in el && !!el.readOnly);
    }
    return false;
}

function resolveTypeTarget(el: Element): Element | null {
    const htmlEl = el as HTMLElement;
    if (isTypeableElement(el) && !isTypingBlocked(el)) return el;

    const preferredSelectors = [
        '[contenteditable="true"][role="textbox"]',
        '[role="textbox"][contenteditable="true"]',
        'textarea',
        'input:not([type="hidden"])',
        '[contenteditable="true"]',
        '[contenteditable=""]',
        '[role="textbox"] [contenteditable="true"]',
        '[role="textbox"] textarea',
        '[role="textbox"] input:not([type="hidden"])',
        '[data-testid="tweetTextarea_0"] [contenteditable="true"]',
        '[data-testid="tweetTextarea_0"]',
    ];

    for (const selector of preferredSelectors) {
        const candidates = queryAllSafe(selector, el)
            .filter(isVisibleForMatch)
            .filter((candidate) => isTypeableElement(candidate) && !isTypingBlocked(candidate));
        if (candidates.length > 0) return candidates[0];
    }

    const nearestTypeable = el.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"][contenteditable="true"]');
    if (nearestTypeable && isTypeableElement(nearestTypeable) && !isTypingBlocked(nearestTypeable)) return nearestTypeable;

    if (htmlEl.getAttribute('role') === 'textbox') {
        const nestedLeaf = queryAllSafe('[contenteditable="true"], textarea, input:not([type="hidden"])', el)
            .filter(isVisibleForMatch)
            .filter((candidate) => isTypeableElement(candidate) && !isTypingBlocked(candidate))[0];
        if (nestedLeaf) return nestedLeaf;
    }

    return null;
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

    const elementRef = parseElementRefToken(normalizedSelector);
    if (elementRef) {
        return resolveElementRef(elementRef);
    }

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

    const elementRef = parseElementRefToken(normalizedSelector);
    if (elementRef) {
        const element = resolveElementRef(elementRef);
        return element ? [element] : [];
    }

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

    if (s.includes('comment')) {
        out.push('text:comment');
        out.push('button[aria-label*="Comment"]');
    }

    if (s.includes('apply') || s.includes('easy apply')) {
        out.push('text:easy apply');
        out.push('text:apply');
        out.push('button[aria-label*="Easy Apply"]');
        out.push('button[aria-label*="Apply"]');
        out.push('[data-control-name*="jobdetails_topcard_inapply"]');
        out.push('[data-control-name*="jobdetails_topcard_apply"]');
    }

    return Array.from(new Set(out.map(sanitizeSelector))).filter(Boolean);
}

function deriveTypeFallbackSelectors(selector: string): string[] {
    const out: string[] = [];
    const s = selector.toLowerCase();

    if (s.includes('search') || s.includes('explore') || s.includes('query')) {
        out.push('input[type="search"]');
        out.push('input[placeholder*="Search" i]');
        out.push('input[aria-label*="Search" i]');
        out.push('[role="search"] input');
        out.push('[data-testid="SearchBox_Search_Input"]');
        out.push('[data-testid="SearchBox_Search_Input"] input');
    }

    if (s.includes('reply') || s.includes('tweet') || s.includes('post') || s.includes('comment')) {
        out.push('[data-testid="tweetTextarea_0"]');
        out.push('[data-testid="tweetTextarea_0"] [contenteditable="true"]');
        out.push('div[role="textbox"][contenteditable="true"]');
        out.push('[aria-label*="Post text"]');
        out.push('[aria-label*="Reply text"]');
    }

    return Array.from(new Set(out.map(sanitizeSelector))).filter(Boolean);
}

const clickedActionKeys = new Set<string>();
let clickedActionUrl = '';

function ensureActionCacheFresh(): void {
    const url = location.href;
    if (clickedActionUrl !== url) {
        clickedActionKeys.clear();
        clickedActionUrl = url;
    }
}

function getElementActionKey(el: Element): string {
    const htmlEl = el as HTMLElement;
    const text = normalizeTextForMatch((htmlEl.innerText || htmlEl.textContent || '').slice(0, 60));
    const aria = normalizeTextForMatch(el.getAttribute('aria-label'));
    const title = normalizeTextForMatch(el.getAttribute('title'));
    return `${selectorHint(el)}|${aria}|${title}|${text}`;
}

function rememberClicked(el: Element): void {
    ensureActionCacheFresh();
    clickedActionKeys.add(getElementActionKey(el));
    if (clickedActionKeys.size > 800) {
        const first = clickedActionKeys.values().next().value;
        if (first) clickedActionKeys.delete(first);
    }
}

function pickNextConnectCandidate(primarySelector: string): Element | null {
    ensureActionCacheFresh();
    const candidates: Element[] = [];

    const pushUnique = (els: Element[]) => {
        for (const el of els) {
            const target = resolveClickTarget(el);
            if (!isVisibleForMatch(target)) continue;
            if (!isInteractable(target)) continue;
            if (candidates.includes(target)) continue;
            candidates.push(target);
        }
    };

    pushUnique(findElements(primarySelector, 120));
    pushUnique(findElements('button[aria-label*="Connect"]', 120));
    pushUnique(findElements('button[aria-label*="Invite"]', 120));
    pushUnique(findElements('text:connect', 120));
    pushUnique(findElements('text:invite', 120));

    for (const c of candidates) {
        const htmlEl = c as HTMLInputElement;
        if (htmlEl.disabled || c.getAttribute('aria-disabled') === 'true') continue;
        if (clickedActionKeys.has(getElementActionKey(c))) continue;
        return c;
    }
    return candidates[0] || null;
}

function pickNextApplyCandidate(primarySelector: string): Element | null {
    ensureActionCacheFresh();
    const candidates: Element[] = [];

    const pushUnique = (els: Element[]) => {
        for (const el of els) {
            const target = resolveClickTarget(el);
            if (!isVisibleForMatch(target)) continue;
            if (!isInteractable(target)) continue;
            if (candidates.includes(target)) continue;
            candidates.push(target);
        }
    };

    pushUnique(findElements(primarySelector, 80));
    pushUnique(findElements('button[aria-label*="Easy Apply"]', 80));
    pushUnique(findElements('button[aria-label*="Apply"]', 80));
    pushUnique(findElements('[data-control-name*="jobdetails_topcard_inapply"]', 80));
    pushUnique(findElements('[data-control-name*="jobdetails_topcard_apply"]', 80));
    pushUnique(findElements('text:easy apply', 80));
    pushUnique(findElements('text:apply', 80));

    for (const c of candidates) {
        const htmlEl = c as HTMLInputElement;
        if (htmlEl.disabled || c.getAttribute('aria-disabled') === 'true') continue;
        if (clickedActionKeys.has(getElementActionKey(c))) continue;
        return c;
    }
    return candidates[0] || null;
}

function findBestScrollableContainer(): HTMLElement | null {
    const all = queryAllSafe('*').slice(0, 1200);
    const candidates = all
        .filter((el) => {
            const htmlEl = el as HTMLElement;
            const scrollable = htmlEl.scrollHeight - htmlEl.clientHeight > 120;
            if (!scrollable) return false;
            if (!isVisibleForMatch(el)) return false;
            try {
                const style = window.getComputedStyle(el);
                return style.overflowY === 'auto' || style.overflowY === 'scroll';
            } catch {
                return false;
            }
        })
        .map((el) => {
            const htmlEl = el as HTMLElement;
            const area = Math.max(1, htmlEl.clientWidth * htmlEl.clientHeight);
            const depth = (() => {
                let d = 0;
                let cur: Element | null = el;
                while (cur && d < 12) {
                    d++;
                    cur = cur.parentElement;
                }
                return d;
            })();
            return { el: htmlEl, score: area + htmlEl.scrollHeight - depth * 10 };
        })
        .sort((a, b) => b.score - a.score);

    return candidates[0]?.el || null;
}

type FillValue = string | number | boolean;
type FillProfile = Record<string, FillValue>;

function isFormControlElement(el: Element): el is HTMLElement {
    return el.matches('input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"]');
}

function getAllFormControls(): HTMLElement[] {
    return queryAllSafe('input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"]')
        .filter(isFormControlElement)
        .filter(isVisibleForMatch);
}

function isRequiredControl(el: HTMLElement): boolean {
    return el.hasAttribute('required') || el.getAttribute('aria-required') === 'true';
}

function isControlFilled(el: HTMLElement): boolean {
    if (el.matches('[contenteditable="true"], [contenteditable=""], [role="textbox"]')) {
        return normalizeTextForMatch(el.textContent).length > 0;
    }
    if (el instanceof HTMLInputElement) {
        if (el.type === 'checkbox' || el.type === 'radio') return el.checked;
        if (el.type === 'file') return false;
        return normalizeTextForMatch(el.value).length > 0;
    }
    if (el instanceof HTMLTextAreaElement) {
        return normalizeTextForMatch(el.value).length > 0;
    }
    if (el instanceof HTMLSelectElement) {
        const val = normalizeTextForMatch(el.value);
        if (!val) return false;
        if (el.selectedIndex <= 0 && /select|choose/.test(normalizeTextForMatch(el.options[0]?.text || ''))) return false;
        return true;
    }
    return false;
}

function extractControlLabel(el: HTMLElement): string {
    const bits: string[] = [];

    const aria = el.getAttribute('aria-label');
    const placeholder = el.getAttribute('placeholder');
    const title = el.getAttribute('title');
    const name = el.getAttribute('name');
    const id = el.getAttribute('id');

    if (aria) bits.push(aria);
    if (placeholder) bits.push(placeholder);
    if (title) bits.push(title);
    if (name) bits.push(name);

    if (id) {
        const forLabel = document.querySelector(`label[for="${CSS.escape(id)}"]`);
        if (forLabel) bits.push((forLabel.textContent || '').trim());
    }

    const closestLabel = el.closest('label');
    if (closestLabel) bits.push((closestLabel.textContent || '').trim());

    const wrapper = el.closest('div, section, form, li');
    if (wrapper) {
        const wrapperLabel = wrapper.querySelector('label, legend, h4, h5, h6');
        if (wrapperLabel) bits.push((wrapperLabel.textContent || '').trim());
    }

    return normalizeTextForMatch(bits.join(' '));
}

function asBoolean(value: FillValue): boolean {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value !== 0;
    const s = normalizeTextForMatch(String(value));
    return ['true', 'yes', 'y', '1', 'ok'].includes(s);
}

function toValueString(value: FillValue): string {
    if (typeof value === 'string') return value;
    if (typeof value === 'number') return String(value);
    return value ? 'Yes' : 'No';
}

function setControlValue(el: HTMLElement, value: FillValue): boolean {
    if (el instanceof HTMLInputElement) {
        if (el.type === 'checkbox') {
            el.checked = asBoolean(value);
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        if (el.type === 'radio') {
            const targetValue = normalizeTextForMatch(toValueString(value));
            const group = el.name
                ? (queryAllSafe(`input[type="radio"][name="${CSS.escape(el.name)}"]`) as HTMLInputElement[])
                : [el];
            const picked = group.find(r => {
                const label = normalizeTextForMatch(
                    (document.querySelector(`label[for="${CSS.escape(r.id)}"]`)?.textContent || '')
                    || r.value
                );
                return label.includes(targetValue) || targetValue.includes(label);
            }) || el;
            picked.checked = true;
            picked.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        if (el.type === 'file') return false;
        el.focus();
        el.value = toValueString(value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
    }

    if (el instanceof HTMLTextAreaElement) {
        el.focus();
        el.value = toValueString(value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
    }

    if (el instanceof HTMLSelectElement) {
        const target = normalizeTextForMatch(toValueString(value));
        let bestIdx = -1;
        for (let i = 0; i < el.options.length; i++) {
            const optionText = normalizeTextForMatch(el.options[i].text);
            const optionVal = normalizeTextForMatch(el.options[i].value);
            if (optionText === target || optionVal === target) {
                bestIdx = i;
                break;
            }
            if (bestIdx < 0 && (optionText.includes(target) || target.includes(optionText))) {
                bestIdx = i;
            }
        }
        if (bestIdx < 0 && el.options.length > 1) bestIdx = 1;
        if (bestIdx >= 0) {
            el.selectedIndex = bestIdx;
            el.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
        }
        return false;
    }

    if (el.matches('[contenteditable="true"], [contenteditable=""], [role="textbox"]')) {
        el.focus();
        el.textContent = toValueString(value);
        el.dispatchEvent(new InputEvent('input', { bubbles: true, data: toValueString(value), inputType: 'insertText' }));
        return true;
    }

    return false;
}

function findControlByLabelText(labelText: string): HTMLElement | null {
    const query = normalizeTextForMatch(labelText);
    if (!query) return null;

    const labels = queryAllSafe('label, legend, span, div').slice(0, 1200);
    for (const labelNode of labels) {
        if (!isVisibleForMatch(labelNode)) continue;
        const text = normalizeTextForMatch(labelNode.textContent);
        if (!text || !text.includes(query)) continue;

        if (labelNode.tagName.toLowerCase() === 'label') {
            const forId = labelNode.getAttribute('for');
            if (forId) {
                const byId = document.getElementById(forId);
                if (byId && isFormControlElement(byId)) return byId;
            }
        }

        const inLabel = labelNode.querySelector('input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"]');
        if (inLabel && isFormControlElement(inLabel)) return inLabel;

        const wrapper = labelNode.closest('div, li, section, form');
        if (wrapper) {
            const near = wrapper.querySelector('input, textarea, select, [contenteditable="true"], [contenteditable=""], [role="textbox"]');
            if (near && isFormControlElement(near)) return near;
        }
    }

    for (const control of getAllFormControls()) {
        const controlLabel = extractControlLabel(control);
        if (controlLabel.includes(query) || query.includes(controlLabel)) return control;
    }
    return null;
}

function lookupProfileValue(label: string, profile: FillProfile): FillValue | undefined {
    const l = normalizeTextForMatch(label);
    const v = (key: string) => profile[key];

    if (/\b(first name|given name)\b/.test(l)) return v('firstName') ?? v('name');
    if (/\b(last name|surname|family name)\b/.test(l)) return v('lastName') ?? v('name');
    if (/\b(full name|name)\b/.test(l)) return v('fullName') ?? v('name');
    if (/\bemail\b/.test(l)) return v('email');
    if (/\b(phone|mobile|contact number)\b/.test(l)) return v('phone');
    if (/\b(location|city|state|country)\b/.test(l)) return v('location');
    if (/\b(linkedin)\b/.test(l)) return v('linkedin');
    if (/\b(portfolio|website|github)\b/.test(l)) return v('portfolio') ?? v('website') ?? v('github');
    if (/\b(experience|years)\b/.test(l)) return v('yearsExperience') ?? v('experience');
    if (/\b(current company|company)\b/.test(l)) return v('company');
    if (/\b(current title|job title|title)\b/.test(l)) return v('title') ?? v('jobTitle');
    if (/\b(salary|compensation|ctc)\b/.test(l)) return v('salary') ?? v('salaryExpectation');
    if (/\b(work authorization|authorized|sponsorship|visa)\b/.test(l)) return v('workAuthorization') ?? v('sponsorship');
    if (/\b(relocate|relocation)\b/.test(l)) return v('relocation');
    if (/\b(remote)\b/.test(l)) return v('remote');
    if (/\b(notice period|joining)\b/.test(l)) return v('noticePeriod');
    return undefined;
}

function fallbackAnswerFor(label: string, control: HTMLElement): FillValue | undefined {
    const l = normalizeTextForMatch(label);
    if (control instanceof HTMLInputElement && (control.type === 'checkbox' || control.type === 'radio')) {
        return true;
    }
    if (/\b(work authorization|authorized|sponsorship|visa|eligible)\b/.test(l)) return true;
    if (/\b(relocate|relocation|remote)\b/.test(l)) return true;
    if (/\b(years|experience)\b/.test(l)) return '3';
    if (/\b(salary|compensation|ctc)\b/.test(l)) return 'Negotiable';
    if (/\b(notice period|joining)\b/.test(l)) return '2 weeks';
    return 'N/A';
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

    const setNativeValue = (field: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void => {
        const proto = Object.getPrototypeOf(field);
        const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
        if (descriptor?.set) descriptor.set.call(field, value);
        else (field as HTMLInputElement).value = value;
    };

    if (clearFirst) {
        if (htmlEl instanceof HTMLInputElement || htmlEl instanceof HTMLTextAreaElement || htmlEl instanceof HTMLSelectElement) {
            setNativeValue(htmlEl, '');
        } else if (htmlEl.isContentEditable) {
            const selection = window.getSelection();
            const range = document.createRange();
            range.selectNodeContents(htmlEl);
            selection?.removeAllRanges();
            selection?.addRange(range);
            try {
                document.execCommand('delete');
            } catch {
                htmlEl.textContent = '';
            }
        }
        htmlEl.dispatchEvent(new Event('input', { bubbles: true }));
        await sleep(50);
    }

    if (htmlEl.isContentEditable) {
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(htmlEl);
        range.collapse(false);
        selection?.removeAllRanges();
        selection?.addRange(range);

        let insertedByCommand = false;
        try {
            insertedByCommand = document.execCommand('insertText', false, text);
        } catch {
            insertedByCommand = false;
        }
        if (!insertedByCommand) {
            htmlEl.textContent = `${htmlEl.textContent || ''}${text}`;
        }
        htmlEl.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
        htmlEl.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (htmlEl instanceof HTMLInputElement || htmlEl instanceof HTMLTextAreaElement || htmlEl instanceof HTMLSelectElement) {
        setNativeValue(htmlEl, text);
        htmlEl.dispatchEvent(new InputEvent('input', { bubbles: true, data: text, inputType: 'insertText' }));
        htmlEl.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
        throw new Error(`Element not typeable: ${selectorHint(htmlEl)}`);
    }
}

function triggerEnterKey(target: HTMLElement): void {
    const eventInit = {
        bubbles: true,
        cancelable: true,
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
    };
    target.dispatchEvent(new KeyboardEvent('keydown', eventInit));
    target.dispatchEvent(new KeyboardEvent('keypress', eventInit));
    target.dispatchEvent(new KeyboardEvent('keyup', eventInit));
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

interface ElementRefEntry {
    element: Element;
    signature: string;
}

const ELEMENT_REF_PATTERN = /^\[?(?:ref=)?#?(e\d+)\]?$/i;
const elementRefRegistry = new Map<string, ElementRefEntry>();
const elementToRef = new WeakMap<Element, string>();
let nextElementRefId = 1;

function getElementSignature(el: Element): string {
    const htmlEl = el as HTMLElement;
    const text = normalizeTextForMatch((htmlEl.innerText || htmlEl.textContent || '').slice(0, 80));
    const aria = normalizeTextForMatch(el.getAttribute('aria-label'));
    const title = normalizeTextForMatch(el.getAttribute('title'));
    const href = normalizeTextForMatch(el.getAttribute('href'));
    return `${el.tagName.toLowerCase()}|${selectorHint(el)}|${text}|${aria}|${title}|${href}`;
}

function parseElementRefToken(value?: string | null): string | null {
    const normalized = sanitizeSelector(value || '');
    const match = normalized.match(ELEMENT_REF_PATTERN);
    return match?.[1]?.toLowerCase() || null;
}

function ensureElementRef(el: Element): string {
    const existing = elementToRef.get(el);
    const signature = getElementSignature(el);
    if (existing) {
        elementRefRegistry.set(existing, { element: el, signature });
        return existing;
    }

    const ref = `e${nextElementRefId++}`;
    elementToRef.set(el, ref);
    elementRefRegistry.set(ref, { element: el, signature });
    return ref;
}

function resolveElementRef(ref: string): Element | null {
    const entry = elementRefRegistry.get(ref);
    if (entry?.element?.isConnected) {
        return entry.element;
    }

    if (!entry) return null;

    for (const candidate of collectElementsIncludingShadow(document, 7000)) {
        if (getElementSignature(candidate) !== entry.signature) continue;
        elementToRef.set(candidate, ref);
        elementRefRegistry.set(ref, {
            element: candidate,
            signature: entry.signature,
        });
        return candidate;
    }

    elementRefRegistry.delete(ref);
    return null;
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

function appendSnapshotLine(lines: string[], state: SnapshotState, line: string): void {
    if (state.truncated) return;
    if (state.chars + line.length + 1 > SNAPSHOT_MAX_CHARS) {
        state.truncated = true;
        return;
    }
    lines.push(line);
    state.chars += line.length + 1;
}

function getLabelTextByIds(ids: string | null): string {
    if (!ids) return '';
    return ids
        .split(/\s+/)
        .map(id => document.getElementById(id))
        .filter(Boolean)
        .map(node => normalizeValue((((node as HTMLElement).innerText || node?.textContent || '').trim()), 120))
        .filter(Boolean)
        .join(' ');
}

function getAssociatedLabelText(el: Element): string {
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
        const fromLabels = Array.from(el.labels || [])
            .map(label => normalizeValue((label.innerText || label.textContent || '').trim(), 120))
            .filter(Boolean)
            .join(' ');
        if (fromLabels) return fromLabels;
    }

    const closestLabel = el.closest('label');
    if (closestLabel) {
        const text = normalizeValue((((closestLabel as HTMLElement).innerText || closestLabel.textContent || '').trim()), 120);
        if (text) return text;
    }

    return '';
}

function getImplicitRole(el: Element): string {
    const tag = el.tagName.toLowerCase();
    if (tag === 'a' && el.getAttribute('href')) return 'link';
    if (tag === 'button' || tag === 'summary') return 'button';
    if (tag === 'select') return (el as HTMLSelectElement).multiple ? 'listbox' : 'combobox';
    if (tag === 'textarea') return 'textbox';
    if (tag === 'img') return 'img';
    if (tag === 'ul' || tag === 'ol') return 'list';
    if (tag === 'li') return 'listitem';
    if (tag === 'nav') return 'navigation';
    if (tag === 'main') return 'main';
    if (tag === 'header') return 'banner';
    if (tag === 'footer') return 'contentinfo';
    if (tag === 'section') return 'region';
    if (tag === 'article') return 'article';
    if (tag === 'aside') return 'complementary';
    if (tag === 'form') return 'form';
    if (tag === 'dialog') return 'dialog';
    if (tag === 'table') return 'table';
    if (tag === 'tr') return 'row';
    if (tag === 'th') return 'columnheader';
    if (tag === 'td') return 'cell';
    if (/^h[1-6]$/.test(tag)) return 'heading';

    if (tag === 'input') {
        const input = el as HTMLInputElement;
        const type = (input.type || 'text').toLowerCase();
        if (type === 'checkbox') return 'checkbox';
        if (type === 'radio') return 'radio';
        if (type === 'range') return 'slider';
        if (['button', 'submit', 'reset', 'image'].includes(type)) return 'button';
        return 'textbox';
    }

    return '';
}

function getAriaRole(el: Element): string {
    return el.getAttribute('role') || getImplicitRole(el);
}

function getAccessibleName(el: Element): string {
    const ariaLabel = el.getAttribute('aria-label');
    if (ariaLabel) return normalizeValue(ariaLabel, 120);

    const labelledBy = getLabelTextByIds(el.getAttribute('aria-labelledby'));
    if (labelledBy) return labelledBy;

    const associatedLabel = getAssociatedLabelText(el);
    if (associatedLabel) return associatedLabel;

    const htmlEl = el as HTMLElement;
    if (el instanceof HTMLInputElement) {
        const type = (el.type || 'text').toLowerCase();
        if (['button', 'submit', 'reset'].includes(type) && el.value) return normalizeValue(el.value, 120);
        if (type !== 'password' && el.value && !['checkbox', 'radio'].includes(type)) {
            return normalizeValue(el.value, 120);
        }
        if (el.placeholder) return normalizeValue(el.placeholder, 120);
    }

    if (el instanceof HTMLTextAreaElement) {
        if (el.value) return normalizeValue(el.value, 120);
        if (el.placeholder) return normalizeValue(el.placeholder, 120);
    }

    if (el instanceof HTMLSelectElement) {
        const selected = Array.from(el.selectedOptions || [])
            .map(option => option.textContent?.trim())
            .filter(Boolean)
            .join(', ');
        if (selected) return normalizeValue(selected, 120);
    }

    const alt = el.getAttribute('alt');
    if (alt) return normalizeValue(alt, 120);

    const text = normalizeValue((htmlEl.innerText || htmlEl.textContent || '').trim(), 120);
    if (text) return text;

    const title = el.getAttribute('title');
    if (title) return normalizeValue(title, 120);

    return '';
}

function isAriaRelevantNode(el: Element): boolean {
    const role = getAriaRole(el);
    if (role) return true;
    if (el.getAttribute('aria-label') || el.getAttribute('data-testid')) return true;
    const text = directText(el, 160);
    return text.length >= 3 && text.length <= 120;
}

function getAriaNodeFlags(el: Element, role: string): string[] {
    const flags: string[] = [];
    const htmlEl = el as HTMLInputElement;

    if (htmlEl.disabled || el.getAttribute('aria-disabled') === 'true') flags.push('disabled');
    if (el.getAttribute('aria-expanded') === 'true') flags.push('expanded');
    if (el.getAttribute('aria-selected') === 'true') flags.push('selected');
    if (el.getAttribute('aria-pressed') === 'true') flags.push('pressed');
    if (el.getAttribute('aria-checked') === 'true') flags.push('checked');
    if (el.getAttribute('aria-current')) flags.push(`current=${normalizeValue(el.getAttribute('aria-current') || 'true', 40)}`);

    if (role === 'heading') {
        const headingLevel = Number(el.tagName.toLowerCase().slice(1)) || Number(el.getAttribute('aria-level') || 0);
        if (headingLevel > 0) flags.push(`level=${headingLevel}`);
    }

    if ((el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)
        && !(el instanceof HTMLInputElement && el.type === 'password')) {
        const value = 'value' in el ? String(el.value || '') : '';
        if (value && normalizeTextForMatch(value) !== normalizeTextForMatch(getAccessibleName(el))) {
            flags.push(`value="${normalizeValue(value, 60)}"`);
        }
    }

    return flags;
}

function formatAriaSnapshotLine(el: Element): string {
    const role = getAriaRole(el) || 'text';
    const name = getAccessibleName(el);
    const ref = ensureElementRef(el);
    const flags = getAriaNodeFlags(el, role);
    const parts = [role];
    if (name) parts.push(`"${normalizeValue(name, 120)}"`);
    for (const flag of flags) {
        parts.push(`[${flag}]`);
    }
    parts.push(`[${ref}]`);
    return parts.join(' ');
}

function walkAriaSnapshot(
    node: Element,
    maxDepth: number,
    depth: number,
    indentLevel: number,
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

    const includeNode = depth <= 1 ? (Boolean(getAriaRole(node)) || isAriaRelevantNode(node)) : isAriaRelevantNode(node);
    const children = Array.from(node.children) as Element[];

    if (includeNode) {
        state.nodes++;
        const indent = '  '.repeat(indentLevel);
        appendSnapshotLine(lines, state, `${indent}- ${formatAriaSnapshotLine(node)}`);
    }

    const childLimit = depth === 0 ? SNAPSHOT_MAX_CHILDREN * 2 : SNAPSHOT_MAX_CHILDREN;
    let visited = 0;
    for (const child of children) {
        if (visited >= childLimit) break;
        visited++;
        walkAriaSnapshot(
            child,
            maxDepth,
            depth + 1,
            includeNode ? indentLevel + 1 : indentLevel,
            state,
            lines,
        );
        if (state.truncated) break;
    }

    if (children.length > visited && includeNode && !state.truncated) {
        const indent = '  '.repeat(indentLevel + 1);
        appendSnapshotLine(lines, state, `${indent}- note "${children.length - visited} more children"`);
    }
}

function getAriaSnapshot(root: Element = document.body, maxDepth = 5): string {
    const state: SnapshotState = { nodes: 0, chars: 0, truncated: false };
    const lines: string[] = [];
    const isPageRoot = root === document.body;

    if (isPageRoot) {
        appendSnapshotLine(lines, state, `- document "${normalizeValue(document.title || location.href, 120)}"`);
    }

    walkAriaSnapshot(root, maxDepth, 0, isPageRoot ? 1 : 0, state, lines);

    if (state.truncated) {
        lines.push(`${isPageRoot ? '  ' : ''}- note "snapshot truncated for efficiency"`);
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
            if ((selector.toLowerCase().includes('connect') || selector.toLowerCase().includes('invite'))) {
                const candidate = pickNextConnectCandidate(selector);
                if (candidate) found = candidate;
            }
            if ((selector.toLowerCase().includes('apply'))) {
                const candidate = pickNextApplyCandidate(selector);
                if (candidate) found = candidate;
            }
            const element = found ? resolveClickTarget(found) : null;
            if (!element) return `Element not found: ${selector}`;
            const htmlEl = element as HTMLInputElement;
            if (htmlEl.disabled || element.getAttribute('aria-disabled') === 'true') {
                return `Element found but disabled: ${selector}`;
            }
            highlightElement(element, '#4ade80');
            await simulateClick(element);
            rememberClicked(element);
            const text = (element as HTMLElement).textContent?.trim().slice(0, 50) || element.tagName;
            return `Clicked: "${text}" (${element.tagName.toLowerCase()}, ${ensureElementRef(element)})`;
        }

        case 'dom_type': {
            const selector = sanitizeSelector(args.selector as string);
            const text = args.text as string;
            const clearFirst = args.clearFirst !== false;
            const pressEnter = args.pressEnter === true || args.submit === true;

            const triedSelectors = [
                selector,
                ...deriveTypeFallbackSelectors(selector),
                ...deriveFallbackSelectors(selector),
            ].map(sanitizeSelector).filter(Boolean);

            let element: Element | null = null;
            for (const candidateSelector of triedSelectors) {
                const found = findElement(candidateSelector);
                const resolved = found ? resolveTypeTarget(found) : null;
                if (resolved) {
                    element = resolved;
                    break;
                }
                const many = findElements(candidateSelector, 25);
                for (const m of many) {
                    const resolvedMany = resolveTypeTarget(m);
                    if (resolvedMany) {
                        element = resolvedMany;
                        break;
                    }
                }
                if (element) break;
            }

            if (!element) return `Element not found: ${selector}`;
            if (isTypingBlocked(element)) return `Element found but not editable: ${selector}`;
            highlightElement(element, '#60a5fa');
            await simulateType(element, text, clearFirst);
            if (pressEnter) {
                triggerEnterKey(element as HTMLElement);
                await sleep(120);
            }
            return `Typed "${text.slice(0, 40)}${text.length > 40 ? '...' : ''}" into ${selectorHint(element)} [${ensureElementRef(element)}]${pressEnter ? ' + Enter' : ''}`;
        }

        case 'dom_scroll': {
            const direction = args.direction as string;
            const amount = (args.amount as number) || 500;
            const beforeY = window.scrollY;
            switch (direction) {
                case 'up': window.scrollBy({ top: -amount, behavior: 'smooth' }); break;
                case 'down': window.scrollBy({ top: amount, behavior: 'smooth' }); break;
                case 'top': window.scrollTo({ top: 0, behavior: 'smooth' }); break;
                case 'bottom': window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); break;
            }
            await sleep(350);
            const afterY = window.scrollY;

            let fallbackUsed = false;
            if (Math.abs(afterY - beforeY) < 6 && direction !== 'top' && direction !== 'bottom') {
                const container = findBestScrollableContainer();
                if (container) {
                    fallbackUsed = true;
                    const beforeTop = container.scrollTop;
                    if (direction === 'up') container.scrollTop -= amount;
                    if (direction === 'down') container.scrollTop += amount;
                    await sleep(250);
                    const afterTop = container.scrollTop;
                    return `Scrolled ${direction} by ${amount}px in container (${selectorHint(container)}), ${beforeTop}px -> ${afterTop}px`;
                }
            }

            return `Scrolled ${direction} by ${amount}px${fallbackUsed ? ' (fallback)' : ''}. Page: ${document.body.scrollHeight}px total, at ${window.scrollY}px`;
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
                    ref: ensureElementRef(el),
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

        case 'dom_fill_form': {
            const rawProfile = args.profile as FillProfile | string | undefined;
            let profile: FillProfile = {};
            if (typeof rawProfile === 'string') {
                try {
                    const parsed = JSON.parse(rawProfile);
                    if (parsed && typeof parsed === 'object') {
                        profile = parsed as FillProfile;
                    }
                } catch {
                    profile = {};
                }
            } else if (rawProfile && typeof rawProfile === 'object') {
                profile = rawProfile as FillProfile;
            }
            const fieldAnswers = (args.fieldAnswers as Array<{ label?: string; selector?: string; value?: FillValue }> | undefined) || [];
            const requiredOnly = args.requiredOnly !== false;
            const autoAnswerUnknown = args.autoAnswerUnknown !== false;

            let filled = 0;
            let skipped = 0;
            const explicitMisses: string[] = [];

            for (const fa of fieldAnswers) {
                const selector = fa.selector ? sanitizeSelector(fa.selector) : '';
                const target = selector
                    ? (findElement(selector) as HTMLElement | null)
                    : (fa.label ? findControlByLabelText(fa.label) : null);
                const control = target ? resolveTypeTarget(target) as HTMLElement : null;
                if (!control || !isFormControlElement(control) || !isVisibleForMatch(control)) {
                    explicitMisses.push(fa.label || fa.selector || 'unknown');
                    continue;
                }
                if (fa.value === undefined) {
                    explicitMisses.push(fa.label || fa.selector || 'unknown');
                    continue;
                }
                if (setControlValue(control, fa.value)) {
                    filled++;
                }
            }

            const controls = getAllFormControls();
            for (const control of controls) {
                if (requiredOnly && !isRequiredControl(control)) continue;
                if (isControlFilled(control)) continue;

                const label = extractControlLabel(control);
                let answer = lookupProfileValue(label, profile);
                if (answer === undefined && autoAnswerUnknown) {
                    answer = fallbackAnswerFor(label, control);
                }
                if (answer === undefined) {
                    skipped++;
                    continue;
                }
                if (setControlValue(control, answer)) {
                    filled++;
                } else {
                    skipped++;
                }
            }

            const miss = explicitMisses.length > 0 ? ` Explicit unmatched: ${explicitMisses.slice(0, 5).join(', ')}` : '';
            return `Form fill completed: filled ${filled}, skipped ${skipped}, controls scanned ${controls.length}.${miss}`;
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
            const root = selectorArg ? (findElement(selectorArg) || document.body) : document.body;
            const snapshot = getAriaSnapshot(root as Element, maxDepth);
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
