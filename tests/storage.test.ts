import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  addStudySessionSec,
  loadDecks,
  loadReports,
  loadSettings,
  loadTotalStudySec,
  saveReport,
  saveSettings,
  switchProviderProfile,
} from '../src/services/storage';
import type { RoundReport } from '../src/types';

describe('storage service', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('loads local folder decks and strips removed legacy demo decks', () => {
    localStorage.setItem(
      'meowteach_decks_v1',
      JSON.stringify([
        { id: 'deck-mechanics', title: 'Old', description: '', category: '', icon: '', color: '', createdAt: 1, questions: [] },
        { id: 'deck-cs', title: 'Old CS', description: '', category: '', icon: '', color: '', createdAt: 1, questions: [] },
        { id: 'deck-math', title: 'Old Math', description: '', category: '', icon: '', color: '', createdAt: 1, questions: [] },
      ])
    );
    const decks = loadDecks();
    expect(decks.length).toBeGreaterThanOrEqual(1);
    expect(decks.some((d) => ['deck-mechanics', 'deck-cs', 'deck-math'].includes(d.id))).toBe(false);
  });

  it('persists and loads settings cleanly', () => {
    saveSettings({ ...DEFAULT_SETTINGS, strictness: 'strict', questionsPerRound: 5 });
    const loaded = loadSettings();
    expect(loaded.strictness).toBe('strict');
    expect(loaded.questionsPerRound).toBe(5);
  });

  it('preserves independent API keys when switching between Gemini and DeepSeek', () => {
    const withGemini = {
      ...DEFAULT_SETTINGS,
      provider: 'gemini' as const,
      apiKey: 'gemini-secret',
      model: 'gemini-flash-latest',
    };
    const switchedToDeepSeek = switchProviderProfile(withGemini, 'deepseek');
    expect(switchedToDeepSeek.provider).toBe('deepseek');
    expect(switchedToDeepSeek.baseUrl).toBe('https://api.deepseek.com/v1');
    expect(switchedToDeepSeek.model).toBe('deepseek-flash');

    const withDeepSeekKey = { ...switchedToDeepSeek, apiKey: 'sk-deepseek-secret' };
    const backToGemini = switchProviderProfile(withDeepSeekKey, 'gemini');
    expect(backToGemini.apiKey).toBe('gemini-secret');
    expect(backToGemini.profiles?.deepseek?.apiKey).toBe('sk-deepseek-secret');
  });

  it('tracks cumulative study duration cleanly', () => {
    expect(loadTotalStudySec()).toBe(0);
    expect(addStudySessionSec(125)).toBe(125);
    expect(addStudySessionSec(75)).toBe(200);
    expect(loadTotalStudySec()).toBe(200);
  });

  it('saves and retrieves round reports in reverse chronological order', () => {
    const r1: RoundReport = {
      id: 'r1',
      deckId: 'deck-dyn',
      deckTitle: 'Dynamics',
      completedAt: 1000,
      totalDurationSec: 60,
      averageScore: 70,
      attempts: [],
      gaps: [],
      overallSummary: 's1',
      studyPlan: [],
      weakQuestionIds: [],
    };
    const r2: RoundReport = { ...r1, id: 'r2', completedAt: 2000, averageScore: 90 };

    saveReport(r1);
    saveReport(r2);

    const loaded = loadReports();
    expect(loaded.map((r) => r.id)).toEqual(['r2', 'r1']);
  });
});
