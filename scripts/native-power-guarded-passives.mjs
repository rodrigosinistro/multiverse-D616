import {powerSuppressed} from './power-control-rules.mjs';
import {shieldUnavailable} from './secret-wars-rules.mjs';
/** v0.2.190: defensive/concentration modifiers WITHOUT new status or costs. */
const SYSTEM='multiverse-d616';
const list=c=>Array.from(c?.contents??c?.values?.()??c??[]);
function concentrationItem(actor,effect){
  const holder=effect?.flags?.[SYSTEM]?.concentrationPower;
  if(effect?.disabled||effect?.duration?.expired===true||!holder?.transient||!holder.itemId)return null;
  return actor?.items?.get?.(holder.itemId)??list(actor?.items).find(i=>i.id===holder.itemId);
}
export function activeNativeConcentratedPower(actor,set,name){
  return list(actor?.effects).some(effect=>{
    const power=concentrationItem(actor,effect);
    return power?.type==='power'&&!powerSuppressed(power)&&power.name===name&&power.system?.powerSet===set;
  });
}
export function shieldWallTargetModifier(actor,{attack=false,targeted=false}={}){
  if(!attack||!targeted||shieldUnavailable(actor)||!activeNativeConcentratedPower(actor,'Shield Bearer','Shield Wall'))return null;
  return Object.freeze({source:'Alvo: Shield Wall',reason:'Trouble enquanto mantém a postura de escudo',sign:-1});
}
