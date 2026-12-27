/** Shared state predicates, deliberately independent of Foundry hook registration. */
export const LOT24_SYSTEM='multiverse-d616', LOT24_STATE='nativeLot24State', LOT24_PHASE='nativeLot24Phase', LOT24_IMAGE='nativeLot24Image', LOT24_OBJECT='nativeLot24Object';
const S=LOT24_SYSTEM;
export const lot24All=x=>Array.from(x?.contents??x?.values?.()??x??[]);
export const liveLot24Effect=e=>!!e&&!e.disabled&&e.duration?.expired!==true;
export const lot24Flag=(d,k)=>d?.getFlag?.(S,k)??d?.flags?.[S]?.[k];
export function lot24LinkEffect(link){
 const source=globalThis.game?.scenes?.get?.(link?.sceneId)?.tokens?.get?.(link?.sourceId);
 const fx=source?.actor?.effects?.get?.(link?.effectId)??lot24All(source?.actor?.effects).find(e=>e.id===link?.effectId);
 const st=lot24Flag(fx,LOT24_STATE);
 return source?.actor?.uuid===link?.sourceActorUuid&&liveLot24Effect(fx)&&st?.messageId===link?.messageId&&st?.kind===link?.kind?fx:null;
}
export function phaseOtherActive(actor){return lot24All(actor?.effects).some(e=>{
 const link=lot24Flag(e,LOT24_PHASE),fx=link&&lot24LinkEffect(link),st=lot24Flag(fx,LOT24_STATE);
 return liveLot24Effect(e)&&link?.targetActorUuid===actor?.uuid&&!!fx&&st?.targets?.some(t=>t.id===link.targetId&&t.actorUuid===actor.uuid);
});}
export function basicPhaseActive(actor){return phaseOtherActive(actor)||lot24All(actor?.effects).some(e=>{
 const cp=lot24Flag(e,'concentrationPower'),i=actor?.items?.get?.(cp?.itemId);
 return liveLot24Effect(e)&&cp?.transient===true&&i?.type==='power'&&i.system?.powerSet==='Phasing'&&['Phase Self','Quick Phase'].includes(i.name);
});}
export function phaseWalkActive(actor){return basicPhaseActive(actor)&&lot24All(actor?.effects).some(e=>liveLot24Effect(e)&&lot24Flag(e,LOT24_STATE)?.kind==='walk');}
export const mirrorImageToken=t=>!!lot24Flag(t,LOT24_IMAGE);
