---
name: behance
description: "Behance: follow users, like projects, message; filter by role or description in profile."
---

# Behance Skill

Use this skill when the user is on Behance (project pages, profiles, search) and wants to follow users, like projects, or message, optionally filtered by role/description.

## DOM patterns (Behance)

- **Follow buttons**: Look for buttons or links with text "Follow", or `button` / `a` with follow-related class or aria-label. Use DOM snapshot to find indices.
- **Like / appreciate**: Often a heart or "Appreciate" button. Query by text or aria-label.
- **User cards**: Grid or list of project owners; role/description may be in a subtitle. Use `dom_extract_text` to get text and filter (e.g. "UX", "Designer").
- **Message**: If Behance has a message flow, look for `textarea` or message modal.

## Workflow

1. Get DOM snapshot to see current page structure.
2. To filter by role: use `dom_query` or `dom_extract_text` on card/container selectors, then map indices to Follow/Like buttons.
3. Use `dom_click` with `dom_wait` (1–2 s) between actions to avoid rate limits.
4. For "follow 50 people who are UX designers", find cards with that text, then click Follow on each with delays.

## Cautions

- Add delays (1–2 s) between follow/like actions.
- Report what was done after each tool result; do not predict outcomes.
