/** v0.3.4. Separate, GM-authoritative credits for the two Spider powers.
 * A credit never changes normal movement maximum or actions. Decisions use
 * the exact current encounter, token, original attack and final GM receipt.
 */
import {actorMovementForAction,MOVEMENT_ACTION_TO_D616} from './combat/turn-tracker-core.mjs';
import {rollSignature} from './multi-target-combat.mjs';
import {automationEnabled} from './automation-settings.mjs';
import {chooseD616Dialog} from './dialog-v14.mjs';
import {explicitForcedMovementFlag} from './movement-concentration.mjs';
const S='multiverse-d616';
export const SPIDER_MOVEMENT='nativeSpiderMovement';
export const STRIKE_ANCHOR='nativeSpiderStrikeMovement';
const list=c=>Array.from(c?.contents??c?.values?.()??c??[]);
const flag=(d,k)=>d?.getFlag?.(S,k)??d?.flags?.[S]?.[k];
const uuid=(scene,t)=>t?.uuid??(scene?.id&&t?.id?'Scene.'+scene.id+'.Token.'+t.id:null);
const refs=m=>list(flag(m,'targets')).map(t=>typeof t==='string'?t:t?.uuid);
const match=(i,n)=>i?.type==='power'&&i.name===n&&i.system?.powerSet==='Spider-Powers';
export const isSpiderStrike=i=>match(i,'Spider-Strike');
export const isSpiderDodge=i=>match(i,'Spider-Dodge');
const sceneId=c=>c?.scene?.id??(typeof c?.scene==='string'?c.scene:null)??c?.combatant?.sceneId;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const missLabels=new Set(['ERROU','FALHA FANTÁSTICA']);
const finalLabels=new Set([...missLabels,'ACERTOU','ACERTO FANTÁSTICO','SUCESSO FANTÁSTICO']);
const enabled=()=>automationEnabled('turnActions');
export function spiderPosition(combat){
 if(!combat?.started||!combat.id||!combat.combatant?.id||!sceneId(combat)||combat.round==null||combat.turn==null||flag(combat,'timeOutPhase'))return null;
 const round=Number(combat.round),turn=Number(combat.turn);
 if(!Number.isInteger(round)||!Number.isInteger(turn)||round<0||turn<0)return null;
 return JSON.stringify([combat.id,round,turn,flag(combat,'bonusRound')?.active===true,combat.combatant.id,sceneId(combat)]);
}
function attackPosition(combat){
 return spiderPosition(combat)?JSON.stringify([combat.id,Number(combat.round),Number(combat.turn),flag(combat,'bonusRound')?.active===true]):null;
}
function tokenOf(combatant,combat,game=globalThis.game){
 const scene=game?.scenes?.get?.(sceneId(combat))??(typeof combat?.scene==='object'?combat.scene:null);
 const t=scene?.tokens?.get?.(combatant?.tokenId??combatant?.token?.id);
 if(!t?.actor||!combatant?.id||(combatant.sceneId&&combatant.sceneId!==scene?.id))return null;
 const actor=combatant.actor??combatant.token?.actor;
 if(!actor||!(actor===t.actor||actor.uuid&&actor.uuid===t.actor.uuid))return null;
 return {scene,t,actor:t.actor,targetUuid:uuid(scene,t)};
}
export function spiderStrikeAnchor(item,speaker,targets,combat=globalThis.game?.combat){
 const position=spiderPosition(combat);
 if(!isSpiderStrike(item)||!enabled()||!position||speaker?.scene!==sceneId(combat)||speaker?.token!==(combat.combatant.tokenId??combat.combatant.token?.id)||speaker.actor!==item.actor?.id)return null;
 const ids=list(targets).map(t=>t?.uuid??t);
 if(ids.length<1||ids.length>2||ids.some(x=>typeof x!=='string'||!x)||new Set(ids).size!==ids.length)return null;
 return {version:1,position,combatantId:combat.combatant.id,itemId:item.id,targets:ids};
}
/** Current position + authoritative token + actual Agility attack. Never
 * derive the target from the attacker's current targeting selection. */
