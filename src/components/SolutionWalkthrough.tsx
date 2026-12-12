import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  ChevronLeft,
  ChevronRight,
  Compass,
  Layers,
  List,
  Loader2,
  Maximize2,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import type {
  AnalysisScope,
  AppSettings,
  Deck,
  ForceColorKind,
  Question,
  SolutionStep,
} from '../types';
import { getSubjectProfileForDeck } from '../services/subjectProfile';
import { MathText } from './MathText';

interface SolutionWalkthroughProps {
  question: Question;
  deck?: Pick<Deck, 'title' | 'category'> | null;
  settings?: AppSettings;
  onGenerateAIWalkthrough?: () => Promise<void>;
  isGeneratingAI?: boolean;
  aiGenError?: string | null;
  compact?: boolean;
}

const SCOPE_STYLE: Record<AnalysisScope, { badgeCls: string; dotCls: string }> = {
  system: {
    badgeCls:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-900',
    dotCls: 'bg-blue-500',
  },
  isolated: {
    badgeCls:
      'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900',
    dotCls: 'bg-amber-500',
  },
  kinematics: {
    badgeCls:
      'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-900',
    dotCls: 'bg-violet-500',
  },
  energy: {
    badgeCls:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-900',
    dotCls: 'bg-emerald-500',
  },
  math: {
    badgeCls:
      'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700',
    dotCls: 'bg-zinc-500',
  },
};

const FORCE_COLOR_DOT: Record<ForceColorKind, string> = {
  gravity: 'bg-[#2563EB]',
  normal: 'bg-[#059669]',
  tension: 'bg-[#D97706]',
  friction: 'bg-[#7C3AED]',
  external: 'bg-[#DC2626]',
  inertia: 'bg-[#E11D48]',
  motion: 'bg-[#0891B2]',
};

/**
 * Fallback: converts legacy keyPoints into basic SolutionSteps when a question
 * does not yet have hand-authored or AI-generated illustrated solutionSteps.
 */
function buildFallbackSteps(question: Question, fallbackIntuition: string): SolutionStep[] {
  return question.keyPoints.map((kp, idx) => ({
    id: kp.id || `fallback-step-${idx}`,
    title: kp.label,
    scope: idx === 0 ? 'system' : 'isolated',
    targetObject: `核心要点 ${idx + 1}`,
    intuition: fallbackIntuition,
    derivation: kp.explanation,
    pitfall: kp.pitfall,
  }));
}

