/** Lote 40 — special powers. GM confirms exact state, resources and narrative
 * prerequisites. No changes to the generic teleport reserve or copied sheets. */
import {S,list,flag,primary,combatantFor,escapeHtml as esc} from './lot32-state.mjs';
import {usable,tossEligible,live,isElementalDispersed} from './lot33-rules.mjs';
import {weatherToken} from './lot29-weather-rules.mjs';
import {centerOf,spaces,snapshot,pointLabel} from './lot32-objects.mjs';
import {ask} from './lot32-dialogs.mjs';
import {LINK,actorFor,linkResistanceDay} from './native-priority-lot35.mjs';
import {actorTimeTagged,phaseAllows} from './temporal-powers.mjs';
import {validateFocusSpend,focusAvailable} from './focus-cost.mjs';
import {getActorRank,getConcentrationPowerEffects} from './concentration.js';
import {nativeRequestRules,withNativeRequestRules} from './native-request-chat-rules.mjs';
import {findUsableAttachedPower} from './item-attached-powers.mjs';
import {dampenFactor,dampenedPower,boostedPower} from './power-control-rules.mjs';
import {teleportPickPoint,moveTokens,destinationConflicts} from './native-priority-lot23.mjs';
import {captureCanvasCircle} from './elemental-draw-pointer.mjs';
import {naturalGrowSize,isResizeChoiceEffect} from './grow-size.mjs';
import {syncActorTokenSize,RESIZE_SKIP_OPTION,TOKEN_SIZE_DIMENSIONS} from './token-size.mjs';
import {isEffectChangeType} from './active-effect-types.mjs';
import {calculateD616Damage} from './damage-calculation.js';
import {resolveConditionEdges} from './condition-edge.mjs';
import {getMarvelOutcome} from './power-conditions.mjs';
import {consumeCharmedLifeRoll} from './native-power-charmed-life.mjs';
import {tacticalOnceModifier,consumeTacticalOnce} from './native-power-tactical-once.mjs';
import {maybeRequestUltimateFantastic} from './secret-wars-rules.mjs';
import {deleteLiveEffects} from './effect-write-queue.mjs';
import {SHAPE40,PARTIAL40,MINDS40,storedMinds40} from './lot40-state.mjs';
export {SHAPE40,PARTIAL40,MINDS40,storedMinds40};
export const REQ40='nativeLot40Request',DONE40='nativeLot40Resolved',MIND_CARD40='nativeLot40MindCard';
const powers={'Teleport Blind':['Teleportation','blind',15],'Shape-Shift':['Basic','shape',0],'Copy Psyche':['Telepathy','psyche',15]};
export function kind40(item){const d=powers[item?.name];return item?.type==='power'&&d&&item.system?.powerSet===d[0]?d[1]:null;}
export const isLot40=i=>!!kind40(i);
const cost=i=>powers[i.name][2];
const rank=a=>Math.max(1,Math.floor(Number(getActorRank(a))||1));
const turn=()=>game.combat?.started?game.combat.id+':'+game.combat.round+':'+game.combat.turn+':'+(flag(game.combat,'timeOutPhase')?.remaining??''):null;
const own=(a,u)=>!!a&&!!u&&(u.isGM||a.testUserPermission?.(u,'OWNER'));
const same=(a,b)=>!!a?.uuid&&a.uuid===b?.uuid;
const findPower=(a,id)=>{const i=a?.items?.get?.(id);if(i)return i;const p=findUsableAttachedPower(a,id);return p?{...p,actor:a}:null;};
const ref=(a,t)=>({uuid:a.uuid,actorId:a.id,...(same(t?.actor,a)?{sceneId:t.parent.id,tokenId:t.id}:{})});
const worldActors=()=>[...new Map([...list(game.actors),...list(game.scenes).flatMap(s=>list(s.tokens).map(t=>t.actor))].filter(a=>a?.uuid).map(a=>[a.uuid,a])).values()];
const speaker=(a,t)=>({actor:a.id,alias:a.name,...(t?{scene:t.parent.id,token:t.id}:{})});
const recipients=a=>[...new Set([...list(game.users).filter(u=>own(a,u)).map(u=>u.id),game.users?.activeGM?.id,game.user?.isGM?game.user.id:null].filter(Boolean))];
const warn=e=>{console.warn('[D616] Lote 40',e);globalThis.ui?.notifications?.warn?.(e?.message??String(e));};
const opt=(v,n,selected=false)=>'<option value="'+esc(v)+'"'+(selected?' selected':'')+'>'+esc(n)+'</option>';
const modes=k=>k==='blind'?['action','movement']:k==='shape'?['action','reaction']:['action'];
const label=r=>({action:'Ação Padrão',movement:'Movimento',reaction:'Reação'})[r];
const clean=t=>String(t??'').trim().slice(0,240);
const locks=new Set(),requesting=new Set();
const isShattered=a=>a?.statuses?.has?.('mmrpg.shattered')||list(a?.effects).some(e=>live(e)&&list(e.statuses).includes('mmrpg.shattered'));
const isDemoralized=a=>a?.statuses?.has?.('mmrpg.demoralized')||Number(a?.system?.focus?.value)<=0;
function validate(c,{paid=false}={}){
 const {r,scene,source,a,item,user}=c,k=kind40(item),cb=combatantFor(source);
 if(r?.version!==1||r.kind!==k||!k||!own(a,user)||!usable(item)||!tossEligible(source)||!same(scene?.tokens?.get(source.id)?.actor,a)||r.turn!==turn()||!modes(k).includes(r.resource))throw Error('Poder, origem ou turno indisponível.');
 if(actorTimeTagged(a,game.combat)||!phaseAllows(flag(game.combat,'timeOutPhase'),cb?.id)||['unconscious','incapacitated','stunned','paralyzed','shattered'].some(x=>a.statuses?.has?.('mmrpg.'+x)))throw Error('Personagem impossibilitado de agir.');
 if(game.combat?.started&&(!cb||r.resource!=='reaction'&&game.combat.combatant?.id!==cb.id))throw Error('Use no turno do personagem.');
 const p=validateFocusSpend(a,paid?0:cost(item));if(!p.ok)throw Error(p.reason);
}
function context(m,{paid=false}={}){
 const r=flag(m,REQ40),scene=game.scenes?.get?.(r?.sceneId),source=scene?.tokens?.get?.(r?.sourceId),a=source?.actor,item=findPower(a,r?.itemId),user=m.author??m.user;
 if(!a||!item||!own(a,user)||m.speaker?.actor!==a.id||m.speaker?.scene!==scene.id||m.speaker?.token!==source.id)throw Error('Solicitação não autorizada.');
 const c={r,scene,source,a,item,user};validate(c,{paid});return c;
}
export function blindRange40(i,combat=globalThis.game?.combat){return rank(i.actor)*(combat?.started?10:100)*dampenFactor(i);}
const pointMove=(s,t,p)=>({t,p:{x:p.x-t.width*(Number(s.grid?.size)||100)/2,y:p.y-t.height*(Number(s.grid?.size)||100)/2,elevation:p.elevation}});
const isPoint=p=>!!p&&[p.x,p.y,p.elevation].every(Number.isFinite);
export function blindPlan40(c,p){
 const {scene,source,item}=c;
 if(!isPoint(p?.point)||spaces(scene,centerOf(scene,source),p.point)>blindRange40(item)+1e-6)throw Error('Destino fora do alcance.');
 const intended=pointMove(scene,source,p.point),conflicts=destinationConflicts(scene,[intended]);
 if(!p.solid&&conflicts.length)throw Error('Destino ocupado; o Mestre deve selecionar um destino livre.');
 if(!p.solid)return {move:intended,multiplier:0,damage:0,solid:false,fatal:false};
 if(!isPoint(p.exit)||!Number.isFinite(p.damage)||p.damage<0||!Number.isSafeInteger(p.damage)||p.fatal===true&&p.damage===0)throw Error('Saída ou dano de disrupção inválido.');
 const exit=pointMove(scene,source,p.exit),distance=spaces(scene,p.point,p.exit);
 if(distance<=0||destinationConflicts(scene,[exit]).length)throw Error('A saída deve ser uma área livre distinta.');
 return {move:p.fatal?intended:exit,multiplier:Math.ceil(distance-1e-8),damage:p.damage,solid:true,fatal:p.fatal===true};
}
async function pick(scene,title,elevation){
 const app=globalThis.canvas?.app,view=app?.canvas??app?.view;
 if(globalThis.canvas?.scene?.id!==scene.id||!view)throw Error('Abra a cena da solicitação.');
 ui.notifications?.info?.(title+' — clique no mapa. Esc cancela.');
 const p=await new Promise(resolve=>captureCanvasCircle({view,renderer:app.renderer,stage:canvas.stage,doc:document,win:window,hooks:Hooks,onFinish:resolve,onCancel:()=>resolve(null)}));
 return teleportPickPoint(scene,p,elevation);
}
export const shapeSizes40=a=>{const sizes=Object.keys(TOKEN_SIZE_DIMENSIONS),i=sizes.indexOf(naturalGrowSize(a));return sizes.filter((s,j)=>Math.abs(i-j)<=1);};
const shapeEffect=a=>list(a.effects).find(e=>flag(e,SHAPE40)?.version===1);
export function shapePlan40(a,p,config=globalThis.CONFIG?.MULTIVERSE_D616){
 if(list(a.effects).some(e=>live(e)&&isResizeChoiceEffect(e)&&!flag(e,SHAPE40)))throw Error('Encerre Grow, Shrink ou Resize Other antes de assumir outra forma.');
 if(p?.normal===true){if(!shapeEffect(a))throw Error('Nenhuma forma de Shape-Shift ativa.');return {normal:true};}
 if(!clean(p?.form)||!shapeSizes40(a).includes(p.size)||![p.flight,p.swim].every(n=>Number.isSafeInteger(n)&&n>=0))throw Error('Forma, tamanho ou velocidade inválida.');
 const src=config?.sizeEffects?.[p.size];if(!src)throw Error('Configuração de tamanho indisponível.');
 const data=structuredClone(src),natural=naturalGrowSize(a),changes=data.system?.changes??data.changes??[];
 const baseline=list(a.effects).find(e=>live(e)&&!isResizeChoiceEffect(e)&&(e.system?.changes??e.changes??[]).some(x=>x.key==='system.size'&&String(x.value).toLowerCase()===natural)&&
   (flag(e,'managedSize')||/ Effects$/i.test(e.name??'')));
 const base=new Map((baseline?(config.sizeEffects[natural]?.system?.changes??config.sizeEffects[natural]?.changes??[]):[]).filter(x=>x.key?.startsWith('system.abilities.')&&isEffectChangeType(x,'add')).map(x=>[x.key,Number(x.value)]));
 // Also subtract natural modifiers for keys absent in the new category.
 for(const [key,value] of base)if(!changes.some(x=>x.key===key)&&value)changes.push({key,mode:2,value:0});
 for(const x of changes){if(x.key==='system.size')x.priority=1000;else if(base.has(x.key)&&isEffectChangeType(x,'add'))x.value=Number(x.value)-base.get(x.key);}
 return {normal:false,size:p.size,data:{...data,name:'Shape-Shift — '+clean(p.form),description:esc(clean(p.form))+' · '+esc(clean(p.capabilities)),transfer:false,disabled:false,showIcon:2,
   flags:{...data.flags,[S]:{...data.flags?.[S],managedSize:false,[SHAPE40]:{version:1,size:p.size,form:clean(p.form),capabilities:clean(p.capabilities),flight:p.flight,swim:p.swim}}}}};
}
async function applyShape(a,p){
 const old=shapeEffect(a);
 if(p.normal){if(old)await a.deleteEmbeddedDocuments('ActiveEffect',[old.id],{[RESIZE_SKIP_OPTION]:true});}
 else if(old)await old.update(p.data,{[RESIZE_SKIP_OPTION]:true});
 else await a.createEmbeddedDocuments('ActiveEffect',[p.data],{[RESIZE_SKIP_OPTION]:true});
 await syncActorTokenSize(a,p.normal?naturalGrowSize(a):p.size);
}
export function psycheLinks40(a){
 return getConcentrationPowerEffects(a,{activeOnly:true}).flatMap(fx=>{
   const d=flag(fx,LINK),i=findPower(a,flag(fx,'concentrationPower')?.itemId),b=actorFor(d?.target);
   return live(fx)&&d?.version===1&&d.kind==='link'&&same(d.source,a)&&!same(a,b)&&i?.name==='Telepathic Link'&&i?.system?.powerSet==='Telepathy'&&usable(i)&&b&&!actorTimeTagged(b,game.combat)&&!isElementalDispersed(b)?[{id:fx.id,b,target:d.target}]:[];
 });
}
const orig=(a,r)=>{const logic=Number(a.system?.abilities?.log?.value),defense=Number(a.system?.abilities?.log?.defense);if(!Number.isFinite(logic)||!Number.isFinite(defense))throw Error('Logic da mente indisponível.');return {origin:r,name:a.name,logic,defense};};
export function psychePlan40(c,p){
 const {a,r}=c,op=r.op,l=psycheLinks40(a).find(x=>x.id===r.linkId),other=l?.b;
 if(!['copy','send','eraseSelf','eraseOther'].includes(op)||op!=='eraseSelf'&&!l)throw Error('Vínculo telepático ativo necessário.');
 const host=op==='copy'||op==='eraseSelf'?a:other;if(isShattered(host))throw Error('O alvo está Arrasado.');
 const rows=storedMinds40(host);
 if(op.startsWith('erase')){
  const mind=rows.find(x=>x.id===p.mindId);if(!mind)throw Error('Cópia não encontrada. A mente original nunca pode ser apagada.');
  return {host,hostRef:op==='eraseSelf'?ref(a,c.source):l.target,rows,next:rows.filter(x=>x.id!==mind.id),mind,tn:null,op};
 }
 const identity=op==='copy'?orig(other,l.target):r.mindId==='original'?orig(a,ref(a,c.source)):storedMinds40(a).find(x=>x.id===r.mindId);
 if(!identity||same(identity.origin,host)||rows.some(x=>same(x.origin,identity.origin)))throw Error('Esta mente já está no personagem ou é sua mente original.');
 if(rows.length>=rank(host))throw Error('Limite de mentes extras por Rank atingido.');
 const mind={origin:identity.origin,name:identity.name,logic:identity.logic,defense:identity.defense};
 const forced=op==='send'&&p.willing!==true;
 if(forced&&!isDemoralized(host))throw Error('Um alvo não disposto precisa estar Desmoralizado.');
 const defense=Number(host.system?.abilities?.log?.defense);
 if(forced&&!Number.isFinite(defense))throw Error('Defesa de Logic indisponível.');
 return {host,hostRef:op==='copy'?ref(a,c.source):l.target,rows,mind,tn:forced?defense+1:null,op};
}
async function choose(c){
 const {a,item,r}=c,k=r.kind;
 const resource='<label>Recurso <select name="resource">'+modes(k).map(x=>opt(x,label(x))).join('')+'</select></label>';
 if(k==='blind')return ask(item.name,'<p>15 Focus · Até '+blindRange40(item)+' espaços. Descreva um lugar que nunca viu nem visitou; o Mestre definirá o ponto exato.</p>'+resource+'<input name="wish" maxlength="240" placeholder="Destino pretendido">',f=>({resource:f.resource.value,wish:clean(f.wish.value)}),'Solicitar ao Mestre');
 if(k==='shape')return ask(item.name,'<p>Forma permanente, até uma categoria acima ou abaixo da natural. Reação somente se atacado ou em perigo.</p>'+resource+'<label>Forma <input name="wish" maxlength="240" placeholder="Ex.: pássaro"></label><label>Tamanho <select name="size">'+opt('normal','Retornar à forma natural')+shapeSizes40(a).map(x=>opt(x,x,x===naturalGrowSize(a))).join('')+'</select></label>',f=>({resource:f.resource.value,wish:clean(f.wish.value),size:f.size.value}),'Solicitar ao Mestre');
 const links=psycheLinks40(a),minds=storedMinds40(a);
 return ask(item.name,'<p>15 Focus · Ação Padrão. Mentes copiadas: '+minds.length+'/'+rank(a)+'.</p><label>Operação <select name="op">'+[opt('copy','Copiar mente vinculada para si'),opt('send','Transmitir mente ao alvo vinculado'),opt('eraseSelf','Apagar cópia de si'),opt('eraseOther','Apagar cópia do alvo vinculado')].join('')+'</select></label><label>Vínculo <select name="linkId">'+opt('','—')+links.map(x=>opt(x.id,x.b.name)).join('')+'</select></label><label>Mente para transmitir ou apagar de si <select name="mindId">'+opt('original','Mente original (só transmitir)')+minds.map(x=>opt(x.id,x.name)).join('')+'</select></label>',f=>({resource:'action',op:f.op.value,linkId:f.linkId.value,mindId:f.mindId.value}),'Solicitar ao Mestre');
}
export async function requestLot40(item,{select=choose,scene=globalThis.canvas?.scene,source=null}={}){
 const a=item?.actor,user=game.user;source??=weatherToken(a,scene);
 if(!isLot40(item)||!scene||!source||!same(source.actor,a)||!own(a,user))throw Error('Selecione o token de seu personagem.');
 if(!user.isGM&&!game.users?.activeGM)throw Error('Um Mestre deve estar conectado.');
 if(requesting.has(a.uuid))return false;requesting.add(a.uuid);
 try{
  const k=kind40(item),r={version:1,kind:k,sceneId:scene.id,sourceId:source.id,itemId:item.id,turn:turn(),resource:modes(k)[0]};
  const c={r,scene,source,a,item,user};const s=await select(c);if(!s)return false;
  for(const key of ['resource','wish','size','normal','op','linkId','mindId'])if(s[key]!==undefined)r[key]=s[key];
  validate(c);
  const rules=nativeRequestRules(item);
  return await ChatMessage.create({speaker:speaker(a,source),whisper:recipients(a),blind:false,content:withNativeRequestRules('<p><b>'+esc(item.name)+'</b> — '+cost(item)+' Focus · '+label(r.resource)+'.</p><p>'+esc(clean(r.wish))+' Aguardando o Mestre.</p>',rules),flags:{[S]:{[REQ40]:r,nativeRequestPowerRules:rules}}});
 }finally{requesting.delete(a.uuid);}
}
async function approve(c){
 const {a,scene,source,item,r}=c,k=r.kind;
 if(k==='blind'){
  const s=await ask(item.name+' — Mestre','<p>Confirme que o destino “'+esc(clean(r.wish))+'” nunca foi conhecido/visto. Alcance '+blindRange40(item)+' espaços.</p><label>Elevação <input type="number" name="elevation" value="'+Number(source.elevation??0)+'"></label><label><input type="checkbox" name="solid"> Destino dentro de matéria sólida</label>',f=>({elevation:Number(f.elevation.value),solid:f.solid.checked}),'Confirmar e escolher destino');
  if(!s)return null;const point=await pick(scene,'Destino desconhecido',s.elevation);if(!point)return null;
  if(!s.solid)return {point,solid:false};
  const e=await ask('Disrupção — Mestre','<p>Selecione a área livre mais próxima, respeitando o volume do material. A geometria da cena não representa matéria sólida automaticamente.</p><label>Elevação da saída <input type="number" name="elevation" value="'+s.elevation+'"></label>',f=>Number(f.elevation.value),'Escolher saída');if(e===null)return null;
  const exit=await pick(scene,'Área livre mais próxima',e);if(!exit)return null;
  const multiplier=Math.ceil(spaces(scene,point,exit)-1e-8);
  blindPlan40(c,{point,exit,solid:true,damage:0});
  const d=await ask('Disrupção — Mestre','<p>Multiplicador de dano: <b>'+multiplier+'</b> ('+esc(pointLabel(point))+' → '+esc(pointLabel(exit))+'). Realize o teste de ação padrão conforme a regra; informe o dado Marvel final (M=6), modificador de habilidade e RD aplicável. Não aplique o dano separadamente.</p><label>Dado Marvel <input type="number" name="die" min="1" max="6" value="6"></label><label>Habilidade <input type="number" name="ability" value="0"></label><label>RD aplicável <input type="number" name="dr" min="0" value="0"></label><label><input type="checkbox" name="fantastic"> Dano Fantástico</label>',f=>({marvelDie:Number(f.die.value),ability:Number(f.ability.value),damageReduction:Number(f.dr.value),fantastic:f.fantastic.checked}),'Calcular dano');
  if(!d)return null;if(!Number.isInteger(d.marvelDie)||d.marvelDie<1||d.marvelDie>6||!Number.isSafeInteger(d.ability)||!Number.isSafeInteger(d.damageReduction)||d.damageReduction<0)throw Error('Dados de dano inválidos.');
  const damage=calculateD616Damage({...d,damageMultiplier:multiplier}).damage;
  const fatal=await ask('Disrupção — Mestre','<p>Dano calculado: '+damage+' Health. Health atual: '+Number(a.system.health.value)+'. Confirme se esse dano mata o personagem; somente nesse caso ele fica preso na matéria sólida.</p><label><input type="checkbox" name="fatal"> Dano fatal (confirmado pelo Mestre)</label>',f=>({fatal:f.fatal.checked}),'Aplicar dano e deslocamento');return fatal?{point,exit,solid:true,damage,...fatal}:null;
 }
 if(k==='shape'){
  if(r.size==='normal')return ask(item.name+' — Mestre','<p>Retornar à forma natural? '+(r.resource==='reaction'?'Confirme o gatilho de perigo.':'')+'</p>',()=>({normal:true}),'Aprovar');
  return ask(item.name+' — Mestre','<p>Forma: '+esc(clean(r.wish))+' · '+esc(r.size)+'. '+(r.resource==='reaction'?'Confirme ataque ou perigo. ':'')+'Defina apenas capacidades naturais da forma. Velocidades são informadas pelo Mestre, em espaços (0 = não conceder).</p><label>Forma <input name="form" value="'+esc(clean(r.wish))+'" maxlength="240"></label><label>Tamanho <select name="size">'+shapeSizes40(a).map(x=>opt(x,x,x===r.size)).join('')+'</select></label><label>Voo <input type="number" name="flight" min="0" value="0"></label><label>Natação <input type="number" name="swim" min="0" value="0"></label><label>Outras capacidades naturais <input name="capabilities" maxlength="240"></label>',f=>({form:f.form.value,size:f.size.value,flight:Number(f.flight.value),swim:Number(f.swim.value),capabilities:f.capabilities.value}),'Aprovar');
 }
 const l=psycheLinks40(a).find(x=>x.id===r.linkId);
 if(r.op==='eraseOther'){
  if(!l)throw Error('Vínculo encerrado.');
  return ask(item.name+' — Mestre','<p>Apagar somente uma cópia de '+esc(l.b.name)+'.</p><label>Mente <select name="mindId">'+storedMinds40(l.b).map(x=>opt(x.id,x.name)).join('')+'</select></label>',f=>({mindId:f.mindId.value}),'Aprovar');
 }
 if(r.op==='send')return ask(item.name+' — Mestre','<p>Transmitir mente a '+esc(l?.b.name??'vínculo indisponível')+'. Confirme a disposição do alvo. Se não disposto, deve estar Desmoralizado e haverá teste de Logic.</p><label><input type="checkbox" name="willing" checked> Alvo aceita</label>',f=>({willing:f.willing.checked}),'Aprovar');
 return ask(item.name+' — Mestre','<p>'+ (r.op==='copy'?'Copiar a mente original do contato, sem afetar sua ficha.':'Apagar a cópia indicada da própria mente.')+'</p>',()=>({mindId:r.mindId}),'Aprovar');
}
async function rollLogic({a,source,target,item,tn,label:flavor='Copy Psyche'}){
 const edges=resolveConditionEdges({actor:a,targetActors:target?[target]:[],ability:'log',action:'standard',attack:false,targeted:!!target,item});
 const dampened=!!item&&dampenedPower(item),tacticalM=!dampened&&!!tacticalOnceModifier(a).forcedMarvelEffect,ultimate=!dampened&&!tacticalM&&await maybeRequestUltimateFantastic(a);
 const Cls=CONFIG.Dice?.MarvelMultiverseRoll??Roll,roller=new Cls('{1d6,1dm,1d6}+@log.value',a.getRollData(),{edgeMode:edges.edgeMode,
  ...(item?{nativeDampenedPower:dampened,nativeBoostedPower:boostedPower(item)}:{}),...(ultimate?{forceMarvelM:true}:{}),...(tacticalM?{forceMarvelM:true,lockMarvelTrouble:true,tacticalCombatSupport:true}:{})});
 await roller.evaluate({});
 const data={speaker:speaker(a,source),flavor:flavor+' — Logic · TN '+tn,flags:{[S]:{powerCheck:true,skipPowerConditions:true,powerTargetNumber:tn,ability:'log',conditionEdges:edges,targets:[],nativeLot40Check:true}}};
 const rendered=await roller.toMessage(data,{create:false,messageMode:'public'});
 const m=await ChatMessage.create({...rendered,speaker:data.speaker,flags:{...rendered.flags,[S]:{...rendered.flags?.[S],...data.flags[S]}},whisper:recipients(a),blind:false});
 try{await consumeTacticalOnce(a,{marvelM:tacticalM,edge:true});}catch(e){warn(e);}
 try{await consumeCharmedLifeRoll(a,edges);}catch(e){warn(e);}
 if(!await ask('Confirmar resultado','<p>TN '+tn+' · Resultado inicial '+roller.total+'. Faça rerrolagens antes de confirmar.</p>',()=>true,'Confirmar'))return null;
 return getMarvelOutcome((game.messages?.get?.(m.id)??m).rolls?.[0]??roller,tn,{message:game.messages?.get?.(m.id)??m,targetActor:target});
}
async function finish(m,status,html){
 return m.update({content:withNativeRequestRules(html,flag(m,'nativeRequestPowerRules')),[`flags.${S}.${DONE40}`]:status});
}
const plan=(c,p)=>c.r.kind==='blind'?blindPlan40(c,p):c.r.kind==='shape'?shapePlan40(c.a,p):psychePlan40(c,p);
const planSign=(k,p)=>JSON.stringify(k==='blind'?{...p,move:p.move.p}:k==='psyche'?{...p,host:p.host.uuid}:p);
export async function resolveLot40(m,{confirm=approve,roll=rollLogic,move=moveTokens}={}){
 if(!primary()||flag(m,DONE40)||flag(m,REQ40)?.kind==='partial'||locks.has(m.id))return false;
 const keys=[m.id];locks.add(m.id);let c,tracker,cb,paid=false,reserved=false,committed=false,moveBefore=0,delta=0;
 try{
  c=context(m);const {r,a,item,source,scene}=c,k=r.kind,stamp=JSON.stringify(r),sourceStamp=JSON.stringify(snapshot(source));
  if(locks.has(a.uuid))throw Error('Outra resolução está em andamento.');
  locks.add(a.uuid);keys.push(a.uuid);
  const p=await confirm(c);if(!p){await finish(m,'refused','<p>Solicitação cancelada. Nenhum recurso gasto.</p>');return false;}
  const selected=plan(c,p),sig=planSign(k,selected);
  if(k==='psyche'&&!same(a,selected.host)){if(locks.has(selected.host.uuid))throw Error('Alvo em outra resolução.');locks.add(selected.host.uuid);keys.push(selected.host.uuid);}
  const verify=(paid=false)=>{
   if(!primary()||JSON.stringify(flag(m,REQ40))!==stamp||JSON.stringify(snapshot(source))!==sourceStamp||![undefined,null,'processing'].includes(flag(m,DONE40)))throw Error('Solicitação ou posição mudou.');
   const fresh=context(m,{paid});if(!same(fresh.a,a)||planSign(k,plan(fresh,p))!==sig)throw Error('Seleção, vínculo ou estado mudou.');
  };
  verify();tracker=game.multiverseD616?.turnTracker;cb=combatantFor(source);
  await m.setFlag(S,DONE40,'processing');
  if(game.combat?.started&&game.multiverseD616?.automationEnabled?.('turnActions')!==false){
   if(r.resource==='movement'){
    const state=tracker?.getState?.(cb);
    if(!state||state.movementUsed>=state.movementMax)throw Error('Movimento indisponível.');
    moveBefore=state.movementUsed;delta=state.movementMax-moveBefore;
    reserved=await tracker.consumeMovement(cb,item.id,{receipt:true});
   }else if(k==='blind')reserved=await tracker?.consumeAction?.(cb,{receipt:true});
   else reserved=await tracker?.trackItemUse?.(item,r.resource,cb,null,{receipt:true});
   if(!reserved)throw Error('Recurso de turno indisponível.');
  }
  verify();let outcome={success:true,fantastic:false};
  if(k==='psyche'&&selected.tn!==null){outcome=await roll({a,source,target:selected.host,item,tn:selected.tn});if(!outcome||typeof outcome.success!=='boolean')throw Error('Teste cancelado ou inválido.');verify();}
  if(cost(item)){await a.update({'system.focus.value':focusAvailable(a)-cost(item)});paid=true;}
  // Revalidate after the debit without requiring a second payment.
  verify(true);
  let note='';
  if(k==='blind'){
   await move(scene,[selected.move],{allowOverlap:selected.solid&&selected.fatal});committed=true;
   if(selected.damage){await a.update({'system.health.value':Number(a.system.health.value)-selected.damage});}
   note='Destino '+esc(pointLabel(p.point))+' · '+(selected.solid?'Disrupção ×'+selected.multiplier+'; '+selected.damage+' Health de dano. '+(selected.fatal?'Morte confirmada: corpo na matéria.':'Expulso para a área livre selecionada. '):'Deslocamento concluído.')+' Sem reserva adicional.';
  }else if(k==='shape'){
   await applyShape(a,selected);committed=true;
   note=selected.normal?'Forma natural restaurada.':'Forma: '+esc(p.form)+' ('+esc(p.size)+'). Capacidades naturais: '+esc(p.capabilities||'conforme Mestre')+'.';
  }else{
   if(outcome.success){
    const host=selected.host,next=selected.next??[...selected.rows,{...selected.mind,id:foundry.utils.randomID(),copiedDay:linkResistanceDay()}];
    if(isShattered(host))throw Error('O alvo ficou Arrasado.');
    await host.setFlag(S,MINDS40,next);committed=true;
    note=selected.op.startsWith('erase')?'Cópia apagada.':'Mente registrada. '+(outcome.fantastic&&selected.tn!==null?'Fantástico: Mestre resolve a tomada de controle e restauração de Focus.':'');
    try{await mindCard(host,selected.hostRef);}catch(e){warn(e);}
   }else{committed=true;note='Alvo resistiu à transmissão.';}
  }
  committed=true;
  await finish(m,outcome.success?'success':'failed','<p><b>'+esc(item.name)+'</b> — '+cost(item)+' Focus · '+label(r.resource)+'.</p><p>'+note+'</p>');return true;
 }catch(e){
  if(c&&!committed){
   try{if(paid)await c.a.update({'system.focus.value':Number(c.a.system.focus.value)+cost(c.item)});
    if(reserved&&c.r.turn===turn()){if(c.r.resource==='movement')await tracker?.refundMovement?.(cb,delta,reserved);else if(c.r.resource==='reaction')await tracker?.refundReaction?.(cb,reserved);else await tracker?.refundAction?.(cb,reserved);}
    await finish(m,'canceled','<p>Não aplicado: '+esc(e.message)+'.</p>');}catch(err){warn(err);}
  }else if(c)try{await finish(m,'review','<p>Aplicação iniciada; Mestre: confira o estado, sem repetir a solicitação. '+esc(e.message)+'</p>');}catch(err){warn(err);}
  warn(e);return false;
 }finally{keys.forEach(x=>locks.delete(x));}
}
async function mindCard(a,r,{daily=false}={}){
 const rows=storedMinds40(a),whisper=recipients(a);
 if(!whisper.length)return;
 return ChatMessage.create({speaker:speaker(a),whisper,blind:false,content:'<p><b>Copy Psyche — '+esc(a.name)+'</b> · Mentes extras: '+rows.length+'/'+rank(a)+'.</p>'+
 (rows.length?'<ul>'+rows.map(x=>'<li>'+esc(x.name)+'</li>').join('')+'</ul>':'')+
 (daily?'<p>Novo dia: Resilience TN 10 para cada dia com mentes extras. Falha: −5 Focus irrecuperável até eliminar todas as cópias. Mestre: registre a perda e controle a recuperação.</p>':'')+
 '<p>Conversas, Mind Reading sem vínculo, controle do corpo e Focus bloqueado permanecem sob adjudicação do Mestre.</p>',flags:{[S]:{[MIND_CARD40]:{version:1,host:r}}}});
}
export async function removeMind40(m,{choose:dialog=ask,roll=rollLogic}={}){
 if(!primary())return false;
 const d=flag(m,MIND_CARD40),a=actorFor(d?.host);if(!a||d.version!==1||locks.has(a.uuid)||isShattered(a)||actorTimeTagged(a,game.combat)||isElementalDispersed(a))return false;
 locks.add(a.uuid);
 try{
  const rows=storedMinds40(a);if(!rows.length)return false;
  const id=await dialog('Copy Psyche — Remover mente','<p>Teste de Logic contra a defesa da mente; falha custa 5 Focus.</p><select name="id">'+rows.map(x=>opt(x.id,x.name)).join('')+'</select>',f=>f.id.value,'Testar');
  const mind=rows.find(x=>x.id===id);if(!mind)return false;
  const result=await roll({a,source:null,target:null,item:null,tn:mind.defense+1,label:'Remover mente extra'});
  if(!result||typeof result.success!=='boolean'||JSON.stringify(rows)!==JSON.stringify(storedMinds40(a))||isShattered(a))return false;
  if(result.success)await a.setFlag(S,MINDS40,rows.filter(x=>x.id!==id));
  else await a.update({'system.focus.value':Number(a.system.focus.value)-5});
  await mindCard(a,d.host);return true;
 }finally{locks.delete(a.uuid);}
}
export async function reconcileLot40(a){
 if(!primary()||!a?.effects)return;
 if(isShattered(a)&&storedMinds40(a).length)await a.setFlag(S,MINDS40,[]);
 // Partial Phase is descriptive only as of v293. Retire only its old v292 marker, including disabled copies.
 const stale=list(a.effects).filter(e=>flag(e,PARTIAL40)?.version===1);
 if(stale.length)await deleteLiveEffects(a,stale.map(e=>e.id));
}
export async function cleanupLegacyPartial40(actors=null){
 if(!primary())return;
 for(const a of actors??worldActors()){
  const ids=list(a?.effects).filter(e=>flag(e,PARTIAL40)?.version===1).map(e=>e.id);
  if(ids.length)try{await deleteLiveEffects(a,ids);}catch(e){warn(e);}
 }
}
let lastDay=null;
export async function dayLot40(){
 if(!primary())return;
 const day=linkResistanceDay();if(lastDay===null){lastDay=day;return;}if(day<=lastDay){lastDay=day;return;}
 lastDay=day;
 for(const a of worldActors())if(storedMinds40(a).length&&!isShattered(a)){
  const t=a.token??list(game.scenes).flatMap(s=>list(s.tokens)).find(t=>same(t.actor,a));
  await mindCard(a,ref(a,t),{daily:true});
 }
}
function button(p,label,fn){const b=document.createElement('button');b.type='button';b.className='m616-lot40 m616-gm-confirm';b.textContent=label;p.append(b);b.addEventListener('click',async()=>{if(b.disabled)return;b.disabled=true;try{await fn();}catch(e){warn(e);}finally{b.disabled=false;}});}
export function registerLot40Hooks(hooks=globalThis.Hooks){
 hooks.on('renderChatMessageHTML',(m,html)=>{
  if(!primary())return;const p=html?.querySelector?.('.message-content');if(!p||p.querySelector('.m616-lot40'))return;
  if(flag(m,REQ40)?.kind==='partial'&&!flag(m,DONE40)){
   // An old request is no longer actionable; using the power now is immediate.
   const note=document.createElement('p');note.className='m616-lot40';note.textContent='Solicitação antiga de Partial Phase. Use o poder diretamente; nenhum gasto foi realizado nesta solicitação.';p.append(note);
  }else if(flag(m,REQ40)&&!flag(m,DONE40)){
   button(p,'Aprovar (Mestre)',()=>resolveLot40(m));
   button(p,'Recusar (Mestre)',async()=>{if(primary()&&!flag(m,DONE40)&&!locks.has(m.id))await finish(m,'refused','<p>Solicitação recusada. Nenhum recurso gasto.</p>');});
  }
  const d=flag(m,MIND_CARD40),a=actorFor(d?.host);if(a&&storedMinds40(a).length)button(p,'Testar remoção de mente (Mestre)',()=>removeMind40(m));
 });
 for(const h of ['createActiveEffect','updateActiveEffect','deleteActiveEffect'])hooks.on(h,e=>{if(primary()&&e.parent?.documentName==='Actor')void reconcileLot40(e.parent).catch(warn);});
 hooks.on('updateActor',a=>{if(primary()&&storedMinds40(a).length&&isShattered(a))void reconcileLot40(a).catch(warn);});
 hooks.on('updateWorldTime',()=>void dayLot40().catch(warn));
 hooks.on('canvasReady',()=>void cleanupLegacyPartial40(new Set(list(globalThis.canvas?.tokens?.placeables).map(t=>t.actor).filter(Boolean))).catch(warn));
 void cleanupLegacyPartial40().catch(warn);
 void dayLot40().catch(warn);
}
