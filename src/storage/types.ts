/** Session message for conversation history */
export interface SessionMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
  /** Tool calls and results for assistant turns */
  toolCalls?: Array<{ id: string; name: string; args: unknown }>;
  toolResults?: Array<{ id: string; result: string }>;
  timestamp?: string;
}

/** LLM provider identifier */
export type ProviderId = 'openai' | 'gemini';

/** Storage keys */
export const STORAGE_KEYS = {
  API_KEY: 'apiKey',
  PROVIDER: 'provider',
  MODEL: 'model',
  MEMORY_LONG_TERM: 'memory_long_term',
  MEMORY_HISTORY: 'memory_history',
  SESSION: 'session',
  LAST_CONSOLIDATED_INDEX: 'last_consolidated_index',
} as const;

/** Default model per provider */
export const DEFAULT_MODELS: Record<ProviderId, string> = {
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.5-flash',
};

/** Gemini models supported by Google AI API generateContent (v1beta). */
export const GEMINI_MODEL_IDS: readonly string[] = [
  'gemini-2.5-pro',
  'gemini-2.5-flash',
  'gemini-2.0-flash',
  'gemini-2.0-flash-lite',
  'gemini-1.5-flash',
  'gemini-1.5-flash-8b',
  'gemini-1.5-pro',
  'gemini-1.5-pro-002',
  'gemini-1.0-pro',
  'gemini-1.0-pro-002',
  'gemini-1.0-flash',
] as const;
