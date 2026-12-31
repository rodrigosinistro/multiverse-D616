import {authorityGM,requestAuthority,registerAuthorityHandler,keyedQueue} from './multiplayer-authority.mjs';
import {isLot39} from './lot39-rules.mjs';
import {getAttachedPowers,findUsableAttachedPower} from './item-attached-powers.mjs';
/**
 * Multiverse-D616 — Concentration tracker
 * - When using an Item with duration "Concentration/Concentração", increase condition up to Actor Rank (cap 6).
 * - Uses the system conditions installed into CONFIG.statusEffects:
 *   mmrpg.concentration.1 .. mmrpg.concentration.6
 * - When at max, prompts in chat (SIM/NÃO). SIM asks which active Power will be replaced; NÃO cancels the use.
 */
const MODULE_ID = "multiverse-d616";

function norm(s) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function getDurationFromItem(item) {
  // system.duration can vary; cover common shapes
  const sys = item?.system ?? {};
  const v =
    sys.duration?.value ??
    sys.duration?.type ??
    sys.duration?.label ??
    sys.duration ??
    item?.duration?.value ??
    item?.duration?.type ??
    item?.duration ??
    "";
  return v;
}

export function itemHasConcentration(item) {
  const d = norm(getDurationFromItem(item));
  return d.includes("concentracao") || d.includes("concentration");
}

