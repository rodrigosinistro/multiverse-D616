/** Shared next-own-turn Shield Bearer rule. The marker is the only new write.
 * Benefits are suppressed during preparation, not by disabling Concentration. */
const SYSTEM_ID = "multiverse-d616";
const SHIELD_THROWN_STATUS = "mmrpg.shield-thrown";
const SHIELD_THROWN_FLAG = "shieldThrown";
const SHIELD_BEARER_SET = "shield bearer";
const HURLED_SHIELD_POWERS = new Set([
  "hurled shield bash","hurled shield block","hurled shield deflection","rico-shield",
]);
const values=c=>Array.from(c?.contents??c?.values?.()??c??[]);
const flag=(d,k)=>d?.getFlag?.(SYSTEM_ID,k)??d?.flags?.[SYSTEM_ID]?.[k];
const effectStatus=e=>values(e?.statuses).includes(SHIELD_THROWN_STATUS)||e?.flags?.core?.statusId===SHIELD_THROWN_STATUS;
const live=e=>!e.disabled&&e.duration?.expired!==true;
const lookup=(c,id)=>c?.get?.(id)??values(c).find(x=>x?.id===id);
const inFlight=new WeakSet();
function isPrimaryGM(){
  const gm=game.users?.activeGM??game.users?.find?.(u=>u.active&&u.isGM);
  return !!game.user?.isGM&&(!gm||gm.id===game.user.id);
}
function norm(value=""){
  return String(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
}
export function isShieldBearerPower(item){
  return item?.type==="power"&&norm(item.system?.powerSet)===SHIELD_BEARER_SET;
}
export function isHurledShieldPower(item){
  return isShieldBearerPower(item)&&HURLED_SHIELD_POWERS.has(norm(item.name));
}
export function shieldUnavailable(actor){
  if(!actor)return false;
  // Do not read prepared actor.statuses in the ActiveEffect preparation pass:
  // the previous pass may still contain the marker just removed.
  return actor.effects!=null?values(actor.effects).some(e=>effectStatus(e)&&live(e)):
    !!actor.statuses?.has?.(SHIELD_THROWN_STATUS);
}
export function canUseShieldBearerPower(actor,item,{notify=true}={}){
  if(!isShieldBearerPower(item)||!shieldUnavailable(actor))return true;
  if(notify)globalThis.ui?.notifications?.warn?.(`${actor.name} está sem o escudo. Ele retorna no início do próximo turno do personagem.`);
  return false;
}
/** Clone only effects owned by Shield Bearer powers. Keep their status,
 * concentration identity and document IDs; remove modifiers from this
 * preparation pass. Unrelated RD, items and conditions are unaffected. */
export function shieldSuppressedEffectData(actor,effect){
  if(!shieldUnavailable(actor)||!effect)return null;
  const cp=flag(effect,'concentrationPower'),ep=flag(effect,'equipmentPermanent');
  const carrier=lookup(actor?.items,ep?.carrierId);
  const attached=flag(carrier,'attachedPowers');
  const equipmentPower=Array.isArray(attached)?attached.find(p=>p.id===ep?.powerId)?.data:null;
  const source=isShieldBearerPower(effect.parent)?effect.parent:cp?.itemId?lookup(actor?.items,cp.itemId):equipmentPower;
  if(!isShieldBearerPower(source))return null;
  if(!(effect.system?.changes??effect.changes??[]).length)return null;
  const raw=effect.toObject();
  raw.changes=[];raw.system={...(raw.system??{}),changes:[]};
  return raw;
}
function combatantForActor(actor,combat,sourceTokenId=null){
  const cs=values(combat?.combatants);
  const tokenId=sourceTokenId??actor?.token?.id;
  if(tokenId)return cs.find(c=>(c.tokenId??c.token?.id)===tokenId&&(c.actor?.uuid===actor.uuid||c.actor===actor))??null;
  const matches=cs.filter(c=>c.actor===actor||c.actor?.uuid===actor.uuid);
  if(matches.length===1)return matches[0];
  return matches.find(c=>c.id===combat?.combatant?.id)??null;
}
export const shieldCombatBonus=combat=>{
  const state=flag(combat,'bonusRound');
  if(state!=null)return state.active===true;
  return combat===globalThis.game?.combat&&!!game.multiverseD616?.turnTracker?.isBonusRound?.();
};
/** Capture the exact combatant and turn on one atomic Actor document. */
export async function markShieldThrown(actor,item,{combat=globalThis.game?.combat,sourceTokenId=null}={}){
  if(!actor||!isHurledShieldPower(item)||!combat?.started)return null;
  if(shieldUnavailable(actor)||inFlight.has(actor))throw Error('O personagem já está sem o escudo.');
  const combatant=combatantForActor(actor,combat,sourceTokenId);
  if(!combatant)throw Error('O lançador do escudo precisa estar na iniciativa.');
  inFlight.add(actor);
  try{
    const cfg=values(globalThis.CONFIG?.statusEffects).find(x=>x.id===SHIELD_THROWN_STATUS);
    const record={itemId:item.id,itemUuid:item.uuid??null,combatId:combat.id,combatantId:combatant.id,
      thrownRound:Number(combat.round??0),thrownTurn:Number(combat.turn??-1),
      thrownInBonusRound:shieldCombatBonus(combat),createdAt:Date.now()};
    const created=await actor.createEmbeddedDocuments('ActiveEffect',[{
      name:cfg?.name??'Escudo Arremessado',img:cfg?.img??cfg?.icon??item.img??`systems/${SYSTEM_ID}/icons/m.svg`,
      disabled:false,transfer:false,showIcon:2,statuses:[SHIELD_THROWN_STATUS],
      duration:{value:null,units:'seconds',expiry:null,expired:false},changes:[],
      flags:{core:{statusId:SHIELD_THROWN_STATUS},[SYSTEM_ID]:{[SHIELD_THROWN_FLAG]:record}},
    }]);
    if(!created?.[0]?.id)throw Error('Não foi possível confirmar o escudo arremessado.');
    globalThis.ui?.notifications?.info?.(`${actor.name} arremessou o escudo. Retorno no início do próximo turno.`);
    return created[0];
  }finally{inFlight.delete(actor);}
}
/** Remove only the marker created by the failed activation. */
export async function cancelShieldThrow(actor,effect){
  if(!effect?.id||!flag(effect,SHIELD_THROWN_FLAG))return;
  if(lookup(actor?.effects,effect.id))await actor.deleteEmbeddedDocuments('ActiveEffect',[effect.id],{d616ShieldReturn:true});
}
/** Compatibility for worlds with a pre-v277 marker containing disabled Item
 * effect IDs. New markers never mutate Item or Concentration documents. */
async function restoreLegacy(effect){
  const actor=effect.parent,data=flag(effect,SHIELD_THROWN_FLAG);
  const refs=values(data?.disabledEffects);
  for(const id of new Set(refs.map(r=>r.itemId))){
    const item=lookup(actor?.items,id);
    if(!item||!isShieldBearerPower(item))continue;
    const updates=refs.filter(r=>r.itemId===id&&lookup(item.effects,r.effectId)?.disabled)
      .map(r=>({_id:r.effectId,disabled:false}));
    if(updates.length)await item.updateEmbeddedDocuments('ActiveEffect',updates);
  }
}
export function shieldReturnsNow(data,combat){
  if(!data||data.combatId!==combat?.id)return false;
  if(!combat.started)return true;
  if(data.combatantId!==combat.combatant?.id)return false;
  return Number(data.thrownRound)!==Number(combat.round??0)||
    Number(data.thrownTurn)!==Number(combat.turn??-1)||Boolean(data.thrownInBonusRound)!==shieldCombatBonus(combat);
}
const returning=new Set();
const allActors=extra=>new Set([...extra,...values(game.actors),
  ...values(game.scenes).flatMap(s=>values(s.tokens).map(t=>t.actor))].filter(Boolean));
export async function sweepThrownShields(combat,{ended=false,removedCombatant=null}={}){
  if(!isPrimaryGM()||!combat?.id)return;
  // Ordinary turns only visit the active actor. Scan the world on encounter
  // cleanup, where an unlinked or removed token may hold the marker.
  const actors=ended||!combat.started||removedCombatant?
    allActors([...values(combat.combatants).map(c=>c.actor),removedCombatant?.actor]):
    new Set([combat.combatant?.actor??combat.combatant?.token?.actor].filter(Boolean));
  for(const actor of actors)for(const e of values(actor.effects)){
    const data=flag(e,SHIELD_THROWN_FLAG);
    if(!effectStatus(e)||!data||data.combatId!==combat.id)continue;
    if(!(ended||removedCombatant?.id===data.combatantId||shieldReturnsNow(data,combat)))continue;
    const key=actor.uuid+':'+e.id;
    if(returning.has(key))continue;
    returning.add(key);
    try{
      await restoreLegacy(e);
      await cancelShieldThrow(actor,e);
      globalThis.ui?.notifications?.info?.(`O escudo de ${actor.name} retornou.`);
    }finally{returning.delete(key);}
  }
}
export async function recoverThrownShields(){
  if(!isPrimaryGM())return;
  const combats=values(game.combats);
  if(game.combat&&!combats.some(c=>c.id===game.combat.id))combats.push(game.combat);
  const ids=new Set();
  for(const actor of allActors(combats.flatMap(c=>values(c.combatants).map(t=>t.actor))))
    for(const effect of values(actor.effects))if(effectStatus(effect)&&flag(effect,SHIELD_THROWN_FLAG)?.combatId)
      ids.add(flag(effect,SHIELD_THROWN_FLAG).combatId);
  for(const id of ids){
    const combat=combats.find(c=>c.id===id);
    if(combat)await sweepThrownShields(combat);
    else await sweepThrownShields({id},{ended:true});
  }
}
export async function maybeRequestUltimateFantastic(actor){
  const api=game.multiverseD616?.turnTracker?.requestUltimateFantastic;
  return typeof api==='function'&&!!(await api(actor));
}
const attempt=p=>void p.catch(error=>console.error('[D616] Shield Bearer:',error));
globalThis.Hooks?.on?.('deleteActiveEffect',(e,options)=>{if(!options?.d616ShieldReturn&&effectStatus(e)&&isPrimaryGM())attempt(restoreLegacy(e));});
globalThis.Hooks?.on?.('updateActiveEffect',(e,ch)=>{if(ch?.disabled===true&&effectStatus(e)&&isPrimaryGM())attempt(restoreLegacy(e));});
globalThis.Hooks?.on?.('updateCombat',(combat,ch,options)=>{
  if(options?.m616BubbleTransition)return;
  if('turn' in (ch??{})||'round' in (ch??{})||'started' in (ch??{})||options?.m616BonusTransition)
    attempt(sweepThrownShields(combat));
});
globalThis.Hooks?.on?.('combatStart',combat=>attempt(sweepThrownShields(combat)));
globalThis.Hooks?.on?.('combatEnd',combat=>attempt(sweepThrownShields(combat,{ended:true})));
globalThis.Hooks?.on?.('deleteCombat',combat=>attempt(sweepThrownShields(combat,{ended:true})));
globalThis.Hooks?.on?.('deleteCombatant',c=>attempt(sweepThrownShields(c.combat??c.parent,{removedCombatant:c})));
globalThis.Hooks?.once?.('ready',()=>attempt(recoverThrownShields()));
