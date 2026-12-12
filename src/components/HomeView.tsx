import { ModelLimit, providerNames } from '../services/gateway';
import { StudyArt } from './StudyArt';
import { QuestionPicker } from './QuestionPicker';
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
  ListChecks,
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
  onSwitchEngine: (provider: AppSettings['provider']) => void;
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
  onSwitchEngine,
}) => {
  const [picking, setPicking] = useState<Deck | null>(null);
  const [selectedDeckId, setSelectedDeckId] = useState<string>(decks[0]?.id ?? '');
  const [selectedChapter, setSelectedChapter] = useState<string>('random');
  const [calcDifficulty, setCalcDifficulty] = useState<'medium' | 'hard'>('medium');
  const [category, setActiveCategory] = useState<string>('ALL');
  const [isGenerating, setIsGenerating] = useState(false);
  const [failure, setFailure] = useState<{engine:string; error:Error} | null>(null);
  const engine = settings.provider + ':' + settings.model;
  const genError = failure?.engine === engine ? failure.error : null;
  const limit = genError instanceof ModelLimit ? genError : null;
  const [now, setNow] = useState(Date.now);
  const remaining = limit ? Math.max(0,Math.ceil((limit.until-now)/1000)) : 0;
  React.useEffect(() => {
    if (!limit) return;
    if (limit.until <= Date.now()) {
      const timer = window.setTimeout(() => setNow(Date.now()), 0);
      return () => window.clearTimeout(timer);
    }
    const timer = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= limit.until) window.clearInterval(timer);
    }, 500);
    return () => window.clearInterval(timer);
  }, [limit]);

  const selectedDeck = decks.find((d) => d.id === selectedDeckId) ?? decks[0];
  const chapterOptions =
    selectedDeck?.chapters && selectedDeck.chapters.length > 0
      ? selectedDeck.chapters
      : [{ id: 'random', label: '全课程核心考点随机', focus: '' }];

  const categories = Array.from(new Set(decks.map((d) => d.category)));
  const activeCategory = categories.includes(category) ? category : 'ALL';
  const filteredDecks =
    activeCategory === 'ALL' ? decks : decks.filter((d) => d.category === activeCategory);

  const hasAiConfigured = settings.provider !== 'local' && settings.configured.includes(settings.provider);

  const mounted = React.useRef(false);
  React.useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const handleGenerateCalcProblem = async () => {
    if (!selectedDeck || isGenerating || remaining) return;
    setFailure(null);
    setIsGenerating(true);
    try {
      const q = await generateComprehensiveProblem(
        selectedDeck,
        selectedChapter,
        calcDifficulty,
        settings
      );
      if (mounted.current) onStartGeneratedProblem(selectedDeck.id, q);
    } catch (err) {
      setNow(Date.now());
      setFailure({engine,error:err instanceof Error ? err : new Error('出题失败，请检查网络或模型设置')});
    } finally {
      setIsGenerating(false);
    }
  };

  const totalQuestions = decks.reduce((sum, d) => sum + d.questions.length, 0);
  const masteredCount = decks.reduce((sum, deck) =>
    sum + deck.questions.filter(q => masteryMap[q.id] >= 80).length, 0);
  const available = decks.filter(d => d.questions.length);
  const next = available.find(d => d.id === reports[0]?.deckId) ?? available[0];
  const count = Math.min(settings.questionsPerRound, next?.questions.length ?? 0);

  return (
    <div className="space-y-6">
      {picking && <QuestionPicker deck={picking} scores={masteryMap}
        onClose={() => setPicking(null)} onStart={onStartDeck}/>}
      <section className="focus-panel">
        <div className="min-w-0 relative z-10">
          <p className="eyebrow">{next ? next.id === reports[0]?.deckId ? '接着上次的课程练' : '推荐练习' : '第一次讲题'}</p>
          <h1 className="my-3 text-xl sm:text-2xl font-bold leading-snug break-words">{next?.title ?? '从一道熟悉的题开始'}</h1>
          {next ? <>
            <p className="text-sm leading-6">全部课程 · {reports.length} 轮　·　已掌握 {masteredCount} / {totalQuestions} 题</p>
            <div className="flex flex-wrap items-center gap-4 mt-5">
              <button className="primary" onClick={() => onStartDeck(next)}><Play size={16}/> 开讲 {count} 题</button>
              <button className="pick" onClick={() => setPicking(next)}><ListChecks size={18}/> 自主选题</button>
            </div>
          </> : <>
            <p className="text-sm leading-6">导入课程资料，用自己的话解释解题思路。<br/>离线模式也能练习，完成一轮就能查看复盘。</p>
            <div className="mt-5 flex flex-wrap gap-4">
              <button className="primary" onClick={onOpenNewDeck}><Plus size={16}/>新建或导入题库</button>
              {hasSampleDeckAvailable && onImportSampleDeck &&
                <button className="pick" onClick={onImportSampleDeck}>导入示例题库 <ArrowUpRight size={16}/></button>}
            </div>
          </>}
        </div>
        <StudyArt/>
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
            重练 {Math.min(settings.questionsPerRound, mistakes.length)} 题
          </button>
        </section>
      )}

      {/* On-Demand Problem Generator Toolbar */}
      {decks.length > 0 && (
        <details className="paper px-5 py-4">
          <summary className="cursor-pointer text-sm font-semibold">AI 出题　<span className="font-normal opacity-75">按章节生成综合题</span></summary>
        <div className="flex flex-wrap items-center gap-2.5 py-3.5 mt-3 border-t border-zinc-200 dark:border-zinc-800">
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
                disabled={isGenerating || remaining > 0}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {remaining > 0 ? `请等待 ${remaining} 秒` : isGenerating ? (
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
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-rose-700 dark:text-rose-400 px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/30">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span className="flex-1 min-w-48">{limit && ['local','rate'].includes(limit.kind) && remaining === 0
              ? '等待已结束，可以重新生成。' : genError.message}</span>
            {limit && settings.provider === 'openai' && ['billing','unknown'].includes(limit.kind) &&
              <a className="underline" href="https://platform.openai.com/settings/organization/billing/overview"
                rel="noreferrer" target="_blank">查看 API 账单 ↗</a>}
            {limit && limit.kind !== 'local' && settings.configured.filter(id => id !== settings.provider).map(id =>
              <button type="button" key={id} className="pick text-xs" onClick={() => {
                setFailure(null);
                onSwitchEngine(id);
              }}>切换到 {providerNames[id]}</button>
            )}
          </div>
        )}
      </details>
      )}

      {/* Deck List */}
      {decks.length > 0 && (
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-lg font-semibold">课程题库</h2>
            <button className="pick" onClick={onOpenNewDeck}><Plus size={16}/>新建题库</button>
            <span className="text-xs text-zinc-400 dark:text-zinc-500">
              自动抽题 · 每轮 {settings.questionsPerRound} 题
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

        <div className={`grid gap-4 ${filteredDecks.length > 1 ? 'md:grid-cols-2' : ''} ${filteredDecks.length > 2 ? 'xl:grid-cols-3' : ''}` }>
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
                className="paper course flex flex-col justify-between p-5 min-w-0"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-400">
                      <Icon className="subject-icon" strokeWidth={1.75} />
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
                        className="h-full bg-teal-600 transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between mt-5 gap-2">
                  <button className="pick" disabled={!deck.questions.length} onClick={() => setPicking(deck)}>
                    <ListChecks size={16}/>选题
                  </button>
                  <button className="start" disabled={!deck.questions.length} onClick={() => onStartDeck(deck)}>
                    {deck.questions.length ? '开始讲题' : '暂无题目'} <ArrowUpRight size={16}/>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      )}
    </div>
  );
};
