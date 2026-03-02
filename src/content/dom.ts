/**
 * DOM snapshot and action helpers for content script.
 * Compact representation for LLM context; actions for tool execution.
 */

export interface DomNode {
  tag: string;
  role?: string;
  text?: string;
  placeholder?: string;
  type?: string;
  selector?: string;
  index: number;
  visible?: boolean;
}

const MAX_NODES = 400;
const MAX_TEXT_LEN = 80;

function isVisible(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  const style = window.getComputedStyle(el);
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    style.visibility !== 'hidden' &&
    style.display !== 'none' &&
    style.opacity !== '0'
  );
}

function getRole(el: Element): string | undefined {
  const role = el.getAttribute('role');
  if (role) return role;
  const tag = el.tagName.toLowerCase();
  if (tag === 'button' || tag === 'a' || tag === 'input') return tag;
  return undefined;
}

/** Build a compact DOM snapshot for the LLM (interactive elements + structure) */
export function getDomSnapshot(): { url: string; title: string; nodes: DomNode[] } {
  const interactive =
    'a, button, [role="button"], input, textarea, [contenteditable="true"], [onclick], [data-testid], [aria-label]';
  const elements = document.querySelectorAll(interactive);
  const nodes: DomNode[] = [];
  const seen = new Set<Element>();

  elements.forEach((el, i) => {
    if (nodes.length >= MAX_NODES) return;
    if (seen.has(el)) return;
    seen.add(el);

    const tag = el.tagName.toLowerCase();
    let text: string | undefined;
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
      text = el.value?.slice(0, MAX_TEXT_LEN) || undefined;
    } else {
      text = (el.textContent?.trim().slice(0, MAX_TEXT_LEN) || undefined);
    }
    const placeholder =
      el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
        ? (el.placeholder?.slice(0, MAX_TEXT_LEN) || undefined)
        : undefined;
    const type = el instanceof HTMLInputElement ? el.type : undefined;
    const role = getRole(el);
    const visible = isVisible(el);

    // Generate a simple selector for later use (prefer id, then aria-label, then tag + index)
    let selector = '';
    if (el.id && !el.id.includes(' ')) {
      selector = `#${el.id}`;
    } else {
      const idx = Array.from(document.querySelectorAll(tag)).indexOf(el);
      selector = `${tag}:nth-of-type(${idx + 1})`;
    }

    nodes.push({
      tag,
      role,
      text: text || undefined,
      placeholder,
      type,
      selector,
      index: i,
      visible: visible,
    });
  });

  return {
    url: window.location.href,
    title: document.title,
    nodes,
  };
}

/** Resolve a selector or index to an element (from snapshot context) */
function resolveElement(selectorOrIndex: string | number): Element | null {
  if (typeof selectorOrIndex === 'number') {
    const interactive =
      'a, button, [role="button"], input, textarea, [contenteditable="true"]';
    const list = document.querySelectorAll(interactive);
    return list[selectorOrIndex] ?? null;
  }
  try {
    return document.querySelector(selectorOrIndex);
  } catch {
    return null;
  }
}

export interface DomActionResult {
  ok: boolean;
  message: string;
  data?: unknown;
}

export function domQuery(selector: string): DomActionResult {
  try {
    const list = document.querySelectorAll(selector);
    const nodes = Array.from(list).slice(0, 50).map((el, i) => ({
      index: i,
      tag: el.tagName.toLowerCase(),
      text: el.textContent?.trim().slice(0, 100),
      role: el.getAttribute('role') ?? undefined,
    }));
    return { ok: true, message: `Found ${list.length} element(s)`, data: { count: list.length, nodes } };
  } catch (e) {
    return { ok: false, message: String(e) };
  }
}

export function domClick(selectorOrIndex: string | number): DomActionResult {
  const el = resolveElement(selectorOrIndex);
  if (!el) return { ok: false, message: 'Element not found' };
  (el as HTMLElement).click();
  return { ok: true, message: 'Clicked' };
}

export function domType(selectorOrIndex: string | number, text: string): DomActionResult {
  const el = resolveElement(selectorOrIndex);
  if (!el) return { ok: false, message: 'Element not found' };
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    el.focus();
    el.value = text;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    return { ok: true, message: 'Typed' };
  }
  if (el.getAttribute('contenteditable') === 'true') {
    (el as HTMLElement).focus();
    document.execCommand('insertText', false, text);
    return { ok: true, message: 'Typed' };
  }
  return { ok: false, message: 'Element is not an input or contenteditable' };
}

export function domScroll(options: { x?: number; y?: number; selector?: string }): DomActionResult {
  try {
    if (options.selector) {
      const el = document.querySelector(options.selector);
      if (el) {
        el.scrollBy(options.x ?? 0, options.y ?? 0);
        return { ok: true, message: 'Scrolled element' };
      }
      return { ok: false, message: 'Element not found' };
    }
    window.scrollBy(options.x ?? 0, options.y ?? 0);
    return { ok: true, message: 'Scrolled page' };
  } catch (e) {
    return { ok: false, message: String(e) };
  }
}

export function domWait(ms: number): Promise<DomActionResult> {
  return new Promise((resolve) => {
    setTimeout(() => resolve({ ok: true, message: `Waited ${ms}ms` }), Math.min(ms, 10000));
  });
}

export function domExtractText(selector: string): DomActionResult {
  try {
    const list = document.querySelectorAll(selector);
    const texts = Array.from(list).slice(0, 100).map((el) => el.textContent?.trim() ?? '');
    return { ok: true, message: `Extracted ${texts.length} text(s)`, data: { texts } };
  } catch (e) {
    return { ok: false, message: String(e) };
  }
}
