/** Lotes 43–44 — free, player-initiated follow-ups for four official powers.
 * The legacy lot43* flags/API intentionally remain compatible.
 * A separate GM-confirmed receipt unlocks one ordinary Item.roll per hit roll.
 * The native power roller still controls Edge/Trouble, modifiers, preflight,
 * damage, weapon effects and all existing custom/native automations.
 */
import {automationEnabled} from './automation-settings.mjs';
import {rollSignature} from './multi-target-combat.mjs';

const S='multiverse-d616';
const ANCHOR='lot43Attack', READY='lot43BonusReady', USED='lot43BonusUsed';
export const LOT43_POWERS=Object.freeze({
  'Chain Strikes':Object.freeze({set:'Martial Arts',maxTargets:1}),
  'Fast Attacks':Object.freeze({set:'Melee Weapons',maxTargets:2}),
  'Weapons Blazing':Object.freeze({set:'Ranged Weapons',maxTargets:2}),
  'Slow-Motion Shoot-Dodge':Object.freeze({set:'Ranged Weapons',maxTargets:2})
});
const FANTASTIC=new Set(['ACERTO FANTÁSTICO','SUCESSO FANTÁSTICO']);
const flag=(m,k)=>m?.getFlag?.(S,k)??m?.flags?.[S]?.[k];
const list=c=>Array.from(c?.contents??c?.values?.()??c??[]);
const ids=targets=>list(targets).map(t=>typeof t==='string'?t:t?.uuid);
const getGame=()=>globalThis.game;
const active=new WeakMap(), pending=new Set(), pendingGrants=new Set();
const owns=(actor,user)=>!!(user?.isGM||actor?.testUserPermission?.(user,'OWNER'));
function ok(){return {ok:true};}
function denied(reason){return {ok:false,reason};}
export function lot43Rule(item){
  const rule=Object.hasOwn(LOT43_POWERS,item?.name)?LOT43_POWERS[item.name]:null;
  return item?.type==='power'&&item.system?.powerSet===rule?.set?rule:null;
}
export function lot43TargetsValid(item,targets,{bonus=false}={}){
  const rule=lot43Rule(item), refs=ids(targets);
  return !!rule&&refs.length>=1&&refs.length<=(bonus?1:rule.maxTargets)&&
    refs.every(ref=>typeof ref==='string'&&ref.length>0)&&new Set(refs).size===refs.length;
}
function turn(combat){
  if(!combat?.started||!combat.id||combat.round==null||combat.turn==null||!combat.combatant?.id)return null;
  const time=flag(combat,'timeOutPhase');
  return {combatId:combat.id,round:Number(combat.round),turn:Number(combat.turn),combatantId:combat.combatant.id,
    phase:flag(combat,'bonusRound')?.active?'bonus':time?`time-out:${time.remaining??''}:${time.participantIndex??''}`:'regular'};
}
function sameTurn(anchor,combat){
  const at=turn(combat);
  return !!at&&['combatId','round','turn','combatantId','phase'].every(k=>anchor?.[k]===at[k]);
}
function exactActor(actor,combatant){
  const current=combatant?.actor??combatant?.token?.actor;
  return !!actor&&!!current&&(actor.uuid?actor.uuid===current.uuid:actor.id===current.id);
}
function sameSpeaker(speaker,anchor){
  return !!speaker?.scene&&speaker.scene===anchor?.sceneId&&speaker.token===anchor?.tokenId&&
    (!speaker.actor||speaker.actor===anchor.actorId);
}
function sceneToken(scene,ref){
  const prefix='Scene.'+scene?.id+'.Token.';
  return !!scene&&typeof ref==='string'&&ref.startsWith(prefix)?scene.tokens?.get?.(ref.slice(prefix.length)):null;
}
function resolveSource(source,game=getGame()){
  const scene=game?.scenes?.get?.(source?.speaker?.scene);
  const token=scene?.tokens?.get?.(source?.speaker?.token);
  const actor=token?.actor;
  const item=actor?.items?.get?.(flag(source,'itemId'));
  return {scene,token,actor,item};
}
/** No change to initial attack targeting or costs. Only legal target sets
 * acquire the optional follow-up context. Anchor to the exact combat token. */
