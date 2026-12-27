/**
 * Combat-sheet refresh coordination (Foundry v14).
 * Group repeated combat hooks into one render per browser frame, and ignore
 * Combat flag-only changes: flags do not change sheet combat membership or
 * visible turn context. Never suppress round/turn, active, roster or scene changes.
 */
const SHEET_RELEVANT_COMBAT_FIELDS = new Set([
  'round', 'turn', 'started', 'active', 'combatants', 'scene', 'sceneId'
]);

export function combatChangeAffectsActorSheets(changed) {
  // A missing/unknown event payload is not evidence that nothing changed.
  if (!changed || typeof changed !== 'object') return true;
  return Object.keys(changed).some(key => SHEET_RELEVANT_COMBAT_FIELDS.has(key));
}

// Counters are displayed by the HUD/tracker, not on Actor sheets. Only
// suppress this specifically known flag; preserve refresh for mixed packets,
// roster/initiative/visibility changes, other flags and unknown payloads.
export function combatantChangeAffectsActorSheets(changed) {
  const root = 'flags.multiverse-d616.turnTracker';
  let seen = false;
  function countersOnly(object, prefix = '') {
    if (!object || typeof object !== 'object' || Array.isArray(object)) return false;
    const entries = Object.entries(object);
    if (!entries.length) return false;
    for (const [key, value] of entries) {
      const path = prefix ? prefix + '.' + key : key;
      if (!prefix && (path === '_id' || path === '_stats' || path.startsWith('_stats.'))) continue;
      if (path === root || path.startsWith(root + '.')) seen = true;
      else if (path === 'flags' || path === 'flags.multiverse-d616') {
        if (!countersOnly(value, path)) return false;
      } else return false;
    }
    return true;
  }
  return !(countersOnly(changed) && seen);
}

export function makeCombatSheetRefreshScheduler(render, requestFrame) {
  let queued = false;
  return () => {
    if (queued) return;
    queued = true;
    // The caller supplies the Foundry/browser frame queue. No persistent timer
    // or document reference survives beyond the frame being processed.
    requestFrame(() => {
      queued = false;
      render();
    });
  };
}
