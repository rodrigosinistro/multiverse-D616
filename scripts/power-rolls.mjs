/**
 * Multiverse-D616 0.2.10: explicit, conservative mappings of powers which
 * describe action checks but had no roll metadata.  No prose scraping is
 * performed at runtime: optional checks and non-damaging checks are kept
 * separate from attacks which deal damage.
 *
 * DataModel fields on Items override these defaults, so homebrew items
 * remain configurable from their sheets.
 */
const POWER_ROLLS = Object.freeze({
  // Regular action checks against another character's defense.
  'Detect Lie': { ability: 'ego', attackTarget: 'ego', checkOnly: true },
  'Disrupt Nerves': { ability: 'ego', attackTarget: 'res', checkOnly: true },
  // v0.2.121: catalog legacy marks these emotion/telepathy checks as
  // damaging attacks without a defense; all four resolve Ego vs Ego
  // and describe effects without direct damage. Keep Actor Items unchanged.
  'Control Emotion': { ability: 'ego', attackTarget: 'ego', checkOnly: true },
  'Control Group Emotion': { ability: 'ego', attackTarget: 'ego', checkOnly: true },
  'Sense Emotion': { ability: 'ego', attackTarget: 'ego', checkOnly: true },
  'Sway Emotion': { ability: 'ego', attackTarget: 'ego', checkOnly: true },
  // v0.2.123 — stage 2 audit: explicit non-damaging opposed checks.
  // Keep source Items intact, including powers with a legacy attackKind.
  'Command Animal': { ability: 'ego', attackTarget: 'ego', checkOnly: true, optional: true },
  'Time Travel Other': { ability: 'ego', attackTarget: 'vig', checkOnly: true },
  'Dimensional Travel Other': { ability: 'ego', attackTarget: 'vig', checkOnly: true },
  'Multiversal Travel Other': { ability: 'ego', attackTarget: 'vig', checkOnly: true },
  'Webcasting': { ability: 'agl', attackTarget: 'agl', checkOnly: true },
  'Speed Blast': { ability: 'agl', attackTarget: 'agl', checkOnly: true },
  'Steal Power': { ability: 'ego', attackTarget: 'ego', checkOnly: true },
  'Steal Powers': { ability: 'ego', attackTarget: 'ego', checkOnly: true },
  // A Shield Bearer reaction gives an attacker Trouble and temporarily
  // removes access to the thrown shield. Its description calls for no roll.
  'Hurled Shield Deflection': { ability: 'agl', attackTarget: 'agl', noRoll: true },
  // The Martial Arts and Super-Strength variants share the name and identical
  // two-target all-or-nothing damage semantics (see targeting validation).
  'Banging Heads': { ability: 'mle', attackTarget: 'mle', attack: true, damageType: 'health' },
  // Damaging attacks imported as attack:false. Secondary effects remain
  // under existing mechanics / Narrator control (Brain Drain Focus recovery).
  'Supernova': { ability: 'ego', attackTarget: 'res', attack: true, damageType: 'health' },
  'Brain Drain': { ability: 'ego', attackTarget: 'vig', attack: true, damageType: 'focus' },
  'Leech Life': { ability: 'ego', attackTarget: 'res', attack: true, damageType: 'health' },
  // Dispel Spell is an opposed Ego check, never a damage roll.
  'Dispel Spell': { ability: 'ego', attackTarget: 'ego', checkOnly: true },
  'Blink Defense': {ability:'ego',checkOnly:true,edgeMode:'edge'},
  'Molecular Destabilization': {ability:'mle',attackTarget:'mle',checkOnly:true},
  'Dampen Power': { ability: 'ego', attackTarget: 'ego', checkOnly: true },
  // Quick Toss is a ranged Agility attack. Only the struck target rolls
  // against Agility; the thrown creature takes normal damage even on a miss.
  'Quick Toss': {ability:'agl',attackTarget:'agl',attack:true,damageType:'health'},
  // Lot 12: the *grappling* mode of Body Sphere rolls Agility vs Agility;
  // the group protection mode returns before any roll is generated.
  'Body Sphere': {ability:'agl',attackTarget:'agl',checkOnly:true},

  'Elemental Grab': { ability: 'ego', attackTarget: 'mle', checkOnly: true },
  'Telekinetic Grab': { ability: 'log', attackTarget: 'mle', checkOnly: true },
  'Webgrabbing': { ability: 'agl', attackTarget: 'agl', checkOnly: true },
  'Crimson Bands of Cyttorak': { ability: 'ego', attackTarget: 'mle', checkOnly: true, edgeMode:'edge' },
  'Elemental Barrier': { ability: 'agl', attackTarget: 'agl', checkOnly: true },
  'Telekinetic Barrier': { ability: 'log', attackTarget: 'agl', checkOnly: true },
  'Telekinetic Sphere': { ability: 'log', attackTarget: 'agl', checkOnly: true, fantasticDamage: true },
  // v0.2.15 — different on-hit/damage semantics for the four advanced powers.
  'Elemental Prison': { ability: 'ego', attackTarget: 'agl', checkOnly: true, fantasticDamage: true },
  'Elemental Sphere': { ability: 'ego', attackTarget: 'agl', checkOnly: true, fantasticDamage: true },
  'Elemental Suffocation': { ability: 'ego', attackTarget: 'res', attack: true },
  'Elemental Push': { ability: 'ego', attackTarget: 'agl', checkOnly: true, fantasticDamage: true },
  'Command': { ability: 'log', attackTarget: 'log', checkOnly: true },
  'Shut Down Powers': { ability: 'ego', attackTarget: 'ego', checkOnly: true },
  'Jinx You': { ability: 'mle', attackTarget: 'mle', checkOnly: true, fantasticDamage: true },
  // Other-side resistance, only when the target resists or the narrative
  // circumstances require a check.  The player can still activate normally.
  'Swap Items': { ability: 'ego', attackTarget: 'vig', checkOnly: true, optional: true },
  'Swap Places': { ability: 'ego', attackTarget: 'vig', checkOnly: true, optional: true },
  'Sense Supernatural': { ability: 'ego', attackTarget: 'vig', checkOnly: true, optional: true },
  'Winds of Watoomb': { ability: 'ego', attackTarget: 'ego', checkOnly: true, optional: true },
  'Machine Telepathy': { ability: 'log', checkOnly: true, optional: true },
  'Telespot': { ability: 'agl', attackTarget: 'agl', checkOnly: true, optional: true },
  'Images of Ikonn': { ability: 'ego', checkOnly: true, optional: true },
  // Fixed target numbers: these are action checks, never damage rolls.
  'Understand Code': { ability: 'log', targetNumber: 13, checkOnly: true },
  'Understand Body Language': { ability: 'log', targetNumber: 13, checkOnly: true },
  'Understand Unusual Communication': { ability: 'log', targetNumber: 13, checkOnly: true },
  'Understand Sign Language': { ability: 'log', checkOnly: true }, // source has a missing TN
  'Cure-All': { ability: 'ego', targetNumber: 12, checkOnly: true },
  'Restore': { ability: 'ego', targetNumber: 20, checkOnly: true },
  'Resurrect': { ability: 'ego', checkOnly: true }, // variable TN: 10 + hours dead
  'Protection Hex': { ability: 'ego', checkOnly: true }, // result becomes a defense
  // Damaging attacks whose source catalog accidentally omitted the dice info.
  // v0.2.64: legacy catalog incorrectly marks Elemental Ricochet as nonattack.
  'Elemental Ricochet': { ability: 'agl', attackTarget: 'agl', attack: true, damageType:'health' },
  'Razorwebs': { ability: 'agl', attackTarget: 'agl', attack: true },
  'Wisecracker': { ability: 'ego', attackTarget: 'ego', attack: true, damageType: 'focus' },
  'Hellfire Chains': { ability: 'ego', attackTarget: 'ego', attack: true },
  // v0.2.62: source is Ego vs Agility Health attack; legacy item says attack:false.
  'Flames of the Faltine': { ability: 'ego', attackTarget: 'agl', attack: true, damageType:'health' },
  'Corrupting Touch': { ability: 'mle', attackTarget: 'mle', attack: true },
  // v0.2.47 — these catalog entries describe damaging attacks but the
  // imported legacy data incorrectly sets attack:false or omits damageType.
  // Runtime mapping repairs the attack workflow without rewriting compendiums
  // or any Actor's customized Item.
  'Headshot': { ability: 'agl', attackTarget: 'agl', attack: true, damageType:'health' },
  'Double Tap': { ability: 'agl', attackTarget: 'agl', attack: true, damageType:'health' },
  'Penance Stare': { ability: 'ego', attackTarget: 'ego', attack: true, damageType:'focus' },
  'Elemental Barrage': { ability: 'ego', attackTarget: 'res', attack: true, damageType:'health' },
  // v0.2.57 — these three attacks are Focus damage AFTER the target's
  // Health DR.  Their imported data is inconsistent (Suppressive Fire says
  // Health; Covering/Return Fire were imported as nonattacks). Explicitly
  // repair just these legacy shapes, never arbitrary power descriptions.
  'Suppressive Fire': { ability: 'agl', attackTarget: 'vig', attack: true, damageType:'focus' },
  'Covering Fire': { ability: 'agl', attackTarget: 'vig', attack: true, damageType:'focus' },
  'Return Fire': { ability: 'agl', attackTarget: 'vig', attack: true, damageType:'focus' },
  // Already rolls in older copies but is a non-damaging opposed test.
  'Domination': { ability: 'log', attackTarget: 'log', checkOnly: true, edgeMode: 'trouble' },
  'Flare': { ability: 'ego', attackTarget: 'vig', checkOnly: true, fantasticDamage: true },
  // Legacy Deafen has attack:false; only the Fantastic causes regular damage.
  'Deafen': { ability: 'ego', attackTarget: 'vig', checkOnly: true, fantasticDamage: true },
  'Dazzle': { ability: 'ego', attackTarget: 'vig', checkOnly: true, fantasticDamage: true },
  'Edit Memory': { ability: 'log', attackTarget: 'log', checkOnly: true },
  'Memory Blip': { ability: 'log', attackTarget: 'log', checkOnly: true },
  'Orders': { ability: 'log', attackTarget: 'log', checkOnly: true },
});

