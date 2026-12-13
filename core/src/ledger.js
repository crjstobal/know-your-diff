// The evidence ledger of one Jira work item: every comprehension check run on a pull
// request that mentions it, plus a small summary that Jira indexes for JQL.
import { verifyEvidence } from './evidence.js';

export const LEDGER_MAX = 200;

/** Adds a record (ignoring exact duplicates), newest last. */
export function appendToLedger(records, evidence, max = LEDGER_MAX) {
  const list = Array.isArray(records) ? records : [];
  if (list.some((r) => r.digest === evidence.digest)) return list;
  return [...list, evidence].slice(-max);
}

const isOverride = (r) => r.kind === 'override';
const prKeyOf = (r) => `${r.repository?.uuid || r.repository?.name || '?'}#${r.pullRequest?.id ?? '?'}`;

/**
 * Per pull request: the newest commit that was checked and whether someone passed on it.
 * A PR counts as verified only when the latest checked commit has a passed check.
 */
export function pullRequestStates(records) {
  const byPr = new Map();
  for (const r of records || []) {
    const k = prKeyOf(r);
    const prev = byPr.get(k);
    if (!prev || r.at >= prev.lastAt) {
      byPr.set(k, {
        key: k,
        pullRequest: r.pullRequest,
        repository: r.repository,
        commit: r.commit,
        lastAt: r.at,
        agent: r.agent || prev?.agent || null,
      });
    } else if (!prev.agent && r.agent) {
      prev.agent = r.agent;
    }
  }
  return [...byPr.values()].map((pr) => {
    const onCommit = records.filter((r) => prKeyOf(r) === pr.key && r.commit === pr.commit);
    const passed = onCommit.filter((r) => r.passed);
    const overrides = onCommit.filter(isOverride);
    return {
      ...pr,
      verified: passed.length > 0,
      overridden: passed.length === 0 && overrides.length > 0,
      overriddenBy: overrides.map((r) => r.reviewer?.name).filter(Boolean),
      overrideReason: overrides.at(-1)?.justification || null,
      passedBy: [...new Set(passed.map((r) => r.reviewer?.name).filter(Boolean))],
      failedAttempts: onCommit.filter((r) => !r.passed && !isOverride(r)).length,
    };
  });
}

/**
 * The indexed summary stored as the issue entity property. Keep it small: Jira indexes
 * these paths for JQL (see the jira:entityProperty module).
 */
export function summarizeLedger(records) {
  const list = records || [];
  const prs = pullRequestStates(list);
  const tampered = list.filter((r) => !verifyEvidence(r)).length;
  let status = 'verified';
  if (list.length === 0) status = 'none';
  else if (tampered > 0) status = 'tampered';
  else if (prs.some((p) => !p.verified && !p.overridden)) status = 'unverified';
  else if (prs.some((p) => p.overridden)) status = 'overridden';
  const last = list.reduce((a, r) => (!a || r.at > a ? r.at : a), null);
  return {
    status,
    checks: list.filter((r) => !isOverride(r)).length,
    passes: list.filter((r) => r.passed).length,
    failures: list.filter((r) => !r.passed && !isOverride(r)).length,
    overrides: list.filter(isOverride).length,
    pullRequests: prs.length,
    reviewers: [...new Set(list.filter((r) => r.passed).map((r) => r.reviewer?.accountId).filter(Boolean))],
    agents: [...new Set(list.map((r) => r.agent).filter(Boolean))],
    lastCheck: last,
  };
}

/** A record as shown to people and agents: answers in words, plus the integrity check. */
export function describeRecord(r) {
  return {
    kind: r.kind || 'check',
    justification: r.justification || null,
    at: r.at,
    reviewer: r.reviewer?.name || r.reviewer?.accountId || null,
    pullRequest: r.pullRequest,
    commit: r.commit,
    agent: r.agent || null,
    reason: r.reason,
    passed: r.passed,
    score: r.score,
    attempt: r.attempt,
    model: r.model,
    integrity: verifyEvidence(r) ? 'intact' : 'modified',
    digest: r.digest,
    questions: (r.items || []).map((it) => ({
      question: it.prompt,
      file: it.file,
      correctAnswer: it.options?.[it.correct] ?? null,
      chosenAnswer: it.chosen === null || it.chosen === undefined ? null : it.options?.[it.chosen] ?? null,
      right: it.chosen === it.correct,
    })),
  };
}

/** Light validation of a record received over the network before it is stored. */
export function isEvidenceShape(e) {
  return Boolean(
    e && typeof e === 'object'
      && typeof e.digest === 'string' && /^[0-9a-f]{64}$/.test(e.digest)
      && typeof e.at === 'string'
      && typeof e.commit === 'string'
      && typeof e.passed === 'boolean'
      && e.reviewer && typeof e.reviewer === 'object'
      && e.pullRequest && typeof e.pullRequest === 'object'
      && Array.isArray(e.items) && e.items.length <= 10,
  );
}