export function spiderDodgeCandidate(source,combatant,combat,{game=globalThis.game,user=game?.user,requirePending=true}={}){
 const context=tokenOf(combatant,combat,game),position=attackPosition(combat);
 const ability=String(flag(source,'ability')??(/ability:\s*([^<,\n]+)/i.exec(source?.flavor??'')?.[1]??'')).trim().toLowerCase();
 if(!position||!context||!source?.id||!source.rolls?.[0]||
    (requirePending&&(source.visible===false||source.isContentVisible===false||flag(source,'combatChatResolution')))||
    source.speaker?.scene!==context.scene.id||flag(source,'fantasticAttackPosition')!==position||
    !['agl','agility'].includes(ability)||/non.?combat|não.?combate|nao.?combate|\.noncom\b/i.test([source.title,source.flavor,source.rolls[0].formula].join(' '))||
    flag(source,'powerCheck')||flag(source,'nativeCatchBulletsCanceled')||flag(source,'nativeLot13Intercepted')||
    flag(source,'nativeLot13Resolved')||!refs(source).includes(context.targetUuid))return null;
 const attacker=context.scene.tokens.get(source.speaker.token);
 if(!attacker?.actor||attacker.id===context.t.id||source.speaker.actor!==attacker.actor.id)return null;
 if(user&&!user.isGM&&requirePending){
   const whisper=list(source.whisper);
   if(whisper.length&&!whisper.includes(user.id)&&source.author?.id!==user.id)return null;
   if(source.blind&&source.author?.id!==user.id)return null;
 }
 return context;
}
/** Current ledger is per combatant; once-used source IDs remain recorded for
 * this encounter even if a GM navigates backwards in initiative. */
export function spiderLedger(combatant,combat){
 const old=flag(combatant,SPIDER_MOVEMENT),position=spiderPosition(combat);
 const history=old?.combatId===combat?.id&&Array.isArray(old.history)?old.history.filter(x=>typeof x==='string'):[];
 return {version:1,combatId:combat?.id,position,history,
  entries:position&&old?.combatId===combat.id&&old.position===position&&Array.isArray(old.entries)?old.entries:[]};
}
const entryKey=(kind,id)=>kind+':'+id;
export function planSpiderDodgeDeclaration({item,source,combatant,combat,game=globalThis.game,user=game?.user}={}){
 if(!enabled()||!isSpiderDodge(item))return null;
 const context=spiderDodgeCandidate(source,combatant,combat,{game,user});
 if(!context||!isSpiderDodge(context.actor.items?.get?.(item.id)))return null;
 const ledger=spiderLedger(combatant,combat),key=entryKey('dodge',source.id);
 if(ledger.history.includes(key))return null;
 return {...ledger,history:[...ledger.history,key],entries:[...ledger.entries,
  {key,kind:'dodge',state:'pending',sourceId:source.id,itemId:item.id,targetUuid:context.targetUuid}]};
}
export function cancelSpiderDodgeDeclaration(combatant,combat,sourceId){
 const ledger=spiderLedger(combatant,combat),key=entryKey('dodge',sourceId);
 if(!ledger.entries.some(e=>e.key===key&&e.state==='pending'))return null;
 return {...ledger,history:ledger.history.filter(k=>k!==key),entries:ledger.entries.filter(e=>e.key!==key)};
}
/** Local selection only. GM independently revalidates it when spending the
 * reaction. The text-only fallback is explicit for hidden/narrative attacks. */
