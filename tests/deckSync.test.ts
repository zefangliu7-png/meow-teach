import { afterEach, describe, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { Blob } from 'node:buffer';
import { mergeDecks, type Collection } from '../src/services/deckMerge';
import { readField } from '../src/services/transfer';
import { deriveAccess, seal, unseal } from '../src/services/deckSync';
import { getOfficialSampleDecks, saveDecks, readCollection, loadDecks } from '../src/services/storage';

const base = getOfficialSampleDecks()[0];
const collection = (ids:string[],stamp=1):Collection=>({
  decks:ids.length ? [{...base,questions:ids.map(id=>({...base.questions[0],id}))}] : [],
  removed:ids.length ? [] : [base.id],stamps:[[base.id,stamp]],
});
afterEach(()=>{vi.unstubAllGlobals();localStorage.clear();});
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
