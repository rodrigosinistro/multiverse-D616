/** Owner-removable temporary form entries in the existing conditions tray.
 * Partial Phase is now text/Focus only; a legacy marker can still be removed.
 * These entries are not core statuses: no fabricated Token HUD palette entries.
 */
import {SHAPE40,PARTIAL40} from './lot40-state.mjs';
import {S,list,flag,escapeHtml as esc} from './lot32-state.mjs';
import {withActorEffectWrite} from './effect-write-queue.mjs';
import {effectiveActorTokenSize,syncActorTokenSize,RESIZE_SKIP_OPTION} from './token-size.mjs';

export const LOT40_TRAY_PREFIX='d616.lot40-effect.';
const shape=e=>flag(e,SHAPE40)?.version===1;
const legacyPartial=e=>flag(e,PARTIAL40)?.version===1;
function trayEntry(e){
 if(!e?.id||e.disabled||e.isSuppressed||e.duration?.expired===true||!shape(e)&&!legacyPartial(e))return null;
 const info=flag(e,SHAPE40);
 return {id:LOT40_TRAY_PREFIX+e.id,effectId:e.id,
  name:shape(e)?'Shape-Shift — '+esc(info.form||'Forma alterada'):'Partial Phase (efeito antigo)',
  // Use the catalog power icon; old effects used a Foundry default icon.
  icon:'systems/'+S+'/icons/'+(shape(e)?'super-powers.svg':'phasing.svg'),
  description:shape(e)?'Forma: '+esc(info.form||'')+' · Tamanho: '+esc(info.size||'')+
    (info.flight>0?' · Voo: '+esc(info.flight):'')+(info.swim>0?' · Natação: '+esc(info.swim):'')+
    (info.capabilities?' · '+esc(info.capabilities):''):'Marcador da versão anterior. O poder não mantém mais efeito ativo.',
  remove:shape(e)?'Clique no × para retornar à forma natural.':'Clique no × para remover o marcador antigo.'};
}
export function listLot40TrayEntries(actor){
 return list(actor?.effects).map(trayEntry).filter(Boolean);
}
export function findLot40TrayEffect(actor,id){
 if(!String(id??'').startsWith(LOT40_TRAY_PREFIX))return null;
 const effect=list(actor?.effects).find(e=>e.id===String(id).slice(LOT40_TRAY_PREFIX.length));
 return effect&&trayEntry(effect)?.id===id?effect:null;
}
export function mayRemoveLot40TrayEffect(actor,id,user=globalThis.game?.user){
 return !!(actor&&user&&(user.isGM||actor.testUserPermission?.(user,globalThis.CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER??3))&&findLot40TrayEffect(actor,id));
}
/** Delete only the exact actor-owned effect, and await dimension restoration.
 * The normal token-size hook is skipped only for this deletion; no double sync.
 * No action/Focus/concentration bookkeeping is invoked.
 */
export async function removeLot40TrayEffect(actor,id,user=globalThis.game?.user){
 if(!mayRemoveLot40TrayEffect(actor,id,user))return false;
 return withActorEffectWrite(actor,async()=>{
  if(!mayRemoveLot40TrayEffect(actor,id,user))return false;
  const e=findLot40TrayEffect(actor,id),wasShape=shape(e);
  await actor.deleteEmbeddedDocuments('ActiveEffect',[e.id],{[RESIZE_SKIP_OPTION]:true});
  if(list(actor.effects).some(x=>x.id===e.id))return false;
  if(wasShape)await syncActorTokenSize(actor,effectiveActorTokenSize(actor),{cleanLegacy:false});
  return true;
 });
}
