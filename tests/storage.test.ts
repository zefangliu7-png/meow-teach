import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SETTINGS,
  addStudySessionSec,
  loadDecks,
  loadReports,
  loadSettings,
  loadTotalStudySec,
  markBuiltInDeckDismissed,
  saveDecks,
  saveReport,
  saveSettings,
  switchProviderProfile,
} from '../src/services/storage';
import { getCurrentUsername, loginAccount, registerAccount } from '../src/services/auth';
import type { Deck, RoundReport } from '../src/types';

describe('auth & per-account isolated storage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('starts every new account with 0 decks and isolates decks & API keys across accounts', async () => {
    const r1 = await registerAccount('Alice', '1234');
    const r2 = await registerAccount('Bob', '5678');
    expect(r1.ok).toBe(true);
    expect(r2.ok).toBe(true);

    // Initial accounts have 0 decks
    expect(loadDecks('Alice')).toEqual([]);
    expect(loadDecks('Bob')).toEqual([]);

    // Saving a deck and API key for Alice does NOT leak into Bob
    const aliceDeck: Deck = {
      id: 'alice-deck-1',
      title: 'Alice 专属题库',
      description: '',
      category: '物理',
      icon: 'BookOpen',
      color: 'amber',
      createdAt: 1000,
      questions: [],
    };
    saveDecks([aliceDeck], 'Alice');
    saveSettings({ ...DEFAULT_SETTINGS, provider: 'gemini', apiKey: 'alice-gemini-key' }, 'Alice');

    expect(loadDecks('Alice')).toHaveLength(1);
    expect(loadDecks('Bob')).toEqual([]);
    expect(loadSettings('Alice').apiKey).toBe('alice-gemini-key');
    expect(loadSettings('Bob').apiKey).toBe('');
  });

  it('authenticates the pre-provisioned MargarineL account and rejects wrong passwords', async () => {
    const okLogin = await loginAccount('MargarineL', 'Liu106605');
    expect(okLogin.ok).toBe(true);

    const badLogin = await loginAccount('MargarineL', 'wrongpass');
    expect(badLogin.ok).toBe(false);
  });

  it('supports 30-day persistent login and rejects expired or non-remembered sessions', async () => {
    await loginAccount('MargarineL', 'Liu106605', true);
    sessionStorage.clear(); // simulate closing and reopening browser
    expect(getCurrentUsername()).toBe('MargarineL');

    // Simulate expired 30-day session
    localStorage.setItem(
      'meowteach_session_v1',
      JSON.stringify({ username: 'MargarineL', expiresAt: Date.now() - 1000, remember30Days: true })
    );
    expect(getCurrentUsername()).toBeNull();

    // Non-remembered login clears after browser closes (sessionStorage cleared)
    await loginAccount('MargarineL', 'Liu106605', false);
    expect(getCurrentUsername()).toBe('MargarineL');
    sessionStorage.clear();
    expect(getCurrentUsername()).toBeNull();
  });

  it('migrates legacy decks and Google Gemini API key back to MargarineL while keeping new accounts empty', () => {
    localStorage.setItem(
      'meowteach_settings_v1',
      JSON.stringify({
        provider: 'gemini',
        apiKey: 'legacy-google-gemini-key',
        model: 'gemini-flash-latest',
      })
    );
    localStorage.setItem(
      'meowteach_decks_v1',
      JSON.stringify([
        {
          id: 'my-old-deck',
          title: '我原来的题库',
          description: '',
          category: '力学',
          icon: 'Atom',
          color: 'amber',
          createdAt: 1000,
          questions: [],
        },
      ])
    );

    const ownerDecks = loadDecks('MargarineL');
    expect(ownerDecks.some((d) => d.id === 'my-old-deck')).toBe(true);
    const ownerSettings = loadSettings('MargarineL');
    expect(ownerSettings.profiles?.gemini?.apiKey).toBe('legacy-google-gemini-key');

    // Other brand-new accounts still start with 0 decks and no leaked keys
    expect(loadDecks('FreshUser')).toEqual([]);
    expect(loadSettings('FreshUser').profiles?.gemini?.apiKey).toBe('');
  });

  it('persists and loads settings cleanly', () => {
    saveSettings({ ...DEFAULT_SETTINGS, strictness: 'strict', questionsPerRound: 5 }, 'Alice');
    const loaded = loadSettings('Alice');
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

  it('tracks cumulative study duration per account cleanly', () => {
    expect(loadTotalStudySec('Alice')).toBe(0);
    expect(addStudySessionSec(125, 'Alice')).toBe(125);
    expect(addStudySessionSec(75, 'Alice')).toBe(200);
    expect(loadTotalStudySec('Alice')).toBe(200);
    expect(loadTotalStudySec('Bob')).toBe(0);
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

    saveReport(r1, 'Alice');
    saveReport(r2, 'Alice');

    const loaded = loadReports('Alice');
    expect(loaded.map((r) => r.id)).toEqual(['r2', 'r1']);
    expect(loadReports('Bob')).toEqual([]);
  });

  it('auto-syncs newly added built-in decks (like electrical engineering) for MargarineL unless dismissed', () => {
    const existingOwnerDeck: Deck = {
      id: 'owner-custom-1',
      title: '已有自定义题库',
      description: '',
      category: '力学',
      icon: 'Atom',
      color: 'amber',
      createdAt: 1000,
      questions: [],
    };
    saveDecks([existingOwnerDeck], 'MargarineL');

    const synced = loadDecks('MargarineL');
    const eeDeck = synced.find((d) => d.id === 'deck-ee-tech-review');
    expect(eeDeck).toBeDefined();
    expect(eeDeck?.questions.length).toBe(10);
    expect(synced.some((d) => d.id === 'owner-custom-1')).toBe(true);

    // Dismissing keeps it removed on subsequent loads
    markBuiltInDeckDismissed('deck-ee-tech-review', 'MargarineL');
    saveDecks(synced.filter((d) => d.id !== 'deck-ee-tech-review'), 'MargarineL');
    expect(loadDecks('MargarineL').some((d) => d.id === 'deck-ee-tech-review')).toBe(false);

    // Non-owner brand-new account still starts with 0 decks
    expect(loadDecks('NewStudent')).toEqual([]);
  });
});
