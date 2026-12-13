// Forge KVS layout. Keys may not contain "{" or "}", so Bitbucket UUIDs are unwrapped.
import { kvs } from '@forge/kvs';

const clean = (s) => String(s).replace(/[{}]/g, '');
const prKey = (repo, pr) => `${clean(repo)}:${pr}`;

/** Questions (with answers) for one reviewer on one commit. Never sent to the browser. */
export const quizKey = (repo, pr, account, commit) => `quiz:${prKey(repo, pr)}:${account}:${commit.slice(0, 12)}`;
/** One generated question (with its answer) of that quiz. Slots live in their own keys so they can be written in parallel. */
export const slotKey = (quizKeyValue, index) => `${quizKeyValue}:s${index}`;
/** Map accountId -> { commit, at } of the last passed check on this PR. */
export const passesKey = (repo, pr) => `passes:${prKey(repo, pr)}`;
/** Evidence records for this PR, newest last. */
export const evidenceKey = (repo, pr) => `evidence:${prKey(repo, pr)}`;
/** The active break-glass override on this PR: { commit, by, reason, at }. Covers one commit only. */
export const overrideKey = (repo, pr) => `override:${prKey(repo, pr)}`;
/** This installation's usage in one calendar month: { checks, tokens }. */
export const usageKey = (month) => `usage:${month}`;
/** LLM spend guard for this PR. */
export const budgetKey = (repo, pr) => `budget:${prKey(repo, pr)}`;

export const getJson = async (key, fallback) => (await kvs.get(key)) ?? fallback;
export const setJson = (key, value) => kvs.set(key, value);
