import {claimTelekineticBinding} from './combat-preflight-approval.mjs';
import {validatePowerTargets,validatePowerRecipients} from './power-target-rules.mjs';
import {powerSuppressed} from './power-control-rules.mjs';
import {suppressFantastic,boostSuccessfulOutcome} from './power-control-rules.mjs';
import { teamFantasticForTarget } from './team-maneuvers-effects.mjs';
import { automationEnabled } from './automation-settings.mjs';
import {hasEquipmentPermanentPower} from './equipment-permanent-effects.mjs';
import {endUnneededHellfireConcentration} from './held-concentration.mjs';
import { crossingRegions } from './elemental-area-geometry.mjs';
import { powerGrabStatusFor, POWER_GRABBED_STATUS } from './power-grabbed.mjs';
import {adjudicateTargetOutcome, rollSignature, MULTI_TARGET_DECISION_KEY} from './multi-target-combat.mjs';
/** Multiverse-D616 v0.2.11 — rule-driven power conditions for Foundry v14.
 * Only explicit, deterministic effects are automated.  Each condition belongs
 * to the originating roll card and never overwrites manually-added conditions.
 * The primary active GM owns all authoritative target and effect changes.
 */
import { checkPowerOutcome, hasNaturalUltimateFantastic } from './power-rolls.mjs';
import { getElementalFantasticMetadata, getElementalFantasticRule } from './elemental-fantastic.mjs';
const SYSTEM = 'multiverse-d616';
const FLAG = 'powerCondition';
const C = (status, on = 'success', expires = null, extras = {}) => ({status, on, expires, ...extras});
export const POWER_CONDITIONS = Object.freeze({
  'Disrupt Nerves': [C('stunned','success','round'), C('prone','fantastic')],
  'Flare': [C('blinded','success','turn')],
  'Dazzle': [C('blinded','success','turn')],
  // The attack is available ONLY on turns AFTER the Valtorr fog is created.
  // A Fantastic success doubles the default damage and blinds for one turn.
  'Vapors of Valtorr': [C('blinded','fantastic','turn')],
  // Deafen succeeds without damage; its Fantastic additionally opens the normal DAMAGE card.
  'Deafen': [C('deafened','success','turn')],
  // Hex Bolt is a Health attack; only a GM-confirmed Fantastic places a
  // one-round Trouble effect. Keep the effect scoped to the original roll.
  'Hex Bolt': [C(null,'fantastic','round',{label:'Desvantagem — Hex Bolt'})],
  'Wisecracker': [C('stunned','fantastic','round')],
  'Razorwebs': [C('bleeding','fantastic')],
  'Shield Bash': [C('prone','fantastic')],
  'Hurled Shield Bash': [C('prone','fantastic')],
  'Rico-Shield': [C('prone','fantastic')],
  'Clobber': [C('prone','fantastic')],
  // v0.2.68 — both versions of Banging Heads knock each target prone on a Fantastic.
  // Wait for the Narrator's individual damage confirmation as with Clobber.
  'Banging Heads': [C('prone','fantastic')],
  'Leg Sweep': [C('prone'), C('stunned','fantastic','turn')],
  // Speed Blast affects the HIT TARGET: stunned on success and additionally
  // prone on Fantastic success. Never knock down the attacker.
  'Speed Blast': [C('stunned','success','turn'), C('prone','fantastic')],
  'Webcasting': [C('paralyzed'), C('pinned','fantastic')],
  'Elemental Grab': [C('grabbed','success',null,{concentration:true}), C('pinned','fantastic',null,{concentration:true})],
  'Telekinetic Grab': [C('grabbed','success',null,{concentration:true}), C('pinned','fantastic',null,{concentration:true})],
  'Webgrabbing': [C('grabbed'), C('pinned','fantastic')],
  'Crimson Bands of Cyttorak': [C('paralyzed','success',null,{concentration:true}), C('pinned','fantastic',null,{concentration:true})],
  // The wall has no generic condition on a regular success, but its
  // Fantastic elemental special effect is resolved below.
  'Elemental Barrier': [],
  'Telekinetic Barrier': [C('paralyzed','fantastic','turn')],
  'Telekinetic Sphere': [],
  // A prison is an area barrier, NOT the same as the Pinned status.
  // Its custom M badge records containment while the caster concentrates.
  'Elemental Prison': [C(null,'success',null,{concentration:true,label:'Dentro da Prisão Elemental'})],
  'Elemental Sphere': [], // unwanted creatures are moved out by GM after a hit
  'Elemental Suffocation': [C('pinned','fantastic')],
  'Elemental Push': [C('prone','fantastic')],
  'Thunder': [C('deafened'), C('stunned','fantastic','round')],
  'Mists of Morpheus': [C('stunned','success',null,{concentration:true}), C(null,'fantastic',null,{concentration:true,label:'Sono profundo'})],
  'Coiling Crush': [C('paralyzed','success',null,{concentration:true})],
  'Icy Tendrils of Ikthalon': [C('paralyzed','fantastic')],
  'Hellfire Chains': [C('grabbed','fantastic',null,{concentration:true}), C('paralyzed','fantastic',null,{concentration:true})],
  'Ground-Shaking Stomp': [C('prone','fantastic')],
  'Grappling Technique': [C('grabbed'), C('pinned','fantastic')],
  'Body Sphere': [C('grabbed','success',null,{concentration:true}), C('pinned','fantastic',null,{concentration:true})],
  'Spin & Throw': [C('prone'), C('pinned','fantastic'), C('stunned','fantastic','turn')],
  // Keep the existing indices (including self-prone) for already recorded effects.
  'Leaping Leglock': [C('grabbed'), C('stunned','fantastic','turn'), C('prone','success',null,{self:true}), C('prone')],
  // v0.2.45 — explicit attack consequences, reconciled only AFTER the GM
  // confirms the corresponding damage card. Damage formulas, optional
  // follow-up attacks and narrative choices remain with their own engines/GM.
  'Smash': [C('stunned','fantastic','round')],
  'Reverse Punch': [C('stunned','fantastic','round')],
  'Telekinetic Attack': [C('stunned','fantastic','round')],
  'Disrupt Person': [C('stunned','fantastic','round')],
  'Bolts of Balthakk': [C('stunned','fantastic','turn')],
  'Focused Strike': [C('stunned','fantastic','turn')],
  'Mental Punch': [C('stunned','fantastic','turn')],
  'Telepathic Blast': [C('stunned','fantastic','turn')],
  // These two only stun if actual Health is lost AFTER reductions.
  'Venom Bash': [C('stunned','fantastic','round',{requiresDamage:true,damageCategory:'health'})],
  'Venom Blast': [C('stunned','fantastic','round',{requiresDamage:true,damageCategory:'health'})],
  'Point-Blank Parry': [C('bleeding','fantastic')],
  'Telekinetic Toss': [C('prone','fantastic')],
  'Quick Toss': [C('prone','fantastic')],
  'Flying Double Kick': [C('prone','fantastic')],
  'Dance of Death': [C('bleeding','fantastic')],
  'Orchestra of Overkill': [C('bleeding','fantastic')],
  'Unrelenting Smash': [C('prone','fantastic')],
  // v0.2.47 — further deterministic consequences from the power catalog.
  // Venom Burst knocks a target Prone on any hit, even a normal success
  // without damage. Its Fantastic-only half-Health damage remains a separate
  // manual damage decision; this condition does not invent damage.
  'Venom Burst': [C('prone')],
  'Headshot': [C('stunned','success','round',{requiresDamage:true})],
  'Penance Stare': [C('paralyzed','fantastic','turn')],
  'Double Tap': [C('bleeding','fantastic')],
  'Growing Attack': [C('stunned','fantastic','round')],
  'Snap Shooting': [C('bleeding','fantastic')],
  'Spider-Strike': [C('paralyzed','fantastic')],
  // v0.2.57 — Catalog-defined secondary Fantastic consequences.  These
  // effects wait for GM damage confirmation, and ranged cover-fire only
  // stuns after a REAL loss of Focus (not merely an attack that hit).
  'Crushing Grip': [C('pinned','fantastic')],
  'Telekinetic Crush': [C('pinned','fantastic')],
  'Suppressive Fire': [C('stunned','fantastic','turn',{requiresDamage:true,damageCategory:'focus'})],
  'Covering Fire': [C('stunned','fantastic','round',{requiresDamage:true,damageCategory:'focus'})],
  'Return Fire': [C('stunned','fantastic','turn',{requiresDamage:true,damageCategory:'focus'})],
});
const ICONS = Object.freeze({stunned:'stunned', prone:'prone', blinded:'blinded', bleeding:'bleeding', paralyzed:'paralyzed', pinned:'restrained', grabbed:'grappled', deafened:'deafened'});
const VENOM_SWORD_RULES = Object.freeze([C('stunned','fantastic','turn',{requiresDamage:true,damageCategory:'health'})]);
export function venomSwordConditionRules(outcome,confirmedDamage){
  if(!outcome?.success||!outcome?.fantastic)return [];
  return filterDamageDependentRules(VENOM_SWORD_RULES,confirmedDamage);
}
const swordAttackFromMessage=(message,item)=>{
  const snap=message?.getFlag?.(SYSTEM,'nativeVenomSword');
  const marker=item?.flags?.[SYSTEM]?.nativeVenomSwordWeapon;
  return snap?.version===1&&item?.type==='weapon'&&item.id===snap.weaponId&&
    marker?.version===1&&marker.sourceItemId===snap.sourcePowerId;
};
const LABELS = Object.freeze({stunned:'Atordoado', prone:'Caído', blinded:'Cego', bleeding:'Sangrando', paralyzed:'Paralisado', pinned:'Imobilizado', grabbed:'Agarrado', deafened:'Surdo', ablaze:'Em Chamas', surprised:'Surpreso', poisoned:'Envenenado', corroding:'Corroído', frightened:'Amedrontado'});
// These are damaging attacks.  Do not apply their status effects until the
// Narrator confirms damage on the damage card.  Non-damaging checks, holds,
// area debuffs and effects that do not require a damage card stay immediate.
export const DAMAGE_CONFIRMATION_POWERS = new Set([
  'Wisecracker','Razorwebs','Shield Bash','Hurled Shield Bash','Rico-Shield',
  'Clobber','Banging Heads','Leg Sweep','Grappling Technique','Spin & Throw','Leaping Leglock',
  'Ground-Shaking Stomp','Hellfire Chains','Icy Tendrils of Ikthalon',
  'Elemental Prison','Elemental Sphere','Elemental Suffocation','Elemental Push',
  // All the following require a real, GM-confirmed DAMAGE card first.
  'Smash','Reverse Punch','Telekinetic Attack','Disrupt Person',
  'Bolts of Balthakk','Focused Strike','Mental Punch','Telepathic Blast',
  'Venom Bash','Venom Blast','Point-Blank Parry','Telekinetic Toss',
  'Quick Toss','Flying Double Kick','Dance of Death','Orchestra of Overkill','Unrelenting Smash',
  'Headshot','Penance Stare','Double Tap','Growing Attack','Snap Shooting','Spider-Strike',
  'Hex Bolt','Vapors of Valtorr','Crushing Grip','Telekinetic Crush','Suppressive Fire','Covering Fire','Return Fire',
]);
export function mustConfirmPowerDamage(power) {return DAMAGE_CONFIRMATION_POWERS.has(String(power??'').trim());}
// Damage Reduction prevents damage, not necessarily an effect explicitly
// triggered by a successful attack.  Only powers with an explicit
// 'requiresDamage' prerequisite depend on the final positive damage amount.
export function filterDamageDependentRules(rules, damageResult) {
  // Compatibility: older callers pass the numeric delta, whereas new damage
  // confirmations also supply Health/Focus. Never turn a Focus hit into the
  // Health-based stun of Venom Bash/Blast (or vice versa).
  const delta=Number(damageResult?.delta ?? damageResult);
  const category=typeof damageResult==='object' && damageResult!==null
    ?String(damageResult.category??'').trim().toLowerCase():'';
  return rules.filter(rule=>!rule.requiresDamage ||
    (Number.isFinite(delta) && delta>0 &&
     (!rule.damageCategory || category===rule.damageCategory)));
}