export function getActorRank(actor) {
  const raw =
    actor?.system?.attributes?.rank?.value ??
    actor?.system?.attributes?.rank ??
    actor?.system?.rank ??
    actor?.system?.rank?.value ??
    1;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

const COND_PREFIX = "mmrpg.concentration.";
const COND_MAX = 6;
export function isRemovableConcentrationStatusId(statusId) {
  const id = String(statusId ?? "");
  return /^mmrpg\.concentration\.[1-6]$/.test(id) ||
    (id.startsWith(CONCENTRATION_POWER_PREFIX) && id.length > CONCENTRATION_POWER_PREFIX.length);
}
export const CONCENTRATION_POWER_PREFIX = "mmrpg.concentration-power.";

const internalOperations = new Map();
const concentrationWrite = keyedQueue();

function actorKey(actor) {
  return String(actor?.uuid ?? actor?.id ?? "");
}

function isInternalOperation(actor) {
  return (internalOperations.get(actorKey(actor)) ?? 0) > 0;
}

async function runInternalOperation(actor, operation) {
  const key = actorKey(actor);
  internalOperations.set(key, (internalOperations.get(key) ?? 0) + 1);
  try {
    return await operation();
  } finally {
    const remaining = (internalOperations.get(key) ?? 1) - 1;
    if (remaining > 0) internalOperations.set(key, remaining);
    else internalOperations.delete(key);
  }
}

/** Strip inherited bookkeeping on a newly created synthetic representation without
 * scheduling a generic Concentration reset against its replacement effects. */
export async function removeInheritedConcentrationEffects(actor, ids) {
  if (!ids.length) return [];
  return runInternalOperation(actor, () => actor.deleteEmbeddedDocuments('ActiveEffect', ids));
}

function queueActorOperation(actor,operation){
  return concentrationWrite(actorKey(actor),operation).catch(error=>
    console.error(`[${MODULE_ID}] Failed to synchronize Concentration effects`,error));
}

function effectStatusIds(effect) {
  const statuses = effect?.statuses;
  if (statuses instanceof Set) return Array.from(statuses, String);
  if (Array.isArray(statuses)) return statuses.map(String);
  return [];
}

function concentrationPowerFlags(effect) {
  return effect?.flags?.[MODULE_ID]?.concentrationPower ?? null;
}

export function isConcentrationPowerEffect(effect) {
  const flags = concentrationPowerFlags(effect);
  return Boolean(
    flags?.transient === true ||
    String(flags?.statusId ?? "").startsWith(CONCENTRATION_POWER_PREFIX) ||
    effectStatusIds(effect).some((id) => id.startsWith(CONCENTRATION_POWER_PREFIX))
  );
}

function isConcentrationLevelEffect(effect) {
  return effectStatusIds(effect).some((id) => id.startsWith(COND_PREFIX));
}

function concentrationPowerStatusId(item) {
  const documentId = String(item?.id ?? item?._id ?? "").trim();
  if (documentId) return `${CONCENTRATION_POWER_PREFIX}${documentId}`;
  const slug = norm(item?.name)
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "power";
  return `${CONCENTRATION_POWER_PREFIX}${slug}`;
}

export function getConcentrationPowerEffects(actor, { activeOnly = false } = {}) {
  return Array.from(actor?.effects ?? []).filter((effect) =>
    isConcentrationPowerEffect(effect) && (!activeOnly || !effect?.disabled)
  );
}

function findConcentrationPowerEffect(actor, item) {
  const statusId = concentrationPowerStatusId(item);
  const itemId = String(item?.id ?? item?._id ?? "");
  return getConcentrationPowerEffects(actor).find((effect) => {
    const flags = concentrationPowerFlags(effect);
    return (
      (itemId && String(flags?.itemId ?? "") === itemId) ||
      String(flags?.statusId ?? "") === statusId ||
      effectStatusIds(effect).includes(statusId)
    );
  }) ?? null;
}

/** Walls drawn by the D616 barrier controls already have their own scene visual.
 * Their Concentration status is bookkeeping, not an additional projectile or
 * destination for Automated Animations. Otherwise global/name-based animations
 * can try to stretch a beam from the caster to the same caster (distance zero).
 * Do NOT disable animations on the owned Power item or on other effects.
 */
export function usesNativeWallVisual(item) {
  return item?.name === "Elemental Barrier" || item?.name === "Telekinetic Barrier";
}

/**
 * AutoAnimations stores each Item's custom animation under flags.autoanimations.
 * A Power maintained by Concentration is represented by a separate transient
 * ActiveEffect, so copy the AutoAnimations namespace to that effect. This lets
 * AutoAnimations play the Power's own persistent/on-token configuration when
 * the effect is created and stop it when that effect is removed.
 */
function getAutoAnimationsFlags(item) {
  const flags = item?.flags?.autoanimations;
  if (!flags || typeof flags !== "object") return null;

  try {
    return foundry.utils.deepClone(flags);
  } catch (_error) {
    try {
      return structuredClone(flags);
    } catch (_cloneError) {
      return { ...flags };
    }
  }
}

/** Body Sheet is Concentration, not a permanently transferred item bonus.
 * Mirror its item-owned nontransferable modifiers onto the actor's existing
 * power-specific concentration condition. The condition's deletion immediately
 * ends DR/Glide. v14 documents may store typed changes in system.changes;
 * older world documents store mode-based changes in changes.
 */
export function bodySheetConcentrationChanges(item) {
  if (item?.name !== "Body Sheet" || item?.system?.powerSet !== "Plasticity") return [];
  const selected = [];
  for (const effect of item?.effects ?? []) {
    if (effect?.disabled === true) continue;
    for (const raw of effect?.system?.changes ?? effect?.changes ?? []) {
      if (raw.key === "system.healthDamageReduction" && Number(raw.value) === 3) {
        selected.push({ key: raw.key, type: "upgrade", value: 3, phase: "initial", priority: null });
      } else if (raw.key === "system.movement.glide.active") {
        selected.push({ key: raw.key, type: "override", value: true, phase: "initial", priority: null });
      } else if (raw.key === "system.movement.glide.calc") {
        selected.push({ key: raw.key, type: "override", value: "run-double", phase: "initial", priority: null });
      }
    }
  }
  return selected;
}

/** Shield 1–4 grant Health DR only while maintaining that Shield's own
 * Concentration. The power-owned effect does not transfer permanently.
 * UPGRADE makes the strongest active Shield/other DR source prevail.
 */
export function shieldConcentrationChanges(item) {
  if (item?.system?.powerSet !== "Shield Bearer" || !/^Shield [1-4]$/.test(String(item?.name ?? ""))) return [];
  const rank = Number(String(item.name).slice(-1));
  for (const effect of item?.effects ?? []) {
    if (effect?.disabled) continue;
    if ((effect?.system?.changes ?? effect?.changes ?? []).some(change =>
      change.key === "system.healthDamageReduction" && Number(change.value) === rank)) {
      return [{ key: "system.healthDamageReduction", type: "upgrade",
        value: rank, phase: "initial", priority: null }];
    }
  }
  return [];
}

export function concentrationPowerEffectData(item, countsTowardLevel) {
  const statusId = concentrationPowerStatusId(item);
  const description = String(item?.system?.description ?? "").trim();
  const flags = {
    transient: true,
    statusId,
    itemId: String(item?.id ?? item?._id ?? ""),
    itemUuid: String(item?.uuid ?? ""),
    description: description || "Power mantido por Concentração.",
    countsTowardLevel: countsTowardLevel !== false,
  };

  const effectFlags = {
    [MODULE_ID]: { concentrationPower: flags },
  };

  // The wall is rendered in the scene (Wall + colored ray), not on the
  // transient Concentration effect. Explicitly disable only this effect's AA
  // hook, even if global auto-recognition matches the barrier power name.
  // Mental illusions also suppress public AA here without touching the item.
  // Other powers keep their ordinary casting animations.
  if (usesNativeWallVisual(item) || isLot39(item)) {
    effectFlags.autoanimations = { isEnabled: false };
  } else {
    const autoAnimationsFlags = getAutoAnimationsFlags(item);
    if (autoAnimationsFlags) effectFlags.autoanimations = autoAnimationsFlags;
  }

  const activated = [...bodySheetConcentrationChanges(item), ...shieldConcentrationChanges(item)];
  return {
    name: item?.name ?? "Power em Concentração",
    img: item?.img || `systems/${MODULE_ID}/icons/m.svg`,
    disabled: false,
    showIcon: isLot39(item) ? 0 : 2, // Mental illusions do not expose their named icon on the token.
    // V14: the canonical modifiers belong to system.changes with string types.
    // Clear legacy top-level changes when refreshing an effect created by an
    // older system version; never generate numeric mode-based changes again.
    changes: [],
    type: "base",
    system: { changes: activated.map(c => ({ key: c.key, type: c.type, value: c.value, phase: c.phase, priority: c.priority })) },
    statuses: [statusId],
    flags: effectFlags,
  };
}

export async function createOrRefreshConcentrationPowerEffect(
  actor,
  item,
  { countsTowardLevel = true, forceCountsTowardLevel = false } = {}
) {
  if (!actor?.createEmbeddedDocuments || !item) return null;
  const existing = findConcentrationPowerEffect(actor, item);
  const existingCounts = concentrationPowerFlags(existing)?.countsTowardLevel;
  const data = concentrationPowerEffectData(
    item,
    forceCountsTowardLevel
      ? countsTowardLevel
      : (existingCounts === undefined ? countsTowardLevel : existingCounts)
  );
  if (existing?.id && actor?.updateEmbeddedDocuments) {
    const updateData = { _id: existing.id, ...data };

    // If the Power no longer has an AutoAnimations customization, clear an old
    // copied configuration from the existing transient ActiveEffect.
    if (!usesNativeWallVisual(item) && !isLot39(item) && !getAutoAnimationsFlags(item) && existing?.flags?.autoanimations) {
      updateData["flags.-=autoanimations"] = null;
    }

    return actor.updateEmbeddedDocuments("ActiveEffect", [updateData]);
  }
  return actor.createEmbeddedDocuments("ActiveEffect", [data]);
}

export async function deleteConcentrationPowerEffects(actor) {
  if (!actor?.deleteEmbeddedDocuments) return [];
  const ids = getConcentrationPowerEffects(actor)
    .map((effect) => effect.id)
    .filter(Boolean);
  if (!ids.length) return [];
  return actor.deleteEmbeddedDocuments("ActiveEffect", ids);
}

export function getConcentrationLevel(actor) {
  // Prefer actor.statuses (derived from active effects)
  try {
    const statuses = Array.from(actor?.statuses ?? []);
    let best = 0;
    for (const sid of statuses) {
      if (typeof sid !== "string") continue;
      if (!sid.startsWith(COND_PREFIX)) continue;
      const n = Number(sid.slice(COND_PREFIX.length));
      if (Number.isFinite(n) && n > best) best = n;
    }
    if (best > 0) return best;
  } catch (_e) {}

  // Fallback: scan active effects
  const effects = actor?.effects ?? [];
  let best = 0;
  for (const ef of effects) {
    if (ef?.disabled) continue;
    const st = ef?.statuses ? Array.from(ef.statuses) : [];
    for (const sid of st) {
      if (typeof sid !== "string") continue;
      if (!sid.startsWith(COND_PREFIX)) continue;
      const n = Number(sid.slice(COND_PREFIX.length));
      if (Number.isFinite(n) && n > best) best = n;
    }
  }
  return best;
}

async function toggleStatus(actor, statusId, active) {
  // Prefer actor.toggleStatusEffect
  try {
    if (actor?.toggleStatusEffect) return await actor.toggleStatusEffect(statusId, { active });
  } catch (_e) {}

  // Fallback: try token document / token
  try {
    const tok = actor?.getActiveTokens?.(true, true)?.[0];
    if (tok?.document?.toggleStatusEffect) return await tok.document.toggleStatusEffect(statusId, { active });
    if (tok?.toggleStatusEffect) return await tok.toggleStatusEffect(statusId, { active });
  } catch (_e) {}

  // Last resort: create/delete ActiveEffect manually
  try {
    if (!active) {
      const ids = actor.effects
        .filter((e) => !e.disabled && e.statuses?.has?.(statusId))
        .map((e) => e.id);
      if (ids.length) return await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
      return;
    }
    // active=true
    const statuses = CONFIG.statusEffects ?? {};
    const se = Array.isArray(statuses)
      ? statuses.find((entry) => entry?.id === statusId)
      : statuses[statusId];
    const name = se?.label ?? statusId;
    const icon = se?.icon ?? se?.img ?? "icons/svg/aura.svg";
    return await actor.createEmbeddedDocuments("ActiveEffect", [{
      name,
      icon,
      disabled: false,
      statuses: [statusId]
    }]);
  } catch (e) {
    console.error(`[${MODULE_ID}] Failed to toggle status ${statusId}`, e);
  }
}

async function clearConcentrationLevels(actor) {
  const ids = [];
  for (let i = 1; i <= COND_MAX; i++) ids.push(`${COND_PREFIX}${i}`);
  for (const sid of ids) await toggleStatus(actor, sid, false);
}

export async function clearConcentration(actor) {
  if (!actor) return;
  await runInternalOperation(actor, async () => {
    await clearConcentrationLevels(actor);
    await deleteConcentrationPowerEffects(actor);
  });
}

export async function setConcentrationLevel(actor, level) {
  if (!actor) return;
  const max = Math.min(getActorRank(actor), COND_MAX);
  const lvl = Math.max(0, Math.min(Number(level) || 0, max));
  await runInternalOperation(actor, async () => {
    // Changing Concentração 1 → 2 (or the reverse) removes the old generic
    // status but must preserve every Power-specific transient effect.
    await clearConcentrationLevels(actor);
    if (lvl > 0) await toggleStatus(actor, `${COND_PREFIX}${lvl}`, true);
  });
}

async function onConcentrationEffectDeleted(effect) {
  const actor = effect?.parent;
  if (!actor || isInternalOperation(actor)) return;

  if (isConcentrationLevelEffect(effect)) {
    // Removing the generic Concentração condition means concentration ended.
    // Delete every Power-specific transient effect in the same operation.
    await runInternalOperation(actor, () => deleteConcentrationPowerEffects(actor));
    return;
  }

  if (!isConcentrationPowerEffect(effect)) return;
  const countsTowardLevel = concentrationPowerFlags(effect)?.countsTowardLevel !== false;
  if (!countsTowardLevel) return;
  const current = getConcentrationLevel(actor);
  await setConcentrationLevel(actor, Math.max(0, current - 1));
}

/** Conditions whose descriptions explicitly end maintained Concentration.
 * A normal one-round condition remains on the victim even after the powers
 * are dismissed; manually applied copies are never removed here. */
export const CONCENTRATION_BREAKING_CONDITIONS = new Set([
  "mmrpg.stunned", "mmrpg.demoralized",
]);
export function breaksConcentration(effect) {
  if (!effect || effect.disabled) return false;
  const statuses = effectStatusIds(effect);
  const legacy = String(effect.flags?.core?.statusId ?? "");
  return statuses.some(id => CONCENTRATION_BREAKING_CONDITIONS.has(id)) ||
    CONCENTRATION_BREAKING_CONDITIONS.has(legacy);
}
const concentrationBreaksPending = new Set();
export async function interruptConcentrationForCondition(effect) {
  const actor = effect?.parent;
  if (!actor || !breaksConcentration(effect)) return false;
  const gm = game.users?.activeGM;
  if (!game.user?.isGM || (gm && gm.id !== game.user.id)) return false;
  const key = actorKey(actor);
  if (concentrationBreaksPending.has(key)) return false;
  if (!getConcentrationLevel(actor) && !getConcentrationPowerEffects(actor,{activeOnly:true}).length) return false;
  concentrationBreaksPending.add(key);
  try {
    await queueActorOperation(actor, async () => {
      // The actor may have lost Concentration while waiting for a prior operation.
      if (getConcentrationLevel(actor) || getConcentrationPowerEffects(actor,{activeOnly:true}).length)
        await clearConcentration(actor);
    });
    return true;
  } finally { concentrationBreaksPending.delete(key); }
}

// A disabled maintained Power has already lost its dependent effects. End
// that activation completely instead of leaving an occupied slot or allowing
// the effect checkbox to resurrect an unpaid activation. The normal Power
// use path validates Rank/Focus again. Do not touch manual level statuses.
async function endManagedConcentrations(actor,predicate){
  if(!actor||isInternalOperation(actor))return;
  const effects=getConcentrationPowerEffects(actor).filter(e=>e.id&&
    concentrationPowerFlags(e)?.transient===true&&predicate(e));
  if(!effects.length)return;
  const occupied=effects.filter(e=>concentrationPowerFlags(e)?.countsTowardLevel!==false).length;
  await runInternalOperation(actor,async()=>{
    await actor.deleteEmbeddedDocuments('ActiveEffect',effects.map(e=>e.id));
    if(occupied)await setConcentrationLevel(actor,Math.max(0,getConcentrationLevel(actor)-occupied));
  });
}
function initiatingClient(userId){
  return !userId||!game.user?.id||userId===game.user.id;
}
export function registerConcentrationEffectHooks() {
  Hooks.on("createActiveEffect", (effect) => {
    if (game.multiverseD616?.automationEnabled?.('concentration') !== false && breaksConcentration(effect))
      void interruptConcentrationForCondition(effect).catch(e =>
        console.error(`[${MODULE_ID}] Concentration interruption failed`, e));
  });
  Hooks.on("updateActiveEffect", (effect, changes, _options, userId) => {
    const actor=effect?.parent;
    if(changes?.disabled===true&&effect.disabled&&actor&&initiatingClient(userId)&&
      !isInternalOperation(actor)&&concentrationPowerFlags(effect)?.transient===true){
      void queueActorOperation(actor,()=>endManagedConcentrations(actor,e=>e.id===effect.id&&e.disabled));
    }
    // Only an activation or the addition of a new status should interrupt.
    if (changes?.statuses !== undefined || changes?.disabled === false ||
      changes?.["flags.core.statusId"] !== undefined) {
      if (game.multiverseD616?.automationEnabled?.('concentration') !== false && breaksConcentration(effect))
        void interruptConcentrationForCondition(effect).catch(e =>
          console.error(`[${MODULE_ID}] Concentration interruption failed`, e));
    }
  });
  Hooks.on("deleteItem",(item,_options,userId)=>{
    const actor=item?.actor??item?.parent;
    if(!actor?.deleteEmbeddedDocuments||!initiatingClient(userId)||isInternalOperation(actor))return;
    // Only exact owned item/attached power IDs. Another copy of the same
    // named power or an unrelated item on this Actor is never affected.
    const ids=new Set([item.id,...getAttachedPowers(item).map(p=>p.id)].filter(Boolean));
    if(!ids.size)return;
    void queueActorOperation(actor,()=>endManagedConcentrations(actor,e=>{
      const id=concentrationPowerFlags(e)?.itemId;
      if(!ids.has(id))return false;
      const owned=Array.from(actor.items?.contents??actor.items?.values?.()??actor.items??[]);
      return !owned.some(i=>i.id===id||getAttachedPowers(i).some(p=>p.id===id));
    }));
  });
  Hooks.on("deleteActiveEffect", (effect, _options, userId) => {
    const actor = effect?.parent;
    if (!actor || isInternalOperation(actor)) return;

    // Foundry broadcasts document hooks to every connected client. Only the
    // client that actually initiated the deletion may perform the follow-up
    // Concentration synchronization. Without this guard, a GM and a player
    // can both try to remove/update the same Active Effects, producing stale
    // document errors such as "ActiveEffect ... does not exist" and
    // "undefined id ... does not exist in EmbeddedCollection".
    //
    // userId is supplied by Foundry v14 for document hooks. Keep a defensive
    // fallback for calls/tests where it is absent.
    if (userId && game.user?.id && userId !== game.user.id) return;

    void queueActorOperation(actor, () => onConcentrationEffectDeleted(effect));
  });
}

/**
 * Chat prompts used when Concentration is already full.
 * The message is whispered to the character owners and GMs. A response from
 * any of those users is relayed to the client that started the Power use, so
 * both GM and player can answer the prompt.
 */
const pending = new Map();
const PROMPT_LIFETIME=180000;

function escapeHtml(value) {
  const text = String(value ?? "");
  try {
    if (foundry?.utils?.escapeHTML) return foundry.utils.escapeHTML(text);
  } catch (_e) {}
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function concentrationWhisperRecipients(actor) {
  const owners = game.users
    .filter((u) => actor.testUserPermission(u, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER))
    .map((u) => u.id);
  const gm = ChatMessage.getWhisperRecipients("GM").map((u) => u.id);
  return Array.from(new Set([game.user.id, ...owners, ...gm]));
}

function canUserAnswerConcentrationPrompt(actor, user) {
  if (!actor || !user) return false;
  if (user.isGM) return true;
  try {
    return actor.testUserPermission(user, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER);
  } catch (_e) {
    return false;
  }
}

function primaryActiveGM() {
  return authorityGM();
}

function isPrimaryActiveGM() {
  return primaryActiveGM()?.id === game.user?.id;
}

async function resolveUuidDocument(uuid) {
  if (!uuid) return null;
  try {
    if (typeof fromUuidSync === "function") {
      const doc = fromUuidSync(uuid);
      if (doc) return doc;
    }
  } catch (_e) {}
  try {
    if (typeof fromUuid === "function") return await fromUuid(uuid);
  } catch (_e) {}
  return null;
}

function promptFlag(message,key){return message?.getFlag?.(MODULE_ID,key)??message?.flags?.[MODULE_ID]?.[key];}
async function closeExpiredPrompt(message){
  if(!message||promptFlag(message,'resolved'))return false;
  await message.update({
    content:`${message.content??''}<p><i>Solicitação de Concentração encerrada sem ativação. Utilize o poder novamente se necessário.</i></p>`,
    [`flags.${MODULE_ID}.resolved`]:true,
  });
  return true;
}
async function finalizeConcentrationPrompt(messageId,value,responder){
  const entry=pending.get(messageId),message=game.messages?.get?.(messageId);
  if(!entry){
    // A reloaded initiating client cannot resume Item.roll's lost Promise.
    // Close its stale prompt, never complete an activation on its behalf.
    const ownerId=promptFlag(message,'promptOwnerId');
    const actor=await resolveUuidDocument(promptFlag(message,'actorUuid'));
    if(ownerId&&responder?.active&&canUserAnswerConcentrationPrompt(actor,responder)&&
      ['concMaxPrompt','concReplacePrompt'].includes(promptFlag(message,'type'))&&
      (ownerId===game.user?.id||(isPrimaryActiveGM()&&(!game.users?.get?.(ownerId)?.active||
        Number(promptFlag(message,'promptExpiresAt'))<=Date.now()))))
      await closeExpiredPrompt(message);
    return false;
  }
  if(!responder?.active||!canUserAnswerConcentrationPrompt(entry.actor,responder))return false;
  const choice=Object.values(entry.responseMap).find(r=>r.value===value);
  if(!choice||entry.expiresAt<=Date.now())return false;
  pending.delete(messageId);clearTimeout(entry.timer);
  try{
    await message?.update({content:`${entry.baseContent}<p style="margin-top:6px;"><i>${escapeHtml(choice.label)} por ${escapeHtml(responder.name??'')}</i></p>`,
      [`flags.${MODULE_ID}.resolved`]:true});
    entry.resolve(value);
    return true;
  }catch(error){entry.resolve(false);throw error;}
}
function expireLocalPrompt(messageId){
  const entry=pending.get(messageId);if(!entry)return;
  pending.delete(messageId);clearTimeout(entry.timer);entry.resolve(false);
  void closeExpiredPrompt(game.messages?.get?.(messageId)).catch(console.warn);
}
async function closeAbandonedPrompts(){
  for(const message of game.messages?.contents??[]){
    const type=promptFlag(message,'type'),ownerId=promptFlag(message,'promptOwnerId');
    if(!['concMaxPrompt','concReplacePrompt'].includes(type)||!ownerId||promptFlag(message,'resolved'))continue;
    // At ready the origin's memory is empty; at runtime only cancel expired
    // or disconnected origins. This also closes prompts after reload.
    if((ownerId===game.user?.id&&!pending.has(message.id))||
       (isPrimaryActiveGM()&&(!game.users?.get?.(ownerId)?.active||Number(promptFlag(message,'promptExpiresAt'))<=Date.now()))){
      if(pending.has(message.id))expireLocalPrompt(message.id);
      else try{await closeExpiredPrompt(message);}catch(e){console.warn('[D616] Concentração: prompt antigo',e);}
    }
  }
}
function registerConcentrationSocket(){
  const g=game.multiverseD616??={};
  if(g._concentrationSocketRegistered)return;
  g._concentrationSocketRegistered=true;
  registerAuthorityHandler('concentrationPrompt',(data,user)=>finalizeConcentrationPrompt(data?.messageId,data?.value,user));
  registerAuthorityHandler('concentrationMutation',async(data,user)=>{
    if(!isPrimaryActiveGM())throw Error('A Concentração deve ser processada pelo Mestre principal.');
    return applyConcentrationMutationRequest(data,user);
  });
  void closeAbandonedPrompts();
  Hooks.on('updateUser',()=>{void closeAbandonedPrompts();});
}
async function createConcentrationPrompt(actor,{type,content,responseMap}){
  const expiresAt=Date.now()+PROMPT_LIFETIME;
  const msg=await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),content,
    whisper:concentrationWhisperRecipients(actor),flags:{[MODULE_ID]:{
      type,actorUuid:actor.uuid,resolved:false,promptOwnerId:game.user.id,promptExpiresAt:expiresAt,
    }}});
  return new Promise(resolve=>{
    const timer=setTimeout(()=>expireLocalPrompt(msg.id),PROMPT_LIFETIME);
    timer?.unref?.();
    pending.set(msg.id,{resolve,actor,type,baseContent:content,responseMap,expiresAt,timer});
  });
}

