/** Lote 36 — emotional influence. Separate controller; the active GM owns all writes. */
import {S,list,flag,primary,combatantFor,nameOf,escapeHtml as esc} from './lot32-state.mjs';
import {usable,tossEligible,live} from './lot33-rules.mjs';
import {weatherToken} from './lot29-weather-rules.mjs';
import {centerOf,spaces} from './lot32-objects.mjs';
import {teleportPickPoint} from './native-priority-lot23.mjs';
import {captureCanvasCircle} from './elemental-draw-pointer.mjs';
import {ask} from './lot32-dialogs.mjs';
import {actorFor} from './native-priority-lot35.mjs';
import {actorTimeTagged,phaseAllows} from './temporal-powers.mjs';
import {validateFocusSpend,focusAvailable} from './focus-cost.mjs';
import {getActorRank,getConcentrationLevel,getConcentrationPowerEffects,handleConcentrationOnUse} from './concentration.js';
import {resolveConditionEdges} from './condition-edge.mjs';
import {consumeCharmedLifeRoll} from './native-power-charmed-life.mjs';
import {tacticalOnceModifier,consumeTacticalOnce} from './native-power-tactical-once.mjs';
import {maybeRequestUltimateFantastic} from './secret-wars-rules.mjs';
import {resolvePowerRoll} from './power-rolls.mjs';
import {playPowerVfx} from './power-vfx.mjs';
import {getMarvelOutcome,normalizeConditionDefense} from './power-conditions.mjs';
import {nativeRequestRules,withNativeRequestRules} from './native-request-chat-rules.mjs';
import {findUsableAttachedPower} from './item-attached-powers.mjs';
import {deleteLiveEffects} from './effect-write-queue.mjs';
import {dampenedPower,dampenFactor,boostedPower} from './power-control-rules.mjs';