/** Resolve non-damaging Fantastic elemental effects using the SAME elemental
 * table used by damaging powers. No DAMAGE card is required for Elemental Grab
 * or Elemental Barrier. Earth / Force use the existing custom elemental flags,
 * so the movement and Trouble engines react to them automatically.
 * Normal conditions and Fantastic extras deliberately coexist.
 */
const INSTANT_ELEMENTAL_SPECIAL_POWERS = new Set(['Elemental Grab','Elemental Barrier','Elemental Prison','Elemental Sphere','Elemental Suffocation','Elemental Push']);
export function elementalSpecialForPower(item, sourceActor, outcome, standardRules = []) {
  if (!automationEnabled('elementalEffects')) return [];
  if(!outcome?.success || !outcome?.fantastic || !INSTANT_ELEMENTAL_SPECIAL_POWERS.has(item?.name)) return [];
  const metadata=getElementalFantasticMetadata(item,sourceActor);
  if(metadata?.key && !automationEnabled('elementalEffects',undefined,`element:${metadata.key}`))return [];
  const rule=getElementalFantasticRule(metadata?.key);
  if(!rule || rule.noteOnly) return [];
  const status=rule.statusId===POWER_GRABBED_STATUS?'grabbed':rule.statusId?.startsWith('mmrpg.') ? rule.statusId.slice(6) : null;
  // Plants and Iron would duplicate Grabbed/Pinned from this same card.
  if(status && standardRules.some(r=>r.status===status)) return [];
  return [{
    status, on:'fantastic', expires:rule.rounds ? 'round':null,
    custom:rule.custom??null, element:metadata.key, elementLabel:rule.label,
    effectText:rule.text, _id:100, elementalSpecial:true,
  }];
}