async function postMaxPrompt(actor, sourceName, current, max) {
  const content = `
  <div class="m616-card m616-conc-max">
    <p><b>${escapeHtml(actor.name)}</b> já está no máximo de <b>Concentração</b> (<b>${current}</b>).</p>
    <p>Você quer continuar usando <b>${escapeHtml(sourceName)}</b> mesmo assim?</p>
    <div class="m616-buttons" style="display:flex; gap:6px; margin-top:6px;">
      <button data-m616-action="yes">SIM</button>
      <button data-m616-action="no">NÃO</button>
    </div>
  </div>`;

  return createConcentrationPrompt(actor, {
    type: "concMaxPrompt",
    content,
    responseMap: {
      yes: { value: true, label: "Escolha: SIM" },
      no: { value: false, label: "Escolha: NÃO" },
    },
  });
}

function concentrationPowerCreatedTime(effect, fallbackIndex = 0) {
  const raw =
    effect?._stats?.createdTime ??
    effect?._source?._stats?.createdTime ??
    effect?.flags?.core?.sourceId ??
    0;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : (Number.MAX_SAFE_INTEGER - 1000 + fallbackIndex);
}

function getReplacementCandidates(actor, item) {
  const currentItemId = String(item?.id ?? item?._id ?? "");
  return getConcentrationPowerEffects(actor, { activeOnly: true })
    .map((effect, index) => ({ effect, index }))
    .filter(({ effect }) => {
      const flags = concentrationPowerFlags(effect);
      if (flags?.countsTowardLevel === false) return false;
      if (currentItemId && String(flags?.itemId ?? "") === currentItemId) return false;
      return true;
    })
    .sort((a, b) =>
      concentrationPowerCreatedTime(a.effect, a.index) - concentrationPowerCreatedTime(b.effect, b.index)
    )
    .map(({ effect }) => effect);
}

