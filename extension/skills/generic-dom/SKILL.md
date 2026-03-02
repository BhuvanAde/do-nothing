---
name: generic-dom
description: "Generic DOM actions on any page: click, type, scroll, query, extract text. Use when the task is not site-specific (e.g. 'click the blue button', 'fill the form')."
---

# Generic DOM Skill

Use this skill for any page when the user asks to do something with the DOM that is not specific to LinkedIn, Behance, or job boards (e.g. "click the Submit button", "scroll down", "fill in the search box with X").

## Tools

- **dom_query(selector)**: Find elements. Use the DOM snapshot to choose a selector (e.g. `button`, `input[type="text"]`, `#submit`).
- **dom_click(selectorOrIndex)**: Click. Use index from snapshot (0-based) or CSS selector.
- **dom_type(selectorOrIndex, text)**: Type into an input, textarea, or contenteditable.
- **dom_scroll(x, y)**: Scroll the page. Use positive y to scroll down.
- **dom_wait(ms)**: Pause (e.g. after navigation or to wait for content).
- **dom_extract_text(selector)**: Get text from elements (e.g. to find which link says "Next").

## Workflow

1. Rely on the DOM snapshot in the runtime context to see interactive elements and their indices.
2. Prefer indices when the snapshot clearly identifies the element (e.g. "button at index 5").
3. Use selectors when you need to target by type or ID (e.g. `input#email`).
4. For multi-step tasks (e.g. fill form then submit), do one tool call at a time and use the tool result before proceeding.

## Cautions

- Do not assume success; report what the tool returned.
- On form submit or navigation, the page may reload; the next run will have a new snapshot.
