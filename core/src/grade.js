// Deterministic grading of a reviewer's answers.
import { t } from './i18n/index.js';

/**
 * @param {{ id: string, file: string|null, options: string[], correctIndex: number, explanation: string }[]} questions
 * @param {Record<string, number>} answers  question id -> chosen option index
 * @param {{ passMark?: number, locale?: string }} [opts]  passMark = share of correct answers needed (default: all)
 */
export function grade(questions, answers, { passMark = 1, locale = 'en' } = {}) {
  const results = questions.map((q) => {
    const chosen = Number.isInteger(answers?.[q.id]) ? answers[q.id] : null;
    const correct = chosen === q.correctIndex;
    return {
      id: q.id,
      chosen,
      correct,
      file: q.file,
      // Only reveal the right answer for questions the reviewer got wrong.
      ...(correct ? {} : { correctOption: q.options[q.correctIndex], explanation: q.explanation }),
    };
  });
  const right = results.filter((r) => r.correct).length;
  const total = questions.length;
  const passed = total > 0 && right / total >= passMark;
  const reviewFiles = [...new Set(results.filter((r) => !r.correct && r.file).map((r) => r.file))];
  return {
    passed,
    score: { right, total },
    results,
    reviewFiles,
    message: passed
      ? t('grade.passed', {}, locale)
      : t('grade.failed', { wrong: total - right, total }, locale),
  };
}
