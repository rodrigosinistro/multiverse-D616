import {hasRestoringFactor} from './godzilla-powers.mjs';
import {powerDisrupted,copiedPowerUsable} from './power-control-rules.mjs';
import {loanOriginal} from './lot32-state.mjs';
import {withFocusLock,withHealthLock,withResourceLock} from './focus-transactions.mjs';
import {authorityGM,registerAuthorityHandler,requestAuthority} from './multiplayer-authority.mjs';
export {hasRestoringFactor};
import { effectiveTeamDamageReduction } from './team-maneuvers-effects.mjs';
/** Multiverse D616 v0.2.62 — recurring Power effects with explicit timing.
 * Do not conflate Flames of the Faltine (END OF ROUND) with Ablaze
 * (END OF VICTIM TURN). Healing Factor is a passive END OF OWNER TURN rule.
 * Only the primary GM writes world state. Manual removal is always available.
 */
import { automationEnabled } from './automation-settings.mjs';
import { getMarvelOutcome, normalizeConditionDefense } from './power-conditions.mjs';
import { resolvePowerRoll } from './power-rolls.mjs';
import {hasEquipmentPermanentPower} from './equipment-permanent-effects.mjs';
import { adjudicateTargetOutcome, rollSignature, MULTI_TARGET_DECISION_KEY } from './multi-target-combat.mjs';
const SYSTEM='multiverse-d616';
export const FLAME_KIND='faltineFlames';
export const FLAME_DAMAGE=5;
export const FLAME_TRAY_PREFIX='d616.ongoing-power.';
const processing=new Set();
const primaryGM=()=>!!game.user?.isGM && (!game.users?.activeGM||game.users.activeGM.id===game.user.id);
const list=coll=>Array.from(coll?.contents??coll?.values?.()??coll??[]);
export const flameFlag=effect=>effect?.flags?.[SYSTEM]?.ongoingPower?.kind===FLAME_KIND
  ?effect.flags[SYSTEM].ongoingPower:null;
const effects=actor=>list(actor?.effects).filter(e=>flameFlag(e)&&!e.disabled);
export const hasFaltineFlames=actor=>effects(actor).length>0;
const isPower=(item,name)=>item?.type==='power'&&String(item.name).trim()===name;
export function hasHealingFactor(actor){return list(actor?.items).some(i=>isPower(i,'Healing Factor')&&!powerDisrupted(i)&&!loanOriginal(i)&&copiedPowerUsable(i)) || hasEquipmentPermanentPower(actor,'Healing Factor');}
export function healingAmount(actor){return Math.max(0,Number(actor?.system?.abilities?.res?.value)||0);}
export function nextHealingHealth(actor){
  const now=Number(actor?.system?.health?.value)||0;
  const max=Number(actor?.system?.health?.max);
  if(!Number.isFinite(max)||max<=0)return now; // Never create excess Health from an incomplete sheet.
  return Math.min(max,Math.max(0,now+healingAmount(actor)));
}
/** Without combat turns there is no time clock; the player/GM explicitly
 * advances one turn-equivalent of natural healing. Never run a real-time timer.
 */
