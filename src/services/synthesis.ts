import type { Deck, GapItem, QuestionAttempt, RoundReport } from '../types';

/**
 * Synthesizes an end-of-round Knowledge Gap Review Report ("本轮讲不出来的内容专项梳理").
 */
export function buildRoundReport(
  deck: Deck,
  attempts: QuestionAttempt[],
  totalDurationSec: number
): RoundReport {
  const questionMap = new Map(deck.questions.map((q) => [q.id, q]));

  const averageScore =
    attempts.length > 0
      ? Math.round(
          attempts.reduce((sum, a) => sum + a.finalFeedback.score, 0) / attempts.length
        )
      : 0;

  const gaps: GapItem[] = [];
  const weakQuestionIds: string[] = [];

  for (const attempt of attempts) {
    const question = questionMap.get(attempt.questionId);
    const userTurnsText = attempt.turns
      .filter((t) => t.role === 'user')
      .map((t) => t.content.trim())
      .filter(Boolean)
      .join(' / ');

    const userSaidSummary = attempt.skipped
      ? '（本题已跳过，暂时还没讲出来）'
      : userTurnsText
        ? userTurnsText.length > 90
          ? `${userTurnsText.slice(0, 90)}…`
          : userTurnsText
        : '（未作答）';

    let hasGapInQuestion = attempt.skipped || attempt.finalFeedback.score < 75;

    for (const assessment of attempt.finalFeedback.pointAssessments) {
      if (assessment.status === 'missed' || assessment.status === 'partial') {
        hasGapInQuestion = true;
        const kp = question?.keyPoints.find((k) => k.id === assessment.pointId);
        gaps.push({
          questionId: attempt.questionId,
          questionTitle: attempt.questionTitle,
          pointId: assessment.pointId,
          pointLabel: assessment.label,
          status: assessment.status,
          userSaidSummary,
          clearExplanation: kp?.explanation || assessment.comment,
          pitfall: kp?.pitfall,
          analogy: question?.analogy,
        });
      }
    }

    if (hasGapInQuestion) {
      weakQuestionIds.push(attempt.questionId);
    }
  }

  const missedCount = gaps.filter((g) => g.status === 'missed').length;
  const partialCount = gaps.filter((g) => g.status === 'partial').length;

  let overallSummary: string;
  if (gaps.length === 0) {
    overallSummary = `太厉害了喵！本轮 ${attempts.length} 道题你全都讲得清清楚楚，均分高达 ${averageScore} 分，没有任何明显盲区！`;
  } else if (averageScore >= 75) {
    overallSummary = `本轮表现很扎实（均分 ${averageScore} 分）！你在大部分核心概念上都能自如输出，猫猫帮你把剩下的 ${missedCount} 个遗漏点和 ${partialCount} 个模糊点整理好了，花 2 分钟过一遍就能彻底通关。`;
  } else {
    overallSummary = `辛苦你认真讲完这 ${attempts.length} 题啦（均分 ${averageScore} 分）！发现讲不出来的地方正是进步最快的时候——本轮共揪出 ${missedCount} 个核心盲区和 ${partialCount} 个模糊点，下面猫猫按“大白话 + 避坑指南”给你一条条梳通！`;
  }

  const studyPlan: string[] = [];
  if (missedCount > 0) {
    studyPlan.push(`优先攻克 ${missedCount} 个红色「未讲出」盲区：先看懂猫猫的白话梳理，合上屏幕自己复述一遍。`);
  }
  if (partialCount > 0) {
    studyPlan.push(`补强 ${partialCount} 个琥珀色「模糊点」：重点记住其中的因果链条和易错前提。`);
  }
  if (weakQuestionIds.length > 0) {
    studyPlan.push(`点击下方「只练本轮薄弱题」，趁热打铁把这 ${weakQuestionIds.length} 道题再给猫猫讲一遍，直到全绿！`);
  } else {
    studyPlan.push('可以挑战更高难度的题库，或者把你自己的课程笔记导入进来考考自己！');
  }

  return {
    id: `report-${Date.now()}`,
    deckId: deck.id,
    deckTitle: deck.title,
    completedAt: Date.now(),
    totalDurationSec,
    averageScore,
    attempts,
    gaps,
    overallSummary,
    studyPlan,
    weakQuestionIds,
  };
}

/**
 * Exports a RoundReport to clean, readable Markdown notes for Obsidian / Notion / GitHub.
 */
export function exportReportToMarkdown(report: RoundReport): string {
  const dateStr = new Date(report.completedAt).toLocaleString('zh-CN');
  const mins = Math.max(1, Math.round(report.totalDurationSec / 60));

  const lines: string[] = [
    `# 🐱 喵讲堂 · 费曼讲题复盘报告`,
    '',
    `- **题库**：${report.deckTitle}`,
    `- **完成时间**：${dateStr}`,
    `- **本轮均分**：${report.averageScore} / 100`,
    `- **用时**：约 ${mins} 分钟（共 ${report.attempts.length} 题）`,
    '',
    `> ${report.overallSummary}`,
    '',
    `## 🔍 讲不出来的内容 · 专项梳理 (${report.gaps.length} 项)`,
    '',
  ];

  if (report.gaps.length === 0) {
    lines.push('本轮全部要点均已讲透，没有遗漏盲区！继续保持！', '');
  } else {
    report.gaps.forEach((gap, idx) => {
      const badge = gap.status === 'missed' ? '🔴 未讲出' : '🟡 模糊待补强';
      lines.push(
        `### ${idx + 1}. ${gap.pointLabel}（${badge}）`,
        `- **所属题目**：${gap.questionTitle}`,
        `- **你刚才讲到**：${gap.userSaidSummary}`,
        `- **猫猫白话梳理**：${gap.clearExplanation}`
      );
      if (gap.pitfall) {
        lines.push(`- **⚠️ 常见易错点**：${gap.pitfall}`);
      }
      if (gap.analogy) {
        lines.push(`- **💡 生活类比**：${gap.analogy}`);
      }
      lines.push('');
    });
  }

  lines.push(`## 📋 逐题讲评记录`, '');
  report.attempts.forEach((a, idx) => {
    lines.push(
      `### Q${idx + 1}. ${a.questionTitle}（${a.finalFeedback.score} 分）`,
      `- **猫猫点评**：${a.finalFeedback.summary}`,
      ''
    );
  });

  lines.push(`## 🎯 下一步复习建议`, '');
  report.studyPlan.forEach((step) => {
    lines.push(`- ${step}`);
  });

  return lines.join('\n');
}
