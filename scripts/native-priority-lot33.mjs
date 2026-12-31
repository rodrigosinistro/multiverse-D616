/** Lote 33 — authority stays with the active GM; no document writes by observers. */
import {S,list,flag,primary,combatantFor,nameOf,resourceLabel,escapeHtml as esc} from './lot32-state.mjs';
import {isSlipFree,isTelekineticToss,usable,isElementalDispersed,slipGroups,telekineticHold,tossEligible,tossPlan,live} from './lot33-rules.mjs';
import {hasElementalForm,syncElementalForm,FORM_FLAG} from './elemental-form.mjs';
import {weatherToken} from './lot29-weather-rules.mjs';
import {snapshot} from './lot32-objects.mjs';
import {ask} from './lot32-dialogs.mjs';
import {actorTimeTagged,phaseAllows} from './temporal-powers.mjs';
import {validateFocusSpend,focusAvailable} from './focus-cost.mjs';
import {resolveConditionEdges} from './condition-edge.mjs';
import {getMarvelOutcome} from './power-conditions.mjs';
import {dampenedAttackMultiplier,dampenedPower,boostedPower} from './power-control-rules.mjs';
import {damageSnapshot,lot13DamageEntry} from './native-priority-lot13.mjs';
import {moveTokens} from './native-priority-lot23.mjs';
import {endConcentrationOnLastEscape} from './held-concentration.mjs';
import {deleteLiveEffects} from './effect-write-queue.mjs';
import {nativeRequestRules,nativeRequestRulesHtml,withNativeRequestRules} from './native-request-chat-rules.mjs';
import {findUsableAttachedPower} from './item-attached-powers.mjs';
import {automationEnabled} from './automation-settings.mjs';

