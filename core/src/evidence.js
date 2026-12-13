// Audit evidence for one comprehension check: who approved what, for which exact
// commit, which questions they got and how they answered. The digest lets an
// auditor confirm the record was not edited after the fact.
import { createHash } from 'node:crypto';

export const EVIDENCE_VERSION = 1;

/**
 * @param {{
 *   reviewer: { accountId: string, name: string },
 *   repository: { uuid: string, name?: string },
 *   pullRequest: { id: number, title?: string, url?: string },
 *   commit: string,
 *   issueKeys: string[],
 *   reason: string,
 *   questions: { id: string, prompt: string, file: string|null, options: string[], correctIndex: number }[],
 *   answers: Record<string, number>,
 *   result: { passed: boolean, score: { right: number, total: number } },
 *   attempt: number,
 *   model?: string,
 *   agent?: string|null,
 *   at?: string,
 * }} input
 */
export function buildEvidence(input) {
  const record = {
    v: EVIDENCE_VERSION,
    at: input.at || new Date().toISOString(),
    reviewer: input.reviewer,
    repository: input.repository,
    pullRequest: input.pullRequest,
    commit: input.commit,
    issueKeys: input.issueKeys,
    reason: input.reason,
    attempt: input.attempt,
    model: input.model || null,
    agent: input.agent || null,
    passed: input.result.passed,
    score: input.result.score,
    items: input.questions.map((q) => ({
      prompt: q.prompt,
      file: q.file,
      options: q.options,
      correct: q.correctIndex,
      chosen: input.answers?.[q.id] ?? null,
    })),
  };
  return { ...record, digest: digest(record) };
}

/**
 * A break-glass record: someone allowed by the policy let the merge through without a passed
 * check. Same envelope and digest as a check, so the ledger and the auditor treat it alike.
 * @param {{
 *   actor: { accountId: string, name: string },
 *   repository: { uuid: string, name?: string },
 *   pullRequest: { id: number, title?: string, url?: string },
 *   commit: string,
 *   issueKeys: string[],
 *   reason: string,
 *   justification: string,
 *   agent?: string|null,
 *   at?: string,
 * }} input
 */
export function buildOverride(input) {
  const record = {
    v: EVIDENCE_VERSION,
    kind: 'override',
    at: input.at || new Date().toISOString(),
    reviewer: input.actor,
    repository: input.repository,
    pullRequest: input.pullRequest,
    commit: input.commit,
    issueKeys: input.issueKeys,
    reason: input.reason,
    justification: input.justification,
    agent: input.agent || null,
    passed: false,
    score: null,
    items: [],
  };
  return { ...record, digest: digest(record) };
}

/** sha256 over a canonical (sorted-key) JSON encoding. */
export function digest(value) {
  return createHash('sha256').update(canonical(value)).digest('hex');
}

export function verifyEvidence(evidence) {
  const { digest: d, ...rest } = evidence;
  return d === digest(rest);
}

function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v)
      .sort()
      .filter((k) => v[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}
