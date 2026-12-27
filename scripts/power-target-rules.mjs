/** Explicit two-target all-or-nothing rule for both Banging Heads power sets.
 * This only controls whether a damage card may be generated. No roll/HP edits. */
export function mayCreateBangingHeadsDamage(powerName, resolvedTargets = [], hitTargets = []) {
  if (String(powerName ?? '').trim() !== 'Banging Heads') return true;
  // Resolved targets are already deduplicated by token UUID in the GM handler.
  return resolvedTargets.length === 2 && hitTargets.length === 2;
}

/** Snap Shooting accepts a single focused shot or two distinct targets. */
export function validSnapShootingTargets(refs=[]){const ids=refs.map(r=>r?.uuid??r);return ids.length>=1&&ids.length<=2&&ids.every(id=>typeof id==='string'&&id.length>0)&&new Set(ids).size===ids.length;}