async function postReplacementPrompt(actor, item, candidates) {
  if (!candidates.length) return null;

  const buttons = candidates.map((effect, index) => {
    const oldest = index === 0 ? ' <small style="opacity:.75;">(mais antiga)</small>' : "";
    return `<button data-m616-action="replace" data-effect-id="${escapeHtml(effect.id)}" style="text-align:left;">${escapeHtml(effect.name)}${oldest}</button>`;
  }).join("");

  const content = `
  <div class="m616-card m616-conc-replace">
    <p><b>${escapeHtml(actor.name)}</b> precisa encerrar uma Concentração para usar <b>${escapeHtml(item?.name ?? "o novo Power")}</b>.</p>
    <p>Qual Power será substituído pela nova Concentração?</p>
    <div class="m616-buttons" style="display:flex; flex-direction:column; gap:6px; margin-top:6px;">
      ${buttons}
      <button data-m616-action="cancel">CANCELAR</button>
    </div>
  </div>`;

  const responseMap = {
    cancel: { value: null, label: "Troca cancelada" },
  };
  for (const effect of candidates) {
    responseMap[`replace:${effect.id}`] = {
      value: effect.id,
      label: `Escolha: substituir ${effect.name}`,
    };
  }

  return createConcentrationPrompt(actor, {
    type: "concReplacePrompt",
    content,
    responseMap,
  });
}

