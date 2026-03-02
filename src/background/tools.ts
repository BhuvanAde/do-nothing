/** DOM tool definitions for the LLM (OpenAI function-calling format) */

export const DOM_TOOL_DEFINITIONS = [
  {
    type: 'function' as const,
    function: {
      name: 'dom_query',
      description: 'Query the page for elements matching a CSS selector. Returns count and a short list of nodes (tag, text, role).',
      parameters: {
        type: 'object',
        properties: { selector: { type: 'string', description: 'CSS selector' } },
        required: ['selector'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'dom_click',
      description: 'Click an element. Use selector (CSS) or selectorOrIndex (number from snapshot).',
      parameters: {
        type: 'object',
        properties: {
          selectorOrIndex: {
            type: 'string',
            description: 'CSS selector or numeric index from DOM snapshot (e.g. 0, 1, 2)',
          },
        },
        required: ['selectorOrIndex'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'dom_type',
      description: 'Focus and type text into an input, textarea, or contenteditable element.',
      parameters: {
        type: 'object',
        properties: {
          selectorOrIndex: { type: 'string', description: 'CSS selector or index from snapshot' },
          text: { type: 'string', description: 'Text to type' },
        },
        required: ['selectorOrIndex', 'text'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'dom_scroll',
      description: 'Scroll the page or a specific element.',
      parameters: {
        type: 'object',
        properties: {
          x: { type: 'number', description: 'Horizontal scroll amount' },
          y: { type: 'number', description: 'Vertical scroll amount' },
          selector: { type: 'string', description: 'Optional: CSS selector of scrollable element' },
        },
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'dom_wait',
      description: 'Wait for a delay (e.g. to avoid rate limits). Max 10000ms.',
      parameters: {
        type: 'object',
        properties: { ms: { type: 'number', description: 'Milliseconds to wait' } },
        required: ['ms'],
      },
    },
  },
  {
    type: 'function' as const,
    function: {
      name: 'dom_extract_text',
      description: 'Extract text content from all elements matching a selector (e.g. to filter by role or title).',
      parameters: {
        type: 'object',
        properties: { selector: { type: 'string', description: 'CSS selector' } },
        required: ['selector'],
      },
    },
  },
];
