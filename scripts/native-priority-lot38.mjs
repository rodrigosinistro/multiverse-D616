/** Lote 38: only the movement capabilities missing from the three canonical
 * Power records. Prepared data, not a persisted AE or token movement action.
 * The movement calculator owns the reference speed, modifiers and penalties.
 */
import {collectionValues,copiedPowerUsable,powerDisrupted} from './power-control-rules.mjs';
import {loanOriginal} from './lot32-state.mjs';
import {getAttachedPowers,attachedPowerUsable} from './item-attached-powers.mjs';

const GRANTS=Object.freeze({
 'Spider-Powers:Webgliding':{mode:'glide',factor:2},
 'Spider-Powers:Webslinging':{mode:'swingline',factor:3},
 'Telekinesis:Levitation':{mode:'levitation',factor:1},
});
const permanent=power=>['permanent','permanente'].includes(String(power?.system?.duration??'').trim().toLowerCase());
function missingGrant(power){
 if(power?.type!=='power'||!permanent(power))return null;
 const grant=GRANTS[`${power.system?.powerSet}:${power.name}`];
 if(!grant)return null;
 // A customized or disabled movement AE is intentional. Do not bypass it,
 // even if the AE does not transfer or is currently disabled.
 const prefix=`system.movement.${grant.mode}.`;
 if(collectionValues(power.effects).some(effect=>
  (effect?.system?.changes??effect?.changes??[]).some(c=>
   ['active','value','calc'].some(field=>c.key===prefix+field))))return null;
 return grant;
}
export function lot38MovementGrants(actor){
 const result={};
 const add=power=>{
  const grant=missingGrant(power);
  if(grant)result[grant.mode]=Math.max(result[grant.mode]??0,grant.factor);
 };
 for(const item of collectionValues(actor?.items)){
  if(loanOriginal(item))continue;
  if(item?.type==='power'){
   if(copiedPowerUsable(item)&&!powerDisrupted(item))add(item);
  }else if(attachedPowerUsable(item,actor)){
   for(const entry of getAttachedPowers(item))add(entry.data);
  }
 }
 return result;
}