async function replaceConcentrationPowerLocal(actor, item, effectToReplace) {
  if (!actor?.deleteEmbeddedDocuments || !effectToReplace?.id) {
    throw new Error("Concentration replacement effect is unavailable.");
  }

  if(!getReplacementCandidates(actor,item).some(e=>e.id===effectToReplace.id))
    throw Error('A Concentração escolhida não é uma ativação válida.');
  if(getConcentrationLevel(actor)<Math.min(getActorRank(actor),COND_MAX))
    throw Error('O limite de Concentração mudou. Use o poder novamente.');
  const existingNewEffect = findConcentrationPowerEffect(actor, item);
  const previousCounts = concentrationPowerFlags(existingNewEffect)?.countsTowardLevel;
  let resultingEffectId = existingNewEffect?.id ?? null;

  try {
    await runInternalOperation(actor, async () => {
      await createOrRefreshConcentrationPowerEffect(actor, item, {
        countsTowardLevel: true,
        forceCountsTowardLevel: true,
      });
      const resultingEffect = findConcentrationPowerEffect(actor, item);
      resultingEffectId = resultingEffect?.id ?? resultingEffectId;

      if (!resultingEffect?.id) {
        throw new Error("The new Concentration Power effect was not created.");
      }
      if (resultingEffect.id === effectToReplace.id) {
        throw new Error("The new and replaced Concentration effects are the same document.");
      }

      await actor.deleteEmbeddedDocuments("ActiveEffect", [effectToReplace.id]);
    });
  } catch (error) {
    // Best-effort rollback. The old effect is deleted only after the new one is
    // ready, so the common failure path preserves the original Concentration.
    try {
      await runInternalOperation(actor, async () => {
        if (existingNewEffect?.id && previousCounts === false) {
          await existingNewEffect.update({
            [`flags.${MODULE_ID}.concentrationPower.countsTowardLevel`]: false,
          });
        } else if (!existingNewEffect?.id && resultingEffectId) {
          await actor.deleteEmbeddedDocuments("ActiveEffect", [resultingEffectId]);
        }
      });
    } catch (_rollbackError) {}
    throw error;
  }
}