export function normalizeConditionDefense(ability, actor) {
  let key = String(ability??'').trim().toLowerCase();
  const aliases = {melee:'mle',agility:'agl',resilience:'res',vigilance:'vig',logic:'log'};
  key = aliases[key] ?? key;
  const items = values(actor?.items);
  const trait = name => items.some(i=>{
    if(!i || !['trait','power'].includes(i.type) || powerSuppressed(i))return false;
    const n=String(i.name??'').trim().toLowerCase(), want=name.toLowerCase();
    return n===want || n.startsWith(want+' ');
  }) || hasEquipmentPermanentPower(actor,name);
  if(key==='agl' && trait('Brawling')) return 'mle';
  if(key==='mle' && trait('Evasion')) return 'agl';
  if(key==='log' && trait('Wisdom')) return 'ego';
  if(key==='ego' && trait('Integrity')) return 'log';
  return key;
}

export function getMarvelOutcome(roll, defense, {message=null,targetActor=null}={}) {
  if (!roll || !Number.isFinite(Number(roll.total))) return null;
  const first = roll.terms?.[0];
  const pool = first?.roll?.terms?.[0]?.rolls ? first.roll.terms[0] : (first?.rolls ? first : null);
  const mRoll = pool?.rolls?.[1];
  const marvel = (mRoll?.dice??[]).find(d=>/marvel/i.test(d?.constructor?.name??'')) ??
    (mRoll?.terms??[]).find(d=>/marvel/i.test(d?.constructor?.name??'')) ??
    mRoll?.dice?.[0] ?? mRoll?.terms?.[0];
  const results = (marvel?.results??[]).filter(r=>r.active && !r.discarded);
  const fantastic = results.length ? results.some(r=>Number(r.result)===1) : Boolean(roll.isFantastic);
  // Rolls with a nested PoolTerm can keep the three original dice there,
  // rather than expose all three through roll.dice at the top level.
  const face = r => Number((r?.dice?.[0]?.results??[]).find(x=>x.active&&!x.discarded)?.result ?? r?.dice?.[0]?.result ?? NaN);
  const naturalPool = fantastic && pool?.rolls?.length >= 3 &&
    face(pool.rolls[0])===6 && face(pool.rolls[2])===6 &&
    !roll.options?.forceMarvelM && !roll.options?.ultimateFantasticApplied &&
    !roll.options?.combatTrickery;
  const dampened=suppressFantastic(roll,message);
  const ultimate = !dampened&&(naturalPool || hasNaturalUltimateFantastic(roll, fantastic));
  const adjustment=dampened?null:teamFantasticForTarget(roll,message,targetActor);
  const outcome=checkPowerOutcome(Number(roll.total)+(adjustment?.delta??0), defense,
    {fantastic:!dampened&&(fantastic||Boolean(adjustment)), ultimate});
  // Carry the natural 6-M-6 signal through GM target adjudication. It is an
  // unconditional success, not a result requiring Trouble/target decisions.
  return boostSuccessfulOutcome(outcome && ultimate ? {...outcome,ultimate:true} : outcome,roll,message);
}
export function conditionsForOutcome(power, outcome, { self = false } = {}) {
  if (!outcome?.success) return [];
  return (POWER_CONDITIONS[String(power??'').trim()]??[]).filter(rule=>
    Boolean(rule.self)===Boolean(self) && (rule.on==='success' || (rule.on==='fantastic' && outcome.fantastic))
  );
}
function values(coll){return Array.from(coll?.contents??coll?.values?.()??coll??[]);}
function actorEffects(actor){return values(actor?.effects);}
function effectFlag(effect){return effect?.flags?.[SYSTEM]?.[FLAG]??null;}
function findConditionEffects(actor, messageId, recipientUuid) {
  return actorEffects(actor).filter(e=>{
    const f=effectFlag(e); return f?.messageId===messageId && f?.recipientUuid===recipientUuid;
  });
}
function activeGM() {
  const active=game.users?.activeGM;
  return !!game.user?.isGM && (!active || game.user.id===active.id);
}
function combatants(combat){return values(combat?.combatants);}
function combatantFor(combat, actor, tokenDoc) {
  return combatants(combat).find(c=>c.tokenId===tokenDoc?.id && c.sceneId===tokenDoc?.parent?.id) ??
    combatants(combat).find(c=>c.actor?.uuid===actor?.uuid)??null;
}
function position(combat){return `${combat?.round??0}:${combat?.turn??0}:${combat?.combatant?.id??''}`;}
function conditionFlags(message, sourceActor, targetActor, recipientUuid, rule, ruleIndex, sourceConcEffect, casterToken) {
  const combat=game.combat?.started ? game.combat : null;
  const anchorActor=rule.expires==='round' ? sourceActor : targetActor;
  // A single linked Actor can have multiple tokens participating in the same
  // combat. Anchor target-turn conditions to the exact token which was hit.
  const tokenMatch=/^Scene\.([^.]+)\.Token\.([^.]+)/.exec(String(recipientUuid??''));
  const targetToken=tokenMatch ? game.scenes?.get?.(tokenMatch[1])?.tokens?.get?.(tokenMatch[2]) : null;
  const anchorToken=rule.expires==='round' ? casterToken : targetToken;
  const anchorId=combatantFor(combat,anchorActor,anchorToken)?.id??null;
  const origin=rule.restraintOrigin;
  return {
    messageId: message.id, sourceActorUuid: sourceActor.uuid, sourceTokenUuid:casterToken?.uuid??null, recipientUuid,
    sourceItemId: message.getFlag(SYSTEM,'itemId'), powerName: sourceActor?.items?.get?.(message.getFlag(SYSTEM,'itemId'))?.name??null, status: rule.status,
    ruleIndex, status:rule.status??null, element:rule.element??null, custom:rule.custom??null,
    combatId: combat?.id??null, initialPosition:combat?position(combat):'',
    anchorId,
    expires:rule.expires??null,
    // Uma condição de 1 turno aplicada DURANTE o turno do próprio alvo
    // já começa a contar nesse turno (inclusive por Reações).
    witnessedTargetTurn: rule.expires==='turn' && combat?.combatant?.id===anchorId
      ? position(combat) : '',
    concentrationEffectId: origin?.concentrationEffectId??(rule.concentration ? sourceConcEffect?.id??null : null),
    ...(origin?{restraintOrigin:origin}:{}),
  };
}
async function createCondition(actor, status, flags, itemName, rule = {}){
  const statusId=powerGrabStatusFor({status,powerName:itemName,elementalSpecial:rule.elementalSpecial,element:rule.element});
  const obj=statusId ? (Array.isArray(CONFIG.statusEffects)
    ? CONFIG.statusEffects.find(s=>s?.id===statusId)
    : CONFIG.statusEffects?.[statusId]) : null;
  // The system deliberately uses the M icon for its status badges.  In
  // Foundry v14 the default CONDITIONAL icon visibility can hide an effect
  // with no native duration, even if the status is present in the actor.
  const registered=obj?.img??obj?.icon??'';
  const img=registered || `systems/${SYSTEM}/icons/m.svg`;
  // v14 default effect-time arithmetic differs from target-turn expiry.
  // Store timing in flags, letting our combat hooks own the exact expiration.
  const duration={};
  const special=Boolean(rule.elementalSpecial);
  const effectName=special
    ? `Elemental — ${rule.elementLabel}: ${rule.effectText}`
    : `${statusId==='mmrpg.power-grabbed'?'Agarrado — Poder':rule.label??LABELS[status]??status} — ${itemName}${flags.expires ? (flags.expires==='turn'?' (1 turno)':' (1 rodada)') : ''}`;
  const ownFlags={ [SYSTEM]:{[FLAG]:flags} };
  if(statusId) ownFlags.core={statusId};
  if(special) ownFlags[SYSTEM].elementalFantastic={
    source:'condition-roll', element:rule.element, custom:rule.custom??null,
    sourceMessageId:flags.messageId, sourceActorUuid:flags.sourceActorUuid,
  };
  await actor.createEmbeddedDocuments('ActiveEffect',[{
    name:effectName, img, statuses:statusId?[statusId]:[], disabled:false,
    transfer:false, duration, changes:[], showIcon:2,
    flags:ownFlags,
  }]);
}
function concentrationEffect(actor, itemId) {
  return actorEffects(actor).find(e=>!e.disabled && e.flags?.[SYSTEM]?.concentrationPower?.itemId===itemId)??null;
}
// Captured by the roller immediately after the activation, before any awaited
// rendering or damage adjudication. Old cards without a binding cannot safely
// attach a restraint to an unrelated current Concentration.
export const HELLFIRE_BINDING='hellfireConcentrationBinding';
export function hellfireConcentrationSnapshot(actor,item){
  if(item?.type!=='power'||item.name!=='Hellfire Chains')return null;
  return {version:1,actorUuid:actor?.uuid??null,itemId:item.id,effectId:concentrationEffect(actor,item.id)?.id??null};
}
function originalHellfireConcentration(message,actor,item){
  const binding=message.getFlag(SYSTEM,HELLFIRE_BINDING);
  if(binding?.version!==1||!binding.effectId||binding.actorUuid!==actor?.uuid||binding.itemId!==item?.id)return null;
  return actorEffects(actor).find(e=>!e.disabled&&e.id===binding.effectId&&
    e.flags?.[SYSTEM]?.concentrationPower?.itemId===item.id)??null;
}
async function sourceActorFromMessage(message){
  const scene=game.scenes?.get?.(message.speaker?.scene);
  const token=scene?.tokens?.get?.(message.speaker?.token)??null;
  const actor=token?.actor ?? game.actors?.get?.(message.speaker?.actor)??null;
  return {actor,token};
}
async function resolveTarget(uuid){
  if (!uuid?.startsWith?.('Scene.')) return null;
  try { const token=await fromUuid(uuid); return token?.documentName==='Token'?token:null; }
  catch {return null;}
}
const work=new Map();
function enqueue(key,cb){
  const prev=work.get(key)??Promise.resolve();
  const p=prev.catch(()=>{}).then(cb).catch(err=>console.error(`[${SYSTEM}] Falha ao aplicar condição`,err));
  work.set(key,p); void p.finally(()=>{if(work.get(key)===p)work.delete(key);});
  return p;
}
// One flag per recipient keeps simultaneous escapes independent. A later GM
// confirmation for another target must not re-create an already broken web.
const webEscapeKey=uuid=>'spiderStrikeEscaped_'+uuid.replaceAll('.','_');
export async function rememberSpiderStrikeEscape(group){
  if(group?.power!=='Spider-Strike'||!activeGM())return;
  const attack=game.messages?.get?.(group.sourceMessageId);
  const receipt=attack?.getFlag?.(SYSTEM,'powerConditionDamage');
  if(!attack?.rolls?.length||!receipt?.results?.some(r=>r.targetUuid===group.recipientUuid))return;
  const signature=receipt.rollSignature||rollSignature(attack.rolls[0]);
  await attack.setFlag(SYSTEM,webEscapeKey(group.recipientUuid),signature);
}
// Keep a receipt of conditions already delivered by this roll, independently
// of the live ActiveEffects. A later damage card must not revive effects that
// were removed manually, recovered from or expired. Retain identities rather
// than a single target flag: new damage-dependent rules may become eligible.
const APPLICATION='powerConditionApplication';
const ruleIdentity=(index,status,element,custom)=>JSON.stringify([index,status??null,element??null,custom??null]);
const requestedIdentity=r=>ruleIdentity(r._id,r.status,r.element,r.custom);
const appliedIdentity=e=>{
  const f=effectFlag(e);
  return ruleIdentity(f.ruleIndex,f.status,f.element,f.custom);
};
function applicationReceipt(message,signature,legacyPriorTargets){
  const previous=message.getFlag(SYSTEM,APPLICATION);
  const same=previous?.version===1 && previous.rollSignature===signature;
  const entries=new Map((same?previous.entries??[]:[]).map(e=>[e.recipientUuid,new Set(e.rules)]));
  return {entries,legacyPriorTargets:same?new Set():legacyPriorTargets,previous,signature};
}
async function saveApplicationReceipt(message,receipt){
  const next={version:1,rollSignature:receipt.signature,
    entries:[...receipt.entries].filter(([,rules])=>rules.size).map(([recipientUuid,rules])=>({recipientUuid,rules:[...rules]}))};
  if(JSON.stringify(receipt.previous)!==JSON.stringify(next))await message.setFlag?.(SYSTEM,APPLICATION,next);
}
/** Called only on create/update of an actual dice-roll ChatMessage, never on render. */
export async function syncPowerConditions(message,{previouslyConfirmed=new Set()}={}){
  if(!automationEnabled('powerConditions') || !activeGM() || !message?.id || !message?.rolls?.length) return;
  if(message.getFlag?.(SYSTEM,'skipPowerConditions')===true)return;
  const {actor:sourceActor,token:casterToken}=await sourceActorFromMessage(message);
  const item=sourceActor?.items?.get?.(message.getFlag(SYSTEM,'itemId'));
  const venomSword=swordAttackFromMessage(message,item);
  const powerName=venomSword?'Venom Sword':item?.name;
  if(!venomSword && (item?.type!=='power'||!POWER_CONDITIONS[powerName]))return;
  if(venomSword){
    if(!automationEnabled('powerConditions',undefined,'Venom Sword'))return;
  }else if(!automationEnabled('powerConditions',undefined,item.name))return;
  // Pre-v0.3.12 Hellfire cards contain no activation identity. Keep any
  // old live holds intact and let the Narrator adjudicate pending old attacks.
  if(powerName==='Hellfire Chains'&&!message.getFlag(SYSTEM,HELLFIRE_BINDING))return;
  const refs=message.getFlag(SYSTEM,'targets');
  if(!Array.isArray(refs)||!refs.length)return;
  if(!validatePowerTargets(item,refs,{bonus:!!message.getFlag(SYSTEM,'lot43BonusParent')}).ok)return;
  const roll=message.rolls[0];
  const defenseKey=message.getFlag(SYSTEM,'attackTarget') || item.system?.attackTarget;
  const tn=Number(message.getFlag(SYSTEM,'powerTargetNumber')??0)||0;
  if(!defenseKey && !tn)return;
  // Do not create conditions for damage-producing powers during the roll.
  // The damage card is calculated and confirmed separately by the Narrator.
  // Bind the real original Grab at creation, even though the Pin itself
  // waits for confirmed damage. This survives a long damage adjudication.
  const linkedCrush=powerName==='Telekinetic Crush'&&item.system?.powerSet==='Telekinesis'&&!!message.getFlag(SYSTEM,'holdApproval');
  const restraintOrigin=linkedCrush&&refs.length===1?await claimTelekineticBinding(message,item,casterToken,await resolveTarget(refs[0]?.uuid)):null;
  const damageConfirmation=message.getFlag(SYSTEM,'powerConditionDamage');
  // Values derived only from this roll/card are shared across target evaluations.
  // Never cache them between messages: rerolls and GM decisions must re-evaluate.
  const requiresConfirmedDamage=venomSword||mustConfirmPowerDamage(powerName);
  const powerRules=venomSword?VENOM_SWORD_RULES:(POWER_CONDITIONS[powerName]??[]);
  // Elemental Prison traps on a regular success immediately. Its Fantastic
  // damage and additional elemental effect wait for GM damage confirmation.
  const prisonImmediate=item.name==='Elemental Prison';
  if(requiresConfirmedDamage && !damageConfirmation?.confirmed && !prisonImmediate)return;
  // Damage confirmations are tied to the rolled dice: a retroactive
  // Edge/Trouble reroll cannot reuse the previous damage/status result.
  const damageSignature=rollSignature(roll);
  const receipt=applicationReceipt(message,damageSignature,requiresConfirmedDamage?previouslyConfirmed:new Set());
  const mixed=message.getFlag(SYSTEM,'conditionEdges')?.ambiguousTargets===true;
  const decisions=message.getFlag(SYSTEM,'multiTargetDecisionRollSignature')===damageSignature
    ?(message.getFlag(SYSTEM,MULTI_TARGET_DECISION_KEY)??{}):{};
  const confirmationIsCurrent=!damageConfirmation?.rollSignature ||
    damageConfirmation.rollSignature===damageSignature;
  const confirmedDamage=new Map(((confirmationIsCurrent?damageConfirmation?.results:[])??[])
    .filter(r=>r?.targetUuid)
    .map(r=>[r.targetUuid,{
      delta:Math.max(0,Number(r.delta) || 0),
      category:String(r.category??'').trim().toLowerCase(),
    }]));
  const seen=new Set();
  const concentration=powerName==='Hellfire Chains'
    ?originalHellfireConcentration(message,sourceActor,item)
    :concentrationEffect(sourceActor,item.id);
  let selfRules=[];
  for(const ref of refs){
    const token=await resolveTarget(ref?.uuid);
    if(!token?.actor || seen.has(token.uuid))continue;
    seen.add(token.uuid);
    if(powerName==='Spider-Strike' && message.getFlag(SYSTEM,webEscapeKey(token.uuid))===damageSignature)continue;
    // Confirming B is not a new adjudication of A. Previously confirmed
    // recipients with an up-to-date receipt need not be reconciled unless
    // their own confirmation changed. Actual roll/decision hooks still do so.
    const preserveRecipient=receipt?.previous?.version===1 &&
      receipt.previous.rollSignature===damageSignature && previouslyConfirmed.has(token.uuid);
    if(preserveRecipient && !powerRules.some(r=>r.self))continue;
    // A roll intercepted by a visible elemental boundary hits the Region,
    // not the creature inside. Do not apply on-hit conditions to that creature.
    // The GM can resolve special bypasses directly on the damage card.
    if(casterToken && crossingRegions(token.parent,casterToken,token).length){
      if(!preserveRecipient)await syncActorFixed(token.actor,token.uuid,message,sourceActor,casterToken,[],item.name,concentration,receipt);
      continue;
    }
    const key=normalizeConditionDefense(defenseKey,token.actor);
    const defense=tn||Number(token.actor.system?.abilities?.[key]?.defense??0);
    if(!Number.isFinite(defense)||defense<=0)continue;
    const toss=message.getFlag?.(SYSTEM,'nativeQuickToss');
    const isThrown=toss?.version===1&&toss.thrownUuid===token.uuid;
    const baseOutcome=isThrown?{success:true,fantastic:false,label:'ARREMESSADO',pending:false}:
      getMarvelOutcome(roll,defense,{message,targetActor:token.actor});
    const outcome=adjudicateTargetOutcome(baseOutcome,{
      requiresReview:mixed&&!isThrown,
      decision:isThrown?null:decisions[token.uuid],
    });
    if(outcome.pending){
      if(!preserveRecipient)await syncActorFixed(token.actor,token.uuid,message,sourceActor,casterToken,[],item.name,concentration,receipt);
      continue;
    }
    // A damage card may contain multiple targets.  Only a target whose
    // damage was actually confirmed is eligible.  The amount can be zero:
    // on-hit effects still work unless their text requires real damage.
    if(requiresConfirmedDamage && !confirmedDamage.has(token.uuid) && !prisonImmediate){
      // A retroactive reroll invalidates the old damage confirmation. Remove
      // ONLY conditions from this roll (not manually applied matching ones).
      if(!preserveRecipient)await syncActorFixed(token.actor,token.uuid,message,sourceActor,casterToken,[],item.name,concentration,receipt);
      continue;
    }
    const rawRules=venomSword?venomSwordConditionRules(outcome,confirmedDamage.get(token.uuid)):conditionsForOutcome(powerName,outcome,{self:false});
    const rules=filterDamageDependentRules(rawRules,confirmedDamage.get(token.uuid));
    // Original indices must be stable across normal/fantastic reconciliation.
    const indexedRules=powerRules.flatMap((r,i)=>rules.includes(r)&&(!linkedCrush||r.status!=='pinned'||restraintOrigin)?
      [{...r,_id:i,...(linkedCrush&&r.status==='pinned'?{restraintOrigin}:{})}]:[]);
    // Never apply fantastic elemental consequences before the damage card.
    if((!requiresConfirmedDamage || confirmedDamage.has(token.uuid)))
      indexedRules.push(...elementalSpecialForPower(item,sourceActor,outcome,indexedRules));
    if(!preserveRecipient)await syncActorFixed(token.actor,token.uuid,message,sourceActor,casterToken,indexedRules,powerName,concentration,receipt);
    if(outcome?.success) selfRules.push(...conditionsForOutcome(item.name,outcome,{self:true}));
  }
  if(powerRules.some(r=>r.self)){
    const recipientUuid=casterToken?.uuid??sourceActor.uuid;
    const indexed=powerRules.flatMap((r,i)=>selfRules.includes(r)?[{...r,_id:i}]:[])
      .filter((r,i,a)=>a.findIndex(x=>x._id===r._id)===i);
    await syncActorFixed(sourceActor,recipientUuid,message,sourceActor,casterToken,indexed,item.name,concentration,receipt);
  }
  if(receipt)await saveApplicationReceipt(message,receipt);
}
async function syncActorFixed(actor,recipientUuid,message,sourceActor,casterToken,rules,itemName,concentration,receipt){
  // Unique stable identity: original rule position in the power metadata table.
  const current=findConditionEffects(actor,message.id,recipientUuid);
  const requested=rules.filter(r=>!r.concentration||concentration);
  const requestedKeys=new Set(requested.map(requestedIdentity));
  const keep=current.filter(e=>requestedKeys.has(appliedIdentity(e)));
  const remove=current.filter(e=>!keep.includes(e));
  const applied=receipt?.entries.get(recipientUuid)??new Set();
  // When the engine itself retracts a still-live result (e.g. a GM decision),
  // an eventual valid decision can apply it again. Externally removed effects
  // remain recorded. A new roll signature starts a fresh receipt.
  if(remove.length){
    await actor.deleteEmbeddedDocuments('ActiveEffect',remove.map(e=>e.id));
    for(const e of remove)applied.delete(appliedIdentity(e));
  }
  for(const e of keep)applied.add(appliedIdentity(e));
  for(const rule of requested){
    const key=requestedIdentity(rule);
    // Legacy confirmed targets predating receipts are treated as delivered
    // when a different target is confirmed. Do not guess that they need
    // their historical conditions restored.
    if(receipt?.legacyPriorTargets.has(recipientUuid))applied.add(key);
    if(applied.has(key))continue;
    await createCondition(actor,rule.status,conditionFlags(message,sourceActor,actor,recipientUuid,rule,rule._id,concentration,casterToken),itemName,rule);
    applied.add(key);
  }
  if(receipt && applied.size)receipt.entries.set(recipientUuid,applied);
}
async function allStatusActors(){
  const found=new Map();
  for(const actor of values(game.actors))if(actor?.uuid)found.set(actor.uuid,actor);
  for(const scene of values(game.scenes))for(const token of values(scene.tokens)){
    if(token?.actor?.uuid)found.set(token.actor.uuid,token.actor);
  }
  return Array.from(found.values());
}
/** A GM can rewind turns in Foundry. Rewinding must never immediately
 * expire an effect that was applied later in the combat timeline. */
