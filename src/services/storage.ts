import type { Collection } from './deckMerge';
import { account, desktop, engines, validModelName, type Online } from './gateway';
import { DEFAULT_DECKS } from '../data/defaultDecks';
import type { AppSettings, Deck, MistakeItem, Question, RoundReport } from '../types';

export const KEYS = {
  DECKS: 'meowteach_decks_v1',
  STAMPS: 'meowteach_deck_stamps_v1',
  DISMISSED_BUILTINS: 'meowteach_dismissed_builtins_v1',
  REPORTS: 'meowteach_reports_v1',
  SETTINGS: 'meowteach_settings_v1',
  MISTAKES: 'meowteach_mistakes_v1',
  STUDY_TOTAL_SEC: 'meowteach_study_total_sec_v1',
} as const;

export const DEFAULT_PROVIDER_PROFILES = {
  gemini: { model: 'gemini-flash-latest' },
  deepseek: { model: 'deepseek-flash' },
  qwen: { model: 'qwen-vl-max' },
  siliconflow: { model: 'Qwen/Qwen2.5-VL-72B-Instruct' },
  openai: { model: 'gpt-4o-mini' },
} satisfies Record<Online,{model:string}>;

export const DEFAULT_SETTINGS: AppSettings = {
  provider: 'local',
  configured: [],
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

export function scopedKey(baseKey: string, accountId?: string): string {
  const id = accountId?.trim().toLowerCase();
  return id ? `meowteach_u_${encodeURIComponent(id)}_${baseKey}` : baseKey;
}

function isOwnerAccountId(accountId?: string): boolean {
  return !accountId || accountId.trim().toLowerCase() === 'margarinel';
}

export function loadDismissedBuiltIns(accountId?: string): Set<string> {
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
    if (cleaned.length > 0 || loadDismissedBuiltIns(accountId).size > 0) {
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
  if (!accountId) {
    localStorage.setItem(KEYS.DECKS,JSON.stringify(decks));
    return;
  }
  const old = safeParse<Deck[]>(localStorage.getItem(scopedKey(KEYS.DECKS,accountId)),[]);
  const stamps = new Map(safeParse<[string,number][]>(localStorage.getItem(scopedKey(KEYS.STAMPS,accountId)),[]));
  const removed = loadDismissedBuiltIns(accountId);
  const before = new Set(old.map(d=>d.id));
  const after = new Set(decks.map(d=>d.id));
  for (const id of new Set([...before,...after])) {
    if (before.has(id) === after.has(id)) continue;
    stamps.set(id,Math.max(Date.now(),(stamps.get(id) ?? 0)+1));
    if (after.has(id)) removed.delete(id);
    else removed.add(id);
  }
  writeCollection(accountId,{decks,removed:[...removed],stamps:[...stamps]});
}

export function readCollection(name:string): Collection {
  return {
    decks:loadDecks(name),
    removed:[...loadDismissedBuiltIns(name)],
    stamps:safeParse(localStorage.getItem(scopedKey(KEYS.STAMPS,name)),[]),
  };
}

export function writeCollection(name:string, data:Collection) {
  const entries = [
    [scopedKey(KEYS.DECKS,name),JSON.stringify(data.decks)],
    [scopedKey(KEYS.DISMISSED_BUILTINS,name),JSON.stringify(data.removed)],
    [scopedKey(KEYS.STAMPS,name),JSON.stringify(data.stamps)],
  ];
  const originals = entries.map(([k])=>localStorage.getItem(k));
  let count = 0;
  try {
    for (const [k,v] of entries) { localStorage.setItem(k,v); count++; }
  } catch (e) {
    for (let i=count-1;i>=0;i--) {
      const old = originals[i];
      if (old === null) localStorage.removeItem(entries[i][0]);
      else localStorage.setItem(entries[i][0],old);
    }
    throw e;
  }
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

function preferences(saved: Partial<AppSettings>) {
  const profiles = {...DEFAULT_PROVIDER_PROFILES};
  for (const {id} of engines) {
    if (id === 'local') continue;
    const model = saved.provider === id ? saved.model : saved.profiles?.[id]?.model;
    if (model && validModelName(id,model)) profiles[id] = {model};
  }
  const {provider, strictness, speechLang, autoSpeakFeedback, speechRate, theme, questionsPerRound} =
    {...DEFAULT_SETTINGS,...saved};
  return {provider, strictness, speechLang, autoSpeakFeedback, speechRate, theme, questionsPerRound, profiles};
}

// Remove credentials from all old profiles without uploading them or changing study data.
export function clearLegacySettings() {
  for (const key of Object.keys(localStorage)) {
    if (key === KEYS.SETTINGS || /^meowteach_u_.*_meowteach_settings_v1$/.test(key)) {
      const old = localStorage.getItem(key);
      if (old?.includes('"apiKey"') || old?.includes('"baseUrl"')) {
        localStorage.setItem(key, JSON.stringify(preferences(safeParse(old,{}))));
      }
    }
  }
}

export const modelSlot = (name:string) => 'meowteach.models.v1.'+name.trim().toLowerCase();
export function modelRecords(name:string):Partial<Record<Online,string>> {
  return safeParse(localStorage.getItem(modelSlot(name)),{}) ?? {};
}
export function webConfigured(name:string) {
  const records = modelRecords(name);
  return engines.map(e=>e.id).filter((id):id is Online=>id !== 'local' && !!records[id]);
}

export function loadSettings(accountId?: string): AppSettings {
  const saved = safeParse<Partial<AppSettings>>(localStorage.getItem(scopedKey(KEYS.SETTINGS, accountId)),{});
  const prefs = preferences(saved);
  const current = account();
  const configured = !desktop && accountId ? webConfigured(accountId) : current && current.username === accountId ? current.configured : [];
  const provider = configured.some(id => id === prefs.provider) ? prefs.provider : 'local';
  return {...prefs, configured, provider, model:provider === 'local' ? '' : prefs.profiles[provider].model};
}

export function saveSettings(settings: AppSettings, accountId?: string) {
  localStorage.setItem(scopedKey(KEYS.SETTINGS,accountId),JSON.stringify(preferences(settings)));
}

export function switchProviderProfile(settings: AppSettings, provider: AppSettings['provider']): AppSettings {
  const profiles = preferences(settings).profiles;
  return {...settings, profiles, provider, model:provider === 'local' ? '' : profiles[provider].model};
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
