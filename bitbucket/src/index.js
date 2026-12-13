// Forge entry points: the merge check and the resolver for the pull request panel.
import Resolver from '@forge/resolver';
import {
  grade, publicQuestions, buildEvidence, buildOverride, sameCommit, shortHash, focusFor, canOverride, MIN_OVERRIDE_REASON,
  monthOf, monthlyLimit, allowance, addUsage,
} from '@know-your-diff/core';
import { loadPrContext, decide } from './service.js';
import { getUserName } from './bitbucket.js';
import { generateQuestions } from './llm.js';
import { fetchIssue, sendEvidence, getPairing, savePairing, deletePairing } from './jira.js';
import { getJson, setJson, quizKey, slotKey, passesKey, evidenceKey, budgetKey, overrideKey, usageKey } from './store.js';

/** Hard cap on question generations per pull request, whatever the policy says. */
const MAX_GENERATIONS_PER_PR = 12;
/** The author of a pull request never takes its check: the point is that someone else understands it. */
const authorBlocked = (me, ctx) => me === ctx.pr.authorAccountId;

// ---------------------------------------------------------------- merge check

export const gate = async (event) => {
  try {
    const { verdict } = await decide({
      ws: event.workspace.uuid,
      repo: event.repository.uuid,
      prId: event.pullrequest.id,
    });
    return { success: verdict.success, message: verdict.message };
  } catch (e) {
    console.error('merge check failed', e);
    // Fail closed: an unreadable PR must not slip through an audit control.
    return { success: false, message: 'The comprehension check could not run. Try merging again in a moment.' };
  }
};

// ---------------------------------------------------------------- panel resolver

const resolver = new Resolver();

function idsFrom(context) {
  const ext = context.extension || {};
  return { ws: context.workspaceId, repo: ext.repository?.uuid, prId: ext.pullRequest?.id };
}

// A quiz is a small record (round, total, attempts, done) plus one KVS key per question slot.
// Slot 0 is written by startCheck so the reviewer can start reading at once; the panel then asks
// for the remaining slots in parallel while the reviewer thinks. Each slot is tagged with the round
// it belongs to, so a retry never reuses questions from an earlier attempt.

/** Questions (with answers) of the current round, in slot order; null where a slot is not written yet. */
async function loadSlots(key, quiz) {
  if (!quiz) return [];
  return Promise.all(
    Array.from({ length: quiz.total }, async (_, i) => {
      const slot = await getJson(slotKey(key, i), null);
      return slot && slot.round === quiz.round ? slot.question : null;
    }),
  );
}

const publicSlots = (slots) => slots.map((q) => (q ? publicQuestions([q])[0] : null));

async function addSpend(ids, tokens, { newCheck = false } = {}) {
  const key = budgetKey(ids.repo, ids.prId);
  const budget = await getJson(key, { generations: 0, tokens: 0 });
  await setJson(key, { generations: budget.generations + (newCheck ? 1 : 0), tokens: budget.tokens + tokens });
  const month = usageKey(monthOf());
  await setJson(month, addUsage(await getJson(month, null), { newCheck, tokens }));
}

/** This installation's monthly allowance. The limit can be changed with the KYD_MONTHLY_CHECKS variable. */
async function monthlyAllowance() {
  return allowance(await getJson(usageKey(monthOf()), null), monthlyLimit(process.env.KYD_MONTHLY_CHECKS));
}

/** The first linked work item, with its acceptance criteria when the Jira app is paired. */
async function issueFor(ctx) {
  if (!ctx.issueKeys.length) return null;
  const key = ctx.issueKeys[0];
  const issue = await fetchIssue(key);
  return issue ? { key: issue.key, summary: issue.summary, acceptanceCriteria: issue.acceptanceCriteria } : { key };
}

/** State for the panel: why a check is needed, who still owes one, and the viewer's own status. */
resolver.define('getState', async ({ context }) => {
  const ids = idsFrom(context);
  const { ctx, passes, override, verdict } = await decide(ids);
  const me = context.accountId;
  const myPass = passes[me];
  const key = quizKey(ids.repo, ids.prId, me, ctx.headCommit || 'none');
  const quiz = await getJson(key, null);
  const open = quiz && !quiz.done && quiz.round;
  return {
    required: ctx.requirement.required,
    reason: ctx.requirement.reason,
    agent: ctx.authorship.agent,
    agentSignals: ctx.authorship.signals,
    policySource: ctx.policySource,
    questionCount: ctx.policy.questions,
    headCommit: shortHash(ctx.headCommit),
    issueKeys: ctx.issueKeys,
    jiraPaired: Boolean(await getPairing()),
    verdict,
    override: override && sameCommit(override.commit, ctx.headCommit)
      ? { by: override.by?.name, reason: override.reason, at: override.at, commit: shortHash(override.commit) }
      : null,
    approvers: ctx.approvers.map((a) => ({ ...a, passed: sameCommit(passes[a.accountId]?.commit, ctx.headCommit) })),
    me: {
      isAuthor: authorBlocked(me, ctx),
      passed: sameCommit(myPass?.commit, ctx.headCommit),
      attemptsLeft: Math.max(0, ctx.policy.maxAttempts - (quiz?.attempts || 0)),
      canOverride: canOverride(ctx.policy, me, ctx.pr.authorAccountId).allowed,
      openQuestions: open ? publicSlots(await loadSlots(key, quiz)) : null,
    },
  };
});

