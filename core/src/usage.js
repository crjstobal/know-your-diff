// Monthly allowance of comprehension checks per installation, so a single workspace can never
// run up an unbounded LLM bill. Counted per calendar month (UTC).

export const DEFAULT_MONTHLY_CHECKS = 500;

/** "2026-12" for a date. */
export const monthOf = (date = new Date()) => date.toISOString().slice(0, 7);

/** Limit from configuration, falling back to the default for anything that is not a positive integer. */
export function monthlyLimit(raw) {
  const n = Number.parseInt(raw, 10);
  return Number.isInteger(n) && n > 0 ? n : DEFAULT_MONTHLY_CHECKS;
}

/**
 * @param {{ checks: number }|null} usage  this month's usage
 * @param {number} limit
 * @returns {{ allowed: boolean, used: number, remaining: number, limit: number }}
 */
export function allowance(usage, limit) {
  const used = Math.max(0, usage?.checks || 0);
  return { allowed: used < limit, used, remaining: Math.max(0, limit - used), limit };
}

/** Usage after one more call: a new check counts once, tokens always add up. */
export function addUsage(usage, { newCheck = false, tokens = 0 } = {}) {
  return {
    checks: (usage?.checks || 0) + (newCheck ? 1 : 0),
    tokens: (usage?.tokens || 0) + Math.max(0, tokens || 0),
  };
}
