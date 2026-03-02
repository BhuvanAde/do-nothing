// Content script — DOM interaction engine
// Injected into all pages, receives commands from background service worker

// Listen for DOM action commands from background
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.type === 'EXECUTE_DOM_ACTION') {
        handleDomAction(message.action, message.args, message.requestId)
            .then(result => {
                chrome.runtime.sendMessage({
                    type: 'DOM_ACTION_RESULT',
                    requestId: message.requestId,
                    result,
                });
            })
            .catch(err => {
                chrome.runtime.sendMessage({
                    type: 'DOM_ACTION_RESULT',
                    requestId: message.requestId,
                    result: `Error: ${err.message}`,
                });
            });
    }
    return true;
});

// Smart element finder — supports CSS, XPath, and text-based selection
function findElement(selector: string): Element | null {
    // Text-based matching
    if (selector.startsWith('text:')) {
        const searchText = selector.slice(5).trim().toLowerCase();
        const walker = document.createTreeWalker(
            document.body,
            NodeFilter.SHOW_ELEMENT,
            {
                acceptNode: (node) => {
                    const el = node as HTMLElement;
                    const text = el.textContent?.trim().toLowerCase() || '';
                    const directText = Array.from(el.childNodes)
                        .filter(n => n.nodeType === Node.TEXT_NODE)
                        .map(n => n.textContent?.trim())
                        .join(' ')
                        .toLowerCase();

                    if (
                        directText.includes(searchText) ||
                        el.getAttribute('aria-label')?.toLowerCase().includes(searchText) ||
                        el.getAttribute('title')?.toLowerCase().includes(searchText) ||
                        el.getAttribute('placeholder')?.toLowerCase().includes(searchText)
                    ) {
                        return NodeFilter.FILTER_ACCEPT;
                    }
                    return NodeFilter.FILTER_SKIP;
                },
            }
        );

        const results: Element[] = [];
        let node: Node | null;
        while ((node = walker.nextNode())) {
            results.push(node as Element);
        }

        // Prefer interactive elements
        const interactive = results.find(
            el => ['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) ||
                el.getAttribute('role') === 'button' ||
                el.getAttribute('tabindex') !== null
        );
        return interactive || results[0] || null;
    }

    // XPath
    if (selector.startsWith('//') || selector.startsWith('(//')) {
        const result = document.evaluate(
            selector, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null
        );
        return result.singleNodeValue as Element | null;
    }

    // CSS selector
    try {
        return document.querySelector(selector);
    } catch {
        return null;
    }
}

// Find all matching elements
function findElements(selector: string, limit = 20): Element[] {
    if (selector.startsWith('text:')) {
        const searchText = selector.slice(5).trim().toLowerCase();
        const all = Array.from(document.body.querySelectorAll('*'));
        return all
            .filter(el => {
                const text = el.textContent?.trim().toLowerCase() || '';
                return text.includes(searchText);
            })
            .slice(0, limit);
    }

    try {
        return Array.from(document.querySelectorAll(selector)).slice(0, limit);
    } catch {
        return [];
    }
}

// Simulate human-like click
async function simulateClick(element: Element): Promise<void> {
    const el = element as HTMLElement;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    await sleep(200);

    // Dispatch mouse events in order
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

    // Also try native click as fallback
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

    // Type character by character for contenteditable, batch for inputs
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

// DOM snapshot — simplified DOM tree
function getSnapshot(root: Element = document.body, maxDepth = 5, currentDepth = 0): string {
    if (currentDepth >= maxDepth) return '';

    const tag = root.tagName.toLowerCase();
    const skipTags = ['script', 'style', 'noscript', 'svg', 'path', 'meta', 'link'];
    if (skipTags.includes(tag)) return '';

    const attrs: string[] = [];
    const importantAttrs = ['id', 'class', 'href', 'src', 'type', 'name', 'placeholder',
        'aria-label', 'role', 'value', 'title', 'alt', 'data-testid'];
    for (const attr of importantAttrs) {
        const val = root.getAttribute(attr);
        if (val) {
            // Truncate long values
            const truncated = val.length > 60 ? val.slice(0, 60) + '...' : val;
            attrs.push(`${attr}="${truncated}"`);
        }
    }

    const attrStr = attrs.length > 0 ? ' ' + attrs.join(' ') : '';

    // Get direct text content (not children's text)
    const directText = Array.from(root.childNodes)
        .filter(n => n.nodeType === Node.TEXT_NODE)
        .map(n => n.textContent?.trim())
        .filter(Boolean)
        .join(' ')
        .slice(0, 80);

    const textStr = directText ? ` "${directText}"` : '';

    // Check visibility
    const style = window.getComputedStyle(root);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        return '';
    }

    const indent = '  '.repeat(currentDepth);
    let result = `${indent}<${tag}${attrStr}>${textStr}\n`;

    // Recurse into children
    const children = Array.from(root.children);
    const maxChildren = 30;
    for (const child of children.slice(0, maxChildren)) {
        const childStr = getSnapshot(child, maxDepth, currentDepth + 1);
        if (childStr) result += childStr;
    }
    if (children.length > maxChildren) {
        result += `${indent}  ... (${children.length - maxChildren} more children)\n`;
    }

    return result;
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
    requestId: string
): Promise<string> {
    switch (action) {
        case 'dom_click': {
            const selector = args.selector as string;
            const element = findElement(selector);
            if (!element) return `Element not found: ${selector}`;
            highlightElement(element, '#4ade80');
            await simulateClick(element);
            const text = (element as HTMLElement).textContent?.trim().slice(0, 50) || element.tagName;
            return `Clicked: "${text}" (${element.tagName.toLowerCase()})`;
        }

        case 'dom_type': {
            const selector = args.selector as string;
            const text = args.text as string;
            const clearFirst = args.clearFirst !== false;
            const element = findElement(selector);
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
            return `Scrolled ${direction} by ${amount}px. Page height: ${document.body.scrollHeight}px, current position: ${window.scrollY}px`;
        }

        case 'dom_extract': {
            const selector = args.selector as string;
            const limit = (args.limit as number) || 20;
            const elements = findElements(selector, limit);
            if (elements.length === 0) return `No elements found: ${selector}`;
            const texts = elements.map((el, i) => {
                const text = (el as HTMLElement).textContent?.trim().slice(0, 200) || '';
                return `[${i + 1}] ${text}`;
            });
            return `Found ${elements.length} elements:\n${texts.join('\n')}`;
        }

        case 'dom_extract_list': {
            const containerSelector = args.containerSelector as string;
            const fields = args.fields as Array<{ name: string; selector: string; attribute?: string }>;
            const containers = findElements(containerSelector, 50);
            if (containers.length === 0) return `No containers found: ${containerSelector}`;

            const items = containers.map((container, i) => {
                const item: Record<string, string> = {};
                for (const field of fields) {
                    const el = container.querySelector(field.selector);
                    if (el) {
                        item[field.name] = field.attribute
                            ? (el.getAttribute(field.attribute) || '')
                            : (el.textContent?.trim() || '');
                    }
                }
                return `[${i + 1}] ${JSON.stringify(item)}`;
            });

            return `Extracted ${items.length} items:\n${items.join('\n')}`;
        }

        case 'dom_wait': {
            const selector = args.selector as string;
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
            // Truncate if too long
            const maxLen = 15000;
            const truncated = snapshot.length > maxLen
                ? snapshot.slice(0, maxLen) + '\n... (truncated)'
                : snapshot;
            return truncated;
        }

        default:
            return `Unknown action: ${action}`;
    }
}

// Signal that content script is ready
console.log('Do Nothing content script loaded');
