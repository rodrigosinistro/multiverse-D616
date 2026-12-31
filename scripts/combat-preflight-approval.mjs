import {validatePowerTargets} from './power-target-rules.mjs';
import {holdAttackRule,inspectHoldAttack} from './linked-attack-rules.mjs';
import {findUsableAttachedPower} from './item-attached-powers.mjs';
import {automationEnabled} from './automation-settings.mjs';
import {telekineticOriginLive} from './hold-provenance.mjs';
import {chooseD616Dialog} from './dialog-v14.mjs';
/** Request/decision bridge: GM receives private preflight details before any roll or spend. */
const S='multiverse-d616',REQ='combatRangeRequest',DONE='combatRangeDecision';
const pending=new Map(),resolving=new Set(),holdApprovals=new Map();
const flag=(m,k)=>m?.getFlag?.(S,k)??m?.flags?.[S]?.[k];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const turn=()=>{const c=globalThis.game?.combat;return c?.started?`${c.id}:${c.round}:${c.turn}:${c.combatant?.id??''}`:null;};
const nonce=()=>globalThis.foundry?.utils?.randomID?.()??`${Date.now()}-${Math.random()}`;
const tokenState=t=>[t.id,t.x,t.y,t.width,t.height,t.elevation??0,t.actor?.uuid??null];
export function rangeSnapshot(scene,source,targets,item){return JSON.stringify([scene.id,turn(),item.id,tokenState(source),targets.map(tokenState).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);}
function primaryGM(){return game.user?.isGM&&(!game.users?.activeGM||game.users.activeGM.id===game.user.id);}
export async function requestRangeApproval({item,scene,source,targets,timeout=120000,purpose=null}){
 const gm=game.users?.activeGM;if(!gm||!game.user?.id||!item?.id){globalThis.ui?.notifications?.info?.('É necessário um Mestre conectado para autorizar esta ação.');return false;}
 const key=item.actor.uuid??item.actor.id;if(pending.has(key))return false;
 const now=Date.now(),requestNonce=nonce();
 const req={sceneId:scene.id,sourceId:source.id,itemId:item.id,targets:targets.map(t=>t.id),snapshot:rangeSnapshot(scene,source,targets,item),nonce:requestNonce,expires:now+timeout,...(purpose==='hold'?{purpose}:{} )};
 let finish,mid,timer;const result=new Promise(resolve=>{finish=resolve;});
 const entry={req,gmId:gm.id,resolve:finish};pending.set(key,entry);
 try{
  // Register before creating the card so a rapid GM response cannot be missed.
  timer=setTimeout(()=>finish(false),timeout);
  const m=await ChatMessage.create({speaker:{scene:scene.id,token:source.id,actor:item.actor.id,alias:item.actor.name},whisper:[gm.id,game.user.id],content:`<p><b>${esc(item.name)}</b> — aguardando decisão do Mestre.</p>`,flags:{[S]:{[REQ]:req}}});
  mid=m?.id;entry.messageId=mid;
  globalThis.ui?.notifications?.info?.('Aguardando decisão do Mestre.');
  const ok=await result,valid=ok&&!!mid&&Date.now()<=req.expires&&rangeSnapshot(scene,source,targets,item)===req.snapshot;if(!valid)globalThis.ui?.notifications?.info?.('Ação não autorizada ou solicitação expirada. Nenhum recurso consumido.');return valid?(purpose==='hold'?{id:mid,nonce:req.nonce}:true):false;
 }finally{clearTimeout(timer);pending.delete(key);}
}
export function acceptRangeDecision(m,changes,userId){
 const req=flag(m,REQ),d=flag(m,DONE);if(!req||!d||d.nonce!==req.nonce||d.gmId!==userId||!game.users?.get?.(userId)?.isGM)return false;
 for(const entry of pending.values())if(entry.req.nonce===req.nonce&&entry.gmId===userId&&(!entry.messageId||entry.messageId===m.id)){entry.resolve(d.approved===true&&Date.now()<=entry.req.expires);return true;}
 return false;
}
export function resolveActualPower(a,id){
 const owned=a?.items?.get?.(id);
 if(owned)return owned;
 const attached=findUsableAttachedPower(a,id);
 return attached?{...attached,actor:a}:null;
}
function rememberHold(id,req,c,inspection,user){
 const now=Date.now();
 for(const [key,value] of holdApprovals)if(value.expires<now)holdApprovals.delete(key);
 holdApprovals.set(id,{nonce:req.nonce,expires:req.expires,userId:user.id,actorUuid:c.source.actor.uuid,
   sceneId:c.scene.id,sourceId:c.source.id,itemId:c.item.id,targetId:c.targets[0].id,
   snapshot:req.snapshot,signature:inspection.signature,origin:inspection.origin??null,
   tracked:!!game.combat?.started&&automationEnabled('turnActions'),spent:false});
 return {id,nonce:req.nonce};
}
function holdContext(c){
 if(!c||!holdAttackRule(c.item)||c.targets?.length!==1)return {ok:false,reason:'Escolha um único alvo.'};
 const t=c.targets[0],user=c.author??game.user;
 if(!user?.isGM&&(t.hidden||t.object?.visible===false||t.object?.isVisible===false))return {ok:false,reason:'Alvo indisponível.'};
 return inspectHoldAttack({item:c.item,source:c.source,target:t});
}
/** Before Focus, certify the exact hold. Only this GM-side in-memory grant,
 * not user-editable chat flags, authorizes the later Reaction consumption. */
export async function authorizeHoldUse({item,scene,source,targets,choose=chooseD616Dialog,request=requestRangeApproval}={}){
 if(!holdAttackRule(item)||!scene||!source||source.actor?.uuid!==item.actor?.uuid||targets?.length!==1||
   targets.some(t=>!t||t.parent?.id!==scene.id)||source.parent?.id!==scene.id)return false;
 const c={item,scene,source,targets,author:game.user},before=rangeSnapshot(scene,source,targets,item);
 if(!game.user?.isGM)return request({...c,purpose:'hold'});
 if(!primaryGM()){globalThis.ui?.notifications?.warn?.('O Mestre ativo deve autorizar o agarrão.');return false;}
 const p=holdContext(c);
 if(!p.ok){globalThis.ui?.notifications?.warn?.(p.reason);return false;}
 if(p.manual||p.lift){
  const yes=await choose({title:item.name+' — confirmar agarrão',width:470,defaultAction:'cancel',closeValue:false,
    content:`<p>Alvo: <strong>${esc(targets[0].name??targets[0].actor?.name)}</strong>.</p>${p.manual?'<p>Agarrado manual: confirme que foi este personagem que agarrou o alvo.</p>':''}${p.lift?'<p>Confirme que o personagem consegue levantar o alvo. Após a rolagem, escolha manualmente o espaço livre ao alcance, inclusive na falha.</p>':''}`,
    buttons:[{action:'approve',label:'Confirmar',value:true},{action:'cancel',label:'Cancelar',value:false}]});
  if(yes!==true)return false;
 }
 const fresh=holdContext(c);
 if(!fresh.ok||fresh.signature!==p.signature||rangeSnapshot(scene,source,targets,item)!==before)return false;
 const req={nonce:nonce(),expires:Date.now()+120000,snapshot:before};
 // Local GM approval is tied to the identical token and Actor as a player request.
 return rememberHold('local:'+req.nonce,req,c,p,game.user);
}
/** The GM serializes this inside the turn tracker BEFORE the debit. A
 * removed/disabled/replaced hold, changed token, expired approval or replay
 * cannot spend a Reaction. */
export function consumeHoldApproval(proof,{combatant,item,user}={}){
 if(!primaryGM()||!proof||typeof proof.id!=='string'||typeof proof.nonce!=='string')return false;
 const p=holdApprovals.get(proof.id);
 if(!p||p.spent||p.nonce!==proof.nonce||p.expires<Date.now()||p.userId!==user?.id||p.itemId!==item?.id)return false;
 const scene=game.scenes?.get?.(p.sceneId),source=scene?.tokens?.get?.(p.sourceId),target=scene?.tokens?.get?.(p.targetId);
 const cbToken=combatant?.token?.document??combatant?.token;
 if(!source||!target||source.actor?.uuid!==p.actorUuid||(combatant.actor??cbToken?.actor)?.uuid!==p.actorUuid||
    (combatant.tokenId??cbToken?.id)!==p.sourceId||(combatant.sceneId??cbToken?.parent?.id)!==p.sceneId)return false;
 const c={scene,source,item,targets:[target],author:user},inspection=holdContext(c);
 if(!inspection.ok||inspection.signature!==p.signature||rangeSnapshot(scene,source,[target],item)!==p.snapshot)return false;
 p.spent=true;
 // Retain a bounded receipt until the attack card can bind its resulting restraint.
 p.expires=Date.now()+120000;
 return true;
}
/** Claim the approved original hold for the actual attack card, before
 * damage is confirmed. Store only the original restraint's identity on the
 * card so escrow survives regular chat updates/GM reloads. */
export async function claimTelekineticBinding(m,item,source,target){
 if(!primaryGM()||holdAttackRule(item)?.kind!=='telekinetic'||!m?.id)return null;
 const recorded=flag(m,'nativeHoldBinding');
 if(recorded)return telekineticOriginLive(recorded,source,target)?recorded:null;
 const proof=flag(m,'holdApproval'),p=holdApprovals.get(proof?.id),uid=(m.author??m.user)?.id;
 if(!p||!p.origin||p.nonce!==proof.nonce||p.expires<Date.now()||p.tracked&&!p.spent||p.messageId&&p.messageId!==m.id||
    p.userId!==uid||p.itemId!==item.id||p.actorUuid!==source?.actor?.uuid||p.sourceId!==source?.id||
    p.sceneId!==source?.parent?.id||p.targetId!==target?.id||flag(m,'targets')?.length!==1||
    !telekineticOriginLive(p.origin,source,target))return null;
 p.messageId=m.id;
 await m.setFlag(S,'nativeHoldBinding',p.origin);
 return p.origin;
}
export function rangeRequestContext(m){
 const req=flag(m,REQ),scene=game.scenes?.get(req?.sceneId),source=scene?.tokens?.get(req?.sourceId),a=source?.actor,item=resolveActualPower(a,req?.itemId),author=m.author??m.user;
 if(!req||!scene||!item||!(author?.isGM||a.testUserPermission?.(author,'OWNER'))||m.speaker?.scene!==scene.id||m.speaker?.token!==source.id||m.speaker?.actor!==a.id||!Array.isArray(req.targets)||!req.targets.length||new Set(req.targets).size!==req.targets.length||Date.now()>req.expires) return null;
 const targets=req.targets.map(id=>scene.tokens.get(id));if(!validatePowerTargets(item,targets.map(t=>t?.uuid??(t?'Scene.'+scene.id+'.Token.'+t.id:null))).ok||targets.some(t=>!t)||rangeSnapshot(scene,source,targets,item)!==req.snapshot)return null;
 return {req,scene,source,actor:a,item,targets,author};
}
export async function resolveRangeApproval(m,approved){
 if(!primaryGM()||!flag(m,REQ)||flag(m,DONE)||resolving.has(m.id))return false;
 resolving.add(m.id);
 try{
  const c=rangeRequestContext(m),req=flag(m,REQ),hold=req.purpose==='hold',inspection=hold?holdContext(c):null;
  const ok=approved===true&&!!c&&(!hold||inspection.ok);
  if(ok&&hold)rememberHold(m.id,req,c,inspection,c.author);
  try{await m.update({[`flags.${S}.${DONE}`]:{nonce:req.nonce,gmId:game.user.id,approved:ok},content:`<p>${hold?'Verificação de agarrão':'Verificação de combate'} — ${ok?'autorizada pelo Mestre.':'não autorizada. Nenhum recurso consumido pela solicitação.'}</p>`});}
  catch(e){if(hold)holdApprovals.delete(m.id);throw e;}
  return ok;
 }finally{resolving.delete(m.id);}
}
export function registerRangeApprovalHooks(evaluate,hooks=globalThis.Hooks){
 hooks.on('updateChatMessage',(m,ch,_options,userId)=>acceptRangeDecision(m,ch,userId));
 hooks.on('renderChatMessageHTML',(m,html)=>{
  if(!primaryGM()||!flag(m,REQ)||flag(m,DONE))return;const p=html?.querySelector?.('.message-content');if(!p||p.querySelector('.m616-range-approval'))return;
  const c=rangeRequestContext(m);const detail=document.createElement('div');detail.className='m616-range-approval';p.append(detail);
  const hold=flag(m,REQ)?.purpose==='hold',inspection=hold?holdContext(c):null;
  if(hold){
    detail.innerHTML=inspection.ok?`<p><strong>Somente Mestre — agarrão válido ou manual a confirmar:</strong> ${esc(c.targets[0].name??c.targets[0].actor?.name)}.</p>${inspection.manual?'<p>Confirme que foi o personagem solicitante que realizou o agarrão físico manual.</p>':''}${inspection.lift?'<p>Confirme que o alvo pode ser levantado. O Mestre resolve a posição livre ao alcance após a rolagem, inclusive na falha.</p>':''}`:`<p>${esc(inspection.reason)}</p>`;
  }else if(c){const rows=evaluate({...c,grid:globalThis.canvas?.scene?.id===c.scene.id?canvas.grid:c.scene.grid,polygonClass:globalThis.foundry?.canvas?.geometry?.PointSourcePolygon}).filter(r=>r.warning?.length);detail.innerHTML=`<p><strong>Somente Mestre — verificação de alcance/visão:</strong></p>${rows.length?`<ul>${rows.map(r=>`<li>${esc(r.name)}: ${r.warning.map(esc).join('; ')}</li>`).join('')}</ul>`:'<p>Nenhuma restrição detectada na reavaliação.</p>'}`;}
  else detail.textContent='Solicitação expirada ou contexto alterado. Solicite novamente.';
  const add=(label,ok)=>{const b=document.createElement('button');b.type='button';b.className='m616-gm-confirm';b.textContent=label;detail.append(b);b.addEventListener('click',async()=>{b.disabled=true;try{await resolveRangeApproval(m,ok);}catch(e){ui.notifications?.warn?.(e.message);}finally{b.disabled=false;}});};if(c&&(!hold||inspection.ok))add(hold?'Confirmar agarrão (Mestre)':'Autorizar ataque (Mestre)',true);add('Recusar (Mestre)',false);
 });
}
