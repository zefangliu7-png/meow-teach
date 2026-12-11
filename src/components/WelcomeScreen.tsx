import React from 'react';
import { ArrowRight, Moon, Sun } from 'lucide-react';

interface WelcomeScreenProps {
  theme: 'light' | 'dark' | 'system';
  onToggleTheme: () => void;
  onStartStudy: () => void;
}

export const WelcomeScreen: React.FC<WelcomeScreenProps> = ({
  theme,
  onToggleTheme,
  onStartStudy,
}) => {
  return (
    <div className="min-h-screen flex flex-col bg-white dark:bg-[#0E0F12] text-zinc-900 dark:text-zinc-100 transition-colors">
      {/* Minimal top-right theme toggle */}
      <div className="flex justify-end px-6 py-5">
        <button
          type="button"
          onClick={onToggleTheme}
          className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
          title="切换白日 / 黑夜模式"
          aria-label="切换主题"
        >
          {theme === 'dark' ? (
            <Sun className="w-4 h-4" strokeWidth={1.75} />
          ) : (
            <Moon className="w-4 h-4" strokeWidth={1.75} />
          )}
        </button>
      </div>

      {/* Centered Welcome Copy + Single Start CTA */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 pb-20 text-center">
        <div className="max-w-xl space-y-10">
          <h1 className="text-2xl sm:text-4xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 leading-snug">
            欢迎来到喵讲堂，准备好用自己的话讲透知识了吗？
          </h1>

          <div>
            <button
              type="button"
              onClick={onStartStudy}
              className="inline-flex items-center gap-2.5 px-8 py-3.5 rounded-xl text-sm sm:text-base font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 active:scale-[0.99] transition-all shadow-sm cursor-pointer"
            >
              <span>开始学习</span>
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
