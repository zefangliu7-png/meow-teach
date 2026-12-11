import { DEFAULT_DECKS } from '../data/defaultDecks';
import type { AppSettings, Deck, RoundReport } from '../types';

const KEYS = {
  DECKS: 'meowteach_decks_v1',
  REPORTS: 'meowteach_reports_v1',
  SETTINGS: 'meowteach_settings_v1',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  provider: 'local',
  apiKey: '',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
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

export function loadDecks(): Deck[] {
  if (typeof localStorage === 'undefined') return DEFAULT_DECKS;
  const saved = safeParse<Deck[] | null>(localStorage.getItem(KEYS.DECKS), null);
  if (!saved || saved.length === 0) {
    return DEFAULT_DECKS;
  }
  // Ensure any new built-in decks are merged if missing
  const savedIds = new Set(saved.map((d) => d.id));
  const missingBuiltIns = DEFAULT_DECKS.filter((d) => !savedIds.has(d.id));
  return [...saved, ...missingBuiltIns];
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
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function saveSettings(settings: AppSettings): void {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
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
