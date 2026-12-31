/** Lot 18 — assisted physical interaction. All effects/moves resolved by active GM. */
import {collectionValues as all,controlEffect,copiedPowerUsable,powerDisrupted,dampenFactor} from './power-control-rules.mjs';
import {handleConcentrationOnUse,getConcentrationLevel} from './concentration.js';
import {focusAvailable,validateFocusSpend} from './focus-cost.mjs';
import {getMarvelOutcome} from './power-conditions.mjs';
import {resolveConditionEdges} from './condition-edge.mjs';
import {captureCanvasCircle} from './elemental-draw-pointer.mjs';
import {withForcedGroupMovement} from './native-priority-lot7.mjs';
const S='multiverse-d616',REQ='nativeLot18Request',DONE='nativeLot18Resolved',STATE='nativeLot18State',ESCAPE='nativeLot18Escape';
const gm=()=>!!globalThis.game?.user?.isGM&&(!game.users?.activeGM||game.users.activeGM.id===game.user.id);
const owner=(actor,user)=>!!user&&(user.isGM||!!actor?.testUserPermission?.(user,'OWNER'));
const author=m=>m?.author??m?.user;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rank=a=>Number(a?.system?.attributes?.rank?.value??0);
const grid=s=>Number(s?.grid?.size)||100;
const unit=s=>Number(s?.grid?.distance)||5;
const turn=c=>c?.started?`${c.id}:${c.round}:${c.turn}`:null;
const same=(a,b)=>a?.kind===b?.kind&&a?.id===b?.id;
export function lot18Kind(i){if(i?.type!=='power')return null;const p=i.system?.powerSet;return p==='Spider-Powers'&&i.name==='Stick Around'?'stick':p==='Spider-Powers'&&i.name==='Repulse'?'repulse':p==='Telekinesis'&&i.name==='Telekinetic Manipulation'?'tk':null;}
export const isLot18=i=>!!lot18Kind(i);
export function entity(scene,ref){return ref?.kind==='token'?scene?.tokens?.get?.(ref.id):ref?.kind==='tile'?scene?.tiles?.get?.(ref.id):null;}
function box(scene,ref){const d=entity(scene,ref);if(!d)return null;const g=ref.kind==='token'?grid(scene):1;const b={x:Number(d.x),y:Number(d.y),w:Number(d.width)*g,h:Number(d.height)*g,e:Number(d.elevation??0)};return Object.values(b).every(Number.isFinite)&&b.w>0&&b.h>0?b:null;}
const refToken=t=>({kind:'token',id:t.id});
export function entityGap(scene,a,b){const x=box(scene,a),y=box(scene,b);if(!x||!y)return Infinity;const g=grid(scene),pad=a.kind==='token'&&b.kind==='token'?g:0;return Math.hypot(Math.max(0,x.x-y.x-y.w+pad,y.x-x.x-x.w+pad)/g,Math.max(0,x.y-y.y-y.h+pad,y.y-x.y-x.h+pad)/g,(x.e-y.e)/unit(scene));}
const sourceFor=(a,scene)=>{if(a?.token?.parent?.id===scene?.id)return a.token;const selected=globalThis.canvas?.tokens?.controlled?.find?.(t=>t.actor?.uuid===a?.uuid)?.document;if(selected)return selected;const matches=all(scene?.tokens).filter(t=>t.actor?.uuid===a?.uuid);return matches.length===1?matches[0]:null;};
function label(scene,ref){const d=entity(scene,ref);return ref?.kind==='anchor'?'Superfície fixa':d?.name??d?.actor?.name??d?.texture?.src?.split('/').pop()??ref?.id??'—';}
function visible(scene){return [...all(scene.tokens).filter(t=>t.actor&&(game.user.isGM||!t.hidden)).map(refToken),...all(scene.tiles).filter(t=>game.user.isGM||!t.hidden).map(t=>({kind:'tile',id:t.id}))];}
const encode=r=>`${r.kind}:${r.id??''}`;
const decode=s=>{const [kind,id]=String(s??'').split(':');return {kind,id};};
const option=(value,name)=>`<option value="${esc(value)}">${esc(name)}</option>`;
const refs=(scene,rs)=>rs.map(r=>option(encode(r),label(scene,r))).join('');
function dialog(title,content,read){return foundry.applications.api.DialogV2.wait({window:{title},rejectClose:false,content,buttons:[{action:'ok',label:'Confirmar',default:true,callback:(_e,b)=>read(b.form.elements)},{action:'cancel',label:'Cancelar',callback:()=>null}]});}
async function point(title){if(!canvas?.app?.view)throw Error('Abra a cena para selecionar o destino.');ui.notifications?.info?.(`${title}: clique no destino; Esc cancela.`);return new Promise(resolve=>captureCanvasCircle({view:canvas.app.view,renderer:canvas.app.renderer,stage:canvas.stage,doc:document,win:window,hooks:Hooks,onFinish:resolve,onCancel:()=>resolve(null)}));}
const costOf=k=>k==='stick'?10:k==='repulse'?5:0;
const limit=(item,kind)=>dampenFactor(item)*(kind==='stick'?rank(item.actor):kind==='repulse'?1:5*rank(item.actor));
const modes=k=>k==='stick'?['action','reaction']:k==='repulse'?['action','movement','reaction']:['action'];
const resourceLabel=r=>({action:'Ação Padrão',movement:'Movimento',reaction:'Reação'}[r]);
export function validateLot18(item,req,scene,source,combat=globalThis.game?.combat){
 const kind=lot18Kind(item),a=source?.actor;
 if(!kind||kind!==req?.kind||!a||a.uuid!==item.actor?.uuid||req.sceneId!==scene?.id||req.sourceId!==source.id||req.itemId!==item.id||powerDisrupted(item)||!copiedPowerUsable(item))throw Error('Origem ou poder inválido.');
 if(req.turn!==turn(combat))throw Error('O turno mudou. Faça uma nova solicitação.');
 if(!modes(kind).includes(req.resource))throw Error('Recurso inválido.');
 if(combat?.started&&req.resource!=='reaction'&&combat.combatant?.tokenId!==source.id&&combat.combatant?.token?.id!==source.id)throw Error('Use no turno do personagem.');
 const maintained=kind!=='repulse';
 if(maintained&&(game.multiverseD616?.automationEnabled?.('concentration')===false||controlEffect(a,item.id)||getConcentrationLevel(a)>=Math.min(rank(a),6)))throw Error('Concentração indisponível ou este poder já está ativo.');
 const sourceRef=refToken(source),max=limit(item,kind),target=entity(scene,req.target),narrative=kind==='tk'&&req.target==null;
 if(!Number.isFinite(max)||max<=0||(!narrative&&(!target||!box(scene,req.target)||entityGap(scene,sourceRef,req.target)>max+1e-6)))throw Error('Entidade inválida ou fora do alcance.');
 if(kind==='stick'){
  if(!req.other)throw Error('Escolha uma segunda entidade.');
  if(req.other?.kind!=='anchor'&&(!entity(scene,req.other)||same(req.target,req.other)||entityGap(scene,sourceRef,req.other)>max+1e-6))throw Error('Segunda entidade inválida ou fora do alcance.');
 }else if(kind==='tk'){
  if(!narrative&&req.target.kind!=='tile')throw Error('Selecione um objeto representado por Tile.');
 }else{
  if(!['push','jump','suspend'].includes(req.mode)||((req.mode==='jump')!==same(req.target,sourceRef)))throw Error('Modo de Repulse inválido.');
 }
 const payment=validateFocusSpend(a,costOf(kind));if(!payment.ok)throw Error(payment.reason);
 return {kind,a,target,source,scene,max,cost:costOf(kind),maintained};
}
export async function requestLot18(item){
 const kind=lot18Kind(item),scene=globalThis.canvas?.scene,source=sourceFor(item.actor,scene);if(!kind||!scene||!source)throw Error('Selecione o token do usuário.');
 if(!game.user.isGM&&!game.users?.activeGM)throw Error('Um Mestre deve estar conectado.');
 if(kind==='tk'){const req={kind,sceneId:scene.id,sourceId:source.id,itemId:item.id,turn:turn(game.combat),resource:'action',target:null,other:null};validateLot18(item,req,scene,source);await ChatMessage.create({speaker:{scene:scene.id,token:source.id,actor:item.actor.id,alias:item.actor.name},content:`<p><b>${esc(item.name)}</b> — Aguardando confirmação de alcance, linha de visão e oposição pelo Mestre.</p>`,flags:{[S]:{[REQ]:req}}});return true;}
 const rs=visible(scene).filter(r=>entityGap(scene,refToken(source),r)<=limit(item,kind)+1e-6),targets=kind==='tk'?rs.filter(r=>r.kind==='tile'):rs;
 if(!targets.length)throw Error('Nenhum objeto/entidade elegível. Objetos de cenário precisam de um Tile.');
 const extra=kind==='stick'?`<label>Segunda entidade <select name="other">${option('anchor:','Superfície fixa (no local da primeira entidade)')}${refs(scene,rs)}</select></label><p>O Mestre confirma o contato. A ligação impede mover as entidades independentemente.</p>`:kind==='repulse'?`<label>Uso <select name="mode">${option('push','Repelir / arremessar')}${option('jump','Impulsionar o próprio salto (selecione seu token)')}${option('suspend','Suspender')}</select></label>`:'<p>O Mestre confirma linha de visão e oposição. Objetos são Tiles separados do cenário.</p>';
 const sel=await dialog(`${item.name} — escolha`, `<p>Alcance: ${limit(item,kind)} espaços. Custo: ${costOf(kind)} Focus. Nenhum gasto antes da confirmação do Mestre.</p><label>Entidade <select name="target">${refs(scene,targets)}</select></label>${extra}<label>Recurso <select name="resource">${modes(kind).map(r=>option(r,resourceLabel(r))).join('')}</select></label>`,f=>({target:decode(f.target.value),other:f.other?decode(f.other.value):null,mode:f.mode?.value??null,resource:f.resource.value}));
 if(!sel)return false;
 const req={...sel,kind,sceneId:scene.id,sourceId:source.id,itemId:item.id,turn:turn(game.combat)};validateLot18(item,req,scene,source);
 await ChatMessage.create({speaker:{scene:scene.id,token:source.id,actor:item.actor.id,alias:item.actor.name},content:`<p><b>${esc(item.name)}</b> — ${esc(label(scene,req.target))}${kind==='stick'?` + ${esc(label(scene,req.other))}`:''}. Aguardando Mestre; ${costOf(kind)} Focus / ${resourceLabel(req.resource)}.</p>`,flags:{[S]:{[REQ]:req}}});return true;
}
function context(message){const req=message?.getFlag?.(S,REQ),scene=game.scenes?.get?.(req?.sceneId),source=scene?.tokens?.get?.(req?.sourceId),a=source?.actor,item=a?.items?.get?.(req?.itemId);if(!a||!item||message.speaker?.scene!==scene.id||message.speaker?.token!==source.id||message.speaker?.actor!==a.id||!owner(a,author(message)))throw Error('Solicitação não autorizada.');return {req,scene,source,a,item};}
export function activeLot18(message){try{const c=context(message),fx=controlEffect(c.a,c.item.id),state=fx?.flags?.[S]?.[STATE];if(!state||state.messageId!==message.id||state.kind!==c.req.kind||state.sceneId!==c.scene.id||state.sourceId!==c.source.id||(!(state.kind==='tk'&&state.target==null)&&!entity(c.scene,state.target))||state.kind==='stick'&&state.other?.kind!=='anchor'&&!entity(c.scene,state.other)||!copiedPowerUsable(c.item)||powerDisrupted(c.item))return null;return {...c,fx,state};}catch{return null;}}
// Find a live source-bound link, rather than toggling global Immobilized.
export function stickMovementBlocked(token,changes,user,scenes=globalThis.game?.scenes){
 if(user?.isGM||!['x','y','elevation'].some(k=>k in (changes??{})&&Number(changes[k])!==Number(token[k]??0)))return false;
 const scene=scenes?.get?.(token.parent?.id);if(!scene)return false;
 for(const src of all(scene.tokens))for(const fx of all(src.actor?.effects)){
  const st=fx.flags?.[S]?.[STATE],item=src.actor?.items?.get?.(fx.flags?.[S]?.concentrationPower?.itemId);
  if(fx.disabled||fx.duration?.expired===true||st?.kind!=='stick'||st.sceneId!==scene.id||st.sourceId!==src.id||lot18Kind(item)!=='stick'||!copiedPowerUsable(item)||powerDisrupted(item)||controlEffect(src.actor,item.id)?.id!==fx.id||!entity(scene,st.target)||st.other?.kind!=='anchor'&&!entity(scene,st.other))continue;
  if([st.target,st.other].some(r=>r?.kind==='token'&&r.id===token.id))return true;
 }return false;
}
export function destinationPatch(scene,ref,point,{max=Infinity,elevation=null}={}){
 const b=box(scene,ref);if(!b||!Number.isFinite(Number(point?.x))||!Number.isFinite(Number(point?.y)))throw Error('Destino inválido.');
 const g=grid(scene),x=ref.kind==='token'?Math.floor(Number(point.x)/g)*g:Number(point.x)-b.w/2,y=ref.kind==='token'?Math.floor(Number(point.y)/g)*g:Number(point.y)-b.h/2,e=elevation===null?b.e:Number(elevation);
 const rect=scene.dimensions?.sceneRect,inside=rect?.contains?rect.contains(x,y)&&rect.contains(x+b.w-0.01,y+b.h-0.01):x>=0&&y>=0&&x+b.w<=Number(scene.width)&&y+b.h<=Number(scene.height);
 if(!inside||!Number.isFinite(e))throw Error('Destino fora da cena.');
 if(Math.hypot((x-b.x)/g,(y-b.y)/g,(e-b.e)/unit(scene))>max+1e-6)throw Error('Deslocamento excede o limite autorizado.');return {x,y,elevation:e};
}
export function jumpLimit(actor,item){return Math.max(0,Number(actor?.system?.movement?.jump?.value)||0)+rank(actor)*dampenFactor(item);}
async function moveEntity(scene,ref,patch){const target=entity(scene,ref);if(!target)throw Error('Entidade removida.');if(ref.kind==='tile'){await target.update(patch);return;}
 await withForcedGroupMovement(target,async()=>{const moved=await scene.moveTokens({[target.id]:{waypoints:[{...patch,explicit:true}],constrainOptions:{ignoreWalls:false}}});if(!moved?.[target.id])throw Error('O Foundry recusou o deslocamento.');});
}
async function check(actor,key,tn,noncom,flavor){const edges=resolveConditionEdges({actor,ability:key,attack:false}),RollClass=CONFIG.Dice?.MarvelMultiverseRoll??Roll;const field=noncom&&Number.isFinite(Number(actor.system?.abilities?.[key]?.noncom))?'noncom':'value';const roll=new RollClass(`{1d6,1dm,1d6}+@abilities.${key}.${field}`,actor.getRollData(),edges.edgeMode?{edgeMode:edges.edgeMode}:{});await roll.evaluate({});const msg=await roll.toMessage({speaker:ChatMessage.getSpeaker({actor}),flavor:`${flavor} — ${key==='mle'?'Melee':'Logic'} vs ${tn}`,flags:{[S]:{conditionEdges:edges}}});
 // Allow the Narrator to adjudicate any optional Edge/Trouble before resolving.
 const result=await dialog(flavor,`<p>Resultado inicial: ${roll.total} vs ${tn}. Confira o card e eventuais Edge/Trouble.</p><label>Resultado final <select name="result">${option('auto','Usar resultado da rolagem')}${option('yes','Sucesso confirmado pelo Mestre')}${option('no','Falha confirmada pelo Mestre')}</select></label>`,f=>f.result.value);
 if(result===null)throw Error('Teste cancelado; nenhum efeito aplicado.');return result==='yes'||result==='auto'&&!!getMarvelOutcome(msg?.rolls?.[0]??roll,noncom?tn:tn+1)?.success;
}
async function gmPlan(c){const {req,scene,source,item}=c;
 if(globalThis.canvas?.scene?.id!==scene.id)throw Error('O Mestre precisa abrir a cena da solicitação.');
 if(req.kind==='stick')return await dialog(item.name,`<p>Confirma contato/ligação entre ${esc(label(scene,req.target))} e ${esc(label(scene,req.other))}? Em reação, confirme o gatilho. A conexão exige Melee não-combate TN 16 para romper.</p>`,()=>({}));
 if(req.kind==='tk')return await dialog(item.name,`<p>Confirme que o objeto está a até ${limit(item,'tk')} espaços, em linha de visão e pode ser manipulado. Se alguém impede a manipulação, selecione o oponente (Logic vs Agility).</p><label>Oponente <select name="opponent">${option('','Ninguém está impedindo')}${refs(scene,visible(scene).filter(r=>r.kind==='token'&&r.id!==source.id))}</select></label>${req.target==null?`<label>Objeto (opcional) <select name="tile">${option('','Objeto narrativo — sem Tile')}${refs(scene,visible(scene).filter(r=>r.kind==='tile'&&entityGap(scene,refToken(source),r)<=limit(item,'tk')+1e-6))}</select></label>`:''}`,f=>({opponent:f.opponent.value?decode(f.opponent.value):null,tile:f.tile?.value?decode(f.tile.value):null}));
 const jump=req.mode==='jump',suspend=req.mode==='suspend',target=entity(scene,req.target);
 const plan=await dialog(item.name,`<p>Confirme o contato, o gatilho se Reação e a elegibilidade do tamanho/peso conforme as regras de arremesso. ${jump?`Salto máximo: ${jumpLimit(item.actor,item)} espaços.`:suspend?'Suspensão: altitude máxima de 1 espaço. Duração/queda a critério do Mestre (Instant).':'Informe o limite de arremesso conforme a regra e o tamanho do alvo.'}</p>${!jump&&!suspend?'<label>Limite de arremesso (espaços) <input name="max" type="number" min="0" step="0.5" value="1"></label>':''}${!jump&&req.target.kind==='token'?'<label><input name="resist" type="checkbox" checked> Alvo tenta resistir (Melee não-combate TN 16)</label>':''}`,f=>({max:jump?jumpLimit(item.actor,item):suspend?Infinity:Number(f.max.value),resist:!!f.resist?.checked}));if(!plan)return null;
 if(suspend){const b=box(scene,req.target);if(b.e>unit(scene))throw Error('Suspensão excede 1 espaço de altitude.');plan.patch={x:b.x,y:b.y,elevation:unit(scene)};}
 else{if(!Number.isFinite(plan.max)||plan.max<=0)throw Error('Limite inválido.');const dest=await point(item.name);if(!dest)return null;plan.patch=destinationPatch(scene,req.target,dest,{max:plan.max});}
 return plan;
}
const locks=new Set();
export async function resolveLot18(message,{planFor=gmPlan,rollCheck=check,move=moveEntity,post=data=>ChatMessage.create(data)}={}){
 if(!gm()||message.getFlag(S,DONE)||locks.has(message.id))return false;locks.add(message.id);let actorKey;
 try{
  const c=context(message);let v=validateLot18(c.item,c.req,c.scene,c.source);actorKey=c.a.uuid;if(locks.has(actorKey)){actorKey=null;throw Error('Outra resolução em andamento.');}locks.add(actorKey);
  const plan=await planFor(c);if(!plan)return false;v=validateLot18(c.item,c.req,c.scene,c.source);
  const {req,scene,source,a,item}=c,chosenTarget=req.kind==='tk'&&req.target==null?plan.tile??null:req.target,combat=game.combat,tracker=game.multiverseD616?.turnTracker,tracked=!!combat?.started&&game.multiverseD616?.automationEnabled?.('turnActions')!==false;
  const cb=tracked?all(combat.combatants).find(t=>t.tokenId===source.id&&t.actor?.uuid===a.uuid):null;
  if(tracked&&!cb)throw Error('Personagem fora do combate.');
  const previous=cb?Number(tracker?.getState?.(cb)?.movementUsed??0):0;
  if(tracked&&req.resource==='movement'&&previous>=Number(tracker?.getState?.(cb)?.movementMax??0))throw Error('Movimento indisponível.');
  if(req.kind==='tk'&&chosenTarget!=null&&(chosenTarget.kind!=='tile'||!entity(scene,chosenTarget)||entityGap(scene,refToken(source),chosenTarget)>limit(item,'tk')+1e-6))throw Error('Tile inválido ou fora do alcance.');
  const originBox=box(scene,req.target);
  if(req.kind==='repulse'){const patch=plan.patch;if(!patch||![patch.x,patch.y,patch.elevation].every(Number.isFinite))throw Error('Destino inválido.');if(req.mode==='suspend'&&(patch.elevation>unit(scene)||patch.x!==originBox.x||patch.y!==originBox.y))throw Error('Suspensão inválida.');const cap=req.mode==='jump'?jumpLimit(a,item):req.mode==='push'?plan.max:Infinity;if(req.mode!=='suspend'&&(!Number.isFinite(cap)||cap<=0||Math.hypot((patch.x-originBox.x)/grid(scene),(patch.y-originBox.y)/grid(scene),(patch.elevation-originBox.e)/unit(scene))>cap+1e-6))throw Error('Destino excede o limite autorizado.');}
  let reserved=false,paid=false,fx=null,resisted=false;
  try{
   if(tracked){reserved=await tracker?.trackItemUse?.(item,req.resource,null,null,{receipt:true});if(!reserved)throw Error('Recurso indisponível.');}
   if(v.cost){await a.update({'system.focus.value':focusAvailable(a)-v.cost});paid=true;}
   if(req.kind==='repulse'&&plan.resist){if(!v.target.actor)throw Error('Alvo não possui ator.');resisted=await rollCheck(v.target.actor,'mle',16,true,'Repulse — Resistência');}
   if(req.kind==='tk'&&plan.opponent){const o=entity(scene,plan.opponent),def=Number(o?.actor?.system?.abilities?.agl?.defense);if(!Number.isFinite(def)||def<=0)throw Error('Oponente inválido.');resisted=!await rollCheck(a,'log',def,false,'Telekinetic Manipulation — Oposição');}
   if(!resisted&&v.maintained){if(req.turn!==turn(game.combat)||(!(req.kind==='tk'&&chosenTarget==null)&&!entity(scene,chosenTarget))||req.kind==='stick'&&req.other.kind!=='anchor'&&!entity(scene,req.other)||powerDisrupted(item)||!copiedPowerUsable(item))throw Error('O turno, a origem ou a entidade mudou.');if((chosenTarget!=null&&entityGap(scene,refToken(source),chosenTarget)>limit(item,req.kind)+1e-6)||req.kind==='stick'&&req.other.kind!=='anchor'&&entityGap(scene,refToken(source),req.other)>limit(item,req.kind)+1e-6)throw Error('Entidade fora do alcance.');if(controlEffect(a,item.id)||getConcentrationLevel(a)>=Math.min(rank(a),6))throw Error('Concentração indisponível.');if(!await handleConcentrationOnUse(a,item))throw Error('Concentração não criada.');fx=controlEffect(a,item.id);if(!fx)throw Error('Concentração não criada.');await fx.setFlag(S,STATE,{messageId:message.id,kind:req.kind,sceneId:scene.id,sourceId:source.id,target:chosenTarget,other:req.other});}
   if(!resisted&&req.kind==='repulse'){if(JSON.stringify(box(scene,req.target))!==JSON.stringify(originBox)||req.turn!==turn(game.combat))throw Error('O alvo ou turno mudou; solicite novamente.');await move(scene,req.target,plan.patch);}
  }catch(e){if(fx)await a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);if(paid)await a.update({'system.focus.value':focusAvailable(a)+v.cost});if(reserved&&req.turn===turn(game.combat)){if(req.resource==='action')await tracker.refundAction(cb,reserved);else if(req.resource==='reaction')await tracker.refundReaction(cb,reserved);else await tracker.refundMovement(cb,Math.max(0,Number(tracker.getState(cb).movementUsed)-previous),reserved);}throw e;}
  await message.setFlag(S,DONE,resisted?'resisted':'applied');
  await message.update({content:`<p><b>${esc(item.name)}:</b> ${resisted?'Resistência/oposição bem-sucedida; efeito não aplicado.':req.kind==='stick'?'Ligação ativa (Concentração).':req.kind==='tk'?'Objeto sob controle (Concentração).':'Deslocamento autorizado.'} ${v.cost} Focus; ${resourceLabel(req.resource)}.${req.kind==='repulse'?' Dano de colisão, queda e demais consequências: Mestre.':''}</p>`});
  await post({speaker:message.speaker,content:`<p>${esc(item.name)} — ${resisted?'resistido':'confirmado'} pelo Mestre.</p>`});return true;
 }finally{locks.delete(message.id);if(actorKey)locks.delete(actorKey);}
}
export async function moveTelekinetic(message,{dest=null,move=moveEntity,confirm=null,rollCheck=check}={}){
 if(!gm())throw Error('Somente o Mestre.');if(locks.has(message.id))return false;locks.add(message.id);
 try{
 const c=activeLot18(message);if(!c||c.state.kind!=='tk')throw Error('Concentração encerrada.');
 if(!c.state.target)throw Error('Objeto narrativo: deslocamento resolvido pelo Mestre.');
 const current=turn(game.combat),isTurn=()=>!game.combat?.started||game.combat.combatant?.tokenId===c.source.id||game.combat.combatant?.token?.id===c.source.id;
 if(!isTurn())throw Error('Controle durante o turno do usuário.');
 if(globalThis.canvas?.scene?.id!==c.scene.id&&!dest)throw Error('Abra a cena da solicitação.');
 const chosen=dest??await point(c.item.name);if(!chosen)return false;
 const geometry=()=>{const live=activeLot18(message);if(!live||turn(game.combat)!==current||!isTurn())throw Error('Concentração ou turno mudou.');const patch=destinationPatch(c.scene,c.state.target,chosen),b=box(c.scene,c.state.target),s=box(c.scene,refToken(c.source)),max=limit(c.item,'tk'),g=grid(c.scene);
 const gap=Math.hypot(Math.max(0,s.x-patch.x-b.w,patch.x-s.x-s.w)/g,Math.max(0,s.y-patch.y-b.h,patch.y-s.y-s.h)/g,(patch.elevation-s.e)/unit(c.scene));
 if(gap>max+1e-6||entityGap(c.scene,refToken(c.source),c.state.target)>max+1e-6)throw Error('Objeto/destino fora do alcance.');return patch;};
 const patch=geometry();
 const plan=confirm?await confirm(c,patch):await dialog(c.item.name,`<p>Confirma linha de visão e caminho livre? Se houver nova oposição, selecione o oponente.</p><label>Oponente <select name="opponent">${option('','Sem oposição')}${refs(c.scene,visible(c.scene).filter(r=>r.kind==='token'&&r.id!==c.source.id))}</select></label>`,f=>({opponent:f.opponent.value?decode(f.opponent.value):null}));if(!plan)return false;
 if(plan.opponent){const o=entity(c.scene,plan.opponent),def=Number(o?.actor?.system?.abilities?.agl?.defense);if(!Number.isFinite(def)||def<=0)throw Error('Oponente inválido.');if(!await rollCheck(c.a,'log',def,false,'Telekinetic Manipulation — Oposição'))return false;}
 await move(c.scene,c.state.target,geometry());return true;
 }finally{locks.delete(message.id);}
}
export async function escapeStick(message,ref,user,{rollCheck=check}={}){
 if(!gm()||locks.has(message.id))return false;const c=activeLot18(message);if(!c||c.state.kind!=='stick'||ref?.kind!=='token'||![c.state.target,c.state.other].some(r=>same(r,ref)))throw Error('Ligação inválida.');const actor=entity(c.scene,ref)?.actor;if(!actor||!owner(actor,user))throw Error('Personagem não autorizado.');
 locks.add(message.id);try{const success=await rollCheck(actor,'mle',16,true,'Stick Around — Romper ligação');if(success&&activeLot18(message)?.fx.id===c.fx.id)await c.a.deleteEmbeddedDocuments('ActiveEffect',[c.fx.id]);return success;}finally{locks.delete(message.id);}
}
function button(parent,text,fn){const b=document.createElement('button');b.type='button';b.className='m616-lot18';b.textContent=text;if(b.textContent==='Confirmar efeito (Mestre)'){b.classList.add('m616-gm-confirm','m616-gm-confirm-two-lines');b.textContent='Confirmar efeito\n(Mestre)';}parent.append(b);b.addEventListener('click',async()=>{b.disabled=true;try{await fn();}catch(e){ui.notifications?.warn?.(e.message);console.warn('[D616] Lot18',e);}finally{b.disabled=false;}});}
export async function cleanupLot18(deleted){
 if(!gm()||!deleted?.parent?.id)return;const scene=deleted.parent,ref={kind:deleted.documentName==='Tile'?'tile':'token',id:deleted.id};
 for(const token of [...all(scene.tokens),...(ref.kind==='token'?[deleted]:[])]){const a=token.actor;if(!a)continue;const ids=all(a.effects).filter(fx=>{const st=fx.flags?.[S]?.[STATE];return st?.sceneId===scene.id&&st.sourceId===token.id&&(ref.kind==='token'&&st.sourceId===ref.id||same(st.target,ref)||same(st.other,ref));}).map(fx=>fx.id);if(ids.length)await a.deleteEmbeddedDocuments('ActiveEffect',ids);}
}
export function registerLot18Hooks(hooks=globalThis.Hooks){
 hooks.on('createChatMessage',(message,_options,userId)=>{const req=message.getFlag(S,REQ);if(gm()&&req?.kind==='tk'&&!message.getFlag(S,DONE)&&author(message)?.id===userId)void resolveLot18(message).catch(e=>ui.notifications?.warn?.(e.message));});
 for(const event of ['deleteToken','deleteTile'])hooks.on(event,doc=>void cleanupLot18(doc).catch(e=>console.warn('[D616] Lot18 cleanup',e)));
 hooks.on('preUpdateToken',(token,changes,_options,userId)=>{const u=game.users?.get?.(userId)??game.user;if(stickMovementBlocked(token,changes,u)){ui.notifications?.warn?.('Stick Around: rompa a ligação (Melee TN 16) ou peça ao Mestre para mover o conjunto.');return false;}});
 hooks.on('renderChatMessageHTML',(message,html)=>{const parent=html?.querySelector?.('.message-content');if(!parent||parent.querySelector('.m616-lot18'))return;
  if(gm()&&message.getFlag(S,REQ)&&!message.getFlag(S,DONE))button(parent,'Confirmar efeito (Mestre)',()=>resolveLot18(message));
  const c=activeLot18(message);if(c){if(gm()&&c.state.kind==='tk'&&c.state.target)button(parent,'Mover objeto (Mestre)',()=>moveTelekinetic(message));if(owner(c.a,game.user))button(parent,'Encerrar Concentração',async()=>{const live=activeLot18(message);if(live&&owner(live.a,game.user))await live.a.deleteEmbeddedDocuments('ActiveEffect',[live.fx.id]);});
   if(c.state.kind==='stick')for(const ref of [c.state.target,c.state.other].filter(r=>r?.kind==='token')){const actor=entity(c.scene,ref)?.actor;if(owner(actor,game.user))button(parent,`Romper ligação: ${actor.name} (Melee TN 16)`,async()=>{if(gm())return escapeStick(message,ref,game.user);await ChatMessage.create({speaker:{scene:c.scene.id,token:ref.id,actor:actor.id,alias:actor.name},content:`<p>Stick Around: ${esc(actor.name)} solicita teste de fuga Melee TN 16.</p>`,flags:{[S]:{[ESCAPE]:{messageId:message.id,ref}}}});});}}
  const e=message.getFlag(S,ESCAPE);if(gm()&&e&&!message.getFlag(S,DONE))button(parent,'Resolver teste de fuga (Mestre)',async()=>{const origin=game.messages?.get?.(e.messageId),live=activeLot18(origin),actor=entity(live?.scene,e.ref)?.actor;if(!actor||!owner(actor,author(message))||message.speaker?.token!==e.ref.id||message.speaker?.actor!==actor.id||message.speaker?.scene!==live.scene.id)throw Error('Solicitação inválida.');if(locks.has(message.id)||locks.has(origin.id)||message.getFlag(S,DONE))return;locks.add(message.id);try{await escapeStick(origin,e.ref,author(message));await message.setFlag(S,DONE,true);}finally{locks.delete(message.id);}});
 });
}