export function lot43OriginalContext(item,targets,speaker,combat=getGame()?.combat,{bonus=false,parentId=null}={}){
  const at=turn(combat),c=combat?.combatant;
  if(!lot43Rule(item)||!at||!exactActor(item.actor,c)||!speaker?.scene||!speaker.token||
      c.tokenId!==speaker.token||!lot43TargetsValid(item,targets,{bonus})||
      !automationEnabled('extraAttacks',undefined,item.name))return null;
  if(c.sceneId&&c.sceneId!==speaker.scene)return null;
  return {version:1,...at,power:item.name,powerSet:item.system.powerSet,itemId:item.id,
    actorId:item.actor.id,sceneId:speaker.scene,tokenId:speaker.token,
    targets:ids(targets),parentId:bonus?parentId:null};
}
function receiptMatches(source,ready){
  const publicReceipt=flag(source,'combatChatResolution');
  return ready?.version===1&&ready.confirmed===true&&ready.rollSignature===rollSignature(source?.rolls?.[0])&&
    publicReceipt?.signature===ready.rollSignature&&['full','half'].includes(publicReceipt.action)&&
    publicReceipt.targets?.some(t=>FANTASTIC.has(t.label));
}
export function lot43Confirmed({source,damageMessage,action,results}={}){
  const anchor=flag(source,ANCHOR),snap=flag(damageMessage,'damageApplication');
  const signature=rollSignature(source?.rolls?.[0]);
  const receipt=flag(source,'combatChatResolution');
  const confirmed=flag(damageMessage,'mmdrResolved');
  if(!anchor||anchor.version!==1||!['full','half'].includes(action)||confirmed?.action!==action||
      !signature||snap?.sourceMessageId!==source?.id||snap?.rollSignature!==signature||
      receipt?.signature!==signature||receipt?.action!==action)return false;
  const valid=new Set(list(receipt.targets).filter(t=>FANTASTIC.has(t.label)).map(t=>t.targetUuid));
  // DR reducing a confirmed, nonblocked hit to 0 does not undo its Fantastic.
  // Canceled/intercepted attacks, healing, misses and non-Fantastic peers do not grant.
  const hitIds=new Set(list(snap.entries).filter(e=>e.hit===true&&e.fantastic===true&&
    anchor.targets?.includes(e.targetUuid)&&valid.has(e.targetUuid)).map(e=>e.targetUuid));
  return list(results).some(r=>hitIds.has(r.targetUuid)&&!r.heal&&!r.blocked);
}
function ownerCanUseSource(source,actor,game){
  const user=game?.user;
  if(!owns(actor,user)||source?.visible===false||source?.isContentVisible!==true)return false;
  const authorId=source.author?.id??(typeof source.author==='string'?source.author:null)??source.user?.id??source.user;
  const author=game.users?.get?.(authorId)??(typeof source.author==='object'?source.author:null);
  if(authorId===user?.id)return true;
  // One responsible client per receipt. Connected original roller uses it;
  // primary GM handles NPCs and attacks of disconnected users.
  const activeAuthor=game.users?.get?.(author?.id)??author;
  if(activeAuthor?.active)return false;
  const gm=game.users?.activeGM??game.users?.find?.(u=>u.active&&u.isGM);
  return !!user?.isGM&&(!gm||gm.id===user.id);
}
export function lot43Eligibility(source,{game=getGame(),item=null,claimId=null}={}){
  const info=resolveSource(source,game),power=info.item,anchor=flag(source,ANCHOR),ready=flag(source,READY);
  if(!source?.id||!lot43Rule(power)||!anchor||anchor.version!==1||
      anchor.power!==power.name||anchor.powerSet!==power.system.powerSet||anchor.itemId!==power.id||
      anchor.actorId!==info.actor?.id||!sameSpeaker(source.speaker,anchor)||
      (item&&item!==power))return denied('O poder ou o ataque original não está disponível.');
  if(!automationEnabled('extraAttacks',game?.settings,power.name))return denied('Ataques adicionais desativados pelo Mestre.');
  if(!ownerCanUseSource(source,info.actor,game))return denied('Sem permissão para utilizar este ataque adicional.');
  if(!sameTurn(anchor,game?.combat)||!exactActor(info.actor,game.combat.combatant)||
      game.combat.combatant.tokenId!==info.token.id)return denied('Ataque adicional disponível somente no mesmo turno.');
  if(!receiptMatches(source,ready))return denied('O ataque Fantástico precisa ser confirmado pelo Mestre.');
  const used=flag(source,USED);
  if(used&&(!claimId||used.claimId!==claimId))return denied('Este ataque adicional já foi utilizado.');
  return {...ok(),...info,anchor,ready};
}
export function lot43Visibility(source){
  const whisper=list(source?.whisper).map(w=>typeof w==='string'?w:w?.id).filter(Boolean);
  const blind=source?.blind===true;
  return {mode:blind?'blind':whisper.length?'gm':'public',data:{whisper,blind}};
}
export async function confirmLot43BonusDamage(damageMessage,action,results,{game=getGame(),create=data=>globalThis.ChatMessage.create(data)}={}){
  if(!game?.user?.isGM)return false;
  const source=game.messages?.get?.(flag(damageMessage,'sourceMessageId'));
  const anchor=flag(source,ANCHOR),{item,actor,token}=resolveSource(source,game);
  if(!lot43Rule(item)||!anchor||anchor.itemId!==item.id||anchor.power!==item.name||
      anchor.powerSet!==item.system.powerSet||!sameSpeaker(source.speaker,anchor)||
      !automationEnabled('extraAttacks',game.settings,item.name)||!sameTurn(anchor,game.combat)||
      !exactActor(actor,game.combat?.combatant)||game.combat?.combatant?.tokenId!==token?.id||
      flag(source,READY)||flag(source,USED)||!lot43Confirmed({source,damageMessage,action,results})||
      pendingGrants.has(source.id))return false;
  pendingGrants.add(source.id);
  const receipt={version:1,confirmed:true,damageMessageId:damageMessage.id,rollSignature:rollSignature(source.rolls[0])};
  try{
    await source.setFlag(S,READY,receipt);
    try{
      const card=await create({speaker:source.speaker,...lot43Visibility(source).data,
        content:`<div class="m616-followup-card"><b>${item.name} — ataque adicional disponível!</b><p>Escolha um alvo e role novamente o poder, sem nova Ação Padrão ou Focus. Outro acerto Fantástico confirmado libera mais um ataque.</p></div>`,
        flags:{[S]:{lot43BonusCard:{sourceMessageId:source.id,damageMessageId:damageMessage.id,rollSignature:receipt.rollSignature}}}});
      if(!card?.id)throw Error('Não foi possível publicar o cartão de ataque adicional.');
    }catch(error){await source.unsetFlag(S,READY);throw error;}
    return true;
  }finally{pendingGrants.delete(source.id);}
}
function validateTarget(ctx,check,targets,game){
  if(!lot43TargetsValid(ctx.item,targets,{bonus:true}))return denied('Selecione exatamente um alvo para o ataque adicional.');
  const token=sceneToken(check.scene,ids(targets)[0]);
  if(!token?.actor||token.id===check.token.id||(!game.user.isGM&&token.hidden)||
      globalThis.canvas?.scene?.id!==check.scene.id)return denied('Escolha um alvo disponível na cena do ataque original.');
  return {...ok(),targetUuid:token.uuid};
}
/** Capability exists only during one authorized button action; arbitrary
 * item.roll options cannot bypass payment. Claim after targeting/preflight,
 * then verify the identical target and live receipt just before publication. */