export function isLaterCombatPosition(current,original){
  const a=String(current??'').split(':').map(Number);
  const b=String(original??'').split(':').map(Number);
  if(!Number.isFinite(a[0])||!Number.isFinite(a[1])||
     !Number.isFinite(b[0])||!Number.isFinite(b[1]))return false;
  return a[0]>b[0] || (a[0]===b[0]&&a[1]>b[1]);
}
/** Only the condition created by this power is removed, never a manually
 * added duplicate status or a concentration effect belonging to another power.
 * Returns true on expiry; null means we must record the target's active turn. */
export function powerConditionExpiryDecision(f,combat){
  if(!f||!combat||f.combatId!==combat.id||!f.expires||!f.anchorId)return false;
  const pos=position(combat);
  const currentId=combat.combatant?.id;
  // When a combatant leaves initiative, its previous turn will never recur.
  // Avoid permanently stranded timed conditions.
  if(!combatants(combat).some(c=>c.id===f.anchorId))return true;
  if(f.expires==='round')return currentId===f.anchorId &&
    isLaterCombatPosition(pos,f.initialPosition) &&
    Number(combat.round)>Number(String(f.initialPosition).split(':')[0]);
  if(f.expires!=='turn')return false;
  // Backwards compatibility for effects from v0.2.48: a target hit DURING
  // its own turn has already witnessed that turn, even with an empty flag.
  const initialAnchor=String(f.initialPosition??'').split(':').slice(2).join(':');
  const witnessed=f.witnessedTargetTurn || (initialAnchor===f.anchorId?f.initialPosition:'');
  // A one-target-turn status must survive every other combatant's turn,
  // including transitions between rounds and the Bonus Round. Expire only
  // when the *same* combatant gets a later turn after its first affected turn.
  if(witnessed)return currentId===f.anchorId && isLaterCombatPosition(pos,witnessed);
  if(currentId===f.anchorId&&isLaterCombatPosition(pos,f.initialPosition))return null;
  return false;
}
export async function expirePowerConditions(combat){
  if(!activeGM()||!combat)return;
  for(const actor of await allStatusActors()){
    for(const e of actorEffects(actor)){
      const f=effectFlag(e);
      const decision=powerConditionExpiryDecision(f,combat);
      if(decision===true)await actor.deleteEmbeddedDocuments('ActiveEffect',[e.id]);
      else if(decision===null)await e.update({[`flags.${SYSTEM}.${FLAG}.witnessedTargetTurn`]:position(combat)});
    }
  }
}
export async function clearDependentsOnConcentration(effect){
  if(!activeGM())return;
  const power=effect?.flags?.[SYSTEM]?.concentrationPower;
  if(!power?.itemId)return;
  const origin=effect?.parent?.uuid;
  if(!origin)return;
  for(const actor of await allStatusActors()){
    const remove=actorEffects(actor).filter(e=>{
      const f=effectFlag(e);return f?.sourceActorUuid===origin && f?.concentrationEffectId===effect.id;
    });
    if(remove.length)await actor.deleteEmbeddedDocuments('ActiveEffect',remove.map(e=>e.id));
  }
}
async function clearCombatPowerDurations(combat){
  if(!activeGM()||!combat)return;
  for(const actor of await allStatusActors()){
    const ids=actorEffects(actor).filter(e=>{
      const f=effectFlag(e);return f?.combatId===combat.id&&f?.expires;
    }).map(e=>e.id);
    if(ids.length)await actor.deleteEmbeddedDocuments('ActiveEffect',ids);
  }
}