export function healOutsideCombat(actor){return requestNarrativeRecovery(actor,'health');}
export function nextRestoringFocus(actor){
  const now=Number(actor?.system?.focus?.value)||0;
  const max=Number(actor?.system?.focus?.max);
  const amount=Math.max(0,Number(actor?.system?.abilities?.vig?.value)||0);
  return Number.isFinite(max)&&max>0 ? Math.max(now,Math.min(max,now+amount)) : now;
}
function canRecoverNarratively(actor,resource,user){
  return !!actor && !!user && !game.combat?.started &&
    (user.isGM||actor.testUserPermission?.(user,globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER??3)) &&
    (resource==='health'?hasHealingFactor(actor):resource==='focus'?hasRestoringFactor(actor):false);
}
async function recoverNarratively(actor,resource,user){
  const writer=game.user.id;
  return withResourceLock(actor,resource,async()=>{
    // Revalidate the permission, power, authority and combat state at execution time.
    const gm=authorityGM();
    if(game.user.id!==writer||(gm&&gm.id!==writer)||!canRecoverNarratively(actor,resource,user))return false;
    const before=Number(actor.system?.[resource]?.value??0);
    const next=resource==='health'?nextHealingHealth(actor):nextRestoringFocus(actor);
    if(next<=before)return false;
    await actor.update({[`system.${resource}.value`]:next});
    const label=resource==='health'?'Healing Factor':'Restoring Factor';
    const name=resource==='health'?'Health':'Focus';
    await announceRecurring(actor,`${label} recuperou <b>${next-before} ${name}</b> (turno narrativo fora de combate).`);
    return true;
  });
}
const narrativePending=new Set();
async function requestNarrativeRecovery(actor,resource){
  if(!canRecoverNarratively(actor,resource,game.user))return false;
  const key=JSON.stringify([actor.uuid??actor.id,resource]);
  if(narrativePending.has(key))return false;
  narrativePending.add(key);
  try{
    // With an online GM, all automatic resource writes use the same client.
    // Keep the existing owner-local narrative action when there is no GM.
    const gm=authorityGM();
    if(gm&&gm.id!==game.user.id){
      try{return !!await requestAuthority('narrativeRecovery',{actorUuid:actor.uuid,resource},gm);}
      catch(error){ui?.notifications?.warn?.('Recuperação sem confirmação do Mestre. Confira os recursos antes de tentar novamente.');return false;}
    }
    return await recoverNarratively(actor,resource,game.user);
  }finally{narrativePending.delete(key);}
}
export function restoreOutsideCombat(actor){return requestNarrativeRecovery(actor,'focus');}
/** Authenticated request: the requester cannot supply an amount or a power.
 * The primary GM resolves the actual Actor, permission and power. */
export async function processNarrativeRecoveryRequest(data,user){
  if(!primaryGM()||!['health','focus'].includes(data?.resource)||
     typeof data.actorUuid!=='string'||!data.actorUuid||data.actorUuid.length>512)return false;
  const actor=await actorFromUuid(data.actorUuid);
  if(!actor||actor.uuid!==data.actorUuid||!canRecoverNarratively(actor,data.resource,user))return false;
  return recoverNarratively(actor,data.resource,user);
}
export function damageFromFaltine(actor){
  // Match the existing end-turn conditions engine: each DR point prevents 5 Health.
  const dr=effectiveTeamDamageReduction(actor,'health');
  return Math.max(0,FLAME_DAMAGE-dr*5);
}
async function actorFromUuid(uuid){
  if(!uuid)return null;
  try{const doc=await fromUuid(uuid);return doc?.actor??(doc?.documentName==='Actor'?doc:null);}catch{return null;}
}
function speakerActor(message){
  const scene=game.scenes?.get?.(message?.speaker?.scene);
  return scene?.tokens?.get?.(message?.speaker?.token)?.actor??game.actors?.get?.(message?.speaker?.actor)??null;
}
/** Only a freshly confirmed, genuine Fantastic HIT is allowed to ignite.
 * A damage card blocked by a Shield/Barrier does not ignite the creature.
 */
