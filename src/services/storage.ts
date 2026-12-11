import { DEFAULT_DECKS } from '../data/defaultDecks';
import type { AppSettings, Deck, MistakeItem, Question, RoundReport } from '../types';

const KEYS = {
  DECKS: 'meowteach_decks_v1',
  REPORTS: 'meowteach_reports_v1',
  SETTINGS: 'meowteach_settings_v1',
  MISTAKES: 'meowteach_mistakes_v1',
  STUDY_TOTAL_SEC: 'meowteach_study_total_sec_v1',
} as const;

const ENV_DEEPSEEK_KEY =
  (typeof import.meta !== 'undefined' &&
    (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      ?.VITE_DEEPSEEK_API_KEY?.trim()) ||
  '';

export const DEFAULT_PROVIDER_PROFILES: Record<
  'gemini' | 'deepseek' | 'openai',
  { apiKey: string; baseUrl: string; model: string }
> = {
  gemini: { apiKey: '', baseUrl: '', model: 'gemini-flash-latest' },
  deepseek: {
    apiKey: ENV_DEEPSEEK_KEY,
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-flash',
  },
  openai: { apiKey: '', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
};

export const DEFAULT_SETTINGS: AppSettings = {
  provider: ENV_DEEPSEEK_KEY ? 'deepseek' : 'local',
  apiKey: ENV_DEEPSEEK_KEY,
  baseUrl: 'https://api.deepseek.com/v1',
  model: 'deepseek-flash',
  profiles: { ...DEFAULT_PROVIDER_PROFILES },
  strictness: 'standard',
  speechLang: 'zh-CN',
  autoSpeakFeedback: false,
  speechRate: 1.05,
  theme: 'light',
  questionsPerRound: 3,
};

function safeParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const REMOVED_LEGACY_DECK_IDS = new Set(['deck-mechanics', 'deck-cs', 'deck-math']);

export function loadDecks(): Deck[] {
  if (typeof localStorage === 'undefined') return DEFAULT_DECKS;
  const saved = safeParse<Deck[] | null>(localStorage.getItem(KEYS.DECKS), null);
  if (!saved || saved.length === 0) {
    return DEFAULT_DECKS;
  }
  const builtInMap = new Map(DEFAULT_DECKS.map((d) => [d.id, d]));

  // Remove legacy preset demo decks and sync updated local-folder decks while preserving AI-generated questions
  const syncedSaved = saved
    .filter((deck) => !REMOVED_LEGACY_DECK_IDS.has(deck.id))
    .map((deck) => {
      const latestBuiltIn = builtInMap.get(deck.id);
      if (!latestBuiltIn) return deck;
      const latestIds = new Set(latestBuiltIn.questions.map((q) => q.id));
      const userGenerated = deck.questions.filter(
        (q) => q.id.startsWith('ai-calc-') && !latestIds.has(q.id)
      );
      return {
        ...latestBuiltIn,
        questions: [...userGenerated, ...latestBuiltIn.questions],
      };
    });

  // Ensure any new local-folder decks are merged at the front
  const savedIds = new Set(syncedSaved.map((d) => d.id));
  const missingBuiltIns = DEFAULT_DECKS.filter((d) => !savedIds.has(d.id));
  return [...missingBuiltIns, ...syncedSaved];
}

export function saveDecks(decks: Deck[]): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(KEYS.DECKS, JSON.stringify(decks));
}

export function loadReports(): RoundReport[] {
  if (typeof localStorage === 'undefined') return [];
  const saved = safeParse<RoundReport[]>(localStorage.getItem(KEYS.REPORTS), []);
  return saved.sort((a, b) => b.completedAt - a.completedAt);
}

export function saveReport(report: RoundReport): RoundReport[] {
  const existing = loadReports().filter((r) => r.id !== report.id);
  const updated = [report, ...existing].slice(0, 100);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(KEYS.REPORTS, JSON.stringify(updated));
  }
  return updated;
}

export function deleteReport(reportId: string): RoundReport[] {
  const updated = loadReports().filter((r) => r.id !== reportId);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(KEYS.REPORTS, JSON.stringify(updated));
  }
  return updated;
}

