import { expect, it } from 'vitest';
import { planRound } from '../src/services/practice';
import type { Question, RoundReport } from '../src/types';

const questions = ['A','B','C','D','E'].map(id => ({ id })) as Question[];
const reports = ['A','B','C','A'].map(questionId => ({
  attempts: [{ questionId, finalFeedback: { score: questionId === 'B' ? 80 : 50 } }],
})) as RoundReport[];

it('prioritizes mistakes, unseen, weaker then mastered, using the latest attempt', () => {
  expect(planRound(questions, reports, new Set(['E']), 5).map(q => q.id)).toEqual(['E','D','C','A','B']);
});
it('rotates older mistakes first without changing deck order', () => {
  expect(planRound(questions, reports, new Set(['A','C']), 1)[0].id).toBe('C');
  expect(questions[0].id).toBe('A');
});
it('handles an empty deck and a first round', () => {
  expect(planRound([], [], new Set(), 3)).toEqual([]);
  expect(planRound(questions, [], new Set(), 2)).toEqual(questions.slice(0,2));
});
