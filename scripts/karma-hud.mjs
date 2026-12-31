import {hasElementalForm} from './elemental-form.mjs';
/** Karma utility. GM is authoritative for all combat/assisted recovery requests. */
import {automationEnabled} from './automation-settings.mjs';
import {getMarvelOutcome} from './power-conditions.mjs';
const S='multiverse-d616', REQUEST='nativeKarmaRequest', DONE='nativeKarmaResult';
const modes={edge:'Vantagem (Edge)',trouble:'Desvantagem (Trouble)',health:'Recuperar Health',focus:'Recuperar Focus'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const all=c=>Array.from(c?.contents??c?.values?.()??c??[]);
const owner=(a,u)=>!!a&&(!!u?.isGM||!!a.testUserPermission?.(u,globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER??3));
const primary=()=>!!game.user?.isGM&&(!game.users?.activeGM||game.users.activeGM.id===game.user.id);
const points=a=>Number(a?.system?.karma?.value??0);
const abilityFor=m=>m==='health'?'res':'vig';
const isRecovery=m=>m==='health'||m==='focus';
const unavailable=a=>['health','focus'].some(k=>{if(k==='health'&&hasElementalForm(a))return false;const p=a?.system?.[k];return Number(p?.max)>0&&Number(p?.value)<=-Number(p.max);});
const deficit=(a,m)=>Number(a?.system?.[m]?.value)<Number(a?.system?.[m]?.max);
const down=a=>['health','focus'].some(k=>Number(a?.system?.[k]?.value)<=0);
export function karmaRecoveryAmount({success,fantastic,marvel,rank,ability}){
 if(!success)return 0;
 const face=Number(marvel)===1?6:Number(marvel);
 if(!Number.isFinite(face)||face<2||face>6||!Number.isFinite(Number(rank))||!Number.isFinite(Number(ability)))return 0;
 return Math.max(0,face*Math.max(1,Number(rank))+Number(ability))*(fantastic?2:1);
}
export function karmaRecoveryDelta(pool,amount){
 const before=Number(pool?.value),maximum=Number(pool?.max);
 if(!Number.isFinite(before)||!Number.isFinite(maximum)||!Number.isFinite(amount)||maximum<=0)return 0;
 return Math.max(0,Math.min(maximum-before,amount));
}
export function karmaReach(source,target,scene){
 const size=Number(scene?.grid?.size)||100;
 const gap=(a,aw,b,bw)=>Math.max(0,Math.abs((a+aw*size/2)-(b+bw*size/2))-(aw+bw-2)*size/2);
 return Math.hypot(gap(Number(source.x),Number(source.width??1),Number(target.x),Number(target.width??1)),gap(Number(source.y),Number(source.height??1),Number(target.y),Number(target.height??1)))/size;
}
function validate({payer,target,mode,sourceToken,targetToken,scene,user}){
 if(!Object.hasOwn(modes,mode)||!owner(payer,user)||payer.type==='vehicle')throw Error('Personagem ou uso de Karma inválido.');
 if(!Number.isFinite(points(payer))||points(payer)<1)throw Error('Sem Karma disponível.');
 if(!isRecovery(mode))return;
 if(!target||target.type==='vehicle'||unavailable(payer)||unavailable(target))throw Error('Recuperação indisponível para personagem morto ou mentalmente destruído.');
 if(!deficit(target,mode))throw Error('O recurso já está no máximo.');
 if(target.uuid!==payer.uuid){
  if(!sourceToken||!targetToken||!scene||sourceToken.actor?.uuid!==payer.uuid||targetToken.actor?.uuid!==target.uuid)throw Error('Selecione os tokens na mesma cena.');
  if(!down(target))throw Error('A recuperação de aliado exige um personagem inconsciente ou desmoralizado.');
  if(mode==='health'&&karmaReach(sourceToken,targetToken,scene)>Number(payer.system?.reach??1)+1e-6)throw Error('O aliado está fora do Reach.');
  if(Number(payer.system?.health?.value)<=0)throw Error('Um personagem inconsciente não pode auxiliar outro.');
 }
}
function combatAction(payer,sourceToken){
 if(!game.combat?.started)return null;
 const c=game.combat.combatant;
 if(!c||c.actor?.uuid!==payer.uuid||(sourceToken&&c.tokenId&&c.tokenId!==sourceToken.id))throw Error('Recuperação exige uma Ação Padrão no próprio turno.');
 if(!automationEnabled('turnActions'))return null;
 const tracker=game.multiverseD616?.turnTracker,state=tracker?.getState?.(c);
 if(!state||Number(state.actionUsed)>=Number(state.actionMax)||!tracker?.consumeAction)throw Error('Não há Ação Padrão disponível.');
 return c;
}
function turnKey(){const c=game.combat;return c?.started?`${c.id}:${c.round}:${c.turn}:${c.combatant?.id}`:null;}
function legacyPrompt(req){
 if(!req.promptId)return null;
 const m=game.messages?.get?.(req.promptId),data=m?.getFlag?.(S,'nativeKarmaLegacyPrompt');
 if(!m||!m.author?.isGM||data?.actorUuid!==req.actorUuid||data?.mode!==req.mode||data?.turnKey!==turnKey()||m.getFlag(S,'nativeKarmaLegacyUsed'))throw Error('Esta solicitação de recuperação já não está disponível.');
 return m;
}
function context(req,user){
 if(isRecovery(req.mode)&&req.turnKey!==turnKey())throw Error('O turno mudou. Tente novamente.');
 const scene=game.scenes?.get?.(req.sceneId),sourceToken=scene?.tokens?.get?.(req.sourceTokenId),targetToken=scene?.tokens?.get?.(req.targetTokenId);
 const payer=sourceToken?.actor??game.actors?.get?.(req.actorId);
 if(!payer||payer.uuid!==req.actorUuid)throw Error('Personagem não encontrado.');
 const target=req.targetTokenId?targetToken?.actor:payer;
 return {payer,target,mode:req.mode,sourceToken,targetToken,scene,user};
}
// Serialize all spends on the authoritative client, including legacy recovery prompts.
let queue=Promise.resolve();
const serial=fn=>{const p=queue.then(fn);queue=p.catch(()=>{});return p;};
async function execute(ctx){
 validate(ctx);
 const {payer,target,mode,sourceToken}=ctx;
 if(!isRecovery(mode)){
  await payer.update({'system.karma.value':points(payer)-1});
  await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:payer}),content:`<p><b>Karma:</b> ${esc(payer.name)} gastou 1 ponto para ${modes[mode]}. Aplique no teste correspondente (uma vez por teste). Restante: ${points(payer)}.</p>`});
  return;
 }
 const c=combatAction(payer,sourceToken),abilityKey=abilityFor(mode),initialTurn=turnKey();
 const ability=Number(target.system?.abilities?.[abilityKey]?.value??0),rank=Number(target.system?.attributes?.rank?.value??1);
 const roll=new CONFIG.Dice.MarvelMultiverseRoll(`{1d6,1dm,1d6}+@${abilityKey}.value`,target.getRollData());
 await roll.evaluate({});
 const outcome=getMarvelOutcome(roll,10),marvel=roll.dice?.[1]?.results?.find(r=>r.active&&!r.discarded)?.result??roll.dice?.[1]?.result;
 const amount=karmaRecoveryAmount({success:outcome?.success,fantastic:outcome?.fantastic,marvel,rank,ability});
 validate(ctx); // read live values after evaluation
 const actualCombatant=combatAction(payer,sourceToken);
 if(initialTurn!==turnKey()||c?.id!==actualCombatant?.id)throw Error('O turno mudou. Tente novamente.');
 const before=Number(target.system[mode].value),delta=karmaRecoveryDelta(target.system[mode],amount),karma=points(payer);
 const actionReceipt=c?await game.multiverseD616.turnTracker.consumeAction(c,{receipt:true}):null;
 if(c&&!actionReceipt)throw Error('Ação Padrão indisponível.');
 try{
  if(payer.uuid===target.uuid)await payer.update({'system.karma.value':karma-1,...(delta?{[`system.${mode}.value`]:before+delta}:{})});
  else{
   await payer.update({'system.karma.value':karma-1});
   try{if(delta)await target.update({[`system.${mode}.value`]:before+delta});}
   catch(error){await payer.update({'system.karma.value':karma});throw error;}
  }
 }catch(error){if(c)await game.multiverseD616.turnTracker.refundAction?.(c,actionReceipt);throw error;}
 const label=`Karma — ${modes[mode]} (${abilityKey==='res'?'Resilience':'Vigilance'} TN 10)`;
 const result=`${outcome?.label??'FALHA'} — ${target.name}: +${delta} ${mode==='health'?'Health':'Focus'} (calculado ${amount}).`;
 await roll.toMessage({speaker:ChatMessage.getSpeaker({actor:target}),flavor:`${label} — ${esc(result)}`,flags:{[S]:{nativeKarmaRecovery:true,powerCheck:true}}},{messageMode:"public"});
 await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor:payer}),content:`<p><b>Karma:</b> ${esc(payer.name)} gastou 1 ponto${c?' e uma Ação Padrão':''}. ${esc(result)} Restante: ${points(payer)}.</p>`});
}
async function approve(ctx){
 if(!isRecovery(ctx.mode)||ctx.target.uuid===ctx.payer.uuid)return true;
 const D=foundry.applications.api.DialogV2;
 return await D.confirm({window:{title:'Karma — recuperação de aliado'},content:`<p>${esc(ctx.payer.name)} deseja ajudar ${esc(ctx.target.name)} a recuperar ${ctx.mode==='health'?'Health':'Focus'}. Confirme que são aliados e ${ctx.mode==='focus'?'podem se comunicar':'estão ao alcance'}.</p>`,rejectClose:false});
}
async function process(message,user){
 if(message.getFlag(S,DONE))return;
 const req=message.getFlag(S,REQUEST);
 try{
  const ctx=context(req,user);validate(ctx);
  if(!await approve(ctx))throw Error('Recuperação não autorizada.');
  const prompt=legacyPrompt(req);
  await execute(context(req,user));
  if(prompt)await prompt.setFlag(S,'nativeKarmaLegacyUsed',true);
  await message.setFlag(S,DONE,'completed');
  await message.update({content:'<p>Karma — solicitação concluída.</p>'});
 }catch(e){
  await message.setFlag(S,DONE,'rejected');
  await message.update({content:`<p>Karma — ${esc(e.message??e)}</p>`});
 }
}
export function registerKarmaHooks(){
 Hooks.on('createChatMessage',(message,_options,userId)=>{
  if(!primary()||!message.getFlag?.(S,REQUEST))return;
  const user=game.users.get(userId);
  if(!user||message.author?.id!==user.id)return;
  void serial(()=>process(message,user)).catch(e=>console.error('[D616] Karma:',e));
 });
}
function origin(actor,token){
 const current=game.combat?.combatant;
 const currentToken=current?.actor?.uuid===actor.uuid?current.token:null;
 const doc=token?.document??token??actor.token??currentToken;
 if(doc?.actor?.uuid===actor.uuid&&doc.parent?.id)return doc;
 return all(globalThis.canvas?.scene?.tokens).find(t=>t.actor?.uuid===actor.uuid);
}
export async function submitKarma(actor,mode,{token,targetToken=null,promptId=null}={}){
 const source=origin(actor,token),scene=source?.parent;
 const req={actorUuid:actor.uuid,actorId:actor.id,sceneId:scene?.id??null,sourceTokenId:source?.id??null,targetTokenId:targetToken?.id??null,mode,turnKey:turnKey(),promptId};
 const ctx={payer:actor,target:targetToken?.actor??actor,mode,sourceToken:source,targetToken,scene,user:game.user};
 validate(ctx);
 if(primary()||(!game.users?.activeGM&&!game.combat?.started&&!targetToken)){
  return serial(async()=>{if(!await approve(ctx))return;if(isRecovery(mode)&&req.turnKey!==turnKey())throw Error('O turno mudou. Tente novamente.');const prompt=legacyPrompt(req);await execute(ctx);if(prompt)await prompt.setFlag(S,'nativeKarmaLegacyUsed',true);});
 }
 if(!game.users?.activeGM)throw Error('É necessário um Mestre conectado.');
 const whisper=[...new Set([game.user.id,game.users.activeGM.id])];
 await ChatMessage.create({speaker:ChatMessage.getSpeaker({actor}),whisper,content:'<p>Karma — aguardando resolução.</p>',flags:{[S]:{[REQUEST]:req}}});
}
export async function openKarmaDialog(actor,token){
 if(!owner(actor,game.user))return;
 if(points(actor)<1){ui.notifications?.warn?.('Sem Karma disponível.');return;}
 const D=foundry.applications.api.DialogV2;
 const source=origin(actor,token),scene=source?.parent;
 const candidates=all(scene?.tokens).filter(t=>t.actor&&t.actor.uuid!==actor.uuid&&t.actor.type!=='vehicle'&&down(t.actor)&&!unavailable(t.actor)&& (deficit(t.actor,'health')||deficit(t.actor,'focus')));
 const choices=Object.entries(modes).map(([id,label])=>`<option value="${id}">${label}</option>`).join('');
 const targets=candidates.map(t=>`<option value="${esc(t.id)}">${esc(t.name??t.actor.name)}</option>`).join('');
 const result=await D.wait({window:{title:`Karma — ${actor.name}`},rejectClose:false,content:`<p>Disponível: <b>${points(actor)} Karma</b>. Cada uso custa 1.</p><form><div class="form-group"><label>Uso</label><select name="mode">${choices}</select></div><div class="form-group"><label>Alvo (somente recuperação)</label><select name="target"><option value="">Próprio personagem</option>${targets}</select></div></form><p>Recuperação: TN 10; em combate, uma Ação Padrão. Aliados inconscientes/desmoralizados exigem confirmação do Mestre.</p>`,buttons:[{action:'cancel',label:'Cancelar',callback:()=>null},{action:'use',label:'Gastar 1 Karma',default:true,callback:(_e,b)=>({mode:b.form.querySelector('[name=mode]').value,target:b.form.querySelector('[name=target]').value})}]});
 if(!result)return;
 try{const selected=isRecovery(result.mode)&&result.target?scene?.tokens?.get?.(result.target):null;if(isRecovery(result.mode)&&result.target&&!selected)throw Error('O alvo não existe mais.');await submitKarma(actor,result.mode,{token:source,targetToken:selected});}catch(e){ui.notifications?.warn?.(e.message??String(e));}
}
