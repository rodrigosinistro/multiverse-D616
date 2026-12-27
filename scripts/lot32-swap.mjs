/** Swap Items / Swap Status. Park the originals on their owners and lend a scoped copy.
 * Only a small set of timing fields can cross actors, never flags from the source effect. */
import {S,LOAN,STATE,list,flag,primary,combatantFor,loanOriginal} from './lot32-state.mjs';
import {getAttachedPowers} from './item-attached-powers.mjs';
import {controlEffect} from './power-control-rules.mjs';
import {conditionReference} from './condition-reference.mjs';
import {powerConditionExpiryDecision} from './power-conditions.mjs';
import {getElementalFantasticRule,shouldExpireElementalTargetStatus} from './elemental-fantastic.mjs';

const CUSTOM='customAutomationCondition', NATIVE='powerCondition', ELEMENTAL='elementalFantastic';
const statusNames=Object.freeze({
  ablaze:'Em Chamas (Ablaze)',bleeding:'Sangrando (Bleeding)',corroding:'Corroído (Corroding)',
  pinned:'Imobilizado (Pinned)',prone:'Caído (Prone)',restrained:'Restrito (Restrained)',
  paralyzed:'Paralisado (Paralyzed)',blinded:'Cego (Blinded)',deafened:'Surdo (Deafened)',
  confused:'Confuso (Confused)',charmed:'Encantado (Charmed)',dominated:'Dominado (Dominated)',
  frightened:'Amedrontado (Frightened)',stunned:'Atordoado (Stunned)',surprised:'Surpreso (Surprised)',
  unconscious:'Inconsciente (Unconscious)',exhausted:'Exausto (Exhausted)',
  poisoned:'Envenenado (Poisoned)',infected:'Infectado (Infected)'
});
const ordinary=new Set(Object.keys(statusNames).map(x=>'mmrpg.'+x));
export function swapStatusCatalog(){
  return Object.entries(statusNames).map(([key,label],index)=>({
    id:String(index),status:'mmrpg.'+key,label:conditionReference('mmrpg.'+key)?.name||label
  }));
}
const opts={d616Swap:true};
const clone=x=>JSON.parse(JSON.stringify(x));
const statusOf=fx=>[...new Set([...list(fx?.statuses),fx?.flags?.core?.statusId].filter(Boolean))];
const active=fx=>!!fx&&!fx.disabled&&fx.duration?.expired!==true;
const values=(a,k)=>list(k==='items'?a?.items:a?.effects);
const docType=k=>k==='items'?'Item':'ActiveEffect';
const statusConfig=id=>Array.isArray(globalThis.CONFIG?.statusEffects)
  ?CONFIG.statusEffects.find(s=>s.id===id):globalThis.CONFIG?.statusEffects?.[id];

// Foundry v14 prepares a stored null duration.value as positive Infinity.
// An indefinite status therefore has neither a finite native duration nor
// an expiry event. Never confuse Infinity with a timed duration (or ignore
// an expiry-only effect). Inspect both persisted and prepared values, without
// modifying the original or its independent D616 turn-counting metadata.
function hasNativeDuration(fx){
  return [fx?._source?.duration,fx?.duration].some(d=>{
    if(!d)return false;
    if(d.expiry!=null&&d.expiry!=='')return true;
    return d.value!=null&&d.value!==Infinity;
  });
}

