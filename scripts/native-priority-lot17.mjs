/** Lote 17: GM-authoritative Power Slider, object resize and electronic reboot. */
import {collectionValues as all,isPowerSlider,sliderState,SLIDER,DISRUPTED,powerDisrupted,CONTROL,controlEffect,disruptionActive} from './power-control-rules.mjs';
import {availableGrowSizes,growPowerLevel} from './grow-size.mjs';
import {availableShrinkSizes,shrinkPowerLevel} from './shrink-size.mjs';
import {captureCanvasCircle} from './elemental-draw-pointer.mjs';
import {TOKEN_SIZE_DIMENSIONS} from './token-size.mjs';
import {focusAvailable,validateFocusSpend,parseFocusCost} from './focus-cost.mjs';
import {copiedItemData} from './native-power-control.mjs';
import {handleConcentrationOnUse,getConcentrationLevel} from './concentration.js';
const S='multiverse-d616',REQ='nativeLot17Request',DONE='nativeLot17Resolved';
const OFFER='nativeLot17SimulationOffer',REPLY='nativeLot17SimulationReply',OFFER_ID='nativeLot17SimulationOfferId';
const gm=()=>!!globalThis.game?.user?.isGM&&(!game.users?.activeGM||game.users.activeGM.id===game.user.id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const isResizeObject=i=>i?.type==='power'&&i.name==='Resize Object'&&i.system?.powerSet==='Resize';
export const isDisruptElectronics=i=>i?.type==='power'&&i.name==='Disrupt Electronics'&&i.system?.powerSet==='Phasing';
export const isSimulatedPower=i=>i?.type==='power'&&((i.name==='Power Cosmic'&&i.system?.powerSet==='Basic')||(i.name==='Powerful Hex'&&i.system?.powerSet==='Magic'));
export const isLot17=i=>isPowerSlider(i)||isResizeObject(i)||isDisruptElectronics(i)||isSimulatedPower(i);
// Simulation grants a temporary Item, not an automatic execution of that Item.
// Numbered permanent powers use 5 × level. Other powers cost 5 Focus to
// grant; their normal activation cost is handled by the existing Item roll.
export function simulationPricing(power){
 if(power?.type!=='power')return null;
 const d=power.system??{},permanent=/^permanent[e]?$/i.test(String(d.duration??'').trim());
 // Several catalog entries (e.g. Brilliance and Heightened Senses) have
 // numbered=0 although their names identify a numbered permanent power.
 const suffix=Number(/\s(\d+)$/.exec(String(power.name??''))?.[1]??0);
 const field=Number(d.numbered??0),level=permanent?(suffix|| (Number.isSafeInteger(field)&&field>0?field:0)):0;
 const normal=String(d.cost??'').trim(),parsed=parseFocusCost(normal);
 const cost=level?5*level:5;
 return {cost,level,normal,minimumUse:parsed.hasFocus?parsed.min:0,variableUse:parsed.type==='variable'||(!!normal&&!parsed.hasFocus),perTurn:parsed.perTurn};
}
export function simulationCost(actor,power){
 const pricing=simulationPricing(power);if(!pricing)return null;
 const req=[...String(power.system?.prerequisites??'').matchAll(/\bRank\s+(\d+)/gi)].map(m=>Number(m[1]));
 if(rank(actor)<Math.max(1,...req)||all(actor.items).some(i=>i.type==='power'&&i.name===power.name&&i.system?.powerSet===power.system?.powerSet))return null;
 return pricing.cost;
}
async function simCatalog(){const pack=game.packs?.get?.(`${S}.powers`);if(!pack)throw Error('Compêndio Powers indisponível.');return await pack.getDocuments();}

const grid=s=>Number(s?.grid?.size)||100;
const rank=a=>Number(a?.system?.attributes?.rank?.value??0);
const choices=Object.keys(TOKEN_SIZE_DIMENSIONS);
const sourceToken=(actor,scene)=>actor?.token?.parent?.id===scene?.id?actor.token:globalThis.canvas?.tokens?.controlled?.find?.(t=>t.actor?.uuid===actor?.uuid)?.document??all(scene?.tokens).find(t=>t.actor?.uuid===actor?.uuid);
export function objectChoices(actor,natural){
 if(rank(actor)<3||!choices.includes(natural))return [];
 const powers=all(actor.items).filter(p=>!powerDisrupted(p)),grow=Math.max(0,...powers.map(growPowerLevel)),shrink=Math.max(0,...powers.map(shrinkPowerLevel));
 if(grow<2&&shrink<2)return [];
 return [...(grow>=2?availableGrowSizes(grow,natural):[]),...(shrink>=2?availableShrinkSizes(shrink,natural):[])].map(x=>x.key);
}
export function objectWithinReach(source,tile,scene){
 const g=grid(scene),reach=Math.max(0,Number(source?.actor?.system?.reach??1));
 const a={x:Number(source?.x),y:Number(source?.y),w:Number(source?.width)*g,h:Number(source?.height)*g},b={x:Number(tile?.x),y:Number(tile?.y),w:Number(tile?.width),h:Number(tile?.height)};
 if(![a.x,a.y,a.w,a.h,b.x,b.y,b.w,b.h,reach].every(Number.isFinite)||b.w<=0||b.h<=0)return false;
 return Math.hypot(Math.max(0,a.x-b.x-b.w,b.x-a.x-a.w),Math.max(0,a.y-b.y-b.h,b.y-a.y-a.h))<=reach*g+1e-6;
}
export function resizeTilePatch(tile,from,to){
 const a=TOKEN_SIZE_DIMENSIONS[from],b=TOKEN_SIZE_DIMENSIONS[to];if(!a||!b)throw Error('Categoria inválida.');
 const w=Number(tile.width),h=Number(tile.height),factor=b/a;
 if(![w,h,Number(tile.x),Number(tile.y)].every(Number.isFinite)||w<=0||h<=0)throw Error('Dimensões inválidas.');
 return {width:w*factor,height:h*factor,x:Number(tile.x)+(w-w*factor)/2,y:Number(tile.y)+(h-h*factor)/2,[`flags.${S}.nativeResizeObjectSize`]:to};
}
/** The GM creates a solid scene marker; no pre-existing Tile is required. */
export function resizePointTile(source,scene,point,to,color='#4388d4'){
 const g=Number(scene?.grid?.size),x=point?.x,y=point?.y,side=TOKEN_SIZE_DIMENSIONS[to]*g;
 if(![g,x,y,side].every(Number.isFinite)||g<=0||side<=0)throw Error('Centro ou tamanho inválido.');
 const rect=scene?.dimensions?.sceneRect;
 if(rect?.contains&&!rect.contains(x,y))throw Error('Centro fora da cena.');
 if(!objectWithinReach(source,{x:x-.5,y:y-.5,width:1,height:1},scene))throw Error('Objeto fora do Reach.');
 const tint=/^#[0-9a-f]{6}$/i.test(String(color))?String(color):'#4388d4';
 return {x:x-side/2,y:y-side/2,width:side,height:side,alpha:1,hidden:false,texture:{src:`systems/${S}/ui/resize-object-solid.png`,tint},flags:{[S]:{nativeResizeObjectSize:to,nativeResizeObjectMarker:true}}};
}
export function rebootWindow(combat,target){
 if(!combat?.started)return null;
 const turns=combat.turns??[],index=turns.findIndex(c=>c.tokenId===target.id||c.token?.id===target.id);
 if(index<0)return null;
 // End of target's next turn, or end of its current turn if already acting.
 return {combatId:combat.id,expiresRound:Number(combat.round)+(index<Number(combat.turn)?1:0),expiresTurn:index};
}
export function makeSliderState(item,state,combat=globalThis.game?.combat,worldTime=globalThis.game?.time?.worldTime){
 if(!isPowerSlider(item)||![-1,0,1].includes(state))throw Error('Estado inválido.');
 return {itemId:item.id,state,combatId:combat?.started?combat.id:null,expiresAt:combat?.started?null:Number(worldTime)+86400};
}
function selectDialog(title,content,callback){return foundry.applications.api.DialogV2.wait({window:{title},rejectClose:false,content,buttons:[{action:'confirm',label:'Confirmar',default:true,callback:(_e,b)=>callback(b.form)},{action:'cancel',label:'Cancelar',callback:()=>null}]});}
const options=(xs,fn=x=>x)=>xs.map(x=>`<option value="${esc(x.id??x)}">${esc(fn(x))}</option>`).join('');
export async function requestLot17(item){
 if(!game.user.isGM&&!game.users?.activeGM)throw Error('Um Mestre deve estar conectado.');
 const scene=globalThis.canvas?.scene,source=sourceToken(item.actor,scene);if(!source||!scene)throw Error('Selecione o token do usuário.');
 let sel={sceneId:scene.id,sourceId:source.id,itemId:item.id,kind:isPowerSlider(item)?'slider':isResizeObject(item)?'resize':isSimulatedPower(item)?'simulate':'disrupt'};
 if(sel.kind==='slider'){
  const state=await selectDialog('Power Slider — estado',`<p>O Mestre confirma uma mudança significativa de critério. Estado atual: ${sliderState(item.actor)}.</p><select name="state"><option value="0">Normal</option><option value="1">Potencializado</option><option value="-1">Enfraquecido</option></select>`,f=>Number(f.elements.state.value));if(state===null)return false;sel.state=state;
 }else if(sel.kind==='simulate'){
  if(game.multiverseD616?.automationEnabled?.('concentration')===false||controlEffect(item.actor,item.id))throw Error('Ative a Concentração e encerre a simulação anterior deste poder.');
  sel.workflow='gm-drop-v1';sel.turn=simulationTurn(game.combat);
  const master=game.users?.activeGM??game.user;
  await ChatMessage.create({speaker:{scene:scene.id,token:source.id,actor:item.actor.id,alias:item.actor.name},whisper:[...new Set([game.user.id,master.id])],content:`<p><b>${esc(item.name)}:</b> aguardando o Mestre escolher o poder. Nenhum recurso gasto.</p>`,flags:{[S]:{[REQ]:sel}}});return true;
 }else if(sel.kind==='resize'){
  const originals=choices.filter(size=>objectChoices(item.actor,size).length);
  if(!originals.length)throw Error('Resize Object exige Rank 3 e Grow 2 ou Shrink 2 disponíveis. Confira os poderes na ficha.');
  const initial=originals.includes('average')?'average':originals[0];
  const natural=await selectDialog('Resize Object — tamanho atual',`<p>Informe o tamanho original do objeto (Average por padrão). Nenhum Tile existente é necessário.</p><select name="size">${options([initial,...originals.filter(x=>x!==initial)])}</select>`,f=>f.elements.size.value);if(!natural)return false;
  const allowed=objectChoices(item.actor,natural);if(!allowed.length)throw Error('Nenhum tamanho permitido para este objeto.');
  const to=await selectDialog('Resize Object — novo tamanho',`<p>Escolha o tamanho final do objeto. Será criado um Tile sólido na cor do usuário.</p><select name="size">${options(allowed)}</select>`,f=>f.elements.size.value);if(!to)return false;
  if(!canvas?.app?.view)throw Error('Cena indisponível para selecionar o objeto.');
  ui.notifications?.info?.('Resize Object: clique no centro do objeto; Esc cancela.');
  const point=await new Promise(resolve=>captureCanvasCircle({view:canvas.app.view,renderer:canvas.app.renderer,stage:canvas.stage,doc:document,win:window,hooks:Hooks,onFinish:resolve,onCancel:()=>resolve(null)}));if(!point)return false;
  resizePointTile(source,scene,point,to);Object.assign(sel,{point,from:natural,to});
 }else{
  if(!game.combat?.started)throw Error('Disrupt Electronics: automação de reinicialização disponível em combate; fora dele, Mestre resolve.');
  const targets=all(scene.tokens).filter(t=>t.actor&&t.id!==source.id&&(game.user.isGM||!t.hidden)&&rebootWindow(game.combat,t)&&all(t.actor.items).some(p=>p.type==='power'));
  if(!targets.length)throw Error('Nenhum alvo elegível no combate.');
  const id=await selectDialog('Disrupt Electronics — alvo',`<p>Escolha o personagem cujos eletrônicos você atravessou. O Mestre confirma a passagem e a dependência tecnológica.</p><select name="target">${options(targets,t=>t.name)}</select>`,f=>f.elements.target.value);if(!id)return false;
  const target=scene.tokens.get(id),powers=all(target.actor.items).filter(p=>p.type==='power'&&!powerDisrupted(p));if(!powers.length)throw Error('Nenhum poder disponível.');
  const ids=await selectDialog('Disrupt Electronics — poderes tecnológicos',powers.map(p=>`<label style="display:block"><input type="checkbox" name="power" value="${esc(p.id)}"> ${esc(p.name)}</label>`).join(''),f=>Array.from(f.querySelectorAll('[name=power]:checked'),e=>e.value));if(!ids?.length)return false;Object.assign(sel,{targetId:id,powerIds:ids,combatId:game.combat.id,round:game.combat.round,turn:game.combat.turn});
 }
 await ChatMessage.create({speaker:{scene:scene.id,token:source.id,actor:item.actor.id,alias:item.actor.name},content:`<p><b>${esc(item.name)}:</b> solicitação ao Mestre. Nenhum recurso gasto ainda.</p>`,flags:{[S]:{[REQ]:sel}}});return true;
}
export function validateLot17(item,sel,scene,source,combat,simPower){
 if(!item||!isLot17(item)||source?.actor?.uuid!==item.actor?.uuid||source.id!==sel.sourceId||scene.id!==sel.sceneId||powerDisrupted(item))throw Error('Origem ou poder inválido.');
 if(sel.kind==='slider'&&isPowerSlider(item))return {cost:0,state:makeSliderState(item,sel.state,combat)};
 if(sel.kind==='simulate'&&isSimulatedPower(item)){
  const cost=simulationCost(item.actor,simPower);
  if(cost===null||simPower.id!==sel.powerId)throw Error('Poder simulado indisponível: confira o Rank exigido e os poderes já possuídos.');
  if(globalThis.game?.multiverseD616?.automationEnabled?.('concentration')===false)throw Error('Ative a automação de Concentração.');
  if(controlEffect(item.actor,item.id))throw Error('Encerre a simulação anterior deste poder.');
  if(getConcentrationLevel(item.actor)>=Math.min(rank(item.actor),6))throw Error('Limite de Concentração atingido. Encerre uma Concentração primeiro.');
  const requiredRank=item.name==='Power Cosmic'?5:2;
  // A GM may explicitly approve an already-owned source power below its own Rank requirement.
  // The simulated power's Rank and the concentration limit are never waived.
  return {cost,power:simPower,pricing:simulationPricing(simPower),requiredRank,rankOverride:rank(item.actor)<requiredRank};
 }
 if(sel.kind==='resize'&&isResizeObject(item)){
  if(sel.point){if(!objectChoices(item.actor,sel.from).includes(sel.to))throw Error('Tamanho inválido para Grow/Shrink disponíveis.');return {cost:10,tileData:resizePointTile(source,scene,sel.point,sel.to)};}
  const tile=scene.tiles?.get?.(sel.tileId);if(!tile||!objectWithinReach(source,tile,scene)||!objectChoices(item.actor,sel.from).includes(sel.to)||(tile.flags?.[S]?.nativeResizeObjectSize&&tile.flags[S].nativeResizeObjectSize!==sel.from))throw Error('Objeto, Reach ou tamanho inválido.');
  return {cost:10,tile,patch:resizeTilePatch(tile,sel.from,sel.to)};
 }
 if(sel.kind==='disrupt'&&isDisruptElectronics(item)){
  const target=scene.tokens?.get?.(sel.targetId),ids=Array.isArray(sel.powerIds)?[...new Set(sel.powerIds)]:[],window=target&&rebootWindow(combat,target);
  if(!window||target.id===source.id||combat.id!==sel.combatId||combat.round!==sel.round||combat.turn!==sel.turn||!ids.length||ids.some(id=>{const p=target.actor?.items?.get?.(id);return p?.type!=='power'||powerDisrupted(p);}))throw Error('Alvo, poderes ou turno inválidos.');
  return {cost:5,target,ids,window};
 }
 throw Error('Solicitação inválida.');
}
const locks=new Set();
export async function resolveLot17(message,{confirm=null,post=data=>ChatMessage.create(data),simulationOffer=null}={}){
 if(!gm())throw Error('Somente o Mestre ativo.');
 if(message.getFlag(S,DONE)||locks.has(message.id))return false;locks.add(message.id);
 let actorLock,targetLock;
 try{
  const original=message.getFlag(S,REQ);
  if(original?.workflow==='gm-drop-v1'&&!simulationOffer)throw Error('Aguardando escolha do Mestre e aprovação do jogador.');
  const sel=simulationOffer?{...original,powerId:simulationOffer.powerId}:original,scene=game.scenes?.get?.(sel?.sceneId),source=scene?.tokens?.get?.(sel?.sourceId),actor=source?.actor,item=actor?.items?.get?.(sel?.itemId),author=message.author??message.user;
  if(!actor||message.speaker?.scene!==scene.id||message.speaker?.token!==source.id||message.speaker?.actor!==actor.id||(!author?.isGM&&!actor.testUserPermission?.(author,'OWNER')))throw Error('Solicitação não autorizada.');
  actorLock=actor.uuid;if(locks.has(actorLock)){actorLock=null;throw Error('Outra resolução em andamento.');}locks.add(actorLock);
  const simPower=sel.kind==='simulate'?(await simCatalog()).find(p=>p.id===sel.powerId):null;
  let ctx=validateLot17(item,sel,scene,source,game.combat,simPower);
  if(simulationOffer)validateSimulationApproval(original,simulationOffer,ctx,game.combat);
  const targetKey=ctx.tile?`Tile.${scene.id}.${ctx.tile.id}`:ctx.target?.actor?.uuid;
  if(targetKey&&targetKey!==actorLock){if(locks.has(targetKey))throw Error('Outra resolução neste alvo está em andamento.');targetLock=targetKey;locks.add(targetLock);}
  if(ctx.rankOverride&&!confirm)throw Error(`${item.name} exige Rank ${ctx.requiredRank}; exceção requer confirmação explícita do Mestre.`);
  const rankOverrideApproved=!!ctx.rankOverride;
  if(confirm&&!await confirm({item,sel,ctx}))return false;
  ctx=validateLot17(item,sel,scene,source,game.combat,simPower);
  if(simulationOffer)validateSimulationApproval(original,simulationOffer,ctx,game.combat);
  if(ctx.rankOverride&&!rankOverrideApproved)throw Error('Rank mudou; confirme novamente a exceção.');
  if(sel.kind==='slider'){await actor.setFlag(S,SLIDER,ctx.state);}
  else{
   const payment=validateFocusSpend(actor,ctx.cost);if(!payment.ok)throw Error(payment.reason);
   const tracker=game.multiverseD616?.turnTracker,combat=game.combat,tracked=!!combat?.started&&game.multiverseD616?.automationEnabled?.('turnActions')!==false;
   let reserved=false,paid=false,createdConc=null,createdCopy=null;
   try{
    if(tracked){reserved=await tracker?.trackItemUse?.(item,'action',null,null,{receipt:true});if(!reserved)throw Error('Ação Padrão indisponível.');}
    await actor.update({'system.focus.value':focusAvailable(actor)-ctx.cost});paid=true;
    if(sel.kind==='resize'){if(ctx.tileData){const data=resizePointTile(source,scene,sel.point,sel.to,author?.color?.toString?.());const created=await scene.createEmbeddedDocuments('Tile',[data]);if(!created?.length)throw Error('Tile não criado.');}else await ctx.tile.update(ctx.patch);}
    else if(sel.kind==='simulate'){
     // Use source item's real id/uuid to make the existing concentration tracker
     // own cleanup. Its catalog duration remains Varies; only this use is Concentration.
     const proxy={id:item.id,uuid:item.uuid,name:item.name,img:item.img,system:{description:item.system.description,duration:'Concentration'},effects:[]};
     const concOk=await handleConcentrationOnUse(actor,proxy);createdConc=controlEffect(actor,item.id);if(!concOk||!createdConc)throw Error('Concentração não criada.');
     const mark={version:1,sceneId:scene.id,sourceTokenId:source.id,sourceActorUuid:actor.uuid,sourceItemId:item.id,sourceEffectId:createdConc.id,activationId:message.id,targetItemId:ctx.power.id,allPowers:false};
     await createdConc.setFlag(S,CONTROL,{...mark,kind:'copy',targetTokenId:source.id,targetActorUuid:actor.uuid});
     [createdCopy]=await actor.createEmbeddedDocuments('Item',[copiedItemData(ctx.power,mark)]);if(!createdCopy)throw Error('Cópia temporária não criada.');
    }else {const created=await ctx.target.actor.createEmbeddedDocuments('ActiveEffect',[{name:'Disrupt Electronics — reiniciando',img:item.img,disabled:false,changes:[],flags:{[S]:{[DISRUPTED]:{...ctx.window,itemIds:ctx.ids}}}}]);if(!created?.length)throw Error('Reinicialização não criada.');}
   }catch(e){if(createdCopy&&actor.items.get(createdCopy.id))await actor.deleteEmbeddedDocuments('Item',[createdCopy.id]);if(createdConc&&actor.effects.get(createdConc.id))await actor.deleteEmbeddedDocuments('ActiveEffect',[createdConc.id]);if(paid)await actor.update({'system.focus.value':focusAvailable(actor)+ctx.cost});if(reserved){const c=all(combat.combatants).find(c=>c.actor?.uuid===actor.uuid);if(c)await tracker.refundAction(c,reserved);}throw e;}
  }
  await message.setFlag(S,DONE,true);
  await post({speaker:message.speaker,content:`<p><b>${esc(item.name)}:</b> ${sel.kind==='slider'?['Enfraquecido','Normal','Potencializado'][sel.state+1]:sel.kind==='simulate'?`${esc(ctx.power.name)} simulado por Concentração; ${ctx.cost} Focus pela simulação. Use o poder normalmente com seus custos originais, quando houver.${ctx.rankOverride?` Exceção de Rank ${ctx.requiredRank} autorizada pelo Mestre.`:''}`:sel.kind==='resize'?`objeto redimensionado (${esc(sel.from)} → ${esc(sel.to)}). 10 Focus.`:`${ctx.ids.length} poderes em reinicialização. 5 Focus. Efeitos especializados: Mestre resolve.`}</p>`});return true;
 }finally{locks.delete(message.id);if(actorLock)locks.delete(actorLock);if(targetLock)locks.delete(targetLock);}
}
/** New two-party simulation workflow. The GM's private offer is authoritative;
 * the player's authored reply is consent, not a source of price or item data. */
export const simulationTurn=combat=>combat?.started?`${combat.id}:${combat.round}:${combat.turn}`:null;
export function validateSimulationApproval(req,offer,ctx,combat){
 if(req?.workflow!=='gm-drop-v1'||!offer||req.turn!==simulationTurn(combat)||offer.turn!==req.turn)throw Error('O turno mudou. Faça uma nova solicitação.');
 if(offer.powerId!==ctx.power?.id||offer.cost!==ctx.cost||offer.rankOverride!==ctx.rankOverride)throw Error('O poder, custo ou Rank mudou. Solicite novamente.');
 if(offer.sourceId!==req.sourceId||offer.sceneId!==req.sceneId||offer.itemId!==req.itemId)throw Error('Origem da proposta alterada.');
 return true;
}
const authorOf=m=>m?.author??m?.user;
const isNewSimulation=m=>m?.getFlag?.(S,REQ)?.workflow==='gm-drop-v1';
const simulationWindows=new Set(),replyLocks=new Set();
function simulationContext(message){
 const req=message?.getFlag?.(S,REQ),scene=game.scenes?.get?.(req?.sceneId),source=scene?.tokens?.get?.(req?.sourceId),actor=source?.actor,item=actor?.items?.get?.(req?.itemId),author=authorOf(message);
 if(!isNewSimulation(message)||req.kind!=='simulate'||!scene||!source||!actor||!isSimulatedPower(item)||powerDisrupted(item)||!author||message.speaker?.scene!==scene.id||message.speaker?.token!==source.id||message.speaker?.actor!==actor.id||(!author.isGM&&!actor.testUserPermission?.(author,'OWNER')))throw Error('Solicitação de simulação inválida.');
 if(req.turn!==simulationTurn(game.combat))throw Error('O turno mudou. Faça uma nova solicitação.');
 return {req,scene,source,actor,item,author};
}
function plain(html){
 if(typeof DOMParser==='undefined')return String(html??'').replace(/<[^>]*>/g,' ');
 return new DOMParser().parseFromString(String(html??''),'text/html').body.textContent??'';
}
export function simulationCostPreview(power){
 const pricing=simulationPricing(power);if(!pricing)return '';
 const {cost,level,normal,minimumUse,variableUse,perTurn}=pricing;
 if(level)return `<p><b>Simulação:</b> ${cost} Focus (5 × ${level}). O poder permanece disponível enquanto a Concentração estiver ativa.</p>`;
 return `<p><b>Simulação:</b> ${cost} Focus na aprovação.${normal?` <b>Custo de utilização:</b> ${esc(normal)} — pago separadamente quando o poder for usado, conforme sua automação.${minimumUse?` <b>Total ${variableUse||perTurn?'mínimo ':''}da simulação e ${perTurn?'primeiro período':'primeiro uso'}:</b> ${cost+minimumUse} Focus.`:''}`:' Sem custo de Focus indicado no compêndio para o uso.'}</p>`;
}
function powerPreview(power){
 const d=power.system??{};
 return `<p><b>${esc(power.name)}</b> — ${esc(d.powerSet)}</p><p><b>Pré-requisitos:</b> ${esc(plain(d.prerequisites)||'—')}</p><p><b>Ação:</b> ${esc(d.action||'—')} · <b>Duração original:</b> ${esc(d.duration||'—')} · <b>Custo original:</b> ${esc(d.cost||'—')}</p><p>${esc(plain(d.description))}</p><p>${esc(plain(d.effect))}</p>${simulationCostPreview(power)}`;
}
export function droppedSimulationId(data){
 const prefix=`Compendium.${S}.powers.Item.`;
 return data?.type==='Item'&&typeof data.uuid==='string'&&data.uuid.startsWith(prefix)&&/^[A-Za-z0-9]+$/.test(data.uuid.slice(prefix.length))?data.uuid.slice(prefix.length):null;
}
async function chooseSimulation(message,context){
 const {req,actor,item,scene,source}=context;
 let selected=null,loading=false,sequence=0;
 return foundry.applications.api.DialogV2.wait({window:{title:`${item.name} — escolha do Mestre`},position:{width:520},modal:false,rejectClose:false,
 content:`<p><b>${esc(actor.name)}</b> solicitou uma simulação. Arraste um poder do compêndio <b>Powers</b> para a área abaixo.</p><div data-sim-drop style="border:2px dashed #888;border-radius:6px;min-height:90px;padding:16px;text-align:center;display:grid;place-items:center">Solte o poder aqui</div><div data-sim-preview style="max-height:260px;overflow:auto;margin-top:10px"></div><p>O jogador deverá aprovar a proposta. Ação Padrão e Concentração só serão gastas após a aprovação.</p>`,
 render:(_event,dialog)=>{
  const root=dialog.element,zone=root.querySelector('[data-sim-drop]'),preview=root.querySelector('[data-sim-preview]'),send=root.querySelector('button[data-action="send"]');
  if(!zone||zone.dataset.bound)return;zone.dataset.bound='1';if(send)send.disabled=!selected;
  zone.addEventListener('dragover',e=>{e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='copy';zone.style.borderColor='#478bde';});
  zone.addEventListener('dragleave',()=>{zone.style.borderColor='#888';});
  zone.addEventListener('drop',async e=>{
   e.preventDefault();e.stopPropagation();zone.style.borderColor='#888';const attempt=++sequence;selected=null;loading=true;if(send)send.disabled=true;preview.textContent='Verificando poder…';
   try{
    let data;try{data=JSON.parse(e.dataTransfer.getData('text/plain'));}catch{throw Error('Arraste um Item do compêndio Powers.');}
    const id=droppedSimulationId(data);if(!id)throw Error('Arraste um poder diretamente do compêndio Powers do sistema.');
    const pack=game.packs?.get?.(`${S}.powers`),power=await pack?.getDocument?.(id);if(attempt!==sequence)return;
    const ctx=validateLot17(item,{...req,powerId:id},scene,source,game.combat,power);
    if(req.turn!==simulationTurn(game.combat))throw Error('O turno mudou. Faça uma nova solicitação.');
    const payment=validateFocusSpend(actor,ctx.cost);if(!payment.ok)throw Error(payment.reason);
    selected={powerId:id,cost:ctx.cost,rankOverride:ctx.rankOverride,turn:req.turn,sceneId:req.sceneId,sourceId:req.sourceId,itemId:req.itemId};
    zone.textContent=power.name;preview.innerHTML=powerPreview(power)+`<p><b>Custo da simulação: ${ctx.cost} Focus</b> · 1 Ação Padrão · 1 Concentração</p>${ctx.rankOverride?`<p><b>Exceção de mesa:</b> ${esc(item.name)} exige Rank ${ctx.requiredRank}; enviar a proposta autoriza expressamente este uso.</p>`:''}`;
    if(send)send.disabled=false;
   }catch(error){if(attempt!==sequence)return;zone.textContent='Solte outro poder aqui';preview.textContent=String(error.message??error);}
   finally{if(attempt===sequence)loading=false;}
  });
 },buttons:[{action:'send',label:'Enviar ao jogador',default:true,callback:()=>loading?null:selected},{action:'cancel',label:'Cancelar',callback:()=>null}]});
}
async function openSimulationGM(message){
 if(!gm()||message.getFlag(S,DONE)||message.getFlag(S,OFFER_ID)||simulationWindows.has(message.id))return;
 simulationWindows.add(message.id);
 try{
  const context=simulationContext(message),{req,actor,item,author}=context;
  const choice=await chooseSimulation(message,context);
  if(!choice){await message.setFlag(S,DONE,'cancelled');await message.update({content:`<p><b>${esc(item.name)}:</b> solicitação cancelada pelo Mestre. Nenhum recurso gasto.</p>`});return;}
  if(message.getFlag(S,DONE)||message.getFlag(S,OFFER_ID))return;
  const fresh=simulationContext(message),power=await game.packs.get(`${S}.powers`).getDocument(choice.powerId),ctx=validateLot17(fresh.item,{...fresh.req,powerId:choice.powerId},fresh.scene,fresh.source,game.combat,power);
  validateSimulationApproval(req,choice,ctx,game.combat);const payment=validateFocusSpend(actor,ctx.cost);if(!payment.ok)throw Error(payment.reason);
  const offer={...choice,requestId:message.id,requesterId:author.id,sourceName:item.name,actorName:actor.name,preview:powerPreview(power),powerName:power.name,focusBefore:focusAvailable(actor),concentration:getConcentrationLevel(actor),rank:rank(actor)};
  const proposal=await ChatMessage.create({speaker:message.speaker,whisper:[...new Set([author.id,game.user.id])],content:`<p><b>${esc(item.name)} — proposta do Mestre:</b> ${esc(power.name)} · ${ctx.cost} Focus. Aguardando aprovação do jogador.</p>`,flags:{[S]:{[OFFER]:offer}}});
  await message.setFlag(S,OFFER_ID,proposal.id);
 }catch(e){ui.notifications?.warn?.(e.message);console.warn('[D616] Simulação — Mestre',e);}
 finally{simulationWindows.delete(message.id);}
}
async function openSimulationPlayer(message){
 const offer=message.getFlag(S,OFFER);
 if(!offer||!authorOf(message)?.isGM||game.user.id!==offer.requesterId||message.getFlag(S,DONE)||simulationWindows.has(message.id))return;
 simulationWindows.add(message.id);
 try{
  const approved=await foundry.applications.api.DialogV2.wait({window:{title:`${offer.sourceName} — aprovar simulação`},position:{width:520},rejectClose:false,content:`<p><b>${esc(offer.actorName)}</b> — poder escolhido pelo Mestre:</p><div style="max-height:300px;overflow:auto">${offer.preview}</div><hr><p><b>Focus: ${offer.cost}</b> (${offer.focusBefore} → ${offer.focusBefore-offer.cost})</p><p><b>Recursos:</b> 1 Ação Padrão em combate e 1 Concentração (${offer.concentration} → ${offer.concentration+1}/${Math.min(offer.rank,6)}).</p><p>O poder será adicionado temporariamente à ficha/HUD, com suas automações existentes. A aprovação não executa o poder; utilize-o normalmente e pague seu custo original, quando houver. Ao encerrar a Concentração da simulação, ele será removido.</p>`,buttons:[{action:'approve',label:'Aprovar e pagar',default:true,callback:()=>true},{action:'reject',label:'Recusar',callback:()=>false}]});
  if(message.getFlag(S,DONE))return;
  // Closing without choosing is equivalent to refusal, never consent.
  const master=game.users?.activeGM;if(!master)throw Error('Um Mestre deve estar conectado.');
  await ChatMessage.create({speaker:message.speaker,whisper:[...new Set([game.user.id,master.id])],content:`<p>${esc(offer.sourceName)}: ${approved===true?'aprovação enviada':'proposta recusada'}.</p>`,flags:{[S]:{[REPLY]:{offerId:message.id,approved:approved===true}}}});
 }catch(e){ui.notifications?.warn?.(e.message);console.warn('[D616] Simulação — jogador',e);}
 finally{simulationWindows.delete(message.id);}
}
export async function processSimulationReply(reply,user,{post=data=>ChatMessage.create(data)}={}){
 if(!gm())return false;
 const response=reply?.getFlag?.(S,REPLY),proposal=game.messages?.get?.(response?.offerId),offer=proposal?.getFlag?.(S,OFFER),request=game.messages?.get?.(offer?.requestId);
 if(!offer||!request||!authorOf(proposal)?.isGM||!user||authorOf(reply)?.id!==user.id||offer.requesterId!==user.id||authorOf(request)?.id!==user.id||typeof response.approved!=='boolean'||!isNewSimulation(request))return false;
 if(proposal.getFlag(S,DONE)||request.getFlag(S,DONE)||replyLocks.has(request.id)||(request.getFlag(S,OFFER_ID)!==proposal.id&&(request.getFlag(S,OFFER_ID)||!simulationWindows.has(request.id))))return false;
 replyLocks.add(request.id);
 let status='rejected',detail='Proposta recusada. Nenhum recurso gasto.';
 try{
  if(response.approved){
   const {req,scene,source,item}=simulationContext(request),power=await game.packs.get(`${S}.powers`).getDocument(offer.powerId),ctx=validateLot17(item,{...req,powerId:offer.powerId},scene,source,game.combat,power);
   validateSimulationApproval(req,offer,ctx,game.combat);
   const done=await resolveLot17(request,{simulationOffer:offer,confirm:async()=>true,post});if(!done)throw Error('Solicitação já em resolução.');
   status='approved';detail=`${offer.powerName} simulado. ${offer.cost} Focus gastos.`;
  }
 }catch(e){if(request.getFlag(S,DONE)===true){status='approved';detail=`${offer.powerName} simulado. ${offer.cost} Focus gastos.`;}else detail=`Não foi possível concluir: ${e.message??e}`;console.warn('[D616] Simulação — resolução',e);}
 try{
  await proposal.setFlag(S,DONE,status);
  if(!request.getFlag(S,DONE))await request.setFlag(S,DONE,status);
  await proposal.update({content:`<p><b>${esc(offer.sourceName)}:</b> ${esc(detail)}</p>`});
  await request.update({content:`<p><b>${esc(offer.sourceName)}:</b> ${esc(detail)}</p>`});
  return status==='approved';
 }finally{replyLocks.delete(request.id);}
}
function registerSimulationHooks(hooks){
 hooks.on('createChatMessage',(message,_options,userId)=>{
  const user=game.users?.get?.(userId);if(!user||authorOf(message)?.id!==user.id)return;
  if(gm()&&isNewSimulation(message))void openSimulationGM(message);
  if(message.getFlag(S,OFFER)&&user.isGM)void openSimulationPlayer(message);
  if(gm()&&message.getFlag(S,REPLY))void processSimulationReply(message,user).catch(e=>console.warn('[D616] Simulação',e));
 });
 // The private cards allow reopening a pending dialog after a reload.
 hooks.on('renderChatMessageHTML',(message,html)=>{
  if(message.getFlag(S,DONE))return;
  const offer=message.getFlag(S,OFFER),masterChoice=gm()&&isNewSimulation(message)&&!message.getFlag(S,OFFER_ID),playerChoice=offer&&authorOf(message)?.isGM&&offer.requesterId===game.user.id;
  if(!masterChoice&&!playerChoice)return;
  const parent=html?.querySelector?.('.message-content');if(!parent||parent.querySelector('.m616-simulation-open'))return;
  const button=document.createElement('button');button.type='button';button.className='m616-simulation-open';button.textContent=masterChoice?'Escolher poder (Mestre)':'Revisar proposta';parent.append(button);button.addEventListener('click',()=>void(masterChoice?openSimulationGM(message):openSimulationPlayer(message)));
 });
}
let queue=Promise.resolve();
export function syncLot17(){const job=queue.catch(()=>{}).then(async()=>{
 if(!gm())return;const actors=new Map(all(game.actors).map(a=>[a.uuid,a]));for(const scene of all(game.scenes))for(const t of all(scene.tokens))if(t.actor)actors.set(t.actor.uuid,t.actor);
 for(const actor of actors.values()){
  if(actor.flags?.[S]?.[SLIDER]&&sliderState(actor)===0&&actor.flags[S][SLIDER].state!==0)await actor.unsetFlag(S,SLIDER);
  const expired=all(actor.effects).filter(e=>e.flags?.[S]?.[DISRUPTED]&&!disruptionActive(e.flags[S][DISRUPTED]));
  if(expired.length)await actor.deleteEmbeddedDocuments('ActiveEffect',expired.map(e=>e.id));
 }
 });queue=job.catch(()=>{});return job;}
export function registerLot17Hooks(hooks=globalThis.Hooks){
 registerSimulationHooks(hooks);
 hooks.on('renderChatMessageHTML',(message,html)=>{if(!gm()||!message.getFlag(S,REQ)||message.getFlag(S,DONE)||message.getFlag(S,REQ)?.workflow==='gm-drop-v1')return;const parent=html?.querySelector?.('.message-content');if(!parent||parent.querySelector('.m616-lot17'))return;const b=document.createElement('button');b.type='button';b.className='m616-lot17 m616-gm-confirm';b.textContent='Confirmar efeito especial (Mestre)';parent.append(b);b.addEventListener('click',async()=>{b.disabled=true;try{await resolveLot17(message,{confirm:({item,sel,ctx})=>foundry.applications.api.DialogV2.confirm({window:{title:item.name+' — Mestre'},rejectClose:false,content:`<p>${esc(item.actor.name)}: ${sel.kind==='slider'?`Confirma mudança significativa do critério para ${['Enfraquecido','Normal','Potencializado'][sel.state+1]}?`:sel.kind==='simulate'?`Confirma simulação temporária de ${esc(ctx.power.name)}?${ctx.rankOverride?` <b>Exceção de mesa: ${esc(item.name)} exige Rank ${ctx.requiredRank}, mas o personagem tem Rank ${rank(item.actor)}. Ao confirmar, você autoriza expressamente esta utilização.</b>`:''}`:sel.kind==='resize'?`Confirma ${ctx.tileData?'criação de marcador sólido no ponto escolhido':`objeto ${esc(ctx.tile.texture?.src?.split('/').pop()??ctx.tile.id)}`} elegível, categoria ${esc(sel.from)} → ${esc(sel.to)} e alcance?`:`Confirma travessia dos eletrônicos de ${esc(ctx.target.name)} e que estes poderes dependem da tecnologia: ${ctx.ids.map(id=>esc(ctx.target.actor.items.get(id)?.name)).join(', ')}?`}</p><p>Custo: ${ctx.cost} Focus.</p>`})});}catch(e){ui.notifications?.warn?.(e.message);console.warn('[D616] Lote 17',e);}finally{b.disabled=false;}});});
 for(const event of ['updateCombat','deleteCombat','updateWorldTime','deleteItem','canvasReady'])hooks.on(event,()=>void syncLot17().catch(e=>console.warn('[D616] Lote 17 cleanup',e)));
 void syncLot17().catch(e=>console.warn('[D616] Lote 17 startup',e));
}
