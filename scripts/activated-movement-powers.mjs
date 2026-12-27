/** Concentration-based restrictions on attack actions — Foundry VTT v14. */
import { isConcentrationPowerEffect } from "./concentration.js";
import { resolvePowerRoll } from "./power-rolls.mjs";

export function hasActiveBodySheet(actor) {
  return Array.from(actor?.effects ?? []).some(e => e?.disabled !== true &&
    e.name === "Body Sheet" && isConcentrationPowerEffect(e));
}

export function isAttackItem(item) {
  if (!item) return false;
  if (item.type === "weapon") return true;
  if (item.type !== "power") return false;
  if(item.name==='Molecular Destabilization'&&item.system?.powerSet==='Super-Speed')return true;
  const roll = resolvePowerRoll(item);
  return Boolean(roll.attack || (!roll.checkOnly && roll.canRoll &&
    (item.system?.attackKind || item.system?.attackTarget)));
}
