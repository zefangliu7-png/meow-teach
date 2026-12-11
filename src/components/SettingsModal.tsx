import React, { useState } from 'react';
import { X, Save, RefreshCw, Check } from 'lucide-react';
import type { AIProvider, AppSettings, Strictness } from '../types';
import { fetchAvailableGeminiModels } from '../services/evaluator';
import { switchProviderProfile } from '../services/storage';

interface SettingsModalProps {
  isOpen: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (settings: AppSettings) => void;
}

const SettingsModalInner: React.FC<Omit<SettingsModalProps, 'isOpen'>> = ({
  settings,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [detectedModels, setDetectedModels] = useState<string[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);

  const handleSelectProvider = (provider: AIProvider) => {
    setDetectError(null);
    setDraft((d) => switchProviderProfile(d, provider));
  };

  const handleDetectGeminiModels = async () => {
    setDetectError(null);
    setIsDetecting(true);
    try {
      const models = await fetchAvailableGeminiModels(draft.apiKey);
      setDetectedModels(models.slice(0, 6));
      if (models.length > 0) {
        setDraft((d) => ({ ...d, model: models[0] }));
      } else {
        setDetectError('未找到可用文本生成模型，请检查密钥权限。');
      }
    } catch (err) {
      setDetectError(err instanceof Error ? err.message : '检测失败');
    } finally {
      setIsDetecting(false);
    }
  };

  const handleSave = () => {
    onSave(draft);
    onClose();
  };

  const hasSavedKey = (p: 'gemini' | 'deepseek' | 'openai') => {
    if (draft.provider === p) return Boolean(draft.apiKey.trim());
    return Boolean(draft.profiles?.[p]?.apiKey?.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl bg-white dark:bg-[#141519] border border-zinc-200 dark:border-zinc-800 shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 sticky top-0 bg-white dark:bg-[#141519] z-10">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">设置</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Provider Selection */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                点评与出题引擎（各引擎密钥独立保存，支持一键切换）
              </label>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'local', label: '离线模式' },
                  { id: 'gemini', label: 'Gemini' },
                  { id: 'deepseek', label: 'DeepSeek' },
                  { id: 'openai', label: 'OpenAI 兼容' },
                ] as Array<{ id: AIProvider; label: string }>
              ).map((p) => {
                const configured = p.id !== 'local' && hasSavedKey(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSelectProvider(p.id)}
                    className={`relative py-2 px-2.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                      draft.provider === p.id
                        ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-900'
                    }`}
                  >
                    <span>{p.label}</span>
                    {configured && (
                      <Check
                        className={`w-3 h-3 ${
                          draft.provider === p.id
                            ? 'text-emerald-400 dark:text-emerald-600'
                            : 'text-emerald-500'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {draft.provider !== 'local' && (
              <div className="space-y-3 pt-2 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 p-4">
                {/* DeepSeek Quick Model Presets */}
                {draft.provider === 'deepseek' && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-zinc-400">DeepSeek V4 模型：</span>
                    {[
                      { id: 'deepseek-flash', label: 'V4.1-Flash (1017 · 推荐)' },
                      { id: 'deepseek-v4-pro', label: 'V4-Pro（深度推理）' },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            baseUrl: d.baseUrl || 'https://api.deepseek.com/v1',
                            model: m.id,
                          }))
                        }
                        className={`px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
                          draft.model === m.id
                            ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-medium'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-zinc-400'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                    {draft.provider === 'deepseek'
                      ? 'DeepSeek API Key'
                      : draft.provider === 'gemini'
                        ? 'Google Gemini API Key'
                        : 'API 密钥'}
                  </label>
                  <input
                    type="password"
                    value={draft.apiKey}
                    onChange={(e) => setDraft((d) => ({ ...d, apiKey: e.target.value }))}
                    placeholder={
                      draft.provider === 'deepseek'
                        ? '输入 sk-...（仅保存在本设备浏览器）'
                        : '输入密钥（仅存于本设备）'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                </div>

                {(draft.provider === 'openai' || draft.provider === 'deepseek') && (
                  <div>
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1">
                      接口地址 (Base URL)
                    </label>
                    <input
                      type="text"
                      value={draft.baseUrl}
                      onChange={(e) => setDraft((d) => ({ ...d, baseUrl: e.target.value }))}
                      placeholder={
                        draft.provider === 'deepseek'
                          ? 'https://api.deepseek.com/v1'
                          : 'https://api.openai.com/v1'
                      }
                      className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                    />
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      模型名称
                    </label>
                    {draft.provider === 'gemini' && (
                      <button
                        type="button"
                        onClick={handleDetectGeminiModels}
                        disabled={isDetecting || !draft.apiKey.trim()}
                        className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 disabled:opacity-40 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${isDetecting ? 'animate-spin' : ''}`}
                          strokeWidth={1.75}
                        />
                        {isDetecting ? '检测中…' : '检测可用模型'}
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={draft.model}
                    onChange={(e) => setDraft((d) => ({ ...d, model: e.target.value }))}
                    placeholder={
                      draft.provider === 'gemini'
                        ? 'gemini-flash-latest'
                        : draft.provider === 'deepseek'
                          ? 'deepseek-flash'
                          : 'gpt-4o-mini'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-zinc-500"
                  />
                  {detectedModels.length > 0 && draft.provider === 'gemini' && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {detectedModels.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setDraft((d) => ({ ...d, model: m }))}
                          className={`px-2 py-0.5 rounded-md text-[11px] border cursor-pointer ${
                            draft.model === m
                              ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-medium'
                              : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                  )}
                  {detectError && (
                    <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400">{detectError}</p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Mentor Strictness */}
          <div className="space-y-2 pt-4 border-t border-zinc-200 dark:border-zinc-800">
            <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              点评严格度
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'gentle', label: '温和鼓励' },
                  { id: 'standard', label: '标准点评' },
                  { id: 'strict', label: '严格考官' },
                ] as Array<{ id: Strictness; label: string }>
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, strictness: s.id }))}
                  className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    draft.strictness === s.id
                      ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900'
                      : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Voice & Round Settings */}
          <div className="space-y-4 pt-4 border-t border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                  自动语音朗读点评
                </div>
                <div className="text-xs text-zinc-400">
                  提交讲解后自动朗读点评与追问
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.autoSpeakFeedback}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, autoSpeakFeedback: e.target.checked }))
                }
                className="w-4 h-4 accent-zinc-900 dark:accent-zinc-100 cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between">
              <div className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                每轮练习题数：{draft.questionsPerRound} 题
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={draft.questionsPerRound}
                onChange={(e) =>
                  setDraft((d) => ({ ...d, questionsPerRound: Number(e.target.value) }))
                }
                className="w-32 accent-zinc-900 dark:accent-zinc-100"
              />
            </div>
          </div>

          <button
            type="button"
            onClick={handleSave}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Save className="w-4 h-4" strokeWidth={1.75} />
            保存设置
          </button>
        </div>
      </div>
    </div>
  );
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  settings,
  onClose,
  onSave,
}) => {
  if (!isOpen) return null;
  return <SettingsModalInner settings={settings} onClose={onClose} onSave={onSave} />;
};
