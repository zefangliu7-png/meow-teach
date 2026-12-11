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
  placeholder = '点击麦克风直接口述讲解，或在此输入你的解题思路…',
  submitLabel = '提交讲解',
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
        onChange(current + chunk);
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
    if (!isListening) return;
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
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40 overflow-hidden">
      {/* Voice Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/60">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={toggleRecording}
            disabled={disabled}
            className={`relative flex items-center justify-center w-10 h-10 rounded-full transition-colors cursor-pointer focus:outline-none ${
              isListening
                ? 'bg-rose-600 hover:bg-rose-700 text-white'
                : 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90'
            } disabled:opacity-40 disabled:cursor-not-allowed`}
            aria-label={isListening ? '停止录音' : '开始语音讲解'}
          >
            {isListening && (
              <span className="absolute inset-0 rounded-full bg-rose-500/40 animate-pulse-ring" />
            )}
            {isListening ? (
              <MicOff className="w-4 h-4 relative z-10" strokeWidth={1.75} />
            ) : (
              <Mic className="w-4 h-4 relative z-10" strokeWidth={1.75} />
            )}
          </button>

          <div>
            <div className="flex items-center gap-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
              <span>{isListening ? '正在录音…' : '语音讲解'}</span>
              {isListening && (
                <span className="text-xs font-mono text-rose-600 dark:text-rose-400 tabular-nums">
                  {formatSec(elapsedSec)}
                </span>
              )}
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {speechSupported
                ? isListening
                  ? '讲完点击停止，或直接点击提交'
                  : '支持连续口语转文字，也可直接在下方编辑'
                : '当前环境不支持语音转文字，请直接输入文本'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {isListening && (
            <div className="flex items-center gap-1 h-6 px-1" aria-hidden="true">
              {bars.map((mult, idx) => {
                const height = Math.max(4, Math.min(22, Math.round((0.18 + volume * mult) * 22)));
                return (
                  <span
                    key={idx}
                    className="w-0.5 rounded-full bg-rose-600 dark:bg-rose-400 transition-all duration-75"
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
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 disabled:opacity-50 cursor-pointer"
            title="切换语音识别语言"
          >
            <Languages className="w-3.5 h-3.5" strokeWidth={1.75} />
            {lang === 'zh-CN' ? '中文' : 'EN'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 px-4 py-2.5 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 text-xs border-b border-rose-200 dark:border-rose-900">
          <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Transcript Input */}
      <div className="p-4">
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          rows={4}
          placeholder={placeholder}
          className="w-full resize-y bg-transparent text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 text-sm leading-relaxed focus:outline-none"
        />
        {interimText && (
          <div className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400 italic">
            识别中：{interimText}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex items-center justify-between px-4 py-2.5 border-t border-zinc-100 dark:border-zinc-800/80">
        <div className="flex items-center gap-3 text-xs text-zinc-400 dark:text-zinc-500 tabular-nums">
          <span>{value.trim().length} 字</span>
          {value.trim().length > 0 && (
            <button
              type="button"
              onClick={() => onChange('')}
              disabled={disabled}
              className="inline-flex items-center gap-1 text-zinc-400 hover:text-rose-600 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              清空
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleSubmit}
          disabled={disabled || !value.trim()}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs sm:text-sm font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:opacity-90 disabled:opacity-35 disabled:cursor-not-allowed transition-opacity cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
          {submitLabel}
        </button>
      </div>
    </div>
  );
};
