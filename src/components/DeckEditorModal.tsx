import React, { useState } from 'react';
import { X, Sparkles, Loader2, Plus, Upload } from 'lucide-react';
import type { AppSettings, Deck, Question } from '../types';
import { generateQuestionsFromNotes } from '../services/evaluator';

interface DeckEditorModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSaveDeck: (deck: Deck) => void;
}

export const DeckEditorModal: React.FC<DeckEditorModalProps> = ({
  isOpen,
  settings,
  onClose,
  onSaveDeck,
}) => {
  const [mode, setMode] = useState<'notes' | 'manual' | 'import'>('notes');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('自定义科目');
  const [notesInput, setNotesInput] = useState('');
  const [questionCount, setQuestionCount] = useState(3);
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Manual single question fields
  const [manualTitle, setManualTitle] = useState('');
  const [manualPrompt, setManualPrompt] = useState('');
  const [manualKeyPoints, setManualKeyPoints] = useState('');
  const [manualAnswer, setManualAnswer] = useState('');
  const [manualList, setManualList] = useState<Question[]>([]);

  // JSON import
  const [importJson, setImportJson] = useState('');

  if (!isOpen) return null;

  const handleGenerateFromNotes = async () => {
    if (!notesInput.trim()) {
      setErrorMsg('请先粘贴一些课程笔记或输入你想复习的主题！');
      return;
    }
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const questions = await generateQuestionsFromNotes(notesInput, questionCount, settings);
      if (questions.length === 0) {
        throw new Error('未能生成有效题目，请补充更多内容后重试。');
      }
      const newDeck: Deck = {
        id: `deck-custom-${Date.now()}`,
        title: title.trim() || `复习题库 · ${notesInput.trim().slice(0, 14)}`,
        description: `基于自定义笔记生成的 ${questions.length} 道费曼讲题任务。`,
        category: category.trim() || '自定义',
        icon: 'BookOpen',
        color: 'rose',
        createdAt: Date.now(),
        questions,
      };
      onSaveDeck(newDeck);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成失败，请稍后重试。');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleAddManualQuestion = () => {
    if (!manualTitle.trim()) {
      setErrorMsg('请填写题目标题');
      return;
    }
    setErrorMsg(null);
    const kpLines = manualKeyPoints
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);

    const q: Question = {
      id: `manual-q-${Date.now()}-${manualList.length}`,
      title: manualTitle.trim(),
      prompt: manualPrompt.trim() || `请用通俗的话给猫猫讲清楚：${manualTitle.trim()}`,
      difficulty: 'medium',
      tags: [category.trim() || '自定义'],
      keyPoints:
        kpLines.length > 0
          ? kpLines.map((line, i) => ({
              id: `manual-kp-${Date.now()}-${i}`,
              label: line,
              explanation: line,
              keywords: line
                .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, ' ')
                .split(' ')
                .filter((w) => w.length >= 2)
                .slice(0, 5),
            }))
          : [
              {
                id: `manual-kp-${Date.now()}-0`,
                label: '核心原理解释清楚',
                explanation: manualAnswer.trim() || manualTitle.trim(),
                keywords: manualTitle
                  .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, ' ')
                  .split(' ')
                  .filter((w) => w.length >= 2)
                  .slice(0, 5),
              },
            ],
      modelAnswer: manualAnswer.trim() || '能够逻辑自洽地讲清概念、原因和应用场景。',
    };

    setManualList((prev) => [...prev, q]);
    setManualTitle('');
    setManualPrompt('');
    setManualKeyPoints('');
    setManualAnswer('');
  };

  const handleSaveManualDeck = () => {
    if (manualList.length === 0) {
      setErrorMsg('请至少添加 1 道题目后再保存题库');
      return;
    }
    const newDeck: Deck = {
      id: `deck-manual-${Date.now()}`,
      title: title.trim() || '我的自定义题库',
      description: `手动整理的 ${manualList.length} 道精选讲题任务。`,
      category: category.trim() || '自定义',
      icon: 'BookOpen',
      color: 'indigo',
      createdAt: Date.now(),
      questions: manualList,
    };
    onSaveDeck(newDeck);
    onClose();
  };

  const handleImportJson = () => {
    setErrorMsg(null);
    try {
      const parsed = JSON.parse(importJson) as Partial<Deck>;
      if (!parsed.title || !Array.isArray(parsed.questions) || parsed.questions.length === 0) {
        throw new Error('JSON 需包含 title 和非空的 questions 数组');
      }
      const newDeck: Deck = {
        id: `deck-import-${Date.now()}`,
        title: parsed.title,
        description: parsed.description || '导入的题库',
        category: parsed.category || '导入题库',
        icon: parsed.icon || 'BookOpen',
        color: parsed.color || 'emerald',
        createdAt: Date.now(),
        questions: parsed.questions,
      };
      onSaveDeck(newDeck);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? `JSON 解析失败：${err.message}` : 'JSON 格式不正确');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/50 backdrop-blur-xs">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-100 dark:border-stone-800 sticky top-0 bg-white dark:bg-stone-900 z-10">
          <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
            新建题库 · 自定义或 AI 出题
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-2 p-1 rounded-xl bg-stone-100 dark:bg-stone-800">
            {[
              { id: 'notes', label: '✨ 粘贴笔记出题' },
              { id: 'manual', label: '✏️ 手动录题' },
              { id: 'import', label: '📦 导入 JSON' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id as 'notes' | 'manual' | 'import');
                  setErrorMsg(null);
                }}
                className={`py-2 rounded-lg text-xs sm:text-sm font-semibold transition-all cursor-pointer ${
                  mode === tab.id
                    ? 'bg-white dark:bg-stone-700 text-stone-900 dark:text-stone-100 shadow-xs'
                    : 'text-stone-500 dark:text-stone-400 hover:text-stone-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {mode !== 'import' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  题库名称
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="例如：理论力学期末冲刺"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  学科分类
                </label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="例如：物理 / 计算机 / 英语"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-4 py-2.5 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          {mode === 'notes' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1">
                  粘贴你的复习笔记、课本段落或知识点清单
                </label>
                <textarea
                  rows={6}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="例如：&#10;1. 达朗贝尔原理把动力学问题转化为静力学平衡形式，引入惯性力。&#10;2. 虚位移是约束允许的无限小假想位移，与时间无关。&#10;3. 哈密顿正则方程用广义坐标和广义动量描述系统演化。"
                  className="w-full px-3.5 py-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>

              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                  生成题目数量：{questionCount} 题
                </label>
                <input
                  type="range"
                  min={1}
                  max={6}
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-40 accent-orange-500"
                />
              </div>

              <p className="text-xs text-stone-400">
                {settings.provider === 'local'
                  ? '当前为本地模式，将按段落智能拆分为费曼讲题卡片；在设置中配置 Gemini / OpenAI / DeepSeek API Key 可解锁深度 AI 出题！'
                  : `将使用 ${settings.model} 自动为你提炼概念、核心要点与生活类比。`}
              </p>

              <button
                type="button"
                onClick={handleGenerateFromNotes}
                disabled={isGenerating}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold bg-orange-500 hover:bg-orange-600 text-white shadow-sm disabled:opacity-50 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    正在为你生成讲题任务…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    生成并保存题库
                  </>
                )}
              </button>
            </div>
          )}

          {mode === 'manual' && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-stone-200 dark:border-stone-700 p-4 space-y-3 bg-stone-50/50 dark:bg-stone-800/40">
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="题目标题（必填），例如：什么是达朗贝尔原理？"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100"
                />
                <input
                  type="text"
                  value={manualPrompt}
                  onChange={(e) => setManualPrompt(e.target.value)}
                  placeholder="讲题情境引导（选填），例如：请用大白话讲给没学过力学的人听"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100"
                />
                <textarea
                  rows={3}
                  value={manualKeyPoints}
                  onChange={(e) => setManualKeyPoints(e.target.value)}
                  placeholder="核心评分要点（每行一条，选填），例如：&#10;引入惯性力将动力学转化为静力学&#10;主动力、约束力与惯性力构成平衡力系"
                  className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100"
                />
                <button
                  type="button"
                  onClick={handleAddManualQuestion}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  添加到题库列表 ({manualList.length})
                </button>
              </div>

              {manualList.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-stone-500">已添加题目：</div>
                  {manualList.map((q, i) => (
                    <div
                      key={q.id}
                      className="text-xs px-3 py-2 rounded-lg bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-200"
                    >
                      {i + 1}. {q.title}（{q.keyPoints.length} 个要点）
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleSaveManualDeck}
                className="w-full py-3 rounded-xl text-sm font-semibold bg-orange-500 hover:bg-orange-600 text-white cursor-pointer"
              >
                保存自定义题库
              </button>
            </div>
          )}

          {mode === 'import' && (
            <div className="space-y-4">
              <textarea
                rows={8}
                value={importJson}
                onChange={(e) => setImportJson(e.target.value)}
                placeholder='粘贴题库 JSON，例如：{"title": "我的题库", "questions": [...]}'
                className="w-full font-mono text-xs px-3.5 py-3 rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100"
              />
              <button
                type="button"
                onClick={handleImportJson}
                className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold bg-orange-500 hover:bg-orange-600 text-white cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                导入题库
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
