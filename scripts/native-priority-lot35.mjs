/** Lote 35 — telepathic links and orders. Only the active GM changes documents. */
import {S,list,flag,primary,combatantFor,nameOf,escapeHtml as esc} from './lot32-state.mjs';
import {usable,tossEligible,live,isElementalDispersed} from './lot33-rules.mjs';
import {weatherToken} from './lot29-weather-rules.mjs';
import {ask} from './lot32-dialogs.mjs';
import {actorTimeTagged,phaseAllows} from './temporal-powers.mjs';
import {validateFocusSpend,focusAvailable} from './focus-cost.mjs';
import {getActorRank,getConcentrationLevel,getConcentrationPowerEffects,handleConcentrationOnUse} from './concentration.js';
import {resolveConditionEdges} from './condition-edge.mjs';
import {getMarvelOutcome,normalizeConditionDefense} from './power-conditions.mjs';
import {correctedTelepathicLinkEffect} from './telepathic-link-text.mjs';
import {nativeRequestRules,withNativeRequestRules} from './native-request-chat-rules.mjs';
import {findUsableAttachedPower,getAttachedPowers,attachedPowerUsable} from './item-attached-powers.mjs';
import {deleteLiveEffects} from './effect-write-queue.mjs';
import {dampenedPower,boostedPower} from './power-control-rules.mjs';

export const REQ35='nativeLot35Request', DONE35='nativeLot35Resolved', RESULT35='nativeLot35Result';
export const LINK='nativeLot35Link', CONTROL='nativeLot35Control', HISTORY='nativeLot35History';
export const RESIST_REQ='nativeLot35LinkResistanceRequest', RESIST_DONE='nativeLot35LinkResistanceResolved';
const POWERS=Object.freeze({'Telepathic Link':'link',Command:'command',Orders:'orders',Domination:'domination','Mind Reading':'reading','Mind Interrogation':'interrogation'});
const COST={link:0,command:5,orders:15,domination:20,reading:0,interrogation:5};
const isReading=k=>k==='reading'||k==='interrogation';
const STATUS={command:'mmrpg.telepathic-command',orders:'mmrpg.telepathic-orders',domination:'mmrpg.dominated'};
const LABEL={command:'Comando (Command)',orders:'Ordens (Orders)',domination:'Dominado (Dominated)'};
const HARM={none:'Sem ferir ninguém',other:'Ferir outra pessoa',self:'Ferir a si próprio'};
const locks=new Set(), pending=new Set();
const turn=c=>c?.started?`${c.id}:${c.round}:${c.turn}:${flag(c,'timeOutPhase')?.remaining??''}`:null;
const now=()=>Number(game.time?.worldTime??0);
const day=()=>Math.floor(now()/86400);
const owner=(a,u)=>!!u&&(u.isGM||a?.testUserPermission?.(u,'OWNER'));
const opt=(id,label,selected=false)=>`<option value="${esc(id)}"${selected?' selected':''}>${esc(label)}</option>`;
const validText=s=>typeof s==='string'&&s.trim().length>0&&s.length<=600;
const warn=e=>{console.warn('[D616] Lote 35',e);globalThis.ui?.notifications?.warn?.(e.message??String(e));};
const visible=(t,u)=>u?.isGM||!t?.hidden&&t?.object?.visible!==false&&t?.object?.isVisible!==false;
const kind=i=>i?.type==='power'&&i.system?.powerSet==='Telepathy'?POWERS[i.name]??null:null;
export const isLot35=i=>!!kind(i);
const findPower=(a,id)=>{const owned=a?.items?.get?.(id);if(owned)return owned;const attached=findUsableAttachedPower(a,id);return attached?{...attached,actor:a}:null;};
const refsEqual=(a,b)=>!!a&&!!b&&a.uuid===b.uuid;
function tokenRef(t){return {uuid:t.actor.uuid,actorId:t.actor.id,sceneId:t.parent?.id,tokenId:t.id};}
function worldRef(a){return {uuid:a.uuid,actorId:a.id};}
export function actorFor(ref){
  if(!ref?.uuid)return null;
  const a=game.actors?.get?.(ref.actorId);
  if(a?.uuid===ref.uuid)return a;
  const t=game.scenes?.get?.(ref.sceneId)?.tokens?.get?.(ref.tokenId);
  return t?.actor?.uuid===ref.uuid?t.actor:null;
}
const actors=()=>[...new Map([...list(game.actors),...list(game.scenes).flatMap(s=>list(s.tokens).map(t=>t.actor))]
  .filter(a=>a?.uuid).map(a=>[a.uuid,a])).values()];
