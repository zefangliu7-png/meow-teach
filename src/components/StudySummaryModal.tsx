import React from 'react';
import { Clock, CheckCircle2, Play, LogOut, Volume2 } from 'lucide-react';

interface StudySummaryModalProps {
  isOpen: boolean;
  sessionSec: number;
  totalSec: number;
  onContinue: () => void;
  onReturnWelcome: () => void;
  onReplayVoice: () => void;
}

export function formatStudyDurationChinese(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h} 小时 ${m} 分 ${s} 秒`;
  if (m > 0) return `${m} 分 ${s} 秒`;
  return `${s} 秒`;
}

export function formatClockTimer(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  if (h > 0) return `${String(h).padStart(2, '0')}:${mm}:${ss}`;
  return `${mm}:${ss}`;
}

export const StudySummaryModal: React.FC<StudySummaryModalProps> = ({
  isOpen,
  sessionSec,
  totalSec,
  onContinue,
  onReturnWelcome,
  onReplayVoice,
}) => {
  if (!isOpen) return null;

  const sessionText = formatStudyDurationChinese(sessionSec);
  const totalText = formatStudyDurationChinese(totalSec);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="本次学习时长播报"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#141519] border border-zinc-200 dark:border-zinc-800 shadow-2xl p-6 sm:p-7 space-y-6">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              学习进度已安全保留
            </div>
            <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
              本次学习已完成
            </h2>
          </div>

          <button
            type="button"
            onClick={onReplayVoice}
            className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
            title="再次语音播报"
            aria-label="再次语音播报本次学习时长"
          >
            <Volume2 className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-5 text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
            本次专注学习时长
          </div>
          <div className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 tabular-nums">
            {sessionText}
          </div>
          <div className="text-xs text-zinc-400 dark:text-zinc-500">
            累计学习总时长：{totalText}
          </div>
        </div>

        <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed text-center">
          你当前的题库进度、错题本与复盘记录都已完整保存，随时可以回来继续。
        </p>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={onReturnWelcome}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-sm font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" strokeWidth={1.75} />
            返回开屏
          </button>

          <button
            type="button"
            onClick={onContinue}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Play className="w-4 h-4" strokeWidth={1.75} />
            继续学习
          </button>
        </div>
      </div>
    </div>
  );
};