export const POWER_ROLL_RULES = POWER_ROLLS;
const ABILITIES = new Set(['mle', 'agl', 'res', 'vig', 'ego', 'log']);
export function normalizeRollAbility(value) {
  const source = String(value ?? '').trim().toLowerCase();
  const aliases = { melee:'mle', agility:'agl', resilience:'res', vigilance:'vig', logic:'log' };
  const key = aliases[source] ?? source;
  return ABILITIES.has(key) ? key : null;
}

/** The published sign-language check has no opponent or specified TN.
 * Preserve an explicitly configured opposed check, but never let unrelated
 * marked targets turn the canonical unopposed check into a targeted roll. */
export function isUnopposedSignLanguageCheck(item,roll=resolvePowerRoll(item)){
  return item?.type==='power'&&item.name==='Understand Sign Language'&&
    item.system?.powerSet==='Translation'&&roll.checkOnly&&!roll.attack&&!roll.attackTarget;
}

export function resolvePowerRoll(item) {
  const data = item?.system ?? {};
  const isPower = item?.type === 'power';
  const mapped = isPower ? POWER_ROLLS[String(item?.name ?? '').trim()] : null;
  // Some old Crimson Bands entries mistakenly use Logic vs Logic instead of
  // Ego vs Melee. Correct only that known legacy combination, while leaving
  // manually customized values under the Narrator's control.
  const legacyCrimson=isPower && item.name==='Crimson Bands of Cyttorak' &&
    normalizeRollAbility(data.ability)==='log' && normalizeRollAbility(data.attackTarget)==='log';
  // Lote 42: the original Whirling Frenzy was shipped as Agility vs Agility.
  // Repair that exact legacy pair at roll time (including owned/copied Items).
  // Mixed or otherwise customized values and other power sets stay untouched.
  const legacyWhirling=isPower && item.name==='Whirling Frenzy' && data.powerSet==='Melee Weapons' &&
    normalizeRollAbility(data.ability)==='agl' && normalizeRollAbility(data.attackTarget)==='agl';
  // v0.3.2: recognize the canonical families, including legacy owned copies.
  const esp=isPower && item.name==='ESP' && data.powerSet==='Telepathy' && !data.attack;
  const legacyEsp=esp && normalizeRollAbility(data.ability)==='log' &&
    normalizeRollAbility(data.attackTarget)==='log';
  const language=isPower && data.powerSet==='Translation' &&
    ['Understand Spoken Language','Understand Written Language'].includes(item.name);
  const legacyLanguage=language && !data.attack &&
    normalizeRollAbility(data.ability)==='log' && !normalizeRollAbility(data.attackTarget) &&
    !(Number(data.rollTargetNumber)>0);
  const ability = legacyCrimson ? 'ego' : legacyWhirling ? 'mle' :
    normalizeRollAbility(data.ability) ?? normalizeRollAbility(mapped?.ability);
  // Covering Fire was shipped with an incorrect Agility defense; its
  // actual source rule is Agility vs Vigilance. Leave a custom defense in
  // an edited Actor Item untouched unless it matches the broken default.
  const legacyCover=isPower && item.name==='Covering Fire' &&
    normalizeRollAbility(data.attackTarget)==='agl';
  const attackTarget = legacyCrimson || legacyWhirling ? 'mle' : legacyCover || legacyEsp ? 'vig' :
    normalizeRollAbility(data.attackTarget) ?? normalizeRollAbility(mapped?.attackTarget);
  const targetNumber = legacyLanguage ? 13 : Math.max(0, Number(data.rollTargetNumber ?? mapped?.targetNumber ?? 0) || 0);
  const checkOnly = isPower && (Boolean(data.powerCheck) || Boolean(mapped?.checkOnly) || esp || (language && !data.attack));
  const attack = Boolean(mapped?.attack || data.attack) && !checkOnly;
  // The source says the effects deal Focus damage after applying Health DR.
  // In particular, the legacy Suppressive Fire document incorrectly says
  // damageType=health. A homebrew/edited explicit type is respected unless
  // it is the exact imported legacy value on that canonical power.
  const focusCover=isPower && ['Suppressive Fire','Covering Fire','Return Fire'].includes(String(item?.name??'').trim());
  const legacyFocusType=focusCover && (!data.damageType ||
    (item.name==='Suppressive Fire' && String(data.damageType).trim().toLowerCase()==='health'));
  return {
    ability, attackTarget, targetNumber,
    checkOnly, attack, optional: Boolean(mapped?.optional || esp), fantasticDamage: Boolean(mapped?.fantasticDamage),
    damageType: legacyFocusType ? 'focus' : (data.damageType || mapped?.damageType || ''),
    edgeMode: String((legacyCrimson ? mapped?.edgeMode : data.attackEdgeMode) || mapped?.edgeMode || '').trim().toLowerCase(),
    canRoll: Boolean(ability) && !(isPower && mapped?.noRoll),
  };
}

