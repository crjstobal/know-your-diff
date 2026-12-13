// Detects pull requests written by AI coding agents, from the signals those
// agents leave behind: commit trailers, branch prefixes and bot authors.

const AGENTS = [
  { name: 'Claude Code', trailer: /co-authored-by:\s*claude\b|generated with \[?claude code/i, branch: /^claude\// },
  { name: 'Codex', trailer: /co-authored-by:\s*(openai )?codex\b|generated (with|by) codex/i, branch: /^codex\// },
  { name: 'GitHub Copilot', trailer: /co-authored-by:\s*copilot\b/i, branch: /^copilot\// },
  { name: 'Rovo Dev', trailer: /co-authored-by:\s*rovo dev\b|generated (with|by) rovo dev/i, branch: /^rovo-?dev\// },
  { name: 'Cursor', trailer: /co-authored-by:\s*cursor\b|generated (with|by) cursor/i, branch: /^cursor\// },
  { name: 'Devin', trailer: /co-authored-by:\s*devin\b/i, branch: /^devin\// },
  { name: 'Kiro', trailer: /co-authored-by:\s*kiro\b/i, branch: /^kiro\// },
];

/**
 * @param {{ branch?: string, authorType?: string, authorName?: string, commitMessages?: string[], extraBranchPrefixes?: string[] }} pr
 * @returns {{ agent: string|null, signals: string[] }}
 */
export function detectAgentAuthorship({ branch = '', authorType = 'user', authorName = '', commitMessages = [], extraBranchPrefixes = [] }) {
  const signals = [];
  let agent = null;
  const b = branch.toLowerCase();
  for (const a of AGENTS) {
    const trailerHits = commitMessages.filter((m) => a.trailer.test(m)).length;
    if (trailerHits) {
      signals.push(`${trailerHits} commit(s) carry a ${a.name} trailer`);
      agent ??= a.name;
    }
    if (a.branch.test(b)) {
      signals.push(`branch "${branch}" uses the ${a.name} prefix`);
      agent ??= a.name;
    }
  }
  for (const p of extraBranchPrefixes.filter(Boolean)) {
    if (b.startsWith(p.toLowerCase())) {
      signals.push(`branch "${branch}" matches the configured agent prefix "${p}"`);
      agent ??= 'AI agent';
    }
  }
  if (authorType && authorType !== 'user') {
    signals.push(`opened by a ${authorType} account${authorName ? ` (${authorName})` : ''}`);
    agent ??= authorName || 'automation';
  }
  return { agent, signals };
}