export const SolutionWalkthrough: React.FC<SolutionWalkthroughProps> = ({
  question,
  deck,
  settings,
  onGenerateAIWalkthrough,
  isGeneratingAI = false,
  aiGenError = null,
  compact = false,
}) => {
  const subject = useMemo(
    () => getSubjectProfileForDeck(deck, question),
    [deck, question]
  );

  const hasRichSteps = Boolean(question.solutionSteps && question.solutionSteps.length > 0);
  const steps = useMemo(
    () =>
      hasRichSteps
        ? question.solutionSteps!
        : buildFallbackSteps(question, subject.fallbackIntuition),
    [hasRichSteps, question, subject.fallbackIntuition]
  );

  const [activeIdx, setActiveIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'stepper' | 'all'>('stepper');
  const [zoomedSvg, setZoomedSvg] = useState<{ svg: string; title: string } | null>(null);

  const safeIdx = Math.min(activeIdx, Math.max(0, steps.length - 1));

  const renderStepCard = (step: SolutionStep, idx: number, showIndexHeader = true) => {
    const scopeStyle = SCOPE_STYLE[step.scope] ?? SCOPE_STYLE.math;
    const scopeLabel = subject.scopeLabels[step.scope] ?? subject.scopeLabels.math;

    return (
      <article
        key={step.id}
        className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 overflow-hidden shadow-xs"
      >
        {/* Step Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-zinc-50/80 dark:bg-zinc-900 border-b border-zinc-200/80 dark:border-zinc-800">
          <div className="flex items-center gap-2.5 min-w-0">
            {showIndexHeader && (
              <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-mono font-bold shrink-0">
                {String(idx + 1).padStart(2, '0')}
              </span>
            )}
            <h3 className="text-sm sm:text-base font-semibold text-zinc-900 dark:text-zinc-50 leading-snug">
              <MathText text={step.title} />
            </h3>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${scopeStyle.badgeCls}`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${scopeStyle.dotCls}`} />
              {scopeLabel}
            </span>
          </div>
        </div>

        {/* Synchronized Diagram + Detailed Explanation Body */}
        <div
          className={`p-5 ${
            step.fbdSvg
              ? 'grid grid-cols-1 lg:grid-cols-12 gap-6 items-start'
              : 'space-y-4'
          }`}
        >
          {/* Left / Top: Dedicated Per-Step FBD Blueprint */}
          {step.fbdSvg && (
            <div className="lg:col-span-5 space-y-3">
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white overflow-hidden">
                <div className="flex items-center justify-between gap-2 px-3 py-2 bg-zinc-50 border-b border-zinc-200/80 text-[11px] text-zinc-600">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-800 truncate">
                    <Target className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <MathText text={step.targetObject} />
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomedSvg({ svg: step.fbdSvg!, title: `${step.title} · ${step.targetObject}` })}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded hover:bg-zinc-200/70 text-zinc-500 hover:text-zinc-900 transition-colors cursor-pointer shrink-0"
                    title={subject.zoomTitle}
                  >
                    <Maximize2 className="w-3 h-3" />
                    放大
                  </button>
                </div>

                <div
                  className="p-3 flex items-center justify-center bg-[#FCFCFB] [&>svg]:max-w-full [&>svg]:h-auto"
                  dangerouslySetInnerHTML={{ __html: step.fbdSvg }}
                />
              </div>

              {/* Color-coded Legend */}
              {step.forceLegend && step.forceLegend.length > 0 && (
                <div className="rounded-xl bg-zinc-50/90 dark:bg-zinc-800/50 border border-zinc-200/70 dark:border-zinc-800 p-3 space-y-1.5">
                  <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    {subject.legendHeading}
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {step.forceLegend.map((item, lIdx) => (
                      <div
                        key={lIdx}
                        className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300 leading-snug"
                      >
                        <span
                          className={`w-2.5 h-2.5 rounded-full shrink-0 mt-1 ${
                            FORCE_COLOR_DOT[item.color] ?? 'bg-zinc-500'
                          }`}
                        />
                        <span>
                          <strong className="font-semibold text-zinc-900 dark:text-zinc-100 mr-1">
                            <MathText text={item.symbol} />
                          </strong>
                          <MathText text={item.meaning} />
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Right / Bottom: Intuition + Detailed Derivation + Equations + Pitfall */}
          <div className={step.fbdSvg ? 'lg:col-span-7 space-y-4' : 'space-y-4'}>
            {/* Target Object pill when no SVG */}
            {!step.fbdSvg && (
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 px-2.5 py-1 rounded-lg">
                <Target className="w-3.5 h-3.5 text-amber-600" />
                研究对象：<MathText text={step.targetObject} />
              </div>
            )}

            {/* Intuition / Why this step */}
            {step.intuition && (
              <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/60 px-3.5 py-2.5 text-xs sm:text-sm text-amber-950 dark:text-amber-200 leading-relaxed">
                <span className="font-semibold mr-1">💡 破题思路：</span>
                <MathText text={step.intuition} />
              </div>
            )}

            {/* Detailed Derivation */}
            <div className="space-y-1.5">
              <div className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                详细推导过程
              </div>
              <div className="text-sm text-zinc-800 dark:text-zinc-200 leading-7 whitespace-pre-line">
                <MathText text={step.derivation} />
              </div>
            </div>

            {/* Highlighted Key Equations */}
            {step.keyEquations && step.keyEquations.length > 0 && (
              <div className="rounded-xl bg-zinc-900/[0.03] dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 px-4 py-3 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">
                  本步核心方程
                </div>
                <div className="space-y-1.5 text-sm sm:text-base text-zinc-900 dark:text-zinc-100 overflow-x-auto pb-1">
                  {step.keyEquations.map((eq, eIdx) => (
                    <div key={eIdx} className="py-0.5 min-w-0">
                      <MathText text={eq} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Pitfall */}
            {step.pitfall && (
              <div className="flex items-start gap-2 rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/70 dark:border-rose-900/60 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-300 leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                <span>
                  <strong className="font-semibold">本步易错点：</strong>
                  <MathText text={step.pitfall} />
                </span>
              </div>
            )}
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header Bar + Mode Toggle + AI Deep-Dive Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BookOpenCheck className="w-5 h-5 text-zinc-900 dark:text-zinc-100" strokeWidth={1.75} />
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
            {hasRichSteps ? subject.walkthroughTitle : '分步解答要点'}
          </h2>
          <span className="text-xs px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
            共 {steps.length} 步
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onGenerateAIWalkthrough && (
            <button
              type="button"
              onClick={onGenerateAIWalkthrough}
              disabled={isGeneratingAI || settings?.provider === 'local'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                hasRichSteps
                  ? 'border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  : 'bg-amber-500 hover:bg-amber-600 text-white shadow-xs'
              }`}
              title={
                settings?.provider === 'local'
                  ? subject.aiTooltipLocal
                  : subject.aiTooltipReady
              }
            >
              {isGeneratingAI ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {subject.generatingText}
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  {hasRichSteps ? subject.regenerateBtn : subject.generateBtn}
                </>
              )}
            </button>
          )}

          {steps.length > 1 && (
            <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 p-0.5 bg-zinc-50 dark:bg-zinc-900 text-xs">
              <button
                type="button"
                onClick={() => setViewMode('stepper')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                  viewMode === 'stepper'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                    : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                逐步跟学
              </button>
              <button
                type="button"
                onClick={() => setViewMode('all')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${
                  viewMode === 'all'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                    : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                全部展开
              </button>
            </div>
          )}
        </div>
      </div>

      {aiGenError && (
        <div className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-400">
          {aiGenError}
        </div>
      )}

      {/* Stepper Navigation Pills */}
      {viewMode === 'stepper' && steps.length > 1 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {steps.map((s, idx) => {
            const isActive = idx === safeIdx;
            const scopeLabel = subject.scopeLabels[s.scope] ?? subject.scopeLabels.math;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition-all shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-xs'
                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
                }`}
              >
                <span className="text-[11px] font-mono font-bold opacity-75">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <div className="leading-tight">
                  <div className="text-xs font-semibold">{scopeLabel}</div>
                  <div
                    className={`text-[10px] truncate max-w-[130px] ${
                      isActive ? 'opacity-80' : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  >
                    <MathText text={s.targetObject} />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Active Step or All Steps */}
      {viewMode === 'stepper' ? (
        <div className="space-y-4">
          {renderStepCard(steps[safeIdx], safeIdx)}

          {steps.length > 1 && (
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                disabled={safeIdx === 0}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                上一步
              </button>

              <span className="text-xs text-zinc-400 tabular-nums">
                第 {safeIdx + 1} / {steps.length} 步
              </span>

              <button
                type="button"
                onClick={() => setActiveIdx((i) => Math.min(steps.length - 1, i + 1))}
                disabled={safeIdx === steps.length - 1}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
              >
                下一步
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {steps.map((s, idx) => renderStepCard(s, idx))}
        </div>
      )}

      {/* Final Conclusion + Analogy */}
      {!compact && question.modelAnswer && (
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 space-y-1.5">
          <div className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
            📌 最终结论速览
          </div>
          <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-7 whitespace-pre-line">
            <MathText text={question.modelAnswer} />
          </p>
        </div>
      )}

      {!compact && question.analogy && (
        <div className="flex items-start gap-2.5 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed pt-1">
          <Compass className="w-4 h-4 text-zinc-400 shrink-0 mt-1" strokeWidth={1.75} />
          <div>
            <span className="font-medium text-zinc-900 dark:text-zinc-100 mr-1.5">物理直觉与类比：</span>
            <MathText text={question.analogy} />
          </div>
        </div>
      )}

      {/* Zoom Lightbox Modal for FBD */}
      {zoomedSvg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={subject.zoomAriaLabel}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/70 backdrop-blur-xs"
          onClick={() => setZoomedSvg(null)}
        >
          <div
            className="w-full max-w-3xl rounded-2xl bg-white border border-zinc-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-200 bg-zinc-50">
              <div className="text-sm font-semibold text-zinc-900 truncate">
                <MathText text={zoomedSvg.title} />
              </div>
              <button
                type="button"
                onClick={() => setZoomedSvg(null)}
                aria-label="关闭放大预览"
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 hover:bg-zinc-200/70 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              className="p-6 flex items-center justify-center bg-white [&>svg]:w-full [&>svg]:max-h-[70vh] [&>svg]:h-auto"
              dangerouslySetInnerHTML={{ __html: zoomedSvg.svg }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