export const REQ33='nativeLot33Request',DONE33='nativeLot33Resolved';
export const isLot33=i=>isSlipFree(i)||isTelekineticToss(i);
const kindOf=i=>isSlipFree(i)?'slip':isTelekineticToss(i)?'toss':null;
const price=k=>k==='toss'?10:0;
const turn=c=>c?.started?`${c.id}:${c.round}:${c.turn}:${flag(c,'timeOutPhase')?.remaining??''}`:null;
const owner=(a,u)=>!!u&&(u.isGM||a?.testUserPermission?.(u,'OWNER'));
const visible=(t,u=game.user)=>u.isGM||!t.hidden&&t.object?.visible!==false&&t.object?.isVisible!==false;
const opt=(id,label,selected=false)=>`<option value="${esc(id)}"${selected?' selected':''}>${esc(label)}</option>`;
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const rules=i=>nativeRequestRulesHtml(nativeRequestRules(i));
const locks=new Set(),pending=new Set();
const warn=e=>{console.warn('[D616] Lote 33',e);globalThis.ui?.notifications?.warn?.(e.message??String(e));};
function findPower(a,id){const item=a?.items?.get?.(id);if(item)return item;const power=a&&findUsableAttachedPower(a,id);return power?{...power,actor:a}:null;}
function context(m){
  const req=flag(m,REQ33),scene=game.scenes?.get(req?.sceneId),source=scene?.tokens?.get(req?.sourceId),
    a=source?.actor,item=findPower(a,req?.itemId),user=m.author??m.user;
  if(!item||!owner(a,user)||m.speaker?.actor!==a.id||m.speaker?.scene!==scene.id||m.speaker?.token!==source.id)
    throw Error('Solicitação não autorizada.');
  return {req,scene,source,a,item,user};
}
function validateSource(c,{paid=false}={}){
  const {req:r,a,item,scene,source,user}=c,combat=game.combat,k=kindOf(item);
  if(!k||r.kind!==k||!owner(a,user)||!tossEligible(source)||!usable(item)||r.turn!==turn(combat)||
    scene.tokens.get(source.id)?.actor?.uuid!==a.uuid||source.id!==r.sourceId||scene.id!==r.sceneId)
    throw Error('Poder, origem ou turno indisponível.');
  if(k==='slip'&&r.resource!=='reaction'||k==='toss'&&!['action','reaction'].includes(r.resource))throw Error('Recurso inválido.');
  if(actorTimeTagged(a,combat)||!phaseAllows(flag(combat,'timeOutPhase'),combatantFor(source)?.id)||
    ['unconscious','incapacitated'].some(x=>a.statuses?.has?.('mmrpg.'+x)))
    throw Error('Personagem impossibilitado de agir.');
  if(combat?.started&&r.resource==='action'&&combat.combatant?.id!==combatantFor(source)?.id)
    throw Error('Use a Ação Padrão no turno do personagem.');
  const pay=validateFocusSpend(a,paid?0:price(k));
  if(!pay.ok)throw Error(pay.reason);
}
function positions(c){
  const {scene,source,req:r}=c;
  return [snapshot(source),...[r.thrownId,r.targetId].filter(Boolean).map(id=>{
    const t=scene.tokens.get(id);return t?snapshot(t):null;
  })];
}
function plan(c,options={}){
  validateSource(c,options);
  const {req:r,a,scene,user}=c;
  if(!eq(r.positions,positions(c)))throw Error('As posições ou os alvos mudaram. Solicite novamente.');
  if(r.kind==='slip'){
    const g=slipGroups(a).find(g=>g.key===r.group);
    if(!g||!eq(g.effects.map(e=>e.id).sort(),r.effectIds))throw Error('A contenção mudou ou já foi removida.');
    return {group:g};
  }
  for(const id of [r.thrownId,r.targetId]){
    const t=scene.tokens.get(id);
    if(!t||!user.isGM&&t.hidden)throw Error('Alvo indisponível.');
  }
  return tossPlan({...c,req:{...r,allowHidden:user.isGM}});
}
async function choose(c,dialog=ask){
  const {req:r,a,scene,source,item}=c;
  if(r.kind==='slip'){
    const groups=slipGroups(a);
    if(!groups.length)throw Error('Slip Free: nenhuma condição Agarrado/Imobilizado elegível.');
    const selection=await dialog(item.name,`<p>Reação · sem Focus. Escolha a contenção que acabou de receber. Apenas Agarrado e Imobilizado deste vínculo serão retirados.</p>
      <label>Contenção <select name="group">${groups.map(g=>opt(g.key,g.label)).join('')}</select></label>`,f=>f.group.value,'Solicitar ao Mestre');
    const g=groups.find(g=>g.key===selection);return g?{resource:'reaction',group:g.key,effectIds:g.effects.map(e=>e.id).sort()}:null;
  }
  const ts=list(scene.tokens).filter(t=>tossEligible(t)&&t.actor.uuid!==a.uuid&&visible(t));
  if(ts.length<2)throw Error('Selecione dois personagens visíveis distintos na cena.');
  const readable=t=>game.user.isGM||t.actor.isOwner===true||t.actor.testUserPermission?.(game.user,'OBSERVER');
  const held=ts.filter(t=>!readable(t)||telekineticHold(source,t));
  if(!held.length)throw Error('Nenhum Telekinetic Grab ativo do personagem foi encontrado.');
  const selected=await dialog(item.name,`<p>10 Focus · Ação Padrão ou Reação. Alcance de 5 espaços por Rank, a partir de quem será arremessado.</p>
    <label>Recurso <select name="resource">${opt('action','Ação Padrão')}${opt('reaction','Reação (alvo agarrado)')}</select></label>
    <label>Personagem que está sob seu Telekinetic Grab <select name="thrown">${held.map(t=>opt(t.id,nameOf(t)+(readable(t)?' · Agarrado':' · Mestre valida'))).join('')}</select></label>`,
    f=>({resource:f.resource.value,thrownId:f.thrown.value}),'Escolher alvo do arremesso');
  if(!selected)return null;
  const thrown=ts.find(t=>t.id===selected.thrownId);
  if(!thrown)throw Error('Personagem inválido.');
  const targets=ts.filter(t=>t.actor.uuid!==thrown.actor.uuid),marked=new Set(list(game.user?.targets).map(t=>t.document?.id??t.id));
  if(!targets.length)throw Error('Escolha outro personagem para receber o arremesso.');
  const targetId=await dialog(item.name,`<p><b>Arremessado:</b> ${esc(nameOf(thrown))}.</p><p>O Mestre validará o agarrão, o alcance e a posição final.</p>
    <label>Alvo do arremesso <select name="target">${targets.map(t=>opt(t.id,nameOf(t),marked.has(t.id))).join('')}</select></label>`,
    f=>f.target.value,'Solicitar ao Mestre');
  return targetId?{...selected,targetId}:null;
}
export async function requestLot33(item,{select=choose,scene=globalThis.canvas?.scene,source=null}={}){
  const a=item?.actor,user=game.user;source??=weatherToken(a,scene);
  if(!isLot33(item)||!source||!scene||source.actor?.uuid!==a.uuid||!owner(a,user))throw Error('Selecione um token de seu personagem na cena.');
  if(!user.isGM&&!game.users?.activeGM)throw Error('Um Mestre deve estar conectado.');
  if(pending.has(a.uuid))return false;
  pending.add(a.uuid);
  try{
    const req={version:1,kind:kindOf(item),itemId:item.id,sceneId:scene.id,sourceId:source.id,turn:turn(game.combat)};
    const c={req,scene,source,a,item,user},start=snapshot(source),selection=await select(c);
    if(!selection)return false;
    if(!eq(start,snapshot(source)))throw Error('A posição de origem mudou.');
    if(req.kind==='slip')Object.assign(req,{resource:'reaction',group:selection.group,effectIds:selection.effectIds});
    else Object.assign(req,{resource:selection.resource,thrownId:selection.thrownId,targetId:selection.targetId});
    req.positions=positions(c);
    validateSource(c);
    // For a private target do not inspect its conditions or defence on the player client.
    if(req.kind==='slip')plan(c);
    else{
      const thrown=scene.tokens.get(req.thrownId),target=scene.tokens.get(req.targetId);
      if(![thrown,target].every(t=>tossEligible(t)&&visible(t,user))||
        new Set([source,thrown,target].map(t=>t.actor.uuid)).size!==3)throw Error('Escolha dois personagens distintos.');
    }
    const detail=req.kind==='slip'?'Reação à contenção selecionada.':
      `Arremessado: ${esc(nameOf(scene.tokens.get(req.thrownId)))} · alvo: ${esc(nameOf(scene.tokens.get(req.targetId)))}.`;
    await ChatMessage.create({speaker:{scene:scene.id,token:source.id,actor:a.id,alias:a.name},
      content:`<p><b>${esc(item.name)}</b> · ${esc(resourceLabel(req.resource))} · ${price(req.kind)} Focus</p><p>${detail}</p><p>Aguardando o Mestre.</p>${rules(item)}`,
      flags:{[S]:{[REQ33]:req,nativeRequestPowerRules:nativeRequestRules(item)}}});
    return true;
  }finally{pending.delete(a.uuid);}
}
async function approve(c,p,dialog=ask){
  if(c.req.kind==='slip')return dialog('Slip Free — aprovação do Mestre',
    `<p><b>${esc(c.a.name)}</b> · Reação, sem Focus.</p><p>${esc(p.group.label)}</p>
    <p>Confirme que a contenção acabou de ser aplicada e ainda é possível reagir. Outros efeitos permanecem ativos.</p>`,()=>({approved:true}),'Aprovar');
  return dialog('Telekinetic Toss — aprovação do Mestre',`<p><b>${esc(nameOf(p.thrown))}</b> → ${esc(nameOf(p.target))}</p>
    <p>${esc(resourceLabel(c.req.resource))} · 10 Focus · alcance ${p.distance.toFixed(1)} de ${p.maximum} espaços. Logic contra ${esc(p.defenseKey==='mle'?'Melee':'Agility')} ${p.defense}.</p>
    ${p.warnings.length?`<p role="alert"><strong>${esc(p.warnings.join(' '))}</strong> Aprovar autoriza a exceção de alcance.</p>`:''}
    <p>${c.req.resource==='reaction'?'Confirme o gatilho da Reação. ':''}Confira a trajetória, paredes e alturas. O personagem arremessado sofre dano normal, fica Caído e é solto. No sucesso, o outro sofre dano normal; no Fantástico, também fica Caído.</p>
    <label>Espaço adjacente de aterrissagem <select name="landing">${p.landings.map(d=>opt(d.id,`${d.label} · (${Math.round(d.p.x)}, ${Math.round(d.p.y)})`)).join('')}</select></label>`,
    f=>({approved:true,landing:f.landing.value}),'Aprovar');
}
function sig(p){
  const group=p.group??p.hold;
  return JSON.stringify([group?.key,group?.effects.map(e=>[e.id,flag(e,'powerCondition'),e._stats?.modifiedTime]),
    p.thrown?.actor?.uuid,p.target?.actor?.uuid,p.defense,p.defenseKey,p.distance,p.maximum,p.landings]);
}
async function check(c,p,dialog=ask){
  const {a,item,source,scene,req}=c;
  const tn=p.defense+1,edges=resolveConditionEdges({actor:a,targetActors:[p.target.actor],ability:'log',
    action:req.resource==='reaction'?'reaction':'standard',attack:true,targeted:true,item});
  const Cls=CONFIG.Dice?.MarvelMultiverseRoll??Roll;
  const roll=new Cls('{1d6,1dm,1d6}+@log.value',a.getRollData(),{edgeMode:edges.edgeMode,
    nativeDampenedPower:dampenedPower(item),nativeBoostedPower:boostedPower(item)});
  const dm=dampenedAttackMultiplier(item,Number(a.system?.abilities?.log?.damageMultiplier));
  if(!Number.isFinite(dm)||dm<0)throw Error('Multiplicador de Logic inválido.');
  await roll.evaluate({});
  const msg=await roll.toMessage({speaker:{scene:scene.id,token:source.id,actor:a.id,alias:a.name},
    flavor:`Telekinetic Toss — Logic vs ${p.defenseKey==='mle'?'Melee':'Agility'} ${p.defense} (TN ${tn})`,
    flags:{[S]:{powerCheck:true,skipPowerConditions:true,powerTargetNumber:tn,nativeLot33Check:true,
      ability:'log',damageMultiplier:{finalDM:dm},nativeLot13AbilityDamage:Number(a.system?.abilities?.log?.value)}}});
  const ok=await dialog('Confirmar resultado',`<p>TN ${tn}. Resultado inicial ${roll.total}. Confira Edge/Trouble antes de confirmar o resultado.</p>`,()=>true);
  if(!ok)return null;
  const final=game.messages?.get?.(msg?.id)??msg,finalRoll=final?.rolls?.[0]??roll;
  return {...getMarvelOutcome(finalRoll,tn,{message:final,targetActor:p.target.actor}),damage:damageSnapshot(final,a)};
}
export function tossDamageEntries(scene,p,result){
  if(!result?.damage||typeof result.success!=='boolean'||typeof result.fantastic!=='boolean')throw Error('Resultado de arremesso inválido.');
  const d=result.damage;
  if(![d.marvelDie,d.damageMultiplier,d.abilityDamage,d.flatBonus].every(Number.isFinite)||d.marvelDie<1||d.marvelDie>6||d.damageMultiplier<0)
    throw Error('Dados de dano inválidos.');
  // The power explicitly inflicts NORMAL damage on both people, even on a Fantastic.
  return [lot13DamageEntry(scene,p.thrown,d),...(result.success?[lot13DamageEntry(scene,p.target,d)]:[])];
}
async function postDamage(m,entries,post){
  return post({speaker:m.speaker,whisper:list(game.users).filter(u=>u.isGM).map(u=>u.id),
    content:`<p><b>Telekinetic Toss — confirme DANO</b></p>${entries.map(e=>`<p>${esc(e.name)}: ${e.damage} Health (RD ${e.damageReduction})</p>`).join('')}`,
    flags:{[S]:{nativeLot33Damage:m.id,targets:entries.map(e=>({uuid:e.targetUuid,actorUuid:e.actorUuid,name:e.name})),
      damageApplication:{version:1,entries,isFantastic:false}}}});
}
async function release(actor,effects){
  const ids=effects.map(e=>e.id);
  if(!ids.length||!ids.every(id=>live(actor.effects.get(id))))throw Error('Contenção alterada.');
  const count=await deleteLiveEffects(actor,ids);
  if(count!==ids.length||ids.some(id=>actor.effects.get(id)))throw Error('A remoção da contenção ficou incompleta.');
  for(const e of effects)await endConcentrationOnLastEscape(e);
}
async function finish(m,status,item,note){
  await m.update({[`flags.${S}.${DONE33}`]:status,
    content:withNativeRequestRules(`<p><b>${esc(item.name)}</b> — ${note}</p>`,flag(m,'nativeRequestPowerRules')??nativeRequestRules(item))});
}
export async function resolveLot33(m,{confirm=approve,roll=check,move=moveTokens,post=d=>ChatMessage.create(d)}={}){
  if(!primary()||flag(m,DONE33)||locks.has(m.id))return false;
  const keys=[m.id];locks.add(m.id);
  try{
    const c=context(m),{req:r,a,item,source,scene}=c,initial=plan(c),signature=sig(initial),request=JSON.stringify(r);
    for(const key of [...new Set([a.uuid,initial.thrown?.actor?.uuid,initial.target?.actor?.uuid].filter(Boolean))]){
      if(locks.has(key))throw Error('Outra resolução em andamento.');locks.add(key);keys.push(key);
    }
    const approval=await confirm(c,initial);
    if(!approval?.approved||flag(m,DONE33))return false;
    const refresh=(options={})=>{
      const fresh=context(m);
      if(!primary()||JSON.stringify(fresh.req)!==request||fresh.a.uuid!==a.uuid||fresh.item.name!==item.name)throw Error('Solicitação alterada.');
      const p=plan(fresh,options);
      if(sig(p)!==signature)throw Error('Os alvos ou efeitos mudaram. Solicite novamente.');
      return p;
    };
    let p=refresh(),landing=r.kind==='toss'?p.landings.find(d=>d.id===approval.landing):null;
    if(r.kind==='toss'&&!landing)throw Error('Posição final inválida.');
    const tracked=game.combat?.started&&game.multiverseD616?.automationEnabled?.('turnActions')!==false,
      tracker=game.multiverseD616?.turnTracker,cb=tracked?combatantFor(source):null;
    if(tracked&&!cb)throw Error('Personagem fora da iniciativa.');
    let reserved=false,paid=false,irreversible=false;
    const refund=async()=>{if(reserved&&r.turn===turn(game.combat)){await (r.resource==='reaction'?tracker.refundReaction(cb,reserved):tracker.refundAction(cb,reserved));reserved=false;}};
    await m.setFlag(S,DONE33,'processing');
    try{
      if(tracked){reserved=await tracker?.trackItemUse?.(item,r.resource,cb,null,{receipt:true});if(!reserved)throw Error('Recurso indisponível.');}
      p=refresh();
      if(r.kind==='slip'){
        irreversible=true;
        await release(a,p.group.effects);
        await finish(m,'completed',item,`Reação utilizada. ${esc(p.group.label)} removido(s). Outros efeitos preservados.`);
        return true;
      }
      const result=await roll(c,p);
      if(!result){await refund();await finish(m,'canceled',item,'teste cancelado; sem gasto.');return false;}
      p=refresh();
      const entries=tossDamageEntries(scene,p,result);
      await a.update({'system.focus.value':focusAvailable(a)-10});paid=true;p=refresh({paid:true});
      landing=p.landings.find(d=>d.id===approval.landing);
      // At this point the approved toss always happens, regardless of hit/miss.
      // Any failure during the physical writes is locked for human review.
      irreversible=true;
      await move(scene,[{t:p.thrown,p:landing.p}]);
      await release(p.thrown.actor,p.hold.effects);
      if(automationEnabled('powerConditions',undefined,'Telekinetic Toss')){
        await p.thrown.actor.toggleStatusEffect('mmrpg.prone',{active:true});
        if(result.success&&result.fantastic)await p.target.actor.toggleStatusEffect('mmrpg.prone',{active:true});
      }
      const damageCard=await postDamage(m,entries,post);
      if(!damageCard)throw Error('Card de dano não confirmado.');
      await finish(m,'completed',item,`10 Focus · ${result.success?(result.fantastic?'SUCESSO FANTÁSTICO':'SUCESSO'):'FALHA'}.
        ${esc(nameOf(p.thrown))} foi solto e arremessado para ${esc(landing.label)} de ${esc(nameOf(p.target))}. ${result.success?'Ambos sofrem dano normal.':'Somente o personagem arremessado sofre dano normal.'} Mestre: confirme o dano no card separado.`);
      return true;
    }catch(e){
      if(!irreversible){
        try{if(paid)await a.update({'system.focus.value':focusAvailable(a)+10});await refund();}catch(err){warn(err);}
      }
      await finish(m,'error',item,irreversible?'Resolução interrompida após início das alterações. Mestre: confira posição, contenção e card de dano, sem repetir o poder.':'Resolução interrompida; confira os recursos antes de solicitar novamente.');
      throw e;
    }
  }finally{keys.forEach(k=>locks.delete(k));}
}
export async function refuseLot33(m){
  if(!primary()||!flag(m,REQ33)||flag(m,DONE33)||locks.has(m.id))return false;
  locks.add(m.id);
  try{const item={name:flag(m,REQ33).kind==='slip'?'Slip Free':'Telekinetic Toss'};
    await finish(m,'rejected',item,'pedido recusado. Nenhum recurso consumido.');return true;
  }finally{locks.delete(m.id);}
}
function button(parent,text,fn){
  const b=document.createElement('button');b.type='button';b.className='m616-lot33 m616-gm-confirm';b.textContent=text;parent.append(b);
  b.addEventListener('click',async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}catch(e){warn(e);}finally{b.disabled=false;}});
}
const formRelevant=a=>!!a?.items&&(hasElementalForm(a)||list(a.effects).some(e=>flag(e,FORM_FLAG)));
function sync(a,announce=true){if(primary()&&formRelevant(a))void syncElementalForm(a,{announce}).catch(warn);}
function sweep(){
  if(!primary())return;
  const actors=new Map();
  for(const a of list(game.actors))actors.set(a.uuid,a);
  for(const scene of list(game.scenes))for(const t of list(scene.tokens))if(t.actor)actors.set(t.actor.uuid,t.actor);
  for(const a of actors.values())sync(a,false);
}
const OFFER='nativeLot33SlipOffer',offerQueue=new Set();
function slipOfferData(actor,effect){
  const f=flag(effect,'powerCondition'),match=/^Scene\.([^.]+)\.Token\.([^.]+)$/.exec(f?.recipientUuid??'');
  let scene=match?game.scenes?.get?.(match[1]):actor.token?.parent??globalThis.canvas?.scene;
  let source=match?scene?.tokens?.get?.(match[2]):weatherToken(actor,scene);
  if(!source||source.actor?.uuid!==actor.uuid)return null;
  const item=list(actor.items).find(i=>isSlipFree(i)&&usable(i)),group=slipGroups(actor).find(g=>g.effects.some(e=>e.id===effect.id));
  if(!item||!group)return null;
  return {sceneId:scene.id,sourceId:source.id,itemId:item.id,actorUuid:actor.uuid,group:group.key,turn:turn(game.combat)};
}
async function offerSlip(effect){
  if(!primary()||!effect.parent?.items||!automationEnabled('powerConditions',undefined,'Slip Free'))return;
  const actor=effect.parent,data=slipOfferData(actor,effect);
  if(!data)return;
  const key=JSON.stringify(data);
  if(offerQueue.has(key))return;
  offerQueue.add(key);
  try{
    // Let all effects from the same attack finish applying before rendering the offer.
    await new Promise(resolve=>setTimeout(resolve,100));
    if(!primary()||data.turn!==turn(game.combat)||!slipGroups(actor).some(g=>g.key===data.group)||
      list(game.messages).some(m=>eq(flag(m,OFFER),data)))return;
    const recipients=list(game.users).filter(u=>owner(actor,u)).map(u=>u.id);
    if(!recipients.length)return;
    const item=actor.items.get(data.itemId);
    await ChatMessage.create({speaker:{actor:actor.id,alias:actor.name},whisper:recipients,
      content:`<p><b>Slip Free</b> — ${esc(actor.name)} recebeu Agarrado ou Imobilizado. Pode usar uma Reação, sem Focus, para evitar esta contenção.</p>${rules(item)}`,
      flags:{[S]:{[OFFER]:data}}});
  }finally{offerQueue.delete(key);}
}
function renderOffer(m,html){
  const offer=flag(m,OFFER);
  if(!offer||offer.turn!==turn(game.combat))return;
  const scene=game.scenes?.get(offer.sceneId),source=scene?.tokens?.get(offer.sourceId),a=source?.actor,item=a?.items?.get(offer.itemId);
  if(a?.uuid!==offer.actorUuid||!owner(a,game.user)||!isSlipFree(item)||!usable(item)||!slipGroups(a).some(g=>g.key===offer.group))return;
  const parent=html?.querySelector?.('.message-content');
  if(!parent||parent.querySelector('.m616-slip-offer'))return;
  const b=document.createElement('button');b.type='button';b.className='m616-slip-offer';b.textContent='Usar Slip Free (Reação)';parent.append(b);
  b.addEventListener('click',async()=>{
    if(b.disabled)return;b.disabled=true;
    try{
      if(offer.turn!==turn(game.combat))throw Error('O turno do gatilho terminou.');
      const g=slipGroups(a).find(x=>x.key===offer.group);
      if(!g)throw Error('A contenção já foi removida.');
      await requestLot33(item,{scene,source,select:async()=>({resource:'reaction',group:g.key,effectIds:g.effects.map(e=>e.id).sort()})});
    }catch(e){warn(e);}finally{b.disabled=false;}
  });
}
export function registerLot33Hooks(hooks=globalThis.Hooks){
  hooks.on('renderChatMessageHTML',(m,html)=>{
    renderOffer(m,html);
    if(!primary()||!flag(m,REQ33)||flag(m,DONE33))return;
    const parent=html?.querySelector?.('.message-content');
    if(!parent||parent.querySelector('.m616-lot33'))return;
    button(parent,'Aprovar (Mestre)',()=>resolveLot33(m));
    button(parent,'Recusar (Mestre)',()=>refuseLot33(m));
  });
  hooks.on('createActiveEffect',e=>{void offerSlip(e).catch(warn);});
  hooks.on('updateActor',a=>sync(a));
  for(const event of ['createItem','updateItem','deleteItem'])hooks.on(event,i=>sync(i.actor??i.parent));
  for(const event of ['createActiveEffect','updateActiveEffect','deleteActiveEffect'])hooks.on(event,e=>{
    if(e.parent?.documentName==='Item')sync(e.parent.actor);
    else if(e.parent?.items&&!flag(e,FORM_FLAG))sync(e.parent);
  });
  hooks.on('updateToken',(t,changes)=>{if(changes.delta||Object.keys(changes).some(k=>k.startsWith('delta.')))sync(t.actor);});
  hooks.on('createToken',t=>sync(t.actor,false));
  hooks.on('canvasReady',sweep);
  hooks.on('updateCombat',(_c,ch)=>{if(['turn','round','started'].some(k=>Object.hasOwn(ch??{},k)))sweep();});
  hooks.on('preUpdateToken',(t,changes,options,userId)=>{
    if(!isElementalDispersed(t.actor)||options?.d616GroupForced||options?.d616VehicleSync||
      !['x','y','elevation'].some(k=>Object.hasOwn(changes,k)&&Number(changes[k])!==Number(t[k])))return;
    const user=game.users?.get?.(userId)??(game.user?.id===userId?game.user:null);
    if(user?.isGM)return;
    if(userId===game.user?.id)globalThis.ui?.notifications?.warn?.('Forma Elemental dispersa: recupere ao menos 1 Health para se mover.');
    return false;
  });
  sweep();
}
