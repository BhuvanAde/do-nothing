/**
 * Send messages to the content script in the active tab; get DOM snapshot or run DOM actions.
 */

export interface DomSnapshot {
  url: string;
  title: string;
  nodes: Array<{ tag: string; role?: string; text?: string; index: number; selector?: string }>;
}

function isTabInjectable(url: string | undefined): boolean {
  if (!url || !url.startsWith('http')) return false;
  return true;
}

export async function getActiveTab(): Promise<chrome.tabs.Tab> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error('No active tab');
  return tab;
}

export async function getActiveTabId(): Promise<number> {
  const tab = await getActiveTab();
  return tab.id!;
}

export async function getDomSnapshot(): Promise<DomSnapshot> {
  const tab = await getActiveTab();
  const tabId = tab.id!;
  const url = tab.url || '';

  if (!isTabInjectable(url)) {
    throw new Error(
      'Switch to a normal webpage tab first (e.g. google.com or linkedin.com). The current tab cannot be used.'
    );
  }

  async function tryInjectAndGet(): Promise<unknown> {
    try {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
    } catch {
      throw new Error(
        'Could not load the extension on this page. Open a new tab with google.com (or another website) and try again.'
      );
    }
    await new Promise((r) => setTimeout(r, 250));
    return chrome.tabs.sendMessage(tabId, { type: 'GET_DOM_SNAPSHOT' });
  }

  let response: unknown;
  try {
    response = await chrome.tabs.sendMessage(tabId, { type: 'GET_DOM_SNAPSHOT' });
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : String(e);
    if (errMsg.includes('Receiving end does not exist') || errMsg.includes('Could not establish connection')) {
      response = await tryInjectAndGet();
    } else {
      throw e;
    }
  }
  if (response && typeof response === 'object' && 'type' in response && (response as { type: string }).type === 'DOM_SNAPSHOT' && 'payload' in response) {
    return (response as { payload: DomSnapshot }).payload;
  }
  const msg = response && typeof response === 'object' && 'payload' in response
    ? String((response as { payload?: { message?: unknown } }).payload?.message ?? '')
    : '';
  throw new Error(msg || 'Failed to get DOM snapshot');
}

export async function runDomAction(
  name: string,
  params: Record<string, unknown>
): Promise<{ ok: boolean; message: string; data?: unknown }> {
  const tabId = await getActiveTabId();
  let response: unknown;
  try {
    response = await chrome.tabs.sendMessage(tabId, { type: 'DOM_ACTION', name, params });
  } catch (e) {
    const errMsg = e instanceof Error ? e.message : String(e);
    if (errMsg.includes('Receiving end does not exist') || errMsg.includes('Could not establish connection')) {
      await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
      await new Promise((r) => setTimeout(r, 250));
      response = await chrome.tabs.sendMessage(tabId, { type: 'DOM_ACTION', name, params });
    } else {
      throw e;
    }
  }
  if (response && typeof response === 'object' && 'type' in response && (response as { type: string }).type === 'DOM_ACTION_RESULT' && 'payload' in response) {
    return (response as { payload: { ok: boolean; message: string; data?: unknown } }).payload;
  }
  throw new Error('No result from content script');
}
