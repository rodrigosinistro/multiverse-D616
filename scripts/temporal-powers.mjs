/** Shared temporal guards. No document writes; used by the authoritative tracker. */
const S='multiverse-d616';
export const TAG_FLAG='nativeTimeOutTag';
export const phaseAllows=(phase,id)=>!phase||(phase.participantIds??[phase.combatantId]).includes(id);
export function tagExpired(tag,combat){
 if(!tag||tag.combatId!==combat?.id)return false;
 if(!combat.started)return true;
 if(combat.getFlag?.(S,'timeOutPhase'))return false;
 const round=Number(combat.round),turn=Number(combat.turn);
 const index=Array.from(combat.turns??[]).findIndex(c=>c.id===tag.anchorId);
 return round>tag.endRound||(round===tag.endRound&&turn>=(index<0?tag.anchorTurn:index));
}
export function tagActive(tag,combat){return !!tag&&!!combat?.started&&tag.combatId===combat.id&&!tagExpired(tag,combat);}
export function actorTimeTagged(actor,combat){return Array.from(actor?.effects?.contents??actor?.effects?.values?.()??actor?.effects??[]).some(e=>!e.disabled&&tagActive(e.flags?.[S]?.[TAG_FLAG],combat));}

export const TAG_STATUS='mmrpg.time-out-tag';
/** Evaluate a destination at its prospective round/turn, not the current one.
 * A skipped anchor still expires the tag at the correct point in initiative. */
export function timeTaggedAt(combat,combatant,round,turn){
 const position={id:combat.id,started:combat.started,round,turn,turns:combat.turns,getFlag:(...args)=>combat.getFlag?.(...args)};
 return actorTimeTagged(combatant?.actor??combatant?.token?.actor,position);
}
/** Redirect only destinations frozen by Tag. Keep the native initiative order,
 * skip defeated when configured, and never write an intermediate frozen turn. */
export function skipTaggedDestination(combat,round,turn,direction=1,{skipDefeated=false}={}){
 const turns=Array.from(combat?.turns??[]);
 if(!combat?.started||!turns.length||!Number.isInteger(round)||round<1||!Number.isInteger(turn)||!turns[turn]||!timeTaggedAt(combat,turns[turn],round,turn))return null;
 let r=round,t=turn;
 const limit=turns.length*8; // max duration is six rounds; bounded even with malformed data
 for(let i=0;i<limit;i++){
  t+=direction<0?-1:1;
  if(t>=turns.length){t=0;r++;}else if(t<0){t=turns.length-1;r--;}
  if(r<1)return null;
  if((!skipDefeated||!turns[t].defeated)&&!timeTaggedAt(combat,turns[t],r,t))return {round:r,turn:t};
 }
 return null;
}
