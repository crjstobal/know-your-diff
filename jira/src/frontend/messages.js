// UI strings (English base). Add a sibling catalog per locale; components only call t().
const en = {
  loading: 'Loading comprehension evidence…',
  loadError: 'Could not load the evidence: {error}',
  none: 'No comprehension checks yet. They appear here when a pull request that mentions this work item is reviewed.',
  status_verified: 'Verified',
  status_unverified: 'Not verified',
  status_tampered: 'Evidence modified',
  status_none: 'No checks',
  status_overridden: 'Overridden',
  verdict_verified: 'Every pull request for this work item was approved by someone who passed the check on its latest commit.',
  verdict_unverified: 'At least one pull request has no passed check on its latest commit.',
  verdict_overridden: 'At least one pull request was cleared to merge by a break-glass override instead of a passed check. The reason is recorded below.',
  verdict_tampered: 'A record no longer matches its digest: it was edited after it was recorded.',
  counts: '{checks} check(s), {passes} passed, {failures} failed.',
  overrides: '{overrides} override(s).',
  prLine: 'PR #{id} · commit {commit}',
  prVerified: 'Understood by {names}',
  prOverridden: 'Overridden by {names}: "{reason}"',
  prUnverified: 'Not understood yet · {failed} failed attempt(s)',
  writtenBy: 'Written by {agent}',
  historyTitle: 'History',
  passed: 'Passed',
  failed: 'Failed',
  override: 'Break-glass override',
  overrideLine: '{actor} · {date}',
  overrideReason: 'Reason: {reason}',
  recordLine: '{reviewer} · {score} · attempt {attempt} · {date}',
  score: '{right}/{total}',
  showQuestions: 'Show questions',
  hideQuestions: 'Hide questions',
  question: 'Q: {text}',
  answerRight: 'Answered: {answer} ✓',
  answerWrong: 'Answered: {answer} ✗ (right answer: {correct})',
  noAnswer: 'No answer',
  integrityOk: 'Digest intact',
  integrityBad: 'Modified after recording',
  digest: 'sha256 {digest}',
  adminTitle: 'Connect Bitbucket',
  adminIntro: 'Know Your Diff runs its comprehension checks in Bitbucket and records its evidence here. Copy this pairing code into the Bitbucket app (Workspace settings → Know Your Diff) once per workspace.',
  adminSecret: 'The code contains a secret. Treat it like a password. Generating a new code disconnects every workspace that used the old one.',
  rotate: 'Generate a new code',
  rotated: 'New code generated. Paste it into Bitbucket again.',
  adminJql: 'Find work items that need attention with JQL, for example:',
};

export function t(key, vars = {}) {
  const template = en[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_, name) => (vars[name] === undefined ? `{${name}}` : String(vars[name])));
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export const formatDate = (iso) => (iso ? dateFormat.format(new Date(iso)) : '');
export const formatList = (items) => new Intl.ListFormat(undefined, { style: 'long', type: 'conjunction' }).format(items);
