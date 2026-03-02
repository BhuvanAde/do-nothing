/**
 * Storage layer: long-term memory, history, session.
 * Uses chrome.storage.local with callback API so it works in service workers.
 */

import { STORAGE_KEYS, DEFAULT_MODELS, type SessionMessage, type ProviderId } from './types';

const DEFAULT_MEMORY = '';
const DEFAULT_API_KEY = '';

function get<T>(key: string): Promise<T> {
  return new Promise((resolve) => {
    chrome.storage.local.get(key, (result) => {
      resolve(result[key] as T);
    });
  });
}

function set(items: Record<string, unknown>): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.set(items, () => resolve());
  });
}

export async function getApiKey(): Promise<string> {
  const v = await get<string>(STORAGE_KEYS.API_KEY);
  return typeof v === 'string' ? v : DEFAULT_API_KEY;
}

export async function setApiKey(key: string): Promise<void> {
  await set({ [STORAGE_KEYS.API_KEY]: key.trim() });
}

export async function getProvider(): Promise<ProviderId> {
  const v = await get<string>(STORAGE_KEYS.PROVIDER);
  return v === 'gemini' || v === 'openai' ? v : 'openai';
}

export async function setProvider(provider: ProviderId): Promise<void> {
  await set({ [STORAGE_KEYS.PROVIDER]: provider });
}

export async function getModel(): Promise<string> {
  const v = await get<string>(STORAGE_KEYS.MODEL);
  const str = typeof v === 'string' ? v.trim() : '';
  if (str) return str;
  const provider = await getProvider();
  return DEFAULT_MODELS[provider];
}

export async function setModel(model: string): Promise<void> {
  await set({ [STORAGE_KEYS.MODEL]: model.trim() });
}
const DEFAULT_HISTORY: string[] = [];
const DEFAULT_SESSION: SessionMessage[] = [];
const MAX_HISTORY_ENTRIES = 500;
const MAX_SESSION_MESSAGES = 100;

export async function getLongTermMemory(): Promise<string> {
  const raw = await get<string>(STORAGE_KEYS.MEMORY_LONG_TERM);
  return (raw as string) ?? DEFAULT_MEMORY;
}

export async function setLongTermMemory(content: string): Promise<void> {
  await set({ [STORAGE_KEYS.MEMORY_LONG_TERM]: content });
}

export async function getHistory(): Promise<string[]> {
  const raw = await get<unknown>(STORAGE_KEYS.MEMORY_HISTORY);
  return Array.isArray(raw) ? raw : DEFAULT_HISTORY;
}

export async function appendHistory(entry: string): Promise<void> {
  const history = await getHistory();
  const stamped = entry.trim();
  if (!stamped) return;
  const next = [...history, stamped].slice(-MAX_HISTORY_ENTRIES);
  await set({ [STORAGE_KEYS.MEMORY_HISTORY]: next });
}

export async function getSession(): Promise<SessionMessage[]> {
  const raw = await get<unknown>(STORAGE_KEYS.SESSION);
  if (!Array.isArray(raw)) return DEFAULT_SESSION;
  return raw as SessionMessage[];
}

export async function setSession(messages: SessionMessage[]): Promise<void> {
  const trimmed = messages.slice(-MAX_SESSION_MESSAGES);
  await set({ [STORAGE_KEYS.SESSION]: trimmed });
}

export async function appendSessionMessage(message: SessionMessage): Promise<void> {
  const session = await getSession();
  const next = [...session, { ...message, timestamp: message.timestamp ?? new Date().toISOString() }].slice(
    -MAX_SESSION_MESSAGES
  );
  await setSession(next);
}

export async function getLastConsolidatedIndex(): Promise<number> {
  const n = await get<number>(STORAGE_KEYS.LAST_CONSOLIDATED_INDEX);
  return typeof n === 'number' && n >= 0 ? n : 0;
}

export async function setLastConsolidatedIndex(index: number): Promise<void> {
  await set({ [STORAGE_KEYS.LAST_CONSOLIDATED_INDEX]: index });
}