// A Fantastic's metadata describes how an ordinary status was inflicted. It
// does not by itself make that status dependent on the originating power.
// Only the canonical status belonging to the declared element is supported.
function elementalProvenance(id,n,e){
  if(!n?.element&&!e)return true;
  const element=e?.element??n?.element,rule=getElementalFantasticRule(element);
  if(!rule||rule.statusId!==id||rule.custom||rule.noteOnly||n?.custom||e?.custom)return false;
  if(n?.element&&n.element!==element)return false;
  if(n?.status&&'mmrpg.'+n.status!==id)return false;
  if(e){
    if(e.source==='condition-roll'){
      if(!n||n.element!==element)return false;
    }else if(e.source==='fantastic'){
      if(n||Number(e.rounds??0)!==Number(rule.rounds??0)||!rule.rounds&&e.managedTargetExpiry)return false;
    }else return false;
  }
  return true;
}
const allowedStatusFlags=new Set([CUSTOM,NATIVE,ELEMENTAL]);
const knownFlags=data=>Object.keys(data).every(k=>allowedStatusFlags.has(k));
const nativeLinked=n=>!!(n?.concentrationEffectId||n?.custom||n?.webTrapRegionId||n?.grabberUuid);
const elementalTimed=e=>e?.source==='fantastic'&&Number(e.rounds)>0;
function nextTargetRound(combat,id){
  const index=list(combat?.turns??combat?.combatants).findIndex(cb=>cb.id===id);
  if(index<0||!Number.isSafeInteger(combat?.round)||!Number.isSafeInteger(combat?.turn)||combat.turn<0)return null;
  // The turn currently in progress is already counted; preserve the count of
  // FUTURE affected turns, not a newly restarted one-round duration.
  return combat.round+(index<=combat.turn?1:0);
}
function elementalRemaining(e,combat){
  if(!e||!combat?.started||e.combatId!==combat.id||e.managedTargetExpiry!==true||
    !Number.isSafeInteger(e.expireAtRound)||!Number.isSafeInteger(e.rounds)||e.rounds<1)return null;
  const next=nextTargetRound(combat,e.targetCombatantId);
  return next===null?null:Math.max(0,e.expireAtRound-next);
}
function retargetElementalClock(e,cb,combat){
  const remaining=elementalRemaining(e,combat),next=nextTargetRound(combat,cb?.id);
  if(remaining===null||next===null)return null;
  // No source actor, attack, element, or power id is copied to another sheet.
  // The existing elemental expiry hook only needs these timing fields.
  return {source:'fantastic',combatId:e.combatId,managedTargetExpiry:true,
    targetCombatantId:cb.id,expireAtRound:next+remaining,rounds:e.rounds};
}
function conditionChoice(fx){
  const ids=statusOf(fx),id=ids[0],data=fx.flags?.[S]??{},n=data[NATIVE],u=data[CUSTOM],e=data[ELEMENTAL],combat=globalThis.game?.combat;
  if(!active(fx)||ids.length!==1||!ordinary.has(id)||fx.isSuppressed||fx.transfer||
     (fx.system?.changes??fx.changes??[]).length||hasNativeDuration(fx)||
     !knownFlags(data)||nativeLinked(n)||!elementalProvenance(id,n,e)||
     (u&&(n||e)))return null;
  if(n?.expires&&(!['round','turn'].includes(n.expires)||!combat?.started||n.combatId!==combat.id||
      !n.anchorId||powerConditionExpiryDecision(n,combat)===true))return null;
  if(u&&(!['manual','rounds','turns'].includes(u.mode)||u.mode!=='manual'&&
      (!combat?.started||u.combatId!==combat.id||!Number.isSafeInteger(u.count)||u.count<1)))return null;
  const label=conditionReference(id)?.name||statusNames[id.slice(6)]||statusConfig(id)?.name||fx.name||id;
  let duration='até remoção pela regra';
  if(elementalTimed(e)){
    const left=elementalRemaining(e,combat);
    if(left===null||shouldExpireElementalTargetStatus(fx,combat))return null;
    duration=left?left+' turno(s) futuro(s) restante(s) · elemental':'até o próximo turno do afetado · elemental';
  }
  if(n?.expires)duration=n.expires==='turn'?'1 turno, contagem em curso':'1 rodada, contagem em curso';
  if(u?.mode==='rounds'){
    const left=u.count-(combat.round-u.appliedRound);
    if(!(left>0))return null;
    duration=left+' rodada(s) restante(s)';
  }
  if(u?.mode==='turns')duration=Math.max(0,u.count-(u.turnStarts??0))+' turno(s) restante(s)';
  return {id:fx.id,doc:fx,status:id,label,duration};
}

