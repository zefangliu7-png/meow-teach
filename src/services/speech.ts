/**
 * Speech Recognition (Web Speech API) + Audio Level Meter + Text-to-Speech (SpeechSynthesis)
 */

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: {
        transcript: string;
      };
    };
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export interface VoiceSessionCallbacks {
  onFinalTranscript: (text: string) => void;
  onInterimTranscript: (text: string) => void;
  onVolumeChange: (level: number) => void; // 0 - 1
  onError: (friendlyMessage: string) => void;
  onStateChange: (listening: boolean) => void;
}

export class VoiceInputController {
  private recognition: SpeechRecognitionLike | null = null;
  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private rafId: number | null = null;
  private shouldKeepListening = false;
  private callbacks: VoiceSessionCallbacks;

  constructor(callbacks: VoiceSessionCallbacks) {
    this.callbacks = callbacks;
  }

  async start(lang: 'zh-CN' | 'en-US' = 'zh-CN'): Promise<void> {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      this.callbacks.onError('当前浏览器暂不支持内置语音识别，请使用 Chrome / Edge / Safari，或直接打字输入。');
      return;
    }

    this.shouldKeepListening = true;

    // Start microphone analyser for live visual waveform (best-effort)
    this.startVolumeMeter().catch(() => {
      // Ignore if mic permission is handled solely by SpeechRecognition
    });

    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = lang;

    recognition.onresult = (event) => {
      let interim = '';
      let finalChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const transcript = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalChunk += transcript;
        } else {
          interim += transcript;
        }
      }
      if (finalChunk) {
        this.callbacks.onFinalTranscript(finalChunk);
      }
      this.callbacks.onInterimTranscript(interim);
    };

    recognition.onerror = (event) => {
      const code = event.error;
      if (code === 'no-speech') {
        return; // Normal pause in speech
      }
      if (code === 'not-allowed' || code === 'service-not-allowed') {
        this.shouldKeepListening = false;
        this.callbacks.onError('麦克风权限被拒绝，请在浏览器地址栏允许麦克风访问后重试。');
        this.stop();
        return;
      }
      if (code === 'network') {
        this.callbacks.onError('语音识别服务连接失败（Chrome 内置语音需访问境外服务）。中国大陆直连建议改用 Safari / Edge、系统输入法语音听写，或直接拍照上传解答过程。');
      } else if (code !== 'aborted') {
        this.callbacks.onError(`语音识别遇到小问题（${code}），可以重新点击麦克风或直接打字补充。`);
      }
    };

    recognition.onend = () => {
      if (this.shouldKeepListening) {
        // Automatically restart continuous recognition if browser timed out during a pause
        try {
          recognition.start();
          return;
        } catch {
          // Fall through to stop
        }
      }
      this.cleanupAudio();
      this.callbacks.onInterimTranscript('');
      this.callbacks.onStateChange(false);
    };

    this.recognition = recognition;
    try {
      recognition.start();
      this.callbacks.onStateChange(true);
    } catch {
      this.shouldKeepListening = false;
      this.cleanupAudio();
      this.callbacks.onError('无法启动语音识别，请稍后重试。');
      this.callbacks.onStateChange(false);
    }
  }

  stop(): void {
    this.shouldKeepListening = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }
    this.cleanupAudio();
    this.callbacks.onInterimTranscript('');
    this.callbacks.onVolumeChange(0);
    this.callbacks.onStateChange(false);
  }

  private async startVolumeMeter(): Promise<void> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.mediaStream = stream;

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.audioContext = ctx;
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);

    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      if (!this.shouldKeepListening) return;
      analyser.getByteTimeDomainData(data);
      let sumSquares = 0;
      for (let i = 0; i < data.length; i++) {
        const normalized = (data[i] - 128) / 128;
        sumSquares += normalized * normalized;
      }
      const rms = Math.sqrt(sumSquares / data.length);
      this.callbacks.onVolumeChange(Math.min(1, rms * 4.5));
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private cleanupAudio(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
  }
}

export function speakText(text: string, lang: 'zh-CN' | 'en-US' = 'zh-CN', rate = 1.05): void {
  if (!isSpeechSynthesisSupported() || !text.trim()) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  utterance.rate = Math.max(0.7, Math.min(1.5, rate));
  utterance.pitch = 1.05;
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  window.speechSynthesis.cancel();
}
