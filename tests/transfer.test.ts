import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { Blob } from 'node:buffer';
import { registerAccount, loginAccount, getCurrentUsername, logoutAccount } from '../src/services/auth';
import { exportStudy, importStudy } from '../src/services/transfer';
import { loadDecks, loadTotalStudySec, addStudySessionSec, saveDecks, getOfficialSampleDecks, loadMistakes, addMistake } from '../src/services/storage';

const name = 'SampleTransfer';
const password = 'unit-test-transfer-only';
function clean() {
  localStorage.clear();
  sessionStorage.clear();
}
beforeEach(async () => {
  vi.stubGlobal('crypto',webcrypto);
  vi.stubGlobal('Blob',Blob);
  clean();
  await registerAccount(name,password);
  const decks = getOfficialSampleDecks();
  saveDecks(decks,name);
  addStudySessionSec(97,name);
  addMistake(decks[0],decks[0].questions[0],name);
});
afterEach(()=>{ clean(); vi.unstubAllGlobals(); });

it('moves a study profile to a fresh browser and supports future offline sign-in', async () => {
  const file = await exportStudy(password);
  expect(await file.text()).not.toContain(name);
  clean();
  await importStudy(file,name,password,false);
  expect(getCurrentUsername()).toBe(name);
  expect(loadDecks(name)).toHaveLength(getOfficialSampleDecks().length);
  expect(loadMistakes(name)).toHaveLength(1);
  expect(loadTotalStudySec(name)).toBe(97);
  await logoutAccount();
  expect((await loginAccount(name,password)).ok).toBe(true);
});
it('does not overwrite existing records',async()=>{
  const file = await exportStudy(password);
  addStudySessionSec(1,name);
  await expect(importStudy(file,name,password,true)).rejects.toThrow('同名');
  expect(loadTotalStudySec(name)).toBe(98);
});
it('rejects a wrong password, inconsistent name or broken file before writing',async()=>{
  const file = await exportStudy(password);
  clean();
  await expect(importStudy(file,name,'different',true)).rejects.toThrow('无法打开');
  await expect(importStudy(file,'Other',password,true)).rejects.toThrow('账号与');
  await expect(importStudy(file.slice(0,-1),name,password,true)).rejects.toThrow('无法打开');
  expect(localStorage.length).toBe(0);
});
