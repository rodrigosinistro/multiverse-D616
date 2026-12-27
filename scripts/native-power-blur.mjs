/** Macros_D616 v0.2.200 — Blur (Super-Speed), one-round defensive Trouble.
 * Existing Item.roll() spends Focus and the action/reaction exactly once.
 * This controller only creates and expires the protection. No reroll is forced.
 */
const NS='multiverse-d616';
const list=c=>Array.from(c?.contents??c?.values?.()??c??[]);
const active=e=>!e?.disabled&&e?.duration?.expired!==true;
export function isNativeBlur(item){
  return item?.type==='power'&&item.name==='Blur'&&item.system?.powerSet==='Super-Speed';
}
export function isBlinkBarrage(item){return item?.type==='power'&&item.name==='Blink Barrage'&&item.system?.powerSet==='Teleportation';}
export function blinkBarrageExpiration(combat,actor){
 if(!blurExpiration(combat,actor))return null;
 return {combatId:combat.id,expiresRound:Number(combat.round)+1,expiresTurn:Number(combat.turn)};
}
export function blurExpiration(combat,actor){
  if(!combat?.started||!actor)return null;
  const turns=list(combat.turns);
  const index=turns.findIndex(c=>c.actor?.uuid===actor.uuid||c.actorId===actor.id||c.actor?.id===actor.id);
  const now=Number(combat.turn),round=Number(combat.round);
  if(index<0||!Number.isInteger(now)||!Number.isInteger(round))return null;
  return {combatId:combat.id,expiresRound:round+(index<=now?1:0),expiresTurn:index};
}
export function blurExpired(flag,combat){
  if(!flag||flag.version!==1||!combat?.started||flag.combatId!==combat.id)return true;
  return Number(combat.round)>Number(flag.expiresRound)||
    (Number(combat.round)===Number(flag.expiresRound)&&Number(combat.turn)>=Number(flag.expiresTurn));
}
export function checkNativeBlurUse(actor,item,combat=globalThis.game?.combat){
  if(!isNativeBlur(item)&&!isBlinkBarrage(item))return {ok:true};
  return blurExpiration(combat,actor)?{ok:true}:{ok:false,reason:`${item.name} requer combate ativo com o personagem na iniciativa para controlar a duração de 1 rodada.`};
}
export async function applyNativeBlur(actor,item,spent,{combat=globalThis.game?.combat}={}){
  if(!isNativeBlur(item)&&!isBlinkBarrage(item))return null;
  if(Number(spent)!==5)throw new Error('Blur exige 5 Focus.');
  const expire=isBlinkBarrage(item)?blinkBarrageExpiration(combat,actor):blurExpiration(combat,actor);
  if(!expire||!actor?.createEmbeddedDocuments)throw new Error('Blur: combate ou personagem inválido.');
  const existing=list(actor.effects).filter(e=>e.flags?.[NS]?.nativeBlur?.version===1);
  if(existing.some(e=>active(e)&&!blurExpired(e.flags[NS].nativeBlur,combat)&& (Number(e.flags[NS].nativeBlur.expiresRound)>expire.expiresRound||(Number(e.flags[NS].nativeBlur.expiresRound)===expire.expiresRound&&Number(e.flags[NS].nativeBlur.expiresTurn)>=expire.expiresTurn))))return {kind:'native-blur',...expire,powerName:item.name};
  const old=existing.map(e=>e.id).filter(Boolean);
  // Only the named Blur effect is replaced; Concentration and other buffs remain.
  if(old.length)await actor.deleteEmbeddedDocuments('ActiveEffect',old);
  await actor.createEmbeddedDocuments('ActiveEffect',[{name:`${item.name} — defesa veloz`,img:item.img,
    disabled:false,transfer:false,changes:[],flags:{[NS]:{nativeBlur:{version:1,...expire,powerName:item.name}}}}]);
  return {kind:'native-blur',...expire,powerName:item.name};
}
export function blurTargetModifier(actor,{attack=false,targeted=false,combat=globalThis.game?.combat}={}){
  if(!attack||!targeted||!combat?.started)return null;
  const effect=list(actor?.effects).find(e=>active(e)&&e.flags?.[NS]?.nativeBlur?.version===1&&!blurExpired(e.flags[NS].nativeBlur,combat));
  if(!effect)return null;
  const name=effect.flags[NS].nativeBlur.powerName??'Blur';
  return {source:`Alvo: ${name}`,reason:`1 Trouble em ataques contra ${name} durante uma rodada`,sign:-1};
}
export function registerNativeBlurHooks(){
  const primary=()=>globalThis.game?.user?.isGM&&
    (!game.users?.activeGM?.id||game.users.activeGM.id===game.user.id);
  const allActors=()=>new Set([...list(game?.actors),...list(game?.scenes).flatMap(s=>list(s.tokens).map(t=>t.actor)),
    ...list(game?.combat?.combatants).map(c=>c.actor)].filter(Boolean));
  const clear=combat=>{
    for(const actor of allActors()){
      const ids=list(actor.effects).filter(e=>e.flags?.[NS]?.nativeBlur&&blurExpired(e.flags[NS].nativeBlur,combat))
        .map(e=>e.id).filter(Boolean);
      if(ids.length)void actor.deleteEmbeddedDocuments('ActiveEffect',ids).catch(error=>console.warn('[D616] Blur:',error));
    }
  };
  Hooks.on('updateCombat',(combat,change,options)=>{
    if(options?.m616BubbleTransition)return;
    if(primary()&&(Object.hasOwn(change??{},'round')||Object.hasOwn(change??{},'turn')))clear(combat);
  });
  Hooks.on('deleteCombat',combat=>{if(primary())clear(null);});
}
if(globalThis.Hooks?.once)Hooks.once('ready',registerNativeBlurHooks);
