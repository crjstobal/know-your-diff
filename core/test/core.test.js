import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  globToRegExp, matchSensitive, needsQuiz,
  parseUnifiedDiff, buildDiffExcerpt,
  extractIssueKeys, extractAcceptanceCriteria, adfToText,
  buildQuestionPrompt, parseQuestions, publicQuestions, focusFor,
  grade, evaluateGate, sameCommit,
  buildEvidence, verifyEvidence,
} from '../src/index.js';

const DIFF = `diff --git a/src/payments/refund.js b/src/payments/refund.js
index 1111111..2222222 100644
--- a/src/payments/refund.js
+++ b/src/payments/refund.js
@@ -10,7 +10,9 @@ export function refund(order, amount) {
-  if (amount > order.total) throw new Error('too much');
+  if (amount <= 0) throw new Error('amount must be positive');
+  if (amount > order.total - order.refunded) throw new Error('exceeds refundable');
   return gateway.refund(order.id, amount);
diff --git a/README.md b/README.md
--- a/README.md
+++ b/README.md
@@ -1 +1 @@
-old
+new
diff --git a/logo.png b/logo.png
Binary files a/logo.png and b/logo.png differ
`;

test('glob patterns', () => {
  assert.ok(globToRegExp('src/payments/**').test('src/payments/refund.js'));
  assert.ok(globToRegExp('src/payments/**').test('src/payments/a/b.js'));
  assert.ok(!globToRegExp('src/payments/*').test('src/payments/a/b.js'));
  assert.ok(globToRegExp('*.sql').test('db/migrations/001.sql'));
  assert.ok(globToRegExp('**/interest*.ts').test('lib/calc/interestRate.ts'));
  assert.ok(globToRegExp('infra/').test('infra/main.tf'));
  assert.ok(!globToRegExp('src/pay.js').test('src/payXjs'));
  assert.deepEqual(matchSensitive(['a/x.sql', 'b/y.js'], ['*.sql']), ['a/x.sql']);
});

test('diff parsing and excerpt', () => {
  const files = parseUnifiedDiff(DIFF);
  assert.equal(files.length, 3);
  assert.deepEqual([files[0].path, files[0].added, files[0].removed], ['src/payments/refund.js', 2, 1]);
  assert.equal(files[2].binary, true);
  const ex = buildDiffExcerpt(files, { focusPaths: ['src/payments/refund.js'] });
  assert.match(ex, /^### File: src\/payments\/refund.js {2}\[SENSITIVE\]/);
  assert.match(ex, /logo.png \(binary\)/);
  const tiny = buildDiffExcerpt(files, { maxChars: 50 });
  assert.match(tiny, /Not shown/);
});

test('needsQuiz: sensitive paths, size threshold, neither', () => {
  const files = parseUnifiedDiff(DIFF);
  const r1 = needsQuiz({ files }, { sensitivePaths: ['src/payments/**'] });
  assert.equal(r1.required, true);
  assert.match(r1.reason, /src\/payments\/refund.js/);
  const r2 = needsQuiz({ files }, { sensitivePaths: [], minLinesChanged: 3 });
  assert.equal(r2.required, true);
  assert.match(r2.reason, /5 lines changed/);
  const r3 = needsQuiz({ files }, { sensitivePaths: ['infra/**'], minLinesChanged: null });
  assert.equal(r3.required, false);
});

test('issue keys and acceptance criteria', () => {
  assert.deepEqual(extractIssueKeys('PAY-42 fix refunds', 'feature/pay-42-refunds', 'also OPS-7'), ['PAY-42', 'OPS-7']);
  assert.deepEqual(extractIssueKeys('UTF-8 encoding', null), ['UTF-8']); // known false positive, filtered later by Jira lookup
  assert.equal(extractAcceptanceCriteria('Story\n\nAcceptance criteria:\n- no negative refunds'), '- no negative refunds');
  const adf = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }, { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'one' }] }] }] }] };
  assert.equal(adfToText(adf), 'Hello\n- one\n');
});

const MODEL_OUTPUT = '```json\n' + JSON.stringify({
  questions: [
    { prompt: 'An order of 100 with 30 already refunded gets a refund request of 80. What happens?', file: 'src/payments/refund.js', options: ['Throws "exceeds refundable"', 'Refunds 80', 'Refunds 70', 'Throws "too much"'], correctIndex: 0, explanation: 'Limit is total - refunded = 70.' },
    { prompt: 'What does a refund of 0 do now?', file: 'src/payments/refund.js', options: ['Calls the gateway with 0', 'Throws "amount must be positive"', 'Returns undefined', 'Throws "too much"'], correctIndex: 1, explanation: 'New guard for amount <= 0.' },
    { prompt: 'bad', options: ['a', 'a', 'b', 'c'], correctIndex: 0 },
    { prompt: 'Which value is checked first?', file: null, options: ['order.total', 'amount sign', 'order.id', 'gateway status'], correctIndex: 1, explanation: 'The positive check comes first.' },
  ],
}) + '\n```';

