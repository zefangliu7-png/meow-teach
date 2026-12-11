import React, { useState } from 'react';
import {
  RotateCcw,
  Download,
  Copy,
  Check,
  Home,
  AlertCircle,
  Lightbulb,
  Sparkles,
  BookOpenCheck,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { RoundReport } from '../types';
import { exportReportToMarkdown } from '../services/synthesis';
import { CatMascot } from './CatMascot';

interface ReviewViewProps {
  report: RoundReport;
  onRetryWeak: (deckId: string, weakQuestionIds: string[]) => void;
  onGoHome: () => void;
}

export const ReviewView: React.FC<ReviewViewProps> = ({
  report,
  onRetryWeak,
  onGoHome,
}) => {
  const [copied, setCopied] = useState(false);
  const [expandedAttemptId, setExpandedAttemptId] = useState<string | null>(null);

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
    a.download = `喵讲堂复盘-${report.deckTitle}-${new Date(report.completedAt).toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const mins = Math.max(1, Math.round(report.totalDurationSec / 60));

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      {/* Header Summary Card */}
      <section className="rounded-3xl border border-amber-200/80 dark:border-stone-700 bg-gradient-to-br from-amber-50 via-white to-emerald-50/40 dark:from-stone-900 dark:via-stone-900 dark:to-stone-800 p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col md:flex-row items-center gap-6 justify-between">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left">
            <CatMascot
              mood={report.averageScore >= 80 ? 'proud' : report.averageScore >= 60 ? 'happy' : 'comfort'}
              size="lg"
              className="shrink-0"
            />
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100/80 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300">
                <BookOpenCheck className="w-3.5 h-3.5" />
                本轮费曼复盘报告 · {report.deckTitle}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-50">
                本轮均分 {report.averageScore} 分
              </h1>
              <p className="text-sm sm:text-base text-stone-600 dark:text-stone-300 leading-relaxed max-w-xl">
                {report.overallSummary}
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 text-xs text-stone-500 dark:text-stone-400 pt-1">
                <span>共练习 {report.attempts.length} 题</span>
                <span>·</span>
                <span>用时约 {mins} 分钟</span>
                <span>·</span>
                <span>发现 {report.gaps.length} 个待梳理要点</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 shrink-0">
            {report.weakQuestionIds.length > 0 && (
              <button
                type="button"
                onClick={() => onRetryWeak(report.deckId, report.weakQuestionIds)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-semibold bg-orange-500 hover:bg-orange-600 text-white shadow-sm transition-all cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                只练本轮薄弱题 ({report.weakQuestionIds.length})
              </button>
            )}
            <button
              type="button"
              onClick={handleDownloadMarkdown}
              className="inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl text-sm font-medium bg-white dark:bg-stone-800 hover:bg-stone-50 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              导出笔记
            </button>
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl text-sm font-medium bg-white dark:bg-stone-800 hover:bg-stone-50 dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              {copied ? '已复制' : '复制 MD'}
            </button>
          </div>
        </div>
      </section>

      {/* Focused Knowledge Gap Synthesis */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-orange-500" />
          <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
            讲不出来的内容 · 专项梳理 ({report.gaps.length})
          </h2>
        </div>

        {report.gaps.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/30 p-6 text-center space-y-2">
            <p className="text-base font-semibold text-emerald-800 dark:text-emerald-200">
              🎉 完美通关！本轮所有核心知识点你都讲清楚了！
            </p>
            <p className="text-sm text-emerald-700/80 dark:text-emerald-300/80">
              你可以挑战新的题库，或者把课堂笔记导进来生成专属讲题任务。
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {report.gaps.map((gap, idx) => {
              const isMissed = gap.status === 'missed';
              return (
                <article
                  key={`${gap.questionId}-${gap.pointId}`}
                  className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 p-5 shadow-xs space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-stone-100 dark:bg-stone-800 text-xs font-bold text-stone-600 dark:text-stone-300 flex items-center justify-center">
                        {idx + 1}
                      </span>
                      <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                        {gap.pointLabel}
                      </h3>
                    </div>
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                        isMissed
                          ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                          : 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                      }`}
                    >
                      {isMissed ? '未讲出 · 核心盲区' : '模糊点 · 待补强'}
                    </span>
                  </div>

                  <div className="text-xs text-stone-400">
                    来源题目：{gap.questionTitle}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div className="rounded-xl bg-stone-50 dark:bg-stone-800/60 p-3.5 text-sm">
                      <div className="text-xs font-semibold text-stone-500 dark:text-stone-400 mb-1">
                        你刚才讲到
                      </div>
                      <p className="text-stone-600 dark:text-stone-300 leading-relaxed">
                        {gap.userSaidSummary}
                      </p>
                    </div>

                    <div className="rounded-xl bg-orange-50/70 dark:bg-orange-950/25 border border-orange-200/60 dark:border-orange-900/60 p-3.5 text-sm">
                      <div className="text-xs font-semibold text-orange-700 dark:text-orange-300 mb-1">
                        🐱 猫猫白话梳理
                      </div>
                      <p className="text-stone-800 dark:text-stone-100 leading-relaxed">
                        {gap.clearExplanation}
                      </p>
                    </div>
                  </div>

                  {(gap.pitfall || gap.analogy) && (
                    <div className="flex flex-col sm:flex-row gap-3 pt-1">
                      {gap.pitfall && (
                        <div className="flex-1 flex items-start gap-2 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-300">
                          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>
                            <strong>避坑提醒：</strong>
                            {gap.pitfall}
                          </span>
                        </div>
                      )}
                      {gap.analogy && (
                        <div className="flex-1 flex items-start gap-2 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200">
                          <Lightbulb className="w-4 h-4 shrink-0 mt-0.5" />
                          <span>
                            <strong>记忆类比：</strong>
                            {gap.analogy}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Study Plan */}
      <section className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 p-5 space-y-3">
        <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
          🎯 猫猫给你的下一步复习建议
        </h3>
        <ul className="space-y-2 text-sm text-stone-600 dark:text-stone-300">
          {report.studyPlan.map((step, i) => (
            <li key={i} className="flex items-start gap-2.5">
              <span className="w-5 h-5 rounded-full bg-orange-100 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Per-Question Breakdown */}
      <section className="space-y-3">
        <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
          📋 逐题讲评详情
        </h3>
        <div className="space-y-2.5">
          {report.attempts.map((a, idx) => {
            const expanded = expandedAttemptId === a.questionId;
            return (
              <div
                key={`${a.questionId}-${idx}`}
                className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedAttemptId(expanded ? null : a.questionId)}
                  className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-stone-50 dark:hover:bg-stone-800/60 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300 shrink-0">
                      Q{idx + 1}
                    </span>
                    <span className="font-semibold text-sm text-stone-800 dark:text-stone-100 truncate">
                      {a.questionTitle}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span
                      className={`text-sm font-bold ${
                        a.finalFeedback.score >= 80
                          ? 'text-emerald-600'
                          : a.finalFeedback.score >= 60
                            ? 'text-amber-600'
                            : 'text-rose-600'
                      }`}
                    >
                      {a.skipped ? '已跳过' : `${a.finalFeedback.score} 分`}
                    </span>
                    {expanded ? (
                      <ChevronUp className="w-4 h-4 text-stone-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-stone-400" />
                    )}
                  </div>
                </button>
                {expanded && (
                  <div className="px-5 pb-4 pt-1 border-t border-stone-100 dark:border-stone-800 space-y-2 text-sm text-stone-600 dark:text-stone-300">
                    <p>{a.finalFeedback.summary}</p>
                    {a.turns.filter((t) => t.role === 'user').length > 0 && (
                      <div className="rounded-xl bg-stone-50 dark:bg-stone-800/60 p-3 text-xs">
                        <div className="font-semibold text-stone-500 mb-1">你的原话记录：</div>
                        {a.turns
                          .filter((t) => t.role === 'user')
                          .map((t, ti) => (
                            <p key={ti} className="mt-1">
                              {t.content}
                            </p>
                          ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="flex justify-center pt-2">
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-semibold bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 transition-opacity cursor-pointer"
        >
          <Home className="w-4 h-4" />
          返回题库首页
        </button>
      </div>
    </div>
  );
};
