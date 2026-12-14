import { afterEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { Blob } from 'node:buffer';
import { mergeDecks, type Collection } from '../src/services/deckMerge';
import { readField } from '../src/services/transfer';
import {
  changePassword, deriveAccess, enableSync, forgetSync, hasSync, modelAccess, registerCloudSync, seal, syncDecks, unseal,
} from '../src/services/deckSync';
import { loadAccounts, profileHash, registerAccount } from '../src/services/auth';
import { getOfficialSampleDecks, saveDecks, readCollection, loadDecks } from '../src/services/storage';

const base = getOfficialSampleDecks()[0];
const collection = (ids:string[],stamp=1):Collection=>({
  decks:ids.length ? [{...base,questions:ids.map(id=>({...base.questions[0],id}))}] : [],
  removed:ids.length ? [] : [base.id],stamps:[[base.id,stamp]],
});
afterEach(()=>{vi.unstubAllGlobals();localStorage.clear();sessionStorage.clear();});

function mockCloud() {
  vi.stubGlobal('crypto',webcrypto);
  vi.stubGlobal('Blob',Blob);
  const send = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch',send);
  return send;
}

describe('web cloud accounts',()=>{
  it('registers an encrypted local snapshot and uses the returned revision on the next sync',async()=>{
    const send = mockCloud();
    const name = 'RegisterTest';
    const password = 'test-cloud-password';
    saveDecks(collection(['local-only']).decks,name);
    send.mockResolvedValueOnce(new Response(null,{status:204,headers:{'X-Revision':'3'}}));
    await registerCloudSync(name,password,false);
    const [url,options] = send.mock.calls[0];
    const access = await modelAccess(name);
    expect(url).toMatch(/\/register$/);
    expect(options).toMatchObject({method:'POST',headers:{'X-Owner':access.owner,Authorization:'Bearer '+access.token}});
    const raw = await (options!.body as Blob).arrayBuffer();
    expect((await unseal(raw,await deriveAccess(name,password))).decks[0].questions[0].id).toBe('local-only');
    send.mockResolvedValueOnce(new Response(null,{status:204}));
    expect(await syncDecks(name)).toBe(true);
    expect(send.mock.calls[1][1]?.headers).toMatchObject({'X-Revision':'3'});
    await forgetSync(name);
  });

  it('does not retain keys when registration conflicts or the network fails',async()=>{
    const send = mockCloud();
    send.mockResolvedValueOnce(new Response(null,{status:409})).mockRejectedValueOnce(new Error('offline'));
    const register = ()=>registerCloudSync('Rejected','test-cloud-password');
    await expect(register()).rejects.toThrow('该账号已被注册，请直接登录或更换用户名。');
    await expect(register()).rejects.toThrow('无法连接云端完成注册，请检查网络后重试。');
    expect(await hasSync('Rejected')).toBe(false);
  });

  it('verifies offline credentials before upgrading and unlocking online models',async()=>{
    const send = mockCloud();
    const name = 'UpgradeTest';
    const password = 'long-cloud-password';
    await registerAccount(name,'1234');
    const initial = loadAccounts()[0];
    await expect(modelAccess(name)).rejects.toThrow('请先在首页启用题库同步');
    await expect(enableSync(name,'wrong',password)).rejects.toThrow('当前登录密码有误');
    await expect(enableSync(name,'1234')).rejects.toThrow('云同步密码需为 12 至 128 位');
    expect(send).not.toHaveBeenCalled();
    send.mockResolvedValueOnce(new Response(null,{status:204}));
    await enableSync(name,'1234',password);
    const [profile] = loadAccounts();
    expect(profile).toMatchObject({username:name,cloud:true,createdAt:initial.createdAt});
    expect(atob(profile.salt!)).toHaveLength(16);
    expect(profile.passwordHash).toBe(await profileHash(profile,password));
    const access = await modelAccess(name);
    expect(send.mock.calls[0][1]?.headers).toMatchObject({Authorization:'Bearer '+access.token});
    await forgetSync(name);
  });

  it('rotates the newest cloud snapshot, replaces local credentials and drops the cached revision',async()=>{
    const send = mockCloud();
    const name = 'RotateTest';
    const password = 'original-password';
    const next = 'different-password';
    send.mockResolvedValueOnce(new Response(null,{status:204}));
    await registerAccount(name,password,true,{cloud:true});
    const initial = loadAccounts()[0];
    const previous = await modelAccess(name);
    await expect(changePassword(password,password)).rejects.toThrow('不能与当前密码相同');
    await expect(changePassword(password,'short')).rejects.toThrow('12 至 128');
    const latest = collection(['remote-change']);
    const oldKey = await deriveAccess(name,password);
    const snapshot = await seal(latest,oldKey);
    send.mockResolvedValueOnce(new Response(snapshot,{headers:{'X-Revision':'8'}}))
      .mockResolvedValueOnce(new Response(null,{status:204,headers:{'X-Revision':'9'}}));
    await changePassword(password,next);
    expect(send.mock.calls[1][0]).toMatch(/\/decks$/);
    expect(send.mock.calls[1][1]).toMatchObject({method:'GET',headers:{'X-Revision':'0'}});
    const [url,options] = send.mock.calls[2];
    const replacement = await modelAccess(name);
    expect(replacement.token).not.toBe(previous.token);
    expect(url).toMatch(/\/rotate$/);
    expect(options).toMatchObject({method:'POST',headers:{
      'X-Owner':previous.owner,Authorization:'Bearer '+previous.token,'X-Revision':'8','X-New-Proof':replacement.token,
    }});
    const body = options?.body as Blob;
    await expect(unseal(await body.arrayBuffer(),oldKey)).rejects.toThrow();
    const rotatedSnapshot = await unseal(await body.arrayBuffer(),await deriveAccess(name,next));
    expect(rotatedSnapshot.decks[0].questions[0].id).toBe('remote-change');
    expect(rotatedSnapshot.stamps).toEqual(latest.stamps);
    const [profile] = loadAccounts();
    expect(profile.salt).not.toBe(initial.salt);
    expect(profile.passwordHash).toBe(await profileHash(profile,next));
    send.mockResolvedValueOnce(new Response(body,{headers:{'X-Revision':'9'}}));
    await syncDecks(name);
    expect(send.mock.calls[3][1]?.headers).toMatchObject({'X-Revision':'0'});
    await forgetSync(name);
  },15000);
});
describe('deck sync',()=>{
  it('merges concurrent additions and converges after retries',()=>{
    const a = collection(['a','base']), b = collection(['b','base']);
    const merged = mergeDecks(a,b);
    expect(merged.decks[0].questions.map(q=>q.id)).toEqual(['b','a','base']);
    expect(mergeDecks(merged,b)).toEqual(merged);
  });
  it('keeps tombstones on stale clients and permits a later intentional restore',()=>{
    const gone = collection([],2);
    expect(mergeDecks(gone,collection(['a']))).toEqual(gone);
    expect(mergeDecks(collection(['a']),gone)).toEqual(gone);
    expect(mergeDecks(gone,collection(['z'],3))).toEqual(collection(['z'],3));
  });
  it('does not repopulate all built-in decks after deleting the last one',()=>{
    const name = 'MargarineL';
    const original = loadDecks(name);
    saveDecks([],name);
    expect(readCollection(name).decks).toEqual([]);
    saveDecks(original,name);
    expect(readCollection(name).removed).toEqual([]);
  });
  it('preserves diagrams and math font styles in the shipped courses',()=>{
    const decks = getOfficialSampleDecks();
    const diagrams = decks.flatMap(d=>d.questions.flatMap(q=>[q.diagramSvg,...(q.solutionSteps ?? []).map(s=>s.fbdSvg)])).filter(Boolean);
    expect(diagrams.length).toBeGreaterThan(0);
    for (const svg of diagrams) expect(readField('diagramSvg',svg)).toBeTruthy();
  });
  it('encrypts on device, supports account case normalization and rejects a different key',async()=>{
    vi.stubGlobal('crypto',webcrypto);
    vi.stubGlobal('Blob',Blob);
    const original = collection(['private-example']);
    const key = await deriveAccess('Fixture','fixture-only-pass');
    const other = await deriveAccess('fixture','another-test-password');
    expect(key.owner).toEqual(other.owner);
    const raw = await (await seal(original,key)).arrayBuffer();
    expect(new TextDecoder().decode(raw)).not.toContain('private-example');
    expect((await unseal(raw,key)).decks[0].questions[0].id).toBe('private-example');
    await expect(unseal(raw,other)).rejects.toThrow();
  });
});
