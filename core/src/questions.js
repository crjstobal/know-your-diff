// Builds the prompt that turns a diff (plus the linked work item's acceptance
// criteria) into multiple-choice questions, and validates what the model returns.
// Grading is deterministic: the model is only used to write questions.

export const QUESTION_SCHEMA_VERSION = 1;

const SYSTEM = `You write short comprehension checks for code reviewers.
A reviewer has approved a pull request. Your questions must reveal whether they actually read and understood the change.

Rules:
- Ask about BEHAVIOUR of the changed code: what happens for a given input, which path runs, what fails, what a caller now sees.
- Every question must be answerable only by reading the diff shown. Never ask about motives, names, style or trivia (line numbers, variable names).
- Prefer the files marked [SENSITIVE]. If acceptance criteria are given, at least one question must check whether the change meets one of them.
- At least one question must probe an edge case: the first call on fresh data, a field that may be missing or undefined (check how it is initialised in the code shown, never assume), zero, negative or boundary values, or repeated calls. Trace the code literally, including JavaScript coercion (undefined arithmetic gives NaN, and every comparison with NaN is false).
- The correct answer must describe what the code ACTUALLY does, even when that is a bug, not what the author intended.
- Exactly 4 options per question, one correct. Wrong options must be plausible to someone who only skimmed the diff.
- Keep each question under 60 words and each option under 25 words.
- Answer with JSON only, no prose, in this shape:
{"questions":[{"prompt":"...","file":"path/of/file","options":["...","...","...","..."],"correctIndex":0,"explanation":"why the answer is right, pointing at the code"}]}`;

/**
 * What each question slot should test when questions are written one at a time.
 * Slot 0 is shown first, so it carries the question that matters most.
 */
export const QUESTION_FOCUS = [
  'an edge case or failure path in the most sensitive file: the first call on fresh data, a missing or undefined field, a boundary value, or a repeated call',
  'the main behaviour change on the normal path: what a caller now gets, or whether the change meets one of the acceptance criteria',
  'a side effect or interaction between files: what another changed file, or a caller of the changed code, sees after this change',
];

/** Focus for slot `index` (cycles when a policy asks for more questions than there are focuses). */
export const focusFor = (index) => QUESTION_FOCUS[index % QUESTION_FOCUS.length];

/**
 * @param {{ diffExcerpt: string, title?: string, issue?: { key: string, summary?: string, acceptanceCriteria?: string } | null, count?: number, focus?: string, avoid?: string[] }} input
 *   focus: what this batch must test; avoid: prompts of questions already asked, so slots do not overlap.
 * @returns {{ role: 'system'|'user', content: string }[]}
 */
export function buildQuestionPrompt({ diffExcerpt, title = '', issue = null, count = 3, focus = '', avoid = [] }) {
  const parts = [`Write ${count} question${count === 1 ? '' : 's'}.`];
  if (focus) parts.push(`This question must test ${focus}. Pick the topic that best fits this diff; if nothing fits, test any other important behaviour.`);
  if (avoid.length) parts.push(`Do not ask about the same behaviour as these questions:\n${avoid.map((a) => `- ${a}`).join('\n')}`);
  parts.push(`Pull request title: ${title || '(none)'}`);
  if (issue) {
    parts.push(`Linked work item ${issue.key}: ${issue.summary || ''}`.trim());
    if (issue.acceptanceCriteria) parts.push(`Acceptance criteria:\n${issue.acceptanceCriteria}`);
  }
  parts.push(`Diff:\n${diffExcerpt}`);
  return [
    { role: 'system', content: SYSTEM },
    { role: 'user', content: parts.join('\n\n') },
  ];
}

/** Extract the first JSON object from model output (tolerates code fences and stray text). */
export function extractJson(text) {
  const s = String(text || '');
  const fenced = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = fenced ? fenced[1] : s;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('No JSON object in model output');
  return JSON.parse(candidate.slice(start, end + 1));
}

/**
 * Validate and normalise questions. Throws if nothing usable came back.
 * Options are shuffled with `random` so the correct answer is not always first.
 * `firstId` numbers the ids (q1, q2...) when questions are generated one slot at a time.
 * @returns {{ id: string, prompt: string, file: string|null, options: string[], correctIndex: number, explanation: string }[]}
 */
export function parseQuestions(text, { count = 3, random = Math.random, firstId = 1 } = {}) {
  const data = extractJson(text);
  const raw = Array.isArray(data) ? data : data.questions;
  if (!Array.isArray(raw)) throw new Error('Model output has no "questions" array');
  const out = [];
  for (const q of raw) {
    if (!q || typeof q.prompt !== 'string' || !q.prompt.trim()) continue;
    if (!Array.isArray(q.options) || q.options.length !== 4) continue;
    if (!q.options.every((o) => typeof o === 'string' && o.trim())) continue;
    if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== 4) continue;
    const ci = Number(q.correctIndex);
    if (!Number.isInteger(ci) || ci < 0 || ci > 3) continue;
    const order = shuffle([0, 1, 2, 3], random);
    out.push({
      id: `q${firstId + out.length}`,
      prompt: q.prompt.trim(),
      file: typeof q.file === 'string' && q.file.trim() ? q.file.trim() : null,
      options: order.map((i) => q.options[i].trim()),
      correctIndex: order.indexOf(ci),
      explanation: typeof q.explanation === 'string' ? q.explanation.trim() : '',
    });
    if (out.length === count) break;
  }
  if (out.length === 0) throw new Error('Model output had no valid questions');
  return out;
}

/** What the reviewer's browser may see: no answers, no explanations. */
export function publicQuestions(questions) {
  return questions.map(({ id, prompt, file, options }) => ({ id, prompt, file, options }));
}

function shuffle(arr, random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
