// Parses a unified diff (as returned by Bitbucket's /diff endpoint) and builds
// a size-bounded excerpt for the question generator, sensitive files first.

/**
 * @typedef {{ header: string, lines: string[] }} Hunk
 * @typedef {{ path: string, oldPath: string|null, added: number, removed: number, binary: boolean, hunks: Hunk[] }} FileDiff
 */

/** @returns {FileDiff[]} */
export function parseUnifiedDiff(text) {
  const files = [];
  let file = null;
  let hunk = null;
  for (const line of (text || '').split('\n')) {
    if (line.startsWith('diff --git ')) {
      const m = line.match(/^diff --git a\/(.+?) b\/(.+)$/);
      file = { path: m ? m[2] : '', oldPath: m ? m[1] : null, added: 0, removed: 0, binary: false, hunks: [] };
      hunk = null;
      files.push(file);
      continue;
    }
    if (!file) continue;
    if (line.startsWith('Binary files ')) {
      file.binary = true;
    } else if (line.startsWith('+++ ')) {
      const p = line.slice(4).trim();
      if (p !== '/dev/null') file.path = p.replace(/^b\//, '');
    } else if (line.startsWith('--- ')) {
      const p = line.slice(4).trim();
      file.oldPath = p === '/dev/null' ? null : p.replace(/^a\//, '');
    } else if (line.startsWith('@@')) {
      hunk = { header: line, lines: [] };
      file.hunks.push(hunk);
    } else if (hunk) {
      if (line.startsWith('+')) file.added++;
      else if (line.startsWith('-')) file.removed++;
      hunk.lines.push(line);
    }
  }
  return files;
}

/**
 * Build a diff excerpt under `maxChars`, putting `focusPaths` first.
 * Files that do not fit are listed by name so the model knows they exist.
 */
export function buildDiffExcerpt(files, { focusPaths = [], maxChars = 24000 } = {}) {
  const focus = new Set(focusPaths);
  const ordered = [...files].sort(
    (a, b) => Number(focus.has(b.path)) - Number(focus.has(a.path)) || b.added + b.removed - (a.added + a.removed),
  );
  const parts = [];
  const omitted = [];
  let used = 0;
  for (const f of ordered) {
    if (f.binary) {
      omitted.push(`${f.path} (binary)`);
      continue;
    }
    const body = [`### File: ${f.path}${focus.has(f.path) ? '  [SENSITIVE]' : ''}`];
    for (const h of f.hunks) body.push(h.header, ...h.lines);
    const block = body.join('\n');
    if (used + block.length > maxChars) {
      omitted.push(f.path);
      continue;
    }
    parts.push(block);
    used += block.length;
  }
  if (omitted.length) parts.push(`### Not shown (size limit): ${omitted.join(', ')}`);
  return parts.join('\n\n');
}
