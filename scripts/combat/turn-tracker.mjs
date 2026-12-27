import {jinxLossPlan,jinxTurnState,LOSS} from '../lot31-magic-rules.mjs';
import {weatherReaction} from '../lot29-weather-rules.mjs';
import {powerSuppressed} from '../power-control-rules.mjs';
import {phaseAllows,actorTimeTagged,skipTaggedDestination,timeTaggedAt} from '../temporal-powers.mjs';
import {ADVANCE_CREDIT,validateAdvanceCredit} from '../native-priority-lot3.mjs';
import {groupMoveIsForced} from '../native-priority-lot7.mjs';
import {vehicleCrewCombatant} from '../vehicles/vehicle-combat-core.mjs';
import {hasEquipmentPermanentPower} from '../equipment-permanent-effects.mjs';
import { automationEnabled } from '../automation-settings.mjs';
import {
  TURN_TRACKER_RESOURCES,
  actorMovementMaximum,
  actorMovementForAction,
  combatantMovementMaximum,
  adjustTurnState,
  classifyItemAction,
  consumeTurnResources,
  movementIsTeleport,
  teleportPowerGrant,
  movementSpacesFromHook,
  resetTurnState,
  recordMovementDistance,
  sanitizeTurnState,
  validateTurnConsumption,
} from "./turn-tracker-core.mjs";
import { resolveTurnResourceState, genericReactionMaximum } from "./reaction-limits.mjs";
import {nativeScopedReactionDecision,nativeReactionUsage,nativeReactionSpendOrder,GENERIC_REACTION} from './native-scoped-reactions.mjs';
import {passivePowerBenefits} from '../custom-automations.mjs';
import { findCombatById } from "./combat-lookup.mjs";
import {createTurnTrackerResult,turnTrackerResultForRecipient} from './turn-tracker-result-protocol.mjs';
import {addDailyGMTools} from './daily-gm-tools.mjs';

const SYSTEM_ID = "multiverse-d616";
const FLAG_KEY = "turnTracker";
const INITIATIVE_PHASE_FLAG = "initiativePhase";
const INITIATIVE_RESOLUTION_FLAG = "initiativeResolution";
const BONUS_ROUND_FLAG = "bonusRound";
const TIME_OUT_FLAG = 'timeOutPhase';
const timeOutPhase = combat => combat?.getFlag?.(SYSTEM_ID,TIME_OUT_FLAG)??null;
const timeOutBusy = new Set();
export async function startTimeOut(combat,combatant,rounds,messageId,effectId,participants=null){
  if(!isPrimaryGM()||!combat?.started||timeOutPhase(combat)||!combatant||!Number.isSafeInteger(rounds)||rounds<1)throw Error('Time-Out indisponível.');
  const index=Array.from(combat.turns??[]).findIndex(c=>c.id===combatant.id);
  if(index<0)throw Error('Combatente não encontrado.');
  const phase={combatantId:combatant.id,remaining:rounds,total:rounds,originalTurn:combat.turn,originalRound:combat.round,originalCombatantId:combat.combatant?.id,bank:stateFor(combatant),messageId,effectId};
  if(participants){
    const ids=[combatant.id,...participants.filter(id=>id!==combatant.id)];
    const unique=[...new Set(ids)];
    if(unique.some(id=>!combat.combatants.get(id)||!Array.from(combat.turns??[]).some(c=>c.id===id)||actorTimeTagged(combat.combatants.get(id).actor,combat)))throw Error('Participante temporal inválido.');
    phase.participantIds=unique;phase.cursor=0;phase.label='Time-Out Bubble';phase.sourceTokenId=combatant.tokenId;phase.sceneId=combat.scene?.id??combatant.sceneId;
    phase.banks=Object.fromEntries(unique.map(id=>[id,stateFor(combat.combatants.get(id))]));
    // Normal-turn teleport reserves are suspended, not spent or destroyed by the bubble.
    phase.grants=Object.fromEntries(unique.map(id=>[id,movementGrant(combat.combatants.get(id))]).filter(([,grant])=>grant));
  }
  await combat.setFlag(SYSTEM_ID,TIME_OUT_FLAG,phase);
  try{if(phase.grants)for(const id of Object.keys(phase.grants))await combat.combatants.get(id).unsetFlag(SYSTEM_ID,TEMP_MOVEMENT_FLAG);
    if(combat.turn!==index)await combat.update({turn:index},{m616TimeOutTransition:true,m616BubbleTransition:!!phase.participantIds});
    if(phase.participantIds)await resetBubbleRound(combat,phase);else await resetActiveCombatant(combat,{force:true});
  }catch(e){await combat.unsetFlag(SYSTEM_ID,TIME_OUT_FLAG);if(phase.banks)await restoreBubbleBanks(combat,phase);const old=Array.from(combat.turns??[]).findIndex(c=>c.id===phase.originalCombatantId);if(old>=0&&combat.turn!==old)await combat.update({turn:old},{m616TimeOutTransition:true,m616BubbleTransition:!!phase.participantIds});throw e;}
  return true;
}
// All participants receive one fresh bank per bubble round, including
// reactions available before their own turn. Changing participant does not reset it.
async function resetBubbleRound(combat,phase){
  for(const id of phase.participantIds){const cb=combat.combatants.get(id);if(!cb)continue;
    await queueCombatantWrite(combat.id,id,async()=>{
      if(movementGrant(cb))await clearMovementGrant(cb);
      return persistState(cb,{...resetTurnState(stateFor(cb),`${combat.id}:bubble-${phase.remaining}:${id}`,movementSpeedFor(cb)),scopedReactionUsed:[],reactionSpendOrder:[]});
    });
  }
}
async function restoreBubbleBanks(combat,phase){
  for(const [id,bank] of Object.entries(phase.banks??{})){
    const cb=combat.combatants.get(id);if(!cb)continue;
    await queueCombatantWrite(combat.id,id,async()=>{
      const grant=phase.grants?.[id],current=movementGrant(cb);
      if(current&&(!grant||current.effectId!==grant.effectId||current.resetKey!==grant.resetKey))await clearMovementGrant(cb);
      if(grant&&(!grant.effectId||cb.actor?.effects?.get?.(grant.effectId)))await cb.setFlag(SYSTEM_ID,TEMP_MOVEMENT_FLAG,grant);
      await persistState(cb,bank);
    });
  }
}
export async function advanceTimeOut(combat,{end=false,removeEffect=true}={}){
  if(!isPrimaryGM()||timeOutBusy.has(combat.id))return false;
  const phase=timeOutPhase(combat);if(!phase)return false;
  timeOutBusy.add(combat.id);
  try{
    const cb=combat.combatants.get(phase.combatantId),sourceActor=cb?.actor??game.scenes?.get?.(phase.sceneId)?.tokens?.get?.(phase.sourceTokenId)?.actor,fx=sourceActor?.effects?.get?.(phase.effectId),m=game.messages?.get?.(phase.messageId);
    if(!end&&phase.participantIds&&cb&&fx){
      const live=phase.participantIds.filter(id=>combat.combatants.get(id)&&Array.from(combat.turns??[]).some(c=>c.id===id));
      const nextId=phase.participantIds.slice(phase.cursor+1).find(id=>live.includes(id));
      if(nextId||phase.remaining>1){
        const next={...phase,remaining:nextId?phase.remaining:phase.remaining-1,cursor:nextId?phase.participantIds.indexOf(nextId):0};
        const id=nextId??live[0];const index=Array.from(combat.turns??[]).findIndex(c=>c.id===id);
        if(index<0)throw Error('Participante temporal indisponível.');
        next.cursor=phase.participantIds.indexOf(id);
        await combat.setFlag(SYSTEM_ID,TIME_OUT_FLAG,next);
        await fx.setFlag(SYSTEM_ID,'nativeLot19State',{...fx.getFlag(SYSTEM_ID,'nativeLot19State'),remaining:next.remaining});
        if(!nextId)await resetBubbleRound(combat,next);
        if(combat.turn!==index)await combat.update({turn:index},{m616TimeOutTransition:true,m616BubbleTransition:true});
        await m?.update({content:`<p><b>Time-Out Bubble</b> — rodada exclusiva ${next.total-next.remaining+1}/${next.total}; ${next.remaining} restante(s).</p>`});
        return true;
      }
    }
    if(!end&&!phase.participantIds&&phase.remaining>1&&cb&&fx){
      const next={...phase,remaining:phase.remaining-1};
      await combat.setFlag(SYSTEM_ID,TIME_OUT_FLAG,next);
      await fx.setFlag(SYSTEM_ID,'nativeLot19State',{...fx.getFlag(SYSTEM_ID,'nativeLot19State'),remaining:next.remaining});
      await resetActiveCombatant(combat,{force:true});
      await m?.update({content:`<p><b>Time-Out</b> — rodada exclusiva ${next.total-next.remaining+1}/${next.total}; ${next.remaining} restante(s).</p>`});
      return true;
    }
    await combat.unsetFlag(SYSTEM_ID,TIME_OUT_FLAG);
    if(phase.banks)await restoreBubbleBanks(combat,phase);
    else if(cb)await queueCombatantWrite(combat.id,cb.id,()=>persistState(cb,phase.bank));
    const originalIndex=Array.from(combat.turns??[]).findIndex(c=>c.id===phase.originalCombatantId);
    if(combat.started&&originalIndex>=0&&combat.turn!==originalIndex)await combat.update({turn:originalIndex},{m616TimeOutTransition:true,m616BubbleTransition:!!phase.participantIds});
    if(removeEffect&&fx)await fx.delete();
    await m?.update({content:`<p><b>${phase.label??'Time-Out'}</b> — encerrado. Iniciativa normal restaurada.</p>`});
    return true;
  }finally{timeOutBusy.delete(combat.id);}
}
const SOCKET_NAME = `system.${SYSTEM_ID}`;
const POPUP_ID = "m616-turn-tracker-window";
const STORAGE_KEY = `${SYSTEM_ID}.turnTrackerWindow.v1`;
function compactModeEnabled() {
  try { return game.settings.get(SYSTEM_ID, "compactCombatHUD") !== false; }
  catch (_error) { return false; }
}

const IGNORED_MOVEMENT_METHODS = new Set(["config", "paste", "undo"]);
const processedMovements = new Set();
const spendAcks=new Map();
const pendingSpendWrites=new Map();
/** Resource spends and phase/turn resets must share a per-combatant write queue.
 * Otherwise an asynchronous bonus-round spend can overwrite the fresh state
 * written when round 1 begins (especially when the turn index stays at 0).
 */
function queueCombatantWrite(combatId, combatantId, callback) {
  const key = `${combatId}|${combatantId}`;
  const previous = pendingSpendWrites.get(key) ?? Promise.resolve();
  const job = previous.catch(() => {}).then(callback);
  pendingSpendWrites.set(key, job);
  void job.then(
    () => { if (pendingSpendWrites.get(key) === job) pendingSpendWrites.delete(key); },
    () => { if (pendingSpendWrites.get(key) === job) pendingSpendWrites.delete(key); },
  );
  return job;
}
function serializeSpend(payload, user) {
  return queueCombatantWrite(payload.combatId, payload.combatantId,
    () => applyRequest(payload, user));
}

const processedDestinations = new Map();
const pendingCoordinateOrigins = new Map();
const COORDINATE_FALLBACK_DELAY_MS = 250;
const DESTINATION_DEDUPE_MS = 750;
const SCENE_TOOL_NAME = "m616TurnTracker";
const FALLBACK_POPUP_IMAGE = "icons/svg/mystery-man.svg";
const popupImageStatus = new Map();
const POPUP_RENDER_MIN_INTERVAL_MS = 120;
const GEOMETRY_SAVE_DELAY_MS = 180;
const INITIATIVE_PROMPT_DELAY_MS = 120;

const RESOURCE_LABELS = Object.freeze({
  action: "Ação Padrão",
  reaction: "Reação",
  movement: "Movimento",
});
const RESOURCE_SHORT = Object.freeze({
  action: "P",
  reaction: "R",
  movement: "M",
});

const DEFAULT_WINDOW_STATE = Object.freeze({
  open: true,
  minimized: false,
  left: 24,
  top: 120,
  width: 420,
  height: 420,
});

let popupRenderQueued = false;
let popupRenderTimer = null;
let popupRenderForce = false;
let popupLastRenderAt = 0;
let popupLastSignature = "";
let popupResizeObserver = null;
let geometrySaveTimer = null;
let lastSavedGeometry = "";
let windowState = loadWindowState();
let combatControlBusy = false;
let initiativeAutoStartBusy = false;
let initiativePromptOpenKey = "";
// Open once per encounter, so later additions do not override a manually closed window.
const autoOpenedEncounterIds = new Set();

function primaryGM() {
  return game.users?.find?.((user) => user.active && user.isGM) ?? null;
}

function isPrimaryGM() {
  return primaryGM()?.id === game.user?.id;
}

function combatantActor(combatant) {
  return combatant?.actor ?? combatant?.token?.actor ?? null;
}

function canControl(combatant, user = game.user) {
  if (!combatant || !user) return false;
  if (user.isGM) return true;
  const actor = combatantActor(combatant);
  const ownerLevel = CONST.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
  return !!actor?.testUserPermission?.(user, ownerLevel);
}

