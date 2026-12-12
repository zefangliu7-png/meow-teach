import type { Question, RoundReport } from '../types';

/** Reports arrive newest first. Rotate within each priority group by last practice. */
export function planRound(questions: Question[], reports: RoundReport[], mistakes: Set<string>, limit: number) {
  const recent = new Map<string, { rank: number; mastered: boolean }>();
  reports.forEach((report, rank) => {
    for (const attempt of report.attempts) {
      if (!recent.has(attempt.questionId)) {
        recent.set(attempt.questionId, { rank, mastered: attempt.finalFeedback.score >= 80 });
      }
    }
  });
  const group = (id: string) => {
    if (mistakes.has(id)) return 0;
    const last = recent.get(id);
    return !last ? 1 : last.mastered ? 3 : 2;
  };
  return [...questions].sort((a, b) => group(a.id) - group(b.id)
    || (recent.get(b.id)?.rank ?? reports.length) - (recent.get(a.id)?.rank ?? reports.length))
    .slice(0, Math.max(1, limit));
}
