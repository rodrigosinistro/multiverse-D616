/** Lote 37 — permanent memory changes. Independent of the active telepathic link after casting. */
import {S,list,flag,primary,combatantFor,escapeHtml as esc} from './lot32-state.mjs';
import {usable,tossEligible,live,isElementalDispersed} from './lot33-rules.mjs';
import {weatherToken} from './lot29-weather-rules.mjs';
import {ask} from './lot32-dialogs.mjs';
import {chooseD616Dialog} from './dialog-v14.mjs';
import {LINK,actorFor} from './native-priority-lot35.mjs';
import {actorTimeTagged,phaseAllows} from './temporal-powers.mjs';
import {validateFocusSpend,focusAvailable} from './focus-cost.mjs';
import {getConcentrationPowerEffects} from './concentration.js';
import {resolveConditionEdges} from './condition-edge.mjs';
import {consumeCharmedLifeRoll} from './native-power-charmed-life.mjs';
import {tacticalOnceModifier,consumeTacticalOnce} from './native-power-tactical-once.mjs';
import {maybeRequestUltimateFantastic} from './secret-wars-rules.mjs';
import {resolvePowerRoll} from './power-rolls.mjs';
import {getMarvelOutcome,normalizeConditionDefense} from './power-conditions.mjs';
import {nativeRequestRules,withNativeRequestRules} from './native-request-chat-rules.mjs';
import {findUsableAttachedPower} from './item-attached-powers.mjs';
import {deleteLiveEffects} from './effect-write-queue.mjs';
import {dampenedPower,boostedPower} from './power-control-rules.mjs';

