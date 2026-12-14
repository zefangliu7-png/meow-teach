import { describe, expect, it } from 'vitest';
import { DEFAULT_DECKS } from '../src/data/defaultDecks';
import { evaluateLocally } from '../src/services/evaluator';
import { buildRoundReport, exportReportToMarkdown } from '../src/services/synthesis';
import type { QuestionAttempt } from '../src/types';

describe('buildRoundReport & exportReportToMarkdown', () => {
  const deck = DEFAULT_DECKS[0];

  it.each([
    ['', '（已拍照上传 2 张解答过程）'],
    ['取向右为正', '[已拍照 2 张] 取向右为正'],
  ])('summarizes photo submissions with optional text "%s" and exports persuasion', (content, expected) => {
    const q = deck.questions[0];
    const report = buildRoundReport(deck, [{
      questionId: q.id, questionTitle: q.title, questionPrompt: q.prompt,
      skipped: false, durationSec: 25,
      turns: [{
        role: 'user', content, timestamp: 1, inputMode: content ? 'hybrid' : 'photo',
        photoCount: 2, photoNames: ['1.jpg', '2.jpg'],
      }],
      finalFeedback: {
        ...evaluateLocally(q, '', []), engine: 'ai', persuasionScore: 55,
        persuasionVerdict: 'needs_bridge', persuasionComment: '我还没看懂第二步为何能消去未知量。',
      },
    }], 25);

    expect(report.gaps[0].userSaidSummary).toBe(expected);
    const markdown = exportReportToMarkdown(report);
    expect(markdown).toContain(expected);
    expect(markdown).not.toContain('（未作答）');
    expect(markdown).toContain('- **说服力评估**：55 分（还差临门一脚） — 我还没看懂第二步为何能消去未知量。');
  });

  it('collects missed and partial key points into focused gap review items', () => {
    const q1 = deck.questions[0];
    const q2 = deck.questions[1];

    const fb1 = evaluateLocally(q1, '只记得弹簧弹力不变。', [], 'standard');
    const fb2 = evaluateLocally(
      q2,
      q2.keyPoints.map((kp) => `因为${kp.keywords.slice(0, 3).join('、')}`).join('；'),
      [],
      'standard'
    );

    const attempts: QuestionAttempt[] = [
      {
        questionId: q1.id,
        questionTitle: q1.title,
        questionPrompt: q1.prompt,
        skipped: false,
        durationSec: 45,
        turns: [{ role: 'user', content: 'TCP三次握手是为了确认双方的发送和接收能力正常。', timestamp: 1 }],
        finalFeedback: fb1,
      },
      {
        questionId: q2.id,
        questionTitle: q2.title,
        questionPrompt: q2.prompt,
        skipped: false,
        durationSec: 60,
        turns: [{ role: 'user', content: '进程是资源分配...', timestamp: 2 }],
        finalFeedback: fb2,
      },
    ];

    const report = buildRoundReport(deck, attempts, 105);

    expect(report.attempts).toHaveLength(2);
    expect(report.gaps.length).toBeGreaterThan(0);
    expect(report.weakQuestionIds).toContain(q1.id);
    expect(report.studyPlan.length).toBeGreaterThan(0);

    const md = exportReportToMarkdown(report);
    expect(md).toContain('# 🐱 喵讲堂 · 费曼讲题复盘报告');
    expect(md).toContain('讲不出来的内容 · 专项梳理');
    expect(md).toContain(q1.title);
  });
});
