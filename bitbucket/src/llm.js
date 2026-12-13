// Question generation with Forge LLM. The model only writes questions; grading is done in code.
import { chat, list } from '@forge/llm';
import { buildQuestionPrompt, parseQuestions } from '@know-your-diff/core';

let cachedModel = null;

/** Prefer an active Sonnet-class model (good questions, moderate cost); fall back to any active model. */
async function pickModel() {
  if (cachedModel) return cachedModel;
  const { models } = await list();
  const active = models.filter((m) => m.status === 'active');
  const byClass = (c) => active.find((m) => m.class === c);
  cachedModel = (byClass('sonnet') || byClass('haiku') || active[0])?.model;
  if (!cachedModel) throw new Error('No Forge LLM model available');
  return cachedModel;
}

const textOf = (content) =>
  typeof content === 'string' ? content : (content || []).map((p) => p.text || '').join('');

/**
 * @returns {Promise<{ questions: ReturnType<typeof parseQuestions>, model: string, tokens: number }>}
 */
export async function generateQuestions({ diffExcerpt, title, issue, count, focus, avoid, firstId = 1 }) {
  const model = await pickModel();
  const messages = buildQuestionPrompt({ diffExcerpt, title, issue, count, focus, avoid });
  let lastError;
  let tokens = 0;
  // One retry if the model returns malformed JSON.
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await chat({ model, messages, temperature: 0.3, max_completion_tokens: count === 1 ? 900 : 2500 });
    tokens += res.usage?.total_tokens || 0;
    try {
      const questions = parseQuestions(textOf(res.choices?.[0]?.message?.content), { count, firstId });
      return { questions, model, tokens };
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError;
}
