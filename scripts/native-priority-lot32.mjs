/** Teleportation, lot 32. Only the active GM can resolve a request or end a swap. */
import {S,REQ,DONE,LOAN,STATE,list,flag,kindOf,costOf,primary,rankOf,nameOf,resourceLabel,
  escapeHtml as esc,combatantFor,lot32RulesItem} from './lot32-state.mjs';
import {objectPlan,centerOf,spaces,pointLabel,teleportObject,snapshot,tileAllowed} from './lot32-objects.mjs';
import {choicesFor,transferPlan,lendEntries,releaseEntries,guardLoanHooks} from './lot32-swap.mjs';
import {chooseSwap,chooseObject,approveSwap,approveObject} from './lot32-dialogs.mjs';
import {controlEffect,copiedPowerUsable,powerDisrupted,dampenFactor} from './power-control-rules.mjs';
import {handleConcentrationOnUse,getConcentrationLevel} from './concentration.js';
import {nativeRequestRules,nativeRequestRulesHtml,withNativeRequestRules} from './native-request-chat-rules.mjs';
import {focusAvailable,validateFocusSpend} from './focus-cost.mjs';
import {actorTimeTagged,phaseAllows} from './temporal-powers.mjs';
import {weatherToken} from './lot29-weather-rules.mjs';
import {mirrorImageToken} from './lot24-state.mjs';
import {teleportEgoCheck} from './native-priority-lot23.mjs';
import {findUsableAttachedPower} from './item-attached-powers.mjs';

export const isLot32=i=>['items','status','object'].includes(kindOf(i));
const locks=new Set(),pending=new Set(),closing=new Set(),writing=new Set();
const turn=c=>c?.started?`${c.id}:${c.round}:${c.turn}:${flag(c,'timeOutPhase')?.remaining??''}`:null;
const owns=(a,u)=>!!u&&(u.isGM||a?.testUserPermission?.(u,'OWNER'));
const validToken=t=>!!t?.actor&&!mirrorImageToken(t)&&!flag(t,'embarked')&&!flag(t,'astralAvatar')&&
  t.actor.type!=='vehicle'&&!actorTimeTagged(t.actor,game.combat);