export async function chooseSpiderDodgeSource(item,combatant,combat,{game=globalThis.game,choose=chooseD616Dialog}={}){
 if(!game?.messages||!enabled())return 'manual';
 const ledger=spiderLedger(combatant,combat);
 const candidates=list(game.messages).filter(m=>spiderDodgeCandidate(m,combatant,combat,{game})&&!ledger.history.includes(entryKey('dodge',m.id))).reverse();
 const buttons=candidates.map((m,i)=>({action:'source'+i,label:esc(m.speaker?.alias??'Ataque')+' — '+esc(m.title??m.flavor??'Agility'),value:m.id}));
 buttons.push({action:'manual',label:'Declaração manual (sem crédito automático)',value:'manual'},{action:'cancel',label:'Cancelar',value:null});
 return choose({title:'Spider-Dodge — ataque recebido',content:'<p>Escolha o ataque de Agility ainda não resolvido contra este token. O atacante/Mestre aplica TROUBLE no card original; se o Mestre confirmar erro, um salto gratuito será liberado. Se o ataque estiver oculto ou for narrativo, use a declaração manual.</p>',buttons,defaultAction:'cancel'});
}
function speeds(actor,token,kind){
 const modes=kind==='strike'?['run','jump','climb']:['jump'];
 return Object.fromEntries(modes.map(mode=>{
  const speed=actorMovementForAction(actor,mode,token).maximum;
  return [mode,Number.isFinite(speed)&&speed>0?speed*(kind==='strike'?0.5:1):0];
 }));
}
function confirmed(source){
 const r=flag(source,'combatChatResolution'),ids=refs(source);
 if(!r||r.version!==2||!['full','half'].includes(r.action)||r.signature!==rollSignature(source.rolls?.[0])||!ids.length||new Set(ids).size!==ids.length||
    !Array.isArray(r.targets)||r.targets.length!==ids.length||new Set(r.targets.map(t=>t.targetUuid)).size!==ids.length||
    !r.targets.every(t=>ids.includes(t.targetUuid)&&finalLabels.has(t.label)))return null;
 return r;
}
export function planSpiderResolution({source,combatant,combat,game=globalThis.game}={}){
 if(!enabled()||!source?.id||!spiderPosition(combat))return null;
 const context=tokenOf(combatant,combat,game),r=confirmed(source);
 if(!context||!r)return null;
 let ledger=spiderLedger(combatant,combat);
 const strike=flag(source,STRIKE_ANCHOR),key=entryKey('strike',source.id);
 const before=ledger.entries.length;
 let granted=[];
 if(strike?.version===1&&strike.position===ledger.position&&strike.combatantId===combatant.id&&combat.combatant.id===combatant.id&&
    source.speaker?.scene===context.scene.id&&source.speaker?.token===context.t.id&&source.speaker?.actor===context.actor.id&&
    strike.itemId===flag(source,'itemId')&&isSpiderStrike(context.actor.items?.get?.(strike.itemId))&&!ledger.history.includes(key)&&
    JSON.stringify(strike.targets)===JSON.stringify(refs(source))){
   const limits=speeds(context.actor,context.t,'strike');
   ledger={...ledger,history:[...ledger.history,key],entries:[...ledger.entries,{key,kind:'strike',state:'ready',sourceId:source.id,limits,mode:null,used:0}]};
   if(Object.values(limits).some(n=>n>0))granted.push({kind:'strike',limits});
 }
 let changed=ledger.entries.length!==before;
 const entries=ledger.entries.map(e=>{
  if(e.kind!=='dodge'||e.state!=='pending'||e.sourceId!==source.id)return e;
  changed=true;
  if(!isSpiderDodge(context.actor.items?.get?.(e.itemId))||!spiderDodgeCandidate(source,combatant,combat,{game,requirePending:false})||
     e.targetUuid!==context.targetUuid||!r.targets.some(t=>t.targetUuid===e.targetUuid&&missLabels.has(t.label)))return {...e,state:'closed'};
  const limits=speeds(context.actor,context.t,'dodge');
  if(limits.jump>0)granted.push({kind:'dodge',limits});
  return {...e,state:limits.jump>0?'ready':'closed',limits,mode:'jump',used:0};
 });
 return changed?{ledger:{...ledger,entries},granted}:null;
}
/** Prefer explicit action on the actual travelled waypoints. Mixed modes do
 * not silently get a credit; a player can move in separately measured legs. */
