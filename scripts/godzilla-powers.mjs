/** Godzilla Sourcebook, p.35 — scoped permanent powers and Plasma's free trait. */
import {powerDisrupted, copiedPowerUsable} from './power-control-rules.mjs';
import {loanOriginal} from './lot32-state.mjs';
import {hasEquipmentPermanentPower} from './equipment-permanent-effects.mjs';
const SYSTEM='multiverse-d616';
const list=coll=>Array.from(coll?.contents??coll?.values?.()??coll??[]);
const norm=v=>String(v??'').trim().toLowerCase();
const matches=(i,name,set)=>i?.type==='power'&&norm(i.name)===norm(name)&&i.system?.powerSet===set;
const usable=i=>!powerDisrupted(i)&&!loanOriginal(i)&&copiedPowerUsable(i);
export function hasBurrow(actor){
  return list(actor?.items).some(i=>matches(i,'Burrow','Super-Strength')&&usable(i))||hasEquipmentPermanentPower(actor,'Burrow');
}
export function hasRestoringFactor(actor){
  return list(actor?.items).some(i=>matches(i,'Restoring Factor','Basic')&&usable(i))||hasEquipmentPermanentPower(actor,'Restoring Factor');
}
export const isElementalControlPower=i=>i?.type==='power'&&i.system?.powerSet==='Elemental Control';
export const isCadmiumWeakness=i=>i?.type==='trait'&&norm(i.name)==='weakness: cadmium';
export const managedCadmium=i=>isCadmiumWeakness(i)&&i.flags?.[SYSTEM]?.godzillaCadmiumGranted===true;
export function hasPlasmaPower(actor){
  return list(actor?.items).some(i=>isElementalControlPower(i)&&!loanOriginal(i)&&
    (norm(i.system?.element)||norm(actor.system?.defaultElement))==='plasma');
}
export function cadmiumTraitData(){
  return {name:'Weakness: Cadmium',type:'trait',img:'systems/multiverse-d616/icons/trait.svg',
    system:{restriction:'',description:'Ataques com cádmio ignoram toda a redução de dano inerente do personagem. O dano causado por essa substância não pode ser recuperado por Healing Factor.',quantity:1,ability:'',attack:false,formula:'{1d6,1dm,1d6}',multiple:false},
    effects:[],flags:{[SYSTEM]:{godzillaCadmiumGranted:true}}};
}
/** Only the individual, successful Fantastic Health hit modifies DR. */
export function plasmaHealthDr(dr,{meta,outcome,category,enabled=true}={}){
  const effective=Math.max(0,Number(dr)||0);
  const ignored=enabled&&meta?.key==='plasma'&&outcome?.success&&outcome?.fantastic&&category==='health'?Math.min(effective,2):0;
  return {effectiveDr:effective-ignored,ignored};
}
const queues=new Map();
export function syncCadmiumWeakness(actor){
  if(!actor?.createEmbeddedDocuments||!actor?.deleteEmbeddedDocuments)return Promise.resolve(false);
  const key=actor.uuid??actor;
  const task=(queues.get(key)??Promise.resolve()).catch(()=>{}).then(async()=>{
    const items=list(actor.items), managed=items.filter(managedCadmium);
    const needed=hasPlasmaPower(actor);
    const manual=items.some(i=>isCadmiumWeakness(i)&&!managedCadmium(i));
    const remove=needed&&!manual?managed.slice(1):managed;
    if(remove.length)await actor.deleteEmbeddedDocuments('Item',remove.map(i=>i.id??i._id));
    if(needed&&!manual&&!managed.length)await actor.createEmbeddedDocuments('Item',[cadmiumTraitData()]);
    return !!needed;
  });
  queues.set(key,task);
  void task.finally(()=>{if(queues.get(key)===task)queues.delete(key);}).catch(()=>{});
  return task;
}
function authorized(actor,userId){
  const gm=game.users?.activeGM;
  return gm ? game.user?.id===gm.id : game.user?.isGM||game.user?.id===userId&&actor?.isOwner;
}
export function registerGodzillaPowerHooks(){
  const run=(actor,userId)=>{
    if(!authorized(actor,userId))return;
    void syncCadmiumWeakness(actor).catch(e=>console.error('[D616] Cadmium',e));
  };
  for(const hook of ['createItem','updateItem','deleteItem'])Hooks.on(hook,(item,...args)=>{
    if(isElementalControlPower(item)||isCadmiumWeakness(item)||list(item.actor?.items).some(managedCadmium))
      run(item.actor,args.at(-1));
  });
  Hooks.on('updateActor',(actor,change,_options,userId)=>{
    if('defaultElement' in (change?.system??{})||'system.defaultElement' in (change??{}))run(actor,userId);
  });
  const sweep=()=>{
    if(!game.user?.isGM||!authorized(null))return;
    const actors=new Map(list(game.actors).map(a=>[a.uuid,a]));
    for(const scene of list(game.scenes))for(const token of list(scene.tokens))if(token.actor)actors.set(token.actor.uuid,token.actor);
    for(const actor of actors.values())if(hasPlasmaPower(actor)||list(actor.items).some(managedCadmium))run(actor,game.user.id);
  };
  sweep(); // Registered from the system ready hook.
}
