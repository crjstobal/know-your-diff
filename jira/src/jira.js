// Thin wrappers over the Jira REST API and Forge storage used by the Jira app.
import api, { route } from '@forge/api';
import { kvs } from '@forge/kvs';
import { adfToText, extractAcceptanceCriteria, appendToLedger, summarizeLedger } from '@know-your-diff/core';

export const PROPERTY_KEY = 'comprehension-gate';
const LEDGER_PER_ISSUE = 60; // keeps one KVS value well under its size limit
export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]{1,9}-[1-9]\d*$/;

const ledgerKey = (issueId) => `ledger:${issueId}`;

export async function siteUrl() {
  const res = await api.asApp().requestJira(route`/rest/api/3/serverInfo`);
  if (!res.ok) return '';
  return (await res.json()).baseUrl || '';
}

/** @returns {Promise<null | { id: string, key: string, summary: string, status: string, acceptanceCriteria: string, projectId: string }>} */
export async function getIssue(issueIdOrKey) {
  const res = await api.asApp().requestJira(
    route`/rest/api/3/issue/${issueIdOrKey}?fields=summary,description,status,project`,
  );
  if (!res.ok) return null;
  const issue = await res.json();
  const description = adfToText(issue.fields?.description);
  return {
    id: issue.id,
    key: issue.key,
    summary: issue.fields?.summary || '',
    status: issue.fields?.status?.name || '',
    projectId: issue.fields?.project?.id || '',
    acceptanceCriteria: extractAcceptanceCriteria(description, 3000),
  };
}

/** Whether the calling user can open the work item: read it with their own permissions. */
export async function userCanSee(issueIdOrKey) {
  const res = await api.asUser().requestJira(route`/rest/api/3/issue/${issueIdOrKey}?fields=summary`);
  return res.ok;
}

export const readLedger = async (issueId) => (await kvs.get(ledgerKey(issueId))) ?? [];

/** Appends one evidence record to the issue's ledger and refreshes the indexed summary property. */
export async function recordEvidence(issueId, evidence) {
  const records = appendToLedger(await readLedger(issueId), evidence, LEDGER_PER_ISSUE);
  await kvs.set(ledgerKey(issueId), records);
  const summary = summarizeLedger(records);
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueId}/properties/${PROPERTY_KEY}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(summary),
  });
  if (!res.ok) console.warn(`entity property update failed for ${issueId}: ${res.status}`);
  return summary;
}

/** JQL search over the indexed summary. Returns issues with their summary property. */
export async function searchEvidence(jql, max = 50) {
  // Runs as the calling user, so Jira only returns work items they are allowed to see.
  const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ jql, maxResults: max, fields: ['summary', 'status'], properties: [PROPERTY_KEY] }),
  });
  if (!res.ok) throw new Error(`search failed: ${res.status} ${await res.text()}`);
  const body = await res.json();
  return (body.issues || []).map((i) => ({
    id: String(i.id),
    key: i.key,
    summary: i.fields?.summary || '',
    status: i.fields?.status?.name || '',
    evidence: i.properties?.[PROPERTY_KEY] || null,
  }));
}

/** The shared secret Bitbucket presents. Created on first use; regenerated from the admin page. */
export const SECRET_KEY = 'bitbucket-pairing-secret';
export const getSecret = () => kvs.getSecret(SECRET_KEY);
export const setSecret = (value) => kvs.setSecret(SECRET_KEY, value);
