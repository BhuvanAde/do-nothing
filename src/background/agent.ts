/**
 * Agent loop: build context, call LLM, execute tool calls via content script, optionally consolidate memory.
 */

import * as storage from '../storage';
import { buildSystemPrompt, buildRuntimeContext } from './context';
import { getSkillsSummary } from './skills';
import { chat, type ChatMessage } from './llm';
import { DOM_TOOL_DEFINITIONS } from './tools';
import { getDomSnapshot, runDomAction } from './contentBridge';
import { maybeConsolidate } from './consolidate';
import type { SessionMessage } from '../storage/types';

const MAX_ITERATIONS = 25;

function domSnapshotToText(snapshot: { url: string; title: string; nodes: Array<{ tag: string; role?: string; text?: string; index: number; selector?: string }> }): string {
  const lines = snapshot.nodes.map(
    (n) => `  [${n.index}] ${n.tag}${n.role ? ` role=${n.role}` : ''} ${n.text ? `"${n.text.slice(0, 60)}"` : ''} ${n.selector ?? ''}`
  );
  return lines.join('\n');
}

function sessionToChatMessages(session: SessionMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const m of session) {
    if (m.role === 'user') {
      out.push({ role: 'user', content: m.content });
    } else if (m.role === 'assistant') {
      if (m.content) out.push({ role: 'assistant', content: m.content });
      if (m.toolCalls?.length) {
        out.push({
          role: 'assistant',
          content: null,
          tool_calls: m.toolCalls.map((tc) => ({
            id: tc.id,
            type: 'function' as const,
            function: { name: tc.name, arguments: typeof tc.args === 'string' ? tc.args : JSON.stringify(tc.args ?? {}) },
          })),
        });
        for (const tr of m.toolResults ?? []) {
          out.push({
            role: 'tool',
            content: typeof tr.result === 'string' ? tr.result : JSON.stringify(tr.result),
            tool_call_id: tr.id,
          });
        }
      }
    }
  }
  return out;
}

export async function runAgent(userQuery: string): Promise<{ success: boolean; message: string; finalContent?: string }> {
  let apiKey: string;
  try {
    apiKey = await storage.getApiKey();
  } catch (e) {
    return { success: false, message: `Settings error: ${e instanceof Error ? e.message : String(e)}. Try reopening Settings and saving again.` };
  }
  if (!apiKey) {
    return { success: false, message: 'Please set your API key in Settings (click the extension icon → Options, or open from the link below).' };
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return { success: false, message: 'No active tab. Switch to a normal webpage tab and try again.' };
  } catch {
    return { success: false, message: 'Could not access active tab.' };
  }

  let snapshot: Awaited<ReturnType<typeof getDomSnapshot>>;
  try {
    snapshot = await getDomSnapshot();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { success: false, message: msg || 'Failed to get page snapshot. Open a normal website (e.g. google.com) in this tab and try again.' };
  }

  await storage.appendSessionMessage({ role: 'user', content: userQuery });

  const [longTermMemory, skillsSummary, session, provider, model] = await Promise.all([
    storage.getLongTermMemory(),
    getSkillsSummary(),
    storage.getSession(),
    storage.getProvider(),
    storage.getModel(),
  ]);

  const systemPrompt = buildSystemPrompt({ longTermMemory, skillsSummary });
  const runtimeContext = buildRuntimeContext({
    url: snapshot.url,
    title: snapshot.title,
    domSnapshotText: domSnapshotToText(snapshot),
  });

  // Session now includes the current user message; use all but last for history so we can add runtime + query in order
  const historySession = session.length > 0 && session[session.length - 1].role === 'user' && session[session.length - 1].content === userQuery
    ? session.slice(0, -1)
    : session;
  const history: ChatMessage[] = sessionToChatMessages(historySession);
  const toolDefs = DOM_TOOL_DEFINITIONS.map((t) => ({
    type: 'function' as const,
    function: {
      name: t.function.name,
      description: t.function.description,
      parameters: t.function.parameters,
    },
  }));

  const messages: ChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...history,
    { role: 'user', content: runtimeContext + '\n\nUser query: ' + userQuery },
  ];

  let lastContent: string | null = null;
  let iterations = 0;

  while (iterations < MAX_ITERATIONS) {
    iterations++;
    const response = await chat({
      apiKey,
      provider,
      model,
      messages,
      tools: toolDefs,
    });

    if (response.content) {
      lastContent = response.content;
      messages.push({ role: 'assistant', content: response.content });
      await storage.appendSessionMessage({
        role: 'assistant',
        content: response.content,
      });
    }

    if (response.toolCalls.length === 0) {
      void maybeConsolidate(apiKey);
      return {
        success: true,
        message: lastContent ?? 'Done.',
        finalContent: lastContent ?? undefined,
      };
    }

    const toolResults: Array<{ id: string; result: string }> = [];
    for (const tc of response.toolCalls) {
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(tc.arguments);
      } catch {
        // ignore
      }
      const result = await runDomAction(tc.name, args);
      const resultStr = result.data != null ? JSON.stringify({ ...result, data: result.data }) : JSON.stringify(result);
      toolResults.push({ id: tc.id, result: resultStr });
      messages.push({
        role: 'tool',
        content: resultStr,
        tool_call_id: tc.id,
      });
    }

    await storage.appendSessionMessage({
      role: 'assistant',
      content: '',
      toolCalls: response.toolCalls.map((tc) => ({ id: tc.id, name: tc.name, args: tc.arguments })),
      toolResults,
    });
  }

  void maybeConsolidate(apiKey);
  return {
    success: true,
    message: lastContent ?? 'Stopped after max iterations.',
    finalContent: lastContent ?? undefined,
  };
}
