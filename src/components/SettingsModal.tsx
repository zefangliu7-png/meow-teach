import { AccountMove } from './AccountMove';
import { desktop, directCnProviders, providerNames, updateSession, validModelName, type KeyChanges } from '../services/gateway';
import { EngineSwitch } from './EngineSwitch';
import React, { useState } from 'react';
import { X, Save, RefreshCw } from 'lucide-react';
import type { AIProvider, AppSettings, Strictness } from '../types';
import { fetchAvailableGeminiModels } from '../services/evaluator';
import { DEFAULT_PROVIDER_PROFILES, switchProviderProfile } from '../services/storage';

const presets = {
  deepseek: [
    { id: 'deepseek-flash', label: 'Flash' },
    { id: 'deepseek-v4-pro', label: 'V4-Pro（深度推理）' },
  ],
  qwen: [
    { id: 'qwen-vl-max', label: 'qwen-vl-max（支持拍照批改）' },
    { id: 'qwen-vl-plus', label: 'qwen-vl-plus' },
    { id: 'qwen-plus', label: 'qwen-plus' },
  ],
  siliconflow: [
    { id: 'Qwen/Qwen2.5-VL-72B-Instruct', label: 'Qwen/Qwen2.5-VL-72B-Instruct（支持拍照批改）' },
    { id: 'deepseek-ai/DeepSeek-V3', label: 'deepseek-ai/DeepSeek-V3' },
  ],
};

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
  const [changes,setChanges] = useState<KeyChanges>({});
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [detectedModels, setDetectedModels] = useState<string[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);

  const handleSelectProvider = (provider: AIProvider) => {
    setError('');
    setDetectError(null);
    setDraft((d) => switchProviderProfile(d, provider));
  };

  const handleDetectGeminiModels = async () => {
    setDetectError(null);
    setIsDetecting(true);
    try {
      const models = await fetchAvailableGeminiModels();
      setDetectedModels(models.slice(0, 6));
      if (models.length > 0) {
        setDraft((d) => d.provider === 'gemini' ? { ...d, model: models[0] } : d);
      } else {
        setDetectError('未找到可用文本生成模型，请检查密钥权限。');
      }
    } catch (err) {
      setDetectError(err instanceof Error ? err.message : '检测失败');
    } finally {
      setIsDetecting(false);
    }
  };

  const selected = draft.provider;
  const pending = selected === 'local' ? undefined : changes[selected];
  const saved = draft.configured.includes(selected);
  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      if (selected !== 'local' && pending !== null) {
        if (!saved && !pending) throw new Error('请先填写密钥，或选择离线练习。');
        if (!validModelName(selected,draft.model)) throw new Error('请检查模型名称。');
      }
      const payload = Object.fromEntries(Object.entries(changes).filter(([,v])=>v !== ''));
      const configured = Object.keys(payload).length
        ? desktop ? (await updateSession('keys',payload))!.configured : await (await import('../services/webModels')).saveWebKeys(payload)
        : draft.configured;
      const next = {...draft,configured};
      onSave(configured.some(id=>id===selected) ? next : switchProviderProfile(next,'local'));
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : '保存失败，请重试');
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45">
      <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-xl bg-white dark:bg-[#141519] border border-zinc-200 dark:border-zinc-800">
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 sticky top-0 bg-white dark:bg-[#141519] z-10">
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">设置</h2>
          <button
            type="button"
            disabled={saving} onClick={onClose}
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
                点评与出题模型
              </label>
            </div>
            <EngineSwitch expanded settings={draft} select={handleSelectProvider}/>
            <p className="text-xs leading-5 text-zinc-500 dark:text-zinc-400">
              {desktop ? '密钥按账号加密保存在这台 Mac。'
                : selected === 'local' ? '离线练习无需密钥。切换到国内模型即可使用本机账号直连。'
                : directCnProviders.has(selected) ? '中国大陆浏览器直连官方接口，无需 VPN；密钥加密保存在当前浏览器。'
                : 'Gemini / OpenAI 网页端需开启云同步。密钥加密保存在当前浏览器，请求时经同步节点转发给所选服务商。'}
            </p>
            {selected !== 'local' && (
              <div className="space-y-3 pt-2">
                {(selected === 'deepseek' || selected === 'qwen' || selected === 'siliconflow') && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-zinc-400">{providerNames[selected]} 快捷模型</span>
                    {presets[selected].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() =>
                          setDraft((d) => ({
                            ...d,
                            model: m.id,
                          }))
                        }
                        className={`max-w-full wrap-anywhere px-2.5 py-1 rounded-md border transition-colors cursor-pointer ${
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
                    {providerNames[selected]} API Key
                  </label>
                  <input key={selected} type="password" autoComplete="off" spellCheck={false}
                    aria-label={providerNames[selected]+' API Key'} value={pending ?? ''} disabled={saving || pending === null}
                    onChange={e => setChanges({...changes,[selected]:e.target.value.trim()})}
                    placeholder={pending === null ? '保存后移除' : saved ? '已保存 · 留空保持不变' : '粘贴新密钥'}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"/>
                  {saved && <button type="button" disabled={saving} className="text-xs text-rose-600 dark:text-rose-400 mt-2 cursor-pointer"
                    onClick={()=>setChanges({...changes,[selected]:pending===null ? '' : null})}>
                    {pending === null ? '撤销移除' : '移除此设备上的密钥'}
                  </button>}
                  {!pending && (!saved || pending === null) && <p className="mt-2 text-xs">请填写密钥后保存。</p>}
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400">
                      模型名称
                    </label>
                    {draft.provider === 'gemini' && (
                      <button
                        type="button"
                        onClick={handleDetectGeminiModels}
                        disabled={isDetecting || !saved || !!pending || pending === null}
                        title="先保存密钥，再检测模型"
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
                    placeholder={DEFAULT_PROVIDER_PROFILES[selected].model}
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

          {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
          <button
            type="button"
            disabled={saving || isDetecting}
            onClick={handleSave}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 transition-opacity cursor-pointer"
          >
            <Save className="w-4 h-4" strokeWidth={1.75} />
            {saving ? '保存中…' : '保存设置'}
          </button>
          <AccountMove/>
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
