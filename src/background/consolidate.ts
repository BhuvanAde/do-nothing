/**
 * Memory consolidation: send recent session to LLM with save_memory tool; append history, update long-term memory.
 */

import * as storage from '../storage';
import { chat } from './llm';
import type { SessionMessage } from '../storage/types';

const SAVE_MEMORY_TOOL = [
  {
    type: 'function' as const,
    function: {
      name: 'save_memory',
      description: 'Save the memory consolidation result.',
      parameters: {
        type: 'object',
        properties: {
          history_entry: {
            type: 'string',
            description:
              'A short paragraph (2-5 sentences) summarizing key events/decisions. Start with [YYYY-MM-DD HH:MM].',
          },
          memory_update: {
            type: 'string',
            description:
              'Full updated long-term memory as markdown. Include all existing facts plus new ones. Return unchanged if nothing new.',
          },
        },
        required: ['history_entry', 'memory_update'],
      },
    },
  },
];

const MEMORY_WINDOW = 30;
const CONSOLIDATE_THRESHOLD = 12;

function sessionToLines(messages: SessionMessage[]): string[] {
  const lines: string[] = [];
  for (const m of messages) {
    const ts = m.timestamp?.slice(0, 16).replace('T', ' ') ?? '?';
    const content = m.content?.trim();
    if (content) lines.push(`[${ts}] ${m.role.toUpperCase()}: ${content.slice(0, 200)}`);
  }
  return lines;
}

export async function maybeConsolidate(apiKey: string): Promise<boolean> {
  const [session, lastConsolidated] = await Promise.all([
    storage.getSession(),
    storage.getLastConsolidatedIndex(),
  ]);
  const unconsolidated = session.length - lastConsolidated;
  if (session.length <= MEMORY_WINDOW / 2 || unconsolidated < CONSOLIDATE_THRESHOLD) {
    return true;
  }
  const keepCount = Math.floor(MEMORY_WINDOW / 2);
  const toProcess = session.slice(lastConsolidated, session.length - keepCount);
  if (toProcess.length === 0) return true;

  const currentMemory = await storage.getLongTermMemory();
  const prompt = `Process this conversation and call the save_memory tool with your consolidation.

## Current Long-term Memory
${currentMemory || '(empty)'}

## Conversation to Process
${sessionToLines(toProcess).join('\n')}`;

  const [provider, model] = await Promise.all([storage.getProvider(), storage.getModel()]);

  try {
    const response = await chat({
      apiKey,
      provider,
      model,
      messages: [
        {
          role: 'system',
          content:
            'You are a memory consolidation agent. Call the save_memory tool with your consolidation of the conversation.',
        },
        { role: 'user', content: prompt },
      ],
      tools: SAVE_MEMORY_TOOL,
    });

    if (response.toolCalls.length === 0) return false;
    const tc = response.toolCalls[0];
    let args: { history_entry?: string; memory_update?: string };
    try {
      args = JSON.parse(tc.arguments) as { history_entry?: string; memory_update?: string };
    } catch {
      return false;
    }
    if (args.history_entry) {
      await storage.appendHistory(args.history_entry.trim());
    }
    if (args.memory_update != null && args.memory_update !== currentMemory) {
      await storage.setLongTermMemory(args.memory_update);
    }
    await storage.setLastConsolidatedIndex(session.length - keepCount);
    return true;
  } catch {
    return false;
  }
}
