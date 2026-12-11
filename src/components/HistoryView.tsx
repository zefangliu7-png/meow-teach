import React from 'react';
import { Calendar, ChevronRight, RotateCcw, Trash2, BookOpen } from 'lucide-react';
import type { RoundReport } from '../types';
import { CatMascot } from './CatMascot';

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
      <div className="max-w-lg mx-auto py-16 text-center space-y-4">
        <CatMascot mood="curious" size="lg" />
        <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
          还没有复盘记录喵~
        </h2>
        <p className="text-sm text-stone-500 dark:text-stone-400">
          完成任意一轮费曼讲题后，你的成绩、讲解记录和盲区梳理都会自动保存在这里，方便随时二刷！
        </p>
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-orange-500 hover:bg-orange-600 text-white cursor-pointer"
        >
          <BookOpen className="w-4 h-4" />
          去选题讲一轮
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-10">
      <div>
        <h1 className="text-2xl font-bold text-stone-900 dark:text-stone-100">
          复盘历史与错题本
        </h1>
        <p className="text-xs text-stone-500 dark:text-stone-400 mt-1">
          共保存 {reports.length} 份复盘报告，所有数据安全保存在你的本地浏览器中
        </p>
      </div>

      <div className="space-y-3">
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
              className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 p-5 shadow-xs hover:border-orange-300 dark:hover:border-orange-500/60 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span
                    className={`text-sm font-bold px-2.5 py-0.5 rounded-lg ${
                      report.averageScore >= 80
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : report.averageScore >= 60
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                          : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                    }`}
                  >
                    {report.averageScore} 分
                  </span>
                  <h3 className="font-bold text-stone-900 dark:text-stone-100 truncate">
                    {report.deckTitle}
                  </h3>
                </div>
                <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5" />
                    {dateStr}
                  </span>
                  <span>·</span>
                  <span>{report.attempts.length} 题</span>
                  <span>·</span>
                  <span>{report.gaps.length} 个盲区要点</span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {report.weakQuestionIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onRetryWeak(report.deckId, report.weakQuestionIds)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300 hover:bg-orange-100 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    重练薄弱题
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onViewReport(report)}
                  className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 cursor-pointer"
                >
                  查看梳理
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteReport(report.id)}
                  className="p-2 rounded-xl text-stone-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                  title="删除记录"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