import {HIT_N_RUN_CREDIT,spendHitNRunCredit} from '../native-power-hit-n-run-movement.mjs';
const TEMP_MOVEMENT_FLAG = 'temporaryMovementPower';
function movementGrant(combatant) {
  const grant = combatant?.getFlag?.(SYSTEM_ID, TEMP_MOVEMENT_FLAG);
  return grant?.kind === 'teleport' ? grant : null;
}
function movementSpeedFor(combatant) {
  // Never overwrite the ordinary movement bank with a temporary teleport allowance.
  const grant = movementGrant(combatant);
  if (grant) return actorMovementForAction(combatantActor(combatant),grant.previousMode ?? 'walk',combatant.token).maximum;
  return combatantMovementMaximum(combatant);
}
function movementAlert(combatant, text, warning = false) {
  if (!text) return;
  const method = warning ? 'warn' : 'info';
  ui.notifications?.[method]?.(text);
  // The authoritative GM makes the resource change; owning players receive
  // the same message without duplicating the spend.
  game.socket?.emit?.(SOCKET_NAME, {
    type:'movementAlert',combatId:combatant?.combat?.id,
    combatantId:combatant?.id,text,warning,
  });
}
async function clearMovementGrant(combatant) {
  const grant = movementGrant(combatant);
  if (!grant) return false;
  const actor = combatantActor(combatant);
  await combatant.unsetFlag(SYSTEM_ID, TEMP_MOVEMENT_FLAG);
  if (grant.effectId && actor?.deleteEmbeddedDocuments) {
    try { await actor.deleteEmbeddedDocuments('ActiveEffect',[grant.effectId]); }
    catch(error) { console.warn('[D616] Falha ao remover efeito temporário',error); }
  }
  // Teleport is represented by the temporary Combatant flag and Active Effect.
  // Never write `movementAction: 'teleport'`: Foundry v14 validates this field
  // against its registered movement actions and rejects unregistered choices.
  // The token keeps its original movement mode throughout the teleport.
  return true;
}
async function grantMovementPower(combatant,payload) {
  const actor = combatantActor(combatant);
  if (!actor?.createEmbeddedDocuments) return false;
  await clearMovementGrant(combatant);
  const maximum = Math.max(0,Number(payload.maximum)||0);
  if (maximum <= 0) return false;
  const name = String(payload.powerName||'Teleport').slice(0,90);
  let effect = null;
  try { effect = (await actor.createEmbeddedDocuments('ActiveEffect',[{
    name:`Movimento Temporário — ${name} (${maximum} espaços)`,
    img:'systems/multiverse-d616/icons/phasing.svg',
    type:'base',disabled:false,showIcon:2,changes:[],system:{changes:[]},
    duration:{},transfer:false,
    flags:{[SYSTEM_ID]:{temporaryMovementPower:{kind:'teleport',maximum,combatantId:combatant.id}}},
  }]))?.[0]; } catch (error) {
    console.warn('[D616] Efeito visual temporário de Teleport não pôde ser criado; reserva de movimento mantida.',error);
  }
  const previousMode = combatant.token?.movementAction || 'walk';
  await combatant.setFlag(SYSTEM_ID,TEMP_MOVEMENT_FLAG,{
    kind:'teleport',maximum,powerName:name,effectId:effect?.id||'',
    previousMode,resetKey:turnResetKey(combatant.combat ?? game.combat),
  });
  // Do not update TokenDocument.movementAction here: `teleport` is not a
  // registered Foundry v14 movement choice. The distance overlay reads this
  // temporary grant directly, independent of the token's normal mode.
  return true;
}

function stateFor(combatant) {
  const movementMax = movementSpeedFor(combatant);
  const raw=combatant?.getFlag?.(SYSTEM_ID, FLAG_KEY) ?? {};
  const state={...resolveTurnResourceState(sanitizeTurnState(
    raw, movementMax
  ), combatantActor(combatant)),scopedReactionUsed:nativeReactionUsage(raw.scopedReactionUsed),
    reactionSpendOrder:raw.reactionSpendOrder};
  return {...state,reactionSpendOrder:nativeReactionSpendOrder({state})};
}

function statesEqual(left, right) {
  return (
    Number(left?.actionUsed) === Number(right?.actionUsed) &&
    Number(left?.actionMax) === Number(right?.actionMax) &&
    Number(left?.reactionUsed) === Number(right?.reactionUsed) &&
    Number(left?.reactionMax) === Number(right?.reactionMax) &&
    JSON.stringify(nativeReactionUsage(left?.scopedReactionUsed)) === JSON.stringify(nativeReactionUsage(right?.scopedReactionUsed)) &&
    JSON.stringify(nativeReactionSpendOrder({state:left})) === JSON.stringify(nativeReactionSpendOrder({state:right})) &&
    Number(left?.movementUsed) === Number(right?.movementUsed) &&
    !!left?.movementExtraActionUsed === !!right?.movementExtraActionUsed &&
    Number(left?.movementMax) === Number(right?.movementMax) &&
    String(left?.resetKey ?? "") === String(right?.resetKey ?? "")
  );
}

async function persistState(combatant, state) {
  if (!combatant) return false;
  const current = stateFor(combatant);
  if (statesEqual(current, state)) return false;
  await combatant.setFlag(SYSTEM_ID, FLAG_KEY, state);
  return true;
}

function combatForId(combatId) {
  return findCombatById(game.combats, game.combat, combatId);
}

function resolveCombatant(combatId, combatantId) {
  return combatForId(combatId)?.combatants?.get?.(combatantId) ?? null;
}

async function applyRequest(payload, requestingUser) {
  const combatant = resolveCombatant(payload.combatId, payload.combatantId);
  if (!combatant || !canControl(combatant, requestingUser)) return false;

  const combat=combatForId(payload.combatId),phase=timeOutPhase(combat);
  if((!phaseAllows(phase,combatant.id)||actorTimeTagged(combatantActor(combatant),combat)) && (["consume","movementDistance","grantPowerMovement"].includes(payload.operation)||(payload.operation==='adjust'&&Number(payload.delta)>0)))return false;
  const movementMax = movementSpeedFor(combatant);
  const current = stateFor(combatant);
  const actor=combatantActor(combatant);
  let next = current;
  let scopeToSpend=null;

  if (payload.operation === "adjust") {
    next = adjustTurnState(current,payload.resource,Number(payload.delta),movementMax);
    if(payload.resource==='reaction'){
      const delta=Number(payload.delta);
      // A generic HUD control may never spend a category-restricted Reaction.
      // Track the exact spend order so refunds restore the last slot actually
      // used, even if that slot is an extra Reaction consumed before a generic.
      if(!Number.isInteger(delta))return false;
      const order=nativeReactionSpendOrder({state:current});
      if(delta>0){
        const genericUsed=order.filter(s=>s===GENERIC_REACTION).length;
        if(genericUsed+delta>genericReactionMaximum(actor))return false;
        next.reactionSpendOrder=[...order,...Array(delta).fill(GENERIC_REACTION)];
      }else if(delta<0){
        next.reactionSpendOrder=order.slice(0,Math.max(0,next.reactionUsed));
      }else{
        next.reactionSpendOrder=order;
      }
      next.scopedReactionUsed=nativeReactionUsage(next.reactionSpendOrder);
    }else{
      next.scopedReactionUsed=current.scopedReactionUsed;
      next.reactionSpendOrder=current.reactionSpendOrder;
    }
  } else if (payload.operation === "consume") {
    const resources = payload.resources;
    // Every GM-authorized spend uses the same serial queue and the live Actor.
    if (!validateTurnConsumption(current, resources, movementMax)) return false;
    const movementItem=actor?.items?.get?.(payload.itemId);
    if(resources?.includes('movement')&&['Blink Barrage','Teleport Blind'].includes(movementItem?.name)&&movementItem?.system?.powerSet==='Teleportation'&&current.movementUsed>=current.movementMax)return false;
    if(resources?.includes('reaction')){
      if(movementItem?.name==='Elemental Blast'&&movementItem.system?.powerSet==='Elemental Control'&&!weatherReaction(movementItem,actor,combatant.token))return false;
      const decision=nativeScopedReactionDecision({actor,state:current,
        itemId:payload.itemId,genericMax:genericReactionMaximum(actor)});
      if(!decision.ok)return false;
      scopeToSpend=decision.scope;
    }
    next = consumeTurnResources(current, resources, movementMax);
    next.reactionSpendOrder=resources?.includes('reaction')
      ?[...current.reactionSpendOrder,scopeToSpend??GENERIC_REACTION]
      :current.reactionSpendOrder;
    next.scopedReactionUsed=nativeReactionUsage(next.reactionSpendOrder);
  } else if (payload.operation === 'movementDistance') {
    const grant=combatant.getFlag?.(SYSTEM_ID,HIT_N_RUN_CREDIT);
    const credit=spendHitNRunCredit(grant,Number(payload.distance),combatant.combat??game.combat,combatant);
    const move = recordMovementDistance(current,credit.charged,movementMax);
    next = {...move.state,scopedReactionUsed:current.scopedReactionUsed,reactionSpendOrder:current.reactionSpendOrder};
    await persistState(combatant,next);
    // Only GM decrements the authenticated one-turn credit. A single long
    // movement may be partly free and partly charged to ordinary Movement.
    if(grant && (credit.free>0||!credit.valid)){
      if(credit.valid&&credit.remaining>0)
        await combatant.setFlag(SYSTEM_ID,HIT_N_RUN_CREDIT,{...grant,remaining:credit.remaining});
      else await combatant.unsetFlag(SYSTEM_ID,HIT_N_RUN_CREDIT);
    }
    if (move.actionSpent) movementAlert(combatant,
      `${combatant.name}: movimento excedeu ${movementMax} espaços. Ação Padrão utilizada para uma segunda Ação de Movimento.`);
    else if (move.exceeded && (move.needsExtra || current.movementUsed <= 2*movementMax)) movementAlert(combatant,
      `${combatant.name}: deslocamento excede os recursos disponíveis. O Mestre deve revisar o movimento.`,true);
    return true;
  } else if (payload.operation === 'grantPowerMovement') {
    return grantMovementPower(combatant,payload);
  } else if (payload.operation === "reset") {
    next = {...resetTurnState(current, current.resetKey, movementMax),scopedReactionUsed:[],reactionSpendOrder:[]};
  } else {
    return false;
  }

  await persistState(combatant, next);
  return true;
}

async function requestUpdate(combatant, request, {waitForAck=false}={}) {
  if (!combatant || !canControl(combatant)) return false;

  const payload = {
    type: "turnTrackerRequest",
    combatId: combatant.combat?.id ?? game.combat?.id,
    combatantId: combatant.id,
    ...request,
    userId: game.user.id,
  };

  if (game.user.isGM) return serializeSpend(payload, game.user);

  if (!primaryGM()) {
    ui.notifications?.warn?.(
      "O Controle de Turno precisa de um Mestre conectado para sincronizar alterações."
    );
    return false;
  }

  if(!waitForAck){game.socket.emit(SOCKET_NAME,payload);return true;}
  const requestId=foundry.utils.randomID();
  payload.requestId=requestId;
  return new Promise(resolve=>{
    const timeout=setTimeout(()=>{spendAcks.delete(requestId);resolve(false);},5000);
    spendAcks.set(requestId,result=>{clearTimeout(timeout);spendAcks.delete(requestId);resolve(result);});
    try{game.socket.emit(SOCKET_NAME,payload);}catch(error){clearTimeout(timeout);spendAcks.delete(requestId);resolve(false);}
  });
}

/** Foundry includes the authenticated sender id as the second argument in
 * relayed system socket messages. Never authorize with payload.userId alone.
 * If the transport does not provide it, fail closed instead of impersonating
 * an arbitrary player. Local GM operations bypass this socket path.
 */
export function authorizedTurnSocketSender(payload, senderId, users) {
  if(typeof senderId!=='string'||!senderId.trim()||!payload||!users?.get)return null;
  if(payload.userId!=null&&payload.userId!==senderId)return null;
  return users.get(senderId)??null;
}

