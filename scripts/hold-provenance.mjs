/** Exact token provenance added in v0.3.6. Legacy effects can be resolved
 * via the originating message; if it was deleted, only an unambiguous
 * single token of the source Actor in that scene is accepted. */
const S='multiverse-d616';
const list=c=>Array.from(c?.contents??c?.values?.()??c??[]);
const uuid=t=>t?.uuid??(t?.parent?.id&&t?.id?'Scene.'+t.parent.id+'.Token.'+t.id:null);
export function sourceMatchesHold(source,flag,{context=globalThis.game}={}){
  if(!source?.actor?.uuid||flag?.sourceActorUuid!==source.actor.uuid||!uuid(source))return false;
  if(flag.sourceTokenUuid)return flag.sourceTokenUuid===uuid(source);
  const msg=context?.messages?.get?.(flag.messageId),speaker=msg?.speaker;
  if(speaker?.scene&&speaker?.token){
    // A stored source token is authoritative even if another copy of the
    // same linked Actor is selected or the original token was removed.
    return uuid(source)===`Scene.${speaker.scene}.Token.${speaker.token}`;
  }
  const siblings=list(source.parent?.tokens).filter(t=>t.actor?.uuid===source.actor.uuid);
  return siblings.length===1&&uuid(siblings[0])===uuid(source);
}

/** Keep the attack's roll identity for condition receipts; use the original
 * restraint identity only when grouping escapes and concentration cleanup. */
export function restraintIdentity(effect){
  const f=effect?.flags?.[S]?.powerCondition??effect?.getFlag?.(S,'powerCondition');
  const o=f?.restraintOrigin;
  if(f?.powerName==='Telekinetic Crush'&&f.status==='pinned'&&o?.powerName==='Telekinetic Grab'&&
    o.sourceActorUuid===f.sourceActorUuid&&o.recipientUuid===f.recipientUuid&&
    o.concentrationEffectId===f.concentrationEffectId&&o.sourceItemId&&o.messageId)
    return {...f,...o,status:f.status};
  return f;
}
export function sameRestraint(a,b){
  return !!a&&!!b&&['sourceActorUuid','sourceItemId','recipientUuid','concentrationEffectId','messageId'].every(k=>a[k]&&a[k]===b[k]);
}
/** Recheck the live Grabbed document and the original caster's concentration
 * at damage confirmation; an old roll may never resurrect an escaped hold. */
export function telekineticOriginLive(origin,source,target){
  if(origin?.powerName!=='Telekinetic Grab'||!source||!target||
    origin.recipientUuid!==uuid(target)||!sourceMatchesHold(source,origin))return false;
  const fx=source.actor?.effects?.get?.(origin.concentrationEffectId)??list(source.actor?.effects).find(e=>e.id===origin.concentrationEffectId);
  const holder=fx?.flags?.[S]?.concentrationPower;
  const live=e=>!!e&&!e.disabled&&!e.isSuppressed&&e.duration?.expired!==true;
  return live(fx)&&holder?.transient===true&&holder.itemId===origin.sourceItemId&&
    list(target.actor?.effects).some(e=>live(e)&&restraintIdentity(e)?.status==='grabbed'&&
      sameRestraint(restraintIdentity(e),origin)&&sourceMatchesHold(source,restraintIdentity(e)));
}
