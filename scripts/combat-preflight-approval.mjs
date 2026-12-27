/** Request/decision bridge: GM receives private preflight details before any roll or spend. */
const S='multiverse-d616',REQ='combatRangeRequest',DONE='combatRangeDecision';
const pending=new Map(),resolving=new Set();
const flag=(m,k)=>m?.getFlag?.(S,k)??m?.flags?.[S]?.[k];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const turn=()=>{const c=globalThis.game?.combat;return c?.started?`${c.id}:${c.round}:${c.turn}:${c.combatant?.id??''}`:null;};
const tokenState=t=>[t.id,t.x,t.y,t.width,t.height,t.elevation??0,t.actor?.uuid??null];
export function rangeSnapshot(scene,source,targets,item){return JSON.stringify([scene.id,turn(),item.id,tokenState(source),targets.map(tokenState).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);}
function primaryGM(){return game.user?.isGM&&(!game.users?.activeGM||game.users.activeGM.id===game.user.id);}
export async function requestRangeApproval({item,scene,source,targets,timeout=120000}){
 const gm=game.users?.activeGM;if(!gm||!game.user?.id||!item?.id){globalThis.ui?.notifications?.info?.('É necessário um Mestre conectado para autorizar esta ação.');return false;}
 const key=item.actor.uuid??item.actor.id;if(pending.has(key))return false;
 const now=Date.now(),nonce=globalThis.foundry?.utils?.randomID?.()??`${now}-${Math.random()}`;
 const req={sceneId:scene.id,sourceId:source.id,itemId:item.id,targets:targets.map(t=>t.id),snapshot:rangeSnapshot(scene,source,targets,item),nonce,expires:now+timeout};
 let finish,mid,timer;const result=new Promise(resolve=>{finish=resolve;});
 const entry={req,gmId:gm.id,resolve:finish};pending.set(key,entry);
 try{
  // Register before creating the card so a rapid GM response cannot be missed.
  timer=setTimeout(()=>finish(false),timeout);
  const m=await ChatMessage.create({speaker:{scene:scene.id,token:source.id,actor:item.actor.id,alias:item.actor.name},whisper:[gm.id,game.user.id],content:`<p><b>${esc(item.name)}</b> — aguardando decisão do Mestre.</p>`,flags:{[S]:{[REQ]:req}}});
  mid=m?.id;entry.messageId=mid;
  globalThis.ui?.notifications?.info?.('Aguardando decisão do Mestre.');
  const ok=await result,valid=ok&&!!mid&&Date.now()<=req.expires&&rangeSnapshot(scene,source,targets,item)===req.snapshot;if(!valid)globalThis.ui?.notifications?.info?.('Ação não autorizada ou solicitação expirada. Nenhum recurso consumido.');return valid;
 }finally{clearTimeout(timer);pending.delete(key);}
}
export function acceptRangeDecision(m,changes,userId){
 const req=flag(m,REQ),d=flag(m,DONE);if(!req||!d||d.nonce!==req.nonce||d.gmId!==userId||!game.users?.get?.(userId)?.isGM)return false;
 for(const entry of pending.values())if(entry.req.nonce===req.nonce&&entry.gmId===userId&&(!entry.messageId||entry.messageId===m.id)){entry.resolve(d.approved===true&&Date.now()<=entry.req.expires);return true;}
 return false;
}
export function rangeRequestContext(m){
 const req=flag(m,REQ),scene=game.scenes?.get(req?.sceneId),source=scene?.tokens?.get(req?.sourceId),a=source?.actor,item=a?.items?.get(req?.itemId),author=m.author??m.user;
 if(!req||!scene||!item||!(author?.isGM||a.testUserPermission?.(author,'OWNER'))||m.speaker?.scene!==scene.id||m.speaker?.token!==source.id||m.speaker?.actor!==a.id||!Array.isArray(req.targets)||!req.targets.length||new Set(req.targets).size!==req.targets.length||Date.now()>req.expires) return null;
 const targets=req.targets.map(id=>scene.tokens.get(id));if(targets.some(t=>!t)||rangeSnapshot(scene,source,targets,item)!==req.snapshot)return null;
 return {req,scene,source,actor:a,item,targets};
}
export async function resolveRangeApproval(m,approved){
 if(!primaryGM()||!flag(m,REQ)||flag(m,DONE)||resolving.has(m.id))return false;
 resolving.add(m.id);try{const c=rangeRequestContext(m),req=flag(m,REQ),ok=approved===true&&!!c;await m.update({[`flags.${S}.${DONE}`]:{nonce:req.nonce,gmId:game.user.id,approved:ok},content:`<p>Verificação de combate — ${ok?'autorizada pelo Mestre.':'não autorizada. Nenhum recurso consumido pela solicitação.'}</p>`});return ok;}finally{resolving.delete(m.id);}
}
export function registerRangeApprovalHooks(evaluate,hooks=globalThis.Hooks){
 hooks.on('updateChatMessage',(m,ch,_options,userId)=>acceptRangeDecision(m,ch,userId));
 hooks.on('renderChatMessageHTML',(m,html)=>{
  if(!primaryGM()||!flag(m,REQ)||flag(m,DONE))return;const p=html?.querySelector?.('.message-content');if(!p||p.querySelector('.m616-range-approval'))return;
  const c=rangeRequestContext(m);const detail=document.createElement('div');detail.className='m616-range-approval';p.append(detail);
  if(c){const rows=evaluate({...c,grid:globalThis.canvas?.scene?.id===c.scene.id?canvas.grid:c.scene.grid,polygonClass:globalThis.foundry?.canvas?.geometry?.PointSourcePolygon}).filter(r=>r.warning?.length);detail.innerHTML=`<p><strong>Somente Mestre — verificação de alcance/visão:</strong></p>${rows.length?`<ul>${rows.map(r=>`<li>${esc(r.name)}: ${r.warning.map(esc).join('; ')}</li>`).join('')}</ul>`:'<p>Nenhuma restrição detectada na reavaliação.</p>'}`;}
  else detail.textContent='Solicitação expirada ou contexto alterado. Solicite novamente.';
  const add=(label,ok)=>{const b=document.createElement('button');b.type='button';b.className='m616-gm-confirm';b.textContent=label;detail.append(b);b.addEventListener('click',async()=>{b.disabled=true;try{await resolveRangeApproval(m,ok);}catch(e){ui.notifications?.warn?.(e.message);}finally{b.disabled=false;}});};if(c)add('Autorizar ataque (Mestre)',true);add('Recusar (Mestre)',false);
 });
}