const targetFor=(s,t)=>validToken(t)&&t.id!==s.id&&s.actor.uuid!==t.actor.uuid;
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const notify=e=>{console.warn('[D616] Teleportation',e);globalThis.ui?.notifications?.warn?.(e.message);};
const validIds=ids=>Array.isArray(ids)&&ids.every(x=>typeof x==='string'&&x.length>0)&&new Set(ids).size===ids.length;
function findPower(a,id){
  const found=a?.items?.get?.(id);
  if(found)return found;
  const attached=a&&findUsableAttachedPower(a,id);
  if(attached)return {...attached,actor:a};
}
function load(m){
  const req=flag(m,REQ),scene=game.scenes?.get(req?.sceneId),source=scene?.tokens?.get(req?.sourceId),
    a=source?.actor,item=findPower(a,req?.itemId),user=m.author??m.user;
  if(!item||!owns(a,user)||m.speaker?.actor!==a.id||m.speaker?.token!==source.id||m.speaker?.scene!==scene.id)
    throw Error('Solicitação não autorizada.');
  return {req,scene,source,a,item,user};
}
function validateSource(c,{paid=false,concentrating=false}={}){
  const {req:r,scene,source,a,item,user}=c,k=kindOf(item),combat=game.combat;
  if(!primary()&&c.resolving||!owns(a,user)||!isLot32(item)||k!==r.kind||r.turn!==turn(combat)||
     scene.tokens.get(source.id)?.actor?.uuid!==a.uuid||r.sourceId!==source.id||r.sceneId!==scene.id||
     !validToken(source)||!copiedPowerUsable(item)||powerDisrupted(item)||!Number.isInteger(rankOf(a))||rankOf(a)<1)
    throw Error('Origem, turno ou poder indisponível.');
  if(r.resource!=='action'&&!(r.resource==='reaction'&&k!=='object'))throw Error('Recurso inválido.');
  if(!phaseAllows(flag(combat,'timeOutPhase'),combatantFor(source)?.id)||
    ['stunned','unconscious','paralyzed','incapacitated'].some(id=>a.statuses?.has?.('mmrpg.'+id)))
    throw Error('O personagem não pode agir.');
  if(combat?.started&&r.resource==='action'&&combat.combatant?.id!==combatantFor(source)?.id)
    throw Error('Use a ação no turno do personagem.');
  if(k!=='object'&&!concentrating&&(game.multiverseD616?.automationEnabled?.('concentration')===false||
     controlEffect(a,item.id)||getConcentrationLevel(a)>=Math.min(rankOf(a),6)))
    throw Error('Concentração indisponível ou poder já ativo.');
  const pay=validateFocusSpend(a,paid?0:costOf(k));
  if(!pay.ok)throw Error(pay.reason);
}
function chosenDocument(c){
  return c.req.kind==='object'?c.scene.tiles?.get(c.req.tileId):c.scene.tokens.get(c.req.targetId);
}
function positions(c){
  const other=chosenDocument(c);
  return [snapshot(c.source),other?snapshot(other):null];
}
function plan(c,options={}){
  validateSource(c,options);
  const {req:r,scene,source,item,user}=c,t=chosenDocument(c);
  if(!eq(r.positions,positions(c)))throw Error('A posição ou o alvo mudou. Solicite o poder novamente.');
  if(!user.isGM&&t?.hidden)throw Error('Alvo indisponível.');
  if(r.kind==='object')return objectPlan(c);
  if(!targetFor(source,t)||!validIds(r.give)||!validIds(r.take)||r.defer&&r.take.length||
    typeof r.wish!=='string'||r.wish.length>160||!r.give.length&&!r.take.length&&!(r.defer&&r.wish.trim()))
    throw Error('Alvo ou seleção inválida.');
  const own=choicesFor(source.actor,r.kind);
  const other=c.resolving||!r.defer?choicesFor(t.actor,r.kind):[];
  if(r.give.some(id=>!own.some(e=>e.id===id))||r.take.some(id=>!other.some(e=>e.id===id)))
    throw Error('Um item ou condição mudou ou não pode ser transferido.');
  const maximum=2*rankOf(c.a)*dampenFactor(item),distance=spaces(scene,centerOf(scene,source),centerOf(scene,t));
  const defense=Number(t.actor.system?.abilities?.vig?.defense);
  return {target:t,distance,maximum,defense,own,other,
    warnings:distance>maximum+1e-6?['Alvo fora do alcance.']:[]};
}
const ruleHtml=i=>nativeRequestRulesHtml(nativeRequestRules(i));
export async function requestLot32(item,{choose=null}={}){
  const a=item.actor,scene=globalThis.canvas?.scene,source=weatherToken(a,scene),kind=kindOf(item),user=game.user;
  if(!isLot32(item)||!source||!scene||!owns(a,user))throw Error('Selecione um token do personagem.');
  if(!user.isGM&&!game.users?.activeGM)throw Error('Um Mestre precisa estar conectado.');
  if(pending.has(a.uuid))return false;
  pending.add(a.uuid);
  try{
    const req={sceneId:scene.id,sourceId:source.id,itemId:item.id,kind,turn:turn(game.combat)};
    const c={a,scene,source,item,req,user},start=snapshot(source);
    const proposal=await (choose?choose(c):kind==='object'?chooseObject(c):
      chooseSwap(c,list(scene.tokens).filter(t=>targetFor(source,t))));
    if(!proposal)return false;
    if(!eq(start,snapshot(source))||canvas.scene?.id!==scene.id)throw Error('A origem mudou. Repita a seleção.');
    if(kind==='object'){
      const {tileId,objectName,point}=proposal;
      Object.assign(req,{tileId,objectName,point,resource:'action'});
    }else{
      const {targetId,resource,give,take,defer=false,wish=''}=proposal;
      Object.assign(req,{targetId,resource,give,take,defer,wish});
    }
    req.positions=positions(c);
    const p=plan(c);
    const detail=kind==='object'?`${esc(p.objectName)} · destino ${esc(pointLabel(req.point))}`:
      `Alvo — ${esc(nameOf(p.target))}`;
    const content=`<p><b>${esc(item.name)}</b> · ${esc(resourceLabel(req.resource))} · ${costOf(kind)} Focus</p>
      <p>${detail}</p><p>Aguardando o Mestre.</p>${ruleHtml(item)}`;
    await ChatMessage.create({speaker:{scene:scene.id,token:source.id,actor:a.id,alias:a.name},content,
      flags:{[S]:{[REQ]:req,nativeRequestPowerRules:nativeRequestRules(item)}}});
    return true;
  }finally{pending.delete(a.uuid);}
}