export async function confirmFaltineDamage(damageMessage,action,results){
  if(!primaryGM()||!automationEnabled('ongoingConditions')||action==='heal'||!results?.length)return false;
  const sourceId=damageMessage?.getFlag?.(SYSTEM,'sourceMessageId')??
    damageMessage?.getFlag?.(SYSTEM,'damageApplication')?.sourceMessageId;
  const source=sourceId?game.messages?.get?.(sourceId):null;
  if(!source?.rolls?.[0])return false;
  const caster=speakerActor(source);
  const item=caster?.items?.get?.(source.getFlag?.(SYSTEM,'itemId'));
  if(!isPower(item,'Flames of the Faltine')||!automationEnabled('ongoingConditions',undefined,'Flames of the Faltine'))return false;
  const sig=rollSignature(source.rolls[0]);
  const cardSig=damageMessage?.getFlag?.(SYSTEM,'damageApplication')?.rollSignature;
  if(cardSig&&cardSig!==sig)return false;
  const requests=new Set(list(source.getFlag?.(SYSTEM,'targets')).map(r=>r?.uuid??r));
  const defenseKey=source.getFlag?.(SYSTEM,'attackTarget')??resolvePowerRoll(item).attackTarget??'agl';
  let added=false;
  for(const r of results){
    if(r.heal||r.blocked||r.category!=='health'||!r.targetUuid||!requests.has(r.targetUuid))continue;
    const target=await actorFromUuid(r.targetUuid);
    if(!target)continue;
    const key=normalizeConditionDefense(defenseKey,target);
    const defense=Number(target.system?.abilities?.[key]?.defense??0);
    if(!defense||!Number.isFinite(defense))continue;
    const mixed=source.getFlag?.(SYSTEM,'conditionEdges')?.ambiguousTargets===true;
    const decisions=source.getFlag?.(SYSTEM,'multiTargetDecisionRollSignature')===sig
      ?(source.getFlag?.(SYSTEM,MULTI_TARGET_DECISION_KEY)??{}):{};
    const outcome=adjudicateTargetOutcome(getMarvelOutcome(source.rolls[0],defense,{message:source,targetActor:target}),{
      requiresReview:mixed,decision:decisions[r.targetUuid],
    });
    if(outcome?.pending||!outcome?.success||!outcome?.fantastic)continue;
    const active=list(target.effects).find(e=>flameFlag(e));
    if(active&&!active.disabled&&flameFlag(active)?.sourceMessageId===source.id &&
      flameFlag(active)?.sourceRollSignature===sig)continue; // duplicate confirmation, no refresh
    const flag={kind:FLAME_KIND,sourceMessageId:source.id,sourceRollSignature:sig,
      targetUuid:r.targetUuid,sourceActorUuid:caster.uuid,combatId:game.combat?.started?game.combat.id:null,
      appliedRound:game.combat?.started?Number(game.combat.round):null,lastProcessedRound:null};
    if(active){
      await active.update({disabled:false,showIcon:2,[`flags.${SYSTEM}.ongoingPower`]:flag});
    }else{
      await target.createEmbeddedDocuments('ActiveEffect',[{
        name:'Chamas de Faltine — dano ao fim da rodada',
        img:'systems/multiverse-d616/icons/four-elements.svg',showIcon:2,
        disabled:false,transfer:false,changes:[],duration:{},statuses:[],
        flags:{[SYSTEM]:{ongoingPower:flag}},
      }]);
    }
    added=true;
  }
  return added;
}

/** Extinguishing is a Standard Action, not an automatic saving throw.
 * Outside combat a GM may adjudicate how much time is passing.
 * A player may extinguish their OWN condition from the POWERS shortcut.
 */