/** Called by the GM from MMDR after damage/DR was applied, not from a roll. */
export async function confirmPowerDamageFromCard(damageMessage, action, results) {
  if(!automationEnabled('powerConditions') || !activeGM() || action==='heal' || !results?.length)return false;
  const sourceId=damageMessage?.getFlag?.(SYSTEM,'sourceMessageId') ??
    damageMessage?.getFlag?.(SYSTEM,'damageApplication')?.sourceMessageId;
  if(!sourceId)return false;
  const original=game.messages?.get?.(sourceId);
  if(!original?.rolls?.length)return false;
  const {actor}=await sourceActorFromMessage(original);
  const item=actor?.items?.get?.(original.getFlag(SYSTEM,'itemId'));
  const powerName=swordAttackFromMessage(original,item)?'Venom Sword':item?.name;
  if(!item || !(powerName==='Venom Sword'||mustConfirmPowerDamage(powerName)) ||
      !automationEnabled('powerConditions',undefined,powerName))return false;
  const safeResults=results.filter(r=>!r.heal && !r.blocked && r.targetUuid).map(r=>({
    targetUuid:r.targetUuid,delta:Math.max(0,Number(r.delta)||0),
    category:String(r.category??'').trim().toLowerCase(),
  }));
  if(!safeResults.length)return false;
  // A single attack can have multiple separately-confirmed damage cards.
  // Keep previously confirmed targets and replace only their latest amounts.
  return (await enqueue(original.id,async()=>{
    if(!activeGM()||!original.rolls?.length)return false;
    if(!validatePowerRecipients(item,original.getFlag(SYSTEM,'targets'),safeResults,{bonus:!!original.getFlag(SYSTEM,'lot43BonusParent')}).ok)return false;
    const previous=original.getFlag(SYSTEM,'powerConditionDamage');
    const currentSignature=rollSignature(original.rolls[0]);
    const cardSignature=damageMessage?.getFlag?.(SYSTEM,'damageApplication')?.rollSignature;
    if(cardSignature && cardSignature!==currentSignature)return false;
    const sameRoll=!previous?.rollSignature || previous.rollSignature===currentSignature;
    const accumulated=new Map((sameRoll?previous?.results??[]:[]).map(r=>[r.targetUuid,r]));
    const previouslyConfirmed=new Set(accumulated.keys());
    for(const entry of safeResults){
      const old=accumulated.get(entry.targetUuid);
      if(!old || Number(old.delta)!==entry.delta || old.category!==entry.category)
        previouslyConfirmed.delete(entry.targetUuid);
      accumulated.set(entry.targetUuid,entry);
    }
    await original.setFlag(SYSTEM,'powerConditionDamage',{
      confirmed:true,rollSignature:currentSignature,
      damageMessageId:damageMessage.id,results:Array.from(accumulated.values()),
    });
    await syncPowerConditions(original,{previouslyConfirmed});
    if(item.name==='Hellfire Chains' && !original.getFlag(SYSTEM,'heldFollowUp')){
      // Ordinary success (or miss) has no Fantastic hold to sustain.
      // Run AFTER syncing power conditions; a Fantastic hit keeps concentration.
      const hasFantasticHit=original.rolls?.length && safeResults.some(r=>{
        const ref=(original.getFlag(SYSTEM,'targets')??[]).find(t=>t.uuid===r.targetUuid);
        const tokenId=/^Scene\.([^.]+)\.Token\.([^.]+)/.exec(ref?.uuid??r.targetUuid);
        const targetActor=tokenId?game.scenes?.get?.(tokenId[1])?.tokens?.get?.(tokenId[2])?.actor:null;
        const defenseKey=normalizeConditionDefense(original.getFlag(SYSTEM,'attackTarget')||'ego',targetActor);
        const defense=Number(targetActor?.system?.abilities?.[defenseKey]?.defense??0);
        const outcome=defense?getMarvelOutcome(original.rolls[0],defense,
          {message:original,targetActor}):null;
        return outcome?.success&&outcome?.fantastic;
      });
      const bound=originalHellfireConcentration(original,actor,item);
      if(!hasFantasticHit&&bound)await endUnneededHellfireConcentration(actor?.uuid,item.id,bound.id);
    }
    return true;
  }))===true;
}