// Explain the current exclusions without changing the transfer allowlist.
export function excludedSwapStatuses(actor){
  return values(actor,'status').filter(fx=>active(fx)&&statusOf(fx).length&&!conditionChoice(fx)).map(fx=>{
    const ids=statusOf(fx),data=fx.flags?.[S]??{},n=data[NATIVE];
    let reason='Duração ou vínculo não suportado';
    if(ids.length!==1)reason='Efeito combina várias condições';
    else if(!ordinary.has(ids[0]))reason='Estado especial do sistema';
    else if(fx.isSuppressed)reason='Efeito suprimido';
    else if(fx.transfer||(fx.system?.changes??fx.changes??[]).length)reason='Possui modificadores próprios ou pertence a equipamento';
    else if(n?.concentrationEffectId)reason='Vinculada à Concentração de outro poder';
    else if(nativeLinked(n)||!knownFlags(data)||!elementalProvenance(ids[0],n,data[ELEMENTAL])||
      data[CUSTOM]&&(n||data[ELEMENTAL]))reason='Vínculo especial de automação';
    else if(hasNativeDuration(fx))reason='Duração ou evento de expiração nativo não transferível';
    const label=ids.map(id=>conditionReference(id)?.name||statusNames[id.slice(6)]||statusConfig(id)?.name||fx.name||id).join(' + ');
    return {label,reason};
  });
}
export function choicesFor(actor,kind){
  if(kind==='status')return values(actor,kind).map(conditionChoice).filter(Boolean);
  if(kind!=='items')return [];
  return values(actor,kind).filter(i=>['item','weapon'].includes(i.type)&&!flag(i,LOAN)&&
    !flag(i,'nativeVenomSwordWeapon')&&!flag(i,'nativeCopiedPower')&&!flag(i,'bound')&&
    !i.system?.bound&&!i.system?.fixed&&!getAttachedPowers(i).some(p=>controlEffect(actor,p.id)))
    .map(i=>({id:i.id,doc:i,label:i.name,duration:[i.type==='weapon'?(i.system?.equipped?'arma equipada':'arma'):'item',
      ...getAttachedPowers(i).map(p=>p.name??p.data?.name)].filter(Boolean).join(' · ')}));
}
function selectedEntries(from,to,k,ids){
  if(!Array.isArray(ids)||ids.some(id=>typeof id!=='string')||ids.length!==new Set(ids).size)
    throw Error('Seleção inválida ou duplicada.');
  const all=choicesFor(from.actor,k);
  return ids.map(id=>{
    const entry=all.find(e=>e.id===id);
    if(!entry)throw Error('A seleção mudou ou contém um efeito vinculado. Solicite novamente.');
    if(k==='status'){
      const n=flag(entry.doc,NATIVE),u=flag(entry.doc,CUSTOM),e=flag(entry.doc,ELEMENTAL);
      if((n?.expires==='turn'||u?.mode==='turns')&&!combatantFor(to))
        throw Error('Para transferir uma condição por turnos, o destinatário precisa estar na iniciativa.');
      if(elementalTimed(e)&&(!combatantFor(to)||combatantFor(from)?.id!==e.targetCombatantId||
        !retargetElementalClock(e,combatantFor(to),game.combat)))
        throw Error('Para transferir uma condição elemental temporária, os dois tokens precisam ter a iniciativa correspondente.');
      const immunities=to.actor.system?.immunities?.conditions??to.actor.system?.conditionImmunities;
      if(immunities?.has?.(entry.status)||Array.isArray(immunities)&&immunities.includes(entry.status))
        throw Error('O destinatário tem imunidade registrada a essa condição.');
    }
    return {...entry,from,to};
  });
}
export function transferPlan(source,target,kind,selection){
  const entries=[...selectedEntries(source,target,kind,selection?.give),
    ...selectedEntries(target,source,kind,selection?.take)];
  if(!entries.length)throw Error('Escolha pelo menos um item ou condição para trocar.');
  if(kind==='status')for(const e of entries){
    const other=list(e.to.actor.effects).filter(x=>active(x)&&statusOf(x).includes(e.status));
    if(other.some(x=>!entries.some(v=>v.doc===x))||
        entries.some(v=>v!==e&&v.to===e.to&&v.status===e.status))
      throw Error('Condição repetida. O Mestre precisa resolver essa sobreposição.');
  }
  return entries;
}

