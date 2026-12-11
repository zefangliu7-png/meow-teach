import React, { useState } from 'react';
import {
  Atom,
  BookOpen,
  Cpu,
  Plus,
  Play,
  Sigma,
  Trash2,
  Loader2,
  AlertCircle,
  Flag,
  SlidersHorizontal,
  ArrowUpRight,
} from 'lucide-react';
import type { AppSettings, Deck, MistakeItem, Question, RoundReport } from '../types';
import { generateComprehensiveProblem } from '../services/evaluator';

interface HomeViewProps {
  decks: Deck[];
  reports: RoundReport[];
  masteryMap: Record<string, number>;
  settings: AppSettings;
  mistakes: MistakeItem[];
  onStartDeck: (deck: Deck, questionIds?: string[]) => void;
  onStartGeneratedProblem: (deckId: string, question: Question) => void;
  onStartMistakeRound: () => void;
  onOpenNewDeck: () => void;
  onImportSampleDeck?: () => void;
  hasSampleDeckAvailable?: boolean;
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

export const HomeView: React.FC<HomeViewProps> = ({
  decks,
  reports,
  masteryMap,
  settings,
  mistakes,
  onStartDeck,
  onStartGeneratedProblem,
  onStartMistakeRound,
  onOpenNewDeck,
  onImportSampleDeck,
  hasSampleDeckAvailable = false,
  onDeleteDeck,
  onOpenSettings,
}) => {
  const [selectedDeckId, setSelectedDeckId] = useState<string>(decks[0]?.id ?? '');
  const [selectedChapter, setSelectedChapter] = useState<string>('random');
  const [calcDifficulty, setCalcDifficulty] = useState<'medium' | 'hard'>('medium');
  const [activeCategory, setActiveCategory] = useState<string>('ALL');
  const [isGenerating, setIsGenerating] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);

  const selectedDeck = decks.find((d) => d.id === selectedDeckId) ?? decks[0];
  const chapterOptions =
    selectedDeck?.chapters && selectedDeck.chapters.length > 0
      ? selectedDeck.chapters
      : [{ id: 'random', label: '全课程核心考点随机', focus: '' }];

  const categories = Array.from(new Set(decks.map((d) => d.category)));
  const filteredDecks =
    activeCategory === 'ALL' ? decks : decks.filter((d) => d.category === activeCategory);

  const hasAiConfigured = settings.provider !== 'local' && settings.apiKey.trim().length > 0;

