/** Lightning Actions — official Core Rulebook errata (20 Dec 2024, p.106).
 * Conversion is a choice of resource allocation, NOT an extra action/reaction.
 * Persisted on the Combatant turn bank; no custom Central rule is required.
 */
import {powerDisrupted,copiedPowerUsable} from '../power-control-rules.mjs';
const S='multiverse-d616';
export const LIGHTNING_EFFECT='<p>Uma vez por rodada, o personagem pode usar uma ação padrão como reação ou uma reação como ação padrão. Além disso, pode transformar seu dado Marvel em um sucesso fantástico ao fazer um teste de iniciativa.</p>';
export const LIGHTNING_MODES=Object.freeze({
  none:Object.freeze({label:'Sem Conversão',action:0,reaction:0}),
  attack:Object.freeze({label:'Priorizar Ataques',action:1,reaction:-1}),
  reaction:Object.freeze({label:'Priorizar Reação',action:-1,reaction:1}),
});
export const validLightningMode=mode=>typeof mode==='string'&&Object.hasOwn(LIGHTNING_MODES,mode);
const norm=value=>String(value??'').trim().toLowerCase();
export function isLightningActions(item){
  return item?.type==='power'&&norm(item.name)==='lightning actions'&&['super-speed',''].includes(norm(item.system?.powerSet));
}
export function hasLightningActions(actor){
  return Array.from(actor?.items?.contents??actor?.items?.values?.()??actor?.items??[])
    .some(item=>isLightningActions(item)&&!powerDisrupted(item)&&copiedPowerUsable(item));
}
export function lightningRoundKey(combat,combatant){
  if(!combat?.started||!combat.id||!combatant||combatant.defeated)return '';
  const f=k=>combat.getFlag?.(S,k)??combat.flags?.[S]?.[k];
  const temporal=f('timeOutPhase');
  if(temporal){
    if(temporal.participantIds?!temporal.participantIds.includes(combatant.id):temporal.combatantId!==combatant.id)return '';
    return JSON.stringify([combat.id,'time-out',temporal.messageId??temporal.effectId??'',temporal.remaining]);
  }
  const bonus=f('bonusRound');
  if(bonus?.active){
    if(!bonus.eligibleIds?.includes(combatant.id))return '';
    return JSON.stringify([combat.id,'bonus',bonus.startedAt??combat.round??0]);
  }
  return JSON.stringify([combat.id,'regular',combat.round??0]);
}
export function lightningAllocation(actor,mode){
  return hasLightningActions(actor)&&validLightningMode(mode)?LIGHTNING_MODES[mode]:LIGHTNING_MODES.none;
}
export function lightningChoiceAllowed({state,mode,actionMax,genericMax}){
  if(!validLightningMode(mode)||state?.lightningMode!=null)return false;
  const order=Array.isArray(state.reactionSpendOrder)?state.reactionSpendOrder:[];
  const genericUsed=order.length===Number(state.reactionUsed)?order.filter(s=>s==='general').length:
    Math.max(0,Number(state.reactionUsed||0)-(state.scopedReactionUsed?.length??0));
  // Sem Conversão is a safe explicit decision even on a migrated over-spent bank.
  return mode==='none'||(Number(state.actionUsed||0)<=actionMax&&genericUsed<=genericMax);
}
/** Exact known old official description only; never overwrite custom effects. */
export function lightningItemPatch(item){
  if(!isLightningActions(item))return null;
  const text=String(item.system?.effect??'').replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
  const original=text==='O personagem ganha uma ação padrão extra e uma reação extra a cada turno. Além disso, ele pode transformar seu dado Marvel em um sucesso fantástico ao fazer um teste de iniciativa.';
  if(!original)return null;
  return {'system.effect':LIGHTNING_EFFECT,...(norm(item.system?.action)==='reaction'?{'system.action':'Permanent'}:{})};
}
