// Jira side of Know Your Diff.
//  - bridge: web trigger the paired Bitbucket app calls (read acceptance criteria, store evidence)
//  - ui: resolvers for the issue context panel and the admin pairing page
//  - actions: Rovo actions, also exposed as MCP tools and used by the skill and the agent
import Resolver from '@forge/resolver';
import { webTrigger } from '@forge/api';
import {
  newSecret, encodePairing, sameSecret, bearerFrom, verifyEvidence, isEvidenceShape,
  summarizeLedger, pullRequestStates, describeRecord,
} from '@know-your-diff/core';
import {
  ISSUE_KEY_RE, siteUrl, getIssue, userCanSee, readLedger, recordEvidence,
  searchEvidence, getSecret, setSecret,
} from './jira.js';

// ---------------------------------------------------------------- web trigger

const json = (statusCode, body) => ({
  statusCode,
  headers: { 'Content-Type': ['application/json'] },
  body: JSON.stringify(body),
});

export async function bridge(req) {
  const secret = await getSecret();
  if (!secret || !sameSecret(bearerFrom(req.headers), secret)) return json(401, { error: 'unauthorized' });

  const path = (req.userPath || '').replace(/\/+$/, '');
  try {
    if (req.method === 'GET' && path === '/ping') {
      return json(200, { ok: true, site: await siteUrl() });
    }

    const issueMatch = path.match(/^\/issue\/([A-Z][A-Z0-9_]{1,9}-[1-9]\d*)$/);
    if (req.method === 'GET' && issueMatch) {
      const issue = await getIssue(issueMatch[1]);
      if (!issue) return json(404, { error: 'not-found' });
      const { key, summary, status, acceptanceCriteria } = issue;
      return json(200, { key, summary, status, acceptanceCriteria });
    }

    if (req.method === 'POST' && path === '/evidence') {
      let evidence;
      try {
        evidence = JSON.parse(req.body || '{}').evidence;
      } catch {
        return json(400, { error: 'bad-json' });
      }
      if (!isEvidenceShape(evidence)) return json(400, { error: 'bad-evidence' });
      if (!verifyEvidence(evidence)) return json(422, { error: 'digest-mismatch' });
      const keys = (evidence.issueKeys || []).filter((k) => ISSUE_KEY_RE.test(k)).slice(0, 5);
      const stored = [];
      const missing = [];
      for (const key of keys) {
        const issue = await getIssue(key);
        if (!issue) {
          missing.push(key);
          continue;
        }
        await recordEvidence(issue.id, evidence);
        stored.push(issue.key);
      }
      return json(200, { stored, missing });
    }

    return json(404, { error: 'unknown-route' });
  } catch (err) {
    console.error('bridge error', err);
    return json(500, { error: 'internal' });
  }
}

// ---------------------------------------------------------------- UI resolvers

const resolver = new Resolver();

async function evidenceFor(issueId) {
  const records = await readLedger(issueId);
  return {
    summary: summarizeLedger(records),
    pullRequests: pullRequestStates(records),
    records: records.map(describeRecord).reverse(),
  };
}

resolver.define('getEvidence', async ({ context }) => {
  const issueId = context.extension?.issue?.id;
  if (!issueId) return { error: 'no-issue' };
  return evidenceFor(String(issueId));
});

async function pairingCode() {
  let secret = await getSecret();
  if (!secret) {
    secret = newSecret();
    await setSecret(secret);
  }
  const [url, site] = await Promise.all([webTrigger.getUrl('bitbucket-bridge'), siteUrl()]);
  return encodePairing({ url, secret, site });
}

// Pairing secrets are only handed out on the admin page (Jira shows it to administrators only).
const onAdminPage = (context) => context.moduleKey === 'pairing-page';

resolver.define('getPairing', async ({ context }) => {
  if (!onAdminPage(context)) return { error: 'forbidden' };
  return { code: await pairingCode() };
});

resolver.define('rotatePairing', async ({ context }) => {
  if (!onAdminPage(context)) return { error: 'forbidden' };
  await setSecret(newSecret());
  return { code: await pairingCode() };
});

export const ui = resolver.getDefinitions();

// ---------------------------------------------------------------- Rovo actions / MCP tools

function issueKeyFrom(payload) {
  const typed = String(payload?.issueKey || '').trim().toUpperCase();
  if (ISSUE_KEY_RE.test(typed)) return typed;
  const fromContext = payload?.context?.jira?.issueKey;
  if (typeof fromContext === 'string' && ISSUE_KEY_RE.test(fromContext)) return fromContext;
  const id = payload?.context?.jira?.issueId;
  return id ? String(id) : null;
}

async function getComprehensionEvidence(payload) {
  const ref = issueKeyFrom(payload);
  if (!ref) return { error: 'Tell me which work item, for example PAY-142.' };
  const issue = (await userCanSee(ref)) ? await getIssue(ref) : null;
  if (!issue) return { error: `Work item ${ref} was not found or you cannot see it.` };
  const evidence = await evidenceFor(issue.id);
  return {
    workItem: { key: issue.key, summary: issue.summary, status: issue.status },
    ...evidence,
    note: evidence.records.length === 0
      ? 'No comprehension checks were recorded for this work item. Either no pull request mentions it, or none needed a check.'
      : undefined,
  };
}

async function findUnverifiedChanges(payload) {
  const clauses = ['comprehensionStatus in ("unverified", "overridden", "tampered")'];
  const project = String(payload?.projectKey || '').trim().toUpperCase();
  if (/^[A-Z][A-Z0-9_]{1,9}$/.test(project)) clauses.push(`project = "${project}"`);
  if (payload?.agentOnly === true || payload?.agentOnly === 'true') clauses.push('comprehensionAgent is not EMPTY');
  const jql = `${clauses.join(' AND ')} ORDER BY comprehensionLastCheck DESC`;
  const visible = await searchEvidence(jql);
  return {
    jql,
    count: visible.length,
    workItems: visible.map((i) => ({
      key: i.key,
      summary: i.summary,
      status: i.status,
      evidenceStatus: i.evidence?.status,
      checks: i.evidence?.checks,
      failedChecks: i.evidence?.failures,
      agents: i.evidence?.agents,
      lastCheck: i.evidence?.lastCheck,
    })),
  };
}

const safely = (name, fn) => async (payload, context) => {
  try {
    return await fn(payload, context);
  } catch (err) {
    console.error(`action ${name} failed`, err);
    return { error: 'The comprehension evidence could not be read right now.' };
  }
};

export const evidenceAction = safely('get-comprehension-evidence', getComprehensionEvidence);
export const unverifiedAction = safely('find-unverified-changes', findUnverifiedChanges);
