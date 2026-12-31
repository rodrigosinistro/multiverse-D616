/** v0.3.6 — eligibility only; the standard attack/damage engine stays intact. */
import {slipGroups,telekineticHold,tossEligible,live,statuses,usable} from './lot33-rules.mjs';
import {isPowerGrabbedEffect} from './power-grabbed.mjs';
import {sourceMatchesHold,restraintIdentity} from './hold-provenance.mjs';
import {flag,list} from './lot32-state.mjs';
const rules=new Map([
 ['Super-Strength::Crushing Grip',{kind:'physical',lift:false}],
 ['Martial Arts::Crushing Grip',{kind:'physical',lift:false}],
 ['Martial Arts::Spin & Throw',{kind:'physical',lift:true}],
 ['Telekinesis::Telekinetic Crush',{kind:'telekinetic',lift:false}],
]);
export const holdAttackRule=item=>item?.type==='power'?rules.get(item.system?.powerSet+'::'+item.name)??null:null;
const targetUuid=t=>t?.uuid??(t?.parent?.id&&t?.id?'Scene.'+t.parent.id+'.Token.'+t.id:null);
const matchesTarget=(f,target)=>f?.recipientUuid===targetUuid(target);
const denial=reason=>({ok:false,reason});
export function inspectHoldAttack({item,source,target}={}){
  const rule=holdAttackRule(item);
  if(!rule||!usable(item)||!tossEligible(source)||!tossEligible(target)||source.parent?.id!==target.parent?.id||
      source.actor.uuid===target.actor.uuid||item.actor?.uuid&&item.actor.uuid!==source.actor.uuid)
    return denial('Poder, origem ou alvo indisponível.');
  if(rule.kind==='telekinetic'){
    const hold=telekineticHold(source,target);
    if(!hold)return denial('Telekinetic Crush exige um Telekinetic Grab ativo deste personagem sobre o alvo.');
    const f=restraintIdentity(hold.effects.find(e=>restraintIdentity(e)?.status==='grabbed'));
    const origin={powerName:'Telekinetic Grab',messageId:f.messageId,sourceActorUuid:f.sourceActorUuid,sourceTokenUuid:source.uuid,sourceItemId:f.sourceItemId,recipientUuid:f.recipientUuid,concentrationEffectId:f.concentrationEffectId};
    return {ok:true,manual:false,lift:false,origin,signature:JSON.stringify(['telekinetic',hold.key,hold.concentrationId,
      hold.effects.map(e=>[e.id,flag(e,'powerCondition')]).sort((a,b)=>a[0].localeCompare(b[0]))])};
  }
  // An ordinary manual Grabbed can represent the Basic Grab action. Its
  // source is deliberately not inferred from proximity or target status.
  const physical=slipGroups(target.actor).flatMap(g=>g.effects).filter(e=>
    live(e)&&statuses(e).includes('mmrpg.grabbed')&&!isPowerGrabbedEffect(e));
  const own=physical.filter(e=>{
    const f=flag(e,'powerCondition');
    return f?.status==='grabbed'&&matchesTarget(f,target)&&sourceMatchesHold(source,f);
  });
  const manual=physical.filter(e=>!flag(e,'powerCondition')?.sourceActorUuid&&!flag(e,'powerCondition')?.powerName);
  const selected=own.length?own:manual;
  if(!selected.length)return denial('É necessário que o próprio personagem tenha agarrado fisicamente o alvo. Imobilizado, agarrão remoto ou de outro personagem não bastam.');
  return {ok:true,manual:!own.length,lift:rule.lift,
    signature:JSON.stringify(['physical',!own.length,selected.map(e=>[e.id,flag(e,'powerCondition')??null]).sort((a,b)=>a[0].localeCompare(b[0]))])};
}