export const REQ36='nativeLot36Request',DONE36='nativeLot36Resolved',RESULT36='nativeLot36Result';
export const SOURCE36='nativeLot36Source',TARGET36='nativeLot36Target',IMMUNE36='nativeLot36Immunity';
export const RESIST36='nativeLot36ResistanceRequest',RESIST_DONE36='nativeLot36ResistanceResolved';
const kinds=Object.freeze({'Sway Emotion':'sway','Control Emotion':'control','Control Group Emotion':'group'});
const names={sway:'Sway Emotion',control:'Control Emotion',group:'Control Group Emotion'};
const costs={sway:0,control:5,group:15};
const icon=`systems/${S}/icons/m.svg`;
const locks=new Set(),pending=new Set();
let nextImmunityAt=Infinity;
const turn=()=>game.combat?.started?`${game.combat.id}:${game.combat.round}:${game.combat.turn}:${flag(game.combat,'timeOutPhase')?.remaining??''}`:null;
const now=()=>Number(game.time?.worldTime??0);
const owns=(a,u)=>!!a&&!!u&&(u.isGM||a.testUserPermission?.(u,'OWNER'));
const visible=(t,u)=>!t.hidden||u?.isGM;
const canSelect=(t,u)=>tossEligible(t)&&visible(t,u)&&(u?.isGM||u?.id!==game.user?.id||t.object?.visible!==false&&t.object?.isVisible!==false);
const ref=t=>({uuid:t.actor.uuid,actorId:t.actor.id,sceneId:t.parent?.id,tokenId:t.id});
const same=(a,b)=>a?.uuid&&a.uuid===b?.uuid;
const exactToken=r=>game.scenes?.get?.(r?.sceneId)?.tokens?.get?.(r?.tokenId);
const exists=r=>same(exactToken(r)?.actor,r);
const findPower=(a,id)=>{const item=a?.items?.get?.(id);if(item)return item;const entry=findUsableAttachedPower(a,id);return entry?{...entry,actor:a}:null;};
const kind=i=>i?.type==='power'&&i.system?.powerSet==='Telepathy'&&Object.hasOwn(kinds,i.name)?kinds[i.name]:null;
export const isLot36=i=>!!kind(i);
const warn=e=>{console.warn('[D616] Lote 36',e);globalThis.ui?.notifications?.warn?.(e?.message??String(e));};
const lock=(keys,key)=>{if(locks.has(key))throw Error('Outra resolução em andamento.');locks.add(key);keys.push(key);};
const unlock=keys=>{for(const key of keys)locks.delete(key);};
const active=e=>live(e)&&!e.transfer;
const allActors=()=>[...new Map([...list(game.actors),...list(game.scenes).flatMap(s=>list(s.tokens).map(t=>t.actor))].filter(a=>a?.uuid).map(a=>[a.uuid,a])).values()];
const activeConc=(a,item)=>getConcentrationPowerEffects(a,{activeOnly:true}).find(e=>active(e)&&flag(e,'concentrationPower')?.itemId===item.id);
export function emotionImmunity(a,time=now()){
  return list(a?.effects).find(e=>active(e)&&flag(e,IMMUNE36)?.version===1&&Number(flag(e,IMMUNE36).until)>time)??null;
}
function validPoint(scene,p){
  const b=scene.dimensions?.sceneRect;
  return !!p&&[p.x,p.y,p.elevation].every(Number.isFinite)&&(!b||p.x>=b.x&&p.y>=b.y&&p.x<b.x+b.width&&p.y<b.y+b.height);
}
function validate(c,{paid=false,concentrating=false}={}){
  const {r,scene,source,a,item,user}=c,k=kind(item),combat=game.combat,cb=source&&combatantFor(source);
  if(r?.version!==1||!k||k!==r.kind||!owns(a,user)||!tossEligible(source)||!usable(item)||
    !same(scene?.tokens?.get(source.id)?.actor,a)||r.turn!==turn())throw Error('Poder, origem ou turno indisponível.');
  if(actorTimeTagged(a,combat)||!phaseAllows(flag(combat,'timeOutPhase'),cb?.id)||
    ['unconscious','incapacitated','stunned','paralyzed'].some(x=>a.statuses?.has?.('mmrpg.'+x)))throw Error('Personagem impossibilitado de agir.');
  if(combat?.started&&(!cb||combat.combatant?.id!==cb.id))throw Error('Use a Ação Padrão no turno do personagem.');
  const pay=validateFocusSpend(a,paid?0:costs[k]);if(!pay.ok)throw Error(pay.reason);
  if(game.multiverseD616?.automationEnabled?.('concentration')===false)throw Error('Ative a automação de Concentração.');
  if(!concentrating&&getConcentrationPowerEffects(a).some(e=>flag(e,'concentrationPower')?.itemId===item.id))
    throw Error('Encerre a concentração anterior deste poder antes de usá-lo novamente.');
  if(!concentrating&&getConcentrationLevel(a)>=Math.min(getActorRank(a),6))throw Error('Limite de Concentração atingido. Encerre um poder primeiro.');
}
function context(m){
  const r=flag(m,REQ36),scene=game.scenes?.get?.(r?.sceneId),source=scene?.tokens?.get?.(r?.sourceId),
    a=source?.actor,item=findPower(a,r?.itemId),user=m.author??m.user;
  if(!item||!owns(a,user)||m.speaker?.actor!==a.id||m.speaker?.scene!==scene.id||m.speaker?.token!==source.id)
    throw Error('Solicitação não autorizada.');
  return {r,scene,source,a,item,user};
}
function defense(a){
  const key=normalizeConditionDefense('ego',a),value=Number(a.system?.abilities?.[key]?.defense);
  if(!Number.isSafeInteger(value)||value<1)throw Error('Defesa indisponível.');
  return {key,tn:value+1};
}
function candidates(c,point){
  const {r,scene,source,a,item,user}=c,maximum=10*dampenFactor(item),origin=r.kind==='group'?point:centerOf(scene,source);
  if(!validPoint(scene,origin)||!Number.isFinite(maximum)||maximum<=0)throw Error('Ponto ou alcance inválido.');
  return list(scene.tokens).filter(t=>canSelect(t,user)&&!same(t.actor,a)&&
    spaces(scene,origin,centerOf(scene,t))<=maximum+1e-6);
}
export function plan36(c,{resolveDefenses=true}={}){
  const {r,scene}=c,group=r.kind==='group';
  if(group&&!validPoint(scene,r.point))throw Error('Escolha um ponto válido dentro da cena.');
  if(!Array.isArray(r.targetIds)||!r.targetIds.length||!group&&r.targetIds.length!==1||
    new Set(r.targetIds).size!==r.targetIds.length)throw Error('Selecione os alvos sem repetições.');
  const allowed=new Map(candidates(c,r.point).map(t=>[t.id,t])),seen=new Set();
  return r.targetIds.map(id=>{
    const t=allowed.get(id);if(!t||seen.has(t.actor.uuid))throw Error('Alvo indisponível, repetido ou fora do alcance.');
    seen.add(t.actor.uuid);
    if(!resolveDefenses)return {t,a:t.actor,ref:ref(t)};
    const immune=!!emotionImmunity(t.actor);
    return {t,a:t.actor,ref:ref(t),immune,...(immune?{}:defense(t.actor))};
  });
}
async function pickPoint(c,elevation){
  const app=globalThis.canvas?.app,view=app?.canvas??app?.view,stage=globalThis.canvas?.stage;
  if(canvas?.scene?.id!==c.scene.id||!view||!stage)throw Error('Abra a cena do personagem para escolher o centro.');
  ui.notifications?.info?.('Control Group Emotion: clique no espaço de origem da área. Esc cancela.');
  const p=await new Promise(resolve=>captureCanvasCircle({view,renderer:app.renderer,stage,doc:document,win:window,hooks:Hooks,onFinish:resolve,onCancel:()=>resolve(null)}));
  return teleportPickPoint(c.scene,p,elevation);
}
async function choose(c){
  const group=c.r.kind==='group',maximum=10*dampenFactor(c.item);
  let point=null;
  if(group){
    const selection=await ask(c.item.name,`<p>Ação Padrão · 15 Focus · Concentração · raio de ${maximum} espaços.</p><p>Escolha um espaço visível. Depois selecione somente os personagens que deseja influenciar.</p>
      <label>Elevação do centro <input type="number" name="elevation" value="${Number(c.source.elevation??0)}" step="any"></label>`,f=>({elevation:Number(f.elevation.value)}),'Escolher centro');
    if(!selection)return null;
    point=await pickPoint(c,selection.elevation);if(!point)return null;
  }
  const options=candidates(c,point),marked=new Set(list(game.user?.targets).map(t=>t.document?.id??t.id));
  if(!options.length)throw Error('Nenhum alvo disponível dentro do alcance.');
  const selection=await ask(c.item.name,`<p>Ação Padrão · ${costs[c.r.kind]} Focus · Concentração.</p>
    <label>Alvo${group?'s (Ctrl para selecionar vários)':''} <select name="targets" ${group?'multiple size="6" style="width:100%;height:auto"':''}>${options.map(t=>`<option value="${esc(t.id)}"${marked.has(t.id)?' selected':''}>${esc(nameOf(t))}</option>`).join('')}</select></label>
    <p>Comunique a emoção pretendida verbalmente ao Mestre.</p>`,f=>({targetIds:Array.from(f.targets.selectedOptions??[],x=>x.value),point}),'Solicitar ao Mestre');
  return selection;
}
export async function requestLot36(item,{select=choose,scene=globalThis.canvas?.scene,source=null}={}){
  const a=item?.actor,user=game.user;source??=weatherToken(a,scene);
  if(!isLot36(item)||!scene||!source||!same(source.actor,a)||!owns(a,user))throw Error('Selecione o token de seu personagem.');
  if(!user.isGM&&!game.users?.activeGM)throw Error('Um Mestre deve estar conectado.');
  if(pending.has(a.uuid))return false;pending.add(a.uuid);
  try{
    const r={version:1,kind:kind(item),sceneId:scene.id,sourceId:source.id,itemId:item.id,turn:turn()};
    const c={r,scene,source,a,item,user};validate(c);
    const s=await select(c);if(!s)return false;
    r.targetIds=s.targetIds;if(r.kind==='group')r.point=s.point;
    validate(c);const targets=plan36(c,{resolveDefenses:false}),rules=nativeRequestRules(item);
    return ChatMessage.create({speaker:{actor:a.id,scene:scene.id,token:source.id,alias:a.name},
      content:withNativeRequestRules(`<p><b>${esc(item.name)}</b> — ${targets.map(p=>esc(nameOf(p.t))).join(', ')} · aguardando o Mestre.</p>`,rules),
      flags:{[S]:{[REQ36]:r,nativeRequestPowerRules:rules}}});
  }finally{pending.delete(a.uuid);}
}
async function approve(c,plans){
  return ask(c.item.name+' — Mestre',`<p>${esc(c.a.name)} · Ação Padrão · ${costs[c.r.kind]} Focus.</p>
    <ul>${plans.map(p=>`<li>${esc(nameOf(p.t))}: ${p.immune?'Imune à influência emocional':`TN ${p.tn} (${p.key.toUpperCase()})`}</li>`).join('')}</ul>
    ${c.r.kind==='group'?'<p>Confirme a linha de visão do ponto escolhido e os alvos selecionados. Um único teste de Ego para todos os alvos não imunes.</p>':'<p>Confirme a linha de visão e a emoção pretendida.</p>'}
    <p>${c.r.kind==='sway'?'Somente emoções suaves, coerentes com uma inclinação existente.':'Emoções intensas; no Fantástico, a ação imediata é orientada pelo Mestre. Resistência somente se a ação puder ser repreensível para o alvo.'}</p>
    <p>Valide outras imunidades e restrições narrativas. Nenhuma ação do alvo é executada automaticamente.</p>`,()=>true,'Aprovar e testar');
}
async function egoRoll({a,source,item,plans,label},dialog=ask){
  const itemMode=String(resolvePowerRoll(item)?.edgeMode||item?.system?.attackEdgeMode||'').toLowerCase();
  const edges=resolveConditionEdges({actor:a,targetActors:plans.map(x=>x.a),ability:'ego',action:'standard',attack:false,targeted:plans.length===1,item,
    baseMode:itemMode==='edge'?1:itemMode==='trouble'?-1:0});
  const dampened=!!item&&dampenedPower(item),tacticalM=!dampened&&!!tacticalOnceModifier(a).forcedMarvelEffect;
  const ultimate=!dampened&&!tacticalM&&await maybeRequestUltimateFantastic(a);
  const Cls=CONFIG.Dice?.MarvelMultiverseRoll??Roll,roller=new Cls('{1d6,1dm,1d6}+@ego.value',a.getRollData(),{
    edgeMode:edges.edgeMode,...(item?{nativeDampenedPower:dampened,nativeBoostedPower:boostedPower(item)}:{}),
    ...(ultimate?{forceMarvelM:true}:{}),...(tacticalM?{forceMarvelM:true,lockMarvelTrouble:true,tacticalCombatSupport:true}:{})});
  await roller.evaluate({});
  const msg=await roller.toMessage({speaker:source?{scene:source.parent?.id,token:source.id,actor:a.id,alias:a.name}:{actor:a.id,alias:a.name},
    flavor:`${label} — Ego${plans.length===1?' · TN '+plans[0].tn:' · teste único, defesas individuais'}`,flags:{[S]:{powerCheck:true,skipPowerConditions:true,
      ...(plans.length===1?{powerTargetNumber:plans[0].tn}:{}),ability:'ego',conditionEdges:edges,nativeLot36Check:true,
      ...(tacticalM?{tacticalCombatSupport:{applied:true,noMarvelTrouble:true}}:{})}}});
  // As in the ordinary roller, consume one-shot roll benefits only once a
  // real dice card exists. No generic attack/damage automation is invoked.
  try{await consumeTacticalOnce(a,{marvelM:tacticalM,edge:true});}catch(e){warn(e);}
  try{await consumeCharmedLifeRoll(a,edges);}catch(e){warn(e);}
  const ok=await dialog('Confirmar resultado',`<p>${plans.map(p=>esc(p.a.name)+' · TN '+p.tn).join(' / ')}. Resultado inicial ${roller.total}.</p>
    <p>${edges.net===0?'Sem modificador líquido.':Math.abs(edges.net)+' '+(edges.net>0?'Edge':'Trouble')+' líquido(s).'} Confira as rerrolagens no card antes de confirmar. ${plans.length>1?'O mesmo dado final será aplicado individualmente. Mestre: valide modificadores específicos dos alvos.':''}</p>`,()=>true,'Confirmar resultado');
  if(!ok)return null;
  const final=game.messages?.get?.(msg.id)??msg,roll=final?.rolls?.[0]??roller;
  if(!Number.isFinite(Number(roll.total)))throw Error('Resultado inválido.');
  return {total:Number(roll.total),outcomes:plans.map(p=>({...getMarvelOutcome(roll,p.tn,{message:final,targetActor:p.a}),uuid:p.a.uuid}))};
}
function checkResult(result,plans){
  if(!result||!Number.isFinite(result.total)||!Array.isArray(result.outcomes)||result.outcomes.length!==plans.length||
    plans.some((p,i)=>result.outcomes[i]?.uuid!==p.a.uuid||typeof result.outcomes[i].success!=='boolean'||typeof result.outcomes[i].fantastic!=='boolean'))
    throw Error('Teste cancelado ou inválido.');
}
function fxData(name,key,data,{status,showIcon=2}={}){
  return {name,img:icon,disabled:false,transfer:false,showIcon,type:'base',changes:[],system:{changes:[]},duration:{},
    statuses:status?[status]:[],flags:{...(status?{core:{statusId:status}}:{}),[S]:{[key]:data}}};
}
function sourceState(data){
  const a=actorFor(data?.source),fx=a?.effects?.get?.(data?.sourceEffectId),state=flag(fx,SOURCE36);
  return data?.version===1&&active(fx)&&exists(data.source)&&state?.version===1&&state.messageId===data.messageId&&
    state.kind===data.kind&&Array.isArray(state.entries)&&getConcentrationPowerEffects(a,{activeOnly:true}).some(e=>e.id===fx.id)?{a,fx,state}:null;
}
function targetEffect(entry,state,sourceEffectId){
  const a=actorFor(entry.ref),fx=a?.effects?.get?.(entry.effectId),data=flag(fx,TARGET36);
  return active(fx)&&exists(entry.ref)&&data?.version===1&&data.messageId===state.messageId&&data.kind===state.kind&&
    data.sourceEffectId===sourceEffectId&&same(data.source,state.source)&&same(data.target,entry.ref)?{a,fx,data}:null;
}
function liveTarget(a,fx){
  const data=flag(fx,TARGET36),s=sourceState(data);
  if(!active(fx)||!s||!same(data.target,a)||!exists(data.target)||!s.state.entries.some(e=>same(e.ref,a)&&e.effectId===fx.id))return null;
  return {...s,target:a,targetFx:fx,data};
}
async function finish(m,status,text,result){
  await m.update({content:withNativeRequestRules(text,flag(m,'nativeRequestPowerRules')),
    [`flags.${S}.${DONE36}`]:status,...(result?{[`flags.${S}.${RESULT36}`]:result}:{})});
}
function summary(p,o,k){
  if(p.immune)return 'Imune à influência emocional.';
  if(!o.success)return 'Falha — nenhuma influência.';
  if(k==='sway')return o.fantastic?'Sucesso Fantástico — o alvo não percebe a influência (interpretação narrativa).':'Sucesso — emoção suave, de acordo com uma inclinação existente.';
  return o.fantastic?'Sucesso Fantástico — agir imediatamente conforme a emoção, sob orientação do Mestre; se repreensível, pode resistir.':'Sucesso — emoção intensa, sob orientação do Mestre; se puder induzir ato repreensível, pode resistir.';
}
export async function resolveLot36(m,{confirm=approve,roll=egoRoll,concentrate=handleConcentrationOnUse}={}){
  if(!primary()||flag(m,DONE36)||locks.has(m.id))return false;
  const keys=[];let reserved=false,paid=false,fx=null,created=[],c=null,committed=false,tracker,cb;
  lock(keys,m.id);
  try{
    c=context(m);const {r,a,item,source}=c,k=r.kind,stamp=JSON.stringify(r);
    validate(c);const plans=plan36(c),sig=JSON.stringify(plans.map(p=>[p.ref,p.tn,p.key,p.immune]));
    lock(keys,a.uuid);for(const p of plans)lock(keys,p.a.uuid);
    if(!await confirm(c,plans)){await finish(m,'refused','<p>Solicitação cancelada pelo Mestre. Nenhum recurso gasto.</p>');return false;}
    const verify=(options={})=>{
      if(!primary()||JSON.stringify(flag(m,REQ36))!==stamp||![undefined,null,'processing'].includes(flag(m,DONE36)))throw Error('Solicitação mudou.');
      const fresh=context(m);validate(fresh,options);
      if(!same(fresh.a,a)||fresh.item.id!==item.id||JSON.stringify(plan36(fresh).map(p=>[p.ref,p.tn,p.key,p.immune]))!==sig)
        throw Error('Alvo, defesa, alcance ou imunidade mudou. Solicite novamente.');
    };
    verify();
    const eligible=plans.filter(p=>!p.immune);
    if(!eligible.length){await finish(m,'immune','<p>Todos os alvos estão imunes. Nenhum recurso gasto.</p>');return true;}
    cb=combatantFor(source);tracker=game.multiverseD616?.turnTracker;
    await m.setFlag(S,DONE36,'processing');
    if(cb&&game.multiverseD616?.automationEnabled?.('turnActions')!==false){
      reserved=await tracker?.trackItemUse?.(item,'action',cb,null,{receipt:true});if(!reserved)throw Error('Ação Padrão indisponível.');
    }
    verify();
    const result=await roll({a,source,item,plans:eligible,label:item.name});
    checkResult(result,eligible);verify();
    if(costs[k]){await a.update({'system.focus.value':focusAvailable(a)-costs[k]});paid=true;verify({paid:true});}
    const outcomes=new Map(result.outcomes.map(o=>[o.uuid,o])),hits=eligible.filter(p=>outcomes.get(p.a.uuid).success);
    if(hits.length){
      if(!await concentrate(a,item))throw Error('Não foi possível criar a concentração.');
      fx=activeConc(a,item);if(!fx)throw Error('Concentração não encontrada.');
      verify({paid:true,concentrating:true});
      const state={version:1,kind:k,messageId:m.id,source:ref(source),entries:[]};
      for(const p of hits){
        verify({paid:true,concentrating:true});
        if(!active(a.effects?.get?.(fx.id)))throw Error('Concentração interrompida.');
        const o=outcomes.get(p.a.uuid),data={version:1,kind:k,messageId:m.id,source:state.source,target:p.ref,
          sourceEffectId:fx.id,fantastic:o.fantastic};
        const [effect]=await p.a.createEmbeddedDocuments('ActiveEffect',[fxData(k==='sway'?'Influência emocional (Sway Emotion)':`Controle emocional (${names[k]})`,TARGET36,data,
          {status:'mmrpg.emotion-'+k,showIcon:k==='sway'&&o.fantastic?0:2})]);
        if(!effect)throw Error('Não foi possível aplicar a influência.');
        created.push({a:p.a,fx:effect});state.entries.push({ref:p.ref,effectId:effect.id});
      }
      verify({paid:true,concentrating:true});
      if(!active(a.effects?.get?.(fx.id)))throw Error('Concentração interrompida.');
      await fx.setFlag(S,SOURCE36,state);
      await fx.update({[`flags.${S}.concentrationPower.description`]:`Alvos: ${hits.map(p=>p.a.name).join(', ')}. ${item.system?.description??''}`});
    }
    const lines=plans.map(p=>`<li><b>${esc(p.a.name)}</b>${p.immune?'':` · TN ${p.tn}`}: ${summary(p,outcomes.get(p.a.uuid),k)}</li>`).join('');
    await finish(m,hits.length?'success':'failed',`<p><b>${esc(item.name)}</b> — Ego ${result.total} · ${costs[k]} Focus gastos.</p><ul>${lines}</ul>${hits.length?'<p>Influência mantida enquanto durar a concentração.</p>':''}`,
      hits.length?{version:1,kind:k,source:ref(source),effectId:fx.id,entries:created.map((x,i)=>({ref:hits[i].ref,effectId:x.fx.id}))}:null);
    committed=true;
    if(source.object&&globalThis.canvas?.scene?.id===c.scene.id)void playPowerVfx(item,{token:source.object,targets:eligible.map(p=>p.t.object).filter(Boolean)}).catch(warn);
    return true;
  }catch(e){
    if(!committed&&c){
      for(const x of created)await deleteLiveEffects(x.a,[x.fx.id]);
      if(fx)await deleteLiveEffects(c.a,[fx.id]);
      if(paid)await c.a.update({'system.focus.value':Number(c.a.system.focus.value)+costs[c.r.kind]});
      if(reserved&&c.r.turn===turn())await tracker?.refundAction?.(cb,reserved);
      await finish(m,'canceled',`<p>Não aplicado: ${esc(e.message)}.</p>`);
    }
    warn(e);return false;
  }finally{unlock(keys);}
}
// Exact effect IDs make one resistance independent of all other influences.
async function reconcileSource(data){
  if(!primary())return;
  const s=sourceState(data);if(!s)return;
  const remaining=s.state.entries.map(e=>targetEffect(e,s.state,s.fx.id)).filter(Boolean);
  if(!remaining.length)await deleteLiveEffects(s.a,[s.fx.id]);
  else{
    const description=`Alvos: ${remaining.map(x=>x.a.name).join(', ')}. ${names[s.state.kind]} — Concentração.`;
    if(flag(s.fx,'concentrationPower')?.description!==description)await s.fx.update({[`flags.${S}.concentrationPower.description`]:description});
  }
}
async function cleanSource(fx){
  const st=flag(fx,SOURCE36);
  if(!primary()||st?.version!==1)return;
  for(const entry of st.entries??[]){
    const a=actorFor(entry.ref),effect=a?.effects?.get?.(entry.effectId),data=flag(effect,TARGET36);
    if(data?.version===1&&data.messageId===st.messageId&&data.kind===st.kind&&data.sourceEffectId===fx.id&&same(data.source,st.source)&&same(data.target,entry.ref))
      await deleteLiveEffects(a,[entry.effectId]);
  }
}
function resultSource(m){
  const r=flag(m,RESULT36),s=sourceState({...r,messageId:m.id,sourceEffectId:r?.effectId});
  return s;
}
export async function endLot36(m){
  if(!primary()||locks.has(m.id))return false;
  const s=resultSource(m);if(!s)return false;
  const keys=[];lock(keys,m.id);
  try{lock(keys,s.a.uuid);await deleteLiveEffects(s.a,[s.fx.id]);await cleanSource(s.fx);return true;}
  finally{unlock(keys);}
}
export const EMOTION_TRAY_PREFIX='mmrpg.emotion-effect.';
export function listEmotionTrayEntries(a,user=globalThis.game?.user){
  if(!owns(a,user))return [];
  return list(a.effects).filter(active).flatMap(e=>{
    const data=flag(e,TARGET36),im=flag(e,IMMUNE36);
    if(data?.version===1&&same(data.target,a)&&names[data.kind]&&(!user.isGM||liveTarget(a,e))){
      if(data.kind==='sway'&&data.fantastic&&!user.isGM)return [];
      return [{id:EMOTION_TRAY_PREFIX+e.id,name:data.kind==='sway'?'Influência emocional (Sway Emotion)':`Controle emocional (${names[data.kind]})`,icon,description:summary({immune:false},{success:true,fantastic:data.fantastic},data.kind),
        remove:'Termina com a Concentração ou por decisão do Mestre.'}];
    }
    if(im?.version===1&&im.until>now())return [{id:EMOTION_TRAY_PREFIX+e.id,name:'Imunidade emocional',icon,
      description:'Imune a novas influências de Sway Emotion, Control Emotion e Control Group Emotion por um dia de jogo.',
      remove:'Expira automaticamente após 24 horas de jogo.'}];
    return [];
  });
}
export async function gmRemoveEmotionTrayEffect(a,id){
  if(!primary()||locks.has(a?.uuid)||!String(id).startsWith(EMOTION_TRAY_PREFIX))return false;
  const e=a?.effects?.get?.(String(id).slice(EMOTION_TRAY_PREFIX.length)),data=flag(e,TARGET36),im=flag(e,IMMUNE36);
  if(!active(e)||!(data?.version===1&&same(data.target,a)||im?.version===1))return false;
  await deleteLiveEffects(a,[e.id]);if(data)await reconcileSource(data);return true;
}
const canResist=(a,e,u=game.user)=>owns(a,u)&&active(e)&&['control','group'].includes(flag(e,TARGET36)?.kind)&&same(flag(e,TARGET36)?.target,a);
export function listEmotionResistanceShortcuts(a,user=globalThis.game?.user){
  if(!owns(a,user))return [];
  return list(a.effects).filter(e=>canResist(a,e,user)&&(!user.isGM||!!liveTarget(a,e))).map(e=>({
    id:e.id,name:names[flag(e,TARGET36).kind],
    reason:!user.isGM&&!game.users?.activeGM?'Um Mestre deve estar conectado.':null}));
}
function pendingRequest(a,e){
  return list(game.messages).some(m=>{
    const q=flag(m,RESIST36);
    return q?.version===1&&q.effectId===e.id&&same(q.target,a)&&m.speaker?.actor===a.id&&owns(a,m.author??m.user)&&
      [undefined,null,'processing'].includes(flag(m,RESIST_DONE36));
  });
}
export async function requestEmotionResistance(a,effectId){
  const e=a?.effects?.get?.(effectId),data=flag(e,TARGET36),user=game.user;
  if(!canResist(a,e,user)||primary()&&!liveTarget(a,e))throw Error('Influência emocional indisponível.');
  if(!user.isGM&&!game.users?.activeGM)throw Error('Um Mestre deve estar conectado.');
  const key=a.uuid+':'+effectId;
  if(pending.has(key)||pendingRequest(a,e))throw Error('Já existe uma resistência aguardando o Mestre.');
  pending.add(key);
  try{return await ChatMessage.create({speaker:{actor:a.id,alias:a.name,...(data.target.sceneId?{scene:data.target.sceneId,token:data.target.tokenId}:{})},
    content:`<p><b>Resistir: ${esc(names[data.kind])}</b> — ${esc(a.name)}. Mestre: confirme se a emoção pode induzir uma ação normalmente repreensível para o personagem.</p>`,
    flags:{[S]:{[RESIST36]:{version:1,target:data.target,effectId,originalId:data.messageId}}}});}
  finally{pending.delete(key);}
}
function resistanceContext(m){
  const q=flag(m,RESIST36),a=actorFor(q?.target),e=a?.effects?.get?.(q?.effectId),user=m.author??m.user;
  const s=canResist(a,e,user)&&liveTarget(a,e);
  if(q?.version!==1||!s||q.originalId!==s.data.messageId||m.speaker?.actor!==a.id||
    m.speaker?.scene!==q.target.sceneId||m.speaker?.token!==q.target.tokenId)throw Error('Resistência, efeito ou solicitante inválido.');
  return {...s,q,user,...defense(s.a)};
}
async function finishResistance(m,status,note){
  await m.update({content:`<p><b>Resistência à influência emocional</b> — ${note}</p>`,[`flags.${S}.${RESIST_DONE36}`]:status});
}
export async function resolveEmotionResistance(m,{confirm=null,roll=egoRoll}={}){
  if(!primary()||flag(m,RESIST_DONE36)||locks.has(m.id))return false;
  const keys=[];let created=null,s=null,committed=false;lock(keys,m.id);
  try{
    s=resistanceContext(m);const {a,target,targetFx,data,tn,fx,q}=s;
    lock(keys,a.uuid);lock(keys,target.uuid);
    const stamp=JSON.stringify(q);
    const verify=()=>{
      if(!primary()||JSON.stringify(flag(m,RESIST36))!==stamp||![undefined,null,'processing'].includes(flag(m,RESIST_DONE36)))throw Error('Solicitação mudou.');
      const fresh=resistanceContext(m);
      if(fresh.fx.id!==fx.id||fresh.targetFx.id!==targetFx.id||fresh.tn!==tn||fresh.key!==s.key||fresh.user?.id!==s.user?.id)throw Error('Influência ou defesa mudou.');
    };
    if(!await (confirm??(()=>ask('Resistir à influência emocional — Mestre',`<p>Confirme que a emoção pode levar <b>${esc(target.name)}</b> a uma ação que normalmente consideraria repreensível.</p>
      <p>Ego TN ${tn} (defesa do telepata; empate favorece defesa). Este teste não consome Focus, Ação Padrão ou Reação.</p><p>Sucesso remove apenas esta influência. Fantástico: revela quem influenciou e concede imunidade emocional por um dia de jogo (24h).</p>`,()=>true,'Aprovar e testar')))()){
      await finishResistance(m,'refused','Solicitação cancelada pelo Mestre.');return false;
    }
    verify();await m.setFlag(S,RESIST_DONE36,'processing');
    const plans=[{a,tn,key:s.key}],result=await roll({a:target,source:exactToken(data.target),plans,label:'Resistência emocional',resistance:true});
    checkResult(result,plans);verify();
    const o=result.outcomes[0];
    if(o.success){
      if(o.fantastic){
        const until=now()+86400;
        const [e]=await target.createEmbeddedDocuments('ActiveEffect',[fxData('Imunidade à influência emocional (1 dia)',IMMUNE36,{version:1,until},
          {status:'mmrpg.emotion-immunity'})]);created=e;if(!created)throw Error('Não foi possível registrar a imunidade.');
        nextImmunityAt=Math.min(nextImmunityAt,until);verify();
      }
      if(!await deleteLiveEffects(target,[targetFx.id]))throw Error('A influência já foi encerrada.');
      committed=true;
      await reconcileSource(data);
    }else committed=true;
    await finishResistance(m,o.success?'success':'failed',`${esc(target.name)} · Ego TN ${tn} · resultado ${result.total}. ${o.success?'Influência encerrada.'+(o.fantastic?' Sucesso Fantástico: descobre que '+esc(a.name)+' foi o responsável e fica imune a novas influências emocionais por 24 horas de jogo.':''):'Falha: influência mantida.'}`);
    return true;
  }catch(e){
    if(!committed){if(created&&s)await deleteLiveEffects(s.target,[created.id]);await finishResistance(m,'canceled',`Não aplicado: ${esc(e.message)}.`);}
    warn(e);return false;
  }finally{unlock(keys);}
}
export async function useEmotionResistanceShortcut(a,id,options={}){
  const m=await requestEmotionResistance(a,id);
  if(m&&primary())await resolveEmotionResistance(m,options);
  return m;
}
let sweeping=false;
export async function sweepLot36(){
  if(!primary()||sweeping)return;sweeping=true;
  try{
    nextImmunityAt=Infinity;
    for(const a of allActors()){
      const effects=list(a.effects);
      if(locks.has(a.uuid)){
        for(const fx of effects){const im=flag(fx,IMMUNE36);if(im?.version===1&&Number.isFinite(im.until))nextImmunityAt=Math.min(nextImmunityAt,im.until);}
        continue;
      }
      for(const fx of effects){
        const st=flag(fx,SOURCE36),data=flag(fx,TARGET36),im=flag(fx,IMMUNE36);
        if(st?.version===1){
          if(!active(fx)||!exists(st.source)){await cleanSource(fx);await deleteLiveEffects(a,[fx.id]);}
          else await reconcileSource({...st,sourceEffectId:fx.id});
        }else if(data?.version===1&&!liveTarget(a,fx)){
          await deleteLiveEffects(a,[fx.id]);await reconcileSource(data);
        }else if(im?.version===1&&Number.isFinite(im.until)){
          if(im.until<=now())await deleteLiveEffects(a,[fx.id]);else nextImmunityAt=Math.min(nextImmunityAt,im.until);
        }
      }
    }
  }finally{sweeping=false;}
}
function button(parent,label,fn){
  const b=document.createElement('button');b.type='button';b.className='m616-lot36 m616-gm-confirm';b.textContent=label;parent.append(b);
  b.addEventListener('click',async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}catch(e){warn(e);}finally{b.disabled=false;}});
}
export function registerLot36Hooks(hooks=globalThis.Hooks){
  hooks.on('renderChatMessageHTML',(m,html)=>{
    if(!flag(m,REQ36)&&!flag(m,RESIST36))return;
    const p=html?.querySelector?.('.message-content');if(!p||p.querySelector('.m616-lot36'))return;
    if(flag(m,RESIST36)){
      if(primary()&&!flag(m,RESIST_DONE36)){
        button(p,'Aprovar resistência (Mestre)',()=>resolveEmotionResistance(m));
        button(p,'Recusar resistência (Mestre)',async()=>{if(primary()&&!flag(m,RESIST_DONE36)&&!locks.has(m.id))await finishResistance(m,'refused','Solicitação recusada pelo Mestre.');});
      }return;
    }
    if(!flag(m,DONE36)&&primary()){
      button(p,'Aprovar (Mestre)',()=>resolveLot36(m));
      button(p,'Recusar (Mestre)',async()=>{if(primary()&&!flag(m,DONE36)&&!locks.has(m.id)){context(m);await finish(m,'refused','<p>Solicitação recusada. Nenhum recurso gasto.</p>');}});
    }
    if(flag(m,DONE36)==='success'){
      const r=flag(m,RESULT36);
      for(const entry of r?.entries??[]){
        const a=actorFor(entry.ref),fx=a?.effects?.get?.(entry.effectId);
        if(canResist(a,fx)&&(!primary()||liveTarget(a,fx)))button(p,`Resistir: ${a.name}`,()=>useEmotionResistanceShortcut(a,fx.id));
      }
      if(primary()&&resultSource(m))button(p,'Encerrar efeito (Mestre)',()=>endLot36(m));
    }
  });
  const onEnd=fx=>{
    if(!primary())return;
    if(flag(fx,SOURCE36))void cleanSource(fx).catch(warn);
    const data=flag(fx,TARGET36);
    if(data)void reconcileSource(data).catch(warn);
  };
  hooks.on('deleteActiveEffect',onEnd);
  const trackExpiry=fx=>{const im=flag(fx,IMMUNE36);if(im?.version===1&&Number.isFinite(im.until))nextImmunityAt=Math.min(nextImmunityAt,im.until);};
  hooks.on('createActiveEffect',trackExpiry);
  hooks.on('updateActiveEffect',(fx,ch)=>{
    trackExpiry(fx);
    if(!primary())return;
    if(ch?.disabled===true||fx.duration?.expired===true||flag(fx,SOURCE36)&&ch?.statuses!==undefined&&
       !list(fx.statuses).some(x=>String(x).startsWith('mmrpg.concentration-power.'))){
      if(flag(fx,SOURCE36)||flag(fx,TARGET36)){
        // Retire only this controller's owned effect; the concentration hook
        // keeps the generic slot count synchronized on deletion.
        void deleteLiveEffects(fx.parent,[fx.id]).then(()=>{onEnd(fx);}).catch(warn);
      }
    }
  });
  hooks.on('updateWorldTime',()=>{if(now()>=nextImmunityAt)void sweepLot36().catch(warn);});
  for(const e of ['canvasReady','deleteActor','deleteToken','userConnected'])hooks.on(e,()=>void sweepLot36().catch(warn));
  void sweepLot36().catch(warn);
}