export async function extinguishFaltine(actor,{useAction=true}={}){
  if(!actor||!effects(actor).length)return false;
  if(!game.user?.isGM&&!actor.testUserPermission?.(game.user,CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER??3))return false;
  const combat=game.combat;
  if(useAction&&combat?.started){
    const selected=canvas?.tokens?.controlled?.find(t=>t.actor?.uuid===actor.uuid);
    const combatant=list(combat.combatants).find(c=>c.tokenId===selected?.document?.id)
      ??list(combat.combatants).find(c=>c.actor?.uuid===actor.uuid);
    if(!combatant||combatant.id!==combat.combatant?.id){
      ui.notifications?.warn?.('Apagar as chamas exige uma Ação Padrão no próprio turno.');return false;
    }
    const tracker=game.multiverseD616?.turnTracker;
    const state=tracker?.getState?.(combatant);
    if(!state||Number(state.actionUsed)>=Number(state.actionMax)||!tracker?.consumeAction){
      ui.notifications?.warn?.('Não há Ação Padrão disponível.');return false;
    }
    if(!await tracker.consumeAction(combatant))return false;
  }
  // Disabling rather than deleting prevents racing against Foundry's native effect hooks.
  for(const fx of effects(actor))await fx.update({disabled:true});
  await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),
    content:`<p><b>${foundry.utils.escapeHTML?.(actor.name)??actor.name}</b> apagou as Chamas de Faltine.</p>`});
  return true;
}
export async function gmRemoveFlames(actor,effect){
  if(!primaryGM()||!effect||!flameFlag(effect)||effect.disabled||!list(actor?.effects).some(e=>e.id===effect.id))return false;
  await effect.update({disabled:true});return true;
}
export function getOngoingPowerTrayEntries(actor){
  return effects(actor).map(effect=>({id:`${FLAME_TRAY_PREFIX}${effect.id}`,name:'Chamas de Faltine',
    icon:effect.img||'systems/multiverse-d616/icons/four-elements.svg',
    description:'Sofre 5 pontos de dano em Health no fim de cada rodada enquanto as chamas permanecerem ativas (Redução de Dano aplicável).',
    remove:'Uma Ação Padrão para apagar as chamas. O Mestre também pode removê-las manualmente.',effectId:effect.id}));
}
export function findOngoingPowerTrayEffect(actor,id){
  if(!String(id).startsWith(FLAME_TRAY_PREFIX))return null;
  return effects(actor).find(e=>`${FLAME_TRAY_PREFIX}${e.id}`===id)??null;
}
export function combatAdvanceInfo(combat,change){
  if(!combat?.started||!('turn'in(change??{})||'round'in(change??{})))return null;
  const prev=combat.previous??{};
  const previousRound=Number(prev.round),previousTurn=Number(prev.turn);
  const currentRound=Number(combat.round),currentTurn=Number(combat.turn);
  if(!Number.isInteger(previousRound)||!Number.isInteger(previousTurn)||
     !Number.isInteger(currentRound)||!Number.isInteger(currentTurn)||previousRound<1)return null;
  const forward=currentRound>previousRound||(currentRound===previousRound&&currentTurn>previousTurn);
  if(!forward)return null; // Never heal or damage again when the Narrator rewinds.
  const ended=list(combat.turns)[previousTurn]??list(combat.combatants).find(c=>c.id===prev.combatantId)??null;
  return {previousRound,previousTurn,currentRound,currentTurn,ended,
    completedRound:currentRound>previousRound?previousRound:null};
}
const combatQueues=new Map();
export async function processRecurringPowerTurn(combat,change){
  if(!primaryGM()||!automationEnabled('ongoingConditions'))return false;
  const advance=combatAdvanceInfo(combat,change);
  if(!advance)return false;
  // Capture the turn NOW; queued work may execute after the tracker advances.
  const key=combat.id;
  const previous=combatQueues.get(key)??Promise.resolve();
  const task=previous.catch(()=>{}).then(()=>processCapturedAdvance(combat,advance));
  combatQueues.set(key,task);
  void task.finally(()=>{if(combatQueues.get(key)===task)combatQueues.delete(key);}).catch(()=>{});
  return task;
}
// The resource and its receipt belong to one Actor document update. A
// rejected update cannot advance the receipt independently of Health/Focus.
// The actor ledger is also authoritative if the subsequent cosmetic effect
// flag or chat announcement fails.
const receiptPath=key=>`flags.${SYSTEM}.${key}`;
function receiptList(actor,key){
  const value=actor.getFlag?.(SYSTEM,key)??actor.flags?.[SYSTEM]?.[key];
  return Array.isArray(value)?value:[];
}
function appendReceipt(seen,stamp){return [...seen,stamp].slice(-500);}
async function announceRecurring(actor,content){
  try{await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content:`<p><b>${foundry.utils.escapeHTML?.(actor.name)??actor.name}</b>: ${content}</p>`});}
  catch(error){console.warn('[D616] Efeito periódico aplicado, aviso de chat não publicado:',error);}
}
async function recoverTurn(actor,stamp,{resource,key,nextValue,label}){
  const seen=receiptList(actor,key);
  if(seen.includes(stamp))return;
  const before=Number(actor.system?.[resource]?.value??0),next=nextValue(actor);
  const delta=Math.max(0,next-before);
  const changes={[receiptPath(key)]:appendReceipt(seen,stamp)};
  if(delta>0)changes[`system.${resource}.value`]=next;
  // Even at the maximum, the turn was resolved.
  await actor.update(changes);
  if(delta>0)await announceRecurring(actor,`${label} recuperou <b>${delta} ${resource==='health'?'Health':'Focus'}</b> no fim do turno.`);
}
function flameParticipant(combat,target){
  return list(combat.combatants).some(c=>(c.token?.actor??c.actor)?.uuid===target.uuid);
}
const periodicFlameKey='faltineRoundReceipts';
async function burnRound(combat,target,fx,completedRound){
  const f=flameFlag(fx);
  if(!f||fx.disabled)return;
  const sameCombat=f.combatId===combat.id;
  if(sameCombat){
    if(!Number.isInteger(f.appliedRound)||f.appliedRound>completedRound||Number(f.lastProcessedRound)>=completedRound)return;
  }else{
    // Do not transfer a burn from another ongoing encounter or tick across
    // scenes. If the previous encounter ended, a participating victim keeps
    // the existing flames (until extinguished) in the new encounter.
    if(!flameParticipant(combat,target)||game.combats?.get?.(f.combatId)?.started)return;
  }
  const stamp=JSON.stringify([fx.id,f.sourceMessageId,f.sourceRollSignature,combat.id,completedRound]);
  const seen=receiptList(target,periodicFlameKey);
  let lost=0;
  const alreadyApplied=seen.includes(stamp);
  if(!alreadyApplied){
    const before=Number(target.system?.health?.value??0);
    lost=Math.min(Math.max(0,before),damageFromFaltine(target));
    const changes={[receiptPath(periodicFlameKey)]:appendReceipt(seen,stamp)};
    if(lost>0)changes['system.health.value']=before-lost;
    await target.update(changes);
  }
  // Mirror the receipt on the effect for backward compatibility and the UI.
  // If this write fails, the Actor already has a durable idempotence stamp.
  const changes={[`flags.${SYSTEM}.ongoingPower.lastProcessedRound`]:completedRound};
  if(!sameCombat){
    changes[`flags.${SYSTEM}.ongoingPower.combatId`]=combat.id;
    changes[`flags.${SYSTEM}.ongoingPower.appliedRound`]=completedRound;
  }
  await fx.update(changes);
  if(!alreadyApplied)await announceRecurring(target,`Chamas de Faltine causaram <b>${lost} Health</b> no fim da rodada ${completedRound}${lost===0?' (bloqueado por proteção ou sem Health)':''}.`);
}
async function processCapturedAdvance(combat,advance){
  const {previousRound,previousTurn,ended,completedRound}=advance;
  const actor=ended?.token?.actor??ended?.actor;
  const errors=[];
  const isolate=async(label,operation)=>{
    try{await operation();}
    catch(error){errors.push(new Error(`${label}: ${error?.message??error}`,{cause:error}));}
  };
  if(!primaryGM())return false;
  if(actor&&hasHealingFactor(actor)&&automationEnabled('ongoingConditions',undefined,'Healing Factor')){
    const stamp=`${combat.id}|${previousRound}|${previousTurn}|${ended.id}`;
    await isolate(`Healing Factor — ${actor.name}`,()=>withHealthLock(actor,()=>recoverTurn(actor,stamp,
      {resource:'health',key:'healingFactorTurns',nextValue:nextHealingHealth,label:'Healing Factor'})));
  }
  if(actor&&hasRestoringFactor(actor)&&automationEnabled('ongoingConditions',undefined,'Restoring Factor')){
    const stamp=`${combat.id}|${previousRound}|${previousTurn}|${ended.id}`;
    await isolate(`Restoring Factor — ${actor.name}`,()=>withFocusLock(actor,()=>recoverTurn(actor,stamp,
      {resource:'focus',key:'restoringFactorTurns',nextValue:nextRestoringFocus,label:'Restoring Factor'})));
  }
  if(completedRound!==null&&automationEnabled('ongoingConditions',undefined,'Flames of the Faltine')){
    const visited=new Set();
    const actors=[...list(game.actors)];
    for(const scene of list(game.scenes))for(const token of list(scene.tokens))if(token.actor)actors.push(token.actor);
    for(const target of actors){
      if(!target?.uuid||visited.has(target.uuid))continue;
      visited.add(target.uuid);
      for(const fx of effects(target)){
        await isolate(`Chamas de Faltine — ${target.name}`,()=>withHealthLock(target,()=>burnRound(combat,target,fx,completedRound)));
      }
    }
  }
  // Independent effects have finished, even if one document rejected a write.
  // A repeat of this transition retries only those whose receipts are missing.
  if(errors.length)throw new AggregateError(errors,errors.map(e=>e.message).join('; '));
  return true;
}
export function registerOngoingPowerHooks(){
  registerAuthorityHandler('narrativeRecovery',processNarrativeRecoveryRequest);
  Hooks.on('updateCombat',(combat,change,options)=>{
    if(options?.m616BubbleTransition)return;
    if(!('turn'in(change??{})||'round'in(change??{})))return;
    void processRecurringPowerTurn(combat,change).catch(e=>{
      console.error('[D616] Recurring Powers',e);
      globalThis.ui?.notifications?.warn?.('Um ou mais efeitos periódicos não foram concluídos. Mestre: confira o console e os recursos antes de avançar.');
    });
  });
}
