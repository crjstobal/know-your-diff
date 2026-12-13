// Decides whether a change needs a comprehension check, based on the team's policy.
import { t, formatList } from './i18n/index.js';

/**
 * @typedef {{
 *   sensitivePaths: string[],
 *   minLinesChanged: number|null,
 *   agentAuthored: 'always'|'sensitive-only'|'ignore',
 *   agentBranchPrefixes: string[],
 *   questions: number,
 *   maxAttempts: number,
 *   overrideBy: string[],
 * }} Policy
 */

/** @type {Policy} */
export const DEFAULT_POLICY = {
  sensitivePaths: [],
  minLinesChanged: 400,
  agentAuthored: 'always',
  agentBranchPrefixes: [],
  questions: 3,
  maxAttempts: 3,
  overrideBy: [], // account IDs allowed to break glass; empty means nobody
};

/** Merge a team's policy file (already parsed from YAML/JSON) over the defaults, rejecting bad values. */
export function normalizePolicy(raw) {
  const p = { ...DEFAULT_POLICY };
  if (!raw || typeof raw !== 'object') return p;
  const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map(String).map((x) => x.trim()).filter(Boolean);
  if (raw.sensitivePaths !== undefined) p.sensitivePaths = list(raw.sensitivePaths);
  if (raw.minLinesChanged === null || raw.minLinesChanged === false) p.minLinesChanged = null;
  else if (Number.isInteger(raw.minLinesChanged) && raw.minLinesChanged > 0) p.minLinesChanged = raw.minLinesChanged;
  if (['always', 'sensitive-only', 'ignore'].includes(raw.agentAuthored)) p.agentAuthored = raw.agentAuthored;
  if (raw.agentBranchPrefixes !== undefined) p.agentBranchPrefixes = list(raw.agentBranchPrefixes);
  if (Number.isInteger(raw.questions)) p.questions = Math.min(5, Math.max(1, raw.questions));
  if (Number.isInteger(raw.maxAttempts)) p.maxAttempts = Math.min(10, Math.max(1, raw.maxAttempts));
  if (raw.overrideBy !== undefined) p.overrideBy = list(raw.overrideBy);
  return p;
}

export const MIN_OVERRIDE_REASON = 20;

/**
 * Who may break glass: only people the policy names, and never the pull request's author
 * (segregation of duties: nobody waives the control on their own change).
 * @returns {{ allowed: boolean, why: 'not-listed'|'author'|null }}
 */
export function canOverride(policy, accountId, authorAccountId) {
  if (!accountId || !(policy?.overrideBy || []).includes(accountId)) return { allowed: false, why: 'not-listed' };
  if (accountId === authorAccountId) return { allowed: false, why: 'author' };
  return { allowed: true, why: null };
}

/**
 * Convert a glob ("src/payments/**", "*.sql", "billing/?/x.ts") to a RegExp.
 * `**` crosses folders, `*` and `?` stay inside one path segment.
 * A pattern without a slash matches the file name anywhere ("*.sql").
 */
export function globToRegExp(glob) {
  let pattern = glob.trim().replace(/^\.?\//, '');
  const anywhere = !pattern.includes('/');
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*') {
      if (pattern[i + 1] === '*') {
        i++;
        if (pattern[i + 1] === '/') {
          i++;
          re += '(?:.*/)?';
        } else {
          re += '.*';
        }
      } else {
        re += '[^/]*';
      }
    } else if (c === '?') {
      re += '[^/]';
    } else {
      re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  if (pattern.endsWith('/')) re += '.*';
  return new RegExp(`^${anywhere ? '(?:.*/)?' : ''}${re}$`);
}

/** Paths among `paths` that match any of `patterns`. */
export function matchSensitive(paths, patterns) {
  const regexes = (patterns || []).filter(Boolean).map(globToRegExp);
  return paths.filter((p) => regexes.some((r) => r.test(p)));
}

/**
 * @param {{ files: { path: string, added: number, removed: number }[], agent?: string|null }} change
 * @param {Partial<Policy>} [policy]
 * @param {string} [locale]
 * @returns {{ required: boolean, reason: string, sensitiveFiles: string[], linesChanged: number, agent: string|null }}
 */
export function needsQuiz(change, policy = {}, locale = 'en') {
  const p = { ...DEFAULT_POLICY, ...policy };
  const paths = change.files.map((f) => f.path);
  const sensitiveFiles = matchSensitive(paths, p.sensitivePaths);
  const linesChanged = change.files.reduce((n, f) => n + f.added + f.removed, 0);
  const agent = change.agent || null;

  const reasons = [];
  if (sensitiveFiles.length > 0) {
    const shown = sensitiveFiles.slice(0, 3);
    if (sensitiveFiles.length > 3) shown.push(`+${sensitiveFiles.length - 3}`);
    reasons.push(t('reason.sensitivePaths', { paths: formatList(shown, locale) }, locale));
  } else if (p.minLinesChanged != null && linesChanged >= p.minLinesChanged) {
    reasons.push(t('reason.largeChange', { lines: linesChanged, threshold: p.minLinesChanged }, locale));
  }
  const agentCounts =
    agent && (p.agentAuthored === 'always' || (p.agentAuthored === 'sensitive-only' && reasons.length > 0));
  if (agentCounts) reasons.unshift(t('reason.agentAuthored', { agent }, locale));

  if (reasons.length === 0) {
    return { required: false, reason: t('reason.none', {}, locale), sensitiveFiles, linesChanged, agent };
  }
  const reason = reasons.length === 1 ? reasons[0] : t('reason.join', { first: reasons[0], second: reasons[1] }, locale);
  return { required: true, reason, sensitiveFiles, linesChanged, agent };
}
