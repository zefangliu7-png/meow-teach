import { repairSavedCircuit } from '../services/circuitRenderer';
import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Lightbulb,
  Volume2,
  VolumeX,
  Loader2,
  MessageCircleQuestion,
  BookOpenCheck,
  Flag,
} from 'lucide-react';
import type {
  AppSettings,
  Deck,
  DialogueTurn,
  FeedbackResult,
  Question,
  QuestionAttempt,
  SolutionStep,
} from '../types';
import { evaluateExplanation, generateDetailedSolution } from '../services/evaluator';
import { speakText, stopSpeaking } from '../services/speech';
import { VoiceRecorder } from './VoiceRecorder';
import { MathText } from './MathText';
import { SolutionWalkthrough } from './SolutionWalkthrough';
import { getSubjectProfileForDeck } from '../services/subjectProfile';

interface TeachViewProps {
  deck: Deck;
  questions: Question[];
  settings: AppSettings;
  mistakeIds: Set<string>;
  onGiveUpQuestion: (question: Question) => void;
  onSaveSolutionSteps?: (deckId: string, questionId: string, steps: SolutionStep[]) => void;
  onUpdateSpeechLang: (lang: 'zh-CN' | 'en-US') => void;
  onCompleteRound: (attempts: QuestionAttempt[], totalDurationSec: number) => void;
  onExit: () => void;
}

const DIFFICULTY_TEXT = {
  easy: '基础',
  medium: '标准',
  hard: '压轴',
};