// A synthetic timer belongs to the receiving token. A round counted from a
// different caster retains that anchor. Never transfer an origin or message ID.
function clock(entry){
  const n=flag(entry.doc,NATIVE),u=flag(entry.doc,CUSTOM),e=flag(entry.doc,ELEMENTAL);
  if(elementalTimed(e)){
    const timer=retargetElementalClock(e,combatantFor(entry.to),game.combat);
    if(!timer)throw Error('Duração elemental indisponível.');
    return {[ELEMENTAL]:timer};
  }
  if(n?.expires)return {[NATIVE]:{expires:n.expires,combatId:n.combatId,
    anchorId:n.expires==='turn'?combatantFor(entry.to).id:n.anchorId,
    initialPosition:n.initialPosition,witnessedTargetTurn:n.witnessedTargetTurn||
      (n.expires==='turn'&&String(n.initialPosition).split(':')[2]===n.anchorId?n.initialPosition:'')}};
  if(u?.mode==='turns'||u?.mode==='rounds')return {[CUSTOM]:{version:1,mode:u.mode,statusId:entry.status,
    count:u.count,combatId:u.combatId,appliedRound:u.appliedRound,turnStarts:u.turnStarts??0,
    anchorId:combatantFor(entry.to)?.id??null,lastTurnKey:u.lastTurnKey??''}};
  return {};
}
function makeCopy(entry,link){
  const i=entry.doc;
  if(link.kind==='status'){
    const cfg=statusConfig(entry.status);
    return {name:entry.label+' — Swap Status',statuses:[entry.status],showIcon:2,
      img:cfg?.img??cfg?.icon??i.img??`systems/${S}/icons/m.svg`,disabled:false,transfer:false,
      changes:[],duration:{},flags:{core:{statusId:entry.status},[S]:{...clock(entry),[LOAN]:link}}};
  }
  const data=i.toObject(),powers=clone(getAttachedPowers(i));
  // A borrowed power cannot be mistaken for a power of the same name or ID.
  for(const power of powers)power.id=foundry.utils.randomID(16);
  const effects=(data.effects??[]).map(({_id,origin,flags,_stats,...effect})=>effect);
  const flags={[S]:{[LOAN]:link,attachedPowers:powers}};
  if(i.flags?.[S]?.vfx)flags[S].vfx=clone(i.flags[S].vfx);
  return {name:i.name,img:i.img,type:i.type,system:clone(data.system),effects,flags};
}
function parkPatch(entry,link){
  const d=entry.doc,patch={};
  if(link.kind==='items'){
    if(d.type==='weapon'){
      link.equipped=d.system.equipped===true;
      patch['system.equipped']=false;
    }
  }else{
    patch.disabled=true;
    const n=flag(d,NATIVE),u=flag(d,CUSTOM);
    if(n?.expires){link.expires=n.expires;patch[`flags.${S}.${NATIVE}.expires`]=null;}
    if(u?.mode&&u.mode!=='manual'){link.mode=u.mode;patch[`flags.${S}.${CUSTOM}.mode`]='manual';}
  }
  patch[`flags.${S}.${LOAN}`]=link;
  return patch;
}
export async function lendEntries(st,entries){
  for(const entry of entries){
    const d=entry.doc,a=entry.from.actor,b=entry.to.actor;
    if(!choicesFor(a,st.kind).some(e=>e.doc===d))throw Error('A seleção da troca mudou.');
    const base={...st,ownerUuid:a.uuid,holderUuid:b.uuid,originalId:d.id};
    const copy=makeCopy(entry,{...base,role:'copy'});
    await d.update(parkPatch(entry,{...base,role:'original'}),opts);
    if(!loanOriginal(d))throw Error('Não foi possível reservar o original.');
    const created=await b.createEmbeddedDocuments(docType(st.kind),[copy],opts);
    if(created?.length!==1||flag(created[0],LOAN)?.messageId!==st.messageId)
      throw Error('Falha ao conceder a troca temporária.');
  }
}

const matching=(l,st)=>l&&l.messageId===st.messageId&&l.effectId===st.effectId&&l.kind===st.kind&&
  l.sourceActorUuid===st.sourceActorUuid&&l.targetActorUuid===st.targetActorUuid;
function sideActors(st,extra){
  const scene=game.scenes?.get(st.sceneId);
  const candidates=[...extra,scene?.tokens?.get(st.sourceId)?.actor,scene?.tokens?.get(st.targetId)?.actor,...list(game.actors)];
  return [st.sourceActorUuid,st.targetActorUuid].map(id=>candidates.find(a=>a?.uuid===id)).filter(Boolean);
}
const opposite=(a,st)=>a.uuid===st.sourceActorUuid?st.targetActorUuid:st.sourceActorUuid;
/** Release only the effects/items reserved by this exact cast. A cured or expired
 * temporary condition is consumed. A failed activation always releases the originals. */
