import { describe, expect, it } from 'vitest';
import { DEFAULT_DECKS } from '../src/data/defaultDecks';
import { evaluateLocally } from '../src/services/evaluator';
import { buildRoundReport, exportReportToMarkdown } from '../src/services/synthesis';
import type { QuestionAttempt } from '../src/types';

describe('buildRoundReport & exportReportToMarkdown', () => {
  const deck = DEFAULT_DECKS[1]; // CS deck

  it('collects missed and partial key points into focused gap review items', () => {
    const q1 = deck.questions[0];
    const q2 = deck.questions[1];

    const fb1 = evaluateLocally(q1, 'TCP三次握手是为了确认双方的发送和接收能力正常。', [], 'standard');
    const fb2 = evaluateLocally(
      q2,
      '进程是资源分配的基本单位，拥有独立虚拟地址空间；线程是CPU调度的基本单位，共享地址空间但有独立栈。因为线程切换不用切换页表和刷新TLB缓存，所以开销小得多。',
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