/** Start (or resume) the viewer's check for the current head commit and write its first question. */
resolver.define('startCheck', async ({ context }) => {
  const ids = idsFrom(context);
  const me = context.accountId;
  const ctx = await loadPrContext(ids);
  if (!ctx.requirement.required) return { error: 'not-required' };
  if (authorBlocked(me, ctx)) return { error: 'author' };
  const passes = await getJson(passesKey(ids.repo, ids.prId), {});
  if (sameCommit(passes[me]?.commit, ctx.headCommit)) return { error: 'passed' };

  const key = quizKey(ids.repo, ids.prId, me, ctx.headCommit);
  const existing = await getJson(key, null);
  if (existing && !existing.done && existing.round) return { questions: publicSlots(await loadSlots(key, existing)) };
  if ((existing?.attempts || 0) >= ctx.policy.maxAttempts) return { error: 'locked' };

  const budget = await getJson(budgetKey(ids.repo, ids.prId), { generations: 0, tokens: 0 });
  if (budget.generations >= MAX_GENERATIONS_PER_PR) return { error: 'budget' };
  const month = await monthlyAllowance();
  if (!month.allowed) return { error: 'monthly-limit', limit: month.limit };

  const quiz = {
    round: (existing?.round || 0) + 1,
    total: ctx.policy.questions,
    reason: ctx.requirement.reason,
    attempts: existing?.attempts || 0,
    done: false,
    createdAt: new Date().toISOString(),
    issue: await issueFor(ctx), // read once per round so every question sees the same criteria
  };
  await setJson(key, quiz);
  const { questions, model, tokens } = await generateQuestions({
    diffExcerpt: ctx.diffExcerpt, title: ctx.pr.title, issue: quiz.issue, count: 1, focus: focusFor(0), firstId: 1,
  });
  await setJson(slotKey(key, 0), { round: quiz.round, question: questions[0], model });
  await addSpend(ids, tokens, { newCheck: true });
  const slots = Array.from({ length: quiz.total }, (_, i) => (i === 0 ? questions[0] : null));
  return { questions: publicSlots(slots) };
});

/** Write one more question slot of the open check (called by the panel in parallel). */
resolver.define('nextQuestion', async ({ context, payload }) => {
  const ids = idsFrom(context);
  const me = context.accountId;
  const index = Number.parseInt(payload?.index, 10);
  const ctx = await loadPrContext(ids);
  const key = quizKey(ids.repo, ids.prId, me, ctx.headCommit);
  const quiz = await getJson(key, null);
  if (!quiz || quiz.done || !quiz.round) return { error: 'stale' };
  if (!Number.isInteger(index) || index < 1 || index >= quiz.total) return { error: 'bad-index' };

  const own = await getJson(slotKey(key, index), null);
  if (own && own.round === quiz.round) return { index, question: publicQuestions([own.question])[0] };

  const first = await getJson(slotKey(key, 0), null);
  const avoid = first && first.round === quiz.round ? [first.question.prompt] : [];
  const { questions, model, tokens } = await generateQuestions({
    diffExcerpt: ctx.diffExcerpt, title: ctx.pr.title, issue: quiz.issue ?? null, count: 1,
    focus: focusFor(index), avoid, firstId: index + 1,
  });
  await addSpend(ids, tokens);
  // If a concurrent call already filled this slot, keep that one: the reviewer may be reading it.
  const raced = await getJson(slotKey(key, index), null);
  if (raced && raced.round === quiz.round) return { index, question: publicQuestions([raced.question])[0] };
  await setJson(slotKey(key, index), { round: quiz.round, question: questions[0], model });
  return { index, question: publicQuestions(questions)[0] };
});