export async function releaseEntries(st,{rollback=false,extra=[]}={}){
  if(!primary()||!['items','status'].includes(st?.kind)||!st.messageId||!st.effectId)return;
  const actors=sideActors(st,extra),docs=actors.flatMap(a=>values(a,st.kind).map(d=>({a,d,l:flag(d,LOAN)})))
    .filter(x=>matching(x.l,st));
  const copies=docs.filter(({a,l})=>l.role==='copy'&&a.uuid===l.holderUuid&&l.ownerUuid===opposite(a,st));
  const originals=docs.filter(({a,d,l})=>l.role==='original'&&a.uuid===l.ownerUuid&&
    l.holderUuid===opposite(a,st)&&d.id===l.originalId);
  for(const {a,d,l} of originals){
    const copy=copies.find(x=>x.l.originalId===d.id&&x.l.ownerUuid===a.uuid)?.d;
    const patch={[`flags.${S}.-=${LOAN}`]:null};
    if(st.kind==='items'){
      if(d.type==='weapon')patch['system.equipped']=l.equipped===true;
    }else{
      if(!rollback&&actors.length===2&&!active(copy)){
        await a.deleteEmbeddedDocuments('ActiveEffect',[d.id],opts);
        continue;
      }
      // Original elemental flags remain on the parked document. Re-anchor
      // only the expiring clock on return, using the copy's remaining turns.
      const originalElement=flag(d,ELEMENTAL),copyElement=flag(copy,ELEMENTAL);
      if(!rollback&&active(copy)&&elementalTimed(originalElement)){
        const scene=game.scenes?.get(st.sceneId),token=scene?.tokens?.get(a.uuid===st.sourceActorUuid?st.sourceId:st.targetId),
          timer=token?.actor?.uuid===a.uuid&&!shouldExpireElementalTargetStatus(copy,game.combat)?
            retargetElementalClock(copyElement,combatantFor(token),game.combat):null;
        if(!timer){
          await a.deleteEmbeddedDocuments('ActiveEffect',[d.id],opts);
          continue;
        }
        patch[`flags.${S}.${ELEMENTAL}.targetCombatantId`]=timer.targetCombatantId;
        patch[`flags.${S}.${ELEMENTAL}.expireAtRound`]=timer.expireAtRound;
      }
      patch.disabled=false;
      if(l.expires){
        patch[`flags.${S}.${NATIVE}.expires`]=l.expires;
        if(!rollback&&flag(copy,NATIVE)?.witnessedTargetTurn)
          patch[`flags.${S}.${NATIVE}.witnessedTargetTurn`]=flag(copy,NATIVE).witnessedTargetTurn;
      }
      if(l.mode){
        patch[`flags.${S}.${CUSTOM}.mode`]=l.mode;
        if(!rollback&&l.mode==='turns'&&flag(copy,CUSTOM))
          for(const key of ['turnStarts','lastTurnKey'])patch[`flags.${S}.${CUSTOM}.${key}`]=flag(copy,CUSTOM)[key];
      }
    }
    await d.update(patch,opts);
    if(loanOriginal(d))throw Error('Falha ao devolver o original.');
  }
  for(const {a,d} of copies){
    if(st.kind==='items'){
      const concentration=getAttachedPowers(d).map(p=>controlEffect(a,p.id)?.id).filter(Boolean);
      if(concentration.length)await a.deleteEmbeddedDocuments('ActiveEffect',concentration,opts);
    }
    await a.deleteEmbeddedDocuments(docType(st.kind),[d.id],opts);
  }
}
export function guardLoanHooks(hooks){
  hooks.on('preCreateItem',(d,_data,o)=>{if(flag(d,LOAN)&&!(primary()&&o?.d616Swap))return false;});
  for(const name of ['preDeleteItem','preUpdateItem'])hooks.on(name,(d,ch,o)=>{
    const options=name==='preDeleteItem'?ch:o;
    if(!flag(d,LOAN)||primary()&&options?.d616Swap)return;
    if(name==='preUpdateItem'&&!loanOriginal(d)&&d.type==='weapon'&&
      (Object.keys(ch).length===1&&('system.equipped' in ch||
       (ch.system&&Object.keys(ch.system).length===1&&'equipped' in ch.system))))return;
    globalThis.ui?.notifications?.warn?.('Item sob Swap Items. Encerre a concentração para editar ou excluir.');
    return false;
  });
}
