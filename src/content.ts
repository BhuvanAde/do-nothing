/**
 * Do-nothing content script.
 * Listens for background messages: GET_DOM_SNAPSHOT and DOM_ACTION (dom_query, dom_click, dom_type, dom_scroll, dom_wait, dom_extract_text).
 */

import { getDomSnapshot, domQuery, domClick, domType, domScroll, domWait, domExtractText } from './content/dom';
import type { ContentRequest } from './content/messages';

const ACTION_DELAY_MS = 1200;

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, Math.min(ms, 10000)));
}

chrome.runtime.onMessage.addListener(
  (
    request: ContentRequest,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (response: unknown) => void
  ) => {
    if (request.type === 'GET_DOM_SNAPSHOT') {
      const snapshot = getDomSnapshot();
      sendResponse({ type: 'DOM_SNAPSHOT', payload: snapshot });
      return true;
    }

    if (request.type === 'DOM_ACTION') {
      const { name, params } = request;
      (async () => {
        await delay(ACTION_DELAY_MS);
        let result: { ok: boolean; message: string; data?: unknown };
        try {
          switch (name) {
            case 'dom_query':
              result = domQuery(String(params.selector ?? ''));
              break;
            case 'dom_click': {
              const so = params.selectorOrIndex;
              const clickRef = typeof so === 'number' ? so : (typeof so === 'string' && /^\d+$/.test(so) ? parseInt(so, 10) : String(so ?? ''));
              result = domClick(clickRef);
              break;
            }
            case 'dom_type': {
              const so = params.selectorOrIndex;
              const typeRef = typeof so === 'number' ? so : (typeof so === 'string' && /^\d+$/.test(so) ? parseInt(so, 10) : String(so ?? ''));
              result = domType(typeRef, String(params.text ?? ''));
              break;
            }
            case 'dom_scroll':
              result = domScroll({
                x: typeof params.x === 'number' ? params.x : undefined,
                y: typeof params.y === 'number' ? params.y : undefined,
                selector: typeof params.selector === 'string' ? params.selector : undefined,
              });
              break;
            case 'dom_wait':
              result = await domWait(typeof params.ms === 'number' ? params.ms : 1000);
              break;
            case 'dom_extract_text':
              result = domExtractText(String(params.selector ?? ''));
              break;
            default:
              result = { ok: false, message: `Unknown action: ${name}` };
          }
        } catch (e) {
          result = { ok: false, message: String(e) };
        }
        sendResponse({ type: 'DOM_ACTION_RESULT', payload: result });
      })();
      return true;
    }

    sendResponse({ type: 'DOM_ACTION_RESULT', payload: { ok: false, message: 'Unknown request' } });
    return false;
  }
);
