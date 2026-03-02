---
name: linkedin-hiring
description: "LinkedIn hiring: job search, save jobs, apply, candidate search. Use DOM tools to navigate jobs and applications."
---

# LinkedIn Hiring Skill

Use when the user is on LinkedIn Jobs or Recruiter and wants to search jobs, save jobs, apply, or search candidates.

## DOM patterns

- **Job cards / list**: Query list items or cards containing job title, company. Use snapshot to find "Save", "Apply", "Easy Apply" buttons.
- **Apply button**: Often `button` with text "Apply" or "Easy Apply". Click by index or selector.
- **Save job**: Button or icon for saving; use snapshot to find it.
- **Search/filters**: `input` for keywords, location; use `dom_type` to fill and then find submit/search button.

## Workflow

1. Get snapshot to see job list and buttons.
2. For "apply to 10 jobs": find Apply buttons (e.g. by text or aria-label), click with `dom_wait` between each. If a modal opens, fill or dismiss as needed (use snapshot after each step).
3. For "save these jobs": find Save controls and click with delays.

## Cautions

- Use 1–2 s delay between apply/save actions. Do not claim results before tool returns.