function entryKey(e){
  const d=e.doc;
  return [e.id,e.label,e.duration,e.status,d.type,d.system?.equipped,d._stats?.modifiedTime,
    flag(d,'powerCondition'),flag(d,'customAutomationCondition'),flag(d,'elementalFantastic'),flag(d,'attachedPowers')];
}
function signature(p){
  return JSON.stringify([p.distance,p.maximum,p.gap,p.reach,p.warnings,p.known,p.conflicts,p.objectName,
    p.target?.actor?.uuid,p.defense,p.own?.map(entryKey),p.other?.map(entryKey)]);
}
function approvedPlan(c,p,approval){
  const r=c.req;
  if(approval?.approved!==true)throw Error('Aprovação do Mestre necessária.');
  if(r.kind==='object'){
    if(!approval.size||!validIds(approval.attachments))throw Error('Confirme o tamanho e os anexos.');
    const result=objectPlan(c,approval);
    if(!eq(approval.attachmentPositions??[],result.tiles.slice(1).map(x=>snapshot(x.t))))
      throw Error('A posição de um anexo mudou.');
    if(result.conflicts.length&&(!approval.allowOverlap||result.conflicts.some(x=>!p.conflicts.includes(x))))
      throw Error('O destino do objeto ou anexo está ocupado. Confira a área.');
    return result;
  }
  if(!validIds(approval.give)||!validIds(approval.take)||approval.give.some(id=>!r.give.includes(id))||
    !r.defer&&approval.take.some(id=>!r.take.includes(id))||r.kind==='items'&&typeof approval.resist!=='boolean')
    throw Error('Seleção incompatível com o pedido.');
  if(r.kind==='items'&&approval.resist&&(!Number.isInteger(p.defense)||p.defense<1))
    throw Error('Defesa de Vigilância indisponível.');
  return {...p,entries:transferPlan(c.source,p.target,r.kind,approval)};
}
const resolvedText=(c,p)=>{
  if(c.req.kind==='object')return `${esc(nameOf(c.source))} e ${esc(p.objectName)} chegaram a ${esc(pointLabel(c.req.point))}. `+
    (p.tiles.length?`Tiles deslocados — ${p.tiles.length}.`:'Objeto narrativo. O token foi deslocado.');
  const rows=p.entries.map(e=>`<li>${esc(nameOf(e.from))} → ${esc(nameOf(e.to))} · ${esc(e.label)}${c.req.kind==='status'?' · '+esc(e.duration):''}</li>`);
  return `Troca ativa por concentração.<ul>${rows.join('')}</ul>`;
};
async function finish(m,status,note,item){
  const rules=flag(m,'nativeRequestPowerRules')??nativeRequestRules(item);
  const content=withNativeRequestRules(`<p><b>${esc(item?.name??'Teleportation')}</b> — ${note}</p>`,rules);
  await m.update({content,[`flags.${S}.${DONE}`]:status});
}
function lock(keys,id){
  if(locks.has(id))throw Error('Outra resolução em andamento.');
  locks.add(id);keys.push(id);
}
export async function resolveLot32(m,{confirm=null,roll=teleportEgoCheck,concentrate=handleConcentrationOnUse,move}={}){
  if(!primary()||flag(m,DONE)||locks.has(m.id))return false;
  const keys=[];
  lock(keys,m.id);
  try{
    const c={...load(m),resolving:true},{req:r,scene,source,item,a}=c,k=r.kind,price=costOf(k);
    const initial=plan(c),request=JSON.stringify(r),sig=signature(initial);
    lock(keys,a.uuid);
    if(initial.target)lock(keys,initial.target.actor.uuid);
    const approval=await (confirm??(k==='object'?approveObject:approveSwap))(c,initial);
    if(!approval?.approved)return false;
    if(flag(m,DONE))return false;
    const ensure=()=>{
      const current=load(m);
      if(!primary()||JSON.stringify(current.req)!==request||current.a.uuid!==a.uuid||
         current.item.name!==item.name||current.item.id!==item.id||powerDisrupted(current.item)||!copiedPowerUsable(current.item)||
         turn(game.combat)!==r.turn||!scene.tokens?.get(source.id))throw Error('O pedido ou o turno mudou.');
    };
    const refresh=(opts={})=>{
      ensure();
      const p=plan(c,opts);
      if(signature(p)!==sig)throw Error('Os dados mudaram. Solicite novamente.');
      return approvedPlan(c,p,approval);
    };
    let p=refresh();
    for(const x of p.tiles??[])lock(keys,scene.id+'.Tile.'+x.t.id);
    const tracked=game.combat?.started&&game.multiverseD616?.automationEnabled?.('turnActions')!==false;
    const tracker=game.multiverseD616?.turnTracker,cb=tracked?combatantFor(source):null;
    if(tracked&&!cb)throw Error('Personagem fora da iniciativa.');
    const useItem=lot32RulesItem(item);
    let reserved=false,paid=false,fx=null,st=null,committed=false;
    const refund=async()=>{
      if(!reserved||r.turn!==turn(game.combat))return;
      reserved=false;
      if(r.resource==='reaction')await tracker.refundReaction(cb,reserved);else await tracker.refundAction(cb,reserved);
    };
    await m.setFlag(S,DONE,'processing');
    try{
      if(tracked){
        reserved=await tracker?.trackItemUse?.(useItem,r.resource,cb,null,{receipt:true});
        if(!reserved)throw Error('Recurso do turno indisponível.');
      }
      p=refresh();
      if(k==='items'&&approval.resist){
        const result=await roll(c,p.defense+1);
        if(!result){await refund();await finish(m,'canceled','teste cancelado, sem gasto.',item);return false;}
        p=refresh();
        if(!result.success){await finish(m,'failed','falha em Ego contra Vigilância. Nenhuma troca.',item);return true;}
      }
      if(price){
        await a.update({'system.focus.value':focusAvailable(a)-price});
        paid=true;p=refresh({paid:true});
      }
      if(k==='object'){
        await teleportObject(scene,p,{move,allowOverlap:approval.allowOverlap===true,verify:ensure});
      }else{
        if(!await concentrate(a,useItem))throw Error('Concentração não criada.');
        fx=controlEffect(a,item.id);
        if(!fx)throw Error('Concentração indisponível.');
        p=refresh({paid,concentrating:true});
        st={sceneId:scene.id,sourceId:source.id,sourceActorUuid:a.uuid,targetId:p.target.id,
          targetActorUuid:p.target.actor.uuid,kind:k,itemId:item.id,effectId:fx.id,messageId:m.id};
        writing.add(m.id);
        await fx.setFlag(S,STATE,{...st,applying:true});
        await lendEntries(st,p.entries);
        ensure();
        if(controlEffect(a,item.id)?.id!==fx.id||!eq(r.positions,positions(c)))throw Error('A concentração ou a seleção mudou.');
        await fx.setFlag(S,STATE,{...st,applying:false});
      }
      committed=true;
      await finish(m,k==='object'?'completed':'applied',
        `${resourceLabel(r.resource)} · ${price} Focus. ${resolvedText(c,p)}`,item);
      return true;
    }catch(e){
      if(committed){
        await m.setFlag(S,DONE,k==='object'?'completed':'applied');
        throw Error('Poder aplicado. Não foi possível atualizar o texto do chat.');
      }
      const failed=[];
      async function recover(op){try{await op();}catch(err){failed.push(err);}}
      if(st)await recover(()=>releaseEntries(st,{rollback:true,extra:[a,p.target.actor]}));
      if(fx&&a.effects.get(fx.id))await recover(()=>a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]));
      if(paid)await recover(()=>a.update({'system.focus.value':focusAvailable(a)+price}));
      await recover(refund);
      const message=failed.length?'falha parcial. O Mestre precisa conferir fichas e recursos.':'operação interrompida.';
      await recover(()=>finish(m,'error',message,item));
      if(failed.length)console.warn('[D616] Lot 32',failed);
      throw e;
    }finally{writing.delete(m.id);}
  }finally{keys.forEach(id=>locks.delete(id));}
}

