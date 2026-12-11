import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Trash2, Languages, AlertCircle } from 'lucide-react';
import {
  VoiceInputController,
  isSpeechRecognitionSupported,
} from '../services/speech';

interface VoiceRecorderProps {
  value: string;
  onChange: (text: string) => void;
  onSubmit: () => void;
  onListeningChange?: (listening: boolean) => void;
  lang: 'zh-CN' | 'en-US';
  onLangChange: (lang: 'zh-CN' | 'en-US') => void;
  disabled?: boolean;
  placeholder?: string;
  submitLabel?: string;
}

export const VoiceRecorder: React.FC<VoiceRecorderProps> = ({
  value,
  onChange,
  onSubmit,
  onListeningChange,
  lang,
  onLangChange,
  disabled = false,
  placeholder = '点上方大麦克风直接开口给猫猫讲题，也可以在这里随时打字修改或补充…',
  submitLabel = '讲完了，请猫猫点评',
}) => {
  const [isListening, setIsListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [volume, setVolume] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  const controllerRef = useRef<VoiceInputController | null>(null);
  const latestValueRef = useRef(value);

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  const speechSupported = isSpeechRecognitionSupported();

  useEffect(() => {
    const controller = new VoiceInputController({
      onFinalTranscript: (chunk) => {
        const current = latestValueRef.current;
        const sep = current && !current.endsWith(' ') && !current.endsWith('\n') ? '' : '';
        onChange(current + sep + chunk);
      },
      onInterimTranscript: (interim) => {
        setInterimText(interim);
      },
      onVolumeChange: (level) => {
        setVolume(level);
      },
      onError: (msg) => {
        setErrorMsg(msg);
      },
      onStateChange: (listening) => {
        setIsListening(listening);
        if (!listening) {
          setElapsedSec(0);
        }
        onListeningChange?.(listening);
      },
    });
    controllerRef.current = controller;
    return () => {
      controller.stop();
    };
  }, [onChange, onListeningChange]);

  useEffect(() => {
    if (!isListening) {
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isListening]);

  const toggleRecording = () => {
    setErrorMsg(null);
    if (isListening) {
      controllerRef.current?.stop();
    } else {
      controllerRef.current?.start(lang);
    }
  };

  const handleSubmit = () => {
    if (isListening) {
      controllerRef.current?.stop();
    }
    onSubmit();
  };

  const formatSec = (s: number) => {
    const mm = String(Math.floor(s / 60)).padStart(2, '0');
    const ss = String(s % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  const bars = [0.35, 0.7, 1.0, 0.85, 0.55, 0.9, 0.45];

  return (
    <div className="rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shadow-sm overflow-hidden">
      {/* Voice Studio Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-5 py-4 bg-gradient-to-r from-amber-50/80 via-orange-50/50 to-amber-50/80 dark:from-stone-800/80 dark:via-stone-800/50 dark:to-stone-800/80 border-b border-stone-200/70 dark:border-stone-700">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={toggleRecording}
            disabled={disabled}
            className={`relative flex items-center justify-center w-14 h-14 rounded-full font-medium transition-all shadow-md cursor-pointer focus:outline-none focus:ring-4 ${
              isListening
                ? 'bg-rose-500 hover:bg-rose-600 text-white focus:ring-rose-200 scale-105'
                : 'bg-orange-500 hover:bg-orange-600 text-white focus:ring-orange-200 hover:scale-105'
            } disabled:opacity-50 disabled:cursor-not-allowed`}
            aria-label={isListening ? '停止语音讲题' : '开始语音讲题'}
          >
            {isListening && (
              <span className="absolute inset-0 rounded-full bg-rose-400/50 animate-pulse-ring" />
            )}
            {isListening ? <MicOff className="w-6 h-6 relative z-10" /> : <Mic className="w-6 h-6 relative z-10" />}
          </button>

          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-stone-800 dark:text-stone-100">
                {isListening ? '猫猫正在认真听你讲题…' : '点击麦克风，直接开口讲题'}
              </span>
              {isListening && (
                <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300">
                  {formatSec(elapsedSec)}
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
              {speechSupported
                ? isListening
                  ? '说完可以点红色按钮暂停，或直接点右下角提交'
                  : '支持连续口语转文字，就像给朋友讲题一样自然'
                : '当前浏览器不支持内置语音识别，请直接下方输入或换用 Chrome / Safari'}
            </p>
          </div>
        </div>

        {/* Live Waveform & Language Toggle */}
        <div className="flex items-center gap-3">
          {isListening && (
            <div className="flex items-center gap-1 h-8 px-2" aria-hidden="true">
              {bars.map((mult, idx) => {
                const height = Math.max(6, Math.min(28, Math.round((0.18 + volume * mult) * 28)));
                return (
                  <span
                    key={idx}
                    className="w-1 rounded-full bg-orange-500 transition-all duration-75"
                    style={{ height: `${height}px` }}
                  />
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => onLangChange(lang === 'zh-CN' ? 'en-US' : 'zh-CN')}
            disabled={isListening}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-stone-200 dark:border-stone-600 bg-white dark:bg-stone-800 text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-700 disabled:opacity-50 cursor-pointer"
            title="切换语音识别语言"
          >
            <Languages className="w-3.5 h-3.5" />
            {lang === 'zh-CN' ? '中文' : 'EN'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 text-xs border-b border-amber-200/70 dark:border-amber-900">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Editable Transcript Area */}
      <div className="p-4">
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          rows={4}
          placeholder={placeholder}
          className="w-full resize-y bg-transparent text-stone-800 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 text-sm sm:text-base leading-relaxed focus:outline-none"
        />
        {interimText && (
          <div className="mt-1 px-2.5 py-1.5 rounded-lg bg-orange-50 dark:bg-orange-950/30 text-orange-700 dark:text-orange-300 text-sm italic">
            正在识别：{interimText}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-between px-4 py-3 bg-stone-50/80 dark:bg-stone-800/50 border-t border-stone-100 dark:border-stone-800">
        <div className="flex items-center gap-3 text-xs text-stone-500 dark:text-stone-400">
          <span>已输入 {value.trim().length} 字</span>
          {value.trim().length > 0 && (
            <button
              type="button"
              onClick={() => onChange('')}
              disabled={disabled}
              className="inline-flex items-center gap-1 text-stone-400 hover:text-rose-500 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              清空
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleSubmit}
          disabled={disabled || !value.trim()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-stone-900 dark:bg-orange-500 hover:bg-stone-800 dark:hover:bg-orange-600 text-white shadow-sm transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <Send className="w-4 h-4" />
          {submitLabel}
        </button>
      </div>
    </div>
  );
};
