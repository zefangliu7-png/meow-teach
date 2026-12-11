import React from 'react';
import { Calendar, ChevronRight, RotateCcw, Trash2, BookOpen } from 'lucide-react';
import type { RoundReport } from '../types';

interface HistoryViewProps {
  reports: RoundReport[];
  onViewReport: (report: RoundReport) => void;
  onRetryWeak: (deckId: string, weakQuestionIds: string[]) => void;
  onDeleteReport: (reportId: string) => void;
  onGoHome: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  reports,
  onViewReport,
  onRetryWeak,
  onDeleteReport,
  onGoHome,
}) => {
  if (reports.length === 0) {
    return (
      <div className="max-w-md mx-auto py-20 text-center space-y-4">
        <BookOpen className="w-8 h-8 mx-auto text-zinc-400" strokeWidth={1.5} />
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">暂无复盘记录</h2>
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          完成任意一轮讲题后，成绩与待补强要点会自动整理在此。
        </p>
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 cursor-pointer"
        >
          开始讲题
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12">
      <div className="pb-4 border-b border-zinc-200 dark:border-zinc-800">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50 tracking-tight">
          复盘本
        </h1>
        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 tabular-nums">
          共 {reports.length} 份练习记录
        </p>
      </div>

      <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border-b border-zinc-200 dark:border-zinc-800">
        {reports.map((report) => {
          const dateStr = new Date(report.completedAt).toLocaleString('zh-CN', {
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
          });

          return (
            <div
              key={report.id}
              className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-baseline gap-3">
                  <span
                    className={`text-sm font-semibold tabular-nums shrink-0 ${
                      report.averageScore >= 80
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : report.averageScore >= 60
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {report.averageScore} 分
                  </span>
                  <h3 className="font-medium text-sm sm:text-base text-zinc-900 dark:text-zinc-100 truncate">
                    {report.deckTitle}
                  </h3>
                </div>
                <div className="flex items-center gap-2.5 text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {dateStr}
                  </span>
                  <span>·</span>
                  <span>{report.attempts.length} 题</span>
                  <span>·</span>
                  <span>{report.gaps.length} 个待补强点</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {report.weakQuestionIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onRetryWeak(report.deckId, report.weakQuestionIds)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                    重练薄弱题
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onViewReport(report)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 cursor-pointer"
                >
                  查看详情
                  <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteReport(report.id)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 transition-colors cursor-pointer"
                  title="删除记录"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
