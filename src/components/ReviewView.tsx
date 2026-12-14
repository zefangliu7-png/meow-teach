import React, { useState } from 'react';
import {
  RotateCcw,
  Download,
  Copy,
  Check,
  Home,
  AlertCircle,
  Lightbulb,
  BookOpenCheck,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
} from 'lucide-react';
import type { Deck, RoundReport } from '../types';
import { exportReportToMarkdown, persuasionLabel } from '../services/synthesis';
import { MathText } from './MathText';
import { SolutionWalkthrough } from './SolutionWalkthrough';

interface ReviewViewProps {
  report: RoundReport;
  decks?: Deck[];
  onRetryWeak: (deckId: string, weakQuestionIds: string[]) => void;
  onGoHome: () => void;
  onNextRound: (deck: Deck) => void;
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  report,
  decks = [],
  onRetryWeak,
  onGoHome,
  onNextRound,
}) => {
  const [copied, setCopied] = useState(false);
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);

  const deck = decks.find((d) => d.id === report.deckId);
  const questionById = new Map(deck?.questions.map((q) => [q.id, q]) ?? []);

  const handleCopyMarkdown = async () => {
    const md = exportReportToMarkdown(report);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleDownloadMarkdown = () => {
    const md = exportReportToMarkdown(report);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `复盘-${report.deckTitle}-${new Date(report.completedAt).toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const mins = Math.max(1, Math.round(report.totalDurationSec / 60));

  return (
    <div className="max-w-3xl mx-auto space-y-10 pb-14">
      {/* Report Header */}
      <section className="paper flex flex-col gap-5 p-5 sm:p-7">
        <div className="space-y-2">
          <div className="text-xs text-zinc-500 dark:text-zinc-400">{report.deckTitle}</div>
          <div className="flex items-baseline gap-3">
            <h1 className="text-3xl font-semibold text-zinc-900 dark:text-zinc-50 tabular-nums">
              {report.averageScore} 分
            </h1>
            <span className="text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
              {report.attempts.length} 题 · 约 {mins} 分钟 · {report.gaps.length} 个待补强要点
            </span>
          </div>
          <p className="text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed max-w-xl">
            {report.overallSummary}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {report.weakQuestionIds.length > 0 && (
            <button
              type="button"
              onClick={() => onRetryWeak(report.deckId, report.weakQuestionIds)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              重练薄弱题 ({report.weakQuestionIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            导出笔记
          </button>
          <button
            type="button"
            onClick={handleCopyMarkdown}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" strokeWidth={1.75} />
            ) : (
              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
            )}
            {copied ? '已复制' : '复制'}
          </button>
        </div>
      </section>

      {/* Knowledge Gaps Section */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <BookOpenCheck className="w-4 h-4 text-zinc-500" strokeWidth={1.75} />
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            待补强要点 ({report.gaps.length})
          </h2>
        </div>

        {report.gaps.length === 0 ? (
          <div className="flex items-center gap-2.5 py-6 border-y border-zinc-200 dark:border-zinc-800 text-sm text-zinc-700 dark:text-zinc-300">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" strokeWidth={1.75} />
            <span>本轮所有核心要点均已掌握。</span>
          </div>
        ) : (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border-y border-zinc-200 dark:border-zinc-800">
            {report.gaps.map((gap, idx) => {
              const isMissed = gap.status === 'missed';
              return (
                <article key={`${gap.questionId}-${gap.pointId}`} className="py-5 space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex items-baseline gap-2.5">
                      <span className="text-xs font-mono text-zinc-400 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <h3 className="text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-100">
                        <MathText text={gap.pointLabel} />
                      </h3>
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        isMissed
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {isMissed ? '未讲出' : '待补强'}
                    </span>
                  </div>

                  <div className="text-xs text-zinc-400 dark:text-zinc-500 pl-6">
                    <MathText text={gap.questionTitle} />
                  </div>

                  <div className="pl-6 space-y-2.5 text-sm">
                    <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed">
                      <span className="font-medium text-zinc-700 dark:text-zinc-300 mr-1.5">你的讲解：</span>
                      {gap.userSaidSummary}
                    </p>
                    <p className="text-zinc-800 dark:text-zinc-200 leading-7 pl-3 border-l-2 border-zinc-300 dark:border-zinc-700">
                      <MathText text={gap.clearExplanation} />
                    </p>

                    {gap.pitfall && (
                      <div className="flex items-start gap-2 text-xs text-rose-700 dark:text-rose-400 leading-relaxed pt-1">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={1.75} />
                        <span>
                          <strong className="font-medium">易错点：</strong>
                          <MathText text={gap.pitfall} />
                        </span>
                      </div>
                    )}

                    {gap.analogy && (
                      <div className="flex items-start gap-2 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                        <Lightbulb className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={1.75} />
                        <span>
                          <strong className="font-medium text-zinc-700 dark:text-zinc-300">直觉理解：</strong>
                          <MathText text={gap.analogy} />
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Study Plan */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">下一步建议</h2>
        <ol className="space-y-2 text-sm text-zinc-600 dark:text-zinc-300">
          {report.studyPlan.map((step, i) => (
            <li key={i} className="flex items-baseline gap-2.5">
              <span className="text-xs font-mono text-zinc-400 tabular-nums">{i + 1}.</span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* Per-Question Breakdown */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">逐题记录</h2>
        <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border-y border-zinc-200 dark:border-zinc-800">
          {report.attempts.map((a, idx) => {
            const expanded = expandedAttemptId === a.questionId;
            return (
              <div key={`${a.questionId}-${idx}`}>
                <button
                  type="button"
                  onClick={() => setExpandedAttemptId(expanded ? null : a.questionId)}
                  className="w-full flex items-center justify-between gap-4 py-3.5 text-left hover:bg-zinc-50/70 dark:hover:bg-zinc-900/50 transition-colors cursor-pointer"
                >
                  <div className="flex items-baseline gap-3 min-w-0">
                    <span className="text-xs font-mono text-zinc-400 shrink-0 tabular-nums">
                      Q{idx + 1}
                    </span>
                    <span className="font-medium text-sm text-zinc-900 dark:text-zinc-100 truncate">
                      <MathText text={a.questionTitle} />
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-xs font-semibold tabular-nums ${
                        a.skipped || a.gaveUp
                          ? 'text-rose-600 dark:text-rose-400'
                          : a.finalFeedback.score >= 80
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : a.finalFeedback.score >= 60
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {a.gaveUp ? '已入错题本' : a.skipped ? '已跳过' : `${a.finalFeedback.score} 分`}
                    </span>
                    {expanded ? (
                      <ChevronUp className="w-4 h-4 text-zinc-400" strokeWidth={1.75} />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-zinc-400" strokeWidth={1.75} />
                    )}
                  </div>
                </button>
                {expanded && (
                  <div className="pb-5 pl-2 sm:pl-7 space-y-4 text-sm text-zinc-600 dark:text-zinc-300">
                    <p>
                      <MathText text={a.finalFeedback.summary} />
                    </p>
                    {(a.finalFeedback.persuasionScore !== undefined || a.finalFeedback.persuasionComment) && (
                      <div className="space-y-1.5 text-xs leading-relaxed">
                        <span className="inline-flex items-center gap-2 rounded-md bg-zinc-100 dark:bg-zinc-800 px-2 py-1 font-medium tabular-nums text-zinc-800 dark:text-zinc-200">
                          能否说服他人
                          {a.finalFeedback.persuasionScore !== undefined && ` · ${a.finalFeedback.persuasionScore} 分`}
                          <span>{persuasionLabel(a.finalFeedback)}</span>
                        </span>
                        {a.finalFeedback.persuasionComment && <p><MathText text={a.finalFeedback.persuasionComment} /></p>}
                      </div>
                    )}
                    {a.turns.filter((t) => t.role === 'user').length > 0 && (
                      <div className="pl-3 border-l-2 border-zinc-200 dark:border-zinc-700 text-xs text-zinc-500 dark:text-zinc-400 space-y-1">
                        {a.turns
                          .filter((t) => t.role === 'user')
                          .map((t, ti) => (
                            <div key={ti} className="space-y-1">
                              {!!t.photoCount && (
                                <span className="inline-block rounded bg-zinc-100 dark:bg-zinc-800 px-2 py-1">
                                  已拍照上传 {t.photoCount} 张解答过程
                                </span>
                              )}
                              {t.content && <p className="whitespace-pre-wrap">{t.content}</p>}
                            </div>
                          ))}
                      </div>
                    )}
                    {questionById.get(a.questionId)?.solutionSteps && (
                      <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
        {deck && deck.questions.length > 0 && (
          <button className="primary" onClick={() => onNextRound(deck)}>继续下一轮</button>
        )}
                        <SolutionWalkthrough
                          question={questionById.get(a.questionId)!}
                          deck={{ title: report.deckTitle, category: '' }}
                          compact
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
        {deck && deck.questions.length > 0 && (
          <button className="primary" onClick={() => onNextRound(deck)}>继续下一轮</button>
        )}
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
        >
          <Home className="w-4 h-4" strokeWidth={1.75} />
          返回题库
        </button>
      </div>
    </div>
  );
};