function sourceEffect(st){
  const t=game.scenes?.get(st?.sceneId)?.tokens?.get(st?.sourceId);
  const fx=t?.actor?.effects?.get(st?.effectId);
  return t?.actor?.uuid===st?.sourceActorUuid&&flag(fx,STATE)?.messageId===st?.messageId?fx:null;
}
async function endState(st,extra=[]){
  if(!primary()||!st?.messageId||closing.has(st.messageId)||writing.has(st.messageId))return false;
  closing.add(st.messageId);
  try{
    await releaseEntries(st,{rollback:st.applying===true,extra});
    const m=game.messages?.get(st.messageId);
    if(m&&flag(m,DONE)==='applied'){
      const item={name:st.kind==='items'?'Swap Items':'Swap Status'};
      const detail=st.kind==='items'?'Os equipamentos voltaram aos donos.':'As condições ainda ativas voltaram aos portadores de origem.';
      await finish(m,'ended','concentração encerrada. '+detail,item);
    }
    return true;
  }finally{closing.delete(st.messageId);}
}
export async function endLot32(fx,extra=[]){
  const st=flag(fx,STATE);
  if(!st||st.sourceActorUuid!==fx.parent?.uuid||fx.id!==st.effectId)return false;
  return endState(st,[fx.parent,...extra]);
}
function currentEffect(m){
  const r=flag(m,REQ),a=game.scenes?.get(r?.sceneId)?.tokens?.get(r?.sourceId)?.actor;
  const fx=controlEffect(a,r?.itemId);
  return flag(fx,STATE)?.messageId===m.id?fx:null;
}
async function closeSource(fx,extra=[]){
  if(!primary()||!fx)return;
  const st=flag(fx,STATE);
  if(!st||st.sourceActorUuid!==fx.parent?.uuid||fx.id!==st.effectId)return;
  if(fx.parent.effects?.get(fx.id))await fx.parent.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);
  await endLot32(fx,extra);
}
// GM reconnect, deleted token, or source item removed. Check the world Actor as
// well as synthetic actors. Never use an untrusted request to choose documents to delete.
export async function sweepLot32(){
  if(!primary())return;
  const actors=new Map(list(game.actors).map(a=>[a.uuid,a]));
  for(const scene of list(game.scenes))for(const t of list(scene.tokens))if(t.actor)actors.set(t.actor.uuid,t.actor);
  const stale=new Map();
  for(const a of actors.values()){
    for(const fx of list(a.effects)){
      const st=flag(fx,STATE);
      if(!st||writing.has(st.messageId)||st.sourceActorUuid!==a.uuid||fx.id!==st.effectId)continue;
      const target=game.scenes?.get(st.sceneId)?.tokens?.get(st.targetId);
      if(fx.disabled||fx.duration?.expired||st.applying||!sourceEffect(st)||target?.actor?.uuid!==st.targetActorUuid||
         !findPower(a,st.itemId)){
        if(!fx.disabled&&!fx.duration?.expired)await closeSource(fx);
        else await endLot32(fx);
      }
    }
    for(const doc of [...list(a.items),...list(a.effects)]){
      const st=flag(doc,LOAN);
      if(!st||writing.has(st.messageId)||![st.ownerUuid,st.holderUuid].includes(a.uuid))continue;
      const fx=sourceEffect(st);
      if(!fx||fx.disabled||fx.duration?.expired)stale.set(st.messageId,st);
    }
  }
  for(const st of stale.values())await endState(st);
}
async function removedToken(t){
  if(!primary())return;
  for(const tok of new Set([t,...list(t.parent?.tokens)]))for(const fx of list(tok.actor?.effects)){
    const st=flag(fx,STATE);
    if(st?.sceneId!==t.parent?.id||![st.sourceId,st.targetId].includes(t.id))continue;
    if(tok===t&&t.actor?.isToken)await endLot32(fx,[t.actor]);
    else await closeSource(fx,[t.actor]);
  }
}
function addButton(parent,text,execute){
  const b=document.createElement('button');
  b.type='button';b.className='m616-lot32 m616-gm-confirm';b.textContent=text;parent.append(b);
  b.addEventListener('click',async()=>{
    if(b.disabled)return;
    b.disabled=true;
    try{await execute();}catch(e){notify(e);}finally{b.disabled=false;}
  });
}
export async function refuseLot32(m){
  if(!primary()||locks.has(m.id)||flag(m,DONE)||!flag(m,REQ))return false;
  locks.add(m.id);
  try{
    const r=flag(m,REQ),name=({items:'Swap Items',status:'Swap Status',object:'Teleport Object'})[r.kind];
    await finish(m,'rejected','pedido recusado. Nenhum recurso consumido.',{name});
    return true;
  }finally{locks.delete(m.id);}
}
export function registerLot32Hooks(hooks=globalThis.Hooks){
  guardLoanHooks(hooks);
  hooks.on('renderChatMessageHTML',(m,html)=>{
    if(!primary()||!flag(m,REQ))return;
    const parent=html?.querySelector?.('.message-content');
    if(!parent||parent.querySelector('.m616-lot32'))return;
    if(!flag(m,DONE)){
      addButton(parent,'Aprovar condições (Mestre)',()=>resolveLot32(m));
      addButton(parent,'Recusar (Mestre)',()=>refuseLot32(m));
    }else if(flag(m,DONE)==='applied'&&currentEffect(m)){
      addButton(parent,'Encerrar troca (Mestre)',()=>closeSource(currentEffect(m)));
    }
  });
  hooks.on('deleteActiveEffect',fx=>{if(flag(fx,STATE))void endLot32(fx).catch(notify);});
  hooks.on('updateActiveEffect',(fx,ch)=>{
    if(flag(fx,STATE)&&(ch.disabled===true||fx.duration?.expired===true||
       ch.statuses!==undefined&&!list(fx.statuses).some(id=>id.startsWith('mmrpg.concentration-power.'))))
      void endLot32(fx).catch(notify);
  });
  hooks.on('deleteToken',t=>void removedToken(t).catch(notify));
  hooks.on('deleteItem',i=>{
    if(!primary())return;
    for(const fx of list(i.actor?.effects)){
      const st=flag(fx,STATE);
      if(st&&(st.itemId===i.id||!findPower(i.actor,st.itemId)))void closeSource(fx).catch(notify);
    }
  });
  hooks.on('canvasReady',()=>void sweepLot32().catch(notify));
  void sweepLot32().catch(notify);
}
