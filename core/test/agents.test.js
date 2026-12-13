import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectAgentAuthorship, needsQuiz, normalizePolicy } from '../src/index.js';

test('detects agents from trailers, branches and bot authors', () => {
  const claude = detectAgentAuthorship({ branch: 'feature/x', commitMessages: ['Fix refunds\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>'] });
  assert.equal(claude.agent, 'Claude Code');
  assert.equal(detectAgentAuthorship({ branch: 'codex/refund-fix' }).agent, 'Codex');
  assert.equal(detectAgentAuthorship({ branch: 'bots/a', extraBranchPrefixes: ['bots/'] }).agent, 'AI agent');
  assert.equal(detectAgentAuthorship({ authorType: 'app_user', authorName: 'Rovo Dev' }).agent, 'Rovo Dev');
  const human = detectAgentAuthorship({ branch: 'feature/claudette', commitMessages: ['mention claude in text'] });
  assert.equal(human.agent, null);
  assert.deepEqual(human.signals, []);
});

test('agent-authored PRs need a check depending on policy', () => {
  const files = [{ path: 'README.md', added: 3, removed: 1 }];
  const always = needsQuiz({ files, agent: 'Codex' }, normalizePolicy({}));
  assert.equal(always.required, true);
  assert.match(always.reason, /written by an AI agent \(Codex\)/);
  assert.equal(needsQuiz({ files, agent: 'Codex' }, normalizePolicy({ agentAuthored: 'sensitive-only' })).required, false);
  const both = needsQuiz({ files: [{ path: 'src/payments/a.js', added: 1, removed: 0 }], agent: 'Codex' }, normalizePolicy({ sensitivePaths: 'src/payments/**' }));
  assert.match(both.reason, /AI agent \(Codex\); touches sensitive paths/);
  assert.equal(needsQuiz({ files, agent: 'Codex' }, normalizePolicy({ agentAuthored: 'ignore' })).required, false);
});

test('policy normalisation rejects bad values', () => {
  const p = normalizePolicy({ sensitivePaths: ['src/**', ''], minLinesChanged: -4, questions: 99, agentAuthored: 'nope', maxAttempts: 2 });
  assert.deepEqual(p.sensitivePaths, ['src/**']);
  assert.equal(p.minLinesChanged, 400);
  assert.equal(p.questions, 5);
  assert.equal(p.agentAuthored, 'always');
  assert.equal(p.maxAttempts, 2);
  assert.equal(normalizePolicy({ minLinesChanged: false }).minLinesChanged, null);
});
