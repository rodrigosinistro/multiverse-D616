/** Elemental Form — permanent, health-driven state; never edits token ownership or position. */
import {S,list,flag,primary} from './lot32-state.mjs';
import {copiedPowerUsable,powerDisrupted} from './power-control-rules.mjs';
import {hasEquipmentPermanentPower} from './equipment-permanent-effects.mjs';
import {withActorEffectWrite} from './effect-write-queue.mjs';
const live=e=>!!e&&!e.disabled&&!e.isSuppressed&&e.duration?.expired!==true;
export const FORM_STATUS='mmrpg.elemental-dispersed',FORM_FLAG='nativeElementalDispersed';
export const official=(i,name,set)=>i?.type==='power'&&i.name===name&&i.system?.powerSet===set;
export const isElementalForm=i=>official(i,'Elemental Form','Elemental Control');
export const usable=i=>!!i&&copiedPowerUsable(i)&&!powerDisrupted(i);
export const hasElementalForm=a=>!!a&&a.type!=='vehicle'&&(list(a?.items).some(i=>isElementalForm(i)&&usable(i))||hasEquipmentPermanentPower(a,'Elemental Form'));
export const isElementalDispersed=a=>hasElementalForm(a)&&a?.system?.health?.value!=null&&Number.isFinite(Number(a.system.health.value))&&Number(a.system.health.value)<=0;
export function formBadge(){
  return {name:'Forma Elemental — Dispersa',img:`systems/${S}/icons/four-elements.svg`,statuses:[FORM_STATUS],
    disabled:false,transfer:false,changes:[],duration:{},showIcon:2,flags:{core:{statusId:FORM_STATUS},[S]:{[FORM_FLAG]:{version:1}}}};
}
export async function syncElementalForm(actor,{announce=false}={}){
  if(!primary()||!actor?.effects||actor.type==='vehicle')return null;
  return withActorEffectWrite(actor,async()=>{
    if(!primary())return null;
    const existing=list(actor.effects).filter(e=>flag(e,FORM_FLAG)?.version===1),dispersed=isElementalDispersed(actor);
    const keep=dispersed?existing.find(live):null,remove=existing.filter(e=>e!==keep);
    if(remove.length)await actor.deleteEmbeddedDocuments('ActiveEffect',remove.map(e=>e.id));
    let transition=null;
    if(dispersed&&!keep){
      await actor.createEmbeddedDocuments('ActiveEffect',[formBadge()]);transition='dispersed';
    }else if(!dispersed&&existing.length)transition='reformed';
    if(announce&&transition&&hasElementalForm(actor)&&globalThis.ChatMessage?.create){
      const note=transition==='dispersed'?'perdeu coesão e se dispersou. Recuperando ao menos 1 Health, pode se recompor.':'recuperou Health e recompôs sua forma elemental.';
      const safe=String(actor.name??'').replace(/[<>&"']/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[c]));
      await ChatMessage.create({speaker:{actor:actor.id,alias:actor.name},content:`<p><b>Elemental Form</b> — ${safe} ${note}</p>`});
    }
    return transition;
  });
}