const liveLink=a=>getConcentrationPowerEffects(a,{activeOnly:true}).find(e=>live(e)&&flag(e,LINK)?.version===1);
export function mindReadingImmune(a){
  const matches=i=>i?.type==='power'&&i.name==='Indecipherable'&&i.system?.powerSet==='Translation'&&usable(i);
  return list(a?.items).some(i=>matches(i)||attachedPowerUsable(i,a)&&getAttachedPowers(i).some(p=>
    matches({...p.data,id:p.id,actor:a})));
}
function liveReadingLink(a){
  const links=getConcentrationPowerEffects(a,{activeOnly:true}).filter(e=>{
    const d=flag(e,LINK),holder=flag(e,'concentrationPower'),i=findPower(a,holder?.itemId);
    return live(e)&&holder?.transient===true&&d?.version===1&&d.kind==='link'&&d.source?.uuid===a.uuid&&
      !!d.target?.uuid&&d.target.uuid!==a.uuid&&i?.name==='Telepathic Link'&&i.system?.powerSet==='Telepathy'&&usable(i);
  });
  return links.length===1?links[0]:null;
}
const linkFor=(a,k)=>isReading(k)?liveReadingLink(a):liveLink(a);
const activeControls=a=>list(a?.effects).filter(e=>live(e)&&flag(e,CONTROL)?.version===1);
const availableTarget=a=>!!a&&a.type!=='vehicle'&&!actorTimeTagged(a,game.combat);
function history(a){const h=flag(a,HISTORY);return Array.isArray(h)?h.filter(x=>x?.uuid&&['link','command','orders','domination'].includes(x.kind)):[];}
function previous(a,target,k){return history(a).find(x=>x.uuid===target.uuid&&x.kind===k&&(k!=='link'||x.day===day()));}
async function changeHistory(a,target,k,value){
  const rows=history(a).filter(x=>!(x.uuid===target.uuid&&x.kind===k)&&(x.kind!=='link'||x.day===day()));
  if(value)rows.push({uuid:target.uuid,kind:k,...value});
  await a.setFlag(S,HISTORY,rows);
}
export function linkDisposition(a,target){return target?previous(a,target,'link')?.mode??null:null;}
export function orderModifiers(k,harm,edge=false,heroic=false){
  if(k==='escape')return [
    ...(harm==='self'?[{source:'Domination: ordem autolesiva',reason:'Resistência',sign:1}]:[]),
    ...(heroic?[{source:'Heroic',reason:'Resistência à ordem nociva',sign:1}]:[])];
  const n=k==='domination'?1:['command','orders'].includes(k)?({none:0,other:1,self:2})[harm]??0:0;
  return [...Array.from({length:n},(_,i)=>({source:k==='domination'?'Domination':`Ordem nociva ${i+1}`,reason:'Regra do poder',sign:-1})),
    ...(edge?[{source:'Sucesso Fantástico anterior',reason:'Mesmo poder e mesmo alvo',sign:1}]:[])];
}
export function expiryFor(k,source,combat=game.combat,time=now()){
  if(k==='orders')return {worldEnd:time+3600};
  if(k==='command'){
    const cb=combat?.started?combatantFor(source):null;
    if(cb)return {combatId:combat.id,anchorId:cb.id,round:combat.round,turn:combat.turn};
    return {worldEnd:time+6};
  }
  return {};
}
export function expired(clock,combat=game.combat,time=now()){
  if(clock?.worldEnd!=null)return time>=clock.worldEnd;
  if(!clock?.combatId)return false;
  if(!combat?.started||combat.id!==clock.combatId)return true;
  const idx=list(combat.turns??combat.combatants).findIndex(c=>c.id===clock.anchorId);
  if(idx<0)return true;
  return combat.round>clock.round&&(combat.round>clock.round+1||combat.turn>=idx);
}
function context(m){
  const r=flag(m,REQ35),scene=game.scenes?.get?.(r?.sceneId),source=scene?.tokens?.get?.(r?.sourceId),
    a=source?.actor,item=findPower(a,r?.itemId),user=m.author??m.user;
  if(!item||!owner(a,user)||m.speaker?.actor!==a.id||m.speaker?.scene!==scene.id||m.speaker?.token!==source.id)
    throw Error('Solicitação não autorizada.');
  return {r,scene,source,a,item,user};
}
function validate(c,{paid=false}={}){
  const {r,source,a,item,user,scene}=c,k=kind(item),combat=game.combat,cb=combatantFor(source);
  if(r?.version!==1||k!==r.kind||!k||!owner(a,user)||!tossEligible(source)||!usable(item)||
    scene.tokens.get(source.id)?.actor?.uuid!==a.uuid||r.turn!==turn(combat))throw Error('Poder, origem ou turno indisponível.');
  if(actorTimeTagged(a,combat)||!phaseAllows(flag(combat,'timeOutPhase'),cb?.id)||
    ['unconscious','incapacitated','stunned','paralyzed'].some(x=>a.statuses?.has?.('mmrpg.'+x)))throw Error('Personagem impossibilitado de agir.');
  if(combat?.started&&(!cb||combat.combatant?.id!==cb.id))throw Error('Use a Ação Padrão no turno do personagem.');
  const pay=validateFocusSpend(a,paid?0:COST[k]);if(!pay.ok)throw Error(pay.reason);
  if(k==='link'){
    if(liveLink(a)||getConcentrationPowerEffects(a).some(e=>flag(e,'concentrationPower')?.itemId===item.id))
      throw Error('Encerre o Telepathic Link anterior antes de iniciar outro.');
    if(game.multiverseD616?.automationEnabled?.('concentration')===false)throw Error('Ative a automação de Concentração para manter o vínculo.');
    if(getConcentrationLevel(a)>=Math.min(getActorRank(a),6))throw Error('Limite de Concentração atingido. Encerre um poder antes de criar o vínculo.');
  }else{
    const fx=linkFor(a,k);
    if(!fx||fx.id!==r.linkId)throw Error('É necessário um Telepathic Link ativo com o alvo.');
    if(!usable(findPower(a,flag(fx,'concentrationPower')?.itemId)))throw Error('Telepathic Link indisponível.');
  }
}
async function choose(c){
  const {r,scene,a,item}=c;
  if(r.kind==='link'){
    const options=list(scene.tokens).filter(t=>tossEligible(t)&&t.actor.uuid!==a.uuid&&visible(t,game.user));
    const marked=new Set(list(game.user?.targets).map(t=>t.document?.id??t.id));
    return ask(item.name,`<p>Uma pessoa conhecida na mesma dimensão, sem limite de distância. O Mestre confirma se aceita ou bloqueia o vínculo.</p>
      <label>Alvo <select name="target">${options.map(t=>opt(t.id,nameOf(t),marked.has(t.id))).join('')}${opt('remote','Pessoa conhecida fora da cena / não visível')}</select></label>
      <label>Identificação do alvo remoto <input name="remote" maxlength="160" placeholder="Preencha somente se escolher alvo remoto"></label>`,
      f=>({targetId:f.target.value,remoteName:f.remote.value.trim()}),'Solicitar ao Mestre');
  }
  const fx=linkFor(a,r.kind),link=flag(fx,LINK);
  if(isReading(r.kind))return ask(item.name,`<p>Alvo do vínculo: <b>${esc(link?.targetName)}</b>. ${COST[r.kind]} Focus · Ação Padrão.</p>
    <p>Teste de Logic contra Logic. O Mestre adjudica a informação obtida verbalmente.</p>`,()=>({}),'Solicitar ao Mestre');
  return ask(item.name,`<p>Alvo do vínculo: <b>${esc(link?.targetName)}</b>. ${COST[r.kind]} Focus · Ação Padrão.</p>
    <p>${r.kind==='command'?'A ordem deve caber em uma ação.':r.kind==='orders'?'A ordem deve poder ser concluída em até uma hora.':'Controle permanente; ordens futuras e resistência são mediadas pelo Mestre.'}</p>
    <p>Informe a ordem verbalmente ao Mestre.</p>`,()=>({}),'Solicitar ao Mestre');
}
export async function requestLot35(item,{select=choose,scene=globalThis.canvas?.scene,source=null}={}){
  const a=item?.actor,user=game.user;source??=weatherToken(a,scene);
  if(!isLot35(item)||!scene||!source||source.actor?.uuid!==a?.uuid||!owner(a,user))throw Error('Selecione o token de seu personagem.');
  if(!user.isGM&&!game.users?.activeGM)throw Error('Um Mestre deve estar conectado.');
  if(pending.has(a.uuid))return false;pending.add(a.uuid);
  try{
    const r={version:1,kind:kind(item),itemId:item.id,sceneId:scene.id,sourceId:source.id,turn:turn(game.combat)};
    if(r.kind!=='link'){r.linkId=linkFor(a,r.kind)?.id;if(!r.linkId)throw Error('Ative Telepathic Link primeiro.');}
    const c={r,scene,source,a,item,user},s=await select(c);if(!s)return false;
    if(r.kind==='link'){
      r.targetId=s.targetId;
      if(s.targetId==='remote'){
        if(!validText(s.remoteName)||s.remoteName.length>160)throw Error('Identifique a pessoa conhecida.');
        r.remoteName=s.remoteName;
      }else{
        const t=scene.tokens.get(s.targetId);if(!tossEligible(t)||!visible(t,user)||t.actor.uuid===a.uuid)throw Error('Alvo inválido.');
      }
    }
    validate(c);
    const target=r.kind==='link'?(r.targetId==='remote'?r.remoteName:nameOf(scene.tokens.get(r.targetId))):flag(linkFor(a,r.kind),LINK)?.targetName;
    return ChatMessage.create({speaker:{actor:a.id,scene:scene.id,token:source.id,alias:a.name},
      content:withNativeRequestRules(`<p><b>${esc(item.name)}</b> — ${esc(target)} · aguardando o Mestre.</p>`,nativeRequestRules(item)),
      flags:{[S]:{[REQ35]:r,nativeRequestPowerRules:nativeRequestRules(item)}}});
  }finally{pending.delete(a.uuid);}
}
function linkedTarget(c){
  if(c.r.kind!=='link')return flag(linkFor(c.a,c.r.kind),LINK)?.target;
  if(c.r.targetId==='remote')return null;
  const t=c.scene.tokens.get(c.r.targetId);
  if(!tossEligible(t)||!visible(t,c.user))throw Error('Alvo indisponível.');
  return tokenRef(t);
}
function remoteRefs(c){
  const result=new Map();
  for(const a of list(game.actors))if(availableTarget(a)&&a.uuid!==c.a.uuid)result.set(a.uuid,worldRef(a));
  for(const s of list(game.scenes))for(const t of list(s.tokens))if(tossEligible(t)&&t.actor.uuid!==c.a.uuid&&!result.has(t.actor.uuid))
    result.set(t.actor.uuid,tokenRef(t));
  return [...result.values()];
}
function targetPlan(c,ref,approval,options={}){
  validate(c,options);
  const a=actorFor(ref),k=c.r.kind;
  if(!availableTarget(a)||a.uuid===c.a.uuid)throw Error('Alvo indisponível.');
  if(k!=='link'&&!refsEqual(ref,linkedTarget(c)))throw Error('O vínculo mudou.');
  if(isReading(k)&&mindReadingImmune(a))throw Error('Indecipherable ativo: esta mente não pode ser lida ou interrogada.');
  if(['orders','domination'].includes(k)&&(!Number.isFinite(Number(a.system?.focus?.value))||Number(a.system.focus.value)>0))
    throw Error('Este poder exige que o alvo esteja sem Focus.');
  if(k==='link'&&linkDisposition(c.a,a)==='blocked')throw Error('O alvo bloqueou uma tentativa forçada. Aguarde o próximo dia de jogo.');
  if(k!=='link'&&!isReading(k)&&(activeControls(a).some(e=>flag(e,CONTROL).kind===k)||k==='domination'&&
    (a.statuses?.has?.(STATUS[k])||list(a.effects).some(e=>live(e)&&list(e.statuses).includes(STATUS[k])))))
    throw Error('O alvo já possui este efeito. Encerre-o antes de tentar novamente.');
  const mode=k==='link'?(linkDisposition(c.a,a)==='unblockable'?'willing':approval.mode):'roll';
  if(k==='link'&&!['willing','force'].includes(mode))throw Error('O Mestre deve confirmar a aceitação ou o teste para forçar o vínculo.');
  if(['command','orders'].includes(k)&&!Object.hasOwn(HARM,approval.harm))throw Error('Categoria da ordem inválida.');
  const defenseKey=normalizeConditionDefense(k==='link'?'vig':'log',a),defense=Number(a.system?.abilities?.[defenseKey]?.defense);
  if(mode!=='willing'&&(!Number.isSafeInteger(defense)||defense<1))throw Error('Defesa indisponível.');
  const edge=k!=='link'&&!isReading(k)&&previous(c.a,a,k)?.edge===true;
  return {a,ref,mode,defense,defenseKey,edge,harm:approval.harm};
}
async function approve(c,ref){
  const k=c.r.kind;
  if(k==='link'){
    const choices=ref?[ref]:remoteRefs(c);
    if(!choices.length)throw Error('Nenhum Actor elegível para o vínculo.');
    const a=actorFor(ref);
    return ask(c.item.name,`<p>Confirme que o personagem já viu/encontrou a pessoa e ambos estão na mesma dimensão.</p>
      ${ref?`<p>Alvo: <b>${esc(a?.name)}</b></p>`:`<p>Pedido: ${esc(c.r.remoteName)}</p><label>Alvo real <select name="target">${choices.map(x=>opt(x.uuid,actorFor(x)?.name+(x.sceneId?' · '+(game.scenes?.get(x.sceneId)?.name??x.sceneId):' · Actor do Mundo'))).join('')}</select></label>`}
      ${a&&linkDisposition(c.a,a)==='unblockable'?'<p>Sucesso Fantástico anterior: o alvo não pode bloquear hoje.</p>':''}
      <label>Resposta do alvo <select name="mode">${opt('willing','Aceita o vínculo')}${opt('force','Bloqueia — realizar teste de Logic vs Vigilance')}${opt('deny','Bloqueia — não forçar')}</select></label>`,
      f=>({ref:ref??choices.find(x=>x.uuid===f.target.value),mode:f.mode.value}),'Aprovar');
  }
  const a=actorFor(ref);
  if(isReading(k))return ask(c.item.name,`<p><b>${esc(c.a.name)} → ${esc(a?.name)}</b> · ${COST[k]} Focus · Ação Padrão</p>
    <p>Vínculo ativo. Confirme que as mentes podem interagir; dados narrativos serão informados verbalmente, conforme o resultado.</p>`,()=>({ref}),'Aprovar');
  return ask(c.item.name,`<p><b>${esc(c.a.name)} → ${esc(a?.name)}</b> · ${COST[k]} Focus</p>
    <p>${k==='command'?'Valide se a ordem pode ser executada em uma única ação.':k==='orders'?'Valide se o alvo está sem Focus e a ordem pode ser concluída em até uma hora.':'Valide se o alvo está sem Focus. O jogador mantém o controle de seu personagem.'}</p>
    <p>Valide a ordem comunicada verbalmente pelo jogador.</p>
    ${k==='domination'?'<p>Teste com Trouble. Ordens nocivas futuras permitem resistência.</p>':`<label>Conteúdo da ordem <select name="harm">${Object.entries(HARM).map(([id,label])=>opt(id,label)).join('')}</select></label>`}
    <p>Ao aprovar, confirme também imunidades e demais restrições narrativas.</p>`,
    f=>({ref,harm:f.harm?.value??'none'}),'Aprovar');
}
async function logicCheck({a,target,tn,modifiers,item,source,label},dialog=ask){
  const edges=resolveConditionEdges({actor:a,targetActors:target?[target]:[],ability:'log',action:'standard',attack:false,targeted:!!target,item,additionalSources:modifiers});
  const {net}=edges;
  const Cls=CONFIG.Dice?.MarvelMultiverseRoll??Roll;
  const roller=new Cls('{1d6,1dm,1d6}+@log.value',a.getRollData(),{edgeMode:edges.edgeMode,
    ...(item?{nativeDampenedPower:dampenedPower(item),nativeBoostedPower:boostedPower(item)}:{})});
  await roller.evaluate({});
  const msg=await roller.toMessage({speaker:source?{scene:source.parent?.id,token:source.id,actor:a.id,alias:a.name}:{actor:a.id,alias:a.name},
    flavor:`${label} — Logic · TN ${tn}`,flags:{[S]:{powerCheck:true,skipPowerConditions:true,powerTargetNumber:tn,ability:'log',conditionEdges:edges,nativeLot35Check:true}}});
  const ok=await dialog('Confirmar resultado',`<p>TN ${tn}. Resultado inicial ${roller.total}.</p><p>${net===0?'Sem modificador líquido.':`${Math.abs(net)} ${net>0?'Edge':'Trouble'} líquido(s). Aplique as rerrolagens na carta de dados antes de confirmar.`}</p>`,()=>true,'Confirmar resultado');
  if(!ok)return null;
  const final=game.messages?.get?.(msg.id)??msg,roll=final?.rolls?.[0]??roller;
  return {...getMarvelOutcome(roll,tn,{message:final,targetActor:target}),total:Number(roll.total)};
}
async function finish(m,status,note,result=null){
  const saved=flag(m,'nativeRequestPowerRules');
  const rules=saved&&flag(m,REQ35)?.kind==='link'?{...saved,effect:correctedTelepathicLinkEffect(saved.effect)}:saved;
  await m.update({content:withNativeRequestRules(note,rules),
    ...(rules&&rules!==saved?{[`flags.${S}.nativeRequestPowerRules`]:rules}:{}),
    [`flags.${S}.${DONE35}`]:status,...(result?{[`flags.${S}.${RESULT35}`]:result}:{})});
  if(flag(m,REQ35)?.kind==='link')invalidateLinkResistanceHudIndex(m);
}
function lock(keys,key){if(locks.has(key))throw Error('Outra resolução em andamento.');locks.add(key);keys.push(key);}
export async function resolveLot35(m,{confirm=approve,roll=logicCheck,concentrate=handleConcentrationOnUse}={}){
  if(!primary()||flag(m,DONE35)||locks.has(m.id))return false;
  const keys=[];lock(keys,m.id);
  try{
    const c=context(m),{r,a,item,source}=c,k=r.kind;
    validate(c);const initial=linkedTarget(c),request=JSON.stringify(r);
    lock(keys,a.uuid);
    if(isReading(k)){
      const target=actorFor(initial);
      if(!availableTarget(target))throw Error('O alvo do vínculo não está disponível.');
      if(mindReadingImmune(target)){
        globalThis.ui?.notifications?.warn?.('Indecipherable ativo: leitura/interrogatório não permitido. Nenhum recurso consumido.');
        await finish(m,'refused',`<p><b>${esc(item.name)}</b> — indisponível. Nenhum recurso consumido.</p>`);return false;
      }
    }
    const approval=await confirm(c,initial);if(!approval)return false;
    const ref=initial??approval.ref;
    if(!ref||!initial&&!remoteRefs(c).some(x=>refsEqual(x,ref)))throw Error('Alvo remoto inválido.');
    if(k==='link'&&approval.mode==='deny'&&linkDisposition(a,actorFor(ref))!=='unblockable'){
      await finish(m,'refused','<p><b>Telepathic Link</b> — o alvo bloqueou o contato; sem teste.</p>');return true;
    }
    const p=targetPlan(c,ref,approval),target=p.a;lock(keys,target.uuid);
    const sig=JSON.stringify([p.mode,p.defense,p.defenseKey,p.edge,target.uuid]);
    const ensure=(options={})=>{
      if(!primary()||JSON.stringify(flag(m,REQ35))!==request||context(m).a.uuid!==a.uuid||![undefined,null,'processing'].includes(flag(m,DONE35)))throw Error('Solicitação mudou.');
      const current=context(m);
      if(current.item.id!==item.id||kind(current.item)!==k||!usable(current.item))throw Error('Poder indisponível.');
      const fresh=targetPlan(current,ref,approval,options);
      if(JSON.stringify([fresh.mode,fresh.defense,fresh.defenseKey,fresh.edge,fresh.a.uuid])!==sig)throw Error('Alvo ou condições mudaram. Solicite novamente.');
    };
    ensure();
    const cb=combatantFor(source),tracker=game.multiverseD616?.turnTracker,
      tracked=game.combat?.started&&game.multiverseD616?.automationEnabled?.('turnActions')!==false;
    let reserved=false,paid=false,fx=null,rollDone=false,historyBefore=null;
    await m.setFlag(S,DONE35,'processing');
    try{
      if(tracked){reserved=await tracker?.trackItemUse?.(item,'action',cb,null,{receipt:true});if(!reserved)throw Error('Ação Padrão indisponível.');}
      ensure();
      let result={success:true,fantastic:false,total:null};
      if(p.mode!=='willing'){
        result=await roll({a,target,source,item,tn:p.defense+1,modifiers:orderModifiers(k,p.harm,p.edge),label:item.name});
        if(!result)throw Error('Teste cancelado.');
        if(typeof result.success!=='boolean'||!Number.isFinite(result.total)||result.total<1)throw Error('Resultado inválido.');
      }
      ensure();
      if(COST[k]){await a.update({'system.focus.value':focusAvailable(a)-COST[k]});paid=true;ensure({paid:true});}
      rollDone=true;historyBefore=history(a);
      if(k==='link'&&p.mode==='force')await changeHistory(a,target,k,result.success?(result.fantastic?{day:day(),mode:'unblockable',tn:result.total}:null):{day:day(),mode:'blocked'});
      if(k!=='link'&&!isReading(k))await changeHistory(a,target,k,result.success&&result.fantastic?{edge:true}:null);
      if(!result.success){
        await finish(m,'failed',`<p><b>${esc(item.name)}</b> — falha contra ${esc(target.name)}.${k==='link'?' Nova tentativa somente no próximo dia de jogo.':''} ${COST[k]?COST[k]+' Focus gastos.':''}</p>`);return true;
      }
      if(isReading(k)){
        const note=k==='reading'?(result.fantastic?'Leia os pensamentos superficiais e faça uma pergunta simples.':'Leia os pensamentos superficiais.'):
          (result.fantastic?'Pode obter informações mais complexas.':'Faça uma pergunta simples.');
        await finish(m,'success',`<p><b>${esc(item.name)}</b> — ${result.fantastic?'Sucesso Fantástico':'Sucesso'} contra ${esc(target.name)}.</p><p>${note} Duração: 1 rodada; o Mestre informa a resposta verbalmente.</p>`);
        return true;
      }
      // Store the final confirmed roll, not the original defense or pre-reroll total.
      // A same-day forced reconnection protected by a prior Fantastic reuses that
      // recorded total; genuinely voluntary links never acquire a resistance TN.
      const prior=k==='link'&&p.mode==='willing'&&approval.mode!=='willing'?previous(a,target,'link'):null;
      const resistance=k==='link'?(p.mode==='force'?{tn:result.total,protectedDay:result.fantastic?day():null}:
        prior?.mode==='unblockable'&&Number.isFinite(prior.tn)&&prior.tn>0?{tn:prior.tn,protectedDay:prior.day}:null):null;
      const data={version:1,kind:k,source:tokenRef(source),target:ref,targetName:target.name,messageId:m.id,
        clock:expiryFor(k,source),
        ...(k==='domination'?{tn:result.total}:{}),...(resistance?{resistance}:{})};
      if(k==='link'){
        if(!await concentrate(a,item))throw Error('Não foi possível criar a concentração.');
        fx=getConcentrationPowerEffects(a,{activeOnly:true}).find(e=>flag(e,'concentrationPower')?.itemId===item.id);
        if(!fx)throw Error('Concentração não encontrada.');
        await fx.setFlag(S,LINK,data);
        await fx.update({[`flags.${S}.concentrationPower.description`]:`${item.system?.description??''} — Alvo: ${target.name}.`});
      }else{
        const [created]=await target.createEmbeddedDocuments('ActiveEffect',[{name:LABEL[k],img:item.img||`systems/${S}/icons/m.svg`,
          disabled:false,transfer:false,showIcon:2,type:'base',changes:[],system:{changes:[]},duration:{},statuses:[STATUS[k]],
          flags:{core:{statusId:STATUS[k]},[S]:{[CONTROL]:data}}}]);fx=created;
        if(!fx)throw Error('Não foi possível criar o estado.');
      }
      const note=k==='link'?(resistance?.protectedDay===day()?'Alvo não pode bloquear pelo restante do dia; vínculo mantido por concentração.':p.mode==='force'&&!result.fantastic?'Vínculo forçado mantido enquanto durar a concentração.':result.fantastic?'Alvo não pode bloquear pelo restante do dia; vínculo mantido por concentração.':'Vínculo voluntário mantido por concentração.'):
        `${k==='command'?'Comando ativo por 1 rodada.':k==='orders'?'Ordens ativas até sua conclusão (máximo de uma hora de jogo).':`Dominação permanente · TN de resistência ${result.total}.`} As ações exigidas pela ordem são realizadas no turno do alvo, sob orientação do Mestre.`;
      const houseRule=resistance?'<p>Regra de mesa: o alvo pode tentar romper o vínculo com uma Ação Padrão e um teste de Logic (TN '+resistance.tn+').'+(resistance.protectedDay===day()?' Disponível a partir do próximo dia de jogo.':'')+'</p>':'';
      await finish(m,'success',`<p><b>${esc(item.name)}</b> — ${esc(a.name)} → ${esc(target.name)}.</p><p>${note}</p>${houseRule}${k!=='link'&&result.fantastic?'<p>Edge na próxima utilização deste poder contra o mesmo alvo.</p>':''}`,{ref:k==='link'?data.source:ref,effectId:fx.id,kind:k,...(resistance?{target:ref,resistance}:{})});
      return true;
    }catch(e){
      if(fx)await deleteLiveEffects(k==='link'?a:target,[fx.id]);
      if(historyBefore)await a.setFlag(S,HISTORY,historyBefore);
      if(paid)await a.update({'system.focus.value':Number(a.system.focus.value)+COST[k]});
      if(reserved&&r.turn===turn(game.combat))await tracker.refundAction(cb,reserved);
      await finish(m,rollDone?'error':'canceled',`<p><b>${esc(item.name)}</b> — não aplicado: ${esc(e.message)}.</p>`);
      warn(e);return false;
    }
  }finally{for(const key of keys)locks.delete(key);}
}
function resultEffect(m){
  const r=flag(m,RESULT35),a=actorFor(r?.ref),fx=a?.effects?.get?.(r?.effectId),data=flag(fx,r?.kind==='link'?LINK:CONTROL);
  return live(fx)&&data?.messageId===m.id&&data.kind===r.kind?{a,fx,data}:null;
}
// Chat flags let the target owner see the control even when the telepath's
// Actor is private. GM authorization always uses the live concentration effect.
function cardResistance(m){
  const r=flag(m,RESULT35),x=r?.resistance;
  return flag(m,DONE35)==='success'&&r?.kind==='link'&&!r.linkEnded&&r.target?.uuid&&
    Number.isFinite(x?.tn)&&x.tn>0?{r,x}:null;
}
function protectedToday(x){return x?.protectedDay!=null&&x.protectedDay===day();}
function canSeeLinkResistance(m,user=game.user){
  const card=cardResistance(m);if(!card)return false;
  const a=actorFor(card.r.target);if(!a||!owner(a,user))return false;
  // When the source is readable, do not render controls for a stale link.
  // With a private source the active GM will check the live effect instead.
  const source=actorFor(card.r.ref);
  return (!user.isGM&&(!source||!source.testUserPermission?.(user,'OBSERVER')))||!!resultEffect(m);
}
export function canRequestLinkResistance(m,user=game.user){
  const card=cardResistance(m);
  return !!card&&!protectedToday(card.x)&&canSeeLinkResistance(m,user);
}
function linkResistanceState(m,user){
  const card=cardResistance(m),s=resultEffect(m);
  if(!card||!s||s.data.kind!=='link'||!s.data.resistance||
    s.data.resistance.tn!==card.x.tn||s.data.resistance.protectedDay!==card.x.protectedDay||
    !refsEqual(s.data.target,card.r.target)||!refsEqual(s.data.source,card.r.ref)||
    !getConcentrationPowerEffects(s.a,{activeOnly:true}).some(e=>e.id===s.fx.id))throw Error('O vínculo forçado não está mais ativo ou não possui TN registrado.');
  if(protectedToday(s.data.resistance))throw Error('Sucesso Fantástico: aguarde o próximo dia de jogo.');
  const target=actorFor(s.data.target);
  if(!target||!owner(target,user))throw Error('Somente o proprietário do alvo ou o Mestre pode solicitar resistência.');
  return {...s,target,tn:s.data.resistance.tn};
}
export function resistanceTurn(a){
  const combat=game.combat,cb=combat?.combatant;
  if(!availableTarget(a)||isElementalDispersed(a)||['unconscious','incapacitated','stunned','paralyzed'].some(x=>a.statuses?.has?.('mmrpg.'+x)))
    throw Error('Personagem impossibilitado de agir.');
  if(combat?.started){
    if((cb?.actor??cb?.token?.actor)?.uuid!==a.uuid||!phaseAllows(flag(combat,'timeOutPhase'),cb?.id))
      throw Error('Resista com uma Ação Padrão no turno do personagem alvo.');
    return cb;
  }
  return null;
}
// HUD indexes only chat IDs, not Actor data or permission decisions. The
// original card remains the source of the TN; the active GM revalidates the
// concentration. Invalidate on relevant document events, not token movement.
let hudMessageCollection=null,hudLinkIndex=null;
export function invalidateLinkResistanceHudIndex(m=null){
  if(m!=null&&flag(m,REQ35)?.kind!=='link'&&flag(m,RESULT35)?.kind!=='link'&&!flag(m,RESIST_REQ)&&!hudLinkIndex?.ids.has(m.id))return false;
  hudLinkIndex=null;return true;
}
function linkHudIndex(){
  const messages=globalThis.game?.messages;
  if(hudLinkIndex&&hudMessageCollection===messages)return hudLinkIndex;
  const targets=new Map(),requests=new Map(),ids=new Set();
  const add=(map,key,id)=>{if(key&&id){if(!map.has(key))map.set(key,[]);map.get(key).push(id);}};
  for(const m of list(messages)){
    const r=flag(m,RESULT35),q=flag(m,RESIST_REQ);
    if(r?.kind==='link'&&r.resistance){add(targets,r.target?.uuid,m.id);ids.add(m.id);}
    if(q?.version===1){add(requests,q.originalId,m.id);ids.add(m.id);}
  }
  hudMessageCollection=messages;
  return hudLinkIndex={targets,requests,ids};
}
function pendingResistance(m,original,card,target,stamp){
  const r=flag(m,RESIST_REQ);
  return r?.originalId===original.id&&r.effectId===card.r.effectId&&r.turn===stamp&&r.targetUuid===target.uuid&&
    m.speaker?.actor===target.id&&owner(target,m.author??m.user)&&[undefined,null,'processing'].includes(flag(m,RESIST_DONE));
}
export function linkResistanceDay(){return day();}
export function listLinkResistanceShortcuts(actor,user=globalThis.game?.user){
  if(!actor?.uuid||!owner(actor,user))return [];
  const index=linkHudIndex(),messages=game.messages;
  const entries=[];
  for(const id of index.targets.get(actor.uuid)??[]){
    const m=messages?.get?.(id),card=cardResistance(m);
    if(!card||card.r.target.uuid!==actor.uuid||!canSeeLinkResistance(m,user))continue;
    let reason=null;
    if(protectedToday(card.x))reason='Sucesso Fantástico: resistência bloqueada até o próximo dia de jogo.';
    else if(!user.isGM&&!game.users?.activeGM)reason='Um Mestre deve estar conectado.';
    else{
      try{
        const cb=resistanceTurn(actor);
        if(cb&&game.multiverseD616?.automationEnabled?.('turnActions')!==false){
          const tracker=game.multiverseD616?.turnTracker,state=tracker?.getState?.(cb);
          if(!tracker?.consumeAction)reason='Controle de Turno indisponível.';
          else if(state&&Number(state.actionUsed)>=Number(state.actionMax))reason='Ação Padrão indisponível neste turno.';
        }
      }catch(e){reason=e.message;}
      if(!reason&&(index.requests.get(id)??[]).some(q=>pendingResistance(messages?.get?.(q),m,card,actor,turn(game.combat))))
        reason='Solicitação de resistência aguardando o Mestre.';
    }
    const sourceName=String(m.speaker?.alias??actorFor(card.r.ref)?.name??'Telepata');
    entries.push({id,tn:card.x.tn,sourceName,reason});
  }
  return entries;
}
export async function useLinkResistanceShortcut(actor,messageId,{confirm,roll}={}){
  const entry=listLinkResistanceShortcuts(actor).find(x=>x.id===messageId);
  if(!entry)throw Error('O vínculo não está mais disponível para este personagem.');
  if(entry.reason)throw Error(entry.reason);
  const original=game.messages?.get?.(messageId);
  const request=await requestLinkResistance(original);
  if(request&&primary())await resolveLinkResistance(request,{confirm,roll});
  return request;
}
export async function requestLinkResistance(original){
  const user=game.user,card=cardResistance(original);
  if(!canRequestLinkResistance(original,user))throw Error('Resistência indisponível para este personagem.');
  if(!user.isGM&&!game.users?.activeGM)throw Error('Um Mestre deve estar conectado.');
  if(primary())linkResistanceState(original,user);
  const target=actorFor(card.r.target),cb=resistanceTurn(target),stamp=turn(game.combat);
  const key='resistance:'+original.id;
  if(pending.has(key))return false;
  if(list(game.messages).some(m=>pendingResistance(m,original,card,target,stamp)))
    throw Error('Já existe uma solicitação de resistência aguardando o Mestre.');
  pending.add(key);
  try{
    const token=cb?.token;
    const request=await ChatMessage.create({speaker:token?{actor:target.id,alias:target.name,scene:token.parent?.id,token:token.id}:{actor:target.id,alias:target.name},
      content:`<p><b>Resistir ao Telepathic Link</b> — ${esc(target.name)} · Ação Padrão · Logic TN ${card.x.tn}. Aguardando o Mestre.</p>`,
      flags:{[S]:{[RESIST_REQ]:{version:1,originalId:original.id,effectId:card.r.effectId,targetUuid:target.uuid,turn:stamp,combatantId:cb?.id??null}}}});
    invalidateLinkResistanceHudIndex(request);return request;
  }finally{pending.delete(key);}
}
function resistanceContext(m){
  const r=flag(m,RESIST_REQ),original=game.messages?.get?.(r?.originalId),user=m.author??m.user;
  if(r?.version!==1||!original)throw Error('Solicitação de resistência inválida.');
  const s=linkResistanceState(original,user),cb=resistanceTurn(s.target);
  if(r.effectId!==s.fx.id||r.targetUuid!==s.target.uuid||m.speaker?.actor!==s.target.id||
    r.turn!==turn(game.combat)||r.combatantId!==(cb?.id??null))throw Error('O vínculo, o alvo ou o turno mudou. Solicite novamente.');
  return {...s,r,original,cb,user};
}
async function finishResistance(m,status,note){
  await m.update({content:`<p><b>Resistir ao Telepathic Link</b> — ${note}</p>`,[`flags.${S}.${RESIST_DONE}`]:status});
}
async function markLinkEnded(original,fxId){
  const r=flag(original,RESULT35);
  if(r?.kind==='link'&&r.effectId===fxId&&!r.linkEnded)
    await original.update({content:`${original.content}<p><b>Vínculo telepático encerrado.</b></p>`,
      [`flags.${S}.${RESULT35}`]:{...r,linkEnded:true}});
}
export async function resolveLinkResistance(m,{confirm=null,roll=logicCheck}={}){
  if(!primary()||flag(m,RESIST_DONE)||locks.has(m.id))return false;
  const keys=[];lock(keys,m.id);
  let reserved=false,committed=false,c=null;
  const tracker=game.multiverseD616?.turnTracker;
  try{
    c=resistanceContext(m);
    const {original,a,target,fx,tn,cb,r}=c;
    lock(keys,original.id);lock(keys,a.uuid);lock(keys,target.uuid);
    const stamp=JSON.stringify(r),userId=c.user?.id;
    const verify=()=>{
      if(!primary()||JSON.stringify(flag(m,RESIST_REQ))!==stamp||![undefined,null,'processing'].includes(flag(m,RESIST_DONE)))
        throw Error('Solicitação mudou.');
      const fresh=resistanceContext(m);
      if(fresh.fx.id!==fx.id||fresh.a.uuid!==a.uuid||fresh.target.uuid!==target.uuid||fresh.tn!==tn||fresh.user?.id!==userId)
        throw Error('O vínculo ou o solicitante mudou.');
    };
    const tracked=!!cb&&game.multiverseD616?.automationEnabled?.('turnActions')!==false;
    const approved=await (confirm??(()=>ask('Resistir ao Telepathic Link — Mestre',
      `<p><b>${esc(target.name)}</b> tenta romper o vínculo de ${esc(a.name)}.</p><p>Regra de mesa · Ação Padrão · Logic TN ${tn} · 0 Focus.</p><p>${tracked?'A ação será consumida no turno do alvo.':cb?'Controle de Turno desativado: registre a ação manualmente.':'Fora de combate: o Mestre valida o tempo da ação.'}</p><p>Sucesso rompe somente este vínculo. Falha mantém a concentração.</p>`,()=>true,'Aprovar e testar')))();
    if(!approved){await finishResistance(m,'refused','Solicitação cancelada pelo Mestre. Nenhum recurso gasto.');return false;}
    verify();
    await m.setFlag(S,RESIST_DONE,'processing');
    if(tracked){reserved=await tracker?.consumeAction?.(cb,{receipt:true});if(!reserved)throw Error('Ação Padrão indisponível.');}
    verify();
    const result=await roll({a:target,source:cb?.token,tn,modifiers:[],label:'Resistência ao Telepathic Link'});
    if(!result||typeof result.success!=='boolean'||!Number.isFinite(result.total))throw Error('Teste cancelado ou inválido.');
    verify();
    if(result.success){
      if(!await deleteLiveEffects(a,[fx.id]))throw Error('O vínculo já foi encerrado.');
      committed=true;
      await markLinkEnded(original,fx.id);
    }else committed=true;
    await finishResistance(m,result.success?'success':'failed',
      `${esc(target.name)} · Logic TN ${tn} · resultado ${result.total}. ${result.success?'Vínculo telepático rompido.':'Falha. Vínculo telepático permanece ativo.'}`);
    return true;
  }catch(e){
    if(!committed){
      if(reserved&&c?.r.turn===turn(game.combat))await tracker?.refundAction?.(c.cb,reserved);
      await finishResistance(m,'canceled',`Não aplicado: ${esc(e.message)}.`);
    }
    warn(e);return false;
  }finally{for(const key of keys)locks.delete(key);}
}
export async function refuseLinkResistance(m){
  if(!primary()||!flag(m,RESIST_REQ)||flag(m,RESIST_DONE)||locks.has(m.id))return false;
  locks.add(m.id);
  try{await finishResistance(m,'refused','Solicitação recusada pelo Mestre. Nenhum recurso gasto.');return true;}
  finally{locks.delete(m.id);}
}
export async function endLot35(m){
  if(!primary()||locks.has(m.id))return false;const s=resultEffect(m);if(!s)return false;
  locks.add(m.id);try{await deleteLiveEffects(s.a,[s.fx.id]);if(s.data.kind==='link')await markLinkEnded(m,s.fx.id);return true;}finally{locks.delete(m.id);}
}
export async function resistLot35(m,{confirm=null,roll=logicCheck}={}){
  if(!primary()||locks.has(m.id))return false;const s=resultEffect(m);if(s?.data.kind!=='domination')return false;
  const {a,data}=s,keys=[];lock(keys,m.id);
  try{
    lock(keys,a.uuid);
    const harm=await (confirm??(()=>ask('Resistir a Domination',`<p>TN original: ${data.tn}. O Mestre confirma uma nova ordem nociva.</p><label>Ordem exige <select name="harm">${opt('other',HARM.other)}${opt('self',HARM.self)}</select></label>`,f=>f.harm.value,'Testar resistência')))();
    if(!['other','self'].includes(harm)||!primary()||!resultEffect(m))return false;
    const heroic=list(a.items).some(i=>i.type==='tag'&&i.name?.trim().toLowerCase()==='heroic');
    const result=await roll({a,tn:data.tn,modifiers:orderModifiers('escape',harm,false,heroic),label:'Resistência a Domination'});
    if(!result||typeof result.success!=='boolean'||!Number.isFinite(result.total)||!primary()||!resultEffect(m))return false;
    if(result.success)await deleteLiveEffects(a,[s.fx.id]);
    await ChatMessage.create({speaker:{actor:a.id,alias:a.name},content:`<p><b>Domination — resistência</b> · TN ${data.tn}. ${result.success?'Dominação encerrada.':'Dominação permanece.'}</p>`});
    return true;
  }finally{for(const key of keys)locks.delete(key);}
}
let sweeping=false;
export async function sweepLot35(){
  if(!primary()||sweeping)return; sweeping=true;
  try{
    for(const a of actors()){
      const fx=list(a.effects).filter(e=>{
        const l=flag(e,LINK),x=flag(e,CONTROL);
        // Errata: legacy one-turn link clocks are deliberately ignored; a live
        // concentration owns the duration (even when combat ends).
        return l?.version===1&&!actorFor(l.target)||x?.version===1&&expired(x.clock);
      });
      if(fx.length&&!locks.has(a.uuid))await deleteLiveEffects(a,fx.map(e=>e.id));
    }
  }finally{sweeping=false;}
}
function button(parent,label,fn){const b=document.createElement('button');b.type='button';b.className='m616-lot35 m616-gm-confirm';b.textContent=label;parent.append(b);
  b.addEventListener('click',async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}catch(e){warn(e);}finally{b.disabled=false;}});}
