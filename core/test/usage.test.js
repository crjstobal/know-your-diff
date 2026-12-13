import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthOf, monthlyLimit, allowance, addUsage, DEFAULT_MONTHLY_CHECKS } from '../src/index.js';

test('monthly allowance per installation', () => {
  assert.equal(monthOf(new Date('2026-12-31T23:59:00Z')), '2026-12');
  assert.equal(monthlyLimit('200'), 200);
  assert.equal(monthlyLimit(undefined), DEFAULT_MONTHLY_CHECKS);
  assert.equal(monthlyLimit('-3'), DEFAULT_MONTHLY_CHECKS);
  let u = null;
  assert.deepEqual(allowance(u, 2), { allowed: true, used: 0, remaining: 2, limit: 2 });
  u = addUsage(u, { newCheck: true, tokens: 1200 });
  u = addUsage(u, { tokens: 800 }); // a later question of the same check
  assert.deepEqual(u, { checks: 1, tokens: 2000 });
  u = addUsage(u, { newCheck: true });
  assert.equal(allowance(u, 2).allowed, false);
  assert.equal(allowance(u, 2).remaining, 0);
});