export function lot43Invocation(item,capability){
  const ctx=capability&&active.get(capability);
  if(!ctx||ctx.item!==item||ctx.claimed||ctx.published)return null;
  const live=lot43Eligibility(ctx.source,{item,game:ctx.game});
  return live.ok?ctx:null;
}
export async function claimLot43Bonus(ctx,targets){
  if(!ctx||!active.has(ctx.capability)||ctx.claimed)return denied('Ataque adicional inválido.');
  const game=ctx.game;
  const check=lot43Eligibility(ctx.source,{item:ctx.item,game});
  if(!check.ok)return check;
  const target=validateTarget(ctx,check,targets,game);
  if(!target.ok)return target;
  ctx.targetUuid=target.targetUuid;
  ctx.claimed=true;
  await ctx.source.setFlag(S,USED,{claimId:ctx.claimId,targetUuid:target.targetUuid});
  return ok();
}
export function validateLot43BonusRoll(ctx,targets){
  if(!ctx||!active.has(ctx.capability)||!ctx.claimed||ctx.published||
      flag(ctx.source,USED)?.claimId!==ctx.claimId)return denied('O ataque adicional não foi reservado.');
  const check=lot43Eligibility(ctx.source,{item:ctx.item,game:ctx.game,claimId:ctx.claimId});
  if(!check.ok)return check;
  const target=validateTarget(ctx,check,targets,ctx.game);
  if(!target.ok)return target;
  return target.targetUuid===ctx.targetUuid?ok():denied('O alvo mudou após a confirmação. Selecione novamente.');
}
export function markLot43BonusPublished(ctx,message){
  if(ctx?.claimed&&message?.id)ctx.published=message;
}
export async function useLot43Bonus(source,{game=getGame()}={}){
  const check=lot43Eligibility(source,{game});
  if(!check.ok)throw Error(check.reason);
  if(pending.has(source.id))return null;
  pending.add(source.id);
  const capability={},ctx={capability,source,item:check.item,game,claimed:false,published:null,
    claimId:globalThis.foundry?.utils?.randomID?.()??`${game.user.id}:${Date.now()}:${Math.random()}`};
  active.set(capability,ctx);
  try{
    await check.item.roll({lot43Bonus:capability});
    return ctx.published;
  }finally{
    try{
      // If a native roll failed after publication, never restore the credit.
      const created=ctx.published||list(game.messages).some(m=>flag(m,'lot43BonusParent')?.claimId===ctx.claimId);
      if(ctx.claimed&&!created&&flag(source,USED)?.claimId===ctx.claimId)await source.unsetFlag(S,USED);
    }finally{active.delete(capability);pending.delete(source.id);}
  }
}
export function installLot43Hooks(){
  Hooks.on('renderChatMessageHTML',(message,html)=>{
    if(!(html instanceof HTMLElement)||message.isContentVisible!==true)return;
    const grant=flag(message,'lot43BonusCard');
    if(!grant)return;
    const source=game.messages?.get?.(grant.sourceMessageId);
    const eligible=lot43Eligibility(source);
    if(!eligible.ok||eligible.ready.damageMessageId!==grant.damageMessageId||
        eligible.ready.rollSignature!==grant.rollSignature||html.querySelector('.m616-lot43-bonus'))return;
    const button=document.createElement('button');
    button.type='button';button.className='m616-lot43-bonus';
    button.dataset.messageId=source.id;button.textContent=`↪ ${eligible.item.name}: ataque adicional (grátis)`;
    (html.querySelector('.message-content')??html).appendChild(button);
  });
  document.addEventListener('click',async event=>{
    const b=event.target?.closest?.('.m616-lot43-bonus');
    if(!b)return;
    event.preventDefault();event.stopImmediatePropagation();b.disabled=true;
    try{const source=game.messages?.get?.(b.dataset.messageId);if(source){const result=await useLot43Bonus(source);if(result){b.remove();return;}}}
    catch(error){ui.notifications?.warn?.(error.message);}
    finally{const source=game.messages?.get?.(b.dataset.messageId);b.disabled=!lot43Eligibility(source).ok;}
  },true);
}