/** No Marvel-die natural 1 alone is an automatic hit. */
export function checkPowerOutcome(total, target, { fantastic = false, ultimate = false } = {}) {
  const tn = Number(target);
  if (!Number.isFinite(tn) || tn <= 0) return null;
  const success = (Number(total) >= tn) || Boolean(ultimate);
  return {
    success,
    fantastic: Boolean(fantastic),
    label: success ? (fantastic ? 'SUCESSO FANTÁSTICO' : 'SUCESSO')
      : (fantastic ? 'FALHA FANTÁSTICA' : 'FALHA'),
  };
}

/** Only a real, natural 6-M-6 is an automatic Ultimate Fantastic success. */
export function hasNaturalUltimateFantastic(roll, fantastic) {
  if (!fantastic || roll?.options?.ultimateFantasticApplied || roll?.options?.forceMarvelM || roll?.options?.combatTrickery) return false;
  const dice = roll?.dice ?? [];
  const face = d => {
    const active = d?.results?.find(r => r.active && !r.discarded) ?? d?.results?.[0];
    return Number(active?.result ?? d?.result);
  };
  return dice.length >= 3 && face(dice[0]) === 6 && face(dice[2]) === 6;
}

/** Focus after Health DR for the three covering-fire attacks.
 * Default Focus attacks keep Focus DR; ordinary Health attacks keep Health DR.
 */
export function powerDamageReductionCategory(powerName, damageType) {
  const name=String(powerName??'').trim();
  if(['Suppressive Fire','Covering Fire','Return Fire'].includes(name) &&
      String(damageType??'').trim().toLowerCase()==='focus')return 'health';
  return String(damageType??'').trim().toLowerCase()==='focus'?'focus':'health';
}

/** Lote 42 — the successful Disrupt Person Health hit ignores all DR.
 * The value is local to this damage entry, never written to the target.
 * Shields/barriers and reactive protections still resolve independently.
 */
export function disruptPersonHealthDr(item,dr,{outcome,category}={}) {
  const applies=item?.type==='power' && item.name==='Disrupt Person' &&
    item.system?.powerSet==='Phasing' && category==='health' && outcome?.success===true &&
    !outcome.pending;
  return applies ? {effectiveDr:0,ignored:Math.max(0,Number(dr)||0),bypass:true} :
    {effectiveDr:dr,ignored:0,bypass:false};
}
