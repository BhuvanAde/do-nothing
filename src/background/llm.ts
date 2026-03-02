/**
 * LLM client: OpenAI and Gemini (Google AI) with API key, provider, and model from storage.
 */

import type { ProviderId } from '../storage/types';

const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: Array<{ id: string; type: 'function'; function: { name: string; arguments: string } }>;
  tool_call_id?: string;
  name?: string;
}

export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

export interface ChatResponse {
  content: string | null;
  toolCalls: ToolCall[];
}

export interface ChatOptions {
  apiKey: string;
  provider: ProviderId;
  model: string;
  messages: ChatMessage[];
  tools?: Array<{ type: 'function'; function: { name: string; description?: string; parameters?: unknown } }>;
}

export async function chat(options: ChatOptions): Promise<ChatResponse> {
  const { provider } = options;
  if (provider === 'gemini') {
    return chatGemini(options);
  }
  return chatOpenAI(options);
}

async function chatOpenAI(options: ChatOptions): Promise<ChatResponse> {
  const { apiKey, model, messages, tools } = options;
  const body: Record<string, unknown> = {
    model,
    messages: messages.map((m) => {
      const msg: Record<string, unknown> = { role: m.role };
      if (m.content != null) msg.content = m.content;
      if (m.tool_calls?.length) msg.tool_calls = m.tool_calls;
      if (m.tool_call_id != null) msg.tool_call_id = m.tool_call_id;
      if (m.name != null) msg.name = m.name;
      return msg;
    }),
    max_tokens: 4096,
  };
  if (tools?.length) {
    body.tools = tools;
    body.tool_choice = 'auto';
  }

  const res = await fetch(OPENAI_CHAT_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`OpenAI request failed: ${res.status} ${err}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id: string;
          type: 'function';
          function: { name: string; arguments: string };
        }>;
      };
    }>;
  };

  const choice = data.choices?.[0]?.message;
  if (!choice) throw new Error('No message in OpenAI response');

  const toolCalls: ToolCall[] = (choice.tool_calls ?? []).map((tc) => ({
    id: tc.id,
    name: tc.function.name,
    arguments: tc.function.arguments,
  }));

  return {
    content: choice.content ?? null,
    toolCalls,
  };
}

// Gemini (Google AI Studio) generateContent API
type GeminiPart = { text?: string } | { functionCall?: { name: string; args?: Record<string, unknown> } } | { functionResponse?: { name: string; response?: Record<string, unknown> } };

function buildGeminiContents(messages: ChatMessage[]): { systemInstruction?: { parts: GeminiPart[] }; contents: Array<{ role: string; parts: GeminiPart[] }> } {
  let systemInstruction: { parts: GeminiPart[] } | undefined;
  const contents: Array<{ role: string; parts: GeminiPart[] }> = [];
  let currentRole: string | null = null;
  let currentParts: GeminiPart[] = [];
  let lastToolCallNames: Map<string, string> = new Map();

  const flush = (role: string, parts: GeminiPart[]) => {
    if (parts.length) contents.push({ role, parts });
  };

  for (const m of messages) {
    if (m.role === 'system') {
      const text = m.content?.trim();
      if (text) systemInstruction = { parts: [{ text }] };
      continue;
    }
    if (m.role === 'user') {
      flush(currentRole ?? 'user', currentParts);
      currentRole = 'user';
      currentParts = m.content != null ? [{ text: m.content }] : [];
      continue;
    }
    if (m.role === 'assistant') {
      flush(currentRole ?? 'user', currentParts);
      currentRole = 'model';
      if (m.tool_calls?.length) {
        lastToolCallNames = new Map(m.tool_calls.map((tc) => [tc.id, tc.function.name]));
        currentParts = m.tool_calls.map((tc) => ({
          functionCall: {
            name: tc.function.name,
            args: (() => {
              try {
                return JSON.parse(tc.function.arguments) as Record<string, unknown>;
              } catch {
                return {};
              }
            })(),
          },
        }));
      } else if (m.content) {
        currentParts = [{ text: m.content }];
      } else {
        currentParts = [];
      }
      continue;
    }
    if (m.role === 'tool' && m.tool_call_id != null) {
      flush(currentRole ?? 'user', currentParts);
      currentRole = 'user';
      const fnName = lastToolCallNames.get(m.tool_call_id) ?? m.tool_call_id;
      let parsed: unknown;
      try {
        parsed = typeof m.content === 'string' ? JSON.parse(m.content) : m.content;
      } catch {
        parsed = { result: m.content };
      }
      const response = typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : { result: String(parsed) };
      currentParts = [{ functionResponse: { name: fnName, response } }];
      continue;
    }
  }
  flush(currentRole ?? 'user', currentParts);
  return { systemInstruction, contents };
}

function openApiParamsToGemini(parameters: unknown): { type: string; properties?: Record<string, unknown>; required?: string[] } {
  if (parameters == null || typeof parameters !== 'object') return { type: 'object' };
  const p = parameters as Record<string, unknown>;
  return {
    type: (p.type as string) ?? 'object',
    properties: p.properties as Record<string, unknown> | undefined,
    required: p.required as string[] | undefined,
  };
}

async function chatGemini(options: ChatOptions): Promise<ChatResponse> {
  const { apiKey, model, messages, tools } = options;
  const { systemInstruction, contents } = buildGeminiContents(messages);

  const body: Record<string, unknown> = {
    systemInstruction: systemInstruction ?? undefined,
    contents,
    generationConfig: {
      maxOutputTokens: 4096,
      temperature: 0.1,
    },
  };

  if (tools?.length) {
    body.tools = [
      {
        functionDeclarations: tools.map((t) => ({
          name: t.function.name,
          description: t.function.description ?? '',
          parameters: openApiParamsToGemini(t.function.parameters),
        })),
      },
    ];
  }

  const modelId = model.replace(/^models\//, '');
  const url = `${GEMINI_BASE}/${modelId}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Gemini request failed: ${res.status} ${err}`);
  }

  const data = (await res.json()) as {
    candidates?: Array<{
      content?: {
        role?: string;
        parts?: GeminiPart[];
      };
    }>;
    error?: { message?: string };
  };

  if (data.error?.message) throw new Error(`Gemini: ${data.error.message}`);

  const candidate = data.candidates?.[0]?.content;
  if (!candidate?.parts?.length) {
    return { content: null, toolCalls: [] };
  }

  const toolCalls: ToolCall[] = [];
  let content: string | null = null;

  for (const part of candidate.parts) {
    if ('text' in part && part.text) content = (content ?? '') + part.text;
    if ('functionCall' in part && part.functionCall) {
      const fc = part.functionCall;
      toolCalls.push({
        id: `fc-${toolCalls.length}-${Date.now()}`,
        name: fc.name,
        arguments: typeof fc.args === 'object' && fc.args !== null ? JSON.stringify(fc.args) : '{}',
      });
    }
  }

  return {
    content: content?.trim() || null,
    toolCalls,
  };
}
