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

function scopedKey(baseKey: string, accountId?: string): string {
  const id = accountId?.trim().toLowerCase();
  return id ? `meowteach_u_${encodeURIComponent(id)}_${baseKey}` : baseKey;
}

/**
 * Loads decks scoped strictly to the given account.
 * New accounts intentionally start with 0 decks (empty array).
 */
export function loadDecks(accountId?: string): Deck[] {
  if (typeof localStorage === 'undefined') return [];
  const key = scopedKey(KEYS.DECKS, accountId);
  const saved = safeParse<Deck[] | null>(localStorage.getItem(key), null);
  if (!saved || !Array.isArray(saved)) {
    return [];
  }
  return saved.filter((deck) => !REMOVED_LEGACY_DECK_IDS.has(deck.id));
}

export function saveDecks(decks: Deck[], accountId?: string): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(scopedKey(KEYS.DECKS, accountId), JSON.stringify(decks));
}

export function loadReports(accountId?: string): RoundReport[] {
  if (typeof localStorage === 'undefined') return [];
  const saved = safeParse<RoundReport[]>(
    localStorage.getItem(scopedKey(KEYS.REPORTS, accountId)),
    []
  );
  return saved.sort((a, b) => b.completedAt - a.completedAt);
}

export function saveReport(report: RoundReport, accountId?: string): RoundReport[] {
  const existing = loadReports(accountId).filter((r) => r.id !== report.id);
  const updated = [report, ...existing].slice(0, 100);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(scopedKey(KEYS.REPORTS, accountId), JSON.stringify(updated));
  }
  return updated;
}

export function deleteReport(reportId: string, accountId?: string): RoundReport[] {
  const updated = loadReports(accountId).filter((r) => r.id !== reportId);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(scopedKey(KEYS.REPORTS, accountId), JSON.stringify(updated));
  }
  return updated;
}

export function loadSettings(accountId?: string): AppSettings {
  if (typeof localStorage === 'undefined') return DEFAULT_SETTINGS;
  const key = scopedKey(KEYS.SETTINGS, accountId);
  const saved = safeParse<Partial<AppSettings>>(localStorage.getItem(key), {});
  const isOwnerAccount = !accountId || accountId.trim().toLowerCase() === 'margarinel';
  const baseProfiles = {
    ...DEFAULT_PROVIDER_PROFILES,
    deepseek: {
      ...DEFAULT_PROVIDER_PROFILES.deepseek,
      apiKey: isOwnerAccount ? ENV_DEEPSEEK_KEY : '',
    },
  };
  const mergedProfiles = {
    ...baseProfiles,
    ...(saved.profiles ?? {}),
  };
  // Migrate active provider's key/model into its profile if missing
  if (saved.provider && saved.provider !== 'local' && saved.apiKey) {
    const existing = mergedProfiles[saved.provider];
    if (!existing?.apiKey) {
      mergedProfiles[saved.provider] = {
        apiKey: saved.apiKey,
        baseUrl: saved.baseUrl ?? baseProfiles[saved.provider].baseUrl,
        model: saved.model ?? baseProfiles[saved.provider].model,
      };
    }
  }
  // Auto-fill local .env.local DeepSeek API key for owner account and upgrade legacy deepseek-chat default
  if (isOwnerAccount && ENV_DEEPSEEK_KEY && !mergedProfiles.deepseek?.apiKey?.trim()) {
    mergedProfiles.deepseek = {
      ...baseProfiles.deepseek,
      ...(mergedProfiles.deepseek ?? {}),
      apiKey: ENV_DEEPSEEK_KEY,
    };
  }
  if (mergedProfiles.deepseek?.model === 'deepseek-chat') {
    mergedProfiles.deepseek = { ...mergedProfiles.deepseek, model: 'deepseek-flash' };
  }

  const fallbackProvider: AppSettings['provider'] =
    isOwnerAccount && ENV_DEEPSEEK_KEY ? 'deepseek' : 'local';

  const nextSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    provider: fallbackProvider,
    apiKey: isOwnerAccount ? ENV_DEEPSEEK_KEY : '',
    ...saved,
    profiles: mergedProfiles,
  };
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

export function saveSettings(settings: AppSettings, accountId?: string): void {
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
    scopedKey(KEYS.SETTINGS, accountId),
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

export function loadTotalStudySec(accountId?: string): number {
  if (typeof localStorage === 'undefined') return 0;
  const raw = localStorage.getItem(scopedKey(KEYS.STUDY_TOTAL_SEC, accountId));
  const parsed = raw ? Number(raw) : 0;
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
}

export function addStudySessionSec(sessionSec: number, accountId?: string): number {
  const safeAdd = Math.max(0, Math.floor(sessionSec));
  const nextTotal = loadTotalStudySec(accountId) + safeAdd;
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(scopedKey(KEYS.STUDY_TOTAL_SEC, accountId), String(nextTotal));
  }
  return nextTotal;
}

export function loadMistakes(accountId?: string): MistakeItem[] {
  if (typeof localStorage === 'undefined') return [];
  return safeParse<MistakeItem[]>(
    localStorage.getItem(scopedKey(KEYS.MISTAKES, accountId)),
    []
  );
}

export function addMistake(deck: Deck, question: Question, accountId?: string): MistakeItem[] {
  const existing = loadMistakes(accountId).filter((m) => m.questionId !== question.id);
  const item: MistakeItem = {
    questionId: question.id,
    deckId: deck.id,
    deckTitle: deck.title,
    question,
    addedAt: Date.now(),
  };
  const updated = [item, ...existing];
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(scopedKey(KEYS.MISTAKES, accountId), JSON.stringify(updated));
  }
  return updated;
}

export function removeMistake(questionId: string, accountId?: string): MistakeItem[] {
  const updated = loadMistakes(accountId).filter((m) => m.questionId !== questionId);
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(scopedKey(KEYS.MISTAKES, accountId), JSON.stringify(updated));
  }
  return updated;
}

export function getOfficialSampleDecks(): Deck[] {
  return DEFAULT_DECKS;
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
