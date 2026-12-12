import { DEFAULT_DECKS } from '../data/defaultDecks';
import type { AppSettings, Deck, MistakeItem, Question, RoundReport } from '../types';

const KEYS = {
  DECKS: 'meowteach_decks_v1',
  DISMISSED_BUILTINS: 'meowteach_dismissed_builtins_v1',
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

function isOwnerAccountId(accountId?: string): boolean {
  return !accountId || accountId.trim().toLowerCase() === 'margarinel';
}

function loadDismissedBuiltIns(accountId?: string): Set<string> {
  if (typeof localStorage === 'undefined') return new Set();
  const arr = safeParse<string[]>(
    localStorage.getItem(scopedKey(KEYS.DISMISSED_BUILTINS, accountId)),
    []
  );
  return new Set(Array.isArray(arr) ? arr : []);
}

export function markBuiltInDeckDismissed(deckId: string, accountId?: string): void {
  if (typeof localStorage === 'undefined') return;
  const dismissed = loadDismissedBuiltIns(accountId);
  dismissed.add(deckId);
  localStorage.setItem(
    scopedKey(KEYS.DISMISSED_BUILTINS, accountId),
    JSON.stringify(Array.from(dismissed))
  );
}

/**
 * Loads decks scoped strictly to the given account.
 * - For `MargarineL`, migrates any pre-existing legacy decks and automatically
 *   syncs newly added built-in course decks from `decks/*.json` unless dismissed.
 * - Every other newly registered account starts with 0 decks (empty array).
 */
export function loadDecks(accountId?: string): Deck[] {
  if (typeof localStorage === 'undefined') return [];
  const key = scopedKey(KEYS.DECKS, accountId);
  const rawScoped = localStorage.getItem(key);

  if (rawScoped !== null) {
    const saved = safeParse<Deck[]>(rawScoped, []);
    const cleaned = saved.filter((deck) => !REMOVED_LEGACY_DECK_IDS.has(deck.id));
    if (!isOwnerAccountId(accountId)) {
      return cleaned;
    }
    if (cleaned.length > 0) {
      const dismissed = loadDismissedBuiltIns(accountId);
      const existingIds = new Set(cleaned.map((d) => d.id));
      const newBuiltIns = DEFAULT_DECKS.filter(
        (d) => !existingIds.has(d.id) && !dismissed.has(d.id)
      );
      if (newBuiltIns.length > 0) {
        const merged = [...newBuiltIns, ...cleaned];
        localStorage.setItem(key, JSON.stringify(merged));
        return merged;
      }
      return cleaned;
    }
  }

  if (isOwnerAccountId(accountId)) {
    const legacy = safeParse<Deck[] | null>(localStorage.getItem(KEYS.DECKS), null);
    const builtInMap = new Map(DEFAULT_DECKS.map((d) => [d.id, d]));

    let restored: Deck[] = [];
    if (legacy && Array.isArray(legacy) && legacy.length > 0) {
      const synced = legacy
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
      const syncedIds = new Set(synced.map((d) => d.id));
      const missingBuiltIns = DEFAULT_DECKS.filter((d) => !syncedIds.has(d.id));
      restored = [...missingBuiltIns, ...synced];
    } else {
      restored = [...DEFAULT_DECKS];
    }

    localStorage.setItem(key, JSON.stringify(restored));
    return restored;
  }

  return [];
}

export function saveDecks(decks: Deck[], accountId?: string): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(scopedKey(KEYS.DECKS, accountId), JSON.stringify(decks));
}

export function loadReports(accountId?: string): RoundReport[] {
  if (typeof localStorage === 'undefined') return [];
  const key = scopedKey(KEYS.REPORTS, accountId);
  const rawScoped = localStorage.getItem(key);
  if (rawScoped !== null) {
    const saved = safeParse<RoundReport[]>(rawScoped, []);
    return saved.sort((a, b) => b.completedAt - a.completedAt);
  }
  if (isOwnerAccountId(accountId)) {
    const legacy = safeParse<RoundReport[]>(localStorage.getItem(KEYS.REPORTS), []);
    if (legacy.length > 0) {
      localStorage.setItem(key, JSON.stringify(legacy));
    }
    return legacy.sort((a, b) => b.completedAt - a.completedAt);
  }
  return [];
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
  const isOwnerAccount = isOwnerAccountId(accountId);

  // Pull legacy pre-auth settings (e.g. previously saved Google Gemini API key) for owner account
  const legacySaved = isOwnerAccount
    ? safeParse<Partial<AppSettings>>(localStorage.getItem(KEYS.SETTINGS), {})
    : {};

  const legacyProfiles = { ...(legacySaved.profiles ?? {}) };
  if (legacySaved.provider && legacySaved.provider !== 'local' && legacySaved.apiKey?.trim()) {
    const existingLegacy = legacyProfiles[legacySaved.provider];
    if (!existingLegacy?.apiKey?.trim()) {
      legacyProfiles[legacySaved.provider] = {
        apiKey: legacySaved.apiKey.trim(),
        baseUrl: legacySaved.baseUrl ?? DEFAULT_PROVIDER_PROFILES[legacySaved.provider].baseUrl,
        model: legacySaved.model ?? DEFAULT_PROVIDER_PROFILES[legacySaved.provider].model,
      };
    }
  }

  const baseProfiles = {
    ...DEFAULT_PROVIDER_PROFILES,
    deepseek: {
      ...DEFAULT_PROVIDER_PROFILES.deepseek,
      apiKey: isOwnerAccount ? ENV_DEEPSEEK_KEY : '',
    },
  };

  const mergedProfiles = {
    ...baseProfiles,
    ...legacyProfiles,
    ...(saved.profiles ?? {}),
  };

  // Preserve legacy Gemini key if scoped profile has empty Gemini key
  if (
    isOwnerAccount &&
    !mergedProfiles.gemini?.apiKey?.trim() &&
    legacyProfiles.gemini?.apiKey?.trim()
  ) {
    mergedProfiles.gemini = {
      ...baseProfiles.gemini,
      ...legacyProfiles.gemini,
    };
  }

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
    isOwnerAccount && ENV_DEEPSEEK_KEY
      ? 'deepseek'
      : isOwnerAccount && mergedProfiles.gemini?.apiKey?.trim()
        ? 'gemini'
        : 'local';

  const nextSettings: AppSettings = {
    ...DEFAULT_SETTINGS,
    ...legacySaved,
    provider: saved.provider ?? legacySaved.provider ?? fallbackProvider,
    apiKey: isOwnerAccount ? ENV_DEEPSEEK_KEY : '',
    ...saved,
    profiles: mergedProfiles,
  };
  if (nextSettings.provider !== 'local') {
    const prof = mergedProfiles[nextSettings.provider];
    if (!nextSettings.apiKey?.trim() && prof?.apiKey) {
      nextSettings.apiKey = prof.apiKey;
    }
    if (nextSettings.provider === 'deepseek' && nextSettings.model === 'deepseek-chat') {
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
  const key = scopedKey(KEYS.MISTAKES, accountId);
  const rawScoped = localStorage.getItem(key);
  if (rawScoped !== null) {
    return safeParse<MistakeItem[]>(rawScoped, []);
  }
  if (isOwnerAccountId(accountId)) {
    const legacy = safeParse<MistakeItem[]>(localStorage.getItem(KEYS.MISTAKES), []);
    if (legacy.length > 0) {
      localStorage.setItem(key, JSON.stringify(legacy));
    }
    return legacy;
  }
  return [];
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
