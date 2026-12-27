/** Lote 44 — the original paid Shoot-Dodge establishes one temporary defense.
 * The existing L43 follow-up engine handles damage and bonus attacks separately.
 * Only the exact token/encounter owns this effect; no native status is invented.
 */
import {automationEnabled} from './automation-settings.mjs';
import {normalizeRollAbility} from './power-rolls.mjs';
import {movementSpacesFromHook} from './combat/turn-tracker-core.mjs';
import {withActorEffectWrite} from './effect-write-queue.mjs';
const S='multiverse-d616', NAME='Slow-Motion Shoot-Dodge', KEY='nativeShootDodge';
export const SHOOT_DODGE_TRAY_PREFIX='d616.shoot-dodge.';
const list=c=>Array.from(c?.contents??c?.values?.()??c??[]);
const flag=(d,k)=>d?.getFlag?.(S,k)??d?.flags?.[S]?.[k];
const sameActor=(a,b)=>!!a&&!!b&&(a===b||!!a.uuid&&a.uuid===b.uuid);
const doc=t=>t?.document??t;
const active=e=>!!e&&!e.disabled&&!e.isSuppressed&&e.duration?.expired!==true;
const owned=(actor,user)=>!!(user&&(user.isGM||actor?.testUserPermission?.(user,'OWNER')));
const marker=e=>flag(e,KEY)?.version===1?flag(e,KEY):null;
const tokenFor=(mark,game)=>game?.scenes?.get?.(mark?.sceneId)?.tokens?.get?.(mark?.tokenId);
const position=t=>[Number(t?.x),Number(t?.y),Number(t?.elevation??0)];
const samePosition=(a,b)=>Array.isArray(a)&&a.length===3&&a.every((v,i)=>Number.isFinite(v)&&v===b[i]);
const phase=c=>flag(c,'timeOutPhase')? 'time-out:'+String(flag(c,'timeOutPhase').remaining??'')+':'+String(flag(c,'timeOutPhase').cursor??flag(c,'timeOutPhase').participantIndex??''):
 flag(c,'bonusRound')?.active?'bonus':'regular';
const ownTurn=(c,m)=>c?.combatant?.id===m?.combatantId&&Number(c.round)===m.round&&Number(c.turn)===m.turn&&phase(c)===m.phase;
export const isSlowMotionShootDodge=item=>item?.type==='power'&&item.name===NAME&&item.system?.powerSet==='Ranged Weapons';
/** Snapshot immediately before the original dice message. Never refresh on a free
 * L43 bonus: the original mid-air use ends on displacement, even within its chain. */
export function shootDodgeContext(item,speaker,targets,{game=globalThis.game,bonus=false,spent=0}={}){
 const c=game?.combat,b=c?.combatant;
 if(!isSlowMotionShootDodge(item)||bonus||Number(spent)!==10||
    !automationEnabled('powerConditions',game?.settings,NAME)||!c?.started||
    !b?.id||!sameActor(item.actor,b.actor??b.token?.actor)||!speaker?.scene||speaker.token!==b.tokenId||
    (b.sceneId&&b.sceneId!==speaker.scene))return null;
 const refs=list(targets).map(t=>t?.uuid);
 if(!refs.length||refs.length>2||refs.some(r=>typeof r!=='string'||!r)||new Set(refs).size!==refs.length)return null;
 const token=game.scenes?.get?.(speaker.scene)?.tokens?.get?.(speaker.token),pos=position(token);
 if(!sameActor(token?.actor,item.actor)||!pos.every(Number.isFinite)||
    !Number.isInteger(Number(c.round))||!Number.isInteger(Number(c.turn)))return null;
 return {version:1,combatId:c.id,combatantId:b.id,round:Number(c.round),turn:Number(c.turn),phase:phase(c),
  sceneId:speaker.scene,tokenId:speaker.token,actorUuid:item.actor.uuid,itemId:item.id,pos,
  resetKey:flag(b,'turnTracker')?.resetKey??null};
}
/** Next appearance of the exact source combatant, including bonus-to-regular
 * transition and skipped turns. Initiative reordering does not bind another actor. */