async function removeConcentrationStatusLocal(actor, statusId) {
  if (!isRemovableConcentrationStatusId(statusId)) {
    throw new Error("Somente condições de Concentração podem ser removidas por jogadores.");
  }

  if (String(statusId).startsWith(COND_PREFIX)) {
    // Generic Concentração N represents every maintained Power. Removing it
    // ends all Concentrations and clears the associated transient effects.
    if (!getConcentrationLevel(actor)) return false;
    await clearConcentration(actor);
    return true;
  }

  // A Power-specific marker ends only that Power. The existing delete hook
  // decrements the generic Concentração level once, in a serialized queue.
  const effect = getConcentrationPowerEffects(actor).find((candidate) =>
    effectStatusIds(candidate).includes(statusId) && isConcentrationPowerEffect(candidate)
  );
  if (!effect?.id) return false;
  await actor.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
  return true;
}

export async function requestRemoveConcentrationStatus(actor,statusId){
  if(!actor||!isRemovableConcentrationStatusId(statusId))return false;
  if(!canUserAnswerConcentrationPrompt(actor,game.user))
    throw Error('Você só pode remover a Concentração dos seus próprios personagens.');
  const gm=primaryActiveGM();
  if(!gm||gm.id===game.user?.id)return concentrationWrite(actorKey(actor),()=>removeConcentrationStatusLocal(actor,statusId));
  return requestAuthority('concentrationMutation',{operation:'REMOVE_STATUS',actorUuid:actor.uuid,statusId},gm);
}
function ownedConcentrationPower(actor,data){
  const id=String(data?.itemId??'');
  if(!id)return null;
  const item=actor.items?.get?.(id)??Array.from(actor.items?.contents??actor.items?.values?.()??actor.items??[]).find(i=>i.id===id);
  if(item){
    if(data.itemUuid&&item.uuid!==data.itemUuid)return null;
    return item.type==='power'&&itemHasConcentration(item)?item:null;
  }
  const attached=findUsableAttachedPower(actor,id);
  return attached&&itemHasConcentration(attached)?attached:null;
}
async function applyConcentrationMutationRequest(data,requestingUser){
  const actor=await resolveUuidDocument(data?.actorUuid);
  if(!requestingUser?.active||!actor||!canUserAnswerConcentrationPrompt(actor,requestingUser))
    throw Error('Usuário sem permissão para alterar a Concentração deste personagem.');
  return concentrationWrite(actorKey(actor),async()=>{
    if(data.operation==='REMOVE_STATUS')return removeConcentrationStatusLocal(actor,data.statusId);
    const item=ownedConcentrationPower(actor,data);
    if(!item)throw Error('O Power não está disponível neste personagem.');
    if(data.operation==='ACTIVATE')return activateConcentrationSlot(actor,item);
    if(data.operation!=='REPLACE_POWER')throw Error('Operação de Concentração desconhecida.');
    const effect=getReplacementCandidates(actor,item).find(e=>e.id===data.effectId);
    if(!effect)throw Error('A Concentração escolhida não está mais disponível.');
    await replaceConcentrationPowerLocal(actor,item,effect);
    return true;
  });
}
function concentrationItemRequest(actor,item,operation,extra={}){
  return {operation,actorUuid:actor.uuid,itemUuid:item.uuid,itemId:String(item.id??item._id??''),...extra};
}
async function replaceConcentrationPower(actor,item,effectToReplace){
  const gm=primaryActiveGM();
  if(!gm||gm.id===game.user?.id)return concentrationWrite(actorKey(actor),()=>replaceConcentrationPowerLocal(actor,item,effectToReplace));
  return requestAuthority('concentrationMutation',concentrationItemRequest(actor,item,'REPLACE_POWER',{effectId:effectToReplace.id}),gm);
}

