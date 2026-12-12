import type { Deck } from '../types';

export type Collection = { decks: Deck[]; removed: string[]; stamps: [string,number][] };

// Only explicit deck creation/deletion changes a generation. New questions and
// walkthroughs merge by ID within that generation, including offline additions.
export function mergeDecks(remote: Collection, local: Collection): Collection {
  const a = new Map(remote.decks.map(d=>[d.id,d]));
  const b = new Map(local.decks.map(d=>[d.id,d]));
  const ra = new Map(remote.stamps);
  const rb = new Map(local.stamps);
  const ids = new Set([...a.keys(),...b.keys(),...remote.removed,...local.removed]);
  const result: Collection = {decks:[],removed:[],stamps:[]};
  for (const id of ids) {
    const x = a.get(id), y = b.get(id);
    const left = ra.get(id) ?? 0, right = rb.get(id) ?? 0;
    const newest = Math.max(left,right);
    if (newest) result.stamps.push([id,newest]);
    if ((remote.removed.includes(id) && left >= right) || (local.removed.includes(id) && right >= left)) {
      result.removed.push(id);
      continue;
    }
    if (!x || !y) {
      const item = x ?? y;
      if (item) result.decks.push(item);
      continue;
    }
    const preferred = right > left ? y : x;
    const questions = new Map(x.questions.map(q=>[q.id,q]));
    const additions = [];
    for (const q of y.questions) {
      const old = questions.get(q.id);
      if (!old) additions.push(q);
      else if (!old.solutionSteps?.length && q.solutionSteps?.length) questions.set(q.id,q);
    }
    result.decks.push({...preferred,questions:[...additions,...questions.values()]});
  }
  return result;
}
