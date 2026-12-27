/** Native Foundry VTT v14 movement-action descriptors for the three existing
 * D616 special movement modes. Register during init, before world documents
 * validate movementAction. No new movement bank, speed formula or token flags.
 * API: https://foundryvtt.com/api/v14/interfaces/foundry.types.TokenMovementActionConfigDescriptor.html
 */
import {actorMovementForAction} from './turn-tracker-core.mjs';

const SPECIAL_MODES=Object.freeze([
  {key:'glide',label:'Planar',icon:'fa-solid fa-feather'},
  {key:'swingline',label:'Balanço',icon:'fa-solid fa-link'},
  {key:'levitation',label:'Levitação',icon:'fa-solid fa-feather-pointed'},
]);

export function registerD616MovementActions(actions=globalThis.CONFIG?.Token?.movement?.actions){
  if(!actions || typeof actions!=='object')return [];
  const registered=[];
  const flightOrder=Number(actions.fly?.order);
  const baseOrder=Number.isFinite(flightOrder)?flightOrder:0;
  for(const [index,{key,label,icon}] of SPECIAL_MODES.entries()){
    // A module may already have registered a compatible name. Never replace it.
    if(Object.hasOwn(actions,key))continue;
    actions[key]={
      label,icon,order:baseOrder+(index+1)/10,
      canSelect(token){
        // Both TokenDocument and PrototypeToken expose the actor accessor.
        const actor=token?.actor;
        const movement=actor?.system?.movement?.[key];
        return movement?.active===true && Number(movement.value)>0 &&
          actorMovementForAction(actor,key,token).maximum>0;
      },
      measure:true,visualize:true,teleport:false,walls:'move',
      // Aerial modes use the native flight terrain difficulty when available,
      // not a new multiplier or a teleport that skips intervening spaces.
      terrainAction:actions.fly?'fly':null,
    };
    registered.push(key);
  }
  return registered;
}
