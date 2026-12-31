import {createChatKeyIndex} from './chat-key-index.mjs';
/** Lote 39 — private, observer-scoped telepathic illusions.
 * Cloak uses separate native invisibility markers; other illusions remain mental.
 * No direct token visibility, appearance, detection-mode or camera mutations.
 * The GM narrates perceptual information; the state is attached only to the
 * exact concentration effect that sustains it.
 */
import {S,list,flag,primary,combatantFor,nameOf,escapeHtml as esc} from './lot32-state.mjs';
import {usable,tossEligible,live,isElementalDispersed} from './lot33-rules.mjs';
import {weatherToken} from './lot29-weather-rules.mjs';
import {centerOf,spaces} from './lot32-objects.mjs';
import {ask} from './lot32-dialogs.mjs';
import {LINK,actorFor,linkResistanceDay,resistanceTurn} from './native-priority-lot35.mjs';
import {actorTimeTagged,phaseAllows} from './temporal-powers.mjs';
import {validateFocusSpend,focusAvailable} from './focus-cost.mjs';
import {getActorRank,getConcentrationLevel,getConcentrationPowerEffects,handleConcentrationOnUse} from './concentration.js';
import {resolveConditionEdges} from './condition-edge.mjs';
import {consumeCharmedLifeRoll} from './native-power-charmed-life.mjs';
import {tacticalOnceModifier,consumeTacticalOnce} from './native-power-tactical-once.mjs';
import {maybeRequestUltimateFantastic} from './secret-wars-rules.mjs';
import {getMarvelOutcome,normalizeConditionDefense} from './power-conditions.mjs';
import {nativeRequestRules,withNativeRequestRules} from './native-request-chat-rules.mjs';
import {findUsableAttachedPower} from './item-attached-powers.mjs';
import {deleteLiveEffects} from './effect-write-queue.mjs';
import {dampenFactor,dampenedPower,boostedPower} from './power-control-rules.mjs';
import {illusionKind as kind,isLot39,isCamouflage,isGroup,isDisguise,lot39Cost as cost} from './lot39-rules.mjs';
export {isLot39};
export const REQ39='nativeLot39Request',DONE39='nativeLot39Resolved',STATE39='nativeLot39Illusion',RESULT39='nativeLot39Result';
export const CLOAK39='nativeLot39CloakVisual',NETWORK39='nativeLot39NetworkMember',HISTORY39='nativeLot39NetworkHistory';
export const RESIST39='nativeLot39NetworkResistanceRequest',RESIST_DONE39='nativeLot39NetworkResistanceResolved',REMIND39='nativeLot39TurnReminder';
const locks=new Set(),pending=new Set();
const cloakKind=k=>k==='cloak'||k==='cloakGroup';
const today=()=>linkResistanceDay();
const protectedToday=r=>r?.protectedDay!=null&&r.protectedDay===today();
const own=(a,u)=>!!a&&!!u&&(u.isGM||a.testUserPermission?.(u,'OWNER'));
const same=(a,b)=>!!a?.uuid&&a.uuid===b?.uuid;
const exact=r=>game.scenes?.get?.(r?.sceneId)?.tokens?.get?.(r?.tokenId);
const ref=t=>({uuid:t.actor.uuid,actorId:t.actor.id,sceneId:t.parent.id,tokenId:t.id});
const worldRef=a=>({uuid:a.uuid,actorId:a.id});
const visible=(t,u)=>u?.isGM||!t.hidden&&(u.id!==game.user?.id||t.object?.visible!==false&&t.object?.isVisible!==false);
const actorOK=a=>!!a&&a.type!=='vehicle'&&!actorTimeTagged(a,game.combat)&&!isElementalDispersed(a);
const dist=(s,a,b)=>spaces(s,centerOf(s,a),centerOf(s,b));
const inRange=(s,a,b,n)=>dist(s,a,b)<=n+1e-6;
const turn=()=>game.combat?.started?`${game.combat.id}:${game.combat.round}:${game.combat.turn}:${flag(game.combat,'timeOutPhase')?.remaining??''}`:null;
const active=e=>live(e)&&!e.transfer;
const activePower=e=>active(e)&&list(e.statuses).some(id=>String(id).startsWith('mmrpg.concentration-power.'));
const allActors=()=>[...new Map([...list(game.actors),...list(game.scenes).flatMap(s=>list(s.tokens).map(t=>t.actor))].filter(a=>a?.uuid).map(a=>[a.uuid,a])).values()];
const findPower=(a,id)=>{const i=a?.items?.get?.(id);if(i)return i;const p=findUsableAttachedPower(a,id);return p?{...p,actor:a}:null;};
const conc=a=>getConcentrationPowerEffects(a,{activeOnly:true}).filter(activePower);
const speaker=(a,t)=>({actor:a.id,alias:a.name,...(same(t?.actor,a)?{scene:t.parent.id,token:t.id}:{})});
const recipients=a=>[...new Set([...list(game.users).filter(u=>own(a,u)).map(u=>u.id),game.users?.activeGM?.id,game.user?.isGM?game.user.id:null].filter(Boolean))];
const warn=e=>{console.warn('[D616] Lote 39',e);globalThis.ui?.notifications?.warn?.(e?.message??String(e));};
const listRefs=rs=>rs.map(r=>esc(actorFor(r)?.name??'Indisponível')).join(', ');
const ids=f=>Array.from(f?.selectedOptions??[],x=>x.value);
const opt=(id,label,selected=false)=>`<option value="${esc(id)}"${selected?' selected':''}>${esc(label)}</option>`;
const select=(name,opts,multiple=false)=>`<select name="${name}" ${multiple?'multiple size="7" style="width:100%;height:auto"':''}>${opts}</select>`;
function lock(keys,k){if(locks.has(k))throw Error('Outra resolução está em andamento.');locks.add(k);keys.push(k);}
const unlock=keys=>keys.forEach(k=>locks.delete(k));
function exactSource(a,fx){
  const st=flag(fx,STATE39),i=findPower(a,flag(fx,'concentrationPower')?.itemId);
  if(!activePower(fx)||st?.version!==1||!same(st.source,a)||kind(i)!==st.kind||!usable(i)||!Array.isArray(st.members)||!Array.isArray(st.detected))return null;
  return {a,fx,st,i};
}
function link(a,id){
  const fx=conc(a).find(e=>e.id===id),d=flag(fx,LINK),i=findPower(a,flag(fx,'concentrationPower')?.itemId);
  return d?.version===1&&d.kind==='link'&&same(d.source,a)&&d.target?.uuid&&i?.name==='Telepathic Link'&&i?.system?.powerSet==='Telepathy'&&usable(i)&&actorFor(d.target)?{fx,refs:[d.target]}:null;
}
function network(a,id){
  const fx=conc(a).find(e=>e.id===id),s=exactSource(a,fx);
  if(s?.st.kind!=='network')return null;
  const refs=s.st.members.filter(r=>actorFor(r));
  return refs.length?{fx,refs}:null;
}
function dependency(a,k,id){
  return k==='mirage'?link(a,id):k==='grandMirage'?network(a,id):null;
}
function dependencies(a,k){
  return conc(a).map(e=>dependency(a,k,e.id)).filter(Boolean);
}
function validate(c,{paid=false,concentrating=false}={}){
  const {r,scene,source,a,item,user}=c,k=kind(item),combat=game.combat,cb=source&&combatantFor(source);
  if(r?.version!==1||!k||r.kind!==k||!own(a,user)||!usable(item)||!tossEligible(source)||!same(scene?.tokens?.get(source.id)?.actor,a)||r.turn!==turn())
    throw Error('Poder, origem ou turno indisponível.');
  if(actorTimeTagged(a,combat)||!phaseAllows(flag(combat,'timeOutPhase'),cb?.id)||['unconscious','incapacitated','stunned','paralyzed'].some(x=>a.statuses?.has?.('mmrpg.'+x)))throw Error('Personagem impossibilitado de agir.');
  if(combat?.started&&(!cb||combat.combatant?.id!==cb.id))throw Error('Use a Ação Padrão no turno do personagem.');
  const pay=validateFocusSpend(a,paid?0:cost(k));if(!pay.ok)throw Error(pay.reason);
  if(game.multiverseD616?.automationEnabled?.('concentration')===false)throw Error('Ative a automação de Concentração.');
  if(!concentrating&&getConcentrationPowerEffects(a).some(e=>flag(e,'concentrationPower')?.itemId===item.id))throw Error('Encerre a concentração anterior deste poder primeiro.');
  if(!concentrating&&getConcentrationLevel(a)>=Math.min(getActorRank(a),6))throw Error('Limite de Concentração atingido.');
}
function context(m){
  const r=flag(m,REQ39),scene=game.scenes?.get?.(r?.sceneId),source=scene?.tokens?.get?.(r?.sourceId),
    a=source?.actor,item=findPower(a,r?.itemId),user=m.author??m.user;
  if(!item||!own(a,user)||m.speaker?.actor!==a.id||m.speaker?.scene!==scene.id||m.speaker?.token!==source.id)throw Error('Solicitação não autorizada.');
  return {r,scene,source,a,item,user};
}
function groupCandidates(c){
  const {scene,source,a,user,item}=c;
  return list(scene.tokens).filter(t=>tossEligible(t)&&visible(t,user)&&!same(t.actor,a)&&inRange(scene,source,t,10*dampenFactor(item)));
}
const networkTokenRef=t=>game.actors?.get?.(t.actor.id)?.uuid===t.actor.uuid?worldRef(t.actor):ref(t);
function networkCandidates(c,user=c.user){
  // Both selector dialogs list only the casting scene. For the actual player
  // client, fail closed if a token has no rendered object or is not visible.
  // On the GM's client, the request preview can check hidden flags but cannot
  // reproduce another client's line of sight; the player already filtered it.
  const refs=new Map();
  for(const t of list(c.scene.tokens)){
    if(!tossEligible(t)||!visible(t,user)||same(t.actor,c.a)||refs.has(t.actor.uuid))continue;
    if(!user.isGM&&user.id===game.user?.id&&(!t.object||globalThis.canvas?.scene?.id!==c.scene.id))continue;
    refs.set(t.actor.uuid,{r:networkTokenRef(t),a:t.actor,label:nameOf(t)});
  }
  return refs;
}
function networkRemoteCandidates(c,local=networkCandidates(c,game.user)){
  // Remote contacts remain possible under the original rule, but this lookup
  // is never used to fill a selector or run on the requesting player's client.
  if(!primary())throw Error('Somente o Mestre pode incluir participantes remotos.');
  const refs=new Map();
  const add=(a,r)=>{if(actorOK(a)&&!same(a,c.a)&&!local.has(a.uuid)&&!refs.has(a.uuid))refs.set(a.uuid,{r,a});};
  for(const a of list(game.actors))add(a,worldRef(a));
  for(const s of list(game.scenes))if(s.id!==c.scene.id)for(const t of list(s.tokens))if(tossEligible(t))add(t.actor,networkTokenRef(t));
  return refs;
}
function remoteNetworkIds(c,willing,forced){
  const names=v=>String(v??'').split(';').map(x=>x.trim()).filter(Boolean);
  const w=names(willing),f=names(forced);
  if(!w.length&&!f.length)return {memberIds:[],forcedIds:[]};
  const remote=networkRemoteCandidates(c);
  const resolve=name=>{
    const key=name.toLowerCase(),matches=[...remote].filter(([uuid,x])=>uuid===name||x.a.name?.toLowerCase()===key);
    if(matches.length!==1)throw Error('Contato remoto não encontrado ou ambíguo. Informe o nome exato ou o UUID do Actor.');
    return matches[0][0];
  };
  const willingIds=w.map(resolve),forcedIds=f.map(resolve);
  return {memberIds:[...willingIds,...forcedIds],forcedIds};
}
function chosen(values,allowed,max,min=0){
  if(!Array.isArray(values)||values.length<min||values.length>max||new Set(values).size!==values.length)throw Error(`Seleção inválida: de ${min} a ${max} alvo(s) diferentes.`);
  return values.map(id=>{const x=allowed.get(id);if(!x)throw Error('Alvo indisponível ou fora do alcance.');return x;});
}
function networkHistory(a){
  const rows=flag(a,HISTORY39);return Array.isArray(rows)?rows.filter(x=>x?.uuid&&x.day===today()&&['blocked','unblockable'].includes(x.mode)):[];
}
function networkPrior(a,r){return networkHistory(a).find(x=>x.uuid===r.uuid);}
function networkPlan(c,approved,refs){
  if(!approved)return {members:refs,dependencyId:null};
  const forced=approved.forcedIds??[];
  if(!Array.isArray(forced)||new Set(forced).size!==forced.length||forced.some(id=>!refs.some(r=>r.uuid===id)))throw Error('Seleção de vínculos forçados inválida.');
  const members=refs.map(r=>{
    const prior=networkPrior(c.a,r),target=actorFor(r);
    if(prior?.mode==='blocked')throw Error(target.name+' bloqueou a rede; aguarde o próximo dia de jogo.');
    if(!forced.includes(r.uuid))return {ref:r,mode:'willing'};
    if(prior?.mode==='unblockable'&&Number.isFinite(prior.tn)&&prior.tn>0)return {ref:r,mode:'protected',tn:prior.tn,day:prior.day};
    const key=normalizeConditionDefense('vig',target),defense=Number(target.system?.abilities?.[key]?.defense);
    if(!Number.isSafeInteger(defense)||defense<1)throw Error('Defesa de Vigilance indisponível.');
    return {ref:r,mode:'force',key,tn:defense+1};
  });
  return {members:refs,dependencyId:null,networkMembers:members};
}
function plan(c,approved=null){
  const {r,a,source}=c,k=r.kind,rank=Math.floor(getActorRank(a));
  if(isCamouflage(k)){
    const members=[ref(source)];
    if(isGroup(k)){
      const allies=chosen(r.memberIds,new Map(groupCandidates(c).map(t=>[t.id,ref(t)])),rank);
      if(new Set(allies.map(t=>t.uuid)).size!==allies.length)throw Error('Não repita o mesmo personagem.');
      members.push(...allies);
    }
    return {members,dependencyId:null};
  }
  if(k==='network'){
    // The GM can include remote NPCs named verbally, even if the player may
    // not browse their documents. Limit is the number of people connected.
    const values=approved?.memberIds??r.memberIds,allowed=networkCandidates(c,approved?game.user:c.user);
    // A forged player selection must never admit an off-scene Actor, even
    // when the active GM later reads the request. Only a GM approval may add
    // explicitly identified remote members.
    if(approved&&Array.isArray(values)&&values.some(id=>!allowed.has(id))){
      const remote=networkRemoteCandidates(c,allowed);
      for(const id of values)if(remote.has(id))allowed.set(id,remote.get(id));
    }
    return networkPlan(c,approved,chosen(values,allowed,5*rank,approved?1:0).map(x=>x.r));
  }
  const dep=dependency(a,k,r.dependencyId);
  if(!dep)throw Error(k==='mirage'?'É necessário um Telepathic Link ativo.':'É necessária uma Telepathic Network ativa.');
  const refs=dep.refs.filter(r=>actorOK(actorFor(r))&&!same(r,a));
  if(!refs.length)throw Error('Nenhum participante disponível no vínculo.');
  if(k==='mirage')return {members:refs,dependencyId:dep.fx.id};
  // Location isn't encoded by world coordinates across scenes. The GM confirms
  // the complete co-located subset, not arbitrary individuals to exempt.
  const members=approved?chosen(approved.memberIds,new Map(refs.map(r=>[r.uuid,r])),refs.length,1):refs;
  return {members,dependencyId:dep.fx.id};
}
async function choose(c){
  const k=c.r.kind,rank=Math.floor(getActorRank(c.a)),intro=`<p>Ação Padrão · ${cost(k)} Focus · Concentração.</p>`;
  if(isGroup(k)){
    const marked=new Set(list(game.user?.targets).map(t=>t.document?.id??t.id));
    return ask(c.item.name,intro+`<p>Você e até ${rank} aliados, dentro de ${10*dampenFactor(c.item)} espaços. Selecione apenas os aliados (Ctrl para selecionar vários).</p>`+
      select('members',groupCandidates(c).map(t=>opt(t.id,nameOf(t),marked.has(t.id))).join(''),true)+
      '<p>Informe ao Mestre a aparência desejada, se aplicável.</p>',f=>({memberIds:ids(f.members)}),'Solicitar ao Mestre');
  }
  if(k==='network'){
    return ask(c.item.name,intro+`<p>Até ${5*rank} outras pessoas já conhecidas/vistas, na mesma dimensão; o Mestre confirma se aceitam a rede ou se deve forçar o contato. Lista restrita aos personagens visíveis nesta cena. Informe contatos remotos verbalmente ao Mestre.</p>`+
      select('members',[...networkCandidates(c)].map(([id,x])=>opt(id,x.label)).join(''),true),
      f=>({memberIds:ids(f.members)}),'Solicitar ao Mestre');
  }
  if(k==='mirage'||k==='grandMirage'){
    const deps=dependencies(c.a,k);
    if(!deps.length)throw Error(k==='mirage'?'Ative Telepathic Link primeiro.':'Ative Telepathic Network primeiro.');
    return ask(c.item.name,intro+'<label>Vínculo ativo '+select('dep',deps.map(d=>opt(d.fx.id,d.refs.map(r=>actorFor(r)?.name??'Indisponível').join(', '))).join(''))+
      '</label><p>Descreva a miragem verbalmente ao Mestre. O Mestre confirma os participantes e o local.</p>',f=>({dependencyId:f.dep.value}),'Solicitar ao Mestre');
  }
  return ask(c.item.name,intro+`<p>Percepção mental de pessoas dentro de ${20*rank*dampenFactor(c.item)} espaços; câmeras continuam registrando normalmente.</p>`+
    (isDisguise(k)?'<p>Informe a aparência pretendida verbalmente ao Mestre.</p>':''),()=>({}),'Solicitar ao Mestre');
}
export async function requestLot39(item,{select:chooseFn=choose,scene=globalThis.canvas?.scene,source=null}={}){
  const a=item?.actor,user=game.user;source??=weatherToken(a,scene);
  if(!isLot39(item)||!scene||!source||!same(source.actor,a)||!own(a,user))throw Error('Selecione o token de seu personagem.');
  if(!user.isGM&&!game.users?.activeGM)throw Error('Um Mestre deve estar conectado.');
  if(pending.has(a.uuid))return false;pending.add(a.uuid);
  try{
    const r={version:1,kind:kind(item),sceneId:scene.id,sourceId:source.id,itemId:item.id,turn:turn()};
    const c={r,scene,source,a,item,user};validate(c);
    const selection=await chooseFn(c);if(!selection)return false;
    r.memberIds=selection.memberIds??[];r.dependencyId=selection.dependencyId??null;
    validate(c);const p=plan(c),rules=nativeRequestRules(item);
    const localNames=r.kind==='network'?networkCandidates(c):null;
    const names=localNames?p.members.map(x=>esc(localNames.get(x.uuid)?.label??'Indisponível')).join(', '):listRefs(p.members);
    return await ChatMessage.create({speaker:speaker(a,source),whisper:recipients(a),blind:false,
      content:withNativeRequestRules(`<p><b>${esc(item.name)}</b> — ${cost(r.kind)} Focus · Ação Padrão · Concentração.</p><p>Participantes: ${names||'A definir pelo Mestre'}. Aguardando o Mestre.</p>`,rules),
      flags:{[S]:{[REQ39]:r,nativeRequestPowerRules:rules}}});
  }finally{pending.delete(a.uuid);}
}
async function approve(c,p){
  const k=c.r.kind,rank=Math.floor(getActorRank(c.a));
  let content=`<p>${esc(c.a.name)} · ${cost(k)} Focus · Ação Padrão · Concentração.</p>`;
  if(k==='network'){
    const allowed=networkCandidates(c,game.user);
    content+=`<p>Confirme até ${rank*5} pessoas já conhecidas/vistas e na mesma dimensão. Não há limite de distância.</p><label>Participantes (Ctrl para vários)</label>`+
      select('members',[...allowed].map(([id,x])=>opt(id,x.label,p.members.some(r=>r.uuid===id))).join(''),true)+
      '<p>Entre os participantes escolhidos, selecione quem bloqueia o contato e será forçado (Logic vs Vigilance). Os demais aceitam voluntariamente. Para não forçar alguém, retire-o da rede.</p>'+
      select('forced',[...allowed].map(([id,x])=>opt(id,x.label)).join(''),true)+
      '<details><summary>Contatos remotos (opcional, somente Mestre)</summary><p>Informe apenas contatos conhecidos pelo nome exato ou UUID do Actor. Separe múltiplos nomes por ponto e vírgula.</p>'+
      '<label>Remotos que aceitam <input type="text" name="remoteWilling" autocomplete="off"></label>'+
      '<label>Remotos a forçar <input type="text" name="remoteForced" autocomplete="off"></label></details>';

  }else if(k==='grandMirage'){
    content+='<p>Selecione todos os integrantes da rede que estejam no mesmo local da miragem. Confirme o local narrativamente; cenas não garantem co-localização.</p>'+select('members',p.members.map(r=>opt(r.uuid,actorFor(r)?.name,true)).join(''),true);
  }else content+=`<p>Participantes: ${listRefs(p.members)}.</p>`+(isCamouflage(k)?`<p>Observadores dentro de ${20*rank*dampenFactor(c.item)} espaços da fonte. Valide a percepção e o conteúdo narrativo. Câmeras não são afetadas.</p>`:'<p>Confirme o alvo do vínculo e o conteúdo comunicado verbalmente.</p>');
  return ask(c.item.name+' — Mestre',content,f=>{
    if(k==='network'){
      const remote=remoteNetworkIds(c,f.remoteWilling?.value,f.remoteForced?.value);
      return {memberIds:[...ids(f.members),...remote.memberIds],forcedIds:[...ids(f.forced),...remote.forcedIds]};
    }
    return k==='grandMirage'?{memberIds:ids(f.members)}:{};
  },'Aprovar');
}
async function finish(m,status,html,result){
  await m.update({content:withNativeRequestRules(html,flag(m,'nativeRequestPowerRules')),[`flags.${S}.${DONE39}`]:status,...(result?{[`flags.${S}.${RESULT39}`]:result}:{})});
}
export async function resolveLot39(m,{confirm=approve,concentrate=handleConcentrationOnUse,roll=rollNetworkCasting}={}){
  if(!primary()||flag(m,DONE39)||locks.has(m.id))return false;
  const keys=[];lock(keys,m.id);let c,fx,cb,tracker,historyBefore=null,paid=false,reserved=false,committed=false;
  try{
    c=context(m);const {r,a,item,source}=c,k=r.kind,stamp=JSON.stringify(r);
    validate(c);const preview=plan(c);lock(keys,a.uuid);
    const approved=await confirm(c,preview);
    if(!approved){await finish(m,'refused','<p>Solicitação cancelada. Nenhum recurso gasto.</p>');return false;}
    const p=plan(c,approved),sig=JSON.stringify(p);
    if(k==='network')for(const r of p.members)lock(keys,r.uuid);
    const verify=(options={})=>{
      if(!primary()||JSON.stringify(flag(m,REQ39))!==stamp||![undefined,null,'processing'].includes(flag(m,DONE39)))throw Error('Solicitação mudou.');
      const fresh=context(m);validate(fresh,options);
      if(!same(fresh.a,a)||fresh.item.id!==item.id||fresh.user?.id!==c.user?.id||JSON.stringify(plan(fresh,approved))!==sig)throw Error('Seleção, alcance ou vínculo mudou.');
    };
    verify();cb=combatantFor(source);tracker=game.multiverseD616?.turnTracker;
    await m.setFlag(S,DONE39,'processing');
    if(cb&&game.multiverseD616?.automationEnabled?.('turnActions')!==false){
      reserved=await tracker?.trackItemUse?.(item,'action',cb,null,{receipt:true});if(!reserved)throw Error('Ação Padrão indisponível.');
    }
    verify();
    let members=p.members,resistances=[],networkNotes=[];
    const historyRows=networkHistory(a);
    if(k==='network'){
      members=[];
      for(const entry of p.networkMembers){
        verify();
        const target=actorFor(entry.ref);
        if(entry.mode==='willing'){members.push(entry.ref);networkNotes.push(`${esc(target.name)}: aceita.`);continue;}
        if(entry.mode==='protected'){members.push(entry.ref);resistances.push({uuid:entry.ref.uuid,tn:entry.tn,protectedDay:entry.day});networkNotes.push(`${esc(target.name)}: protegido por Fantástico anterior.`);continue;}
        const result=await roll({a,source,target,item,tn:entry.tn});
        if(!result||typeof result.success!=='boolean'||typeof result.fantastic!=='boolean'||!Number.isFinite(result.total)||result.total<1)throw Error('Teste de rede cancelado ou inválido.');
        verify();
        const old=historyRows.findIndex(x=>x.uuid===entry.ref.uuid);if(old>=0)historyRows.splice(old,1);
        if(result.success){
          members.push(entry.ref);resistances.push({uuid:entry.ref.uuid,tn:result.total,protectedDay:result.fantastic?today():null});
          if(result.fantastic)historyRows.push({uuid:entry.ref.uuid,day:today(),mode:'unblockable',tn:result.total});
          networkNotes.push(`${esc(target.name)}: vínculo forçado — Logic ${result.total}${result.fantastic?' (Fantástico)':''}.`);
        }else{
          historyRows.push({uuid:entry.ref.uuid,day:today(),mode:'blocked'});
          networkNotes.push(`${esc(target.name)}: bloqueou o contato até o próximo dia.`);
        }
      }
    }
    verify();await a.update({'system.focus.value':focusAvailable(a)-cost(k)});paid=true;verify({paid:true});
    const saveHistory=async()=>{
      if(k==='network'&&p.networkMembers.some(e=>e.mode==='force')){
        historyBefore=networkHistory(a);
        await a.setFlag(S,HISTORY39,historyRows);
      }
    };
    const networkSummary=networkNotes.length?`<ul>${networkNotes.map(x=>'<li>'+x+'</li>').join('')}</ul>`:'';
    if(!members.length){
      await saveHistory();await finish(m,'failed',`<p><b>${esc(item.name)}</b> — nenhum vínculo estabelecido. ${cost(k)} Focus gastos.</p>${networkSummary}`);
      committed=true;return true;
    }
    if(!await concentrate(a,item))throw Error('Não foi possível criar a concentração.');
    fx=conc(a).find(e=>flag(e,'concentrationPower')?.itemId===item.id);
    if(!fx)throw Error('Concentração não encontrada.');
    verify({paid:true,concentrating:true});
    const st={version:1,kind:k,messageId:m.id,source:ref(source),members,dependencyId:p.dependencyId,detected:[],...(k==='network'?{resistances}:{})};
    await fx.setFlag(S,STATE39,st);
    verify({paid:true,concentrating:true});
    if(!exactSource(a,a.effects?.get?.(fx.id)))throw Error('Concentração interrompida.');
    await saveHistory();
    await finish(m,'success',`<p><b>${esc(item.name)}</b> — ${cost(k)} Focus gastos. Concentração ativa.</p><p>Participantes: ${listRefs(members)}.</p>${networkSummary}`+
      (cloakKind(k)?'<p>Invisibilidade visual usando a condição nativa. Câmeras e detecção individual continuam sob adjudicação do Mestre.</p>':isCamouflage(k)?'<p>Somente percepção mental; câmeras e tokens permanecem inalterados. Testes de detecção são mediados pelo Mestre.</p>':'<p>Comunicação e conteúdo narrados pelo Mestre aos participantes pertinentes.</p>'),
      {source:st.source,effectId:fx.id});
    committed=true;return true;
  }catch(e){
    if(!committed&&c){
      if(fx)await deleteLiveEffects(c.a,[fx.id]);
      if(historyBefore!==null)await c.a.setFlag(S,HISTORY39,historyBefore);
      if(paid)await c.a.update({'system.focus.value':Number(c.a.system.focus.value)+cost(c.r.kind)});
      if(reserved&&c.r.turn===turn())await tracker?.refundAction?.(cb,reserved);
      await finish(m,'canceled',`<p>Não aplicado: ${esc(e.message)}.</p>`);
    }
    warn(e);return false;
  }finally{unlock(keys);if(c?.a){await reconcileActor(c.a).catch(warn);await syncOwned39().catch(warn);}}
}
function resultSource(m){
  const reminder=flag(m,REMIND39);
  if(reminder?.version===1){
    if(!(m.author??m.user)?.isGM)return null;
    const a=actorFor(reminder.source),s=exactSource(a,a?.effects?.get?.(reminder.effectId));
    return s?.st.messageId===reminder.messageId?s:null;
  }
  if(flag(m,DONE39)!=='success')return null;
  const r=flag(m,RESULT39),a=actorFor(r?.source),fx=a?.effects?.get?.(r?.effectId),s=exactSource(a,fx);
  return s?.st.messageId===m.id?s:null;
}
export async function endLot39(m){
  if(!primary()||locks.has(m.id))return false;const s=resultSource(m);if(!s||locks.has(s.a.uuid))return false;
  const keys=[];lock(keys,m.id);lock(keys,s.a.uuid);
  try{await deleteLiveEffects(s.a,[s.fx.id]);await reconcileActor(s.a,true);return true;}finally{unlock(keys);await syncOwned39().catch(warn);}
}
// Detection is scoped to the specific observer AND protected subject. No
// status is applied to an observer and no other observer is informed.
function camouflage(s){
  if(!s||!isCamouflage(s.st.kind))return null;
  const source=exact(s.st.source),scene=source?.parent;
  if(!same(source?.actor,s.a)||!tossEligible(source))return null;
  const factor=dampenFactor(s.i),radius=20*getActorRank(s.a)*factor;
  const subjects=s.st.members.map(exact).filter(t=>tossEligible(t)&&t.parent.id===scene.id&&s.st.members.some(r=>r.tokenId===t.id&&same(r,t.actor))&&
    (t.id===source.id||inRange(scene,source,t,10*factor)));
  const observers=list(scene.tokens).filter(t=>tossEligible(t)&&!s.st.members.some(r=>same(r,t.actor))&&inRange(scene,source,t,radius));
  return {scene,source,subjects,observers,radius,tn:Number(s.a.system?.abilities?.log?.defense)};
}
const detected=(s,o,t)=>s.st.detected.some(d=>same(d.observer,o.actor)&&same(d.subject,t.actor)&&d.observer.tokenId===o.id&&d.subject.tokenId===t.id);
export function detectionPlan39(m,observerId,subjectId,ability='vig',familiar=false){
  const s=resultSource(m),p=camouflage(s);
  const o=p?.observers.find(t=>t.id===observerId),t=p?.subjects.find(t=>t.id===subjectId);
  if(!o||!t||detected(s,o,t)||!['vig','log','ego','mle','agl','res'].includes(ability)||
    !Number.isSafeInteger(p.tn)||p.tn<1)throw Error('Detecção indisponível, já bem-sucedida ou fora do alcance.');
  return {s,o,t,tn:p.tn,ability,modifiers:familiar===true&&isDisguise(s.st.kind)?[{source:'Identidade conhecida',reason:'Conhece a pessoa imitada',sign:1}]:[]};
}
async function chooseDetection(s,p,preferredObserver){
  if(!p?.observers.length||!p?.subjects.length)throw Error('Não há observadores e personagens protegidos elegíveis no alcance.');
  return ask('Detectar ilusão — Mestre',`<p>TN ${p.tn} (defesa de Logic da fonte). Confirme uma tentativa narrativa válida.</p><label>Observador ${select('observer',p.observers.map(t=>opt(t.id,nameOf(t),t.id===preferredObserver)).join(''))}</label>
    <label>Personagem protegido ${select('subject',p.subjects.map(t=>opt(t.id,nameOf(t))).join(''))}</label>
    <label>Atributo ${select('ability',[['vig','Vigilance'],['log','Logic'],['ego','Ego'],['mle','Melee'],['agl','Agility'],['res','Resilience']].map(([k,n])=>opt(k,n)).join(''))}</label>`+
    (isDisguise(s.st.kind)?'<label>O observador conhece a identidade imitada? <select name="familiar"><option value="no">Não</option><option value="yes">Sim (Edge)</option></select></label>':''),
    f=>({observerId:f.observer.value,subjectId:f.subject.value,ability:f.ability.value,familiar:f.familiar?.value==='yes'}),'Testar');
}
async function rollPrivate39({a,source,target=null,item=null,ability,tn,modifiers=[],label,checkFlag}){
  const whisper=recipients(a);
  if(!whisper.length)throw Error('Destinatários privados indisponíveis.');
  const edges=resolveConditionEdges({actor:a,targetActors:target?[target]:[],ability,action:'standard',attack:false,targeted:!!target,item,additionalSources:modifiers});
  const dampened=!!item&&dampenedPower(item),tacticalM=!dampened&&!!tacticalOnceModifier(a).forcedMarvelEffect,ultimate=!dampened&&!tacticalM&&await maybeRequestUltimateFantastic(a);
  const Cls=CONFIG.Dice?.MarvelMultiverseRoll??Roll,roller=new Cls(`{1d6,1dm,1d6}+@${ability}.value`,a.getRollData(),{
    edgeMode:edges.edgeMode,...(item?{nativeDampenedPower:dampened,nativeBoostedPower:boostedPower(item)}:{}),
    ...(ultimate?{forceMarvelM:true}:{}),...(tacticalM?{forceMarvelM:true,lockMarvelTrouble:true,tacticalCombatSupport:true}:{})});
  await roller.evaluate({});
  const data={speaker:speaker(a,source),flavor:`${label} — ${ability.toUpperCase()} · TN ${tn}`,flags:{[S]:{powerCheck:true,skipPowerConditions:true,powerTargetNumber:tn,ability,conditionEdges:edges,targets:[],[checkFlag]:true}}};
  const rendered=await roller.toMessage(data,{create:false,messageMode:'public'});
  const msg=await ChatMessage.create({...rendered,speaker:data.speaker,flags:{...rendered.flags,[S]:{...rendered.flags?.[S],...data.flags[S]}},whisper,blind:false});
  try{await consumeTacticalOnce(a,{marvelM:tacticalM,edge:true});}catch(e){warn(e);}
  try{await consumeCharmedLifeRoll(a,edges);}catch(e){warn(e);}
  if(!await ask('Confirmar resultado',`<p>TN ${tn} · Resultado inicial ${roller.total}. Faça as rerrolagens antes de confirmar.</p>`,()=>true,'Confirmar resultado'))return null;
  const final=game.messages?.get?.(msg.id)??msg,roll=final.rolls?.[0]??roller;
  return {...getMarvelOutcome(roll,tn,{message:final,targetActor:target}),total:Number(roll.total)};
}
const rollDetection=p=>rollPrivate39({a:p.o.actor,source:p.o,ability:p.ability,tn:p.tn,modifiers:p.modifiers,label:'Teste de percepção',checkFlag:'nativeLot39Detection'});
const rollNetworkCasting=p=>rollPrivate39({...p,ability:'log',label:'Forçar Telepathic Network',checkFlag:'nativeLot39NetworkCheck'});
const rollNetworkResistance=p=>rollPrivate39({...p,ability:'log',label:'Resistência ao Telepathic Network',checkFlag:'nativeLot39NetworkCheck'});
export async function detectLot39(m,{choose:chooseFn=chooseDetection,roll=rollDetection}={}){
  if(!primary()||locks.has(m.id))return false;
  const keys=[];lock(keys,m.id);
  try{
    const s=resultSource(m),p=camouflage(s);if(!p)throw Error('Ilusão indisponível.');
    lock(keys,s.a.uuid);
    const reminder=flag(m,REMIND39);
    const q=await chooseFn(s,p,reminder?.tokenId);if(!q)return false;
    const current=()=>detectionPlan39(m,q.observerId,q.subjectId,q.ability,q.familiar);
    const d=current();lock(keys,d.o.actor.uuid);
    const sig=JSON.stringify([d.s.fx.id,ref(d.o),ref(d.t),d.tn,d.ability,d.modifiers]);
    const result=await roll(d);
    if(!result||typeof result.success!=='boolean'||!Number.isFinite(result.total))return false;
    if(!primary())throw Error('Mestre indisponível.');
    const fresh=current();
    if(JSON.stringify([fresh.s.fx.id,ref(fresh.o),ref(fresh.t),fresh.tn,fresh.ability,fresh.modifiers])!==sig)throw Error('Ilusão, alvo ou defesa mudou.');
    if(result.success)await fresh.s.fx.setFlag(S,STATE39,{...fresh.s.st,detected:[...fresh.s.st.detected,{observer:ref(fresh.o),subject:ref(fresh.t)}]});
    await ChatMessage.create({speaker:speaker(fresh.o.actor,fresh.o),whisper:recipients(fresh.o.actor),blind:false,content:`<p>Teste de percepção · TN ${d.tn} · Resultado ${result.total}. ${result.success?'Sucesso — o Mestre informa o que você conseguiu perceber.':'Falha — nenhuma informação adicional.'}</p>`});
    return true;
  }catch(e){warn(e);return false;}finally{unlock(keys);}
}
// Only this lot's owned effects are retired; an ended link/network cannot
// leave a dependent Mirage active. Independent illusions remain untouched.
async function reconcileActor(a,force=false){
  if(!primary()||!a?.uuid||!force&&locks.has(a.uuid))return;
  const invalid=[];
  for(const fx of getConcentrationPowerEffects(a)){
    const st=flag(fx,STATE39);if(st?.version!==1)continue;
    const s=exactSource(a,fx);
    if(!s){invalid.push(fx.id);continue;}
    if(isCamouflage(st.kind)){
      if(!same(exact(st.source)?.actor,a)){invalid.push(fx.id);continue;}
    }else if(st.kind==='network'){
      if(!st.members.some(r=>actorFor(r))){invalid.push(fx.id);continue;}
    }else{
      const dep=dependency(a,st.kind,st.dependencyId);
      if(!dep||!st.members.some(r=>actorFor(r)&&dep.refs.some(x=>same(x,r))))invalid.push(fx.id);
    }
  }
  if(invalid.length)await deleteLiveEffects(a,invalid);
}
export async function sweepLot39(){if(primary()){for(const a of allActors())await reconcileActor(a);await syncOwned39();}}
export function currentIllusionMembers39(m){return membersForState39(resultSource(m));}
function membersForState39(s){
  if(!s)return [];
  if(isCamouflage(s.st.kind))return (camouflage(s)?.subjects??[]).map(ref);
  if(s.st.kind==='network')return s.st.members.filter(r=>actorOK(actorFor(r)));
  const dep=dependency(s.a,s.st.kind,s.st.dependencyId);
  return dep?s.st.members.filter(r=>actorOK(actorFor(r))&&dep.refs.some(x=>same(x,r))):[];
}
async function inspectMembers(m){
  if(!primary())return false;
  const s=resultSource(m);if(!s)return false;
  const members=currentIllusionMembers39(m);
  const p=camouflage(s);
  return ask(s.i.name+' — Mestre',`<p>Participantes atualmente disponíveis: ${listRefs(members)||'Nenhum'}.</p>`+
    (p?`<p>Observadores no alcance: ${p.observers.map(t=>esc(nameOf(t))).join(', ')||'Nenhum'}. TN ${p.tn}.</p><p>Detecções bem-sucedidas:${s.st.detected.length?s.st.detected.map(d=>`<br>${esc(actorFor(d.observer)?.name)} → ${esc(actorFor(d.subject)?.name)}`).join(''):' nenhuma'}.</p>`:s.st.kind==='grandMirage'?'<p>O Mestre confirma se os integrantes permanecem no mesmo local.</p>':''),
    ()=>true,'Fechar');
}
// The rendering effect has its own identity per source concentration and
// subject. Ending Cloak never toggles or deletes another Invisible effect.
const markerKey=d=>JSON.stringify([d?.source?.uuid,d?.sourceEffectId,d?.target?.uuid,d?.target?.sceneId??null,d?.target?.tokenId??null]);
const nativeInvisible=()=>globalThis.CONFIG?.specialStatusEffects?.INVISIBLE??'invisible';
function markData(s,target,r=null){
  const data={version:1,source:s.st.source,sourceEffectId:s.fx.id,target,messageId:s.st.messageId,sourceName:s.a.name,kind:s.st.kind};
  if(r)return {...data,tn:r.tn,protectedDay:r.protectedDay};
  return data;
}
function markerEffect(k,d){
  if(k===CLOAK39){
    const id=nativeInvisible();
    return {name:d.kind==='cloakGroup'?'Cloak Group — Invisível':'Cloak — Invisível',img:`systems/${S}/icons/statuses/invisible.svg`,type:'base',showIcon:2,transfer:false,disabled:false,duration:{},changes:[],statuses:[id],flags:{core:{statusId:id},[S]:{[k]:d}}};
  }
  return {name:'Telepathic Network — vínculo forçado',img:`systems/${S}/icons/m.svg`,type:'base',showIcon:0,transfer:false,disabled:false,duration:{},changes:[],statuses:[],flags:{[S]:{[k]:d}}};
}
function sources39(actors=allActors()){
  return actors.flatMap(a=>conc(a).map(fx=>exactSource(a,fx)).filter(Boolean));
}
let ownQueue=Promise.resolve();
export function syncOwned39(){
  const job=ownQueue.catch(()=>{}).then(syncOwnedNow39);
  ownQueue=job.catch(()=>{});return job;
}
async function syncOwnedNow39(){
  if(!primary())return;
  const actors=allActors(),expected=new Map();
  const put=(a,k,d)=>{
    if(!a)return;
    const key=a.uuid;let entries=expected.get(key);if(!entries){entries=new Map();expected.set(key,entries);}
    entries.set(k+markerKey(d),{k,d});
  };
  for(const s of sources39(actors)){
    if(cloakKind(s.st.kind)){
      for(const t of camouflage(s)?.subjects??[])put(t.actor,CLOAK39,markData(s,ref(t)));
    }else if(s.st.kind==='network'){
      for(const r of s.st.resistances??[]){
        const member=s.st.members.find(x=>x.uuid===r.uuid);
        if(member&&Number.isFinite(r.tn)&&r.tn>0)put(actorFor(member),NETWORK39,markData(s,member,r));
      }
    }
  }
  for(const a of actors){
    const remaining=expected.get(a.uuid)??new Map(),remove=[];
    for(const fx of list(a.effects)){
      const k=flag(fx,CLOAK39)?.version===1?CLOAK39:flag(fx,NETWORK39)?.version===1?NETWORK39:null;
      if(!k)continue;
      const d=flag(fx,k),key=k+markerKey(d),want=remaining.get(key);
      if(!want||!active(fx)||k===CLOAK39&&!list(fx.statuses).includes(nativeInvisible())){remove.push(fx.id);continue;}
      remaining.delete(key);
      if(JSON.stringify(d)!==JSON.stringify(want.d))await fx.setFlag(S,k,want.d);
    }
    if(remove.length)await deleteLiveEffects(a,remove);
    if(remaining.size&&a.createEmbeddedDocuments)await a.createEmbeddedDocuments('ActiveEffect',[...remaining.values()].map(x=>markerEffect(x.k,x.d)));
  }
}
function networkMark(a,e){
  const d=flag(e,NETWORK39);
  return active(e)&&d?.version===1&&same(d.target,a)&&d.source?.uuid&&typeof d.sourceEffectId==='string'&&Number.isFinite(d.tn)&&d.tn>0?d:null;
}
function networkResistanceState(a,e,user=game.user){
  const d=networkMark(a,e);
  if(!d||!own(a,user))throw Error('Resistência à rede indisponível.');
  const source=actorFor(d.source),s=exactSource(source,source?.effects?.get?.(d.sourceEffectId));
  const member=s?.st.members.find(x=>same(x,a)),r=s?.st.resistances?.find(x=>x.uuid===a.uuid);
  if(s?.st.kind!=='network'||s.st.messageId!==d.messageId||!member||!r||r.tn!==d.tn||r.protectedDay!==d.protectedDay||!same(s.st.source,d.source))
    throw Error('O vínculo na rede não está mais ativo.');
  if(protectedToday(r))throw Error('Sucesso Fantástico: aguarde o próximo dia de jogo.');
  return {s,d,a,e,member,r,cb:resistanceTurn(a)};
}
function pendingNetwork(m,a,e,stamp){
  const q=flag(m,RESIST39);
  return q?.version===1&&q.target?.uuid===a.uuid&&q.markerId===e.id&&q.turn===stamp&&m.speaker?.actor===a.id&&own(a,m.author??m.user)&&[undefined,null,'processing'].includes(flag(m,RESIST_DONE39));
}
// The index retains only candidate message IDs; turn, speaker, live owner
// permission and resolution are rechecked on every lookup.
const networkResistanceKey=(uuid,markerId)=>JSON.stringify([uuid,markerId]);
const networkResistanceIndex=createChatKeyIndex(m=>{
  const q=flag(m,RESIST39);
  return q?.version===1&&q.target?.uuid&&q.markerId?networkResistanceKey(q.target.uuid,q.markerId):null;
});
export function observeNetworkResistanceHudMessage(m,{deleted=false}={}){
  return networkResistanceIndex.observe(globalThis.game?.messages,m,{deleted});
}
export function listNetworkResistanceShortcuts(a,user=globalThis.game?.user){
  if(!a?.uuid||!own(a,user))return [];
  return list(a.effects).flatMap(e=>{
    const d=networkMark(a,e);if(!d)return [];
    let reason=null;
    if(protectedToday(d))reason='Sucesso Fantástico: resistência bloqueada até o próximo dia de jogo.';
    else if(!user.isGM&&!game.users?.activeGM)reason='Um Mestre deve estar conectado.';
    else try{
      if(user.isGM){const src=actorFor(d.source),s=exactSource(src,src?.effects?.get?.(d.sourceEffectId));if(!s?.st.resistances?.some(r=>r.uuid===a.uuid&&r.tn===d.tn)||!s.st.members.some(r=>same(r,a)))return [];}
      const cb=resistanceTurn(a);
      if(cb&&game.multiverseD616?.automationEnabled?.('turnActions')!==false){
        const tracker=game.multiverseD616?.turnTracker,state=tracker?.getState?.(cb);
        if(!tracker?.consumeAction)reason='Controle de Turno indisponível.';
        else if(state&&Number(state.actionUsed)>=Number(state.actionMax))reason='Ação Padrão indisponível neste turno.';
      }
      if(!reason&&networkResistanceIndex.documents(game.messages,networkResistanceKey(a.uuid,e.id)).some(m=>pendingNetwork(m,a,e,turn())))reason='Solicitação de resistência aguardando o Mestre.';
    }catch(err){reason=err.message;}
    return [{id:e.id,tn:d.tn,sourceName:d.sourceName??'Telepata',reason}];
  });
}
export async function requestNetworkResistance(a,markerId){
  const entry=listNetworkResistanceShortcuts(a).find(x=>x.id===markerId);
  if(!entry||entry.reason)throw Error(entry?.reason??'Resistência indisponível.');
  const e=a.effects?.get?.(markerId),d=networkMark(a,e),cb=resistanceTurn(a);
  if(primary())networkResistanceState(a,e);
  const key='network:'+a.uuid+':'+markerId;if(pending.has(key))return false;
  // Creation remains authoritative even if a presentation hook was missed.
  const stamp=turn();
  if(list(game.messages).some(m=>pendingNetwork(m,a,e,stamp)))throw Error('Solicitação de resistência aguardando o Mestre.');
  pending.add(key);
  try{
    const request=await ChatMessage.create({speaker:speaker(a,cb?.token),whisper:recipients(a),blind:false,
      content:`<p><b>Resistir ao Telepathic Network</b> — ${esc(a.name)} · Ação Padrão · Logic TN ${d.tn}. Aguardando o Mestre.</p>`,
      flags:{[S]:{[RESIST39]:{version:1,target:d.target,markerId,source:d.source,sourceEffectId:d.sourceEffectId,turn:stamp,combatantId:cb?.id??null}}}});
    observeNetworkResistanceHudMessage(request);
    return request;
  }finally{pending.delete(key);}
}
function resistanceContext39(m){
  const q=flag(m,RESIST39),a=actorFor(q?.target),e=a?.effects?.get?.(q?.markerId),user=m.author??m.user;
  if(q?.version!==1||!a||!own(a,user)||m.speaker?.actor!==a.id)throw Error('Solicitação de resistência inválida.');
  const p=networkResistanceState(a,e,user);
  if(!same(q.source,p.d.source)||q.sourceEffectId!==p.d.sourceEffectId||q.turn!==turn()||q.combatantId!==(p.cb?.id??null))throw Error('O vínculo ou o turno mudou. Solicite novamente.');
  return {...p,q,user};
}
async function finishResistance39(m,status,note){
  await m.update({content:`<p><b>Resistir ao Telepathic Network</b> — ${note}</p>`,[`flags.${S}.${RESIST_DONE39}`]:status});
}
export async function resolveNetworkResistance(m,{confirm=null,roll=rollNetworkResistance}={}){
  if(!primary()||flag(m,RESIST_DONE39)||locks.has(m.id))return false;
  const keys=[];lock(keys,m.id);let c,reserved=false,committed=false;
  const tracker=game.multiverseD616?.turnTracker;
  try{
    c=resistanceContext39(m);
    const {s,d,a,cb,q}=c;lock(keys,s.a.uuid);lock(keys,a.uuid);
    const stamp=JSON.stringify(q),sig=JSON.stringify(d),verify=()=>{
      if(!primary()||JSON.stringify(flag(m,RESIST39))!==stamp||![undefined,null,'processing'].includes(flag(m,RESIST_DONE39)))throw Error('Solicitação mudou.');
      const p=resistanceContext39(m);
      if(JSON.stringify(p.d)!==sig||p.user?.id!==c.user?.id)throw Error('O vínculo mudou.');
      return p;
    };
    const tracked=!!cb&&game.multiverseD616?.automationEnabled?.('turnActions')!==false;
    const approved=await (confirm??(()=>ask('Resistir ao Telepathic Network — Mestre',
      `<p>${esc(a.name)} tenta romper seu vínculo com a rede de ${esc(s.a.name)}.</p><p>Ação Padrão · Logic TN ${d.tn} · 0 Focus. Sucesso remove apenas este participante; falha mantém o vínculo.</p>`,()=>true,'Aprovar e testar')))();
    if(!approved){await finishResistance39(m,'refused','Solicitação cancelada. Nenhum recurso gasto.');return false;}
    verify();await m.setFlag(S,RESIST_DONE39,'processing');
    if(tracked){reserved=await tracker?.consumeAction?.(cb,{receipt:true});if(!reserved)throw Error('Ação Padrão indisponível.');}
    verify();
    const result=await roll({a,source:cb?.token,tn:d.tn,modifiers:[]});
    if(!result||typeof result.success!=='boolean'||!Number.isFinite(result.total))throw Error('Teste cancelado ou inválido.');
    const fresh=verify();
    if(result.success){
      const st=fresh.s.st,members=st.members.filter(x=>!same(x,a));
      if(members.length)await fresh.s.fx.setFlag(S,STATE39,{...st,members,resistances:st.resistances.filter(x=>x.uuid!==a.uuid)});
      else if(!await deleteLiveEffects(fresh.s.a,[fresh.s.fx.id]))throw Error('A rede já foi encerrada.');
      committed=true;await reconcileActor(fresh.s.a,true);
    }else committed=true;
    await finishResistance39(m,result.success?'success':'failed',
      `${esc(a.name)} · Logic TN ${d.tn} · resultado ${result.total}. ${result.success?'Participante desligado da rede.':'Falha. Vínculo permanece ativo.'}`);
    return true;
  }catch(err){
    if(!committed){
      if(reserved&&c?.q.turn===turn())await tracker?.refundAction?.(c.cb,reserved);
      await finishResistance39(m,'canceled',`Não aplicado: ${esc(err.message)}.`);
    }
    warn(err);return false;
  }finally{unlock(keys);await syncOwned39().catch(warn);}
}
export async function useNetworkResistanceShortcut(a,id,options={}){
  const m=await requestNetworkResistance(a,id);
  if(m&&primary())await resolveNetworkResistance(m,options);
  return m;
}
// Reminder cards reference the exact ongoing concentration — they cannot
// approve, cast or spend Focus a second time. Only the primary GM receives them.
const reminderTurns=new Map(),reminderPending=new Set();
function relevantTurn(s,t){
  if(!t?.actor)return false;
  if(same(s.a,t.actor)&&s.st.source.sceneId===t.parent?.id&&s.st.source.tokenId===t.id)return true;
  if(isCamouflage(s.st.kind)){
    const p=camouflage(s);
    return !!p&&(p.subjects.some(x=>x.id===t.id&&x.parent.id===t.parent?.id&&same(x.actor,t.actor))||
      p.observers.some(x=>x.id===t.id&&x.parent.id===t.parent?.id&&same(x.actor,t.actor)&&p.subjects.some(subject=>!detected(s,x,subject))));
  }
  if(s.st.kind==='network')return s.st.members.some(r=>same(r,t.actor));
  const dep=dependency(s.a,s.st.kind,s.st.dependencyId);
  return !!dep&&s.st.members.some(r=>same(r,t.actor)&&dep.refs.some(x=>same(x,r)));
}
export async function remindLot39(combat=game.combat){
  if(!primary()||!combat?.started||combat.id!==game.combat?.id)return [];
  const cb=combat.combatant,t=cb?.token?.document??cb?.token,a=cb?.actor??t?.actor;
  if(!t?.actor||!same(a,t.actor)||list(game.users).some(u=>!u.isGM&&u.active&&own(a,u)))return [];
  const round=combat.round,index=combat.turn,stamp=`${combat.id}:${round}:${index}:${cb.id}`;
  if(reminderPending.has(stamp)||reminderTurns.get(combat.id)===stamp)return [];
  reminderPending.add(stamp);
  try{
    const cards=[];
    for(const s of sources39().filter(s=>relevantTurn(s,t))){
      if(!primary()||combat.combatant?.id!==cb.id||combat.round!==round||combat.turn!==index)break;
      if(list(game.messages).some(m=>{const r=flag(m,REMIND39);return r?.stamp===stamp&&r.effectId===s.fx.id&&same(r.source,s.a);}))continue;
      const refs=membersForState39(s);
      const data={version:1,source:s.st.source,effectId:s.fx.id,messageId:s.st.messageId,stamp,tokenId:t.id,sceneId:t.parent?.id,target:ref(t)};
      cards.push(await ChatMessage.create({speaker:speaker(s.a,exact(s.st.source)),whisper:[game.user.id],blind:false,
        content:withNativeRequestRules(`<p><b>${esc(s.i.name)}</b> — efeito ativo</p><p>Turno de ${esc(a.name)} · Rodada ${combat.round}. Fonte: ${esc(s.a.name)}.</p><p>Participantes: ${listRefs(refs)||'Nenhum'}.</p>`,nativeRequestRules(s.i)),flags:{[S]:{[REMIND39]:data}}}));
    }
    reminderTurns.set(combat.id,stamp);return cards;
  }finally{reminderPending.delete(stamp);}
}
function button(parent,label,fn){
  const b=document.createElement('button');b.type='button';b.className='m616-lot39 m616-gm-confirm';b.textContent=label;parent.append(b);
  b.addEventListener('click',async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}catch(e){warn(e);}finally{b.disabled=false;}});
}
export function registerLot39Hooks(hooks=globalThis.Hooks){
  hooks.on('renderChatMessageHTML',(m,html)=>{
    if(!primary()||!flag(m,REQ39)&&!flag(m,REMIND39)&&!flag(m,RESIST39))return;
    const p=html?.querySelector?.('.message-content');if(!p||p.querySelector('.m616-lot39'))return;
    if(flag(m,RESIST39)){
      if(!flag(m,RESIST_DONE39)){
        button(p,'Aprovar resistência (Mestre)',()=>resolveNetworkResistance(m));
        button(p,'Recusar resistência (Mestre)',async()=>{if(primary()&&!flag(m,RESIST_DONE39)&&!locks.has(m.id))await finishResistance39(m,'refused','Solicitação recusada. Nenhum recurso gasto.');});
      }
      return;
    }
    if(!flag(m,REMIND39)&&!flag(m,DONE39)){
      button(p,'Aprovar (Mestre)',()=>resolveLot39(m));
      button(p,'Recusar (Mestre)',async()=>{if(primary()&&!flag(m,DONE39)&&!locks.has(m.id)){context(m);await finish(m,'refused','<p>Solicitação recusada. Nenhum recurso gasto.</p>');}});
    }else{
      const s=resultSource(m);if(!s)return;
      button(p,'Ver participantes (Mestre)',()=>inspectMembers(m));
      if(isCamouflage(s.st.kind))button(p,'Testar detecção (Mestre)',()=>detectLot39(m));
      if(s.st.kind==='network'){
        for(const r of s.st.resistances??[]){
          const a=actorFor(s.st.members.find(x=>x.uuid===r.uuid));
          if(!a||flag(m,REMIND39)&&flag(m,REMIND39).target.uuid!==a.uuid)continue;
          const e=list(a.effects).find(e=>{const d=networkMark(a,e);return d?.sourceEffectId===s.fx.id&&same(d.source,s.a)&&!protectedToday(d);});
          // The tracker may still be refreshing its action counters when a
          // turn reminder first renders. Check the live action again on click.
          let eligible=false;try{resistanceTurn(a);eligible=true;}catch(_e){}
          if(e&&eligible)button(p,'Resistir: '+a.name+' (Mestre)',()=>useNetworkResistanceShortcut(a,e.id));
        }
      }
      button(p,'Encerrar efeito (Mestre)',()=>endLot39(m));
    }
  });
  const effectChanged=fx=>{
    if(!primary()||flag(fx,CLOAK39)||flag(fx,NETWORK39))return;
    const parent=fx.parent,st=flag(fx,STATE39),hasState=conc(parent).some(e=>flag(e,STATE39));
    if(st||flag(fx,LINK)||flag(fx,'concentrationPower')||hasState){
      const needsSync=cloakKind(st?.kind)||st?.kind==='network'||conc(parent).some(e=>{const k=flag(e,STATE39)?.kind;return cloakKind(k)||k==='network';});
      void reconcileActor(parent).then(()=>needsSync?syncOwned39():null).catch(warn);
    }
  };
  hooks.on('deleteActiveEffect',effectChanged);
  hooks.on('updateActiveEffect',effectChanged);
  hooks.on('createActiveEffect',effectChanged);
  for(const event of ['deleteItem','updateItem'])hooks.on(event,i=>{
    if(primary()&&i.parent?.documentName==='Actor'){
      const hasOwned=conc(i.parent).some(e=>{const k=flag(e,STATE39)?.kind;return cloakKind(k)||k==='network';});
      void reconcileActor(i.parent).then(()=>hasOwned?syncOwned39():null).catch(warn);
    }
  });
  hooks.on('updateToken',(t,ch)=>{
    if(!primary()||!['x','y','elevation','width','height'].some(k=>Object.hasOwn(ch??{},k)))return;
    if(list(t.parent?.tokens).some(x=>conc(x.actor).some(e=>{const st=flag(e,STATE39);return cloakKind(st?.kind)&&st.source?.sceneId===t.parent.id&&(st.source.tokenId===t.id||st.members.some(r=>r.sceneId===t.parent.id&&r.tokenId===t.id));})))void syncOwned39().catch(warn);
  });
  hooks.on('updateCombat',(combat,ch)=>{
    if(!primary()||!['turn','round','started'].some(k=>Object.hasOwn(ch??{},k)))return;
    void remindLot39(combat).catch(warn);
  });
  hooks.on('combatStart',combat=>void remindLot39(combat).catch(warn));
  hooks.on('deleteCombat',combat=>reminderTurns.delete(combat.id));
  for(const event of ['canvasReady','deleteActor','deleteToken','userConnected'])hooks.on(event,()=>void sweepLot39().catch(warn));
  void sweepLot39().catch(warn);
}