export const TeachView: React.FC<TeachViewProps> = ({
  deck,
  questions,
  settings,
  mistakeIds,
  onGiveUpQuestion,
  onSaveSolutionSteps,
  onUpdateSpeechLang,
  onCompleteRound,
  onExit,
}) => {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [inputText, setInputText] = useState('');
  const [turns, setTurns] = useState<DialogueTurn[]>([]);
  const [latestFeedback, setLatestFeedback] = useState<FeedbackResult | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [showFullSolution, setShowFullSolution] = useState(false);
  const [gaveUpCurrent, setGaveUpCurrent] = useState(false);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<QuestionAttempt[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [generatedStepsMap, setGeneratedStepsMap] = useState<Record<string, SolutionStep[]>>({});
  const [isGeneratingSolution, setIsGeneratingSolution] = useState(false);
  const [solutionGenError, setSolutionGenError] = useState<string | null>(null);

  const roundStartRef = useRef<number>(0);
  const questionStartRef = useRef<number>(0);
  const solutionRef = useRef<HTMLDivElement | null>(null);

  const rawQuestion = questions[currentIdx];
  const currentQuestion: Question = generatedStepsMap[rawQuestion.id]
    ? { ...rawQuestion, solutionSteps: generatedStepsMap[rawQuestion.id] }
    : rawQuestion;
  const diagram = currentQuestion.id.startsWith('ai-calc-')
    ? repairSavedCircuit(currentQuestion.diagramSvg,currentQuestion.title+' '+currentQuestion.prompt)
    : currentQuestion.diagramSvg;
  const isLastQuestion = currentIdx === questions.length - 1;

  useEffect(() => {
    roundStartRef.current = Date.now();
  }, []);

  useEffect(() => {
    questionStartRef.current = Date.now();
    return () => {
      stopSpeaking();
    };
  }, [currentIdx]);

  const handleSpeak = (text: string) => {
    if (isSpeaking) {
      stopSpeaking();
      setIsSpeaking(false);
    } else {
      speakText(text, settings.speechLang, settings.speechRate);
      setIsSpeaking(true);
    }
  };

  const handleSubmitExplanation = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || isEvaluating) return;

    setWarningMsg(null);
    setIsEvaluating(true);

    const userTurn: DialogueTurn = {
      role: 'user',
      content: trimmed,
      timestamp: Date.now(),
    };
    const nextTurns = [...turns, userTurn];
    setTurns(nextTurns);
    setInputText('');

    const { feedback, warning } = await evaluateExplanation(
      currentQuestion,
      trimmed,
      turns,
      settings
    );

    if (warning) setWarningMsg(warning);

    const mentorSummary = feedback.followUpQuestion
      ? `${feedback.summary}\n\n追问：${feedback.followUpQuestion}`
      : feedback.summary;

    const mentorTurn: DialogueTurn = {
      role: 'mentor',
      content: mentorSummary,
      timestamp: Date.now(),
      feedback,
    };

    setTurns([...nextTurns, mentorTurn]);
    setLatestFeedback(feedback);
    setIsEvaluating(false);

    if (settings.autoSpeakFeedback) {
      speakText(`${feedback.summary} ${feedback.followUpQuestion ?? ''}`, settings.speechLang, settings.speechRate);
    }
  };

  const commitAttemptAndAdvance = (skipped: boolean) => {
    stopSpeaking();
    setIsSpeaking(false);

    const durationSec = Math.max(1, Math.round((Date.now() - questionStartRef.current) / 1000));
    const finalFeedback: FeedbackResult =
      latestFeedback ??
      ({
        score: 0,
        accuracyScore: 0,
        completenessScore: 0,
        clarityScore: 0,
        praise: '',
        summary: skipped ? '本题已记入错题本，下一轮将再次出现。' : '未提交讲解。',
        pointAssessments: currentQuestion.keyPoints.map((kp) => ({
          pointId: kp.id,
          label: kp.label,
          status: 'missed',
          comment: '本题暂未完成讲解，请参考完整推导。',
        })),
        suggestions: ['对照完整分步解答理清思路，下一轮重新口述。'],
        engine: 'local',
      } satisfies FeedbackResult);

    const attempt: QuestionAttempt = {
      questionId: currentQuestion.id,
      questionTitle: currentQuestion.title,
      questionPrompt: currentQuestion.prompt,
      skipped,
      gaveUp: gaveUpCurrent,
      durationSec,
      turns,
      finalFeedback,
    };

    const nextAttempts = [...attempts, attempt];
    setAttempts(nextAttempts);

    if (isLastQuestion) {
      const totalSec = Math.max(1, Math.round((Date.now() - roundStartRef.current) / 1000));
      onCompleteRound(nextAttempts, totalSec);
    } else {
      setCurrentIdx((i) => i + 1);
      setInputText('');
      setTurns([]);
      setLatestFeedback(null);
      setShowHint(false);
      setShowFullSolution(false);
      setGaveUpCurrent(false);
      setWarningMsg(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleRevealSolution = (asGiveUp: boolean) => {
    stopSpeaking();
    setIsSpeaking(false);
    setSolutionGenError(null);
    if (asGiveUp) {
      setGaveUpCurrent(true);
      onGiveUpQuestion(currentQuestion);
    }
    setShowFullSolution(true);
    setTimeout(() => {
      solutionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  };

  const handleGenerateAIWalkthrough = async () => {
    setSolutionGenError(null);
    setIsGeneratingSolution(true);
    try {
      const steps = await generateDetailedSolution(currentQuestion, settings, deck);
      setGeneratedStepsMap((prev) => ({ ...prev, [currentQuestion.id]: steps }));
      onSaveSolutionSteps?.(deck.id, currentQuestion.id, steps);
    } catch (err) {
      setSolutionGenError(err instanceof Error ? err.message : '生成分步详解失败，请稍后重试。');
    } finally {
      setIsGeneratingSolution(false);
    }
  };

  return (
    <div className={`${showFullSolution ? 'max-w-4xl' : 'max-w-3xl'} mx-auto space-y-8 pb-14 transition-all`}>
      {/* Top Progress Bar */}
      <div className="flex items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
          返回题库
        </button>

        <div className="flex items-center gap-3 flex-1 max-w-xs">
          <div className="h-1 flex-1 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-zinc-900 dark:bg-zinc-100 transition-all duration-300"
              style={{ width: `${((currentIdx + 1) / questions.length) * 100}%` }}
            />
          </div>
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
            {currentIdx + 1} / {questions.length}
          </span>
        </div>

        <span className="hidden sm:inline-block text-xs text-zinc-400 dark:text-zinc-500 truncate max-w-[180px]">
          {deck.title}
        </span>
      </div>

      {/* Problem Statement */}
      <section className="py-3 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            {mistakeIds.has(currentQuestion.id) && (
              <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                <Flag className="w-3.5 h-3.5" strokeWidth={1.75} />
                错题重练
              </span>
            )}
            <span>{DIFFICULTY_TEXT[currentQuestion.difficulty]}</span>
            {currentQuestion.tags.slice(0, 4).map((tag) => (
              <span key={tag} className="text-zinc-400 dark:text-zinc-500">
                · {tag}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {currentQuestion.hint && (
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <Lightbulb className="w-3.5 h-3.5" strokeWidth={1.75} />
                {showHint ? '收起提示' : '思路提示'}
              </button>
            )}
            {!showFullSolution && !latestFeedback && !isEvaluating && (
              <button
                type="button"
                onClick={() => handleRevealSolution(true)}
                className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <Flag className="w-3.5 h-3.5" strokeWidth={1.75} />
                看解析并记错题
              </button>
            )}
          </div>
        </div>

        <h1 className="text-xl sm:text-2xl font-semibold text-zinc-900 dark:text-zinc-50 leading-snug tracking-tight">
          <MathText text={currentQuestion.title} />
        </h1>

        <div className="flex flex-col lg:flex-row gap-7 items-start">
          <p className="flex-1 min-w-0 max-w-full overflow-x-auto text-sm sm:text-base text-zinc-700 dark:text-zinc-300 leading-8 whitespace-pre-line">
            <MathText text={currentQuestion.prompt} />
          </p>

          {diagram && (
            <figure className="w-full lg:w-[40%] min-w-0 flex flex-col items-center bg-white py-2 lg:pl-5 lg:border-l border-zinc-200">
              <div
                className="max-w-full overflow-x-auto [&>svg]:mx-auto [&>svg]:max-w-full [&>svg]:h-auto"
                dangerouslySetInnerHTML={{ __html: diagram }}
              />
              <figcaption className="mt-1.5 text-xs text-zinc-600">
                {getSubjectProfileForDeck(deck, currentQuestion).diagramCaption}
              </figcaption>
            </figure>
          )}
        </div>

        {showHint && currentQuestion.hint && (
          <div className="flex items-start gap-2.5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
            <Lightbulb className="w-4 h-4 text-zinc-400 shrink-0 mt-1" strokeWidth={1.75} />
            <div>
              <span className="font-medium text-zinc-900 dark:text-zinc-100 mr-1.5">思路提示：</span>
              <MathText text={currentQuestion.hint} />
            </div>
          </div>
        )}
      </section>

      {warningMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-400">
          <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{warningMsg}</span>
        </div>
      )}

      {/* Evaluating Indicator */}
      {isEvaluating && (
        <div className="flex items-center gap-2.5 py-3 border-y border-zinc-200 dark:border-zinc-800 text-sm text-zinc-600 dark:text-zinc-300">
          <Loader2 className="w-4 h-4 animate-spin text-zinc-500" strokeWidth={1.75} />
          <span>正在评估你的讲解…</span>
        </div>
      )}

      {/* Dialogue & Evaluation History */}
      {turns.length > 0 && (
        <section className="space-y-6 pt-4 border-t border-zinc-200 dark:border-zinc-800">
          {turns.map((turn, idx) =>
            turn.role === 'user' ? (
              <div key={idx} className="space-y-1">
                <div className="text-xs font-medium text-zinc-400 dark:text-zinc-500">你的讲解</div>
                <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-wrap pl-3 border-l-2 border-zinc-300 dark:border-zinc-700">
                  {turn.content}
                </p>
              </div>
            ) : (
              turn.feedback && (
                <div key={idx} className="space-y-5 pt-2">
                  {/* Score Summary Row */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
                    <div className="flex items-baseline gap-3">
                      <span
                        className={`text-3xl font-semibold tabular-nums ${
                          turn.feedback.score >= 80
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : turn.feedback.score >= 60
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {turn.feedback.score}
                      </span>
                      <span className="text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
                        准确 {turn.feedback.accuracyScore} · 完整 {turn.feedback.completenessScore} · 清晰 {turn.feedback.clarityScore}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleSpeak(
                          `${turn.feedback!.summary} ${turn.feedback!.followUpQuestion ?? ''}`
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100 border border-zinc-200 dark:border-zinc-800 cursor-pointer"
                      title="朗读点评"
                    >
                      {isSpeaking ? (
                        <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      )}
                      {isSpeaking ? '停止朗读' : '朗读'}
                    </button>
                  </div>

                  <p className="text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                    <MathText text={turn.feedback.summary} />
                  </p>

                  {/* Key Point Assessments — flat 1px divided list */}
                  <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 border-y border-zinc-200 dark:border-zinc-800">
                    {turn.feedback.pointAssessments.map((pa) => (
                      <div key={pa.pointId} className="flex items-start gap-2.5 py-3">
                        {pa.status === 'mastered' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" strokeWidth={1.75} />
                        ) : pa.status === 'partial' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" strokeWidth={1.75} />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" strokeWidth={1.75} />
                        )}
                        <div className="text-sm space-y-0.5">
                          <div className="font-medium text-zinc-900 dark:text-zinc-100">
                            <MathText text={pa.label} />
                          </div>
                          <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                            <MathText text={pa.comment} />
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Follow-up Question */}
                  {turn.feedback.followUpQuestion && (
                    <div className="flex items-start gap-2.5 pl-3 border-l-2 border-zinc-900 dark:border-zinc-100 text-sm text-zinc-800 dark:text-zinc-200 leading-relaxed">
                      <MessageCircleQuestion className="w-4 h-4 shrink-0 mt-0.5 text-zinc-500" strokeWidth={1.75} />
                      <div>
                        <span className="font-medium text-zinc-900 dark:text-zinc-100 mr-1">追问：</span>
                        <MathText text={turn.feedback.followUpQuestion} />
                      </div>
                    </div>
                  )}
                </div>
              )
            )
          )}
        </section>
      )}

      {/* Voice & Text Composer (hidden once full solution is revealed) */}
      {!showFullSolution && (
        <VoiceRecorder
          value={inputText}
          onChange={setInputText}
          onSubmit={handleSubmitExplanation}
          lang={settings.speechLang}
          onLangChange={onUpdateSpeechLang}
          disabled={isEvaluating}
          placeholder={
            latestFeedback
              ? '回答上方追问补充漏掉的步骤，或点击下方结束本题查看完整解答…'
              : '点击麦克风直接口述解题思路与核心方程，也可在此打字编辑…'
          }
          submitLabel={latestFeedback ? '提交补充' : '提交讲解'}
        />
      )}

      {/* Post-Evaluation Action Row */}
      {latestFeedback && !showFullSolution && !isEvaluating && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={() => handleRevealSolution(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
          >
            <Flag className="w-4 h-4" strokeWidth={1.75} />
            记入错题本并看解析
          </button>

          <button
            type="button"
            onClick={() => handleRevealSolution(false)}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-xs sm:text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
          >
            <BookOpenCheck className="w-4 h-4" strokeWidth={1.75} />
            看完整解答
          </button>
        </div>
      )}

      {/* Full Step-by-Step Solution Section — flat editorial layout, zero card-in-card */}
      {showFullSolution && (
        <section
          ref={solutionRef}
          className="pt-8 border-t-2 border-zinc-900 dark:border-zinc-100 space-y-6"
        >
          {gaveUpCurrent && (
            <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20 px-4 py-3 text-xs sm:text-sm text-rose-800 dark:text-rose-300">
              <Flag className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>已加入错题本，下一轮练习本题库时将自动重新出现。</span>
            </div>
          )}

          <SolutionWalkthrough
            key={currentQuestion.id}
            question={currentQuestion}
            deck={deck}
            settings={settings}
            onGenerateAIWalkthrough={handleGenerateAIWalkthrough}
            isGeneratingAI={isGeneratingSolution}
            aiGenError={solutionGenError}
          />

          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={() => commitAttemptAndAdvance(gaveUpCurrent && !latestFeedback)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
            >
              {isLastQuestion ? '查看本轮复盘' : '下一题'}
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