/** Grade the viewer's answers; on a pass, record it against the exact head commit. */
resolver.define('submitAnswers', async ({ context, payload }) => {
  const ids = idsFrom(context);
  const me = context.accountId;
  const ctx = await loadPrContext(ids, { withDiff: false });
  const key = quizKey(ids.repo, ids.prId, me, ctx.headCommit);
  const meta = await getJson(key, null);
  if (!meta || meta.done || !meta.round) return { error: 'stale' }; // new commits since the questions were generated
  const slots = await loadSlots(key, meta);
  if (slots.some((q) => !q)) return { error: 'incomplete' };
  const models = [...new Set((await Promise.all(slots.map((_, i) => getJson(slotKey(key, i), null)))).map((s) => s?.model).filter(Boolean))];
  const quiz = { ...meta, questions: slots, model: models.join(', ') };

  const answers = Object.fromEntries(
    Object.entries(payload?.answers || {}).map(([k, v]) => [k, Number.parseInt(v, 10)]),
  );
  const result = grade(quiz.questions, answers);
  const attempt = quiz.attempts + 1;
  await setJson(key, { ...meta, attempts: attempt, done: true });

  const reviewer = ctx.approvers.find((a) => a.accountId === me) || { accountId: me, name: payload?.displayName || me };
  const evidence = buildEvidence({
    reviewer,
    repository: { uuid: ids.repo },
    pullRequest: { id: ctx.pr.id, title: ctx.pr.title, url: ctx.pr.url },
    commit: ctx.headCommit,
    issueKeys: ctx.issueKeys,
    reason: quiz.reason,
    questions: quiz.questions,
    answers,
    result,
    attempt,
    model: quiz.model,
    agent: ctx.authorship.agent,
  });
  const log = await getJson(evidenceKey(ids.repo, ids.prId), []);
  await setJson(evidenceKey(ids.repo, ids.prId), [...log, evidence].slice(-50));

  if (result.passed) {
    const passes = await getJson(passesKey(ids.repo, ids.prId), {});
    await setJson(passesKey(ids.repo, ids.prId), { ...passes, [me]: { commit: ctx.headCommit, at: evidence.at } });
  }
  const jira = await sendEvidence(evidence);
  const prompts = Object.fromEntries(quiz.questions.map((q) => [q.id, q.prompt]));
  const results = result.results.map((r) => ({ ...r, prompt: prompts[r.id] }));
  return { ...result, results, attemptsLeft: Math.max(0, ctx.policy.maxAttempts - attempt), digest: evidence.digest, jira };
});

/**
 * Break glass: someone the policy names lets this commit merge without a passed check, with a
 * written reason. Never the author. Recorded as evidence (Bitbucket and the linked Jira work items).
 */
resolver.define('breakGlass', async ({ context, payload }) => {
  const ids = idsFrom(context);
  const me = context.accountId;
  const justification = String(payload?.reason || '').trim().slice(0, 1000);
  const ctx = await loadPrContext(ids, { withDiff: false });
  if (!ctx.requirement.required) return { error: 'not-required' };
  const permission = canOverride(ctx.policy, me, ctx.pr.authorAccountId);
  if (!permission.allowed) return { error: permission.why };
  if (justification.length < MIN_OVERRIDE_REASON) return { error: 'reason-too-short' };

  const actor = ctx.approvers.find((a) => a.accountId === me)
    || { accountId: me, name: (await getUserName(me)) || me };
  const evidence = buildOverride({
    actor,
    repository: { uuid: ids.repo },
    pullRequest: { id: ctx.pr.id, title: ctx.pr.title, url: ctx.pr.url },
    commit: ctx.headCommit,
    issueKeys: ctx.issueKeys,
    reason: ctx.requirement.reason,
    justification,
    agent: ctx.authorship.agent,
  });
  const log = await getJson(evidenceKey(ids.repo, ids.prId), []);
  await setJson(evidenceKey(ids.repo, ids.prId), [...log, evidence].slice(-50));
  await setJson(overrideKey(ids.repo, ids.prId), { commit: ctx.headCommit, by: actor, reason: justification, at: evidence.at });
  const jira = await sendEvidence(evidence);
  return { ok: true, digest: evidence.digest, jira };
});

export const handler = resolver.getDefinitions();

// ---------------------------------------------------------------- workspace settings (pairing with Jira)

const settingsResolver = new Resolver();
// Only the workspace settings page uses this resolver, and Bitbucket shows that page to workspace admins only.

settingsResolver.define('getPairingStatus', async () => {
  const [pairing, usage] = await Promise.all([getPairing(), monthlyAllowance()]);
  return { paired: Boolean(pairing), site: pairing?.site || null, usage };
});

settingsResolver.define('savePairing', async ({ payload }) => {
  try {
    return { paired: true, ...(await savePairing(payload?.code)) };
  } catch (e) {
    return { error: e.message };
  }
});

settingsResolver.define('removePairing', async () => {
  await deletePairing();
  return { paired: false };
});

export const settings = settingsResolver.getDefinitions();