function recognizedAction(a){
 if(a&&typeof a==='object')a=a.id??a.type??a.action;
 return MOVEMENT_ACTION_TO_D616[String(a??'').toLowerCase().trim()]??null;
}
export function spiderMovementMode(token,movement=null){
 if(explicitForcedMovementFlag(movement)||movement?.teleport===true||/forced|teleport|undo|config|paste/i.test(String(movement?.method??'')))return null;
 const actions=[];
 for(const section of [movement?.passed,movement?.pending])for(const w of section?.waypoints??[]){
   if(w?.teleport||w?.actionConfig?.teleport||w?.data?.teleport||w?.data?.actionConfig?.teleport)return null;
   const a=w?.movementAction??w?.action??w?.actionConfig?.id??w?.data?.movementAction??w?.data?.action;
   if(a!=null)actions.push(recognizedAction(a));
 }
 if(actions.length){if(actions.some(a=>!a)||new Set(actions).size!==1)return null;return actions[0];}
 const explicit=movement?.movementAction??movement?.action;
 return recognizedAction(explicit??token?.movementAction??'walk');
}
export function spendSpiderMovement(combatant,combat,distance,mode,{game=globalThis.game}={}){
 const amount=Number(distance),ledger=spiderLedger(combatant,combat);
 if(!ledger.entries.length||!enabled()||!Number.isFinite(amount)||amount<=0||!mode||!ledger.position)return {charged:amount,free:0,changed:false,ledger};
 const context=tokenOf(combatant,combat,game);
 if(!context)return {charged:amount,free:0,changed:false,ledger};
 let charged=amount,free=0,changed=false;
 // One measured movement may draw from one Spider credit. Prefer a
 // single-use Dodge jump over a reusable Strike budget; never combine two
 // separate Spider grants into an overlong free jump.
 const ordered=[...ledger.entries].sort((a,b)=>(a.kind==='dodge'?0:1)-(b.kind==='dodge'?0:1));
 const updated=ordered.map(e=>{
  if(changed||charged<=1e-6||e.state!=='ready'||(e.mode&&e.mode!==mode)||!Number.isFinite(e.limits?.[mode])||e.limits[mode]<=0)return e;
  const current=speeds(context.actor,context.t,e.kind)[mode]??0;
  const limit=Math.min(e.limits[mode],current),available=Math.max(0,limit-(Number(e.used)||0));
  if(available<=0)return e;
  const used=Math.min(charged,available);charged-=used;free+=used;changed=true;
  const total=(Number(e.used)||0)+used;
  // Spider-Dodge allows a single jump, not a reserve to split over later moves.
  // Spider-Strike keeps its mode and may consume the same budget in legs.
  return {...e,mode,used:total,state:e.kind==='dodge'||total>=limit-1e-6?'closed':'ready'};
 });
 const entries=ledger.entries.map(e=>updated.find(x=>x.key===e.key)??e);
 return {charged:Math.max(0,charged),free,changed,ledger:{...ledger,entries}};
}
export function spiderMovementHint(combatant,combat,mode,{game=globalThis.game}={}){
 if(!enabled())return '';
 const context=tokenOf(combatant,combat,game);
 if(!context)return '';
 const ledger=spiderLedger(combatant,combat);
 const labels={run:'corrida',jump:'salto',climb:'escalada'},fmt=n=>Number(n.toFixed(2)).toLocaleString('pt-BR');
 return ledger.entries.filter(e=>e.state==='ready').map(e=>{
  const options=Object.entries(speeds(context.actor,context.t,e.kind)).filter(([m])=>!e.mode||m===e.mode)
   .map(([m,n])=>[m,Math.max(0,Math.min(n,e.limits?.[m]??0)-(e.used||0))]).filter(([,n])=>n>0);
  return options.length?(e.kind==='strike'?'Spider-Strike':'Spider-Dodge')+' gratuito: '+options.map(([m,n])=>fmt(n)+' '+labels[m]).join(' / '):'';
 }).filter(Boolean).join(' · ');
}