export function registerConcentrationChatHooks() {
  Hooks.on("renderChatMessageHTML", (message, html) => {
    const type = message.getFlag(MODULE_ID, "type");
    if (type !== "concMaxPrompt" && type !== "concReplacePrompt") return;
    if (message.getFlag(MODULE_ID, "resolved")) return;

    const actorUuid = message.getFlag(MODULE_ID, "actorUuid");
    let actor = null;
    try {
      if (actorUuid && typeof fromUuidSync === "function") actor = fromUuidSync(actorUuid);
    } catch (_e) {}
    if (!actor || !canUserAnswerConcentrationPrompt(actor, game.user)) return;

    const buttons = html.querySelectorAll("button[data-m616-action]");
    for (const button of buttons) {
      button.addEventListener("click", (ev) => {
        ev.preventDefault();
        if (button.disabled) return;

        const action = button.dataset.m616Action;
        let key = action;
        if (action === "replace") key = `replace:${button.dataset.effectId ?? ""}`;

        const entry = pending.get(message.id);
        const responseMap = entry?.responseMap;
        let response = responseMap?.[key];

        // Remote clients do not own the pending Promise, so reconstruct the
        // response directly from the rendered button/flags.
        if (!response) {
          if (key === "yes") response = { value: true, label: "Escolha: SIM" };
          else if (key === "no") response = { value: false, label: "Escolha: NÃO" };
          else if (key === "cancel") response = { value: null, label: "Troca cancelada" };
          else if (action === "replace") {
            response = {
              value: button.dataset.effectId ?? null,
              label: `Escolha: substituir ${button.textContent?.replace("(mais antiga)", "").trim() || "Power"}`,
            };
          }
        }
        if (!response) return;

        for (const other of buttons) other.disabled = true;

        void (async()=>{
          try{
            if(entry){await finalizeConcentrationPrompt(message.id,response.value,game.user);return;}
            const owner=game.users?.get?.(promptFlag(message,'promptOwnerId'));
            const target=owner?.active?owner:primaryActiveGM();
            await requestAuthority('concentrationPrompt',{messageId:message.id,value:response.value},target);
          }catch(error){ui.notifications?.warn?.(String(error.message??error));for(const other of buttons)other.disabled=false;}
        })();
      });
    }
  });
}

