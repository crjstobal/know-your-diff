import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodePairing, decodePairing, sameSecret, bearerFrom, newSecret,
  appendToLedger, summarizeLedger, describeRecord, isEvidenceShape, buildEvidence,
} from '../src/index.js';

const url = 'https://0b1c2d3e-aaaa-bbbb-cccc-1234567890ab.webtrigger.atlassian.app/public/XUBR5WnG2Hk2V52APDdGaRSDm';

test('pairing code round-trips and refuses foreign hosts', () => {
  const secret = newSecret();
  const p = decodePairing(encodePairing({ url, secret, site: 'acme.atlassian.net' }));
  assert.equal(p.url, url);
  assert.equal(p.secret, secret);
  assert.equal(p.site, 'acme.atlassian.net');
  assert.throws(() => decodePairing('hello'), /invalid-pairing/);
  assert.throws(() => decodePairing(encodePairing({ url: 'https://evil.example.com/x', secret })), /untrusted-host/);
  assert.throws(() => decodePairing(encodePairing({ url: url.replace('https', 'http'), secret })), /untrusted-host/);
  assert.throws(() => decodePairing(encodePairing({ url, secret: 'short' })), /invalid-pairing/);
});

test('secrets compare in constant time and bearer is read from any header case', () => {
  assert.equal(sameSecret('abc', 'abc'), true);
  assert.equal(sameSecret('abc', 'abd'), false);
  assert.equal(sameSecret('', ''), false);
  assert.equal(bearerFrom({ authorization: ['Bearer s3cret'] }), 's3cret');
  assert.equal(bearerFrom({ Authorization: 'bearer x' }), 'x');
  assert.equal(bearerFrom({}), '');
});

const record = (over = {}) => buildEvidence({
  reviewer: { accountId: over.acc || 'alex', name: over.name || 'Alex' },
  repository: { uuid: 'repo' },
  pullRequest: { id: over.pr || 1, title: 'PAY-142 refunds' },
  commit: over.commit || 'aaaaaaa',
  issueKeys: ['PAY-142'],
  reason: 'agent',
  agent: 'Claude Code',
  questions: [{ id: 'q1', prompt: 'What if refundedCents is undefined?', file: 'refund.js', options: ['NaN', '0'], correctIndex: 0 }],
  answers: { q1: over.passed === false ? 1 : 0 },
  result: { passed: over.passed !== false, score: { right: over.passed === false ? 0 : 1, total: 1 } },
  attempt: 1,
  at: over.at || '2026-12-13T10:00:00.000Z',
});

test('ledger summary: verified only when the newest commit of every PR was passed', () => {
  const fail = record({ passed: false, at: '2026-12-13T10:00:00.000Z' });
  let list = appendToLedger([], fail);
  assert.equal(summarizeLedger(list).status, 'unverified');
  list = appendToLedger(list, fail); // duplicate ignored
  assert.equal(list.length, 1);
  list = appendToLedger(list, record({ at: '2026-12-13T10:05:00.000Z' }));
  let s = summarizeLedger(list);
  assert.equal(s.status, 'verified');
  assert.deepEqual(s.reviewers, ['alex']);
  assert.deepEqual(s.agents, ['Claude Code']);
  assert.equal(s.failures, 1);
  // A new commit was checked and failed: the PR is no longer verified.
  list = appendToLedger(list, record({ commit: 'bbbbbbb', passed: false, at: '2026-12-13T11:00:00.000Z' }));
  assert.equal(summarizeLedger(list).status, 'unverified');
  // Edited after the fact.
  assert.equal(summarizeLedger([{ ...list[1], passed: false }]).status, 'tampered');
  assert.equal(summarizeLedger([]).status, 'none');
});

test('records are described in words and validated before storing', () => {
  const r = record({ passed: false });
  const d = describeRecord(r);
  assert.equal(d.integrity, 'intact');
  assert.equal(d.questions[0].correctAnswer, 'NaN');
  assert.equal(d.questions[0].chosenAnswer, '0');
  assert.equal(d.questions[0].right, false);
  assert.equal(isEvidenceShape(r), true);
  assert.equal(isEvidenceShape({ ...r, digest: 'x' }), false);
});

import { canOverride, normalizePolicy, buildOverride, evaluateGate, verifyEvidence } from '../src/index.js';

test('break glass: only listed people, never the author, one commit at a time', () => {
  const policy = normalizePolicy({ overrideBy: ['lead', 'author'] });
  assert.deepEqual(canOverride(policy, 'lead', 'author'), { allowed: true, why: null });
  assert.equal(canOverride(policy, 'author', 'author').why, 'author');
  assert.equal(canOverride(policy, 'someone', 'author').why, 'not-listed');
  assert.equal(canOverride(normalizePolicy({}), 'lead', 'author').allowed, false);

  const requirement = { required: true, reason: 'agent' };
  const approvers = [{ accountId: 'alex', name: 'Alex' }];
  const override = { commit: 'aaaaaaa1', by: { name: 'Lead' }, reason: 'hotfix' };
  const ok = evaluateGate({ requirement, headCommit: 'aaaaaaa1', approvers, passes: {}, override });
  assert.equal(ok.success, true);
  assert.match(ok.message, /Break-glass override by Lead/);
  assert.equal(evaluateGate({ requirement, headCommit: 'bbbbbbb2', approvers, passes: {}, override }).success, false);
});

test('override records are tamper-evident and show up in the ledger summary', () => {
  const o = buildOverride({
    actor: { accountId: 'lead', name: 'Lead' }, repository: { uuid: 'repo' }, pullRequest: { id: 1 },
    commit: 'ccccccc', issueKeys: ['PAY-142'], reason: 'agent', justification: 'Production incident INC-7, reviewer on leave',
    agent: 'Claude Code', at: '2026-12-13T12:00:00.000Z',
  });
  assert.equal(verifyEvidence(o), true);
  assert.equal(isEvidenceShape(o), true);
  const failed = record({ commit: 'ccccccc', passed: false, at: '2026-12-13T11:00:00.000Z' });
  const s = summarizeLedger([failed, o]);
  assert.equal(s.status, 'overridden');
  assert.equal(s.overrides, 1);
  assert.equal(s.checks, 1);
  assert.equal(s.failures, 1);
  assert.equal(describeRecord(o).kind, 'override');
  // A later passed check on the same commit makes it verified again.
  assert.equal(summarizeLedger([failed, o, record({ commit: 'ccccccc', at: '2026-12-13T13:00:00.000Z' })]).status, 'verified');
});
