// Finds Jira work item keys (PAY-123) in PR titles, branch names and commit messages,
// the same convention Atlassian's own Bitbucket-Jira integration uses.

const KEY_RE = /\b([A-Z][A-Z0-9_]{1,9}-[1-9]\d*)\b/g;

/** @param {...(string|null|undefined)} sources */
export function extractIssueKeys(...sources) {
  const keys = new Set();
  for (const s of sources) {
    if (!s) continue;
    for (const m of String(s).toUpperCase().matchAll(KEY_RE)) keys.add(m[1]);
  }
  return [...keys];
}

/**
 * Pull acceptance criteria out of a Jira description given as plain text.
 * Looks for a heading such as "Acceptance criteria" and returns what follows it;
 * falls back to the whole description, trimmed.
 */
export function extractAcceptanceCriteria(description, maxChars = 4000) {
  const text = (description || '').trim();
  if (!text) return '';
  const m = text.match(/acceptance criteria\s*:?\s*\n([\s\S]*)/i);
  return (m ? m[1] : text).trim().slice(0, maxChars);
}

/** Flatten Atlassian Document Format (Jira Cloud descriptions) to plain text. */
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  const inner = (node.content || []).map(adfToText).join('');
  const block = ['paragraph', 'heading', 'listItem', 'codeBlock', 'blockquote'];
  if (node.type === 'listItem') return `- ${inner.trim()}\n`;
  if (node.type === 'hardBreak') return '\n';
  return block.includes(node.type) ? `${inner}\n` : inner;
}
