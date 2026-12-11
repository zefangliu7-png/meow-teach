import React, { useState } from 'react';
import { X, Loader2, Plus, Upload, FileText, PenLine } from 'lucide-react';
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

  const [manualTitle, setManualTitle] = useState('');
  const [manualPrompt, setManualPrompt] = useState('');
  const [manualKeyPoints, setManualKeyPoints] = useState('');
  const [manualAnswer, setManualAnswer] = useState('');
  const [manualList, setManualList] = useState<Question[]>([]);
  const [importJson, setImportJson] = useState('');

  if (!isOpen) return null;

  const handleGenerateFromNotes = async () => {
    if (!notesInput.trim()) {
      setErrorMsg('请先粘贴课程笔记或输入复习主题');
      return;
    }
    setErrorMsg(null);
    setIsGenerating(true);
    try {
      const questions = await generateQuestionsFromNotes(notesInput, questionCount, settings);
      if (questions.length === 0) {
        throw new Error('未能生成有效题目，请补充更多内容后重试');
      }
      const newDeck: Deck = {
        id: `deck-custom-${Date.now()}`,
        title: title.trim() || `复习题库 · ${notesInput.trim().slice(0, 14)}`,
        description: `基于笔记生成的 ${questions.length} 道讲题练习`,
        category: category.trim() || '自定义',
        icon: 'BookOpen',
        color: 'rose',
        createdAt: Date.now(),
        questions,
      };
      onSaveDeck(newDeck);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成失败，请稍后重试');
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
      prompt: manualPrompt.trim() || `请口述讲解：${manualTitle.trim()}`,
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
                label: '核心原理与推导',
                explanation: manualAnswer.trim() || manualTitle.trim(),
                keywords: manualTitle
                  .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, ' ')
                  .split(' ')
                  .filter((w) => w.length >= 2)
                  .slice(0, 5),
              },
            ],
      modelAnswer: manualAnswer.trim() || '能够逻辑清晰地讲明核心原理与步骤。',
    };

    setManualList((prev) => [...prev, q]);
    setManualTitle('');
    setManualPrompt('');
    setManualKeyPoints('');
    setManualAnswer('');
  };

  const handleSaveManualDeck = () => {
    if (manualList.length === 0) {
      setErrorMsg('请至少添加 1 道题目后再保存');
      return;
    }
    const newDeck: Deck = {
      id: `deck-manual-${Date.now()}`,
      title: title.trim() || '自定义题库',
      description: `手动录入的 ${manualList.length} 道讲题练习`,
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
        throw new Error('题库数据需包含标题和非空题目列表');
      }
      const newDeck: Deck = {
        id: `deck-import-${Date.now()}`,
        title: parsed.title,
        description: parsed.description || '导入题库',
        category: parsed.category || '导入题库',
        icon: parsed.icon || 'BookOpen',
        color: parsed.color || 'emerald',
        createdAt: Date.now(),
        questions: parsed.questions,
      };
      onSaveDeck(newDeck);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? `解析失败：${err.message}` : '格式不正确');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-[#141519] border border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 sticky top-0 bg-white dark:bg-[#141519] z-10">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">新建题库</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg border border-zinc-200 dark:border-zinc-800">
            {[
              { id: 'notes', label: '笔记出题', Icon: FileText },
              { id: 'manual', label: '手动录题', Icon: PenLine },
              { id: 'import', label: '导入题库', Icon: Upload },
            ].map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode(id as 'notes' | 'manual' | 'import');
                  setErrorMsg(null);
                }}
                className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                  mode === id
                    ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                {label}
              </button>
            ))}
          </div>

          {mode !== 'import' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  题库名称
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="例如：材料力学期末复习"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  学科分类
                </label>
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="例如：力学 / 数学 / 计算机"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-400">
              {errorMsg}
            </div>
          )}

          {mode === 'notes' && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                  课程笔记或知识点清单
                </label>
                <textarea
                  rows={6}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="粘贴课本段落、课堂笔记或大纲要点…"
                  className="w-full px-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
              </div>

              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400 tabular-nums">
                  生成题数：{questionCount} 题
                </label>
                <input
                  type="range"
                  min={1}
                  max={6}
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-40 accent-zinc-900 dark:accent-zinc-100"
                />
              </div>

              <button
                type="button"
                onClick={handleGenerateFromNotes}
                disabled={isGenerating}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                    生成中…
                  </>
                ) : (
                  '生成并保存'
                )}
              </button>
            </div>
          )}

          {mode === 'manual' && (
            <div className="space-y-4">
              <div className="space-y-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="题目标题（必填）"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
                <input
                  type="text"
                  value={manualPrompt}
                  onChange={(e) => setManualPrompt(e.target.value)}
                  placeholder="题干与设问（选填）"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
                <textarea
                  rows={3}
                  value={manualKeyPoints}
                  onChange={(e) => setManualKeyPoints(e.target.value)}
                  placeholder="核心步骤或评分要点（每行一条，选填）"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                />
                <button
                  type="button"
                  onClick={handleAddManualQuestion}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-900 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  添加题目 ({manualList.length})
                </button>
              </div>

              {manualList.length > 0 && (
                <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border-y border-zinc-200 dark:border-zinc-800">
                  {manualList.map((q, i) => (
                    <div key={q.id} className="py-2 text-xs text-zinc-700 dark:text-zinc-300">
                      {i + 1}. {q.title}（{q.keyPoints.length} 个要点）
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleSaveManualDeck}
                className="w-full py-2.5 rounded-lg text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 cursor-pointer"
              >
                保存题库
              </button>
            </div>
          )}

          {mode === 'import' && (
            <div className="space-y-4">
              <textarea
                rows={8}
                value={importJson}
                onChange={(e) => setImportJson(e.target.value)}
                placeholder="粘贴题库内容…"
                className="w-full font-mono text-xs px-3 py-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
              />
              <button
                type="button"
                onClick={handleImportJson}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 cursor-pointer"
              >
                <Upload className="w-4 h-4" strokeWidth={1.75} />
                导入
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
