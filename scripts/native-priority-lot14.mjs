/** Scoped counterattacks and one-shot physical damage mitigation. */
import {chooseD616Dialog,promptD616FocusExtra} from './dialog-v14.mjs';
import {focusAvailable,focusSpendLimit,validateFocusSpend} from './focus-cost.mjs';
import {reactionCombatant} from './native-power-spider-defenses.mjs';
import {casterTokenForItem,tokenGapInSpaces} from './combat-preflight.mjs';
import {getMarvelOutcome} from './power-conditions.mjs';
import {rollSignature} from './multi-target-combat.mjs';
import {resolvePowerRoll} from './power-rolls.mjs';
import {lot13Position} from './native-priority-lot13.mjs';
const S='multiverse-d616';
const list=x=>Array.from(x?.contents??x?.values?.()??x??[]);
const flag=(m,k)=>m?.getFlag?.(S,k)??m?.flags?.[S]?.[k];
const match=(i,n,s)=>i?.type==='power'&&i.name===n&&i.system?.powerSet===s;
export const isLot14Counter=i=>match(i,'Riposte','Melee Weapons')||match(i,'Point-Blank Parry','Ranged Weapons');
export const isLot14Brace=i=>match(i,'Brace for Impact','Martial Arts')||match(i,'Brace for Impact','Shield Bearer');
const uuid=(s,t)=>`Scene.${s.id}.Token.${t.id}`;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function inspectLot14Source(item,source,scene,caster,{position=lot13Position(),messages=globalThis.game?.messages,requestId=null}={}){
 if(!position||!scene?.id||!caster?.actor||source?.visible===false||!source?.rolls?.[0]||source.speaker?.scene!==scene.id||flag(source,'nativeLot13Position')!==position||flag(source,'powerCheck')||flag(source,'nativeCatchBulletsCanceled')||flag(source,'nativeLot13Intercepted'))return null;
 const attacker=scene.tokens?.get?.(source.speaker?.token),refs=list(flag(source,'targets'));
 if(!attacker?.actor||attacker.id===caster.id||refs.length!==1||(refs[0]?.uuid??refs[0])!==uuid(scene,caster))return null;
 const attack=attacker.actor.items?.get?.(flag(source,'itemId'))??(flag(source,'nativeLot13BasicAttack')?{type:'weapon',system:{attackKind:'close',attackTarget:'mle'}}:null);
 if(!attack||(attack.type!=='weapon'&&!resolvePowerRoll(attack).attack))return null;
 // Brace and counterattacks do not reuse the incoming damage formula.
 // A verified hit/miss is sufficient; no DM snapshot is required.
 const key=flag(source,'attackTarget')??resolvePowerRoll(attack).attackTarget??flag(source,'ability');
 const defense=Number(caster.actor.system?.abilities?.[key]?.defense),outcome=getMarvelOutcome(source.rolls[0],defense,{message:source,targetActor:caster.actor});
 if(!outcome)return null;
 const resolution=flag(source,'combatChatResolution');
 if(flag(source,'conditionEdges')?.ambiguousTargets)return null;
 const resolvedDamage=list(messages).some(m=>flag(m,'sourceMessageId')===source.id&&flag(m,'mmdrResolved'));
 if(isLot14Brace(item)){
  if(!outcome.success||resolution||resolvedDamage||flag(source,'nativeLot14Brace')||flag(source,'damageType')==='focus')return null;
 }else if(isLot14Counter(item)){
  const settled=resolution?.targets?.find(t=>t.targetUuid===uuid(scene,caster));
  if(resolution?(!settled||!/(ERROU|FALHA)/i.test(settled.label)||Number(settled.damage)!==0):outcome.success!==false)return null;
  if(item.name==='Riposte'&&!['close','melee'].includes(String(attack.system?.attackKind??'').toLowerCase()))return null;
  const gap=tokenGapInSpaces(caster,attacker,Number(scene.grid?.size));
  if(gap==null||gap>(item.name==='Riposte'?Number(caster.actor.system?.reach??1):2))return null;
  if(list(messages).some(m=>m.id!==requestId&&flag(m,'nativeLot14Counter')?.sourceId===source.id&&flag(m,'nativeLot14Counter')?.casterId===caster.id))return null;
 }else return null;
 return {attacker,attack,source};
}
export async function selectLot14Source(item){
 const scene=globalThis.canvas?.scene,caster=casterTokenForItem(item.actor,scene,globalThis.canvas?.tokens?.placeables??[]);
 if(!scene||!caster)throw Error('Selecione o token do personagem.');
 const eligible=list(game.messages).reverse().filter(m=>inspectLot14Source(item,m,scene,caster)).slice(0,5);
 if(!eligible.length)throw Error(`${item.name}: nenhum ataque elegível neste turno.`);
 const id=await chooseD616Dialog({title:`${item.name} — ataque original`,content:'<p>Escolha o ataque original e confirme o gatilho com o Mestre.</p>',buttons:[...eligible.map((m,i)=>({action:`a${i}`,label:`${scene.tokens.get(m.speaker.token)?.name??'Atacante'} — ${m.rolls[0].total}`,value:m.id})),{action:'cancel',label:'Cancelar',value:null}]});
 if(!id)return null;
 const source=game.messages.get(id),valid=inspectLot14Source(item,source,scene,caster);
 if(!valid)throw Error('O ataque mudou. Selecione novamente.');
 let weaponId=null;
 if(isLot14Counter(item)){
  const ability=item.name==='Riposte'?'mle':'agl';
  const weapons=list(caster.actor.items).filter(w=>w.type==='weapon'&&w.system?.equipped&&resolvePowerRoll(w).ability===ability&&(!w.system?.attackKind|| (ability==='mle'?['close','melee']:['ranged','range']).includes(String(w.system.attackKind).toLowerCase())));
  if(weapons.length){weaponId=await chooseD616Dialog({title:`${item.name} — arma utilizada`,content:'<p>Escolha a arma equipada do contra-ataque. O efeito especial da arma, quando aplicável, fica com o Mestre.</p>',buttons:[...weapons.map((w,i)=>({action:`w${i}`,label:w.name,value:w.id})),{action:'none',label:'Sem bônus de arma',value:'none'},{action:'cancel',label:'Cancelar',value:null}]});if(!weaponId)return null;if(weaponId==='none')weaponId=null;}
 }
 return {version:1,weaponId,sceneId:scene.id,casterId:caster.id,itemId:item.id,sourceId:id,signature:rollSignature(source.rolls[0]),position:lot13Position(),attackerId:valid.attacker.id,targetUuid:uuid(scene,caster)};
}
export function braceReduction(source,entry,damage){
 const mark=flag(source,'nativeLot14Brace');
 if(!mark||mark.targetUuid!==entry?.targetUuid||entry.category!=='health'||mark.signature!==rollSignature(source?.rolls?.[0]))return 0;
 return Math.min(Math.max(0,Number(damage)||0),Math.max(0,Number(mark.amount)||0));
}
const locks=new Set();
export async function confirmLot14Brace(message){
 if(!game.user?.isGM||(game.users?.activeGM&&game.users.activeGM.id!==game.user.id)||flag(message,'nativeLot14BraceResolved'))return false;
 const ctx=flag(message,'nativeLot14BraceRequest');if(!ctx||locks.has(ctx.sourceId))return false;
 locks.add(ctx.sourceId);
 try{
  const scene=game.scenes?.get?.(ctx.sceneId),caster=scene?.tokens?.get?.(ctx.casterId),item=caster?.actor?.items?.get?.(ctx.itemId),source=game.messages?.get?.(ctx.sourceId);
  if(ctx.version!==1||!isLot14Brace(item)||message.speaker?.scene!==scene?.id||message.speaker?.token!==caster?.id||ctx.position!==lot13Position()||ctx.targetUuid!==uuid(scene,caster)||!inspectLot14Source(item,source,scene,caster)||ctx.signature!==rollSignature(source.rolls[0]))throw Error('Ataque original alterado, resolvido ou inválido.');
  if(message.author&&!message.author.isGM&&!caster.actor.testUserPermission?.(message.author,'OWNER'))throw Error('Autor sem permissão.');
  const amount=Number(ctx.amount),cap=5*Number(caster.actor.system?.attributes?.rank?.value??1);
  if(!Number.isSafeInteger(amount)||amount<5||amount>cap)throw Error('Focus inválido.');
  await source.setFlag(S,'nativeLot14Brace',{targetUuid:ctx.targetUuid,signature:ctx.signature,amount,requestId:message.id});
  await message.setFlag(S,'nativeLot14BraceResolved',true);
  await ChatMessage.create({speaker:message.speaker,content:`<p><b>Brace for Impact:</b> até ${amount} Health ignorados no ataque original (${esc(caster.name??caster.actor.name)}). Mestre: confirme DANO normalmente.</p>`});
  return true;
 }finally{locks.delete(ctx.sourceId);}
}
export function registerNativePriorityLot14Hooks(hooks=globalThis.Hooks){hooks?.on?.('renderChatMessageHTML',(message,html)=>{
 renderRetroBraceButton(message,html);
 if(!game.user?.isGM||!flag(message,'nativeLot14BraceRequest')||flag(message,'nativeLot14BraceResolved'))return;
 const c=html?.querySelector?.('.message-content');if(!c||c.querySelector('.m616-lot14-confirm'))return;
 const b=document.createElement('button');b.type='button';b.className='m616-lot14-confirm m616-gm-confirm';b.textContent='Confirmar Brace for Impact (Mestre)';
 b.addEventListener('click',async()=>{b.disabled=true;try{if(await chooseD616Dialog({title:'Brace for Impact',content:'<p>Confirme que o ataque original causa dano físico de Health, antes de aplicar o dano.</p>',buttons:[{action:'yes',label:'Confirmar',value:true},{action:'cancel',label:'Cancelar',value:false}]}))await confirmLot14Brace(message);}catch(e){ui.notifications?.warn?.(String(e?.message??e));}finally{b.disabled=!!flag(message,'nativeLot14BraceResolved');}});c.append(b);
});}