// All native features share the system socket channel. Ignore other
// features' packets before looking up the authenticated user. Every packet
// addressed to the Turn Tracker still follows the existing authorization.
const TURN_TRACKER_SOCKET_TYPES = new Set([
  "turnTrackerResult", "initiativePrompt", "movementAlert",
  "turnTrackerRequest", "initiativeRollRequest", "initiativeResolutionRequest",
  "ultimateFantasticConsumeRequest",
]);
async function handleSocket(payload, senderId) {
  if (!TURN_TRACKER_SOCKET_TYPES.has(payload?.type)) return;
  const sender=authorizedTurnSocketSender(payload,senderId,game.users);
  if(!sender)return;
  if(payload.type==='turnTrackerResult'){
    // The authenticated sender is the GM, not the player who requested the
    // spend. v208/209 incorrectly encoded payload.userId as the recipient:
    // authorizedTurnSocketSender rejected every legitimate response, even
    // after the GM had already spent the Reaction. Keep them separate.
    if(!turnTrackerResultForRecipient(payload,sender,game.user?.id))return;
    if(spendAcks.has(payload.requestId))spendAcks.get(payload.requestId)(payload.success);
    return;
  }

  if (payload.type === "initiativePrompt") {
    if(!sender.isGM||game.user?.isGM)return;
    const combat = combatForId(payload.combatId);
    if (!combat) return;
    window.setTimeout(() => {
      showInitiativePrompt(combat, payload.promptId).catch((error) =>
        console.error(`[${SYSTEM_ID}] Initiative prompt failed`, error)
      );
    }, INITIATIVE_PROMPT_DELAY_MS);
    return;
  }

  if (payload.type === 'movementAlert') {
    if(!sender.isGM||game.user?.isGM)return; // originating GM already saw the notification
    const combatant = resolveCombatant(payload.combatId,payload.combatantId);
    if (combatant && canControl(combatant,game.user)) {
      ui.notifications?.[payload.warning?'warn':'info']?.(String(payload.text||''));
    }
    return;
  }
  if (!isPrimaryGM()) return;
  const requestingUser = sender;

  try {
    if (payload.type === "turnTrackerRequest") {
      const success=await serializeSpend(payload, requestingUser);
      if(payload.requestId)game.socket.emit(SOCKET_NAME,createTurnTrackerResult({
        requestId:payload.requestId,senderUserId:game.user.id,
        recipientUserId:requestingUser.id,success,
      }));
      return;
    }
    if (payload.type === "initiativeRollRequest") {
      await applyInitiativeRollRequest(payload, requestingUser);
      return;
    }
    if (payload.type === "initiativeResolutionRequest") {
      await applyInitiativeResolutionRequest(payload, requestingUser);
      return;
    }
    if (payload.type === "ultimateFantasticConsumeRequest") {
      await applyUltimateFantasticConsumeRequest(payload, requestingUser);
    }
  } catch (error) {
    if (payload.type === "turnTrackerRequest" && payload.requestId) {
      game.socket.emit(SOCKET_NAME,createTurnTrackerResult({
        requestId:payload.requestId,senderUserId:game.user.id,
        recipientUserId:requestingUser.id,success:false,
      }));
    }
    console.error(`[${SYSTEM_ID}] Turn Tracker socket update failed`, error);
  }
}

function combatantsArray(combat) {
  return Array.from(combat?.combatants?.values?.() ?? combat?.combatants ?? []);
}

function hasInitiative(combatant) {
  const value = combatant?.initiative;
  return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
}

function initiativePhase(combat) {
  const phase = combat?.getFlag?.(SYSTEM_ID, INITIATIVE_PHASE_FLAG);
  return phase?.active ? phase : null;
}

function bonusRound(combat) {
  const state = combat?.getFlag?.(SYSTEM_ID, BONUS_ROUND_FLAG);
  return state?.active ? state : null;
}

function initiativeMessageForCombatant(combat, combatant, promptId = "") {
  if (!combat || !combatant) return null;
  const messages = Array.from(game.messages?.contents ?? game.messages ?? []).reverse();
  return messages.find((message) => {
    const data = message?.getFlag?.(SYSTEM_ID, "initiative") ?? message?.flags?.[SYSTEM_ID]?.initiative;
    if (!data) return false;
    if (String(data.combatId ?? "") !== String(combat.id)) return false;
    if (String(data.combatantId ?? "") !== String(combatant.id)) return false;
    if (promptId && data.promptId && String(data.promptId) !== String(promptId)) return false;
    return !!message.rolls?.length;
  }) ?? null;
}

function activeDieResult(die) {
  const result = die?.results?.find?.((entry) => entry.active && !entry.discarded) ??
    die?.results?.find?.((entry) => !entry.discarded) ??
    die?.results?.[0];
  return result?.result == null ? null : Number(result.result);
}

function initiativeOutcomeFromMessage(message) {
  const roll = message?.rolls?.[0];
  if (!roll) return { fantastic: false, ultimate: false };
  let pool = null;
  const first = roll.terms?.[0];
  if (first instanceof foundry.dice.terms.PoolTerm) pool = first;
  else if (first instanceof foundry.dice.terms.ParentheticalTerm && first.roll?.terms?.[0] instanceof foundry.dice.terms.PoolTerm) {
    pool = first.roll.terms[0];
  }
  if (!pool?.rolls || pool.rolls.length < 3) {
    return { fantastic: !!roll.isFantastic, ultimate: false };
  }
  const left = activeDieResult(pool.rolls[0]?.terms?.[0]);
  const marvel = activeDieResult(pool.rolls[1]?.terms?.[0]);
  const right = activeDieResult(pool.rolls[2]?.terms?.[0]);
  const fantastic = marvel === 1;
  return { fantastic, ultimate: fantastic && left === 6 && right === 6 &&
    !roll.options?.forceMarvelM && !roll.options?.ultimateFantasticApplied };
}

function actorHasPower(actor, name) {
  const wanted = String(name ?? "").trim().toLowerCase();
  return Array.from(actor?.items ?? []).some(
    (item) => item?.type === "power" && !powerSuppressed(item) && String(item.name ?? "").trim().toLowerCase() === wanted
  ) || hasEquipmentPermanentPower(actor,wanted);
}

function actorIsSurprised(actor) {
  try {
    if (actor?.statuses?.has?.("mmrpg.surprised")) return true;
  } catch (_) {}
  return Array.from(actor?.effects ?? []).some(
    (effect) => !effect?.disabled && Array.from(effect?.statuses ?? []).includes("mmrpg.surprised")
  );
}

function initiativeModifierForCombatant(combatant) {
  const init = combatantActor(combatant)?.system?.attributes?.init ?? {};
  const bonus=passivePowerBenefits(combatantActor(combatant));
  // The Central grants the same optional initiative Edge used by the native
  // initiative card; do not double the existing Situational Awareness Edge.
  const edge=!!init.edge||bonus.initiativeEdge;
  const trouble=!!init.trouble;
  if (edge === trouble) return null;
  return edge ? "edge" : "trouble";
}

function initiativeResolutionForCombatant(combatant) {
  const resolution = combatant?.getFlag?.(SYSTEM_ID, INITIATIVE_RESOLUTION_FLAG);
  return resolution && typeof resolution === "object" ? resolution : null;
}

function pendingInitiativeResolutions(combat) {
  return combatantsArray(combat).filter(
    (combatant) => initiativeResolutionForCombatant(combatant)?.pending === true
  );
}


function activePlayerOwners(combatant) {
  const actor = combatantActor(combatant);
  if (!actor || combatant?.hidden) return [];
  const ownerLevel = CONST.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
  return Array.from(game.users ?? [])
    .filter((user) =>
      user?.active &&
      !user.isGM &&
      actor.testUserPermission?.(user, ownerLevel)
    )
    .sort((left, right) =>
      String(left.name ?? left.id).localeCompare(String(right.name ?? right.id), game.i18n?.lang)
    );
}

function initiativeControllerForCombatant(combatant) {
  return activePlayerOwners(combatant)[0] ?? primaryGM();
}

function initiativeTargetsForUser(combat, user) {
  if (!combat || !user) return [];
  return combatantsArray(combat).filter((combatant) => {
    if (hasInitiative(combatant)) return false;
    return initiativeControllerForCombatant(combatant)?.id === user.id;
  });
}

function pendingInitiativeCombatants(combat) {
  return combatantsArray(combat).filter((combatant) => !hasInitiative(combatant));
}

async function rollInitiativeForCombatants(combat, combatantIds) {
  if (!combat || !combatantIds?.length) return false;
  const validIds = [...new Set(combatantIds)]
    .filter((id) => combat.combatants?.has?.(id))
    .filter((id) => !hasInitiative(combat.combatants.get(id)));
  if (!validIds.length) return false;

  const phase = initiativePhase(combat);
  for (const id of validIds) {
    const combatant = combat.combatants.get(id);
    const modifier = initiativeModifierForCombatant(combatant);
    const resolution = {
      pending: !!modifier,
      modifier,
      promptId: phase?.promptId ?? "",
      createdAt: Date.now(),
    };

    if (modifier) {
      await combatant.setFlag(SYSTEM_ID, INITIATIVE_RESOLUTION_FLAG, resolution);
    } else if (initiativeResolutionForCombatant(combatant)) {
      await combatant.unsetFlag(SYSTEM_ID, INITIATIVE_RESOLUTION_FLAG);
    }

    try {
      await combat.rollInitiative(id, {
        updateTurn: false,
        messageOptions: {
          flags: {
            [SYSTEM_ID]: {
              initiative: {
                version: 1,
                combatId: combat.id,
                combatantId: id,
                promptId: phase?.promptId ?? "",
                modifier,
                resolved: !modifier,
              },
            },
          },
        },
      });
    } catch (error) {
      if (modifier) {
        await combatant.unsetFlag(SYSTEM_ID, INITIATIVE_RESOLUTION_FLAG).catch(() => {});
      }
      throw error;
    }
  }

  await maybeStartCombatAfterInitiative(combat);
  return true;
}

async function applyInitiativeRollRequest(payload, requestingUser) {
  const combat = combatForId(payload.combatId);
  const phase = initiativePhase(combat);
  if (!combat || combat.started || !phase) return false;
  if (payload.promptId && phase.promptId !== payload.promptId) return false;

  const allowed = new Set(
    initiativeTargetsForUser(combat, requestingUser).map((combatant) => combatant.id)
  );
  const requested = (payload.combatantIds ?? []).filter((id) => allowed.has(id));
  if (!requested.length) return false;
  return rollInitiativeForCombatants(combat, requested);
}

async function requestInitiativeRoll(combat, combatantIds, promptId) {
  if (!combat || !combatantIds?.length) return false;
  if (game.user?.isGM) return rollInitiativeForCombatants(combat, combatantIds);

  // Roll one Combatant at a time so each initiative message carries an
  // explicit Combat/Combatant reference. This is required to update the
  // correct turn order after a localized Edge/Trouble reroll.
  try {
    return await rollInitiativeForCombatants(combat, combatantIds);
  } catch (error) {
    console.warn(`[${SYSTEM_ID}] Player initiative roll required GM fallback`, error);
  }

  if (!primaryGM()) {
    ui.notifications?.warn?.("É necessário um Mestre conectado para registrar a iniciativa.");
    return false;
  }

  game.socket.emit(SOCKET_NAME, {
    type: "initiativeRollRequest",
    combatId: combat.id,
    promptId,
    combatantIds,
    userId: game.user.id,
  });
  return true;
}

async function applyInitiativeResolutionRequest(payload, requestingUser) {
  const combat = combatForId(payload.combatId);
  const combatant = combat?.combatants?.get?.(payload.combatantId) ?? null;
  if (!combat || !combatant || !canControl(combatant, requestingUser)) return false;

  const value = payload.initiative;
  if (value !== null && value !== undefined) {
    const initiative = Number(value);
    if (!Number.isFinite(initiative)) return false;
    await combat.setInitiative(combatant.id, initiative);
  }

  const current = initiativeResolutionForCombatant(combatant) ?? {};
  await combatant.setFlag(SYSTEM_ID, INITIATIVE_RESOLUTION_FLAG, {
    ...current,
    pending: false,
    resolvedAt: Date.now(),
    resolvedBy: requestingUser.id,
    messageId: payload.messageId ?? current.messageId ?? null,
  });

  const message = payload.messageId ? game.messages?.get?.(payload.messageId) : null;
  if (message) {
    await message.update({
      [`flags.${SYSTEM_ID}.initiative.resolved`]: true,
      [`flags.${SYSTEM_ID}.initiative.resolvedAt`]: Date.now(),
    }).catch((error) =>
      console.warn(`[${SYSTEM_ID}] Could not mirror initiative resolution on ChatMessage`, error)
    );
  }

  await maybeStartCombatAfterInitiative(combat);
  schedulePopupRender({ force: true });
  return true;
}

async function requestInitiativeResolution({
  combatId,
  combatantId,
  initiative = null,
  messageId = null,
} = {}) {
  const combatant = resolveCombatant(combatId, combatantId);
  if (!combatant || !canControl(combatant)) return false;

  const payload = {
    type: "initiativeResolutionRequest",
    combatId,
    combatantId,
    initiative,
    messageId,
    userId: game.user.id,
  };

  if (game.user?.isGM) {
    return applyInitiativeResolutionRequest(payload, game.user);
  }

  if (!primaryGM()) {
    ui.notifications?.warn?.("É necessário um Mestre conectado para atualizar a iniciativa.");
    return false;
  }

  game.socket.emit(SOCKET_NAME, payload);
  return true;
}

