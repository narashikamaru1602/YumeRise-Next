/**
 * Coordinated "Delete all local data" flow.
 *
 * Guarantees ordering: IndexedDB clearing must complete BEFORE persisted focus
 * preferences, in-memory timer state, or the UI are reset — so a storage
 * failure never leaves partially reset application state.
 */

/**
 * @param {{
 *   beforeClear?: () => Promise<(() => void) | void>,
 *   clearStores: () => Promise<void>,
 *   clearPreferences: () => void,
 *   resetTimer: () => void,
 *   refreshUi?: () => void,
 * }} deps
 */
export async function deleteAllLocalData({ beforeClear, clearStores, clearPreferences, resetTimer, refreshUi }) {
  const abortClear = typeof beforeClear === 'function' ? await beforeClear() : null;
  try {
    await clearStores();
  } catch (err) {
    if (typeof abortClear === 'function') abortClear();
    throw err;
  }
  try {
    clearPreferences();
  } catch (err) {
    console.warn('Could not clear persisted preferences', err);
  }
  resetTimer();
  if (typeof refreshUi === 'function') {
    refreshUi();
  }
}
