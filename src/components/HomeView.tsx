import React from 'react';
import {
  Atom,
  BookOpen,
  Cpu,
  Plus,
  Play,
  Sigma,
  Sparkles,
  Trash2,
  Trophy,
  Mic,
  CheckCircle2,
} from 'lucide-react';
import type { AppSettings, Deck, RoundReport } from '../types';
import { CatMascot } from './CatMascot';

interface HomeViewProps {
  decks: Deck[];
  reports: RoundReport[];
  masteryMap: Record<string, number>;
  settings: AppSettings;
  onStartDeck: (deck: Deck, questionIds?: string[]) => void;
  onOpenNewDeck: () => void;
  onDeleteDeck: (deckId: string) => void;
  onOpenSettings: () => void;
}

function getDeckIcon(iconName: string) {
  switch (iconName) {
    case 'Atom':
      return Atom;
    case 'Cpu':
      return Cpu;
    case 'Sigma':
      return Sigma;
    default:
      return BookOpen;
  }
}

function getAccentClasses(color: string) {
  switch (color) {
    case 'indigo':
      return {
        bg: 'bg-indigo-50 dark:bg-indigo-950/40',
        text: 'text-indigo-600 dark:text-indigo-400',
        border: 'border-indigo-200/70 dark:border-indigo-900',
      };
    case 'emerald':
      return {
        bg: 'bg-emerald-50 dark:bg-emerald-950/40',
        text: 'text-emerald-600 dark:text-emerald-400',
        border: 'border-emerald-200/70 dark:border-emerald-900',
      };
    case 'rose':
      return {
        bg: 'bg-rose-50 dark:bg-rose-950/40',
        text: 'text-rose-600 dark:text-rose-400',
        border: 'border-rose-200/70 dark:border-rose-900',
      };
    default:
      return {
        bg: 'bg-amber-50 dark:bg-amber-950/40',
        text: 'text-amber-600 dark:text-amber-400',
        border: 'border-amber-200/70 dark:border-amber-900',
      };
  }
}

export const HomeView: React.FC<HomeViewProps> = ({
  decks,
  reports,
  masteryMap,
  settings,
  onStartDeck,
  onOpenNewDeck,
  onDeleteDeck,
  onOpenSettings,
}) => {
  const totalQuestions = decks.reduce((sum, d) => sum + d.questions.length, 0);
  const masteredCount = Object.values(masteryMap).filter((s) => s >= 80).length;
  const avgScore =
    reports.length > 0
      ? Math.round(reports.reduce((s, r) => s + r.averageScore, 0) / reports.length)
      : null;

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-amber-200/80 dark:border-stone-700 bg-gradient-to-br from-amber-50 via-[#FFF9EE] to-orange-50 dark:from-stone-900 dark:via-stone-900 dark:to-stone-800 p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col md:flex-row items-center gap-6 justify-between">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left">
            <CatMascot mood="happy" size="lg" className="shrink-0" />
            <div className="space-y-2 max-w-xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-orange-100/80 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300">
                <Mic className="w-3.5 h-3.5" />
                费曼学习法 · 你来讲，猫猫听
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-stone-900 dark:text-stone-50">
                以教促学，把知识点真正讲透
              </h1>
              <p className="text-sm sm:text-base text-stone-600 dark:text-stone-300 leading-relaxed">
                选一个题库，直接开口给猫猫讲题。猫猫会实时点评、苏格拉底追问，并在一轮结束后把你
                <strong className="text-stone-900 dark:text-stone-100 font-semibold">讲不出来的盲区</strong>
                整理成白话复盘笔记。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenNewDeck}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl text-sm font-semibold bg-stone-900 dark:bg-orange-500 hover:bg-stone-800 dark:hover:bg-orange-600 text-white shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              自定义 / AI 出题
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl text-sm font-medium bg-white/90 dark:bg-stone-800 hover:bg-white dark:hover:bg-stone-700 text-stone-700 dark:text-stone-200 border border-stone-200 dark:border-stone-700 transition-all cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-orange-500" />
              {settings.provider === 'local' ? '本地模式（可接入 AI）' : `AI: ${settings.model}`}
            </button>
          </div>
        </div>

        {/* Quick Stats Strip */}
        <div className="grid grid-cols-3 gap-3 mt-6 pt-5 border-t border-amber-200/60 dark:border-stone-700/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/80 dark:bg-stone-800 flex items-center justify-center text-orange-500 shadow-xs">
              <Trophy className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold text-stone-900 dark:text-stone-100">{reports.length}</div>
              <div className="text-xs text-stone-500 dark:text-stone-400">已完成轮次</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/80 dark:bg-stone-800 flex items-center justify-center text-emerald-500 shadow-xs">
              <CheckCircle2 className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold text-stone-900 dark:text-stone-100">
                {masteredCount} <span className="text-xs font-normal text-stone-400">/ {totalQuestions}</span>
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400">已讲透题目</div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/80 dark:bg-stone-800 flex items-center justify-center text-indigo-500 shadow-xs">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="text-lg font-bold text-stone-900 dark:text-stone-100">
                {avgScore !== null ? `${avgScore}分` : '--'}
              </div>
              <div className="text-xs text-stone-500 dark:text-stone-400">历史均分</div>
            </div>
          </div>
        </div>
      </section>

      {/* Deck List */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">选择题库开始讲题</h2>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              每轮默认练习 {settings.questionsPerRound} 题，可在右上角设置调整
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {decks.map((deck) => {
            const Icon = getDeckIcon(deck.icon);
            const accent = getAccentClasses(deck.color);
            const deckMastered = deck.questions.filter(
              (q) => (masteryMap[q.id] ?? 0) >= 80
            ).length;
            const progressPct =
              deck.questions.length > 0
                ? Math.round((deckMastered / deck.questions.length) * 100)
                : 0;

            return (
              <div
                key={deck.id}
                className="group flex flex-col justify-between rounded-2xl border border-stone-200/90 dark:border-stone-700 bg-white dark:bg-stone-900 p-5 shadow-xs hover:shadow-md hover:border-orange-300 dark:hover:border-orange-500/60 transition-all"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className={`w-11 h-11 rounded-2xl ${accent.bg} ${accent.text} border ${accent.border} flex items-center justify-center`}>
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                        {deck.category}
                      </span>
                      {!deck.isBuiltIn && (
                        <button
                          type="button"
                          onClick={() => onDeleteDeck(deck.id)}
                          className="p-1.5 rounded-lg text-stone-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                          title="删除自定义题库"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 group-hover:text-orange-600 dark:group-hover:text-orange-400 transition-colors">
                      {deck.title}
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 line-clamp-2 leading-relaxed">
                      {deck.description}
                    </p>
                  </div>

                  {/* Mastery bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-stone-500 dark:text-stone-400">
                        共 {deck.questions.length} 题
                      </span>
                      <span className="font-medium text-stone-700 dark:text-stone-300">
                        已讲透 {deckMastered}/{deck.questions.length}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-orange-400 to-emerald-500 transition-all duration-500"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onStartDeck(deck)}
                  className="mt-5 w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-orange-50 dark:bg-stone-800 hover:bg-orange-500 hover:text-white text-orange-700 dark:text-orange-300 border border-orange-200/70 dark:border-stone-700 hover:border-orange-500 transition-all cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  开始这一轮讲题
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
