import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  loadDecks,
  loadReports,
  loadSettings,
  saveReport,
  saveSettings,
} from '../src/services/storage';
import type { RoundReport } from '../src/types';

describe('storage service', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns built-in decks when localStorage is empty', () => {
    const decks = loadDecks();
    expect(decks.length).toBeGreaterThanOrEqual(3);
  });

  it('persists and loads settings cleanly', () => {
    saveSettings({ ...DEFAULT_SETTINGS, strictness: 'strict', questionsPerRound: 5 });
    const loaded = loadSettings();
    expect(loaded.strictness).toBe('strict');
    expect(loaded.questionsPerRound).toBe(5);
  });

  it('saves and retrieves round reports in reverse chronological order', () => {
    const r1: RoundReport = {
      id: 'r1',
      deckId: 'deck-cs',
      deckTitle: 'CS',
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