export function registerPowerConditionHooks(){
  Hooks.on('createChatMessage',message=>{if(activeGM())void enqueue(message.id,()=>syncPowerConditions(message));});
  Hooks.on('updateChatMessage',(message,change)=>{
    const systemFlags=change.flags?.[SYSTEM];
    const changedDecisions=Boolean(systemFlags?.multiTargetDecisions) ||
      Object.keys(change??{}).some(key=>key.includes('multiTargetDecisions'));
    if(activeGM() && ('rolls' in change || systemFlags?.targets || changedDecisions))
      void enqueue(message.id,()=>syncPowerConditions(message));
  });
  Hooks.on('updateCombat',(combat,change,options)=>{
    if(options?.m616BubbleTransition)return;
    if(!activeGM())return;
    if(change.started===false || change.active===false)
      void enqueue(`combat:${combat.id}`,()=>clearCombatPowerDurations(combat));
    else if('turn'in change||'round'in change||'started'in change)
      void enqueue(`combat:${combat.id}`,()=>expirePowerConditions(combat));
  });
  Hooks.on('deleteCombat',combat=>{
    if(activeGM())void enqueue(`combat:${combat.id}`,()=>clearCombatPowerDurations(combat));
  });
  const clear=e=>{
    if(activeGM()&&e?.flags?.[SYSTEM]?.concentrationPower)
      void enqueue(`concentration:${e.parent?.uuid}:${e.id}`,()=>clearDependentsOnConcentration(e));
  };
  Hooks.on('deleteActiveEffect',clear);
  Hooks.on('updateActiveEffect',(e,changes)=>{if(e?.disabled&&changes.disabled===true)clear(e);});
}