function initiativePromptContent(targets, isGM) {
  const intro = isGM
    ? "Jogue a iniciativa dos combatentes sem um jogador ativo responsável."
    : "Jogue a iniciativa dos seus personagens neste combate.";
  const rows = targets.map((combatant) => {
    const actor = combatantActor(combatant);
    const name = combatant.name ?? actor?.name ?? "Combatente";
    const modifier = initiativeModifierForCombatant(combatant);
    const modifierLabel = modifier === "edge" ? "Edge" : modifier === "trouble" ? "Trouble" : "";
    const baseNote = isGM
      ? (activePlayerOwners(combatant).length ? "Jogador indisponível" : "Sem dono ativo")
      : "Seu personagem";
    const note = modifierLabel ? `${baseNote} · ${modifierLabel} na iniciativa` : baseNote;
    return `<li><strong>${escapeHtml(name)}</strong><span>${escapeHtml(note)}</span></li>`;
  }).join("");
  return `<div class="m616-initiative-prompt">
    <p>${escapeHtml(intro)}</p>
    <ul>${rows}</ul>
    <p class="m616-initiative-hint">O combate começa automaticamente quando todas as iniciativas e os Edge/Trouble forem resolvidos.</p>
  </div>`;
}

async function showInitiativePrompt(combat, promptId) {
  const phase = initiativePhase(combat);
  if (!combat || combat.started || !phase) return false;
  if (promptId && phase.promptId !== promptId) return false;

  const targets = initiativeTargetsForUser(combat, game.user);
  if (!targets.length) {
    if (isPrimaryGM()) await maybeStartCombatAfterInitiative(combat);
    return false;
  }

  const key = `${combat.id}:${phase.promptId}:${game.user.id}`;
  if (initiativePromptOpenKey === key) return false;
  initiativePromptOpenKey = key;

  const DialogV2 = foundry.applications?.api?.DialogV2;
  try {
    let result = null;
    const content = initiativePromptContent(targets, !!game.user?.isGM);
    if (DialogV2?.wait) {
      result = await DialogV2.wait({
        window: { title: "Jogar Iniciativa" },
        content,
        modal: true,
        buttons: [
          {
            action: "roll",
            label: targets.length === 1 ? "Jogar Iniciativa" : "Jogar Todas",
            icon: "fa-solid fa-dice-d6",
            default: true,
            callback: () => "roll",
          },
          {
            action: "later",
            label: "Agora não",
            icon: "fa-solid fa-clock",
            callback: () => null,
          },
        ],
        close: () => null,
      });
    } else {
      result = await new Promise((resolve) => {
        new Dialog({
          title: "Jogar Iniciativa",
          content,
          buttons: {
            roll: {
              icon: '<i class="fa-solid fa-dice-d6"></i>',
              label: targets.length === 1 ? "Jogar Iniciativa" : "Jogar Todas",
              callback: () => resolve("roll"),
            },
            later: {
              icon: '<i class="fa-solid fa-clock"></i>',
              label: "Agora não",
              callback: () => resolve(null),
            },
          },
          default: "roll",
          close: () => resolve(null),
        }).render(true);
      });
    }

    if (result === "roll") {
      await requestInitiativeRoll(
        combat,
        targets.map((combatant) => combatant.id),
        phase.promptId
      );
    }
    return result === "roll";
  } finally {
    initiativePromptOpenKey = "";
  }
}

async function broadcastInitiativePrompts(combat, promptId) {
  game.socket.emit(SOCKET_NAME, {
    type: "initiativePrompt",
    combatId: combat.id,
    promptId,
    userId: game.user.id,
  });
  await showInitiativePrompt(combat, promptId);
}

async function beginInitiativePhase(combat) {
  if (!game.user?.isGM || !combat || combat.started) return false;
  const combatants = combatantsArray(combat);
  if (!combatants.length) {
    ui.notifications?.warn?.("Adicione combatentes antes de iniciar o combate.");
    return false;
  }

  const existing = initiativePhase(combat);
  if (existing) {
    const missing = pendingInitiativeCombatants(combat).length;
    const unresolved = pendingInitiativeResolutions(combat).length;
    if (!missing && unresolved) {
      ui.notifications?.info?.(
        `${unresolved} iniciativa${unresolved === 1 ? "" : "s"} aguardando Edge/Trouble ou “Manter iniciativa” no chat.`
      );
    }
    await broadcastInitiativePrompts(combat, existing.promptId);
    return true;
  }

  await Promise.all(
    combatants.map((combatant) =>
      initiativeResolutionForCombatant(combatant)
        ? combatant.unsetFlag(SYSTEM_ID, INITIATIVE_RESOLUTION_FLAG).catch(() => {})
        : Promise.resolve()
    )
  );
  await combat.resetAll({ updateTurn: false });
  const promptId = foundry.utils.randomID();
  await combat.setFlag(SYSTEM_ID, INITIATIVE_PHASE_FLAG, {
    active: true,
    promptId,
    startedAt: Date.now(),
    startedBy: game.user.id,
  });
  await broadcastInitiativePrompts(combat, promptId);
  await maybeStartCombatAfterInitiative(combat);
  return true;
}

async function maybeStartCombatAfterInitiative(combat) {
  if (!isPrimaryGM() || initiativeAutoStartBusy || !combat || combat.started) return false;
  const phase = initiativePhase(combat);
  if (
    !phase ||
    pendingInitiativeCombatants(combat).length ||
    pendingInitiativeResolutions(combat).length
  ) return false;

  // updateCombatant can fire before Foundry finishes creating the initiative
  // ChatMessage. Wait for every final roll message so Fantastic / 6M6 is read
  // from the actual kept dice, including Edge or Trouble.
  const missingRollMessage = combatantsArray(combat).some(
    (combatant) => !initiativeMessageForCombatant(combat, combatant, phase.promptId)
  );
  if (missingRollMessage) return false;

  initiativeAutoStartBusy = true;
  try {
    const outcomes = new Map();
    for (const combatant of combatantsArray(combat)) {
      const message = initiativeMessageForCombatant(combat, combatant, phase.promptId);
      outcomes.set(combatant.id, initiativeOutcomeFromMessage(message));
    }

    await combat.unsetFlag(SYSTEM_ID, INITIATIVE_PHASE_FLAG);
    await combat.startCombat();

    const ordered = Array.from(combat.turns ?? []);
    const eligibleIds = ordered
      .filter((combatant) => {
        const actor = combatantActor(combatant);
        if (!actor || combatant.defeated || actorIsSurprised(actor)) return false;
        return outcomes.get(combatant.id)?.fantastic || actorHasPower(actor, "Danger Sense");
      })
      .map((combatant) => combatant.id);
    const ultimateIds = ordered
      .filter((combatant) => eligibleIds.includes(combatant.id) && outcomes.get(combatant.id)?.ultimate)
      .map((combatant) => combatant.id);

    if (eligibleIds.length) {
      await combat.setFlag(SYSTEM_ID, BONUS_ROUND_FLAG, {
        active: true,
        eligibleIds,
        ultimateIds,
        usedUltimateIds: [],
        startedAt: Date.now(),
      });
      const firstIndex = ordered.findIndex((combatant) => combatant.id === eligibleIds[0]);
      if (firstIndex >= 0 && Number(combat.turn) !== firstIndex) {
        await combat.update({ turn: firstIndex }, { m616BonusTransition: true });
      }
      // startCombat() already set a regular-round reset key. If the first
      // bonus combatant is also first in initiative (turn 0), Foundry makes no
      // turn update here. Explicitly establish the BONUS-phase resource bank.
      await resetActiveCombatant(combat);
      const names = eligibleIds.map((id) => combat.combatants.get(id)?.name).filter(Boolean).join(", ");
      await ChatMessage.create({
        content: `<div class="m616-card"><b>Rodada Bônus</b><br>${escapeHtml(names)} podem agir antes da rodada principal.${ultimateIds.length ? "<br><b>6M6:</b> quem obteve Ultimate Fantastic pode transformar o Marvel Die em M em um teste desta rodada bônus." : ""}</div>`
      });
    }
    return true;
  } catch (error) {
    console.error(`[${SYSTEM_ID}] Could not auto-start combat after initiative`, error);
    ui.notifications?.error?.("As iniciativas foram lançadas, mas o combate não pôde ser iniciado.");
    return false;
  } finally {
    initiativeAutoStartBusy = false;
  }
}

function bonusOrderedIds(combat, state = bonusRound(combat)) {
  if (!combat || !state) return [];
  const allowed = new Set(state.eligibleIds ?? []);
  return Array.from(combat.turns ?? []).map((combatant) => combatant.id).filter((id) => allowed.has(id));
}

async function advanceBonusTurn(combat, direction = 1) {
  if(timeOutPhase(combat))return direction>0?advanceTimeOut(combat):false;
  const state = bonusRound(combat);
  if (!state) return direction < 0 ? combat.previousTurn() : combat.nextTurn();
  const ids = bonusOrderedIds(combat, state).filter(id=>id===combat.combatant?.id||!actorTimeTagged(combat.combatants.get(id)?.actor,combat));
  if (!ids.length) {
    await combat.unsetFlag(SYSTEM_ID, BONUS_ROUND_FLAG);
    const result = await combat.update({ turn: 0 }, { m616BonusTransition: true });
    // A phase transition is a new turn even if the numeric turn remains 0.
    await resetActiveCombatant(combat, { force: true });
    return result;
  }
  const currentId = combat.combatant?.id;
  const pos = Math.max(0, ids.indexOf(currentId));
  const targetPos = pos + (direction < 0 ? -1 : 1);

  if (direction < 0) {
    if (targetPos < 0) return false;
    const index = Array.from(combat.turns ?? []).findIndex((combatant) => combatant.id === ids[targetPos]);
    return index >= 0 ? combat.update({ turn: index }, { m616BonusTransition: true }) : false;
  }

  if (targetPos < ids.length) {
    const index = Array.from(combat.turns ?? []).findIndex((combatant) => combatant.id === ids[targetPos]);
    return index >= 0 ? combat.update({ turn: index }, { m616BonusTransition: true }) : false;
  }

  await combat.unsetFlag(SYSTEM_ID, BONUS_ROUND_FLAG);
  ui.notifications?.info?.("Rodada Bônus encerrada. Começa a Rodada 1.");
  const result = await combat.update({ turn: 0 }, { m616BonusTransition: true });
  // The first regular turn always receives fresh Action, Reaction and Movement,
  // including when its index is the SAME index as the final bonus turn.
  await resetActiveCombatant(combat, { force: true });
  return result;
}

async function consumeUltimateFantastic(combat, combatantId) {
  const state = bonusRound(combat);
  if (!state || !state.ultimateIds?.includes?.(combatantId)) return false;
  const used = new Set(state.usedUltimateIds ?? []);
  if (used.has(combatantId)) return false;
  used.add(combatantId);
  await combat.setFlag(SYSTEM_ID, BONUS_ROUND_FLAG, { ...state, usedUltimateIds: Array.from(used) });
  schedulePopupRender({ force: true });
  return true;
}

async function applyUltimateFantasticConsumeRequest(payload, requestingUser) {
  const combat = combatForId(payload.combatId);
  const combatant = combat?.combatants?.get?.(payload.combatantId);
  if (!combat || !combatant || !canControl(combatant, requestingUser)) return false;
  return consumeUltimateFantastic(combat, combatant.id);
}

async function requestUltimateFantastic(actor) {
  const combat = game.combat;
  const state = bonusRound(combat);
  if (!combat?.started || !state || !actor) return false;
  const combatant = combatantForActor(actor);
  if (!combatant) return false;
  if (!state.ultimateIds?.includes?.(combatant.id)) return false;
  if (state.usedUltimateIds?.includes?.(combatant.id)) return false;

  const content = `<p><b>${escapeHtml(combatant.name ?? actor.name)}</b> obteve <b>6M6</b> na iniciativa.</p><p>Transformar o Marvel Die em <b>M</b> neste teste?</p>`;
  const DialogV2 = foundry.applications?.api?.DialogV2;
  let useIt = false;
  if (DialogV2?.wait) {
    useIt = await DialogV2.wait({
      window: { title: "Ultimate Fantastic Initiative" },
      content,
      modal: true,
      buttons: [
        {
          action: "use",
          label: "Usar 6M6",
          icon: "fa-solid fa-burst",
          default: true,
          callback: () => true,
        },
        {
          action: "save",
          label: "Guardar",
          icon: "fa-solid fa-hourglass-half",
          callback: () => false,
        },
      ],
      close: () => false,
    });
  } else {
    useIt = await new Promise((resolve) => new Dialog({
      title: "Ultimate Fantastic Initiative",
      content,
      buttons: { yes: { label: "Usar 6M6", callback: () => resolve(true) }, no: { label: "Guardar", callback: () => resolve(false) } },
      default: "yes",
      close: () => resolve(false),
    }).render(true));
  }
  if (!useIt) return false;

  if (game.user?.isGM) await consumeUltimateFantastic(combat, combatant.id);
  else {
    if (!primaryGM()) {
      ui.notifications?.warn?.("É necessário um Mestre conectado para usar o 6M6.");
      return false;
    }
    game.socket.emit(SOCKET_NAME, {
      type: "ultimateFantasticConsumeRequest",
      combatId: combat.id,
      combatantId: combatant.id,
      userId: game.user.id,
    });
  }
  return true;
}

