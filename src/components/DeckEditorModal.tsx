import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  Loader2,
  Plus,
  Upload,
  FileText,
  PenLine,
  Trash2,
  Link2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  CloudUpload,
} from 'lucide-react';
import type { AppSettings, Deck, Question } from '../types';
import {
  generateQuestionsFromImages,
  generateQuestionsFromNotes,
} from '../services/evaluator';
import {
  importFromCloudUrl,
  parseUploadedFile,
  type ImportedItem,
} from '../services/importer';

interface DeckEditorModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSaveDeck: (deck: Deck) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const DeckEditorModal: React.FC<DeckEditorModalProps> = ({
  isOpen,
  settings,
  onClose,
  onSaveDeck,
}) => {
  const [mode, setMode] = useState<'hub' | 'notes' | 'manual'>('hub');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('自定义科目');
  const [questionCount, setQuestionCount] = useState(4);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isParsingFiles, setIsParsingFiles] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [channelTip, setChannelTip] = useState<string | null>(null);

  // Hub: staged files + drag-and-drop + cloud URL
  const [stagedItems, setStagedItems] = useState<ImportedItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [showCloudInput, setShowCloudInput] = useState(false);
  const [cloudUrl, setCloudUrl] = useState('');
  const [isFetchingCloud, setIsFetchingCloud] = useState(false);

  // Notes / JSON paste mode
  const [notesInput, setNotesInput] = useState('');

  // Manual mode
  const [manualTitle, setManualTitle] = useState('');
  const [manualPrompt, setManualPrompt] = useState('');
  const [manualKeyPoints, setManualKeyPoints] = useState('');
  const [manualList, setManualList] = useState<Question[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileAccept, setFileAccept] = useState<string>('.pdf,.docx,.md,.txt,.json,.zip,image/*');

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;
    setErrorMsg(null);
    setIsParsingFiles(true);
    const nextItems: ImportedItem[] = [];
    const errors: string[] = [];

    for (const file of files) {
      try {
        const parsed = await parseUploadedFile(file);
        nextItems.push(...parsed);
      } catch (err) {
        errors.push(`${file.name}：${err instanceof Error ? err.message : '解析失败'}`);
      }
    }

    if (nextItems.length > 0) {
      setStagedItems((prev) => [...prev, ...nextItems]);
      if (!title.trim()) {
        const firstName = nextItems[0].parsedDeck?.title || nextItems[0].name.replace(/\.[^.]+$/, '');
        setTitle(firstName.slice(0, 28));
      }
    }
    if (errors.length > 0) {
      setErrorMsg(errors.join('；'));
    }
    setIsParsingFiles(false);
  };

  // Support Cmd+V / Ctrl+V pasting screenshots or files directly into the modal
  useEffect(() => {
    if (!isOpen || mode !== 'hub') return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.files;
      if (items && items.length > 0) {
        e.preventDefault();
        void handleFiles(items);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  if (!isOpen) return null;

  const triggerPicker = (accept: string, tip?: string) => {
    setErrorMsg(null);
    setChannelTip(tip ?? null);
    setShowCloudInput(false);
    setFileAccept(accept);
    setTimeout(() => {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
        fileInputRef.current.click();
      }
    }, 0);
  };

  const handleCloudImport = async () => {
    if (!cloudUrl.trim()) {
      setErrorMsg('请先粘贴云盘或在线文档链接');
      return;
    }
    setErrorMsg(null);
    setIsFetchingCloud(true);
    try {
      const items = await importFromCloudUrl(cloudUrl);
      setStagedItems((prev) => [...prev, ...items]);
      if (!title.trim() && items[0]) {
        setTitle((items[0].parsedDeck?.title || items[0].name.replace(/\.[^.]+$/, '')).slice(0, 28));
      }
      setCloudUrl('');
      setShowCloudInput(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '云盘链接导入失败');
    } finally {
      setIsFetchingCloud(false);
    }
  };

  const handleBuildFromStaged = async () => {
    if (stagedItems.length === 0) {
      setErrorMsg('请先通过上方任一方式选择或拖入资料');
      return;
    }
    setErrorMsg(null);

    // 1. Direct import if standard MeowTeach deck JSON(s) are staged without extra notes/images
    const jsonDecks = stagedItems.filter((i) => i.kind === 'deck-json' && i.parsedDeck);
    const textItems = stagedItems.filter((i) => i.kind === 'text' && i.text?.trim());
    const imageItems = stagedItems.filter((i) => i.kind === 'image' && i.imageDataUrl);

    if (jsonDecks.length > 0 && textItems.length === 0 && imageItems.length === 0) {
      for (const item of jsonDecks) {
        const deck = item.parsedDeck!;
        onSaveDeck({
          ...deck,
          title: title.trim() && jsonDecks.length === 1 ? title.trim() : deck.title,
          category: category.trim() || deck.category,
        });
      }
      setStagedItems([]);
      onClose();
      return;
    }

    setIsGenerating(true);
    try {
      const allQuestions: Question[] = [];

      // Collect questions from any JSON decks
      for (const jd of jsonDecks) {
        allQuestions.push(...(jd.parsedDeck?.questions ?? []));
      }

      // Generate from images using Vision AI
      if (imageItems.length > 0) {
        const extraText = textItems.map((t) => t.text).join('\n\n').slice(0, 2500);
        const imgQs = await generateQuestionsFromImages(
          imageItems.map((i) => ({
            dataUrl: i.imageDataUrl!,
            mimeType: i.mimeType || 'image/jpeg',
            name: i.name,
          })),
          extraText,
          questionCount,
          settings
        );
        allQuestions.push(...imgQs);
      } else if (textItems.length > 0) {
        const combinedText = textItems
          .map((t) => `【${t.name}】\n${t.text}`)
          .join('\n\n')
          .slice(0, 12000);
        const textQs = await generateQuestionsFromNotes(combinedText, questionCount, settings);
        allQuestions.push(...textQs);
      }

      if (allQuestions.length === 0) {
        throw new Error('未能生成有效题目，请补充更完整的学习资料');
      }

      const newDeck: Deck = {
        id: `deck-imp-${Date.now()}`,
        title: title.trim() || stagedItems[0].name.replace(/\.[^.]+$/, '') || '导入的学习题库',
        description: `由 ${stagedItems.length} 份导入资料生成的 ${allQuestions.length} 道费曼讲题任务。`,
        category: category.trim() || '导入资料',
        icon: 'BookOpen',
        color: 'amber',
        createdAt: Date.now(),
        questions: allQuestions,
      };
      onSaveDeck(newDeck);
      setStagedItems([]);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '生成题库失败，请稍后重试');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleGenerateFromNotes = async () => {
    const trimmed = notesInput.trim();
    if (!trimmed) {
      setErrorMsg('请先粘贴复习笔记、知识点或题库 JSON');
      return;
    }
    setErrorMsg(null);

    // Auto-detect if user pasted a valid MeowTeach Deck JSON directly
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed) as Partial<Deck>;
        if (parsed.title && Array.isArray(parsed.questions) && parsed.questions.length > 0) {
          onSaveDeck({
            id: `deck-json-${Date.now()}`,
            title: title.trim() || parsed.title,
            description: parsed.description || '导入的题库',
            category: parsed.category || category.trim() || '导入题库',
            icon: parsed.icon || 'BookOpen',
            color: parsed.color || 'amber',
            createdAt: Date.now(),
            questions: parsed.questions,
          });
          onClose();
          return;
        }
      } catch {
        // Treat as normal text notes
      }
    }

    setIsGenerating(true);
    try {
      const questions = await generateQuestionsFromNotes(trimmed, questionCount, settings);
      if (questions.length === 0) throw new Error('未能生成有效题目，请补充更多内容');
      onSaveDeck({
        id: `deck-notes-${Date.now()}`,
        title: title.trim() || `复习题库 · ${trimmed.slice(0, 14)}`,
        description: `基于粘贴笔记生成的 ${questions.length} 道讲题任务。`,
        category: category.trim() || '自定义',
        icon: 'BookOpen',
        color: 'amber',
        createdAt: Date.now(),
        questions,
      });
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
    const kpLines = manualKeyPoints.split('\n').map((s) => s.trim()).filter(Boolean);
    const q: Question = {
      id: `manual-q-${Date.now()}-${manualList.length}`,
      title: manualTitle.trim(),
      prompt: manualPrompt.trim() || `请用自己的话讲清楚：${manualTitle.trim()}`,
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
                explanation: manualTitle.trim(),
                keywords: manualTitle
                  .replace(/[^\u4e00-\u9fa5a-zA-Z0-9]+/g, ' ')
                  .split(' ')
                  .filter((w) => w.length >= 2)
                  .slice(0, 5),
              },
            ],
      modelAnswer: '能够逻辑自洽地讲清核心原理、推导过程与应用场景。',
    };
    setManualList((prev) => [...prev, q]);
    setManualTitle('');
    setManualPrompt('');
    setManualKeyPoints('');
  };

  const handleSaveManualDeck = () => {
    if (manualList.length === 0) {
      setErrorMsg('请至少添加 1 道题目');
      return;
    }
    onSaveDeck({
      id: `deck-manual-${Date.now()}`,
      title: title.trim() || '自定义题库',
      description: `手动整理的 ${manualList.length} 道讲题任务。`,
      category: category.trim() || '自定义',
      icon: 'BookOpen',
      color: 'amber',
      createdAt: Date.now(),
      questions: manualList,
    });
    onClose();
  };

  const onlyJsonStaged =
    stagedItems.length > 0 && stagedItems.every((i) => i.kind === 'deck-json');

  // P2-inspired 8 crisp upload channels
  const uploadChannels = [
    {
      id: 'wechat',
      label: '微信聊天文档',
      onClick: () =>
        triggerPicker(
          '.pdf,.docx,.md,.txt,.json,.zip,image/*',
          '微信导入提示：在微信中长按文档 →「用其他应用打开」或存至「文件」后直接在此选取；聊天截图可直接按 Cmd+V / Ctrl+V 粘贴！'
        ),
      icon: (
        <svg viewBox="0 0 48 48" className="w-11 h-11">
          <rect width="48" height="48" rx="13" fill="#E8F9EE" />
          <ellipse cx="20" cy="22" rx="10" ry="8.5" fill="#07C160" />
          <path d="M13 28 L11 32 L17 29.5 Z" fill="#07C160" />
          <circle cx="17" cy="21" r="1.4" fill="#fff" />
          <circle cx="23" cy="21" r="1.4" fill="#fff" />
          <ellipse cx="29" cy="27.5" rx="8.5" ry="7" fill="#2AD177" stroke="#E8F9EE" strokeWidth="1.5" />
          <path d="M34 32.5 L36.5 35.5 L31.5 33.8 Z" fill="#2AD177" />
          <circle cx="26.5" cy="27" r="1.2" fill="#fff" />
          <circle cx="31.5" cy="27" r="1.2" fill="#fff" />
        </svg>
      ),
    },
    {
      id: 'image',
      label: '图片 / 拍照识题',
      onClick: () =>
        triggerPicker(
          'image/*',
          '支持多图上传（课本照片、手写笔记、PPT 截图），电脑端也可直接 Ctrl+V / Cmd+V 粘贴截图！'
        ),
      icon: (
        <svg viewBox="0 0 48 48" className="w-11 h-11">
          <rect width="48" height="48" rx="13" fill="#FFE8E8" />
          <rect x="11" y="13" width="26" height="22" rx="5" fill="#F87171" />
          <circle cx="18.5" cy="20" r="2.6" fill="#FEF2F2" />
          <path d="M13 31 L21 23 L26 28 L30 24 L35 31 Z" fill="#FEF2F2" />
        </svg>
      ),
    },
    {
      id: 'local',
      label: '本地上传',
      onClick: () => triggerPicker('.pdf,.docx,.md,.txt,.json,.zip,image/*'),
      icon: (
        <svg viewBox="0 0 48 48" className="w-11 h-11">
          <rect width="48" height="48" rx="13" fill="#FEF3C7" />
          <path d="M10 17 C10 14.8 11.8 13 14 13 H20.5 L23.5 16.5 H34 C36.2 16.5 38 18.3 38 20.5 V32 C38 34.2 36.2 36 34 36 H14 C11.8 36 10 34.2 10 32 Z" fill="#F59E0B" />
          <rect x="10" y="20" width="28" height="16" rx="4" fill="#FBBF24" />
        </svg>
      ),
    },
    {
      id: 'cloud',
      label: '云盘 / 链接',
      onClick: () => {
        setErrorMsg(null);
        setChannelTip('支持 Google Drive 公开分享链接、GitHub 链接与直链；百度网盘 / 腾讯文档 / 金山文档导出后可直接拖入上方区域！');
        setShowCloudInput((v) => !v);
      },
      icon: (
        <svg viewBox="0 0 48 48" className="w-11 h-11">
          <rect width="48" height="48" rx="13" fill="#E0F2FE" />
          <path d="M16 33 H33 C36.3 33 39 30.5 39 27.3 C39 24.4 36.8 22 34 21.6 C33.2 17.3 29.4 14 24.8 14 C19.9 14 15.8 17.7 15.3 22.5 C12.3 23 10 25.4 10 28.2 C10 30.9 12.7 33 16 33 Z" fill="#0EA5E9" />
          <path d="M24 28 V21 M21 24 L24 21 L27 24" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      id: 'pdf',
      label: 'PDF 课件',
      onClick: () => triggerPicker('.pdf', '纯本地毫秒级提取 PDF 文本（支持最多 40 页课件/试卷）；扫描版 PDF 建议截图后用「图片上传」。'),
      icon: (
        <svg viewBox="0 0 48 48" className="w-11 h-11">
          <rect width="48" height="48" rx="13" fill="#FEE2E2" />
          <path d="M14 11 H27 L34 18 V35 C34 36.7 32.7 38 31 38 H17 C15.3 38 14 36.7 14 35 Z" fill="#EF4444" />
          <path d="M27 11 V18 H34 Z" fill="#FCA5A5" />
          <text x="24" y="31" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#FFFFFF">PDF</text>
        </svg>
      ),
    },
    {
      id: 'docx',
      label: 'Word / 金山',
      onClick: () => triggerPicker('.docx', '支持直接上传 Word (.docx)、WPS / 金山文档 / 腾讯文档导出的 .docx 文件！'),
      icon: (
        <svg viewBox="0 0 48 48" className="w-11 h-11">
          <rect width="48" height="48" rx="13" fill="#DBEAFE" />
          <path d="M14 11 H27 L34 18 V35 C34 36.7 32.7 38 31 38 H17 C15.3 38 14 36.7 14 35 Z" fill="#2563EB" />
          <path d="M27 11 V18 H34 Z" fill="#93C5FD" />
          <text x="24" y="31" textAnchor="middle" fontSize="11" fontWeight="700" fill="#FFFFFF">W</text>
        </svg>
      ),
    },
    {
      id: 'zip',
      label: '压缩包上传',
      onClick: () => triggerPicker('.zip', '支持 .zip 压缩包一键批量解包，自动识别包内所有 PDF / Word / Markdown / JSON 与图片！'),
      icon: (
        <svg viewBox="0 0 48 48" className="w-11 h-11">
          <rect width="48" height="48" rx="13" fill="#DCFCE7" />
          <rect x="12" y="12" width="24" height="24" rx="5" fill="#10B981" />
          <rect x="21.5" y="12" width="5" height="24" fill="#FEF08A" />
          <rect x="12" y="21.5" width="24" height="5" fill="#F97316" />
        </svg>
      ),
    },
    {
      id: 'json',
      label: '题库 JSON',
      onClick: () => triggerPicker('.json', '支持导入标准喵讲堂 .json 题库文件，无需等待直接入库开讲！'),
      icon: (
        <svg viewBox="0 0 48 48" className="w-11 h-11">
          <rect width="48" height="48" rx="13" fill="#F1F5F9" />
          <rect x="12" y="12" width="24" height="24" rx="6" fill="#334155" />
          <text x="24" y="28" textAnchor="middle" fontSize="11" fontFamily="monospace" fontWeight="700" fill="#F8FAFC">{'{ }'}</text>
        </svg>
      ),
    },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs">
      <div
        className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#141519] border border-zinc-200 dark:border-zinc-800 shadow-2xl"
        onDragOver={(e) => {
          e.preventDefault();
          if (mode !== 'hub') setMode('hub');
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget === e.target) setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          if (e.dataTransfer.files?.length) {
            void handleFiles(e.dataTransfer.files);
          }
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 sticky top-0 bg-white dark:bg-[#141519] z-10">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            导入资料 / 新建题库
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭弹窗"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Hidden multi-purpose file input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={fileAccept}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) {
              void handleFiles(e.target.files);
            }
          }}
        />

        <div className="p-5 sm:p-6 space-y-5">
          {/* Top Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800">
            {[
              { id: 'hub', label: '上传 / 拖拽导入', icon: Upload },
              { id: 'notes', label: '粘贴笔记 / JSON', icon: FileText },
              { id: 'manual', label: '手动录题', icon: PenLine },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setMode(tab.id as 'hub' | 'notes' | 'manual');
                    setErrorMsg(null);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    mode === tab.id
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xs'
                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/60 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-400">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* TAB 1: Multi-Channel P2 Upload Hub + Drag & Drop */}
          {mode === 'hub' && (
            <div className="space-y-5">
              {/* Drag & Drop + Clipboard Zone */}
              <div
                onClick={() => triggerPicker('.pdf,.docx,.md,.txt,.json,.zip,image/*')}
                className={`rounded-2xl border-2 border-dashed px-5 py-6 text-center transition-all cursor-pointer ${
                  isDragging
                    ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-100/80 dark:bg-zinc-800/70 scale-[1.01]'
                    : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50/60 dark:bg-zinc-900/40 hover:border-zinc-400 dark:hover:border-zinc-500'
                }`}
              >
                <div className="flex flex-col items-center gap-2">
                  {isParsingFiles ? (
                    <Loader2 className="w-7 h-7 text-zinc-600 dark:text-zinc-300 animate-spin" />
                  ) : (
                    <CloudUpload className="w-7 h-7 text-zinc-500 dark:text-zinc-400" strokeWidth={1.6} />
                  )}
                  <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                    {isDragging
                      ? '松开鼠标即可立即解析上传！'
                      : isParsingFiles
                        ? '正在解析文件内容…'
                        : '拖拽任意文件到这里，或直接按 Ctrl+V / Cmd+V 粘贴截图'}
                  </div>
                  <div className="text-[11px] text-zinc-400 dark:text-zinc-500">
                    支持 PDF · Word (.docx) · 图片/截图 · Markdown · TXT · ZIP 压缩包 · 题库 JSON
                  </div>
                </div>
              </div>

              {/* P2-Style 8-Channel Upload Grid */}
              <div className="space-y-3">
                <div className="text-center text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  请选择上传方式
                </div>
                <div className="grid grid-cols-4 gap-y-4 gap-x-2">
                  {uploadChannels.map((ch) => (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={ch.onClick}
                      className="group flex flex-col items-center gap-2 py-2 px-1 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-900/80 transition-colors cursor-pointer"
                    >
                      <div className="transition-transform group-hover:scale-105 group-active:scale-95">
                        {ch.icon}
                      </div>
                      <span className="text-[11px] sm:text-xs font-medium text-zinc-700 dark:text-zinc-300 text-center leading-tight">
                        {ch.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {channelTip && (
                <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 px-3.5 py-2.5 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  💡 {channelTip}
                </div>
              )}

              {/* Cloud URL Drawer */}
              {showCloudInput && (
                <div className="flex flex-col sm:flex-row gap-2 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50">
                  <div className="relative flex-1">
                    <Link2 className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="url"
                      value={cloudUrl}
                      onChange={(e) => setCloudUrl(e.target.value)}
                      placeholder="粘贴 Google Drive / GitHub / 在线文档直链 URL…"
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleCloudImport}
                    disabled={isFetchingCloud}
                    className="px-4 py-2 rounded-lg text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {isFetchingCloud ? '拉取中…' : '解析链接'}
                  </button>
                </div>
              )}

              {/* Staged Files Queue */}
              {stagedItems.length > 0 && (
                <div className="space-y-4 pt-3 border-t border-zinc-200 dark:border-zinc-800">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      已添加资料（{stagedItems.length} 份）
                    </span>
                    <button
                      type="button"
                      onClick={() => setStagedItems([])}
                      className="text-xs text-zinc-400 hover:text-rose-600 cursor-pointer"
                    >
                      清空全部
                    </button>
                  </div>

                  <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                    {stagedItems.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {item.kind === 'image' && item.imageDataUrl ? (
                            <img
                              src={item.imageDataUrl}
                              alt={item.name}
                              className="w-10 h-10 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                              <CheckCircle2 className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {item.name}
                            </div>
                            <div className="text-[11px] text-zinc-400 dark:text-zinc-500">
                              {formatBytes(item.size)} · {item.summary}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setStagedItems((prev) => prev.filter((x) => x.id !== item.id))
                          }
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500 cursor-pointer shrink-0"
                          aria-label="移除该文件"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Deck Name + Category + Count */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="题库名称（自动填充，可修改）"
                      className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100"
                    />
                    <input
                      type="text"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="学科分类（如：电工技术 / 理论力学 / 高数）"
                      className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs sm:text-sm text-zinc-900 dark:text-zinc-100"
                    />
                  </div>

                  {!onlyJsonStaged && (
                    <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                      <span>智能生成题数：{questionCount} 题</span>
                      <input
                        type="range"
                        min={1}
                        max={8}
                        value={questionCount}
                        onChange={(e) => setQuestionCount(Number(e.target.value))}
                        className="w-36 accent-zinc-900 dark:accent-zinc-100"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleBuildFromStaged}
                    disabled={isGenerating}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
                  >
                    {isGenerating ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        正在智能提取知识点并生成题库…
                      </>
                    ) : onlyJsonStaged ? (
                      <>
                        <Upload className="w-4 h-4" />
                        直接导入题库
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" />
                        智能生成专属题库
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Paste Notes or JSON */}
          {mode === 'notes' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="题库名称（例如：电工技术期末 / 理论力学期末）"
                  className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="学科分类"
                  className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <textarea
                rows={6}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="粘贴复习笔记、课本段落，或直接粘贴标准题库 JSON…"
                className="w-full px-3.5 py-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
              />

              <div className="flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
                <span>生成题目数量：{questionCount} 题</span>
                <input
                  type="range"
                  min={1}
                  max={8}
                  value={questionCount}
                  onChange={(e) => setQuestionCount(Number(e.target.value))}
                  className="w-36 accent-zinc-900 dark:accent-zinc-100"
                />
              </div>

              <button
                type="button"
                onClick={handleGenerateFromNotes}
                disabled={isGenerating}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    正在生成…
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

          {/* TAB 3: Manual Question Builder */}
          {mode === 'manual' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="题库名称"
                  className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  placeholder="学科分类"
                  className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-4 space-y-3 bg-zinc-50/50 dark:bg-zinc-900/40">
                <input
                  type="text"
                  value={manualTitle}
                  onChange={(e) => setManualTitle(e.target.value)}
                  placeholder="题目标题（必填）"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={manualPrompt}
                  onChange={(e) => setManualPrompt(e.target.value)}
                  placeholder="讲题情境引导（选填）"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100"
                />
                <textarea
                  rows={3}
                  value={manualKeyPoints}
                  onChange={(e) => setManualKeyPoints(e.target.value)}
                  placeholder="核心要点（每行一条，选填）"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100"
                />
                <button
                  type="button"
                  onClick={handleAddManualQuestion}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  添加到列表 ({manualList.length})
                </button>
              </div>

              {manualList.length > 0 && (
                <div className="space-y-1.5">
                  {manualList.map((q, i) => (
                    <div
                      key={q.id}
                      className="text-xs px-3 py-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200"
                    >
                      {i + 1}. {q.title}（{q.keyPoints.length} 个要点）
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                onClick={handleSaveManualDeck}
                className="w-full py-2.5 rounded-xl text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 cursor-pointer"
              >
                保存自定义题库
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
