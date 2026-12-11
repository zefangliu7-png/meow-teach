import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Lightbulb,
  SkipForward,
  Volume2,
  VolumeX,
  Sparkles,
  Loader2,
  MessageCircleQuestion,
} from 'lucide-react';
import type {
  AppSettings,
  CatMood,
  Deck,
  DialogueTurn,
  FeedbackResult,
  Question,
  QuestionAttempt,
} from '../types';
import { evaluateExplanation } from '../services/evaluator';
import { speakText, stopSpeaking } from '../services/speech';
import { CatMascot } from './CatMascot';
import { VoiceRecorder } from './VoiceRecorder';

interface TeachViewProps {
  deck: Deck;
  questions: Question[];
  settings: AppSettings;
  onUpdateSpeechLang: (lang: 'zh-CN' | 'en-US') => void;
  onCompleteRound: (attempts: QuestionAttempt[], totalDurationSec: number) => void;
  onExit: () => void;
}

const DIFFICULTY_LABEL = {
  easy: { text: '基础直觉', cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300' },
  medium: { text: '核心进阶', cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300' },
  hard: { text: '深度挑战', cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300' },
};

export const TeachView: React.FC<TeachViewProps> = ({
  deck,
  questions,
  settings,
  onUpdateSpeechLang,
  onCompleteRound,
  onExit,
}) => {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [inputText, setInputText] = useState('');
  const [turns, setTurns] = useState<DialogueTurn[]>([]);
  const [latestFeedback, setLatestFeedback] = useState<FeedbackResult | null>(null);
  const [isEvaluating, setIsEvaluating] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [warningMsg, setWarningMsg] = useState<string | null>(null);
  const [attempts, setAttempts] = useState<QuestionAttempt[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const roundStartRef = useRef<number>(0);
  const questionStartRef = useRef<number>(0);

  const currentQuestion = questions[currentIdx];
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

  const catMood: CatMood = isListening
    ? 'listening'
    : isEvaluating
      ? 'thinking'
      : latestFeedback
        ? latestFeedback.score >= 85
          ? 'proud'
          : latestFeedback.score >= 60
            ? 'happy'
            : 'comfort'
        : 'idle';

  const catStatusText = isListening
    ? '竖起耳朵听你讲题中，慢慢说不着急喵~'
    : isEvaluating
      ? '猫猫正在整理笔记、思考你的讲解…'
      : latestFeedback
        ? latestFeedback.praise
        : '准备好了吗？点下方麦克风，把这道题讲给猫猫听吧！';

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
      speakText(`${feedback.praise} ${mentorSummary}`, settings.speechLang, settings.speechRate);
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
        praise: '先记进本轮盲区本，等下猫猫给你讲透！',
        summary: skipped ? '本题已跳过，已自动加入本轮盲区梳理清单。' : '未提交讲解。',
        pointAssessments: currentQuestion.keyPoints.map((kp) => ({
          pointId: kp.id,
          label: kp.label,
          status: 'missed',
          comment: '本题暂未讲解，本轮结束后重点梳理。',
        })),
        suggestions: ['本轮结束后仔细看猫猫的白话梳理，再尝试口头复述一遍。'],
        engine: 'local',
      } satisfies FeedbackResult);

    const attempt: QuestionAttempt = {
      questionId: currentQuestion.id,
      questionTitle: currentQuestion.title,
      questionPrompt: currentQuestion.prompt,
      skipped,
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
      setWarningMsg(null);
    }
  };

  const diff = DIFFICULTY_LABEL[currentQuestion.difficulty];

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-10">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => {
            stopSpeaking();
            onExit();
          }}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          退出本轮
        </button>

        <div className="flex items-center gap-3 flex-1 max-w-xs">
          <div className="h-2 flex-1 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-orange-500 transition-all duration-300"
              style={{ width: `${((currentIdx + 1) / questions.length) * 100}%` }}
            />
          </div>
          <span className="text-xs font-semibold text-stone-600 dark:text-stone-300 shrink-0">
            第 {currentIdx + 1} / {questions.length} 题
          </span>
        </div>

        <span className="hidden sm:inline-block text-xs text-stone-400 truncate max-w-[140px]">
          {deck.title}
        </span>
      </div>

      {/* Question Card */}
      <section className="rounded-3xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${diff.cls}`}>
              {diff.text}
            </span>
            {currentQuestion.tags.map((tag) => (
              <span
                key={tag}
                className="text-xs px-2.5 py-1 rounded-full bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300"
              >
                #{tag}
              </span>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {currentQuestion.hint && (
              <button
                type="button"
                onClick={() => setShowHint((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 transition-colors cursor-pointer"
              >
                <Lightbulb className="w-3.5 h-3.5" />
                {showHint ? '收起提示' : '卡壳提示'}
              </button>
            )}
            {!latestFeedback && (
              <button
                type="button"
                onClick={() => commitAttemptAndAdvance(true)}
                className="inline-flex items-center gap-1 text-xs font-medium px-2.5 py-1.5 rounded-lg text-stone-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              >
                <SkipForward className="w-3.5 h-3.5" />
                讲不出来，记入盲区
              </button>
            )}
          </div>
        </div>

        <h2 className="text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-50 leading-snug">
          {currentQuestion.title}
        </h2>
        <p className="text-sm sm:text-base text-stone-600 dark:text-stone-300 leading-relaxed whitespace-pre-line">
          {currentQuestion.prompt}
        </p>

        {showHint && currentQuestion.hint && (
          <div className="rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
            <span className="font-semibold">💡 思路小提示：</span>
            {currentQuestion.hint}
          </div>
        )}
      </section>

      {/* Cat Mentor Live Status */}
      <div className="flex items-center gap-4 px-5 py-3.5 rounded-2xl bg-amber-50/70 dark:bg-stone-800/80 border border-amber-200/60 dark:border-stone-700">
        <CatMascot mood={catMood} size="sm" className="shrink-0" />
        <div className="flex-1 text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
          {isEvaluating ? (
            <span className="inline-flex items-center gap-2 font-medium text-orange-600 dark:text-orange-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              {catStatusText}
            </span>
          ) : (
            catStatusText
          )}
        </div>
        {latestFeedback && (
          <button
            type="button"
            onClick={() =>
              handleSpeak(
                `${latestFeedback.praise} ${latestFeedback.summary} ${latestFeedback.followUpQuestion ?? ''}`
              )
            }
            className="p-2 rounded-xl bg-white dark:bg-stone-700 text-stone-600 dark:text-stone-200 hover:text-orange-600 border border-stone-200 dark:border-stone-600 cursor-pointer"
            title="朗读猫猫点评"
          >
            {isSpeaking ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}
      </div>

      {warningMsg && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
          {warningMsg}
        </div>
      )}

      {/* Dialogue & Feedback History */}
      {turns.length > 0 && (
        <div className="space-y-4">
          {turns.map((turn, idx) =>
            turn.role === 'user' ? (
              <div key={idx} className="flex justify-end">
                <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-stone-900 dark:bg-orange-600 text-white px-4 py-3 text-sm leading-relaxed shadow-xs">
                  <div className="text-[11px] uppercase tracking-wider opacity-70 mb-1">
                    你的讲解
                  </div>
                  <p className="whitespace-pre-wrap">{turn.content}</p>
                </div>
              </div>
            ) : (
              turn.feedback && (
                <div
                  key={idx}
                  className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 p-5 shadow-sm space-y-4"
                >
                  {/* Score Header */}
                  <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-stone-100 dark:border-stone-800">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-14 h-14 rounded-2xl flex flex-col items-center justify-center font-bold ${
                          turn.feedback.score >= 80
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : turn.feedback.score >= 60
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                        }`}
                      >
                        <span className="text-xl leading-none">{turn.feedback.score}</span>
                        <span className="text-[10px] font-medium mt-0.5">总评</span>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5 text-xs text-stone-400">
                          <Sparkles className="w-3.5 h-3.5 text-orange-500" />
                          {turn.feedback.engine === 'ai' ? 'AI 导师深度点评' : '本地智能语义点评'}
                        </div>
                        <p className="text-sm font-medium text-stone-800 dark:text-stone-100">
                          {turn.feedback.summary}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs">
                      <div className="text-center px-2.5 py-1 rounded-lg bg-stone-50 dark:bg-stone-800">
                        <div className="font-bold text-stone-800 dark:text-stone-100">{turn.feedback.accuracyScore}</div>
                        <div className="text-stone-400">准确性</div>
                      </div>
                      <div className="text-center px-2.5 py-1 rounded-lg bg-stone-50 dark:bg-stone-800">
                        <div className="font-bold text-stone-800 dark:text-stone-100">{turn.feedback.completenessScore}</div>
                        <div className="text-stone-400">完整性</div>
                      </div>
                      <div className="text-center px-2.5 py-1 rounded-lg bg-stone-50 dark:bg-stone-800">
                        <div className="font-bold text-stone-800 dark:text-stone-100">{turn.feedback.clarityScore}</div>
                        <div className="text-stone-400">清晰度</div>
                      </div>
                    </div>
                  </div>

                  {/* Key Point Assessments */}
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                      核心要点掌握情况
                    </div>
                    {turn.feedback.pointAssessments.map((pa) => (
                      <div
                        key={pa.pointId}
                        className="flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 bg-stone-50/80 dark:bg-stone-800/60"
                      >
                        {pa.status === 'mastered' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                        ) : pa.status === 'partial' ? (
                          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                        )}
                        <div className="text-sm">
                          <span className="font-semibold text-stone-800 dark:text-stone-100">
                            {pa.label}
                          </span>
                          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                            {pa.comment}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Socratic Follow-up */}
                  {turn.feedback.followUpQuestion && (
                    <div className="rounded-xl bg-orange-50/80 dark:bg-orange-950/30 border border-orange-200/70 dark:border-orange-900 px-4 py-3 flex items-start gap-2.5">
                      <MessageCircleQuestion className="w-5 h-5 text-orange-600 dark:text-orange-400 shrink-0 mt-0.5" />
                      <div className="text-sm text-orange-950 dark:text-orange-200 leading-relaxed">
                        <span className="font-semibold">猫猫追问：</span>
                        {turn.feedback.followUpQuestion}
                      </div>
                    </div>
                  )}
                </div>
              )
            )
          )}
        </div>
      )}

      {/* Voice & Text Input Studio */}
      <VoiceRecorder
        value={inputText}
        onChange={setInputText}
        onSubmit={handleSubmitExplanation}
        onListeningChange={setIsListening}
        lang={settings.speechLang}
        onLangChange={onUpdateSpeechLang}
        disabled={isEvaluating}
        placeholder={
          latestFeedback
            ? '可以点击麦克风继续回答猫猫的追问，把漏掉的点补上；或者直接点击下方进入下一题~'
            : '点上方大麦克风直接开口给猫猫讲题，也可以在这里随时打字修改或补充…'
        }
        submitLabel={latestFeedback ? '提交补充讲解' : '讲完了，请猫猫点评'}
      />

      {/* Advance to Next Question / Finish Round */}
      {latestFeedback && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => commitAttemptAndAdvance(false)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md transition-all cursor-pointer"
          >
            {isLastQuestion ? '完成本轮，查看盲区梳理报告' : '已了解，进入下一题'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