async function confirmEndCombat(combat) {
  const DialogV2 = foundry.applications?.api?.DialogV2;
  const content = `<p>Finalizar <b>${escapeHtml(combat?.name ?? "este combate")}</b>?</p>`;
  if (DialogV2?.wait) {
    return DialogV2.wait({
      window: { title: "Finalizar Combate" },
      content,
      modal: true,
      buttons: [
        {
          action: "end",
          label: "Finalizar Combate",
          icon: "fa-solid fa-flag-checkered",
          callback: () => true,
        },
        {
          action: "cancel",
          label: "Cancelar",
          icon: "fa-solid fa-xmark",
          default: true,
          callback: () => false,
        },
      ],
      close: () => false,
    });
  }
  return new Promise((resolve) => {
    new Dialog({
      title: "Finalizar Combate",
      content,
      buttons: {
        end: { label: "Finalizar Combate", callback: () => resolve(true) },
        cancel: { label: "Cancelar", callback: () => resolve(false) },
      },
      default: "cancel",
      close: () => resolve(false),
    }).render(true);
  });
}

async function runCombatControl(action, button) {
  if (!game.user?.isGM || button?.disabled || combatControlBusy) return false;
  const combat = game.combat;
  if (!combat) {
    ui.notifications?.warn?.("Nenhum combate ativo.");
    return false;
  }

  combatControlBusy = true;
  button?.classList?.add("is-busy");
  try {
    if (action === "start") return await beginInitiativePhase(combat);
    if (action === "previous") return combat.started ? await advanceBonusTurn(combat, -1) : false;
    if (action === "next") return combat.started ? await advanceBonusTurn(combat, 1) : false;
    if (action === "end") {
      if (!combat.started || !(await confirmEndCombat(combat))) return false;
      return await combat.endCombat();
    }
    return false;
  } catch (error) {
    console.error(`[${SYSTEM_ID}] Combat control '${action}' failed`, error);
    ui.notifications?.error?.("Não foi possível executar o controle do combate.");
    return false;
  } finally {
    combatControlBusy = false;
    button?.classList?.remove("is-busy");
    schedulePopupRender({ force: true });
  }
}

function actorsMatch(candidate, actor, { allowBaseId = false } = {}) {
  if (!candidate || !actor) return false;
  if (candidate === actor) return true;
  if (candidate.uuid && actor.uuid && candidate.uuid === actor.uuid) return true;
  if (allowBaseId && candidate.id && actor.id && candidate.id === actor.id) return true;
  return false;
}

/**
 * Resolve the combatant which owns an Item use.
 *
 * Reactions are commonly rolled while another combatant has the active turn,
 * so limiting Item tracking to combat.combatant silently discarded them.
 */
function combatantForActor(actor) {
  const combat = game.combat;
  if (!combat?.started || !actor) return null;

  // Vehicle Powers are executed during a crew member's turn, never on a
  // fictitious extra turn for the vehicle. Their action/reaction expense uses
  // that passenger's Combatant; the vehicle keeps its own Focus/Health.
  if(actor.type==='vehicle') {
    const selected=canvas?.tokens?.controlled?.map(t=>t.document)
      .find(t=>t?.actorId===actor.id);
    const candidates=(canvas?.scene?.tokens?.contents??[]).filter(t=>t.actorId===actor.id);
    const ship=selected ?? (candidates.length===1 ? candidates[0] : null);
    return vehicleCrewCombatant(combat,ship,game.user);
  }

  const combatants = Array.from(combat.combatants?.values?.() ?? combat.combatants ?? []);
  if (!combatants.length) return null;

  // Synthetic Token Actors can be matched unambiguously by Token ID.
  const actorTokenId = actor?.token?.id ?? actor?.token?._id ?? null;
  if (actorTokenId) {
    const tokenMatch = combatants.find((combatant) =>
      (combatant.tokenId ?? combatant.token?.id) === actorTokenId
    );
    if (tokenMatch) return tokenMatch;
  }

  // Prefer exact object/UUID identity, including the combatant's Token Actor.
  const exact = combatants.find((combatant) =>
    actorsMatch(combatantActor(combatant), actor) ||
    actorsMatch(combatant?.token?.actor, actor)
  );
  if (exact) return exact;

  // Linked tokens share the base Actor ID. If there is only one such
  // combatant, this is safe and supports Items rolled from the world Actor.
  const baseMatches = combatants.filter((combatant) =>
    actorsMatch(combatantActor(combatant), actor, { allowBaseId: true }) ||
    actorsMatch(combatant?.token?.actor, actor, { allowBaseId: true })
  );
  if (baseMatches.length === 1) return baseMatches[0];

  // In the rare case of duplicate linked tokens, prefer a controlled token,
  // then the active combatant, rather than recording against an arbitrary copy.
  const controlledIds = new Set((canvas?.tokens?.controlled ?? []).map((token) => token.id));
  return (
    baseMatches.find((combatant) => controlledIds.has(combatant.tokenId ?? combatant.token?.id)) ??
    baseMatches.find((combatant) => combatant.id === combat.combatant?.id) ??
    null
  );
}

function escapeHtml(value) {
  return foundry.utils.escapeHTML(String(value ?? ""));
}

async function chooseResource(item, resources) {
  const choices = resources.filter((resource) =>
    TURN_TRACKER_RESOURCES.includes(resource)
  );
  if (choices.length <= 1) return choices[0] ?? null;

  const DialogV2 = foundry.applications?.api?.DialogV2;
  if (DialogV2?.wait) {
    return DialogV2.wait({
      window: { title: "Controle de Turno" },
      content: `<p>Qual recurso foi usado por <b>${escapeHtml(item.name)}</b>?</p>`,
      buttons: choices.map((resource, index) => ({
        action: resource,
        label: RESOURCE_LABELS[resource],
        default: index === 0,
        callback: () => resource,
      })),
      close: () => null,
    });
  }

  return new Promise((resolve) => {
    const buttons = Object.fromEntries(
      choices.map((resource) => [
        resource,
        {
          label: RESOURCE_LABELS[resource],
          callback: () => resolve(resource),
        },
      ])
    );
    new Dialog({
      title: "Controle de Turno",
      content: `<p>Qual recurso foi usado por <b>${escapeHtml(item.name)}</b>?</p>`,
      buttons,
      default: choices[0],
      close: () => resolve(null),
    }).render(true);
  });
}

async function trackItemUse(item, preferredResource=null, explicitCombatant=null) {
  if (!automationEnabled('turnActions')) return false;
  const combatant = explicitCombatant??combatantForActor(item?.actor);
  if (!combatant || (explicitCombatant && !actorsMatch(combatantActor(combatant),item?.actor))) return false;

  const classification = classifyItemAction(item);
  if (classification.kind === "none") return false;
  if(item?.name==='Elemental Blast'&&item?.system?.powerSet==='Elemental Control'&&preferredResource==='reaction'&&!classification.resources.includes('reaction'))return false;

  let resources = classification.resources;
  if (classification.kind === "choice") {
    const chosen = preferredResource??await chooseResource(item, resources);
    if(!resources.includes(chosen))return false;
    if (!chosen) return false;
    resources = [chosen];
  }

  // GM resolves itemId from the combatant's Actor; do not trust client-sent
  // Power Set or let a generic Reaction consume a restricted bonus slot.
  const accepted = await requestUpdate(combatant, {operation:'consume',resources,itemId:item?.id},
    {waitForAck:preferredResource!=null||resources.includes('reaction')});
  if (accepted) {
    const power = teleportPowerGrant(item);
    if (power) {
      const granted = await requestUpdate(combatant,{operation:'grantPowerMovement',...power});
      if (!granted) console.warn('[D616] Não foi possível criar reserva de Teleport:', item.name);
    }
  }
  return accepted;
}

function formatValue(value) {
  return Number.isInteger(value)
    ? String(value)
    : String(Math.round(value * 10) / 10);
}

function loadWindowState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");
    return { ...DEFAULT_WINDOW_STATE, ...(parsed && typeof parsed === "object" ? parsed : {}) };
  } catch (_error) {
    return { ...DEFAULT_WINDOW_STATE };
  }
}

function saveWindowState(patch = {}) {
  windowState = { ...windowState, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(windowState));
  } catch (_error) {
    // localStorage can be unavailable in hardened browser profiles.
  }
}

function clampWindowGeometry(element) {
  if (!element) return;
  const minVisible = 48;
  const width = Math.max(element.offsetWidth || windowState.width, 300);
  const height = Math.max(element.offsetHeight || windowState.height, 150);
  const maxLeft = Math.max(0, window.innerWidth - minVisible);
  const maxTop = Math.max(0, window.innerHeight - minVisible);
  const left = Math.min(Math.max(Number(windowState.left) || 0, -width + minVisible), maxLeft);
  const top = Math.min(Math.max(Number(windowState.top) || 0, 0), maxTop);
  element.style.left = `${left}px`;
  element.style.top = `${top}px`;
}

function persistElementGeometry(element) {
  if (!element || element.hidden || element.classList.contains("is-minimized")) return;
  const rect = element.getBoundingClientRect();
  const geometry = {
    left: Math.round(rect.left),
    top: Math.round(rect.top),
    width: Math.round(rect.width),
    height: Math.round(rect.height),
  };
  const signature = `${geometry.left}:${geometry.top}:${geometry.width}:${geometry.height}`;
  if (signature === lastSavedGeometry) return;
  lastSavedGeometry = signature;
  saveWindowState(geometry);
}

function scheduleGeometryPersist(element) {
  if (geometrySaveTimer) window.clearTimeout(geometrySaveTimer);
  geometrySaveTimer = window.setTimeout(() => {
    geometrySaveTimer = null;
    persistElementGeometry(element);
  }, GEOMETRY_SAVE_DELAY_MS);
}

function showPopup(open = true) {
  const popup = ensurePopup();
  popup.hidden = !open;
  saveWindowState({ open });
  if (open) {
    clampWindowGeometry(popup);
    schedulePopupRender({ force: true, immediate: true });
  }
}

function setMinimized(minimized) {
  const popup = ensurePopup();
  popup.classList.toggle("is-minimized", minimized);
  const button = popup.querySelector("[data-m616-window-minimize]");
  if (button) {
    button.title = minimized ? "Restaurar janela" : "Minimizar janela";
    button.innerHTML = minimized
      ? '<i class="fa-solid fa-window-maximize" aria-hidden="true"></i>'
      : '<i class="fa-solid fa-window-minimize" aria-hidden="true"></i>';
  }
  saveWindowState({ minimized });
  if (!minimized) schedulePopupRender({ force: true, immediate: true });
}

function beginWindowDrag(event) {
  if (event.button !== 0 || event.target.closest("button")) return;
  const popup = event.currentTarget.closest(`#${POPUP_ID}`);
  if (!popup) return;

  event.preventDefault();
  const startRect = popup.getBoundingClientRect();
  const startX = event.clientX;
  const startY = event.clientY;
  popup.classList.add("is-dragging");

  const move = (moveEvent) => {
    const left = startRect.left + moveEvent.clientX - startX;
    const top = startRect.top + moveEvent.clientY - startY;
    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
  };

  const finish = () => {
    document.removeEventListener("pointermove", move);
    document.removeEventListener("pointerup", finish);
    document.removeEventListener("pointercancel", finish);
    popup.classList.remove("is-dragging");
    const rect = popup.getBoundingClientRect();
    saveWindowState({ left: Math.round(rect.left), top: Math.round(rect.top) });
    clampWindowGeometry(popup);
  };

  document.addEventListener("pointermove", move);
  document.addEventListener("pointerup", finish, { once: true });
  document.addEventListener("pointercancel", finish, { once: true });
}

function ensurePopup() {
  let popup = document.getElementById(POPUP_ID);
  if (popup) return popup;

  popup = document.createElement("section");
  popup.id = POPUP_ID;
  popup.className = "m616-turn-tracker-window";
  popup.setAttribute("role", "dialog");
  popup.setAttribute("aria-label", "Controle de Turno do Multiverse D616");
  popup.style.left = `${windowState.left}px`;
  popup.style.top = `${windowState.top}px`;
  popup.style.width = `${Math.max(Number(windowState.width) || 420, 300)}px`;
  popup.style.height = `${Math.max(Number(windowState.height) || 420, 180)}px`;
  popup.innerHTML = `
    <header class="m616-turn-window-header">
      <div class="m616-turn-window-title">
        <i class="fa-solid fa-stopwatch" aria-hidden="true"></i>
        <span>Controle de Turno</span>
      </div>
      <div class="m616-turn-window-actions">
        <button type="button" data-m616-window-minimize title="Minimizar janela" aria-label="Minimizar janela">
          <i class="fa-solid fa-window-minimize" aria-hidden="true"></i>
        </button>
        <button type="button" data-m616-window-close title="Fechar janela" aria-label="Fechar janela">
          <i class="fa-solid fa-xmark" aria-hidden="true"></i>
        </button>
      </div>
    </header>
    <div class="m616-turn-window-content" data-m616-popup-content></div>
  `;

  popup.querySelector(".m616-turn-window-header")?.addEventListener("pointerdown", beginWindowDrag);
  popup.querySelector("[data-m616-window-close]")?.addEventListener("click", () => showPopup(false));
  popup.querySelector("[data-m616-window-minimize]")?.addEventListener("click", () => {
    setMinimized(!popup.classList.contains("is-minimized"));
  });
  popup.addEventListener("click", (event) => {
    onPopupClick(event).catch((error) =>
      console.error(`[${SYSTEM_ID}] Turn Tracker popup click failed`, error)
    );
  });
  popup.addEventListener("contextmenu", (event) => {
    onPopupContextMenu(event).catch((error) =>
      console.error(`[${SYSTEM_ID}] Turn Tracker popup context action failed`, error)
    );
  });

  document.body.appendChild(popup);
  popupResizeObserver = new ResizeObserver(() => scheduleGeometryPersist(popup));
  popupResizeObserver.observe(popup);
  setMinimized(!!windowState.minimized);
  clampWindowGeometry(popup);
  return popup;
}

