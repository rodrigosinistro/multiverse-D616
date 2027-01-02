/** Shared target policy for raw ability checks from sheets, HUD and macros.
 * Powers and weapons retain their independently reviewed target rules. */
import {isRankXActor,rankXWarning} from './rank-x.mjs';
import {chooseSmartTargets} from './smart-targets.mjs';
import {resolveConditionEdges} from './condition-edge.mjs';
import {mirrorImageToken} from './lot24-state.mjs';
import {automationEnabled} from './automation-settings.mjs';
import {attributeActionPosition} from './combat/turn-tracker-core.mjs';

const ABILITIES={mle:'Melee',agl:'Agility',res:'Resilience',vig:'Vigilance',log:'Logic',ego:'Ego'};
const OPPOSED=new Set(['mle','agl','log','ego']);
export function attributeRollSpec(formula){
  const match=/@abilities\.(mle|agl|res|vig|log|ego)\.(value|noncom)\b/i.exec(String(formula??''));
  return match?{ability:match[1].toLowerCase(),mode:match[2].toLowerCase()}:null;
}
export function opposedAttributeRoll(ability,mode,{combat=globalThis.game?.combat,scene=globalThis.canvas?.scene}={}){
  const combatSceneId=combat?.scene?.id??combat?.sceneId??(typeof combat?.scene==='string'?combat.scene:null);
  return mode!=='noncom'&&OPPOSED.has(ability)
    &&!!(combat?.started??(Number(combat?.round??0)>0))
    &&(!combatSceneId||!scene?.id||combatSceneId===scene.id);
}
export function attributeDamageType(ability){
  return ['mle','agl'].includes(ability)?'health':['log','ego'].includes(ability)?'focus':null;
}
function confirmedTargets(scene,user,ids){
  const refs=new Map();
  for(const id of ids){
    const doc=scene?.tokens?.get?.(id),actor=doc?.actor;
    if(!doc?.uuid||doc.parent?.id!==scene?.id||!actor||isRankXActor(actor)||(!user.isGM&&doc.hidden))continue;
    refs.set(doc.uuid,{actor,token:doc.object??doc,ref:{uuid:doc.uuid,actorUuid:actor.uuid??'',
      name:doc.name??actor.name??'Target',img:doc.texture?.src??actor.img??'',
      ...(mirrorImageToken(doc)?{nativeLot24Image:true}:{})}});
  }
  return [...refs.values()];
}
/** null means cancelled. Freeze even an empty list; a stale Foundry target
 * must never make an unopposed check an attack later in the chat pipeline. */
export async function prepareAttributeRoll(actor,ability,mode='value',{label=ABILITIES[ability],baseMode=0,choose=chooseSmartTargets}={}){
  if(isRankXActor(actor)){rankXWarning();return null;}
  const scene=globalThis.canvas?.scene,user=globalThis.game?.user;
  const attack=opposedAttributeRoll(ability,mode);
  const position=attack?attributeActionPosition(globalThis.game?.combat):null;
  let selected=[];
  if(attack){
    if(!scene||!user){globalThis.ui?.notifications?.warn?.('Escolha um alvo na cena do combate.');return null;}
    const selection=await choose({name:label??ability,actor,type:'ability'},{force:true,requireTargets:false,minTargets:0,maxTargets:1,returnSelection:true});
    if(!selection)return null;
    if(globalThis.canvas?.scene?.id!==scene.id||!opposedAttributeRoll(ability,mode)||attributeActionPosition(globalThis.game?.combat)!==position){
      globalThis.ui?.notifications?.warn?.('O turno ou cena mudou. Selecione o ataque novamente.');return null;
    }
    const ids=selection.targetIds;
    if(!Array.isArray(ids)||ids.length>1){globalThis.ui?.notifications?.warn?.('Escolha um alvo válido ou Sem alvo.');return null;}
    selected=confirmedTargets(scene,user,ids);
    if(selected.length!==ids.length){globalThis.ui?.notifications?.warn?.('O alvo selecionado não está mais disponível.');return null;}
  }
  const targetActors=selected.map(s=>s.actor);
  const conditionEdges=resolveConditionEdges({actor,ability,attack,targeted:attack&&selected.length>0,
    targetActors,targetTokens:selected.map(s=>s.token),attackTarget:attack?ability:null,
    kind:attack&&ability==='mle'?'close':attack&&ability==='agl'?'ranged':'',action:'standard',baseMode});
  const flags={ability,conditionEdges,targets:selected.map(s=>s.ref),powerTargetSelection:{version:1,frozen:true},
    ...(attack?{attackTarget:ability,damageType:attributeDamageType(ability),nativeAttributeAttack:{version:1},...(ability==='mle'?{nativeLot13BasicAttack:true}:{})}:{powerCheck:true})};
  return {attack,position,meleeAttack:attack&&ability==='mle',targetActors,conditionEdges,flags};
}

/** Pay exactly one Standard Action before posting a combat ability attack.
 * A no-target attack is still an attack. Checks do not touch the turn bank.
 * The GM reserves the resource using the same serialized/acknowledged path
 * as native powers. On a confirmed publication failure, refund only the
 * bank from which this action was taken, never a later turn. */
export async function withAttributeAction(actor,prepared,speaker,publish){
  const current=()=>!prepared?.attack||attributeActionPosition(globalThis.game?.combat)===prepared.position;
  if(!current()){globalThis.ui?.notifications?.warn?.('O turno mudou. Inicie o ataque novamente.');return null;}
  if(!prepared?.attack||!automationEnabled('turnActions'))return publish(current);
  const tracker=globalThis.game?.multiverseD616?.turnTracker;
  let receipt;
  try{receipt=await tracker?.reserveAttributeAttack?.(actor,prepared.position,speaker);}
  catch(error){
    console.warn('[D616] Reserva de Ação de atributo:',error);
    globalThis.ui?.notifications?.warn?.('Não foi possível confirmar o gasto de Ação. Confira o Controle de Turno antes de repetir.');
    return null;
  }
  if(!receipt){
    globalThis.ui?.notifications?.warn?.('Ataque não realizado: sem Ação Padrão disponível, combatente não encontrado ou Controle de Turno indisponível. Confira o saldo antes de repetir.');
    return null;
  }
  const refund=async()=>{
    try{
      if(!await tracker.refundAttributeAttack?.(receipt))
        globalThis.ui?.notifications?.warn?.('Não foi possível devolver automaticamente a Ação do ataque. Confira o Controle de Turno.');
    }catch(error){console.warn('[D616] Devolução da Ação de atributo:',error);}
  };
  try{
    const message=current()?await publish(current):null;
    if(!message){await refund();return null;}
    return message;
  }catch(error){await refund();throw error;}
}
