// Gathers the facts about a pull request and turns them into core inputs.
import YAML from 'yaml';
import {
  normalizePolicy, needsQuiz, parseUnifiedDiff, buildDiffExcerpt,
  detectAgentAuthorship, extractIssueKeys, evaluateGate,
} from '@know-your-diff/core';
import { getPullRequest, getDiff, getCommits, getFile } from './bitbucket.js';
import { getJson, passesKey, overrideKey } from './store.js';

/** Policy file, read from the destination branch so a PR cannot loosen its own rules. */
export const POLICY_FILE = '.comprehension.yml';

export async function loadPolicy(ws, repo, destinationCommit) {
  const text = await getFile(ws, repo, destinationCommit, POLICY_FILE);
  if (!text) return { policy: normalizePolicy({}), source: 'default' };
  try {
    return { policy: normalizePolicy(YAML.parse(text)), source: POLICY_FILE };
  } catch {
    return { policy: normalizePolicy({}), source: 'default (policy file could not be parsed)' };
  }
}

/**
 * Everything the panel and the merge check need about one PR.
 * @param {{ ws: string, repo: string, prId: number }} ids
 */
export async function loadPrContext({ ws, repo, prId }, { withDiff = true } = {}) {
  const pr = await getPullRequest(ws, repo, prId);
  const headCommit = pr.source?.commit?.hash || '';
  const destinationCommit = pr.destination?.commit?.hash || pr.destination?.branch?.name;
  const [diffText, commits, { policy, source: policySource }] = await Promise.all([
    getDiff(ws, repo, prId),
    getCommits(ws, repo, prId),
    loadPolicy(ws, repo, destinationCommit),
  ]);

  const files = parseUnifiedDiff(diffText);
  const authorship = detectAgentAuthorship({
    branch: pr.source?.branch?.name || '',
    authorType: pr.author?.type === 'user' ? 'user' : pr.author?.type,
    authorName: pr.author?.display_name,
    commitMessages: commits.map((c) => c.message || ''),
    extraBranchPrefixes: policy.agentBranchPrefixes,
  });
  const requirement = needsQuiz({ files, agent: authorship.agent }, policy);
  const approvers = (pr.participants || [])
    .filter((p) => p.approved && p.user?.account_id)
    .map((p) => ({ accountId: p.user.account_id, name: p.user.display_name || p.user.nickname || 'a reviewer' }));
  const issueKeys = extractIssueKeys(pr.title, pr.source?.branch?.name, ...commits.slice(0, 20).map((c) => c.message));

  return {
    pr: {
      id: pr.id,
      title: pr.title || '',
      url: pr.links?.html?.href || null,
      authorAccountId: pr.author?.account_id || null,
      authorName: pr.author?.display_name || null,
    },
    headCommit,
    policy,
    policySource,
    requirement,
    authorship,
    approvers,
    issueKeys,
    files,
    diffExcerpt: withDiff ? buildDiffExcerpt(files, { focusPaths: requirement.sensitiveFiles }) : null,
  };
}

export async function decide({ ws, repo, prId }) {
  const ctx = await loadPrContext({ ws, repo, prId }, { withDiff: false });
  const [passes, override] = await Promise.all([
    getJson(passesKey(repo, prId), {}),
    getJson(overrideKey(repo, prId), null),
  ]);
  return {
    ctx,
    passes,
    override,
    verdict: evaluateGate({ requirement: ctx.requirement, headCommit: ctx.headCommit, approvers: ctx.approvers, passes, override }),
  };
}