export function validLot14Counter(message,{scene=globalThis.game?.scenes?.get?.(message?.speaker?.scene),messages=globalThis.game?.messages,position=lot13Position()}={}){
 const ctx=flag(message,'nativeLot14Counter');if(!ctx)return true;
 const caster=scene?.tokens?.get?.(ctx.casterId),item=caster?.actor?.items?.get?.(ctx.itemId),source=messages?.get?.(ctx.sourceId);
 if(!isLot14Counter(item)||ctx.version!==1||ctx.sceneId!==scene?.id||message.speaker?.token!==caster?.id||ctx.signature!==rollSignature(source?.rolls?.[0]))return false;
 const valid=inspectLot14Source(item,source,scene,caster,{position:ctx.position,messages,requestId:message.id});
 const refs=list(flag(message,'targets'));
 return !!valid&&valid.attacker.id===ctx.attackerId&&refs.length===1&&(refs[0]?.uuid??refs[0])===uuid(scene,valid.attacker);
}


// v241: confirmed damage is the trigger. Public GM announcements expose only
// target and damage; the authoritative before/after values stay on the GM card.
export function retroBraceChoices(item,scene,caster,{messages=globalThis.game?.messages,position=lot13Position()}={}){
 if(!position||!isLot14Brace(item)||!scene||!caster)return [];
 const targetUuid=uuid(scene,caster);
 return list(messages).filter(m=>m.visible!==false&&m.author?.isGM!==false&&flag(m,'nativeBraceReceipt')?.position===position&&flag(m,'nativeBraceReceipt')?.targets?.some(t=>t.targetUuid===targetUuid&&Number(t.damage)>0))
  .reverse().filter(m=>!list(messages).some(r=>flag(r,'nativeRetroBraceDone')?.announcementId===m.id&&flag(r,'nativeRetroBraceDone')?.targetUuid===targetUuid));
}
export async function requestRetroactiveBrace(item){
 const scene=globalThis.canvas?.scene,caster=casterTokenForItem(item.actor,scene,globalThis.canvas?.tokens?.placeables??[]);
 const choices=retroBraceChoices(item,scene,caster);
 if(!choices.length)return undefined; // preserve the pre-damage workflow
 const id=await chooseD616Dialog({title:'Brace for Impact — dano recebido',content:'<p>Escolha o dano físico já confirmado pelo Mestre.</p>',buttons:[...choices.slice(0,5).map((m,i)=>({action:`d${i}`,label:`${flag(m,'nativeBraceReceipt').targets.find(t=>t.targetUuid===uuid(scene,caster)).damage} Health — dano ${i+1}`,value:m.id})),{action:'cancel',label:'Cancelar',value:null}]});
 if(!id)return false;
 const tracker=game.multiverseD616?.turnTracker,combatant=reactionCombatant(caster.actor,game.combat),state=combatant&&tracker?.getState?.(combatant);
 if(!state||!(Number(state.reactionUsed)<Number(state.reactionMax)))throw Error('Brace for Impact exige uma Reação disponível.');
 const cap=Math.min(focusAvailable(caster.actor),focusSpendLimit(caster.actor));
 if(cap<5)throw Error('Focus insuficiente para Brace for Impact.');
 const amount=await promptD616FocusExtra({title:'Brace for Impact — ignorar dano',min:5,maxTotal:cap,available:focusAvailable(caster.actor),maxSpend:focusSpendLimit(caster.actor),scalingHelp:'1 Focus ignora 1 Health de dano físico do card escolhido.'});
 if(amount==null)return false;
 const request={version:1,announcementId:id,sceneId:scene.id,casterId:caster.id,itemId:item.id,targetUuid:uuid(scene,caster),position:lot13Position(),amount};
 await ChatMessage.create({speaker:{...ChatMessage.getSpeaker({actor:caster.actor}),scene:scene.id,token:caster.id},content:`<p><b>Brace for Impact:</b> pedido de Reação após dano; ${amount} Focus. Mestre: confirme o dano físico. Nenhum recurso será gasto antes da confirmação.</p>`,flags:{[S]:{nativeRetroBraceRequest:request}}});
 return true;
}
export function braceHealthRefund(candidate,amount){
 const before=Number(candidate.healthBefore),after=Number(candidate.healthAfter),damage=Number(candidate.damage);
 if(![before,after,damage,amount].every(Number.isFinite)||before<after||damage<=0||amount<0)return 0;
 return Math.max(0,Math.min(before-after,Math.max(0,before-Math.max(0,damage-amount))-after));
}
export async function confirmRetroactiveBrace(message){
 if(!game.user?.isGM||(game.users?.activeGM&&game.users.activeGM.id!==game.user.id)||flag(message,'nativeRetroBraceDone'))return false;
 const ctx=flag(message,'nativeRetroBraceRequest'),announcement=game.messages?.get?.(ctx?.announcementId),ref=flag(announcement,'nativeBraceReceipt');
 if(!ctx||!ref||!announcement.author?.isGM||ctx.version!==1||ctx.position!==lot13Position()||ref.position!==ctx.position)throw Error('Recibo inválido ou turno encerrado.');
 const scene=game.scenes?.get?.(ctx.sceneId),caster=scene?.tokens?.get?.(ctx.casterId),actor=caster?.actor,item=actor?.items?.get?.(ctx.itemId);
 if(!actor||!isLot14Brace(item)||ctx.targetUuid!==uuid(scene,caster)||message.speaker?.scene!==scene.id||message.speaker?.token!==caster.id||!message.author||(!message.author.isGM&&!actor.testUserPermission?.(message.author,'OWNER')))throw Error('Origem ou permissão inválida.');
 const damageCard=game.messages?.get?.(ref.damageMessageId),receipt=flag(damageCard,'mmdrResolved'),candidate=receipt?.braceCandidates?.find(c=>c.targetUuid===ctx.targetUuid&&c.actorUuid===actor.uuid&&c.position===ctx.position);
 if(!candidate||!ref.targets?.some(t=>t.targetUuid===ctx.targetUuid))throw Error('Dano de Health confirmado não encontrado.');
 const key=`brace:${damageCard.id}:${ctx.targetUuid}`;if(locks.has(key))return false;locks.add(key);
 try{
  const applied=flag(damageCard,'nativeRetroBraceApplied')??[];
  if(applied.some(a=>a.targetUuid===ctx.targetUuid)||flag(damageCard,'mmdrReinforcementApplied')?.some(a=>a.targetUuid===ctx.targetUuid))throw Error('O dano já foi corrigido por uma Reação.');
  const health=Number(actor.system?.health?.value),focus=focusAvailable(actor),amount=Number(ctx.amount),validation=validateFocusSpend(actor,amount);
  if(!validation.ok||amount<5)throw Error(validation.reason??'Gasto mínimo de 5 Focus.');
  if(health!==candidate.healthAfter||list(game.messages).some(m=>m.id!==damageCard.id&&Number(flag(m,'mmdrResolved')?.at)>Number(receipt.at)&&flag(m,'mmdrResolved')?.braceCandidates?.some(c=>c.actorUuid===actor.uuid)))throw Error('Health mudou desde o ataque; Mestre deve revisar manualmente.');
  const tracker=game.multiverseD616?.turnTracker,combatant=list(game.combat?.combatants).find(c=>c.tokenId===caster.id&&(!c.sceneId||c.sceneId===scene.id))??reactionCombatant(actor,game.combat),state=combatant&&tracker?.getState?.(combatant);
  if(!state||!tracker?.consumeReaction||!(Number(state.reactionUsed)<Number(state.reactionMax)))throw Error('Não há Reação disponível.');
  const refund=Math.min(braceHealthRefund(candidate,amount),Math.max(0,Number(actor.system.health.max)-health));
  let spent=false,updated=false,marked=false;
  try{
   spent=(await tracker.consumeReaction(combatant,{receipt:true}));if(!spent)throw Error('Reação não autorizada.');
   if(Number(actor.system.health.value)!==health||focusAvailable(actor)!==focus)throw Error('Recursos mudaram; tente novamente.');
   await actor.update({'system.health.value':health+refund,'system.focus.value':focus-amount});updated=true;
   await damageCard.setFlag(S,'nativeRetroBraceApplied',[...applied,{targetUuid:ctx.targetUuid,amount,refund,requestId:message.id}]);marked=true;
   await message.setFlag(S,'nativeRetroBraceDone',{announcementId:announcement.id,targetUuid:ctx.targetUuid,amount,refund});
  }catch(error){if(marked)await damageCard.setFlag(S,'nativeRetroBraceApplied',applied).catch(()=>{});if(updated)await actor.update({'system.health.value':health,'system.focus.value':focus}).catch(()=>{});if(spent)await tracker.refundReaction?.(combatant,spent);throw error;}
  try{await ChatMessage.create({speaker:message.speaker,content:`<p><b>Brace for Impact:</b> ${esc(caster.name)} recuperou ${refund} Health; gastou ${amount} Focus e 1 Reação. Dano original: ${candidate.damage}; dano ignorado: ${Math.min(candidate.damage,amount)}.</p>`});}catch(e){console.warn('[D616] Brace aplicado; erro no chat',e);}
  return true;
 }finally{locks.delete(key);}
}
function renderRetroBraceButton(message,html){
 if(!game.user?.isGM||!flag(message,'nativeRetroBraceRequest')||flag(message,'nativeRetroBraceDone'))return;
 const c=html?.querySelector?.('.message-content');if(!c||c.querySelector('.m616-retro-brace'))return;
 const b=document.createElement('button');b.type='button';b.className='m616-retro-brace m616-gm-confirm';b.textContent='Confirmar Brace for Impact (Mestre)';
 b.addEventListener('click',async()=>{b.disabled=true;try{if(await chooseD616Dialog({title:'Brace for Impact',content:'<p>Confirme que o dano de Health recebido foi físico e que a Reação corresponde a esse ataque.</p>',buttons:[{action:'yes',label:'Confirmar',value:true},{action:'cancel',label:'Cancelar',value:false}]}))await confirmRetroactiveBrace(message);}catch(e){ui.notifications?.warn?.(String(e?.message??e));}finally{b.disabled=!!flag(message,'nativeRetroBraceDone');}});c.append(b);
}
