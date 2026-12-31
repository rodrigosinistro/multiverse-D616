/** Lote 33: independent condition/hold identification and Elemental Form state. */
import {list,flag,rankOf} from './lot32-state.mjs';
import {sourceMatchesHold,restraintIdentity} from './hold-provenance.mjs';
import {findUsableAttachedPower} from './item-attached-powers.mjs';
import {dampenFactor} from './power-control-rules.mjs';
import {centerOf,spaces} from './lot32-objects.mjs';
import {destinationConflicts} from './native-priority-lot23.mjs';
import {normalizeConditionDefense} from './power-conditions.mjs';
import {mirrorImageToken} from './lot24-state.mjs';
import {actorTimeTagged} from './temporal-powers.mjs';

import {official,usable,isElementalDispersed} from './elemental-form.mjs';
export const isSlipFree=i=>official(i,'Slip Free','Plasticity');
export const isTelekineticToss=i=>official(i,'Telekinetic Toss','Telekinesis');
export {isElementalDispersed,usable};
export const live=e=>!!e&&!e.disabled&&!e.isSuppressed&&e.duration?.expired!==true;
export const statuses=e=>[...new Set([...list(e?.statuses),e?.flags?.core?.statusId].filter(Boolean))];
const holds=new Set(['mmrpg.grabbed','mmrpg.power-grabbed','mmrpg.pinned']);
const isHold=e=>live(e)&&!e.transfer&&statuses(e).length===1&&holds.has(statuses(e)[0])&&!(e.system?.changes??e.changes??[]).length;
const holdFlag=restraintIdentity;
const holdKey=e=>{
  const f=holdFlag(e);
  return f?.messageId&&f?.sourceActorUuid?'roll:'+f.sourceActorUuid+':'+f.messageId+':'+(f.recipientUuid??''):'effect:'+e.id;
};
export function slipGroups(actor){
  const groups=new Map();
  for(const e of list(actor?.effects).filter(isHold)){
    const key=holdKey(e),f=holdFlag(e);
    if(!groups.has(key))groups.set(key,{key,effects:[],power:f?.powerName??'Condição manual'});
    groups.get(key).effects.push(e);
  }
  return [...groups.values()].map(g=>({...g,label:g.power+' — '+g.effects.map(e=>({
    'mmrpg.grabbed':'Agarrado','mmrpg.power-grabbed':'Agarrado — Poder','mmrpg.pinned':'Imobilizado'
  })[statuses(e)[0]]).join(' + ')}));
}
// A physical Grabbed or another actor's Telekinetic Grab is not a telekinetic hold.
export function telekineticHold(source,thrown){
  const a=source?.actor,b=thrown?.actor;
  if(!a||!b||a.uuid===b.uuid)return null;
  const groups=slipGroups(b);
  const matches=groups.filter(g=>g.effects.some(e=>{
    const f=holdFlag(e),owned=a.items?.get?.(f?.sourceItemId),attached=!owned&&findUsableAttachedPower(a,f?.sourceItemId),
      item=owned??(attached?{...attached,actor:a}:null),fx=a.effects?.get?.(f?.concentrationEffectId);
    return f?.powerName==='Telekinetic Grab'&&sourceMatchesHold(source,f)&&f.recipientUuid===thrown.uuid&&
      f.status==='grabbed'&&official(item,'Telekinetic Grab','Telekinesis')&&usable(item)&&live(fx)&&
      flag(fx,'concentrationPower')?.transient===true&&flag(fx,'concentrationPower')?.itemId===item.id;
  }));
  if(matches.length!==1)return null;
  const g=matches[0],f=holdFlag(g.effects.find(e=>holdFlag(e)?.status==='grabbed'));
  const effects=g.effects.filter(e=>holdFlag(e)?.sourceActorUuid===a.uuid&&
    holdFlag(e)?.concentrationEffectId===f.concentrationEffectId&&holdFlag(e)?.sourceItemId===f.sourceItemId&&
    holdFlag(e)?.recipientUuid===thrown.uuid&&sourceMatchesHold(source,holdFlag(e)));
  return {...g,effects,other:groups.filter(x=>x.key!==g.key),concentrationId:f.concentrationEffectId};
}
export function tossEligible(t){
  return !!t?.actor&&t.actor.type!=='vehicle'&&!mirrorImageToken(t)&&!flag(t,'astralAvatar')&&
    !flag(t,'embarked')&&!actorTimeTagged(t.actor,globalThis.game?.combat)&&!isElementalDispersed(t.actor);
}
// Adjacent footprint-aligned squares; no collisions or scene-boundary exceptions.
export function tossLandings(scene,thrown,target){
  const g=Number(scene?.grid?.size)||100,tw=Number(target.width)*g,th=Number(target.height)*g,
    w=Number(thrown.width)*g,h=Number(thrown.height)*g,x=Number(target.x),y=Number(target.y);
  if(![tw,th,w,h,x,y].every(Number.isFinite)||Math.min(tw,th,w,h)<=0)return [];
  const candidates=[['n','Norte',x,y-h],['ne','Nordeste',x+tw,y-h],['e','Leste',x+tw,y],
    ['se','Sudeste',x+tw,y+th],['s','Sul',x,y+th],['sw','Sudoeste',x-w,y+th],
    ['w','Oeste',x-w,y],['nw','Noroeste',x-w,y-h]];
  // For oversized footprints, include the remaining legal cells along each edge.
  // Other grid types retain the directional choices; the GM arbitrates unusual geometry.
  if(scene.grid?.type===1){
    for(let i=1;i<Math.min(100,Math.ceil(tw/g));i++){
      candidates.push(['n'+i,'Norte '+(i+1),x+i*g,y-h],['s'+i,'Sul '+(i+1),x+i*g,y+th]);
    }
    for(let i=1;i<Math.min(100,Math.ceil(th/g));i++){
      candidates.push(['e'+i,'Leste '+(i+1),x+tw,y+i*g],['w'+i,'Oeste '+(i+1),x-w,y+i*g]);
    }
  }
  return candidates.flatMap(([id,label,x,y])=>{
    const p={x,y,elevation:Number(target.elevation??0)};
    try{return destinationConflicts(scene,[{t:thrown,p}]).length?[]:[{id,label,p}];}catch{return [];}
  });
}
export function tossPlan({scene,source,a,item,req}){
  const thrown=scene.tokens.get(req.thrownId),target=scene.tokens.get(req.targetId);
  if(![source,thrown,target].every(tossEligible)||new Set([source,thrown,target].map(t=>t.actor.uuid)).size!==3||
    thrown.locked||target.hidden&&!req.allowHidden)throw Error('Escolha dois alvos distintos, com tokens disponíveis.');
  const hold=telekineticHold(source,thrown);
  if(!hold)throw Error('A pessoa arremessada deve estar sob seu Telekinetic Grab ativo.');
  if(hold.other.length)throw Error('A pessoa está sob outra contenção. O Mestre precisa resolver esse vínculo antes de arremessar.');
  const defenseKey=normalizeConditionDefense('agl',target.actor),defense=Number(target.actor.system?.abilities?.[defenseKey]?.defense);
  const maximum=5*rankOf(a)*dampenFactor(item),distance=spaces(scene,centerOf(scene,thrown),centerOf(scene,target));
  if(!Number.isSafeInteger(defense)||defense<1||!Number.isFinite(maximum)||maximum<=0)throw Error('Defesa ou alcance inválido.');
  const landings=tossLandings(scene,thrown,target);
  if(!landings.length)throw Error('Não existe espaço adjacente livre nas opções de aterrissagem. Mestre: resolva manualmente.');
  return {thrown,target,hold,defenseKey,defense,maximum,distance,landings,
    warnings:distance>maximum+1e-6?['Alvo fora do alcance do arremesso.']:[]};
}
