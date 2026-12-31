import {lightningAllocation} from './lightning-actions.mjs';
import {nativeReactionScopes} from './native-scoped-reactions.mjs';
import {passivePowerBenefits} from '../custom-automations.mjs';
/**
 * Multiverse-D616: resource maximums derived from owned traits.
 * The actor's item collection is authoritative; embedded grants nested inside
 * an Occupation/Origin are not counted again if the trait is already owned.
 */
function canonicalName(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function hasCombatReflexes(actor) {
  const items = actor?.items;
  if (!items) return false;
  const iterable = typeof items.values === "function" ? items.values() : items;
  return Array.from(iterable ?? []).some((item) =>
    item?.type === "trait" &&
    ["combat reflexes", "reflexos de combate"].includes(canonicalName(item?.name))
  );
}

/** Combat Reflexes grants one additional Reaction each round. */
export function genericReactionMaximum(actor,mode=null) {
  return (hasCombatReflexes(actor) ? 2 : 1) + passivePowerBenefits(actor).extraReactions + lightningAllocation(actor,mode).reaction;
}
export function actorReactionMaximum(actor,mode=null) {
  return genericReactionMaximum(actor,mode) + nativeReactionScopes(actor).length;
}

/**
 * Use the live maximum even when an old Combatant flag had cached a different
 * maximum. This fixes existing actors without a destructive data migration.
 */
export function resolveTurnResourceState(state, actor,mode=state?.lightningMode) {
  return { ...state, actionMax: 1 + passivePowerBenefits(actor).extraActions + lightningAllocation(actor,mode).action, reactionMax: actorReactionMaximum(actor,mode) };
}
