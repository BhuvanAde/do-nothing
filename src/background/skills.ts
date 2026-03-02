/**
 * Skills loader: list and load skill markdown from extension bundle, build summary for system prompt.
 */

const SKILL_NAMES = ['linkedin', 'behance', 'generic-dom', 'linkedin-hiring', 'job-boards', 'recruiting'];

export async function getSkillsSummary(): Promise<string> {
  const summaries: string[] = [];
  for (const name of SKILL_NAMES) {
    try {
      const url = chrome.runtime.getURL(`skills/${name}/SKILL.md`);
      const res = await fetch(url);
      if (!res.ok) continue;
      const text = await res.text();
      const desc = extractDescription(text);
      if (desc) summaries.push(`- **${name}**: ${desc}`);
    } catch {
      // Skill file may not exist yet
    }
  }
  if (summaries.length === 0) {
    return 'No skills loaded. Use DOM tools to query, click, type, scroll, and wait on the current page.';
  }
  return summaries.join('\n');
}

export async function getSkillContent(name: string): Promise<string | null> {
  try {
    const url = chrome.runtime.getURL(`skills/${name}/SKILL.md`);
    const res = await fetch(url);
    if (!res.ok) return null;
    return res.text();
  } catch {
    return null;
  }
}

function extractDescription(text: string): string | null {
  const match = text.match(/^---\s*\n[\s\S]*?description:\s*["']?([^"'\n]+)["']?/m);
  return match ? match[1].trim() : null;
}
