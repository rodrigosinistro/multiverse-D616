/** Initiative is never an attack, regardless of currently marked tokens. */
export function isInitiativeCard(message, flavor = null) {
 const flags=message?.flags?.['multiverse-d616'];
 if(message?.getFlag?.('multiverse-d616','initiative') || flags?.initiative || message?.rolls?.[0]?.options?.nativeInitiativeRoll) return true;
 const text=String(flavor?.textContent??flavor??message?.flavor??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 return /\binitiative\b|\biniciativa\b/.test(text);
}

const S='multiverse-d616';
const values=collection=>Array.from(collection?.contents??collection?.values?.()??collection??[]);
function initiativeRollOptions(message,data){
 const rolls=values(message?.rolls?.length?message.rolls:data?.rolls);
 return rolls.map(roll=>{
   if(typeof roll==='string'){try{roll=JSON.parse(roll);}catch{return {};}}
   return roll?.options??{};
 });
}
/** Initiative rolls (not narrative mentions of initiative or prompt cards). */
export function isInitiativeRoll(message,data={}){
 const flags=message?.flags?.[S]??data?.flags?.[S];
 const options=initiativeRollOptions(message,data);
 if(!options.length)return false;
 const native=options.some(o=>o.nativeInitiativeRoll===true);
 return native||!!flags?.initiative||(!flags?.itemId&&!flags?.ability&&(isInitiativeCard(message)||isInitiativeCard(data)));
}
/** Prefer the exact combatant, then the scene's actual token. Never grant
 * ownership based on the linked base Actor of a missing synthetic token. */
export function initiativeActor(message,data={},world=globalThis.game){
 const flags=message?.flags?.[S]?.initiative??data?.flags?.[S]?.initiative
   ??initiativeRollOptions(message,data).find(o=>o.nativeInitiativeRoll===true)?.nativeInitiativeCombatant;
 if(flags?.combatId&&flags?.combatantId){
   const combat=world?.combats?.get?.(flags.combatId)??(world?.combat?.id===flags.combatId?world.combat:null);
   const combatant=combat?.combatants?.get?.(flags.combatantId);
   if(combatant?.actor)return combatant.actor;
 }
 const speaker=message?.speaker??data?.speaker??{};
 if(speaker.token)return world?.scenes?.get?.(speaker.scene)?.tokens?.get?.(speaker.token)?.actor??null;
 if(flags?.combatId&&flags?.combatantId)return null;
 return speaker.actor?world?.actors?.get?.(speaker.actor)??null:null;
}
export function initiativeRecipients(actor,world=globalThis.game){
 return [...new Set(values(world?.users).filter(user=>user?.id&&(user.isGM||
   actor?.testUserPermission?.(user,'OWNER')===true)).map(user=>user.id))];
}
/** Only initiative roll documents get an actual private whisper. Apply this
 * after super._preCreate so v14's public/self/blind mode cannot override it. */
export function applyInitiativePrivacy(message,data={},world=globalThis.game){
 if(!isInitiativeRoll(message,data))return;
 const whisper=initiativeRecipients(initiativeActor(message,data,world),world);
 if(!whisper.length)return false; // Never accidentally publish an empty whisper.
 message.updateSource({whisper,blind:false,[`flags.${S}.initiativePrivacy`]:{version:1}});
 return true;
}

/** v14 can render a roll placeholder depending on visibility settings.
 * Explicitly suppress any such placeholder for non-recipients of new cards. */
export function initiativeAudienceAllows(message,user=globalThis.game?.user){
 const marker=message?.getFlag?.(S,'initiativePrivacy')??message?.flags?.[S]?.initiativePrivacy;
 if(marker?.version!==1)return true;
 return !!(user?.isGM||values(message?.whisper).includes(user?.id));
}