  const handleGenerateCalcProblem = async () => {
    if (!selectedDeck) return;
    setGenError(null);
    setIsGenerating(true);
    try {
      const q = await generateComprehensiveProblem(
        selectedDeck,
        selectedChapter,
        calcDifficulty,
        settings
      );
      onStartGeneratedProblem(selectedDeck.id, q);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : '出题失败，请检查网络或模型设置');
    } finally {
      setIsGenerating(false);
    }
  };

  const totalQuestions = decks.reduce((sum, d) => sum + d.questions.length, 0);
  const masteredCount = Object.values(masteryMap).filter((s) => s >= 80).length;
  const avgScore =
    reports.length > 0
      ? Math.round(reports.reduce((s, r) => s + r.averageScore, 0) / reports.length)
      : null;

  return (
    <div className="space-y-10">
      {/* Workspace Header */}
      <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            口述讲题工作台
          </h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
            <span>已完成 {reports.length} 轮</span>
            <span>·</span>
            <span>
              已掌握 {masteredCount} / {totalQuestions} 题
            </span>
            <span>·</span>
            <span>历史均分 {avgScore !== null ? `${avgScore} 分` : '—'}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" strokeWidth={1.75} />
            {hasAiConfigured ? settings.model : '配置模型'}
          </button>
          <button
            type="button"
            onClick={onOpenNewDeck}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Plus className="w-4 h-4" strokeWidth={1.75} />
            新建题库
          </button>
        </div>
      </section>

      {/* Mistake Queue Strip — shown only when unresolved mistakes exist */}
      {mistakes.length > 0 && (
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/40 dark:bg-rose-950/20">
          <div className="flex items-start sm:items-center gap-2.5 text-sm">
            <Flag className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5 sm:mt-0" strokeWidth={1.75} />
            <div className="text-zinc-800 dark:text-zinc-200">
              <span className="font-medium">待重练错题：{mistakes.length} 道</span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 ml-2">
                下一轮对应题库会自动优先出现，讲透（≥75分）后自动移出
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onStartMistakeRound}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white shrink-0 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
            立即重练
          </button>
        </section>
      )}

      {/* Empty State when account has no decks yet */}
      {decks.length === 0 && (
        <section className="rounded-2xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/50 dark:bg-zinc-900/30 px-6 py-14 text-center space-y-5">
          <div className="space-y-2 max-w-md mx-auto">
            <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">
              当前账号还没有题库
            </h2>
            <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 leading-relaxed">
              初始账号默认没有任何题库。你可以新建自定义题库、粘贴笔记让 AI 出题，或导入 JSON；所有题库、错题与 API 密钥均与当前账号独立绑定。
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onOpenNewDeck}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Plus className="w-4 h-4" strokeWidth={1.75} />
              新建 / 导入题库
            </button>

            {hasSampleDeckAvailable && onImportSampleDeck && (
              <button
                type="button"
                onClick={onImportSampleDeck}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-white dark:hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <BookOpen className="w-4 h-4" strokeWidth={1.75} />
                导入示例：理论力学大题库
              </button>
            )}
          </div>
        </section>
      )}

      {/* On-Demand Problem Generator Toolbar */}
      {decks.length > 0 && (
        <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            按章节现出综合大题
          </h2>
          <span className="text-xs text-zinc-400 dark:text-zinc-500">
            自动避开题库原题，生成新变式并立即开讲
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 py-3.5 border-y border-zinc-200 dark:border-zinc-800">
          <select
            value={selectedDeck?.id ?? ''}
            onChange={(e) => {
              setSelectedDeckId(e.target.value);
              setSelectedChapter('random');
            }}
            disabled={isGenerating}
            className="px-3 py-2 rounded-lg text-xs sm:text-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-100 focus:outline-none focus:border-zinc-500 cursor-pointer max-w-full sm:max-w-[260px]"
            aria-label="选择课程题库"
          >
            {decks.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>

          <select
            value={selectedChapter}
            onChange={(e) => setSelectedChapter(e.target.value)}
            disabled={isGenerating}
            className="px-3 py-2 rounded-lg text-xs sm:text-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-800 dark:text-zinc-100 focus:outline-none focus:border-zinc-500 cursor-pointer max-w-full sm:max-w-[230px]"
            aria-label="选择章节"
          >
            {chapterOptions.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.label}
              </option>
            ))}
          </select>

          <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setCalcDifficulty('medium')}
              disabled={isGenerating}
              className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                calcDifficulty === 'medium'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              期末标准
            </button>
            <button
              type="button"
              onClick={() => setCalcDifficulty('hard')}
              disabled={isGenerating}
              className={`px-2.5 py-1.5 rounded-md font-medium transition-colors cursor-pointer ${
                calcDifficulty === 'hard'
                  ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              期末压轴
            </button>
          </div>

          <div className="sm:ml-auto">
            {hasAiConfigured ? (
              <button
                type="button"
                onClick={handleGenerateCalcProblem}
                disabled={isGenerating}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                    出题中…
                  </>
                ) : (
                  <>
                    <ArrowUpRight className="w-4 h-4" strokeWidth={1.75} />
                    生成并开讲
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                配置模型后使用
              </button>
            )}
          </div>
        </div>

        {genError && (
          <div className="flex items-center gap-2 text-xs text-rose-700 dark:text-rose-400 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/30">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{genError}</span>
          </div>
        )}
      </section>
      )}

      {/* Deck List */}
      {decks.length > 0 && (
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-baseline gap-3">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">课程题库</h2>
            <span className="text-xs text-zinc-400 dark:text-zinc-500">
              每轮 {settings.questionsPerRound} 题
            </span>
          </div>

          {categories.length > 1 && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setActiveCategory('ALL')}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  activeCategory === 'ALL'
                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                    : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                全部
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                    activeCategory === cat
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                      : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDecks.map((deck) => {
            const Icon = getDeckIcon(deck.icon);
            const deckMastered = deck.questions.filter(
              (q) => (masteryMap[q.id] ?? 0) >= 80
            ).length;
            const progressPct =
              deck.questions.length > 0
                ? Math.round((deckMastered / deck.questions.length) * 100)
                : 0;
            const deckMistakeCount = mistakes.filter((m) => m.deckId === deck.id).length;

            return (
              <div
                key={deck.id}
                className="flex flex-col justify-between rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 p-5 hover:border-zinc-400 dark:hover:border-zinc-600 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
                      <Icon className="w-4 h-4" strokeWidth={1.75} />
                      <span className="text-xs">{deck.category}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {deckMistakeCount > 0 && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                          <Flag className="w-3 h-3" strokeWidth={1.75} />
                          {deckMistakeCount} 错题
                        </span>
                      )}
                      {!deck.isBuiltIn && (
                        <button
                          type="button"
                          onClick={() => onDeleteDeck(deck.id)}
                          className="p-1 rounded-md text-zinc-400 hover:text-rose-600 transition-colors cursor-pointer"
                          title="删除题库"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      )}
                    </div>
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                      {deck.title}
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1.5 line-clamp-2 leading-relaxed">
                      {deck.description}
                    </p>
                  </div>

                  <div className="space-y-1.5 pt-2">
                    <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      <span>{deck.questions.length} 题</span>
                      <span>
                        已掌握 {deckMastered}/{deck.questions.length}
                      </span>
                    </div>
                    <div className="h-1 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full bg-zinc-900 dark:bg-zinc-100 transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onStartDeck(deck)}
                  className="mt-5 w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium border border-zinc-200 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-900 hover:text-white dark:hover:bg-zinc-100 dark:hover:text-zinc-900 hover:border-zinc-900 dark:hover:border-zinc-100 transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
                  开始讲题
                </button>
              </div>
            );
          })}
        </div>
      </section>
      )}
    </div>
  );
};
