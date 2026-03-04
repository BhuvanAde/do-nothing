# Contributing to Do Nothing

Thanks for contributing. This project is built for practical browser automation, and contributions that improve reliability, clarity, and day-to-day utility are especially valuable.

## What You Can Contribute

- New skills for daily workflows (social, productivity, data, automation).
- Improvements to DOM action reliability.
- Better prompts/system guidance.
- UI/UX improvements for sidepanel tabs.
- Documentation, examples, and troubleshooting guides.
- Bug fixes and performance improvements.

## Development Setup

```bash
git clone https://github.com/BhuvanAde/do-nothing.git
cd do-nothing
npm install
npm run build
```

Load `dist/` in `chrome://extensions` (Developer mode -> Load unpacked).

## Contribution Workflow

```mermaid
flowchart LR
    I[Open issue / pick task] --> B[Create branch]
    B --> C[Implement changes]
    C --> T[Build + manual test in extension]
    T --> D[Update docs if behavior changed]
    D --> P[Open PR]
    P --> R[Review + merge]
```

## Branch & PR Guidelines

- Use focused branches: `feat/skill-linkedin-invite`, `fix/voice-typing-state`.
- Keep PR scope tight.
- Include problem statement, approach, and screenshots/GIFs when UI changes.
- Mention any trade-offs or known limitations.

## Add a New Skill (Day-to-Day Task Automation)

Primary file: `src/background/skills.ts`

Each skill needs:

- `id` (unique stable key)
- `name` and `description`
- `icon` (must exist in `ICON_MAP` inside `src/sidepanel/components/SkillsPanel.tsx`)
- `category` (`social`, `productivity`, `data`, `automation`)
- `matchUrls` (regex list)
- `examplePrompts` (practical, user-facing)
- `systemPrompt` (clear execution policy)
- `actions` (capabilities it expects)

### Skill Integration Checklist

1. Add skill object to `SKILLS` in `skills.ts`.
2. Add icon mapping in `SkillsPanel.tsx` if using a new icon token.
3. Confirm relevance logic works for target URLs (`getSkillsForUrl`).
4. Verify intent inference (`inferSkillForMessage`) with realistic prompts.
5. Test manually on target site with at least 3 prompts.
6. Update README if this is a user-visible major capability.

### Skill Design Tips

- Write system prompts with concrete DOM patterns and fallback selectors.
- Prefer progress-safe strategies (batch, verify, avoid blind repetition).
- Include clear stop conditions to avoid loops.
- Keep prompts aligned with existing tool names (`dom_click`, `dom_type`, etc.).

## Testing Expectations

Minimum before opening a PR:

```bash
npm run build
```

Manual checks:

- Extension loads from `dist/`.
- Sidepanel tabs render and interact correctly.
- Target workflow executes end-to-end without regressions.
- Errors are surfaced clearly in the UI.

## Code Quality Expectations

- Keep changes minimal and cohesive.
- Preserve existing architecture patterns.
- Avoid introducing fragile selectors or site-specific hacks without fallbacks.
- Add comments only where logic is non-obvious.

## Reporting Bugs

Include:

- Browser + version
- Extension version / commit hash
- Reproduction steps
- Expected vs actual behavior
- Console logs (background + sidepanel + tab) when possible

## Documentation Contributions

For docs changes, keep:

- Examples realistic and copy-paste friendly
- Architecture docs synced with real code flow
- New behavior reflected in README + ARCHITECTURE where relevant

---

## Support & Community

- Buy me a coffee: [☕ buymeacoffee.com/bhuvan_ade](https://buymeacoffee.com/bhuvan_ade)
- Star this repo: [⭐ github.com/BhuvanAde/do-nothing](https://github.com/BhuvanAde/do-nothing)
