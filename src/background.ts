/**
 * Do-nothing background service worker.
 * Uses long-lived port so popup gets the result without "message channel closed" error.
 */

import { runAgent } from './background/agent';

chrome.runtime.onInstalled.addListener(() => {
  console.log('Do-nothing extension installed.');
});

chrome.runtime.onConnect.addListener((port) => {
  port.onMessage.addListener((msg: { type?: string; query?: string }) => {
    if (msg.type !== 'RUN_QUERY' || typeof msg.query !== 'string') return;
    runAgent(msg.query)
      .then((r) => {
        try {
          port.postMessage(r);
        } catch (_) {}
      })
      .catch((err: unknown) => {
        try {
          port.postMessage({
            success: false,
            message: err instanceof Error ? err.message : String(err),
          });
        } catch (_) {}
      });
  });
  port.onDisconnect.addListener(() => {
    // Port closed (e.g. popup closed). Nothing to do.
  });
});
