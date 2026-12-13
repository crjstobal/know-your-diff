// The merge decision. Pure function: the platform layer gathers the facts.
import { t, formatList } from './i18n/index.js';

/**
 * @param {{
 *   requirement: { required: boolean, reason: string },
 *   headCommit: string,
 *   approvers: { accountId: string, name: string }[],
 *   passes: Record<string, { commit: string, at: string }>,   // accountId -> last passed check
 *   minApprovals?: number,
 *   override?: { commit: string, by: { name: string }, reason: string } | null,
 *   locale?: string,
 * }} input
 * @returns {{ success: boolean, message: string, pending: string[] }}
 */
export function evaluateGate({ requirement, headCommit, approvers, passes, minApprovals = 1, override = null, locale = 'en' }) {
  if (!requirement.required) {
    return { success: true, message: t('gate.notRequired', { reason: requirement.reason }, locale), pending: [] };
  }
  const short = shortHash(headCommit);
  // A documented override covers exactly the commit it was given for; a new push needs a new one.
  if (override && sameCommit(override.commit, headCommit)) {
    return { success: true, message: t('gate.override', { name: override.by?.name || '?', commit: short }, locale), pending: [], overridden: true };
  }
  if (approvers.length === 0) {
    return { success: false, message: t('gate.noApprovals', {}, locale), pending: [] };
  }
  const backed = approvers.filter((a) => sameCommit(passes?.[a.accountId]?.commit, headCommit));
  const pendingApprovers = approvers.filter((a) => !backed.includes(a));
  if (pendingApprovers.length === 0 && backed.length >= minApprovals) {
    return { success: true, message: t('gate.passed', { commit: short }, locale), pending: [] };
  }
  const stale = pendingApprovers.some((a) => passes?.[a.accountId]);
  const message = stale
    ? t('gate.stale', { commit: short }, locale)
    : t('gate.pending', { count: pendingApprovers.length, names: formatList(pendingApprovers.map((a) => a.name), locale) }, locale);
  return { success: false, message, pending: pendingApprovers.map((a) => a.accountId) };
}

/** Bitbucket mixes 12-char and 40-char hashes; compare on the common prefix. */
export function sameCommit(a, b) {
  if (!a || !b) return false;
  const n = Math.min(a.length, b.length, 40);
  return n >= 7 && a.slice(0, n).toLowerCase() === b.slice(0, n).toLowerCase();
}

export function shortHash(h) {
  return (h || '').slice(0, 7);
}