/**
 * Entry point called at the beginning of Item.roll()
 * @returns {Promise<boolean>} true to continue, false to cancel
 */
async function activateConcentrationSlot(actor,item){
  const max=Math.min(getActorRank(actor),COND_MAX),cur=getConcentrationLevel(actor);
  const existing=findConcentrationPowerEffect(actor,item);
  if(existing && !existing.disabled && concentrationPowerFlags(existing)?.countsTowardLevel!==false){
    await createOrRefreshConcentrationPowerEffect(actor,item);return {activated:true};
  }
  const occupied=getConcentrationPowerEffects(actor,{activeOnly:true}).filter(e=>concentrationPowerFlags(e)?.countsTowardLevel!==false).length;
  if(Math.max(cur,occupied)>=max)return {activated:false,full:true,current:Math.max(cur,occupied),max};
  await setConcentrationLevel(actor,Math.max(cur,occupied)+1);
  try{
    await createOrRefreshConcentrationPowerEffect(actor,item,{countsTowardLevel:true,forceCountsTowardLevel:true});
    return {activated:true};
  }catch(error){await setConcentrationLevel(actor,cur);throw error;}
}
export async function handleConcentrationOnUse(actor,item){
  if(game.multiverseD616?.automationEnabled?.('concentration')===false||!actor||!item||!itemHasConcentration(item))return true;
  try{
    const gm=primaryActiveGM();
    const result=gm&&gm.id!==game.user?.id
      ?await requestAuthority('concentrationMutation',concentrationItemRequest(actor,item,'ACTIVATE'),gm)
      :await concentrationWrite(actorKey(actor),()=>activateConcentrationSlot(actor,item));
    if(result?.activated)return true;
    if(!result?.full)return false;
    // Never hold the mutation lock while a human is deciding.
    if(!await postMaxPrompt(actor,item.name??'ação',result.current,result.max))return false;
    const candidates=getReplacementCandidates(actor,item);
    if(!candidates.length){ui.notifications?.warn?.('Nenhum Power ativo disponível para substituir.');return false;}
    const id=await postReplacementPrompt(actor,item,candidates);
    if(!id)return false;
    const selected=candidates.find(e=>e.id===id);
    if(!selected)return false;
    return (await replaceConcentrationPower(actor,item,selected))!==false;
  }catch(error){
    console.error(`[${MODULE_ID}] Concentração não confirmada`,error);
    ui.notifications?.error?.(String(error.message??error));return false;
  }
}

// auto-register hooks
Hooks.once("init", () => {
  registerConcentrationChatHooks();
  registerConcentrationEffectHooks();
});

Hooks.once("ready", () => {
  registerConcentrationSocket();
});
