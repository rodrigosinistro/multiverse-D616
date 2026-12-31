/** v0.3.5 — movement-dependent concentration follows action expenditure,
 * never position changes. This module does not modify the concentration ledger;
 * the existing ActiveEffect deletion hooks handle that and dependent effects.
 */
import {automationEnabled} from './automation-settings.mjs';
import {chooseD616Dialog} from './dialog-v14.mjs';

const NS='multiverse-d616';
const list=c=>Array.from(c?.contents??c?.values?.()??c??[]);
export const isShieldWall=item=>item?.type==='power'&&item.name==='Shield Wall'&&item.system?.powerSet==='Shield Bearer';
const isOperationsCenter=item=>item?.type==='power'&&item.name==='Operations Center'&&item.system?.powerSet==='Tactics';

export function movementConcentrationEffects(actor,{excludeItemId=null}={}){
  return list(actor?.effects).filter(e=>{
    const holder=e?.flags?.[NS]?.concentrationPower;
    if(!e?.id||e.disabled||e.duration?.expired===true||holder?.transient!==true||!holder.itemId||holder.itemId===excludeItemId)return false;
    const item=actor?.items?.get?.(holder.itemId)??list(actor?.items).find(i=>i.id===holder.itemId);
    return isShieldWall(item)||isOperationsCenter(item);
  });
}
export function movementConcentrationEnabled(){
  return automationEnabled('concentration')&&automationEnabled('turnActions');
}

/** Called only after a successful Movement Action debit, on the GM. If
 * cleanup fails, do not roll back an already-committed tracker transaction. */
export async function endMovementConcentration(actor,{excludeItemId=null}={}){
  if(!globalThis.game?.user?.isGM||!movementConcentrationEnabled()||!actor?.deleteEmbeddedDocuments)return 0;
  const ids=movementConcentrationEffects(actor,{excludeItemId}).map(e=>e.id);
  if(!ids.length)return 0;
  try{
    await actor.deleteEmbeddedDocuments('ActiveEffect',ids);
    return ids.length;
  }catch(error){
    console.error('[D616] Encerramento de concentração por Ação de Movimento:',error);
    globalThis.ui?.notifications?.warn?.('A Ação de Movimento foi registrada. O Mestre deve conferir o encerramento de Shield Wall / Operations Center.');
    return 0;
  }
}

/** Legacy callers can supply an explicit data flag. Never invoke the
 * deprecated DatabaseUpdateOperation#forced accessor (including an inherited
 * accessor); Foundry v14 reports movement separately from database updates. */
export function explicitForcedMovementFlag(source){
  return source!=null&&Object.getOwnPropertyDescriptor(source,'forced')?.value===true;
}

/** Foundry v14 methods describe transport, not rules intent. Do not assume
 * that api, unconstrained movement or a GM drag means forced displacement.
 * Explicit local flags mark automated displacement; uncertain moves can be
 * adjudicated by the GM while affected concentration is active.
 */
export function movementActionIntent({movement,operation,groupForced=false,embarked=false,user,owned=false}={}){
  const sources=[movement,operation,movement?.options,operation?.options,operation?.movement];
  if(groupForced||embarked||sources.some(s=>s?.d616GroupForced===true||s?.d616VehicleSync===true||explicitForcedMovementFlag(s)||
    ['forced','knockback','push','pull'].includes(String(s?.method??'').toLowerCase())))return 'forced';
  const methods=sources.map(s=>String(s?.method??'').toLowerCase());
  if(methods.some(m=>['config','paste','undo'].includes(m)))return 'administrative';
  const method=methods.find(Boolean);
  if(['dragging','keyboard','hud'].includes(method)&&user&&!user.isGM&&owned)return 'voluntary';
  return 'review';
}

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function confirmMovementActionIntent(actor,distance,{choose=chooseD616Dialog}={}){
  if(!movementConcentrationEnabled()||!movementConcentrationEffects(actor).length)return true;
  const decision=await choose({
    title:'Ação de Movimento — Concentração',
    content:`<p><strong>${esc(actor?.name??'Personagem')}</strong> se deslocou ${esc(Math.round(distance*100)/100)} espaços mantendo Shield Wall ou Operations Center.</p><p>Esse deslocamento foi voluntário (aplicar créditos e registrar eventual Ação de Movimento) ou forçado / sem gasto de ação?</p><p>Somente o gasto de Ação de Movimento encerra a concentração.</p>`,
    width:530,defaultAction:'preserve',closeValue:null,
    buttons:[
      {action:'voluntary',label:'Voluntário — registrar',value:true},
      {action:'preserve',label:'Forçado / sem gasto',value:false},
    ],
  });
  return decision===true;
}