function combatantsForPopup(combat) {
  if (!combat) return [];
  const turns = Array.isArray(combat.turns) ? combat.turns : [];
  const combatants = turns.length ? turns : Array.from(combat.combatants ?? []);
  if (game.user?.isGM) return combatants;
  return combatants.filter((combatant) => !combatant?.hidden && combatant?.visible !== false);
}

function popupImageSource(combatant) {
  return (
    combatant?.token?.texture?.src ??
    combatant?.token?.img ??
    combatantActor(combatant)?.img ??
    FALLBACK_POPUP_IMAGE
  );
}

function probePopupImage(source) {
  if (!source || source === FALLBACK_POPUP_IMAGE || popupImageStatus.has(source)) return;
  popupImageStatus.set(source, "loading");
  const probe = new Image();
  probe.decoding = "async";
  probe.onload = () => {
    popupImageStatus.set(source, "valid");
    schedulePopupRender({ force: true });
  };
  probe.onerror = () => popupImageStatus.set(source, "invalid");
  probe.src = source;
}

function combatantImage(combatant) {
  const source = popupImageSource(combatant);
  if (!source || source === FALLBACK_POPUP_IMAGE) return FALLBACK_POPUP_IMAGE;
  const status = popupImageStatus.get(source);
  if (status === "valid") return source;
  if (!status) probePopupImage(source);
  return FALLBACK_POPUP_IMAGE;
}

function resourceButtonHtml(resource, state) {
  const used = state[`${resource}Used`];
  const label = RESOURCE_LABELS[resource];
  const maximum = state[`${resource}Max`];
  const exhausted = maximum > 0 && used >= maximum;
  const isGM = !!game.user?.isGM;
  const title = isGM
    ? `${label}: ${formatValue(used)} uso(s). Clique para adicionar; clique direito para desfazer.`
    : `${label}: ${formatValue(used)} uso(s).`;
  return `<button type="button"
    class="m616-popup-resource${isGM ? "" : " is-readonly"}${exhausted ? " is-exhausted" : ""}"
    data-m616-popup-resource="${resource}"
    title="${escapeHtml(title)}"
    ${isGM ? "" : 'disabled aria-disabled="true"'}>
    <span class="m616-popup-resource-short">${RESOURCE_SHORT[resource]}</span>
    <span class="m616-popup-resource-label">${escapeHtml(label)}</span>
    <strong title="${escapeHtml(`${formatValue(used)} de ${formatValue(maximum)} usados`)}">${formatValue(used)}<small>/${formatValue(maximum)}</small></strong>
  </button>`;
}

function renderCombatantRow(combatant, activeId, state) {
  const actor = combatantActor(combatant);
  const isActive = combatant.id === activeId;
  const name = combatant.name ?? actor?.name ?? "Combatente";
  const defeated = !!combatant.defeated;
  const resolution = initiativeResolutionForCombatant(combatant);
  const pendingModifier =
    resolution?.pending === true
      ? resolution.modifier === "edge"
        ? "Aguardando Edge"
        : resolution.modifier === "trouble"
          ? "Aguardando Trouble"
          : "Aguardando ajuste"
      : "";
  const resources = TURN_TRACKER_RESOURCES
    .map((resource) => resourceButtonHtml(resource, state))
    .join("");
  const bonus = bonusRound(combatant?.combat ?? game.combat);
  const ultimateAvailable = bonus?.ultimateIds?.includes?.(combatant.id) && !bonus?.usedUltimateIds?.includes?.(combatant.id);

  const image = combatantImage(combatant);
  return `<article class="m616-popup-combatant${isActive ? " is-active" : ""}${defeated ? " is-defeated" : ""}"
      data-m616-combatant-id="${escapeHtml(combatant.id)}">
    <div class="m616-popup-combatant-heading">
      <img src="${escapeHtml(image)}" alt="" loading="lazy" decoding="async">
      <div class="m616-popup-combatant-name" title="${escapeHtml(name)}">
        <strong>${escapeHtml(name)}</strong>
        <span>${isActive ? (bonus ? `Turno atual · Rodada Bônus${ultimateAvailable ? " · 6M6 disponível" : ""}` : "Turno atual") : defeated ? "Derrotado" : pendingModifier || (bonus?.eligibleIds?.includes?.(combatant.id) ? "Rodada Bônus" : "Aguardando")}</span>
      </div>
      ${game.user?.isGM ? `<button type="button" class="m616-popup-reset" data-m616-popup-reset
        title="Zerar Ação Padrão, Reação e Movimento deste combatente">
        <i class="fa-solid fa-rotate-left" aria-hidden="true"></i>
      </button>` : '<span class="m616-popup-reset-placeholder" aria-hidden="true"></span>'}
    </div>
    <div class="m616-popup-resources">${resources}</div>
  </article>`;
}

function gmCombatControlsHtml(combat, combatants) {
  if (!game.user?.isGM) return "";
  const started = !!combat?.started;
  const phase = initiativePhase(combat);
  const canStart = !started && combatants.length > 0;
  const canGoBack = started && !((Number(combat.round) || 0) <= 1 && (Number(combat.turn) || 0) <= 0);
  const buttons = [
    {
      action: "start",
      label: "Iniciar Combate",
      icon: phase ? "fa-solid fa-dice-d6" : "fa-solid fa-play",
      disabled: !canStart,
      title: phase ? "Reabrir o pedido de iniciativa" : "Pedir as iniciativas e iniciar o combate",
    },
    {
      action: "previous",
      label: "Retroceder Turno",
      icon: "fa-solid fa-backward-step",
      disabled: !canGoBack,
      title: "Voltar ao turno anterior",
    },
    {
      action: "next",
      label: "Avançar Turno",
      icon: "fa-solid fa-forward-step",
      disabled: !started,
      title: "Avançar para o próximo turno",
    },
    {
      action: "end",
      label: "Finalizar Combate",
      icon: "fa-solid fa-flag-checkered",
      disabled: !started,
      title: "Finalizar este combate",
    },
  ];
  return `<div class="m616-popup-navigation">
    ${buttons.map((entry) => `<button type="button"
      data-m616-combat-control="${entry.action}"
      title="${escapeHtml(entry.title)}"
      ${entry.disabled ? "disabled" : ""}>
      <i class="${entry.icon}" aria-hidden="true"></i>
      <span>${escapeHtml(entry.label)}</span>
    </button>`).join("")}
  </div>`;
}

// One read-only snapshot per popup render (nothing cached across frames).
function readPopupSnapshot(combat) {
  if (!combat) return null;
  const combatants = combatantsForPopup(combat);
  return {
    combatants, states: new Map(combatants.map(combatant => [combatant, stateFor(combatant)])),
    phase: initiativePhase(combat), bonus: bonusRound(combat), time: timeOutPhase(combat),
    pendingInitiatives: pendingInitiativeCombatants(combat).length,
    pendingResolutions: pendingInitiativeResolutions(combat).length,
  };
}

function popupSignature(combat, snapshot) {
  if (!combat) return "no-combat";
  const activeId = combat.combatant?.id ?? "";
  const {combatants, states, phase, bonus, time, pendingInitiatives, pendingResolutions} = snapshot;
  const rows = combatants.map((combatant) => {
    const state = states.get(combatant);
    return [
      combatant.id,
      combatant.name ?? combatantActor(combatant)?.name ?? "",
      combatant.initiative ?? null,
      !!combatant.defeated,
      !!combatant.hidden,
      combatant.id === activeId,
      popupImageSource(combatant),
      state.actionUsed,
      state.actionMax,
      state.reactionUsed,
      state.reactionMax,
      state.movementUsed,
      state.movementMax,
      state.resetKey,
    ];
  });
  return JSON.stringify([
    time?.remaining??null,
    combat.id,
    combat.name ?? "",
    !!combat.started,
    combat.round ?? 0,
    combat.turn ?? null,
    activeId,
    phase?.promptId ?? "",
    bonus?.active ?? false,
    bonus?.eligibleIds ?? [],
    bonus?.ultimateIds ?? [],
    bonus?.usedUltimateIds ?? [],
    pendingInitiatives,
    pendingResolutions,
    rows,
  ]);
}

function renderPopup({ force = false } = {}) {
  const popup = ensurePopup();
  popup.hidden = !windowState.open;
  if (!windowState.open || popup.classList.contains("is-minimized")) return;

  const content = popup.querySelector("[data-m616-popup-content]");
  if (!content) return;
  const combat = game.combat;
  const snapshot = readPopupSnapshot(combat);
  const signature = popupSignature(combat, snapshot);
  if (!force && signature === popupLastSignature) return;
  popupLastSignature = signature;
  const previousScroll = content.querySelector(".m616-popup-list")?.scrollTop ?? 0;

  if (!combat) {
    content.innerHTML = `
      <div class="m616-popup-empty">
        <i class="fa-solid fa-shield-halved" aria-hidden="true"></i>
        <strong>Nenhum combate ativo</strong>
        <span>Crie ou ative um encontro para controlar os recursos dos combatentes.</span>
      </div>`;
    popupLastRenderAt = performance.now();
    return;
  }

  const active = combat.combatant;
  const {combatants, states, phase, bonus, pendingInitiatives, pendingResolutions, time} = snapshot;
  const round = Number(combat.round ?? 0);
  const turn = Number(combat.turn ?? 0) + 1;
  const status = combat.started
    ? time ? `${time.label??'Time-Out'} · ${time.total-time.remaining+1}/${time.total}` : bonus
      ? `Rodada Bônus · Turno ${turn}`
      : `Rodada ${round || 1} · Turno ${turn}`
    : phase
      ? pendingInitiatives
        ? `Aguardando iniciativas · ${pendingInitiatives} pendente${pendingInitiatives === 1 ? "" : "s"}`
        : pendingResolutions
          ? `Aguardando Edge/Trouble · ${pendingResolutions} pendente${pendingResolutions === 1 ? "" : "s"}`
          : "Preparando ordem de iniciativa"
      : "Combate ainda não iniciado";

  content.innerHTML = `
    <div class="m616-popup-combat-meta">
      <div>
        <strong>${escapeHtml(combat.name ?? "Combate")}</strong>
        <span>${escapeHtml(status)}</span>
      </div>
      <div class="m616-popup-combat-actions">
        <span class="m616-popup-count">${combatants.length} combatente${combatants.length === 1 ? "" : "s"}</span>
      </div>
    </div>
    ${gmCombatControlsHtml(combat, combatants)}
    <div class="m616-popup-list">
      ${combatants.map((combatant) => renderCombatantRow(combatant, active?.id, states.get(combatant))).join("") || `
        <div class="m616-popup-empty compact"><strong>Nenhum combatente neste encontro.</strong></div>`}
    </div>
    <footer class="m616-popup-help">
      ${game.user?.isGM
        ? "Clique adiciona uso · Clique direito desfaz · Shift + Movimento usa o restante"
        : "Os recursos são atualizados automaticamente durante o combate"}
    </footer>`;

  const list = content.querySelector(".m616-popup-list");
  if (list && previousScroll > 0) list.scrollTop = previousScroll;
  popupLastRenderAt = performance.now();
}

function popupCanRender() {
  if (!game.ready || !windowState.open) return false;
  const popup = document.getElementById(POPUP_ID);
  return !popup?.hidden && !popup?.classList.contains("is-minimized");
}

function schedulePopupRender({ force = false, immediate = false } = {}) {
  if (!popupCanRender()) return;
  popupRenderForce ||= force;
  if (popupRenderQueued) return;
  popupRenderQueued = true;

  const elapsed = performance.now() - popupLastRenderAt;
  const delay = immediate ? 0 : Math.max(0, POPUP_RENDER_MIN_INTERVAL_MS - elapsed);
  popupRenderTimer = window.setTimeout(() => {
    popupRenderTimer = null;
    requestAnimationFrame(() => {
      popupRenderQueued = false;
      const forceRender = popupRenderForce;
      popupRenderForce = false;
      if (popupCanRender()) renderPopup({ force: forceRender });
    });
  }, delay);
}

function popupCombatantFromEvent(event) {
  const row = event.target?.closest?.("[data-m616-combatant-id]");
  return resolveCombatant(game.combat?.id, row?.dataset?.m616CombatantId);
}

