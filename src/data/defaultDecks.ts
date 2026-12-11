import type { Deck } from '../types';
import { LOCAL_FOLDER_DECKS } from './localDecksLoader';

/**
 * Only load user course decks placed in the unified local `decks/*.json` folder.
 * Legacy built-in demo decks (deck-mechanics, deck-cs, deck-math) have been removed.
 */
export const DEFAULT_DECKS: Deck[] = [...LOCAL_FOLDER_DECKS];