export const REQ37='nativeLot37Request',DONE37='nativeLot37Resolved',RESULT37='nativeLot37Result';
export const MEMORY37='nativeLot37Memory',REC37='nativeLot37RecoveryRequest',REC_DONE37='nativeLot37RecoveryResolved';
const kinds=Object.freeze({'Memory Blip':'blip','Edit Memory':'edit'});
const names=Object.freeze({blip:'Memory Blip',edit:'Edit Memory'});
const costs={blip:5,edit:15};
const icon=`systems/${S}/icons/m.svg`;
const locks=new Set(),pending=new Set();
const kind=i=>i?.type==='power'&&i.system?.powerSet==='Telepathy'&&Object.hasOwn(kinds,i.name)?kinds[i.name]:null;
export const isLot37=i=>!!kind(i);
const owner=(a,u)=>!!a&&!!u&&(u.isGM||a.testUserPermission?.(u,'OWNER'));
const same=(a,b)=>!!a?.uuid&&a.uuid===b?.uuid;
const turn=()=>game.combat?.started?`${game.combat.id}:${game.combat.round}:${game.combat.turn}:${flag(game.combat,'timeOutPhase')?.remaining??''}`:null;
const tokenRef=t=>({uuid:t.actor.uuid,actorId:t.actor.id,sceneId:t.parent?.id,tokenId:t.id});
const exactToken=r=>game.scenes?.get?.(r?.sceneId)?.tokens?.get?.(r?.tokenId);
const speaker=(a,t)=>({actor:a.id,alias:a.name,...(same(t?.actor,a)?{scene:t.parent?.id,token:t.id}:{})});
const findPower=(a,id)=>{const i=a?.items?.get?.(id);if(i)return i;const p=findUsableAttachedPower(a,id);return p?{...p,actor:a}:null;};
const warn=e=>{console.warn('[D616] Lote 37',e);globalThis.ui?.notifications?.warn?.(e?.message??String(e));};
const lock=(keys,k)=>{if(locks.has(k))throw Error('Outra resolução em andamento.');locks.add(k);keys.push(k);};
const unlock=keys=>{for(const k of keys)locks.delete(k);};
const tnValid=v=>Number.isSafeInteger(v)&&v>0&&v<=999;
const users=()=>list(game.users);
const recipients=(a,author=null)=>[...new Set([...users().filter(u=>owner(a,u)).map(u=>u.id),game.users?.activeGM?.id,game.user?.id,author?.id].filter(Boolean))];
function activeLink(a,id=null){
  const matches=getConcentrationPowerEffects(a,{activeOnly:true}).filter(e=>live(e)&&flag(e,LINK)?.version===1&&flag(e,LINK)?.kind==='link');
  const fx=id?matches.find(e=>e.id===id):matches.length===1?matches[0]:null;
  if(!fx)return null;
  const data=flag(fx,LINK),item=findPower(a,flag(fx,'concentrationPower')?.itemId);
  return data?.target?.uuid&&same(data.source,a)&&item?.name==='Telepathic Link'&&item.system?.powerSet==='Telepathy'&&usable(item)?{fx,data}:null;
}
function validate(c,{paid=false}={}){
  const {r,scene,source,a,item,user}=c,k=kind(item),combat=game.combat,cb=source&&combatantFor(source);
  if(r?.version!==1||!k||r.kind!==k||!owner(a,user)||!usable(item)||!tossEligible(source)||
    !same(scene?.tokens?.get(source.id)?.actor,a)||r.turn!==turn())throw Error('Poder, origem ou turno indisponível.');
  if(actorTimeTagged(a,combat)||!phaseAllows(flag(combat,'timeOutPhase'),cb?.id)||
    ['unconscious','incapacitated','stunned','paralyzed'].some(id=>a.statuses?.has?.('mmrpg.'+id)))throw Error('Personagem impossibilitado de agir.');
  if(combat?.started&&(!cb||combat.combatant?.id!==cb.id))throw Error('Use a Ação Padrão no turno do personagem.');
  const pay=validateFocusSpend(a,paid?0:costs[k]);if(!pay.ok)throw Error(pay.reason);
  if(typeof r.linkId!=='string'||!r.linkId)throw Error('É necessário um Telepathic Link ativo com o alvo original.');
  const link=activeLink(a,r.linkId);
  if(!link||!same(link.data.target,r.target))throw Error('É necessário um Telepathic Link ativo com o alvo original.');
  return link;
}
function context(m){
  const r=flag(m,REQ37),scene=game.scenes?.get?.(r?.sceneId),source=scene?.tokens?.get?.(r?.sourceId),a=source?.actor,
    item=findPower(a,r?.itemId),user=m.author??m.user;
  if(!item||!owner(a,user)||m.speaker?.actor!==a.id||m.speaker?.scene!==scene.id||m.speaker?.token!==source.id)
    throw Error('Solicitação não autorizada.');
  return {r,scene,source,a,item,user};
}
function targetPlan(c,options={}){
  const link=validate(c,options),target=actorFor(link.data.target);
  if(!target||same(target,c.a)||target.type==='vehicle'||actorTimeTagged(target,game.combat)||isElementalDispersed(target))throw Error('Alvo do vínculo indisponível.');
  const key=normalizeConditionDefense('log',target),defense=Number(target.system?.abilities?.[key]?.defense);
  if(!tnValid(defense+1)||!Number.isSafeInteger(defense)||defense<1)throw Error('Defesa do alvo indisponível.');
  return {target,ref:link.data.target,link,key,defense,minimum: defense+1};
}
async function choose(c,link){
  return ask(c.item.name,`<p>Alvo do vínculo: <b>${esc(link.data.targetName??'Alvo conectado')}</b>. ${costs[c.r.kind]} Focus · Ação Padrão.</p>
    <p>${c.r.kind==='blip'?'Esquecimento de evento ocorrido na última hora, com lacuna de até uma hora.':'Alteração, apagamento ou implantação de memórias. O Mestre avalia a complexidade.'}</p>
    <p>Comunique a memória pretendida verbalmente ao Mestre. A alteração, se bem-sucedida, é permanente.</p>`,()=>true,'Solicitar ao Mestre');
}
export async function requestLot37(item,{select=choose,scene=globalThis.canvas?.scene,source=null}={}){
  const a=item?.actor,user=game.user;source??=weatherToken(a,scene);
  if(!isLot37(item)||!scene||!source||!same(source.actor,a)||!owner(a,user))throw Error('Selecione o token de seu personagem.');
  if(!user.isGM&&!game.users?.activeGM)throw Error('Um Mestre deve estar conectado.');
  if(pending.has(a.uuid))return false;
  pending.add(a.uuid);
  try{
    const link=activeLink(a);if(!link)throw Error('Ative Telepathic Link primeiro.');
    const r={version:1,kind:kind(item),itemId:item.id,sceneId:scene.id,sourceId:source.id,turn:turn(),linkId:link.fx.id,target:{...link.data.target}};
    const c={r,scene,source,a,item,user};validate(c);
    if(!await select(c,link))return false;validate(c);
    const rules=nativeRequestRules(item);
    return await ChatMessage.create({speaker:speaker(a,source),whisper:recipients(a,user),
      content:withNativeRequestRules(`<p><b>${esc(item.name)}</b> — alvo do vínculo: ${esc(link.data.targetName??'Alvo conectado')}. Aguardando o Mestre.</p>`,rules),
      flags:{[S]:{[REQ37]:r,nativeRequestPowerRules:rules}}});
  }finally{pending.delete(a.uuid);}
}
async function approve(c,p){
  const blip=c.r.kind==='blip';
  return ask(c.item.name+' — Mestre',`<p>${esc(c.a.name)} → ${esc(p.target.name)} · ${costs[c.r.kind]} Focus · Ação Padrão.</p>
    <p>Logic vs defesa de ${p.key.toUpperCase()} ${p.defense}. Empate favorece defesa.</p>
    ${blip?`<p>TN ${p.minimum}. Confirme que a lembrança ocorreu na última hora e que a lacuna não ultrapassa uma hora.</p>`:
      `<label>TN efetivo (mínimo ${p.minimum}) <input type="number" name="tn" min="${p.minimum}" max="999" step="1" value="${p.minimum}" required></label><p>Ajuste a dificuldade conforme a complexidade e integração da memória, respeitando a defesa.</p>`}
    <p>Valide o conteúdo comunicado verbalmente e as restrições narrativas. O efeito não exige Concentração adicional.</p>`,
    f=>({tn:blip?p.minimum:Number(f.tn.value)}),'Aprovar e testar');
}
export function recoveryModifiers(record){
  return record?.fantastic===true?[{source:'Manipulação de memória',reason:'Sucesso Fantástico original: Trouble ao questionar a memória',sign:-1}]:[];
}
async function logicRoll({a,source,item,target,tn,label,modifiers=[],whisper},dialog=ask){
  const itemMode=String(resolvePowerRoll(item)?.edgeMode??'').toLowerCase();
  const edges=resolveConditionEdges({actor:a,targetActors:target?[target]:[],ability:'log',action:'standard',attack:false,targeted:!!target,item,
    baseMode:itemMode==='edge'?1:itemMode==='trouble'?-1:0,additionalSources:modifiers});
  const dampened=!!item&&dampenedPower(item),tacticalM=!dampened&&!!tacticalOnceModifier(a).forcedMarvelEffect,
    ultimate=!dampened&&!tacticalM&&await maybeRequestUltimateFantastic(a);
  const Cls=CONFIG.Dice?.MarvelMultiverseRoll??Roll,roller=new Cls('{1d6,1dm,1d6}+@log.value',a.getRollData(),{
    edgeMode:edges.edgeMode,...(item?{nativeDampenedPower:dampened,nativeBoostedPower:boostedPower(item)}:{}),
    ...(ultimate?{forceMarvelM:true}:{}),...(tacticalM?{forceMarvelM:true,lockMarvelTrouble:true,tacticalCombatSupport:true}:{})});
  await roller.evaluate({});
  // Render first, then create exactly one private dice card. Do not let the
  // current global roll mode or the GM's unrelated marked targets leak it.
  const data={speaker:speaker(a,source),flavor:`${label} — Logic · TN ${tn}`,flags:{[S]:{powerCheck:true,skipPowerConditions:true,
    powerTargetNumber:tn,ability:'log',conditionEdges:edges,nativeLot37Check:true,
    ...(tacticalM?{tacticalCombatSupport:{applied:true,noMarvelTrouble:true}}:{})}}};
  if(!Array.isArray(whisper)||!whisper.length)throw Error('Destinatários privados indisponíveis.');
  const rendered=await roller.toMessage(data,{create:false,messageMode:'public'});
  const mf={...(rendered.flags??{}),[S]:{...rendered.flags?.[S],...data.flags[S],targets:[]}};
  const msg=await ChatMessage.create({...rendered,speaker:data.speaker,flags:mf,whisper:[...new Set(whisper)],blind:false});
  try{await consumeTacticalOnce(a,{marvelM:tacticalM,edge:true});}catch(e){warn(e);}
  try{await consumeCharmedLifeRoll(a,edges);}catch(e){warn(e);}
  const ok=await dialog('Confirmar resultado',`<p>TN ${tn}. Resultado inicial ${roller.total}.</p>
    <p>${edges.net===0?'Sem modificador líquido.':Math.abs(edges.net)+' '+(edges.net>0?'Edge':'Trouble')+' líquido(s).'} Aplique as rerrolagens na carta privada antes de confirmar.</p>`,()=>true,'Confirmar resultado');
  if(!ok)return null;
  const final=game.messages?.get?.(msg.id)??msg,roll=final?.rolls?.[0]??roller;
  return {...getMarvelOutcome(roll,tn,{message:final,targetActor:target}),total:Number(roll.total)};
}
function checkResult(r){if(!r||typeof r.success!=='boolean'||typeof r.fantastic!=='boolean'||!Number.isFinite(r.total))throw Error('Teste cancelado ou inválido.');}
async function finish(m,status,note,result){
  await m.update({content:withNativeRequestRules(note,flag(m,'nativeRequestPowerRules')),[`flags.${S}.${DONE37}`]:status,
    ...(result?{[`flags.${S}.${RESULT37}`]:result}:{})});
}
function recordOf(a,e){
  const d=flag(e,MEMORY37);
  return live(e)&&!e.transfer&&d?.version===1&&Object.hasOwn(names,d.kind)&&same(d.target,a)&&typeof d.messageId==='string'&&d.source?.uuid&&typeof d.sourceName==='string'&&typeof d.fantastic==='boolean'&&
    typeof d.recoveryAllowed==='boolean'&&tnValid(d.castingTN)&&Number.isSafeInteger(d.revision)&&d.revision>=0?d:null;
}
export async function resolveLot37(m,{confirm=approve,roll=logicRoll}={}){
  if(!primary()||flag(m,DONE37)||locks.has(m.id))return false;
  const keys=[];lock(keys,m.id);
  let c=null,p=null,fx=null,paid=false,reserved=false,committed=false,cb,tracker;
  try{
    c=context(m);const {r,a,item,source}=c,k=r.kind,stamp=JSON.stringify(r);
    p=targetPlan(c);lock(keys,a.uuid);lock(keys,p.target.uuid);
    const sig=JSON.stringify([p.ref,p.key,p.defense,p.link.fx.id,p.link.data.target]);
    const verify=(options={})=>{
      if(!primary()||JSON.stringify(flag(m,REQ37))!==stamp||![undefined,null,'processing'].includes(flag(m,DONE37)))throw Error('Solicitação mudou.');
      const fresh=context(m),fp=targetPlan(fresh,options);
      if(!same(fresh.a,a)||fresh.user?.id!==c.user?.id||fresh.item.id!==item.id||
        JSON.stringify([fp.ref,fp.key,fp.defense,fp.link.fx.id,fp.link.data.target])!==sig)throw Error('Vínculo, alvo ou defesa mudou.');
    };
    const approved=await confirm(c,p);
    if(!approved){await finish(m,'refused','<p>Solicitação cancelada pelo Mestre. Nenhum recurso gasto.</p>');return false;}
    const tn=Number(approved.tn);
    if(!tnValid(tn)||k==='blip'&&tn!==p.minimum||k==='edit'&&tn<p.minimum)throw Error('TN inválido para a defesa e complexidade.');
    verify();await m.setFlag(S,DONE37,'processing');
    cb=game.combat?.started?combatantFor(source):null;tracker=game.multiverseD616?.turnTracker;
    if(cb&&game.multiverseD616?.automationEnabled?.('turnActions')!==false){
      reserved=await tracker?.trackItemUse?.(item,'action',cb,null,{receipt:true});if(!reserved)throw Error('Ação Padrão indisponível.');
    }
    verify();
    const result=await roll({a,source,item,target:p.target,tn,label:item.name,whisper:recipients(a,c.user)});
    checkResult(result);verify();
    await a.update({'system.focus.value':focusAvailable(a)-costs[k]});paid=true;verify({paid:true});
    if(result.success){
      const data={version:1,kind:k,messageId:m.id,source:tokenRef(source),sourceName:String(a.name),target:p.ref,
        fantastic:result.fantastic,castingTN:tn,recoveryAllowed:false,revision:0};
      [fx]=await p.target.createEmbeddedDocuments('ActiveEffect',[{name:'Memória — registro narrativo',img:icon,disabled:false,transfer:false,
        showIcon:0,type:'base',changes:[],system:{changes:[]},duration:{},statuses:[],flags:{[S]:{[MEMORY37]:data}}}]);
      if(!fx)throw Error('Não foi possível registrar a alteração de memória.');
      verify({paid:true});
    }
    await finish(m,result.success?'success':'failed',`<p><b>${esc(item.name)}</b> — ${esc(a.name)} → ${esc(p.target.name)} · Logic TN ${tn} · resultado ${result.total}. ${costs[k]} Focus gastos.</p>
      <p>${result.success?(k==='blip'?'Memória esquecida.':'Memória alterada.')+' Efeito permanente, independente do vínculo. '+(result.fantastic?'Sucesso Fantástico: Trouble nas futuras tentativas de recuperação. ':'')+'Mestre: libere uma tentativa quando o alvo tiver uma boa razão para questionar a memória.':'Falha: nenhuma memória modificada.'}</p>`,
      fx?{version:1,target:p.ref,effectId:fx.id}:null);
    committed=true;return true;
  }catch(e){
    if(!committed&&c){
      if(fx&&p)await deleteLiveEffects(p.target,[fx.id]);
      if(paid)await c.a.update({'system.focus.value':Number(c.a.system.focus.value)+costs[c.r.kind]});
      if(reserved&&c.r.turn===turn())await tracker?.refundAction?.(cb,reserved);
      await finish(m,'canceled',`<p>Não aplicado: ${esc(e.message)}.</p>`);
    }
    warn(e);return false;
  }finally{unlock(keys);}
}
function recoveryState(a){
  if(!a||actorTimeTagged(a,game.combat)||isElementalDispersed(a))return 'Personagem impossibilitado de agir.';
  if(['unconscious','incapacitated','stunned','paralyzed'].some(id=>a.statuses?.has?.('mmrpg.'+id)))return 'Personagem impossibilitado de agir.';
  const phase=flag(game.combat,'timeOutPhase');
  if(phase){
    const cb=list(game.combat?.combatants).find(c=>same(c.actor??c.token?.actor,a));
    if(!phaseAllows(phase,cb?.id))return 'Time-Out: personagem congelado.';
  }
  return null;
}
const canRecover=(a,e,u)=>owner(a,u)&&!!recordOf(a,e)&&(u.isGM||recordOf(a,e).recoveryAllowed===true);
export function listMemoryRecoveryShortcuts(a,user=globalThis.game?.user){
  if(!owner(a,user))return [];
  const effects=list(a.effects).filter(e=>canRecover(a,e,user));
  return effects.map((e,i)=>{
    const d=recordOf(a,e);
    return {id:e.id,name:(user.isGM?names[d.kind]:'Questionar memória')+(effects.length>1?` (${i+1})`:''),released:d.recoveryAllowed===true,
      ...(user.isGM?{detail:`Origem: ${d.sourceName} · ${d.fantastic?'Fantástico original · Trouble · ':''}Registro ${e.id}`}:{}),
      reason:!user.isGM&&!game.users?.activeGM?'Um Mestre deve estar conectado.':recoveryState(a)};
  });
}
export async function releaseMemoryRecovery(a,id,allow=true){
  if(!primary()||locks.has(a?.uuid))return false;
  const fx=a?.effects?.get?.(id),d=recordOf(a,fx);
  if(!d||typeof allow!=='boolean'||d.recoveryAllowed===allow)return false;
  const keys=[];lock(keys,a.uuid);
  try{
    await fx.setFlag(S,MEMORY37,{...d,recoveryAllowed:allow,revision:(Number(d.revision)||0)+1});
    // The target receives only a generic opportunity to question a memory.
    if(allow)try{await ChatMessage.create({speaker:speaker(a,exactToken(d.target)),whisper:recipients(a),
      content:'<p><b>Questionar memória</b> — o Mestre liberou uma tentativa. Use o atalho M do personagem.</p>'});}catch(e){warn(e);}
    return true;
  }finally{unlock(keys);}
}
function pendingRequest(a,e,d){
  return list(game.messages).some(m=>{
    const q=flag(m,REC37);
    return q?.version===1&&q.effectId===e.id&&q.revision===d.revision&&same(q.target,a)&&m.speaker?.actor===a.id&&
      owner(a,m.author??m.user)&&[undefined,null,'processing'].includes(flag(m,REC_DONE37));
  });
}
export async function requestMemoryRecovery(a,id){
  const fx=a?.effects?.get?.(id),d=recordOf(a,fx),user=game.user;
  if(!canRecover(a,fx,user))throw Error('Recuperação indisponível. Aguarde a autorização do Mestre.');
  if(!user.isGM&&!game.users?.activeGM)throw Error('Um Mestre deve estar conectado.');
  const reason=recoveryState(a);if(reason)throw Error(reason);
  const key=a.uuid+':'+id;
  if(pending.has(key)||pendingRequest(a,fx,d))throw Error('Já existe uma tentativa aguardando o Mestre.');
  pending.add(key);
  try{return await ChatMessage.create({speaker:speaker(a,exactToken(d.target)),whisper:recipients(a,user),
    content:'<p><b>Questionar memória</b> — aguardando o Mestre confirmar o motivo e a dificuldade.</p>',
    flags:{[S]:{[REC37]:{version:1,target:d.target,effectId:id,revision:d.revision}}}});}
  finally{pending.delete(key);}
}
function recoveryContext(m){
  const q=flag(m,REC37),a=actorFor(q?.target),fx=a?.effects?.get?.(q?.effectId),d=recordOf(a,fx),user=m.author??m.user;
  if(q?.version!==1||!d||!canRecover(a,fx,user)||q.revision!==d.revision||m.speaker?.actor!==a.id)
    throw Error('Tentativa, memória ou solicitante inválido.');
  const reason=recoveryState(a);if(reason)throw Error(reason);
  return {q,a,fx,d,user};
}
async function approveRecovery(s){
  return ask('Questionar memória — Mestre',`<p>${esc(s.a.name)} · ${names[s.d.kind]} · registro original com TN ${s.d.castingTN}.</p>
    <p>Confirme uma boa razão para duvidar da memória. Defina o TN deste teste de Logic (não é automaticamente a defesa do telepata ou o resultado original).</p>
    <label>TN da recuperação <input type="number" name="tn" min="1" max="999" step="1" required placeholder="Mestre define"></label>
    <p>${s.d.fantastic?'Trouble pelo Sucesso Fantástico original. ':''}Sem custo de Ação, Reação ou Focus. Em caso de falha, libere outra tentativa só quando houver nova razão narrativa.</p>`,
    f=>({tn:Number(f.tn.value)}),'Aprovar e testar');
}
async function finishRecovery(m,status,note){
  await m.update({content:`<p><b>Questionar memória</b> — ${note}</p>`,[`flags.${S}.${REC_DONE37}`]:status});
}
export async function resolveMemoryRecovery(m,{confirm=approveRecovery,roll=logicRoll}={}){
  if(!primary()||flag(m,REC_DONE37)||locks.has(m.id))return false;
  const keys=[];lock(keys,m.id);let committed=false;
  try{
    const s=recoveryContext(m),{a,fx,d,q}=s;lock(keys,a.uuid);
    const stamp=JSON.stringify(q),ds=JSON.stringify(d);
    const verify=()=>{
      if(!primary()||JSON.stringify(flag(m,REC37))!==stamp||![undefined,null,'processing'].includes(flag(m,REC_DONE37)))throw Error('Solicitação mudou.');
      const fresh=recoveryContext(m);
      if(!same(fresh.a,a)||fresh.fx.id!==fx.id||fresh.user?.id!==s.user?.id||JSON.stringify(fresh.d)!==ds)throw Error('A memória ou a autorização mudou.');
    };
    const approved=await confirm(s);
    if(!approved){await finishRecovery(m,'refused','Solicitação cancelada pelo Mestre.');return false;}
    const tn=Number(approved.tn);if(!tnValid(tn))throw Error('Defina um TN válido para a recuperação.');
    verify();await m.setFlag(S,REC_DONE37,'processing');
    const result=await roll({a,source:exactToken(d.target),tn,label:'Questionar memória',modifiers:recoveryModifiers(d),whisper:recipients(a,s.user)});
    checkResult(result);verify();
    if(result.success){
      if(!await deleteLiveEffects(a,[fx.id]))throw Error('A memória já foi recuperada.');
    }else await fx.setFlag(S,MEMORY37,{...d,recoveryAllowed:false,revision:(Number(d.revision)||0)+1});
    committed=true;
    const recovered=d.kind==='edit'?'As memórias original e alterada são lembradas.':'A memória original foi recuperada.';
    await finishRecovery(m,result.success?'success':'failed',`Logic TN ${tn} · resultado ${result.total}. ${result.success?recovered+(result.fantastic?' Sucesso Fantástico: identifica com certeza quem fez isso — '+esc(d.sourceName)+'.':''):'A memória continua modificada. O Mestre pode liberar nova tentativa quando houver uma boa razão narrativa.'}`);
    return true;
  }catch(e){
    if(!committed)await finishRecovery(m,'canceled',`Não aplicado: ${esc(e.message)}.`);
    warn(e);return false;
  }finally{unlock(keys);}
}
async function requestAndResolve(a,id,options={}){
  const m=await requestMemoryRecovery(a,id);
  if(m&&primary())await resolveMemoryRecovery(m,options);
  return m;
}
export async function useMemoryRecoveryShortcut(a,id,{chooseGM=null,...options}={}){
  const entry=listMemoryRecoveryShortcuts(a).find(x=>x.id===id);
  if(!entry)throw Error('Recuperação indisponível.');if(entry.reason)throw Error(entry.reason);
  // A GM can also release a permanent record from the HUD if its old chat
  // card was removed. The owner sees no shortcut before authorization.
  if(primary()&&!entry.released){
    const choice=await (chooseGM??(()=>chooseD616Dialog({title:'Questionar memória — Mestre',content:'<p>Há uma boa razão narrativa para questionar esta memória?</p>',
      defaultAction:'test',buttons:[{action:'test',label:'Testar agora',value:'test'},{action:'release',label:'Liberar tentativa ao jogador',value:'release'},{action:'cancel',label:'Cancelar',value:null}]})))();
    if(choice==='release')return releaseMemoryRecovery(a,id,true);
    if(choice!=='test')return false;
  }
  return requestAndResolve(a,id,options);
}
function resultRecord(m){
  const r=flag(m,RESULT37),a=actorFor(r?.target),fx=a?.effects?.get?.(r?.effectId),d=recordOf(a,fx);
  return d?.messageId===m.id?{a,fx,d}:null;
}
function button(parent,label,fn){
  const b=document.createElement('button');b.type='button';b.className='m616-lot37 m616-gm-confirm';b.textContent=label;parent.append(b);
  b.addEventListener('click',async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}catch(e){warn(e);}finally{b.disabled=false;}});
}
export function registerLot37Hooks(hooks=globalThis.Hooks){
  hooks.on('renderChatMessageHTML',(m,html)=>{
    if(!primary()||(!flag(m,REQ37)&&!flag(m,REC37)))return;
    const p=html?.querySelector?.('.message-content');if(!p||p.querySelector('.m616-lot37'))return;
    if(flag(m,REC37)){
      if(!flag(m,REC_DONE37)){
        button(p,'Aprovar recuperação (Mestre)',()=>resolveMemoryRecovery(m));
        button(p,'Recusar (Mestre)',async()=>{if(primary()&&!flag(m,REC_DONE37)&&!locks.has(m.id))await finishRecovery(m,'refused','Solicitação recusada pelo Mestre.');});
      }return;
    }
    if(!flag(m,DONE37)){
      button(p,'Aprovar (Mestre)',()=>resolveLot37(m));
      button(p,'Recusar (Mestre)',async()=>{if(primary()&&!flag(m,DONE37)&&!locks.has(m.id)){context(m);await finish(m,'refused','<p>Solicitação recusada. Nenhum recurso gasto.</p>');}});
    }else if(flag(m,DONE37)==='success'){
      const s=resultRecord(m);if(!s)return;
      // Fixed semantics even if the old chat card has not rerendered.
      button(p,'Liberar tentativa (Mestre)',()=>{const cur=resultRecord(m);return cur?releaseMemoryRecovery(cur.a,cur.fx.id,true):false;});
      button(p,'Retirar autorização (Mestre)',()=>{const cur=resultRecord(m);return cur?releaseMemoryRecovery(cur.a,cur.fx.id,false):false;});
      button(p,'Testar recuperação (Mestre)',()=>{const cur=resultRecord(m);return cur?requestAndResolve(cur.a,cur.fx.id):false;});
    }
  });
}