async function onPopupClick(event) {
  const combatControl = event.target?.closest?.("[data-m616-combat-control]");
  const reset = event.target?.closest?.("[data-m616-popup-reset]");
  const resourceButton = event.target?.closest?.("[data-m616-popup-resource]");
  if (!combatControl && !reset && !resourceButton) return;

  if (combatControl) {
    if (!game.user?.isGM || combatControl.disabled) return;
    event.preventDefault();
    event.stopPropagation();
    await runCombatControl(combatControl.dataset.m616CombatControl, combatControl);
    return;
  }

  const combatant = popupCombatantFromEvent(event);
  if (!combatant || !game.user?.isGM) return;
  event.preventDefault();
  event.stopPropagation();

  if (reset) {
    await requestUpdate(combatant, { operation: "reset" });
    return;
  }

  const resource = resourceButton.dataset.m616PopupResource;
  const current = stateFor(combatant);
  const delta =
    resource === "movement" && event.shiftKey
      ? Math.max(0, current.movementMax - current.movementUsed)
      : 1;
  await requestUpdate(combatant, { operation: "adjust", resource, delta });
}

async function onPopupContextMenu(event) {
  const resourceButton = event.target?.closest?.("[data-m616-popup-resource]");
  if (!resourceButton) return;

  const combatant = popupCombatantFromEvent(event);
  if (!combatant || !game.user?.isGM) return;
  event.preventDefault();
  event.stopPropagation();
  await requestUpdate(combatant, {
    operation: "adjust",
    resource: resourceButton.dataset.m616PopupResource,
    delta: -1,
  });
}

function turnResetKey(combat) {
  const combatant = combat?.combatant;
  if (!combatant) return "";
  const phase=timeOutPhase(combat);
  return `${combat.id}:${phase?`time-out-${phase.remaining}`:bonusRound(combat) ? "bonus" : "regular"}:${combat.round ?? 0}:${combat.turn ?? 0}:${combatant.id}`;
}

async function resetActiveCombatant(combat, { force = false } = {}) {
  if (!isPrimaryGM() || !combat?.started || !combat.combatant) return false;

  const activeId = combat.combatant.id;
  // All spends/changes and turn resets are ordered for this combatant. Compute
  // the current phase/key INSIDE the queue rather than capturing an obsolete
  // value while the bonus flag or initiative turn is changing.
  return queueCombatantWrite(combat.id, activeId, async () => {
    if (!combat?.started || combat.combatant?.id !== activeId || actorTimeTagged(combatantActor(combat.combatant),combat)) return false;
    const combatant = combat.combatants?.get?.(activeId) ?? combat.combatant;
    const key = turnResetKey(combat);
    const current = stateFor(combatant);
    if (!key || (!force && current.resetKey === key)) return false;
    if (movementGrant(combatant)) await clearMovementGrant(combatant);
    const actor=combatantActor(combatant), loss=jinxLossPlan(actor,key);
    const next=jinxTurnState({...resetTurnState(stateFor(combatant),key,movementSpeedFor(combatant)),scopedReactionUsed:[],reactionSpendOrder:[]},loss);
    const result=await persistState(combatant,next);
    for(const fx of loss.pending)await fx.setFlag(SYSTEM_ID,LOSS,{...fx.getFlag(SYSTEM_ID,LOSS),spentKey:key});
    if(loss.expired.length)await actor.deleteEmbeddedDocuments('ActiveEffect',loss.expired.map(fx=>fx.id));
    return result;
  });
}

function tokenSceneId(tokenDocument) {
  return tokenDocument?.parent?.id ?? tokenDocument?.scene?.id ?? canvas?.scene?.id ?? "";
}

function combatantForToken(tokenDocument) {
  const combat = game.combat;
  if (!combat?.started || !tokenDocument) return null;

  const sceneId = tokenSceneId(tokenDocument);
  if (combat.scene?.id && sceneId && combat.scene.id !== sceneId) return null;

  const tokenId = tokenDocument.id;
  return Array.from(combat.combatants?.values?.() ?? combat.combatants ?? []).find(
    (combatant) => (combatant.tokenId ?? combatant.token?.id) === tokenId
  ) ?? null;
}

function sceneDistancePerSpace(tokenDocument) {
  const value = Number(
    tokenDocument?.parent?.grid?.distance ??
    tokenDocument?.scene?.grid?.distance ??
    canvas?.scene?.grid?.distance ??
    game.system?.grid?.distance ??
    5
  );
  return Number.isFinite(value) && value > 0 ? value : 5;
}

function movementDestinationKey(tokenDocument, destination = tokenDocument) {
  if (!tokenDocument || !destination) return "";
  const x = Number(destination.x ?? tokenDocument.x);
  const y = Number(destination.y ?? tokenDocument.y);
  const elevation = Number(destination.elevation ?? tokenDocument.elevation ?? 0);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return "";
  return `${tokenSceneId(tokenDocument)}:${tokenDocument.id}:${x}:${y}:${Number.isFinite(elevation) ? elevation : 0}`;
}

function rememberProcessedDestination(key) {
  if (!key) return;
  const now = Date.now();
  processedDestinations.set(key, now);
  for (const [candidate, time] of processedDestinations) {
    if (now - time > DESTINATION_DEDUPE_MS) processedDestinations.delete(candidate);
  }
}

function destinationWasProcessed(key) {
  const time = processedDestinations.get(key);
  return Number.isFinite(time) && Date.now() - time <= DESTINATION_DEDUPE_MS;
}

function movementSpacesFromPositions(tokenDocument, origin, destination) {
  if (!origin || !destination) return 0;
  const distancePerSpace = sceneDistancePerSpace(tokenDocument);

  try {
    const measured = tokenDocument?.measureMovementPath?.(
      [origin, destination],
      { preview: false }
    );
    const spaces = Number(measured?.spaces);
    if (Number.isFinite(spaces) && spaces > 0) return spaces;
    const distance = Number(measured?.distance);
    if (Number.isFinite(distance) && distance > 0) return distance / distancePerSpace;
  } catch (error) {
    console.debug(`[${SYSTEM_ID}] TokenDocument movement measurement fallback`, error);
  }

  try {
    const measured = canvas?.grid?.measurePath?.([origin, destination]);
    const spaces = Number(measured?.spaces);
    if (Number.isFinite(spaces) && spaces > 0) return spaces;
    const distance = Number(measured?.distance);
    if (Number.isFinite(distance) && distance > 0) return distance / distancePerSpace;
  } catch (error) {
    console.debug(`[${SYSTEM_ID}] Canvas grid movement measurement fallback`, error);
  }

  const dx = Number(destination.x) - Number(origin.x);
  const dy = Number(destination.y) - Number(origin.y);
  const gridSize = Number(
    tokenDocument?.parent?.grid?.size ?? canvas?.grid?.size ?? canvas?.dimensions?.size
  );
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(gridSize) || gridSize <= 0) {
    return 0;
  }
  return Math.hypot(dx, dy) / gridSize;
}

async function recordMovementForCombatant(combatant, spaces, source = "movement") {
  const amount = Number(spaces);
  if (!combatant || !Number.isFinite(amount) || amount <= 0) return false;

  const result = await requestUpdate(combatant, {operation:"movementDistance",distance:amount});
  if (result) {
    console.debug(`[${SYSTEM_ID}] Turn Tracker recorded movement`, {
      combatant: combatant.name,
      spaces: amount,
      source,
    });
  }
  return result;
}

async function trackTokenMovement(tokenDocument, movement, _operation, _user) {
  // Embarked passengers follow their vehicle. The synchronized token movement
  // is not their own Movement Action and must never consume their tracker.
  if (tokenDocument?.getFlag?.(SYSTEM_ID,'embarked') || groupMoveIsForced(tokenDocument)) return;
  if (!automationEnabled('turnActions')) return;
  // The v14 moveToken hook fires on every connected client after the update.
  // Only the primary GM records it, preventing duplicate socket requests and
  // keeping Combatant flag updates on one authoritative client.
  if (!isPrimaryGM()) return;

  const combatant = combatantForToken(tokenDocument);
  if (!combatant) return;

  const destinationKey = movementDestinationKey(tokenDocument, movement?.destination);
  if (destinationWasProcessed(destinationKey)) return;

  const method = String(movement?.method ?? "").toLowerCase();
  if (IGNORED_MOVEMENT_METHODS.has(method)) {
    rememberProcessedDestination(destinationKey);
    return;
  }
  // Advance grants exactly one out-of-turn free movement toward the trigger.
  // Check source/target/range *on the GM*, then consume the grant. Invalid
  // moves are charged normally and reported, never silently made free.
  const advance=combatant.getFlag?.(SYSTEM_ID,ADVANCE_CREDIT);
  if(advance){
    const enemy=tokenDocument.parent?.tokens?.get?.(advance.enemyTokenId);
    const origin=movement?.origin??{x:tokenDocument.x,y:tokenDocument.y};
    const destination=movement?.destination??{x:tokenDocument.x,y:tokenDocument.y};
    const allowance=movementSpacesFromHook(movement,sceneDistancePerSpace(tokenDocument)) ||
      movementSpacesFromPositions(tokenDocument,origin,destination);
    const result=validateAdvanceCredit(advance,{combat:game.combat,combatant,source:origin,
      destination,enemy,maximum:movementSpeedFor(combatant)});
    await combatant.unsetFlag(SYSTEM_ID,ADVANCE_CREDIT);
    if(result.valid && allowance<=Number(advance.maximum)+1e-6){
      rememberProcessedDestination(destinationKey);return;
    }
    movementAlert(combatant,`${combatant.name}: ${result.reason??'Advance excedeu o limite; movimento contado normalmente.'}`,true);
  }
  const grant = movementGrant(combatant);
  if (grant) {
    const distance = movementSpacesFromHook(movement,sceneDistancePerSpace(tokenDocument)) ||
      movementSpacesFromPositions(tokenDocument,movement?.origin,movement?.destination);
    rememberProcessedDestination(destinationKey);
    if (distance > Number(grant.maximum)+1e-6) movementAlert(combatant,
      `${combatant.name}: ${grant.powerName} permite até ${grant.maximum} espaços; destino medido em ${distance.toFixed(2)} espaços. Consulte o Mestre.`,true);
    await clearMovementGrant(combatant);
    return;
  }
  if (movementIsTeleport(movement)) {
    rememberProcessedDestination(destinationKey);
    return;
  }

  const movementId = String(movement?.id ?? "");
  if (movementId && processedMovements.has(movementId)) return;
  if (movementId) {
    processedMovements.add(movementId);
    if (processedMovements.size > 200) {
      processedMovements.delete(processedMovements.values().next().value);
    }
  }

  const distancePerSpace = sceneDistancePerSpace(tokenDocument);
  let spaces = movementSpacesFromHook(movement, distancePerSpace);
  if (spaces <= 0) {
    spaces = movementSpacesFromPositions(
      tokenDocument,
      movement?.origin,
      movement?.destination
    );
  }

  rememberProcessedDestination(destinationKey);
  await recordMovementForCombatant(combatant, spaces, `moveToken:${method || "unknown"}`);
}

function coordinateOriginKey(tokenDocument) {
  return String(tokenDocument?.uuid ?? tokenDocument?.id ?? "token");
}

function captureCoordinateOrigin(tokenDocument, changed, options) {
  if (options?.d616VehicleSync || options?.d616GroupForced || groupMoveIsForced(tokenDocument) || tokenDocument?.getFlag?.(SYSTEM_ID,'embarked')) return;
  if (!isPrimaryGM()) return;
  if (!("x" in (changed ?? {})) && !("y" in (changed ?? {})) && !("elevation" in (changed ?? {}))) return;

  pendingCoordinateOrigins.set(coordinateOriginKey(tokenDocument), {
    x: Number(tokenDocument.x),
    y: Number(tokenDocument.y),
    elevation: Number(tokenDocument.elevation ?? 0),
    capturedAt: Date.now(),
  });
}

function scheduleCoordinateMovementFallback(tokenDocument, changed, options) {
  if (options?.d616VehicleSync || options?.d616GroupForced || groupMoveIsForced(tokenDocument) || tokenDocument?.getFlag?.(SYSTEM_ID,'embarked')) {
    pendingCoordinateOrigins.delete(coordinateOriginKey(tokenDocument));
    return;
  }
  if (!isPrimaryGM()) return;
  if (!("x" in (changed ?? {})) && !("y" in (changed ?? {})) && !("elevation" in (changed ?? {}))) return;

  const key = coordinateOriginKey(tokenDocument);
  const origin = pendingCoordinateOrigins.get(key);
  pendingCoordinateOrigins.delete(key);
  if (!origin) return;

  const destination = {
    x: Number(tokenDocument.x),
    y: Number(tokenDocument.y),
    elevation: Number(tokenDocument.elevation ?? 0),
  };
  const destinationKey = movementDestinationKey(tokenDocument, destination);
  const method = String(options?.movement?.method ?? options?.method ?? "updateToken").toLowerCase();

  window.setTimeout(() => {
    if (destinationWasProcessed(destinationKey)) return;
    if (IGNORED_MOVEMENT_METHODS.has(method)) return;

    const combatant = combatantForToken(tokenDocument);
    if (!combatant) return;
    const spaces = movementSpacesFromPositions(tokenDocument, origin, destination);
    rememberProcessedDestination(destinationKey);
    const grant = movementGrant(combatant);
    if (grant) {
      if (spaces > Number(grant.maximum)+1e-6) movementAlert(combatant,
        `${combatant.name}: ${grant.powerName} permite ${grant.maximum} espaços; deslocamento de ${spaces.toFixed(2)} espaços.`,true);
      clearMovementGrant(combatant).catch(error=>console.error('[D616] Erro ao consumir Teleporte',error));
      return;
    }
    recordMovementForCombatant(combatant, spaces, `updateToken:${method}`).catch((error) =>
      console.error(`[${SYSTEM_ID}] Turn Tracker coordinate fallback failed`, error)
    );
  }, COORDINATE_FALLBACK_DELAY_MS);
}