export function loadSettings(): AppSettings {
  if (typeof localStorage === 'undefined') return DEFAULT_SETTINGS;
  const saved = safeParse<Partial<AppSettings>>(localStorage.getItem(KEYS.SETTINGS), {});
  const mergedProfiles = {
    ...DEFAULT_PROVIDER_PROFILES,
    ...(saved.profiles ?? {}),
  };
  // Migrate active provider's key/model into its profile if missing
  if (saved.provider && saved.provider !== 'local' && saved.apiKey) {
    const existing = mergedProfiles[saved.provider];
    if (!existing?.apiKey) {
      mergedProfiles[saved.provider] = {
        apiKey: saved.apiKey,
        baseUrl: saved.baseUrl ?? DEFAULT_PROVIDER_PROFILES[saved.provider].baseUrl,
        model: saved.model ?? DEFAULT_PROVIDER_PROFILES[saved.provider].model,
      };
    }
  }
  // Auto-fill local .env.local DeepSeek API key and upgrade legacy deepseek-chat default to deepseek-flash (V4.1-Flash)
  if (ENV_DEEPSEEK_KEY && !mergedProfiles.deepseek?.apiKey?.trim()) {
    mergedProfiles.deepseek = {
      ...DEFAULT_PROVIDER_PROFILES.deepseek,
      ...(mergedProfiles.deepseek ?? {}),
      apiKey: ENV_DEEPSEEK_KEY,
    };
  }
  if (mergedProfiles.deepseek?.model === 'deepseek-chat') {
    mergedProfiles.deepseek = { ...mergedProfiles.deepseek, model: 'deepseek-flash' };
  }

  const nextSettings: AppSettings = { ...DEFAULT_SETTINGS, ...saved, profiles: mergedProfiles };
  if (nextSettings.provider === 'deepseek') {
    if (!nextSettings.apiKey?.trim() && mergedProfiles.deepseek?.apiKey) {
      nextSettings.apiKey = mergedProfiles.deepseek.apiKey;
    }
    if (nextSettings.model === 'deepseek-chat') {
      nextSettings.model = 'deepseek-flash';
    }
  }
  return nextSettings;
}

export function saveSettings(settings: AppSettings): void {
  if (typeof localStorage === 'undefined') return;
  const nextProfiles = {
    ...DEFAULT_PROVIDER_PROFILES,
    ...(settings.profiles ?? {}),
  };
  if (settings.provider !== 'local') {
    nextProfiles[settings.provider] = {
      apiKey: settings.apiKey,
      baseUrl: settings.baseUrl,
      model: settings.model,
    };
  }
  localStorage.setItem(
    KEYS.SETTINGS,
    JSON.stringify({ ...settings, profiles: nextProfiles })
  );
}

/**
 * Switches active AI provider while preserving each provider's independent API key,
 * baseUrl, and model in settings.profiles.
 */
export function switchProviderProfile(
  settings: AppSettings,
  targetProvider: AppSettings['provider']
): AppSettings {
  const nextProfiles = {
    ...DEFAULT_PROVIDER_PROFILES,
    ...(settings.profiles ?? {}),
  };
  if (settings.provider !== 'local') {
    nextProfiles[settings.provider] = {
      apiKey: settings.apiKey,
      baseUrl: settings.baseUrl,
      model: settings.model,
    };
  }
  if (targetProvider === 'local') {
    return { ...settings, provider: 'local', profiles: nextProfiles };
  }
  const targetProfile = nextProfiles[targetProvider] ?? DEFAULT_PROVIDER_PROFILES[targetProvider];
  return {
    ...settings,
    provider: targetProvider,
    apiKey: targetProfile.apiKey ?? '',
    baseUrl: targetProfile.baseUrl ?? DEFAULT_PROVIDER_PROFILES[targetProvider].baseUrl,
    model: targetProfile.model || DEFAULT_PROVIDER_PROFILES[targetProvider].model,
    profiles: nextProfiles,
  };
}

export function loadTotalStudySec(): number {
  if (typeof localStorage === 'undefined') return 0;
  const raw = localStorage.getItem(KEYS.STUDY_TOTAL_SEC);
  const parsed = raw ? Number(raw) : 0;
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

export function addStudySessionSec(sessionSec: number): number {
  const safeAdd = Math.max(0, Math.floor(sessionSec));
  const nextTotal = loadTotalStudySec() + safeAdd;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(KEYS.STUDY_TOTAL_SEC, String(nextTotal));
  }
  return nextTotal;
}

export function loadMistakes(): MistakeItem[] {
  if (typeof localStorage === 'undefined') return [];
  return safeParse<MistakeItem[]>(localStorage.getItem(KEYS.MISTAKES), []);
}

export function addMistake(deck: Deck, question: Question): MistakeItem[] {
  const existing = loadMistakes().filter((m) => m.questionId !== question.id);
  const item: MistakeItem = {
    questionId: question.id,
    deckId: deck.id,
    deckTitle: deck.title,
    question,
    addedAt: Date.now(),
  };
  const updated = [item, ...existing];
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(KEYS.MISTAKES, JSON.stringify(updated));
  }
  return updated;
}

export function removeMistake(questionId: string): MistakeItem[] {
  const updated = loadMistakes().filter((m) => m.questionId !== questionId);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(KEYS.MISTAKES, JSON.stringify(updated));
  }
  return updated;
}

export function getMasteryByQuestion(reports: RoundReport[]): Record<string, number> {
  const map: Record<string, number> = {};
  // Reports are newest-first; keep the most recent score for each question
  for (let i = reports.length - 1; i >= 0; i--) {
    for (const attempt of reports[i].attempts) {
      map[attempt.questionId] = attempt.finalFeedback.score;
    }
  }
  return map;
}
