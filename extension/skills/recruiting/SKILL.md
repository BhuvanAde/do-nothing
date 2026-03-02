---
name: recruiting
description: "Recruiting / ATS: site-specific steps for application or candidate outreach. Use DOM tools to navigate application flows or outreach forms."
---

# Recruiting / ATS Skill

Use when the user is on an ATS (applicant tracking system), recruiting platform, or job application flow and wants to apply, send outreach, or manage candidates. Site structure varies; use the DOM snapshot to find buttons and forms.

## Workflow

1. Snapshot the page to see application/outreach UI (buttons, inputs, modals).
2. For applications: find "Apply", "Submit", or "Next" buttons; fill inputs with dom_type if needed; use dom_click with dom_wait between steps.
3. For outreach: find message/compose UI, fill with dom_type, submit with dom_click.
4. Always use 1–2 s delay between actions and report what the tool returned.

## Cautions

- Do not assume success; report tool results. Sites change; rely on the snapshot and tool output.