export function registerLot35Hooks(hooks=globalThis.Hooks){
  hooks.on('renderChatMessageHTML',(m,html)=>{
    if(!flag(m,REQ35)&&!flag(m,RESIST_REQ))return;
    const parent=html?.querySelector?.('.message-content');if(!parent||parent.querySelector('.m616-lot35'))return;
    if(flag(m,RESIST_REQ)){
      if(primary()&&!flag(m,RESIST_DONE)){
        button(parent,'Aprovar resistência (Mestre)',()=>resolveLinkResistance(m));
        button(parent,'Recusar resistência (Mestre)',()=>refuseLinkResistance(m));
      }
      return;
    }
    if(canRequestLinkResistance(m))button(parent,'Resistir ao Telepathic Link',async()=>{
      const request=await requestLinkResistance(m);
      if(request&&primary())await resolveLinkResistance(request);
    });
    if(!primary())return;
    if(!flag(m,DONE35)){
      button(parent,'Aprovar (Mestre)',()=>resolveLot35(m));
      button(parent,'Recusar (Mestre)',async()=>{if(primary()&&!flag(m,DONE35)&&!locks.has(m.id)){context(m);await finish(m,'refused','<p>Solicitação recusada pelo Mestre. Nenhum recurso gasto.</p>');}});
    }else if(resultEffect(m)){
      button(parent,'Encerrar efeito (Mestre)',()=>endLot35(m));
      if(flag(m,RESULT35)?.kind==='domination')button(parent,'Testar resistência (Mestre)',()=>resistLot35(m));
    }
  });
  hooks.on('createChatMessage',(m,_options,userId)=>{
    if(primary()&&flag(m,RESIST_REQ)&&(m.author??m.user)?.id===userId)
      globalThis.ui?.notifications?.info?.('Telepathic Link: nova resistência aguardando aprovação no chat.');
  });
  const linkEnded=fx=>{
    const data=flag(fx,LINK),m=game.messages?.get?.(data?.messageId);
    if(primary()&&data?.kind==='link'&&m)void markLinkEnded(m,fx.id).catch(warn);
  };
  hooks.on('deleteActiveEffect',linkEnded);
  hooks.on('updateActiveEffect',(fx,changes)=>{if(changes?.disabled===true)linkEnded(fx);});
  let lastDay=day();
  hooks.on('updateWorldTime',()=>{
    const currentDay=day();if(currentDay===lastDay)return;lastDay=currentDay;
    if(!primary())return;
    for(const a of actors()){
      const fx=liveLink(a),data=flag(fx,LINK),x=data?.resistance;
      if(x?.protectedDay==null)continue;
      const m=game.messages?.get?.(data.messageId),card=cardResistance(m);
      if(!card||card.r.effectId!==fx.id)continue;
      const blocked=protectedToday(x);
      const marker='<p class="m616-lot35-day">Proteção diária encerrada; o alvo pode tentar resistir.</p>';
      const content=String(m.content??'').replace(marker,'')+(blocked?'':marker);
      if(content!==m.content)void m.update({content}).catch(warn);
    }
  });
  for(const e of ['updateCombat','deleteCombat','updateWorldTime','canvasReady','deleteActor','deleteToken'])hooks.on(e,()=>void sweepLot35().catch(warn));
  void sweepLot35().catch(warn);
}