function hasOwnPath(changes, path) {
  if (!changes || typeof changes !== "object") return false;
  if (Object.prototype.hasOwnProperty.call(changes, path)) return true;
  return foundry.utils.hasProperty(changes, path);
}

function combatantChangeAffectsPopup(changes = {}) {
  return (
    ["name", "initiative", "defeated", "hidden", "tokenId", "actorId"].some((key) => key in changes) ||
    hasOwnPath(changes, `flags.${SYSTEM_ID}.${FLAG_KEY}`) ||
    hasOwnPath(changes, `flags.${SYSTEM_ID}.${INITIATIVE_RESOLUTION_FLAG}`)
  );
}

function combatChangeAffectsPopup(changes = {}) {
  return (
    ["turn", "round", "active", "started", "name"].some((key) => key in changes) ||
    hasOwnPath(changes, `flags.${SYSTEM_ID}.${INITIATIVE_PHASE_FLAG}`) ||
    hasOwnPath(changes, `flags.${SYSTEM_ID}.${BONUS_ROUND_FLAG}`) ||
    hasOwnPath(changes, `flags.${SYSTEM_ID}.${TIME_OUT_FLAG}`)
  );
}

Hooks.on("getSceneControlButtons", (controls) => {
  if (game.system?.id !== SYSTEM_ID || !controls) return;

  // Foundry v14 expects utility buttons to be SceneControlTools. Adding a
  // top-level SceneControl without an active tool deactivates the Token layer,
  // making the canvas appear frozen. Keep the Tokens control active and add a
  // true button tool instead.
  const tokenControl =
    controls.tokens ??
    Object.values(controls).find((control) => control?.name === "tokens");
  if (!tokenControl) return;

  tokenControl.tools ??= {};
  const orders = Object.values(tokenControl.tools)
    .map((tool) => Number(tool?.order))
    .filter(Number.isFinite);
  const order = orders.length ? Math.max(...orders) + 1 : 100;

  tokenControl.tools[SCENE_TOOL_NAME] = {
    name: SCENE_TOOL_NAME,
    title: "Abrir Controle de Turno",
    icon: "fa-solid fa-stopwatch",
    order,
    button: true,
    visible: true,
    onChange: () => showPopup(true),
  };
  addDailyGMTools(tokenControl, order);
});

Hooks.once("ready", () => {
  if (game.system?.id !== SYSTEM_ID) return;

  game.multiverseD616 = game.multiverseD616 ?? {};
  game.multiverseD616.turnTracker = {
    trackItemUse,
    startTimeOut,
    advanceTimeOut,
    advanceFrozenTurn: async (combat)=>{
      if(!isPrimaryGM()||!combat?.started||timeOutPhase(combat)||!actorTimeTagged(combatantActor(combat.combatant),combat))return false;
      return advanceBonusTurn(combat,1);
    },
    timeOutPhase,
    canActDuringTimeOut: actor=>{const phase=timeOutPhase(game.combat);return (!phase||phaseAllows(phase,combatantForActor(actor)?.id))&&!actorTimeTagged(actor,game.combat);},
    consumeAction: (combatant) => requestUpdate(combatant, { operation: 'consume', resources: ['action'] }),
    refundAction: (combatant) => requestUpdate(combatant, { operation: 'adjust', resource: 'action', delta: -1 }, {waitForAck:true}),
    consumeMovement: (combatant,itemId) => requestUpdate(combatant, { operation: 'consume', resources: ['movement'], ...(itemId?{itemId}:{}) }, {waitForAck:true}),
    refundMovement: (combatant, distance) => requestUpdate(combatant, { operation: 'adjust', resource: 'movement', delta: -Math.max(0,Number(distance)||0) }, {waitForAck:true}),
    consumeReaction: (combatant) => requestUpdate(combatant, { operation: 'consume', resources: ['reaction'] }, {waitForAck:true}),
    refundReaction: (combatant) => requestUpdate(combatant, { operation: 'adjust', resource: 'reaction', delta: -1 }, {waitForAck:true}),
    getState: stateFor,
    reset: (combatant) => requestUpdate(combatant, { operation: "reset" }),
    resolveInitiative: requestInitiativeResolution,
    requestUltimateFantastic,
    isBonusRound: () => !!bonusRound(game.combat),
    openWindow: () => showPopup(true),
    closeWindow: () => showPopup(false),
    controlCombat: (action) => runCombatControl(action),
    setCompactMode: (compact) => {
      if (compact) {
        const popup = document.getElementById(POPUP_ID);
        if (popup) popup.hidden = true;
      } else showPopup(windowState.open !== false);
    },
  };

  game.socket.on(SOCKET_NAME, handleSocket);

  ensurePopup();
  if (compactModeEnabled()) {
    const popup = document.getElementById(POPUP_ID);
    if (popup) popup.hidden = true;
  } else showPopup(windowState.open !== false);
  window.addEventListener("resize", () => clampWindowGeometry(document.getElementById(POPUP_ID)));

  resetActiveCombatant(game.combat).catch((error) =>
    console.error(`[${SYSTEM_ID}] Turn Tracker initial reset failed`, error)
  );

  const phase = initiativePhase(game.combat);
  if (phase) {
    window.setTimeout(() => {
      showInitiativePrompt(game.combat, phase.promptId).catch((error) =>
        console.error(`[${SYSTEM_ID}] Turn Tracker ready initiative prompt failed`, error)
      );
    }, 500);
  }
});

// The maximum number of Reactions can change when a trait is added or
// removed. Refresh on every client, without waiting for another turn/flag.
function combatantsForChangedActor(actor) {
  const combat = game.combat;
  if (!combat || !actor) return [];
  return combatantsArray(combat).filter((combatant) => {
    const owner = combatantActor(combatant);
    if (!owner) return false;
    if (owner === actor || (owner.uuid && owner.uuid === actor.uuid)) return true;
    // Match only the world Actor used by linked tokens. Unlinked/synthetic
    // copies have their own data and must not share reaction limits.
    return !owner.token && owner.id && owner.id === actor.id;
  });
}
function refreshIfCombatActor(actor) {
  // Do not enumerate combatants solely for a popup that cannot be displayed.
  // Opening/restoring the popup already requests a full refresh.
  if (!popupCanRender()) return;
  if (combatantsForChangedActor(actor).length) schedulePopupRender({ force: true });
}
Hooks.on("updateActor", refreshIfCombatActor);
for (const event of ["createItem", "updateItem", "deleteItem"]) {
  Hooks.on(event, (item) => refreshIfCombatActor(item?.parent));
}
for (const event of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
  Hooks.on(event, (effect) => refreshIfCombatActor(effect?.parent?.actor ?? effect?.parent));
}
Hooks.on("updateToken", (token) => {
  if (popupCanRender() && combatantForToken(token)) schedulePopupRender();
});

Hooks.on("updateCombatant", (combatant, changed) => {
  if (combatantChangeAffectsPopup(changed)) schedulePopupRender();
  if ("initiative" in (changed ?? {})) {
    maybeStartCombatAfterInitiative(combatant?.combat ?? game.combat).catch((error) =>
      console.error(`[${SYSTEM_ID}] Initiative completion check failed`, error)
    );
  }
});
function autoOpenTrackerForGmAddition(combatant, authorId) {
  if (compactModeEnabled()) return false;
  if (!game.ready || game.system?.id !== SYSTEM_ID || !combatant) return false;
  // Foundry broadcasts this hook to every connected client, including players.
  // Only additions authored by a GM to the current encounter trigger the window.
  if (!authorId || !game.users?.get?.(authorId)?.isGM) return false;
  const combat = combatant.combat ?? null;
  if (!combat?.id || game.combat?.id !== combat.id) return false;
  if (autoOpenedEncounterIds.has(combat.id)) return false;
  autoOpenedEncounterIds.add(combat.id);
  showPopup(true);
  setMinimized(false);
  return true;
}

Hooks.on("createCombatant", (combatant, _options, authorId) => {
  autoOpenTrackerForGmAddition(combatant, authorId);
  schedulePopupRender({ force: true });
  const combat = combatant?.combat ?? game.combat;
  const phase = initiativePhase(combat);
  if (isPrimaryGM() && phase) {
    window.setTimeout(() => {
      broadcastInitiativePrompts(combat, phase.promptId).catch((error) =>
        console.error(`[${SYSTEM_ID}] Initiative prompt refresh failed`, error)
      );
    }, 150);
  }
});
Hooks.on("deleteCombatant", (combatant) => {
  schedulePopupRender({ force: true });
  const combat=combatant?.combat??game.combat,phase=timeOutPhase(combat);
  if(isPrimaryGM()&&phase?.participantIds?.includes(combatant.id))void advanceTimeOut(combat,{end:true}).catch(console.warn);
  maybeStartCombatAfterInitiative(combatant?.combat ?? game.combat).catch((error) =>
    console.error(`[${SYSTEM_ID}] Initiative completion after delete failed`, error)
  );
});
Hooks.on('deleteActiveEffect',(effect)=> {
  if (!isPrimaryGM() || !effect?.flags?.[SYSTEM_ID]?.temporaryMovementPower) return;
  const actor=effect.parent;
  const combatant=actor && combatantForActor(actor);
  if (!combatant || movementGrant(combatant)?.effectId !== effect.id) return;
  // The actual effect is already being deleted by Foundry.
  clearMovementGrant(combatant).catch(error => console.error('[D616] Movimento temporário removido',error));
});
Hooks.on("createCombat", () => schedulePopupRender({ force: true }));
Hooks.on("deleteCombat", (combat) => {
  if (combat?.id) autoOpenedEncounterIds.delete(combat.id);
  schedulePopupRender({ force: true });
});
Hooks.on("preUpdateCombat", (combat, changed, options = {}) => {
  const bonus = bonusRound(combat);
  const time = timeOutPhase(combat);
  if (!isPrimaryGM() || options?.m616TimeOutTransition) return;
  if (!("turn" in (changed ?? {}) || "round" in (changed ?? {}))) return;
  if ((!bonus&&!time)||options?.m616BonusTransition) {
    const round=Number(changed.round??combat.round),turn=Number(changed.turn??combat.turn);
    if(round<1||turn<0||!combat.started||time)return;
    const direction=round<Number(combat.round)||(round===Number(combat.round)&&turn<Number(combat.turn))?-1:1;
    let skipDefeated=false;try{skipDefeated=game.settings.get('core','combatTrackerConfig')?.skipDefeated===true;}catch{}
    const next=skipTaggedDestination(combat,round,turn,direction,{skipDefeated});
    if(next){changed.round=next.round;changed.turn=next.turn;}
    else if(timeTaggedAt(combat,combat.turns?.[turn],round,turn))return false;
    return;
  }
  if(time && Number(changed?.round)===0){void advanceTimeOut(combat,{end:true}).catch(console.warn);return;}
  if (!("turn" in (changed ?? {}) || "round" in (changed ?? {}))) return;

  // Foundry's native Combat Tracker normally advances through every combatant.
  // During the Secret Wars bonus round, route those controls through the same
  // eligible-only order used by the D616 tracker.
  const currentRound = Number(combat.round ?? 1);
  const requestedRound = Number(changed?.round ?? currentRound);
  const currentTurn = Number(combat.turn ?? 0);
  const requestedTurn = Number(changed?.turn ?? currentTurn);
  const direction = requestedRound < currentRound || (requestedRound === currentRound && requestedTurn < currentTurn) ? -1 : 1;
  void advanceBonusTurn(combat, direction).catch((error) =>
    console.error(`[${SYSTEM_ID}] Native bonus-round navigation failed`, error)
  );
  return false;
});

Hooks.on("combatStart", (combat) => {
  initiativePromptOpenKey = "";
  resetActiveCombatant(combat).catch((error) =>
    console.error(`[${SYSTEM_ID}] Turn Tracker combat start failed`, error)
  );
  schedulePopupRender({ force: true, immediate: true });
});
Hooks.on("updateCombat", (combat, changed, options={}) => {
  if (!combatChangeAffectsPopup(changed)) return;
  if (!options.m616TimeOutTransition && ("turn" in changed || "round" in changed || "active" in changed || "started" in changed)) {
    resetActiveCombatant(combat).catch((error) =>
      console.error(`[${SYSTEM_ID}] Turn Tracker turn reset failed`, error)
    );
  }
  schedulePopupRender();
});
Hooks.on("preUpdateToken", captureCoordinateOrigin);
Hooks.on("updateToken", scheduleCoordinateMovementFallback);
Hooks.on("moveToken", (tokenDocument, movement, operation, user) => {
  trackTokenMovement(tokenDocument, movement, operation, user).catch((error) =>
    console.error(`[${SYSTEM_ID}] Turn Tracker movement failed`, error)
  );
});