test('prompt and question parsing', () => {
  const msgs = buildQuestionPrompt({ diffExcerpt: 'X', title: 'PAY-42', issue: { key: 'PAY-42', summary: 'Partial refunds', acceptanceCriteria: '- no negative refunds' } });
  assert.equal(msgs[0].role, 'system');
  assert.match(msgs[1].content, /Acceptance criteria:\n- no negative refunds/);

  let seed = 0.42;
  const random = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const qs = parseQuestions(MODEL_OUTPUT, { count: 3, random });
  assert.equal(qs.length, 3); // the duplicate-option question is dropped
  assert.equal(qs[0].options[qs[0].correctIndex], 'Throws "exceeds refundable"');
  assert.equal(qs[1].options[qs[1].correctIndex], 'Throws "amount must be positive"');
  const pub = publicQuestions(qs);
  assert.equal('correctIndex' in pub[0], false);
  assert.equal('explanation' in pub[0], false);
  assert.throws(() => parseQuestions('no json here'));
});

test('grading', () => {
  const qs = parseQuestions(MODEL_OUTPUT, { count: 2, random: () => 0.99 });
  const allRight = Object.fromEntries(qs.map((q) => [q.id, q.correctIndex]));
  const g1 = grade(qs, allRight);
  assert.equal(g1.passed, true);
  assert.deepEqual(g1.score, { right: 2, total: 2 });
  const oneWrong = { ...allRight, q2: (qs[1].correctIndex + 1) % 4 };
  const g2 = grade(qs, oneWrong);
  assert.equal(g2.passed, false);
  assert.deepEqual(g2.reviewFiles, ['src/payments/refund.js']);
  assert.ok(g2.results[1].explanation);
  assert.equal(g2.results[0].explanation, undefined);
  assert.match(g2.message, /1 of 2 answers were wrong/);
  assert.equal(grade(qs, {}).passed, false);
});

test('gate decision', () => {
  const requirement = { required: true, reason: 'sensitive' };
  const approvers = [{ accountId: 'a', name: 'Ana' }, { accountId: 'b', name: 'Ben' }];
  const head = 'abcdef1234567890';
  assert.equal(evaluateGate({ requirement: { required: false, reason: 'x' }, headCommit: head, approvers: [], passes: {} }).success, true);
  assert.match(evaluateGate({ requirement, headCommit: head, approvers: [], passes: {} }).message, /Waiting for an approval/);
  const r = evaluateGate({ requirement, headCommit: head, approvers, passes: { a: { commit: 'abcdef123456', at: '' } } });
  assert.equal(r.success, false);
  assert.deepEqual(r.pending, ['b']);
  assert.match(r.message, /Ben/);
  assert.equal(evaluateGate({ requirement, headCommit: head, approvers, passes: { a: { commit: head }, b: { commit: head } } }).success, true);
  const stale = evaluateGate({ requirement, headCommit: 'ffff000', approvers: [approvers[0]], passes: { a: { commit: head } } });
  assert.match(stale.message, /New commits/);
  assert.equal(sameCommit('abc', 'abcdef'), false);
});

test('evidence digest detects tampering', () => {
  const qs = parseQuestions(MODEL_OUTPUT, { count: 2, random: () => 0.5 });
  const answers = Object.fromEntries(qs.map((q) => [q.id, q.correctIndex]));
  const ev = buildEvidence({
    reviewer: { accountId: 'a', name: 'Ana' }, repository: { uuid: '{r}' }, pullRequest: { id: 7 },
    commit: 'abcdef1', issueKeys: ['PAY-42'], reason: 'sensitive', questions: qs, answers,
    result: grade(qs, answers), attempt: 1, at: '2026-12-11T10:00:00.000Z',
  });
  assert.equal(ev.passed, true);
  assert.equal(verifyEvidence(ev), true);
  assert.equal(verifyEvidence({ ...ev, passed: false }), false);
});

test('one question per slot: focus, avoid list and ids', () => {
  const msgs = buildQuestionPrompt({ diffExcerpt: 'X', count: 1, focus: focusFor(1), avoid: ['What does refund() return?'] });
  assert.match(msgs[1].content, /^Write 1 question\./);
  assert.match(msgs[1].content, /main behaviour change/);
  assert.match(msgs[1].content, /- What does refund\(\) return\?/);
  assert.equal(focusFor(3), focusFor(0));
  const qs = parseQuestions(MODEL_OUTPUT, { count: 1, random: () => 0.5, firstId: 3 });
  assert.equal(qs.length, 1);
  assert.equal(qs[0].id, 'q3');
});
