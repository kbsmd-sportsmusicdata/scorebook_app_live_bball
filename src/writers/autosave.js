// Autosave for the one game in progress. The saved value is exactly the game
// document ({ gameId, meta, rosters, events }): nothing derived is stored, so
// restoring it replays the log like an import does.

export const SAVE_KEY = 'scorebook.ncaaWbb.currentGame.v1';

function storage() {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null; // private mode or storage disabled
  }
}

export function saveGame(game, store = storage()) {
  if (!store || !game) return false;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(game));
    return true;
  } catch {
    return false; // quota full: the game keeps running, just unsaved
  }
}

export function loadSavedGame(store = storage()) {
  if (!store) return null;
  try {
    const raw = store.getItem(SAVE_KEY);
    if (!raw) return null;
    const game = JSON.parse(raw);
    if (!game || !Array.isArray(game.events) || !game.rosters?.home || !game.rosters?.away) return null;
    return game;
  } catch {
    return null;
  }
}

export function clearSavedGame(store = storage()) {
  try {
    store?.removeItem(SAVE_KEY);
  } catch {
    // nothing to clear
  }
}
