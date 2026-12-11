import React, { useState } from 'react';
import { X, Save, ShieldCheck } from 'lucide-react';
import type { AIProvider, AppSettings, Strictness } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (settings: AppSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);

  if (!isOpen) return null;

  const applyPreset = (preset: 'gemini' | 'openai' | 'deepseek') => {
    if (preset === 'gemini') {
      setDraft((d) => ({
        ...d,
        provider: 'gemini',
        model: 'gemini-2.5-flash',
      }));
    } else if (preset === 'deepseek') {
      setDraft((d) => ({
        ...d,
        provider: 'openai',
        baseUrl: 'https://api.deepseek.com/v1',
        model: 'deepseek-chat',
      }));
    } else {
      setDraft((d) => ({
        ...d,
        provider: 'openai',
        baseUrl: 'https://api.openai.com/v1',
        model: 'gpt-4o-mini',
      }));
    }
  };

  const handleSave = () => {
    onSave(draft);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/50 backdrop-blur-xs">
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-700 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-stone-100 dark:border-stone-800 sticky top-0 bg-white dark:bg-stone-900 z-10">
          <h2 className="text-lg font-bold text-stone-900 dark:text-stone-100">
            偏好与 AI 引擎设置
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* AI Provider */}
          <div className="space-y-3">
            <label className="block text-sm font-bold text-stone-800 dark:text-stone-100">
              点评与追问引擎
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'local', label: '本地零配置' },
                  { id: 'gemini', label: 'Google Gemini' },
                  { id: 'openai', label: 'OpenAI 兼容' },
                ] as Array<{ id: AIProvider; label: string }>
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, provider: p.id }))}
                  className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-semibold border transition-all cursor-pointer ${
                    draft.provider === p.id
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300'
                      : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            {draft.provider !== 'local' && (
              <div className="space-y-3 rounded-2xl bg-stone-50 dark:bg-stone-800/60 p-4 border border-stone-200/70 dark:border-stone-700">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-stone-500">快捷预设：</span>
                  <button
                    type="button"
                    onClick={() => applyPreset('gemini')}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-stone-700 border border-stone-200 dark:border-stone-600 hover:border-orange-400 cursor-pointer"
                  >
                    Gemini 2.5 Flash
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('deepseek')}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-stone-700 border border-stone-200 dark:border-stone-600 hover:border-orange-400 cursor-pointer"
                  >
                    DeepSeek Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('openai')}
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-stone-700 border border-stone-200 dark:border-stone-600 hover:border-orange-400 cursor-pointer"
                  >
                    OpenAI GPT-4o mini
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    API Key
                  </label>
                  <input
                    type="password"
                    value={draft.apiKey}
                    onChange={(e) => setDraft((d) => ({ ...d, apiKey: e.target.value }))}
                    placeholder="输入你的 API Key（仅保存在本地浏览器）"
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-600 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100"
                  />
                </div>

                {draft.provider === 'openai' && (
                  <div>
                    <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1">
                      Base URL（支持 DeepSeek / Moonshot / Ollama 等）
                    </label>
                    <input
                      type="text"
                      value={draft.baseUrl}
                      onChange={(e) => setDraft((d) => ({ ...d, baseUrl: e.target.value }))}
                      placeholder="https://api.openai.com/v1"
                      className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-600 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-stone-600 dark:text-stone-300 mb-1">
                    模型名称
                  </label>
                  <input
                    type="text"
                    value={draft.model}
                    onChange={(e) => setDraft((d) => ({ ...d, model: e.target.value }))}
                    placeholder={draft.provider === 'gemini' ? 'gemini-2.5-flash' : 'gpt-4o-mini'}
                    className="w-full px-3 py-2 rounded-xl border border-stone-200 dark:border-stone-600 bg-white dark:bg-stone-900 text-sm text-stone-900 dark:text-stone-100"
                  />
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  你的 Key 只存在本地 localStorage，直连官方接口，不经过任何第三方中转服务器。
                </div>
              </div>
            )}
          </div>

          {/* Mentor Strictness */}
          <div className="space-y-2">
            <label className="block text-sm font-bold text-stone-800 dark:text-stone-100">
              猫猫点评风格
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'gentle', label: '温柔鼓励型' },
                  { id: 'standard', label: '标准猫猫导师' },
                  { id: 'strict', label: '严苛考官型' },
                ] as Array<{ id: Strictness; label: string }>
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, strictness: s.id }))}
                  className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                    draft.strictness === s.id
                      ? 'border-orange-500 bg-orange-50 dark:bg-orange-950/40 text-orange-700 dark:text-orange-300'
                      : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Voice & Round Config */}
          <div className="space-y-4 pt-2 border-t border-stone-100 dark:border-stone-800">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold text-stone-800 dark:text-stone-100">
                  自动语音朗读猫猫点评
                </div>
                <div className="text-xs text-stone-400">
                  提交讲解后，猫猫直接用语音把点评和追问读给你听
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.autoSpeakFeedback}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, autoSpeakFeedback: e.target.checked }))
                }
                className="w-5 h-5 accent-orange-500 cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-stone-800 dark:text-stone-100">
                每轮默认题数：{draft.questionsPerRound} 题
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={draft.questionsPerRound}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, questionsPerRound: Number(e.target.value) }))
                }
                className="w-36 accent-orange-500"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleSave}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl text-sm font-semibold bg-stone-900 dark:bg-orange-500 hover:opacity-90 text-white cursor-pointer"
          >
            <Save className="w-4 h-4" />
            保存设置
          </button>
        </div>
      </div>
    </div>
  );
};
