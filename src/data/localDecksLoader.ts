import type { Deck } from '../types';

/**
 * Automatically discovers and loads every JSON course deck placed inside
 * the unified local folder: <project-root>/decks/*.json
 *
 * Adding a new .json file to decks/ is automatically picked up by Vite
 * (both in dev HMR and production builds) with zero code edits!
 */
const deckModules = import.meta.glob('../../decks/*.json', {
  eager: true,
  import: 'default',
}) as Record<string, unknown>;

function isValidDeck(raw: unknown): raw is Deck {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    typeof obj.title === 'string' &&
    Array.isArray(obj.questions)
  );
}

export const LOCAL_FOLDER_DECKS: Deck[] = Object.entries(deckModules)
  .map(([path, mod]): Deck | null => {
    if (!isValidDeck(mod)) return null;
    const filename = path.split('/').pop() ?? path;
    return {
      ...mod,
      isBuiltIn: true,
      sourceFile: filename,
      createdAt: typeof mod.createdAt === 'number' ? mod.createdAt : Date.now(),
    };
  })
  .filter((d): d is Deck => d !== null)
  .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
