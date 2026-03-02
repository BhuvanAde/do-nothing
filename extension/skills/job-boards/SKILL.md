---
name: job-boards
description: "Job boards (Indeed, etc.): apply, save, add note. Use DOM tools with site-specific selectors for apply/save buttons and forms."
---

# Job Boards Skill

Use when the user is on a job board (Indeed, Glassdoor, etc.) and wants to apply, save jobs, or add notes. Selectors vary by site; use the DOM snapshot to identify buttons and forms.

## General approach

- **Apply**: Look for "Apply", "Apply now", "Quick apply" buttons. Use `dom_query` and `dom_click` with delays.
- **Save**: Bookmark/save icons or links; click by index or selector from snapshot.
- **Forms**: Use `dom_type` to fill inputs (e.g. email, cover letter), then `dom_click` submit. Use snapshot to find input indices.

## Workflow

1. Snapshot the page to see structure.
2. Match user intent (apply/save/note) to elements. Use `dom_extract_text` if you need to filter by job title or company.
3. Execute with `dom_wait` between actions (1–2 s).

## Cautions

- Site structure changes; rely on snapshot and tool results. Report what was done, not what you assume.
