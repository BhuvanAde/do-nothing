/** Message types between background and content script */

export type ContentRequest =
  | { type: 'GET_DOM_SNAPSHOT' }
  | { type: 'DOM_ACTION'; name: string; params: Record<string, unknown> };

export type ContentResponse =
  | { type: 'DOM_SNAPSHOT'; payload: { url: string; title: string; nodes: unknown[] } }
  | { type: 'DOM_ACTION_RESULT'; payload: { ok: boolean; message: string; data?: unknown } };