export function shootDodgeExpired(m,c){
 if(!m||!c?.started||c.id!==m.combatId)return true;
 const turns=list(c.turns??c.combatants);
 const index=turns.findIndex(b=>b.id===m.combatantId);
 if(index<0)return true;
 if(ownTurn(c,m))return false;
 if(c.combatant?.id===m.combatantId)return true;
 const round=Number(c.round),turn=Number(c.turn),nowPhase=phase(c);
 if(!Number.isInteger(round)||!Number.isInteger(turn))return true;
 // Time-Out may temporarily change the turn order; only an actual return
 // to this combatant expires the protection in that phase.
 if(nowPhase.startsWith('time-out:'))return false;
 if(round>m.round+1)return true;
 if(round>m.round&&turn>=index)return true;
 if(m.phase==='bonus'&&nowPhase==='regular'&&turn>=index)return true;
 return false;
}
export function shootDodgeLive(effect,actor,{game=globalThis.game,combat=game?.combat,token=null}={}){
 const m=marker(effect);
 if(!active(effect)||!m||m.actorUuid!==actor?.uuid||shootDodgeExpired(m,combat))return false;
 const source=tokenFor(m,game);
 if(!source||!sameActor(source.actor,actor)||!samePosition(m.pos,position(source)))return false;
 if(token){const t=doc(token);return t.id===m.tokenId&&(t.parent?.id??t.scene?.id)===m.sceneId;}
 // Some legacy attack flows pass only Actor. Never infer the protected token
 // from a linked Actor that has multiple incarnations in this encounter.
 const matches=list(combat.turns??combat.combatants).filter(b=>sameActor(b.actor??b.token?.actor,actor));
 return matches.length===1&&matches[0].id===m.combatantId;
}
export function shootDodgeTargetModifier(actor,{attack=false,targeted=false,attackTarget=null,token=null,game=globalThis.game}={}){
 if(!attack||!targeted||normalizeRollAbility(attackTarget)!=='agl'||
    !automationEnabled('powerConditions',game?.settings,NAME))return null;
 if(!list(actor?.effects).some(e=>shootDodgeLive(e,actor,{game,token})))return null;
 return {source:'Alvo: Slow-Motion Shoot-Dodge',reason:'1 Trouble em ataques contra a Defesa de Agility até deslocamento ou próximo turno',sign:-1};
}
export async function applyShootDodge(item,context,message,{game=globalThis.game}={}){
 const actor=item?.actor,c=game?.combat;
 if(!context||!isSlowMotionShootDodge(item)||!message?.id||!message.rolls?.length||
    flag(message,'lot43BonusParent')||flag(message,'itemId')!==item.id||Number(flag(message,'focusSpent'))!==10||!owned(actor,game?.user)||
    context.itemId!==item.id||context.actorUuid!==actor.uuid||!ownTurn(c,context)||
    c.id!==context.combatId||message.speaker?.scene!==context.sceneId||message.speaker?.token!==context.tokenId||
    !automationEnabled('powerConditions',game?.settings,NAME))return false;
 return withActorEffectWrite(actor,async()=>{
  const t=tokenFor(context,game);
  if(!ownTurn(game.combat,context)||game.combat.id!==context.combatId||
      !sameActor(t?.actor,actor)||!samePosition(context.pos,position(t)))return false;
  const effects=list(actor.effects).filter(e=>marker(e)?.sceneId===context.sceneId&&marker(e)?.tokenId===context.tokenId);
  if(effects.some(e=>marker(e).messageId===message.id||shootDodgeLive(e,actor,{game,token:t})))return false;
  const stale=effects.map(e=>e.id).filter(Boolean);
  if(stale.length)await actor.deleteEmbeddedDocuments('ActiveEffect',stale);
  if(!ownTurn(game.combat,context)||!samePosition(context.pos,position(t)))return false;
  const created=await actor.createEmbeddedDocuments('ActiveEffect',[{
   name:NAME,img:item.img||'systems/'+S+'/icons/super-powers.svg',
   disabled:false,showIcon:2,transfer:false,statuses:[],duration:{},changes:[],
   flags:{[S]:{[KEY]:{...context,messageId:message.id}}},
  }]);
  // A move/turn transition may occur during the document write itself.
  if(!ownTurn(game.combat,context)||!samePosition(context.pos,position(tokenFor(context,game)))){
   const ids=list(created).map(e=>e.id).filter(id=>id&&list(actor.effects).some(e=>e.id===id));
   if(ids.length)await actor.deleteEmbeddedDocuments('ActiveEffect',ids);
   return false;
  }
  return true;
 });
}
const primary=()=>!!globalThis.game?.user?.isGM&&(!game.users?.activeGM?.id||game.users.activeGM.id===game.user.id);
async function removeMatching(actor,predicate){
 if(!actor?.deleteEmbeddedDocuments)return false;
 return withActorEffectWrite(actor,async()=>{
  const ids=list(actor.effects).filter(e=>marker(e)&&predicate(marker(e),e)).map(e=>e.id).filter(Boolean);
  if(!ids.length)return false;
  await actor.deleteEmbeddedDocuments('ActiveEffect',ids);
  return true;
 });
}
export function endShootDodgeForToken(token,{deleted=false,traveled=false,origin=null}={}){
 const t=doc(token),sceneId=t?.parent?.id??t?.scene?.id;
 if(!t?.actor||!sceneId)return Promise.resolve(false);
 // Capture invalidated effect IDs BEFORE awaiting the actor queue. A rapid
 // return to the same square cannot restore them, nor delete a later new use.
 const ended=new Set(list(t.actor.effects).filter(e=>{
  const m=marker(e);
  return m?.sceneId===sceneId&&m.tokenId===t.id&&(deleted||!samePosition(m.pos,position(t))||
   (traveled&&(!origin||samePosition(m.pos,position({...origin,elevation:origin.elevation??t.elevation})))));
 }).map(e=>e.id));
 return ended.size?removeMatching(t.actor,(_m,e)=>ended.has(e.id)):Promise.resolve(false);
}
const combatActors=c=>new Set(list(c?.combatants??c?.turns).map(b=>b.actor??b.token?.actor).filter(Boolean));
export async function sweepShootDodge(combat,{deleted=false,actors=combatActors(combat),game=globalThis.game}={}){
 for(const a of actors)if(list(a?.effects).some(e=>marker(e)?.combatId===combat?.id))await removeMatching(a,m=>m.combatId===combat?.id&&
  (deleted||shootDodgeExpired(m,combat)||!sameActor(tokenFor(m,game)?.actor,a)||!samePosition(m.pos,position(tokenFor(m,game)))));
}
export function listShootDodgeTrayEntries(actor,token=null,{game=globalThis.game}={}){
 return list(actor?.effects).filter(e=>e.id&&shootDodgeLive(e,actor,{game,token})).map(e=>({
  id:SHOOT_DODGE_TRAY_PREFIX+e.id,effectId:e.id,name:NAME,icon:e.img||'systems/'+S+'/icons/super-powers.svg',
  description:'Ataques contra a Defesa de Agility sofrem 1 Trouble.',
  remove:'Termina ao se deslocar, ser deslocado ou iniciar o próximo turno. Também pode ser removido manualmente.'
 }));
}
export function mayRemoveShootDodge(actor,id,user=globalThis.game?.user){
 return owned(actor,user)&&String(id??'').startsWith(SHOOT_DODGE_TRAY_PREFIX)&&
  list(actor?.effects).some(e=>e.id===String(id).slice(SHOOT_DODGE_TRAY_PREFIX.length)&&marker(e));
}
export function removeShootDodgeTrayEffect(actor,id,user=globalThis.game?.user){
 if(!mayRemoveShootDodge(actor,id,user))return Promise.resolve(false);
 return removeMatching(actor,(_m,e)=>SHOOT_DODGE_TRAY_PREFIX+e.id===id);
}
export function registerShootDodgeHooks(hooks=globalThis.Hooks){
 const warn=e=>console.warn('[D616] Slow-Motion Shoot-Dodge:',e);
 hooks.on('updateToken',(t,ch,_opts,userId)=>{
  if(!['x','y','elevation'].some(k=>Object.hasOwn(ch??{},k)))return;
  // Active GM cleans forced movement, otherwise the updating Owner can clean.
  if(primary()||!game.users?.activeGM&&game.user?.id===userId&&owned(t.actor,game.user))
   void endShootDodgeForToken(t).catch(warn);
 });
 // v14 may measure a nonzero route ending on the same square. Reuse the
 // validated movement measurement helper, without spending any movement.
 hooks.on('moveToken',(t,movement,_operation,user)=>{
  if(!primary()&&(game.users?.activeGM||game.user?.id!==(user?.id??user)||!owned(t.actor,game.user)))return;
  if(!list(t.actor?.effects).some(marker))return;
  const traveled=movementSpacesFromHook(movement,Number(t.parent?.grid?.distance)||5)>0;
  void endShootDodgeForToken(t,{traveled,origin:movement?.origin??null}).catch(warn);
 });
 hooks.on('deleteToken',t=>{if(primary())void endShootDodgeForToken(t,{deleted:true}).catch(warn);});
 hooks.on('updateCombat',(c,ch,options)=>{
  const flat=Object.keys(ch??{});
  // The bonus flag is unset BEFORE changing the active index. Do not sweep
  // at that intermediate flag-only event. The actual turn/reset owns expiry.
  if(primary()&&(options?.m616BonusTransition||flat.some(k=>['round','turn','started','active'].includes(k))))
   void sweepShootDodge(c).catch(warn);
 });
 hooks.on('updateCombatant',(b,ch)=>{
  if(!primary()||!b.actor||!Object.keys(ch??{}).some(k=>k==='flags'||k.includes('turnTracker')))return;
  const reset=flag(b,'turnTracker')?.resetKey,c=b.parent;
  if(!reset||c?.combatant?.id!==b.id||!list(b.actor.effects).some(marker))return;
  // A forced reset after bonus transition can be a new turn with the same
  // numeric index. Resource consumption within one turn reuses its resetKey.
  void removeMatching(b.actor,m=>m.combatId===c.id&&m.combatantId===b.id&&
   ((m.resetKey&&m.resetKey!==reset)||shootDodgeExpired(m,c))).catch(warn);
 });
 hooks.on('deleteCombat',c=>{if(primary())void sweepShootDodge(c,{deleted:true}).catch(warn);});
 hooks.on('deleteCombatant',b=>{if(primary()&&b.actor)void removeMatching(b.actor,m=>m.combatId===b.parent?.id&&m.combatantId===b.id).catch(warn);});
 const recover=async()=>{
  if(!primary())return;
  const actors=new Map();
  for(const a of [...list(game.actors),...list(game.scenes).flatMap(s=>list(s.tokens).map(t=>t.actor))])
   if(a?.uuid&&list(a.effects).some(marker))actors.set(a.uuid,a);
  for(const a of actors.values())await removeMatching(a,m=>{
   const c=game.combats?.get?.(m.combatId)??(game.combat?.id===m.combatId?game.combat:null);
   return shootDodgeExpired(m,c)||!sameActor(tokenFor(m,game)?.actor,a)||!samePosition(m.pos,position(tokenFor(m,game)));
  });
 };
 hooks.on('canvasReady',()=>void recover().catch(warn));
 void recover().catch(warn);
}
