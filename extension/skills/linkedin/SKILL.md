---
name: linkedin
description: "LinkedIn outreach: follow, connect, message; filter by job title (e.g. UX designer). Use DOM tools to find profile cards, role text, and Connect/Follow buttons."
---

# LinkedIn Outreach Skill

Use this skill when the user is on LinkedIn (e.g. search results, connections, feed) and wants to follow/connect/message people, often filtered by role (e.g. "UX designers").

## DOM patterns (LinkedIn)

- **Profile cards / results**: Often in `[data-control-name]` or list items with actor names. Use `dom_query` with selectors like `button[aria-label*="Follow"]`, `button[aria-label*="Connect"]`, or look for cards with job title text.
- **Role / headline text**: Usually in a span or div near the name. Use `dom_extract_text` on a container selector to get names and headlines, then filter by text (e.g. "UX designer", "Designer").
- **Connect / Follow buttons**: `button[aria-label="Follow"]`, `button[aria-label="Connect"]`, or button text "Connect" / "Follow". Use snapshot indices or CSS selectors.
- **Message input**: For InMail or connection message, look for `textarea` or `[contenteditable]` in a modal.

## Workflow

1. **Snapshot**: Use the DOM snapshot to see interactive elements and their indices.
2. **Filter by role**: If user says "UX designers", use `dom_extract_text` on card containers to get text, or `dom_query` to find elements containing that text. Match indices to buttons.
3. **Click Follow/Connect**: Use `dom_click` with the index or selector of the button. Add `dom_wait` (1500–2000 ms) between clicks to avoid rate limits.
4. **Limit**: For "follow 50", click up to 50 with waits between each. Prefer doing in batches (e.g. scroll, get new snapshot, continue).

## Cautions

- LinkedIn may throttle or restrict automation. Use 1–2 second delays between actions.
- Prefer confirming with the user for bulk actions (e.g. "I'll follow up to 50 people with 2s delay").
- Do not claim success until the tool returns; report actual results (e.g. "Clicked 50 Follow buttons").
