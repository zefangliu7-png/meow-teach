import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { Blob } from 'node:buffer';
import {
  DEFAULT_SETTINGS,
  clearLegacySettings,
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
import { getCurrentUsername, loadAccounts, loginAccount, logoutAccount, profileHash, registerAccount } from '../src/services/auth';
import { hasSync } from '../src/services/deckSync';
import type { Deck, RoundReport } from '../src/types';

describe('auth & per-account isolated storage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.stubGlobal('fetch',vi.fn().mockRejectedValue(new Error('offline')));
  });
  afterEach(()=>vi.unstubAllGlobals());

  it('creates a web cloud profile and restores its keys on login', async () => {
    vi.stubGlobal('crypto',webcrypto);
    vi.stubGlobal('Blob',Blob);
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null,{status:204,headers:{'X-Revision':'1'}}));
    vi.stubGlobal('fetch',send);
    const username = '学习者_A';
    const password = 'cloud-fixture-123';
    const result = await registerAccount(' '+username+' ',password,false,{cloud:true});
    expect(result).toEqual({ok:true,username});
    expect(getCurrentUsername()).toBe(username);
    expect(localStorage.getItem('meowteach_session_v1')).toBeNull();
    expect(await hasSync(username)).toBe(true);
    expect(send.mock.calls[0][0]).toMatch(/\/register$/);
    const [profile] = loadAccounts();
    expect(profile).toMatchObject({username,cloud:true});
    expect(atob(profile.salt!)).toHaveLength(16);
    expect(profile.passwordHash).toBe(await profileHash(profile,password));
    expect(JSON.stringify(localStorage)).not.toContain(password);
    await logoutAccount();
    expect(await hasSync(username)).toBe(false);
    const body = send.mock.calls[0][1]?.body as Blob;
    send.mockResolvedValueOnce(new Response(body,{headers:{'X-Revision':'1'}}));
    expect(await loginAccount(username.toLowerCase(),password)).toEqual({ok:true,username});
    expect(loadAccounts()).toHaveLength(1);
    expect(loadAccounts()[0].salt).not.toBe(profile.salt);
    expect(await hasSync(username)).toBe(true);
    await logoutAccount();
  });

  it('rejects invalid cloud registrations and local duplicates without sending data', async()=>{
    const cloud = {cloud:true};
    const password = 'valid-test-password';
    for (const name of ['x','x'.repeat(25),'bad/name']) {
      expect((await registerAccount(name,password,true,cloud)).ok).toBe(false);
    }
    for (const pass of ['short','x'.repeat(129)]) {
      expect((await registerAccount('NewUser',pass,true,cloud)).ok).toBe(false);
    }
    await registerAccount('Local','1234',true,{cloud:false});
    expect((await registerAccount('LOCAL',password,true,cloud)).ok).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
    expect(loadAccounts()).toHaveLength(1);
    expect(loadAccounts()[0].cloud).toBeUndefined();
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
    expect(JSON.stringify(localStorage)).not.toContain('alice-gemini-key');
    expect(loadSettings('Alice').configured).toEqual([]);
    expect(loadSettings('Bob').configured).toEqual([]);
  });

  it('authenticates offline profiles without a pre-provisioned password', async () => {
    await registerAccount('OfflineTest','example-test-only');
    expect((await loginAccount('OfflineTest','example-test-only')).ok).toBe(true);
    expect((await loginAccount('OfflineTest','wrongpass')).ok).toBe(false);
  });

  it('supports 30-day persistent offline login and rejects expired sessions', async () => {
    await registerAccount('OfflineTest','example-test-only',true);
    sessionStorage.clear(); // simulate closing and reopening browser
    expect(getCurrentUsername()).toBe('OfflineTest');

    // Simulate expired 30-day session
    localStorage.setItem(
      'meowteach_session_v1',
      JSON.stringify({ username: 'OfflineTest', expiresAt: Date.now() - 1000, remember30Days: true })
    );
    expect(getCurrentUsername()).toBeNull();

    // Non-remembered login clears after browser closes (sessionStorage cleared)
    await loginAccount('OfflineTest','example-test-only',false);
    expect(getCurrentUsername()).toBe('OfflineTest');
    sessionStorage.clear();
    expect(getCurrentUsername()).toBeNull();
  });

  it('keeps legacy decks while removing old browser keys', () => {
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
    clearLegacySettings();
    expect(JSON.stringify(localStorage)).not.toContain('legacy-google-gemini-key');
    expect(loadSettings('MargarineL').configured).toEqual([]);

    // Other brand-new accounts still start with 0 decks and no leaked keys
    expect(loadDecks('FreshUser')).toEqual([]);
    expect(loadSettings('FreshUser').configured).toEqual([]);
  });

  it('persists and loads settings cleanly', () => {
    saveSettings({ ...DEFAULT_SETTINGS, strictness: 'strict', questionsPerRound: 5 }, 'Alice');
    const loaded = loadSettings('Alice');
    expect(loaded.strictness).toBe('strict');
    expect(loaded.questionsPerRound).toBe(5);
  });

  it('keeps model preferences but never persists configured status', () => {
    const first = {...DEFAULT_SETTINGS,provider:'gemini' as const,model:'custom-gemini',configured:['gemini' as const]};
    const second = switchProviderProfile(first,'deepseek');
    expect(second.model).toBe('deepseek-flash');
    expect(switchProviderProfile(second,'gemini').model).toBe('custom-gemini');
    saveSettings(first,'Alice');
    expect(loadSettings('Alice').configured).toEqual([]);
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
