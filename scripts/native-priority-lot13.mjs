/** Lot 13: GM-confirmed reactions and object-centred explosion. */
import {chooseD616Dialog} from './dialog-v14.mjs';
import {captureCanvasCircle} from './elemental-draw-pointer.mjs';
import {dampenFactor} from './power-control-rules.mjs';
import {casterTokenForItem,centerDistanceInSpaces,tokenGapInSpaces} from './combat-preflight.mjs';
import {hasDefenseStanceConcentration} from './native-power-martial-stances.mjs';
import {getMarvelOutcome} from './power-conditions.mjs';
import {rollSignature} from './multi-target-combat.mjs';
import {calculateD616Damage} from './damage-calculation.js';
import {effectiveTeamDamageReduction} from './team-maneuvers-effects.mjs';
import {resolvePowerRoll} from './power-rolls.mjs';
import {getPowerDamageFactor} from './power-fantastic-damage.mjs';
const S='multiverse-d616', KEY='nativeLot13', DONE='nativeLot13Resolved';
const list=x=>Array.from(x?.contents??x?.values?.()??x??[]);
const flag=(m,k)=>m?.getFlag?.(S,k)??m?.flags?.[S]?.[k];
const official=(i,n,s)=>i?.type==='power'&&i.name===n&&i.system?.powerSet===s;
export const isReverseThrow=i=>official(i,'Reverse-Momentum Throw','Martial Arts');
export const isBlinkDefense=i=>official(i,'Blink Defense','Teleportation');
export const isMolecular=i=>official(i,'Molecular Destabilization','Super-Speed');
export const isTelespot=i=>official(i,'Telespot','Teleportation');
export const isLot13=i=>isReverseThrow(i)||isBlinkDefense(i)||isMolecular(i)||isTelespot(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uuid=(scene,t)=>`Scene.${scene.id}.Token.${t.id}`;
const token=(scene,u)=>String(u??'').startsWith(`Scene.${scene.id}.Token.`)?scene.tokens?.get?.(String(u).split('.').at(-1)):null;
const targets=m=>list(flag(m,'targets')).map(r=>r?.uuid??r);
const currentPosition=()=>{const c=globalThis.game?.combat;return c?.started?`${c.id}:${c.round}:${c.turn}`:null;};
export const lot13Position=currentPosition;
function sourceItem(source,scene){return scene.tokens?.get?.(source?.speaker?.token)?.actor?.items?.get?.(flag(source,'itemId'))??(flag(source,'nativeLot13BasicAttack')?{name:'Melee',type:'weapon',system:{attackKind:'close',attackTarget:'mle'}}:null);}
function sourceKind(i){return String(i?.system?.attackKind??i?.system?.kind??'').toLowerCase();}
function distance(a,b,scene){return centerDistanceInSpaces(a,b,scene,globalThis.canvas?.scene?.id===scene.id?globalThis.canvas.grid:null);}
function gap(a,b,scene){return tokenGapInSpaces(a,b,Number(scene.grid?.size));}
function reach(a){return Math.max(0,Number(a?.actor?.system?.reach??1)||0);}
function targetDefense(source,target,item){const key=flag(source,'attackTarget')??resolvePowerRoll(item).attackTarget??flag(source,'ability');return Number(target?.actor?.system?.abilities?.[key]?.defense??0);}
export function inspectLot13Source(item,source,scene,caster,{position=currentPosition()}={}){
 if(source?.visible===false||!source?.rolls?.[0]||!scene?.id||!caster?.actor||source.speaker?.scene!==scene.id||!position||flag(source,'nativeLot13Position')!==position)return null;
 const attacker=scene.tokens?.get?.(source.speaker?.token),attack=sourceItem(source,scene),kind=sourceKind(attack),refs=targets(source);
 if(!attacker?.actor||attacker.id===caster.id||!attack||(attack.type!=='weapon'&&!resolvePowerRoll(attack).attack)||flag(source,'powerCheck')||refs.length!==1||flag(source,'nativeCatchBulletsCanceled')||flag(source,'nativeLot13Intercepted')||flag(source,'nativeLot13ReverseUsed'))return null;
 const victim=token(scene,refs[0]);if(!victim?.actor)return null;
 try{damageSnapshot(source,attacker.actor);}catch(_e){return null;}
 if(flag(source,'conditionEdges')?.ambiguousTargets)return null;
 const resolution=flag(source,'combatChatResolution');
 if(isReverseThrow(item)){
  if(victim.id!==caster.id||!hasDefenseStanceConcentration(caster.actor)||!['close','melee'].includes(kind))return null;
  const released=resolution?.targets?.find(t=>t.targetUuid===refs[0]);
  if(resolution?(!released||!/(ERROU|FALHA)/i.test(released.label)||Number(released.damage)!==0):getMarvelOutcome(source.rolls[0],targetDefense(source,victim,attack),{message:source,targetActor:victim.actor})?.success!==false)return null;
 }else if(isBlinkDefense(item)){
  const d=gap(caster,victim,scene);
  if(resolution||list(globalThis.game?.messages).some(m=>flag(m,'sourceMessageId')===source.id&&flag(m,'mmdrResolved'))||!['ranged','range'].includes(kind)||flag(source,'ability')!=='agl'||(caster.id!==victim.id&&(d==null||d>reach(caster))))return null;
 }else if(isTelespot(item)){
  if(victim.id!==caster.id||flag(source,'damageType')==='focus'||resolution||list(globalThis.game?.messages).some(m=>flag(m,'sourceMessageId')===source.id&&flag(m,'mmdrResolved')))return null;
  const outcome=getMarvelOutcome(source.rolls[0],targetDefense(source,victim,attack),{message:source,targetActor:victim.actor});
  if(!outcome?.success)return null;
 }else return null;
 return {attacker,victim,attack,source};
}
export async function selectLot13(item,refs=[]){
 const scene=globalThis.canvas?.scene,caster=casterTokenForItem(item.actor,scene,globalThis.canvas?.tokens?.placeables??[]);
 if(!scene||!caster)throw Error(`${item.name}: selecione o token do personagem.`);
 const base={version:1,itemId:item.id,sceneId:scene.id,casterId:caster.id,position:currentPosition()};
 if(isMolecular(item)){
  // Pick the object independently of the marked victims. A scenery object
  // can be represented by a point and a Narrator-approved Melee defense.
  const chosen=await chooseD616Dialog({title:'Molecular Destabilization — centro da explosão',content:'<p>Clique no mapa para escolher o centro da explosão. Todos os personagens a até 2 espaços (exceto o usuário) serão atingidos se o teste acertar. O Mestre confirma o tamanho e a defesa do objeto.</p>',buttons:[{action:'point',label:'Selecionar centro no mapa',value:'point'},{action:'cancel',label:'Cancelar',value:null}]});
  if(chosen!=='point')return null;
  if(!canvas?.app?.view)throw Error('Cena indisponível para selecionar o objeto.');
  ui.notifications?.info?.('Molecular Destabilization: clique no centro da explosão; Esc cancela.');
  const point=await new Promise(resolve=>captureCanvasCircle({view:canvas.app.view,renderer:canvas.app.renderer,stage:canvas.stage,doc:document,win:window,hooks:Hooks,onFinish:resolve,onCancel:()=>resolve(null)}));
  if(!point)return null;
  const obj=molecularPointObject(scene,point);
  if(!obj||!molecularWithinReach(scene,caster,obj,true))throw Error('Objeto fora do Reach.');
  const defense=await chooseD616Dialog({title:'Molecular Destabilization — defesa do objeto',content:'<p>Informe a Defesa Melee do objeto, combinada com o Mestre.</p><label>Defesa <input type="number" name="defense" min="1" max="99" step="1" value="10"></label>',buttons:[{action:'ok',label:'Confirmar',callback:b=>{const n=Number(b.form?.elements?.defense?.value);return Number.isInteger(n)&&n>=1&&n<=99?n:null;}},{action:'cancel',label:'Cancelar',value:null}]});
  if(defense==null)return null;
  const ctx={...base,kind:'molecular',point:{x:point.x,y:point.y},objectDefense:defense};
  const radius=2*dampenFactor(item);
  const affected=molecularTargets(scene,obj,caster,radius).filter(t=>!t.hidden||game.user?.isGM);
  if(!await chooseD616Dialog({title:item.name,content:`<p>Confirme que o objeto é do seu tamanho ou menor. Alvos na área: <b>${affected.map(t=>esc(t.name??t.actor.name)).join(', ')||'nenhum visível'}</b>. O Mestre confere todos os alvos, inclusive ocultos, e resolve DANO no card separado.</p>`,buttons:[{action:'yes',label:'Confirmar objeto',value:true},{action:'cancel',label:'Cancelar',value:null}]}))return null;
  return ctx;
 }
 if(isTelespot(item)){
  const mode=await chooseD616Dialog({title:'Telespot — modo de uso',content:'<p>Ação Padrão: abrir portal para interagir/atacar à distância (resolução do Mestre). Reação: desviar ou redirecionar um ataque físico que acertou.</p>',buttons:[{action:'standard',label:'Ação Padrão',value:'standard'},{action:'reaction',label:'Reação',value:'reaction'},{action:'cancel',label:'Cancelar',value:null}]});
  if(!mode)return null;
  if(mode==='standard')return {...base,kind:'telespotStandard',resource:'action'};
 }
 const choices=list(game.messages).reverse().filter(m=>inspectLot13Source(item,m,scene,caster)).slice(0,5);
 if(!choices.length)throw Error(`${item.name}: nenhum ataque elegível neste turno. Confira Defense Stance/Reach e o card de origem.`);
 const chosen=await chooseD616Dialog({title:`${item.name} — ataque original`,content:'<p>Escolha o ataque que acabou de ocorrer. O Mestre confirma o gatilho e, para Blink Defense, o projétil físico.</p>',buttons:[...choices.map((m,i)=>({action:`a${i}`,label:`${sourceItem(m,scene)?.name??'Ataque'} — ${m.rolls[0].total}`,value:m.id})),{action:'cancel',label:'Cancelar',value:null}]});
 if(!chosen)return null;
 const source=game.messages.get(chosen),valid=inspectLot13Source(item,source,scene,caster);if(!valid)throw Error('O ataque mudou. Selecione novamente.');
 const origin={...base,sourceId:source.id,signature:rollSignature(source.rolls[0]),attackTotal:Number(source.rolls[0].total)};
 if(isTelespot(item)){
  const original=getMarvelOutcome(source.rolls[0],targetDefense(source,caster,valid.attack),{message:source,targetActor:caster.actor});
  const mode=await chooseD616Dialog({title:'Telespot — Reação',content:'<p>Desviar automaticamente é permitido apenas se o ataque original não for Fantástico. Redirecionar exige teste de Agility contra o novo alvo; em caso de falha, o ataque original permanece.</p>',buttons:[...(!original.fantastic?[{action:'deflect',label:'Desviar',value:'deflect'}]:[]),{action:'redirect',label:'Redirecionar',value:'redirect'},{action:'cancel',label:'Cancelar',value:null}]});
  if(!mode)return null;
  if(mode==='deflect')return {...origin,kind:'telespot',mode,resource:'reaction'};
  const options=list(scene.tokens).filter(t=>telespotTargetEligible(item,scene,caster,t)&&(!t.hidden||game.user?.isGM));
  if(!options.length)throw Error('Telespot: nenhum novo alvo dentro do alcance.');
  const redirectId=await chooseD616Dialog({title:'Telespot — novo alvo',content:'<p>Escolha o novo alvo, inclusive o atacante original. O Mestre confirma a elegibilidade do ataque físico.</p>',buttons:[...options.map((t,i)=>({action:`t${i}`,label:t.name??t.actor.name,value:t.id})),{action:'cancel',label:'Cancelar',value:null}]});
  if(!redirectId)return null;
  return {...origin,kind:'telespot',mode,resource:'reaction',redirectId};
 }
 return {...origin,kind:isReverseThrow(item)?'reverse':'blink'};
}
export function telespotTargetEligible(item,scene,caster,target){
 const rank=Number(caster?.actor?.system?.attributes?.rank?.value??caster?.actor?.system?.rank??0),d=distance(caster,target,scene);
 return !!(target?.actor&&target.id!==caster.id&&rank>0&&d!=null&&d<=10*rank*dampenFactor(item));
}
export function damageSnapshot(message,actor){
 const roll=message?.rolls?.[0],first=roll?.terms?.[0],pool=first?.roll?.terms?.[0]?.rolls?first.roll.terms[0]:first;
 const die=pool?.rolls?.[1]?.dice?.[0]??pool?.rolls?.[1]?.terms?.[0];
 const face=Number(die?.results?.find(r=>r.active&&!r.discarded)?.result);
 const multiplier=Number(flag(message,'damageMultiplier')?.finalDM??flag(message,'nativeLot13BasicDM')),abilityKey=flag(message,'ability');
 const ability=Number(flag(message,'nativeLot13AbilityDamage')??actor?.system?.abilities?.[abilityKey]?.value);
 const bonus=Number(flag(message,'focusDamageBonus')??0)+Number(flag(message,'nativeAngerMeleeBonus')??0)+Number(flag(message,'nativeStanceMeleeBonus')??0);
 if(![face,multiplier,ability,bonus].every(Number.isFinite)||face<1||face>6||multiplier<0)throw Error('A rolagem não possui fórmula de dano verificável.');
 return {marvelDie:face===1?6:face,damageMultiplier:multiplier,abilityDamage:ability,flatBonus:bonus};
}
export function lot13DamageEntry(scene,target,snapshot,{fantastic=false,ignoreDR=false,half=false,category='health'}={}){
 const dr=ignoreDR?0:Math.max(Math.abs(Number(target.actor.system?.[category==='focus'?'focusDamageReduction':'healthDamageReduction'])||0),effectiveTeamDamageReduction(target.actor,category));
 const calc=(reduction,fantastic=false)=>calculateD616Damage({...snapshot,ability:snapshot.abilityDamage,bonus:snapshot.flatBonus,damageReduction:reduction,fantastic});
 const normal=calc(dr),actual=calc(dr,fantastic),raw=calc(0,fantastic);
 return {targetUuid:uuid(scene,target),actorUuid:target.actor.uuid,name:target.name??target.actor.name,category,...snapshot,
  damage:half?Math.ceil(actual.damage/2):actual.damage,rawDamage:half?Math.ceil(raw.damage/2):raw.damage,normalDamage:normal.damage,damageReduction:dr,effectiveDamageMultiplier:actual.effectiveDamageMultiplier,hit:true,fantastic,damageFactor:half?0.5:fantastic?2:1};
}
export function molecularPointObject(scene,point){
 const size=Number(scene?.grid?.size),x=Number(point?.x),y=Number(point?.y);
 if(!point||!Number.isFinite(size)||size<=0||!Number.isFinite(x)||!Number.isFinite(y))return null;
 const r=scene?.dimensions?.sceneRect;
 if(r&&typeof r.contains==='function'&&!r.contains(x,y))return null;
 return {id:'__molecular_point__',parent:scene,x:x-size/2,y:y-size/2,width:1,height:1};
}
export function molecularWithinReach(scene,caster,obj,isPoint=false){
 if(!isPoint){const d=gap(caster,obj,scene);return d!=null&&d<=reach(caster);}
 const g=Number(scene?.grid?.size),x=Number(obj?.x)+g/2,y=Number(obj?.y)+g/2;
 const cx=Number(caster?.x),cy=Number(caster?.y),w=Number(caster?.width)*g,h=Number(caster?.height)*g;
 if(![g,x,y,cx,cy,w,h].every(Number.isFinite)||g<=0)return false;
 // For a scenery click, use distance from the occupied token footprint,
 // so a click near the edge of an adjacent square is still within Reach.
 return Math.max(0,cx-x,x-cx-w,cy-y,y-cy-h)<=reach(caster)*g;
}
export function molecularTargets(scene,obj,caster,radius=2){
 return list(scene.tokens).filter(t=>t.actor&&t.id!==caster.id&&t.id!==obj.id&&distance(obj,t,scene)!=null&&distance(obj,t,scene)<=radius);
}
export function lot13CanceledEntry(source,entry){const mark=flag(source,'nativeLot13Intercepted');return !!(mark&&mark.signature===rollSignature(source?.rolls?.[0])&&mark?.targetUuid===entry?.targetUuid);}
const processing=new Set(),sourceLocks=new Set();
async function postDamage(message,entries,label){
 if(!entries.length)return null;
 const gmIds=list(game.users).filter(u=>u.isGM).map(u=>u.id);
 return ChatMessage.create({speaker:message.speaker,whisper:gmIds,content:`<p><b>${esc(label)}</b> — Mestre: confirme DANO.</p>${entries.map(e=>`<p>${esc(e.name)}: ${e.damage} ${e.category}</p>`).join('')}`,flags:{[S]:{nativeLot13Damage:true,targets:entries.map(e=>({uuid:e.targetUuid,actorUuid:e.actorUuid,name:e.name})),damageApplication:{version:1,entries,isFantastic:entries.some(e=>e.fantastic)}}}});
}
export async function confirmLot13(message){
 if(!game.user?.isGM||(game.users?.activeGM&&game.users.activeGM.id!==game.user.id)||processing.has(message.id)||flag(message,DONE))return false;
 processing.add(message.id);let lockedSource=null;
 try{
  const ctx=flag(message,KEY),scene=game.scenes?.get?.(ctx?.sceneId),caster=scene?.tokens?.get?.(ctx?.casterId),item=caster?.actor?.items?.get?.(ctx?.itemId);
  if(ctx?.version!==1||!scene||!caster||!isLot13(item)||message.speaker?.scene!==scene.id||message.speaker?.token!==caster.id)throw Error('Origem inválida.');
  if(ctx.kind!==(isMolecular(item)?'molecular':isReverseThrow(item)?'reverse':isTelespot(item)?'telespot':'blink'))throw Error('Tipo de solicitação incompatível com o poder.');
  if(message.author&&!message.author.isGM&&!caster.actor.testUserPermission?.(message.author,'OWNER'))throw Error('Autor sem permissão no personagem.');
  if(ctx.position&&ctx.position!==currentPosition())throw Error('O turno do gatilho terminou.');
  let entries=[],label=item.name,source=null,mark=null,prone=null;
  if(isMolecular(item)){
   const obj=ctx.point?molecularPointObject(scene,ctx.point):token(scene,ctx.objectUuid);
   if(!obj||(!ctx.point&&(!obj.actor||targets(message).length!==1||targets(message)[0]!==ctx.objectUuid)))throw Error('Objeto original não encontrado.');
   if(!molecularWithinReach(scene,caster,obj,!!ctx.point))throw Error('Objeto fora do Reach.');
   const defense=ctx.point?Number(ctx.objectDefense):Number(obj.actor.system?.abilities?.mle?.defense);
   if(ctx.point&&(!Number.isInteger(defense)||defense<1||defense>99||Number(flag(message,'powerTargetNumber'))!==defense))throw Error('Defesa do objeto inválida.');
   const outcome=getMarvelOutcome(message.rolls?.[0],defense,{message,targetActor:obj.actor});
   if(!outcome)throw Error('Defesa do objeto inválida.');
   if(outcome.success){const snap=damageSnapshot(message,caster.actor);entries=molecularTargets(scene,obj,caster,flag(message,'nativeDampenedPower')?1:flag(message,'nativeBoostedPower')?4:2).map(t=>lot13DamageEntry(scene,t,snap,{fantastic:outcome.fantastic,ignoreDR:outcome.fantastic}));label+=' — objeto explode; Mestre remove o objeto, se apropriado';}
   else label+=' — falha, sem explosão';
  }else{
   source=game.messages?.get?.(ctx.sourceId);
   if(!source?.id||sourceLocks.has(source.id))throw Error('Outra reação já está processando este ataque.');
   lockedSource=source.id;sourceLocks.add(lockedSource);
   const valid=inspectLot13Source(item,source,scene,caster);
   if(!valid||ctx.signature!==rollSignature(source.rolls[0]))throw Error('Ataque de origem alterado, resolvido ou inelegível.');
   const category=flag(source,'damageType')==='focus'?'focus':'health';
   if(isReverseThrow(item)){
    const snap=damageSnapshot(source,valid.attacker.actor);
    const originalOutcome=getMarvelOutcome(source.rolls[0],1,{message:source,targetActor:valid.victim.actor});
    entries=[lot13DamageEntry(scene,valid.attacker,snap,{half:true,category,fantastic:originalOutcome?.fantastic===true})];prone=valid.attacker.actor;
    mark={key:'nativeLot13ReverseUsed',value:{signature:ctx.signature,defenseMessageId:message.id}};
    label+=' — metade do dano hipotético; atacante Caído';
   }else if(isTelespot(item)){
    const original=getMarvelOutcome(source.rolls[0],targetDefense(source,caster,valid.attack),{message:source,targetActor:caster.actor});
    if(ctx.mode==='deflect'){
     if(original.fantastic)throw Error('Telespot: não é possível desviar automaticamente um Sucesso Fantástico.');
     mark={key:'nativeLot13Intercepted',value:{signature:ctx.signature,targetUuid:uuid(scene,caster),defenseMessageId:message.id,power:'Telespot'}};
     label+=' — ataque desviado';
    }else if(ctx.mode==='redirect'){
     const dest=scene.tokens.get(ctx.redirectId);
     if(!telespotTargetEligible(item,scene,caster,dest)||targets(message).length!==1||targets(message)[0]!==uuid(scene,dest))throw Error('Novo alvo inválido ou fora do alcance.');
     const outcome=getMarvelOutcome(message.rolls?.[0],Number(dest.actor.system?.abilities?.agl?.defense),{message,targetActor:dest.actor});
     if(!outcome)throw Error('Rolagem de Agility inválida.');
     if(outcome.success){
      const snap=damageSnapshot(source,valid.attacker.actor);
      const factor=getPowerDamageFactor(valid.attack.type==='power'?valid.attack.name:null,{fantastic:original.fantastic})*(outcome.fantastic?2:1);
      const entry=lot13DamageEntry(scene,dest,snap,{category});
      entries=[{...entry,damage:Math.ceil(entry.damage*factor),rawDamage:Math.ceil(entry.rawDamage*factor),damageFactor:factor,fantastic:outcome.fantastic,specialDamage:factor!==1}];
      mark={key:'nativeLot13Intercepted',value:{signature:ctx.signature,targetUuid:uuid(scene,caster),defenseMessageId:message.id,power:'Telespot'}};
      label+=' — ataque redirecionado';
     }else label+=' — falha; ataque original permanece';
    }else throw Error('Modo de Telespot inválido.');
   }else{
    const outcome=getMarvelOutcome(message.rolls?.[0],Number(source.rolls[0].total),{message});if(!outcome)throw Error('Rolagem de defesa inválida.');
    if(outcome.success){
     mark={key:'nativeLot13Intercepted',value:{signature:ctx.signature,targetUuid:uuid(scene,valid.victim),defenseMessageId:message.id}};
     label+=' — projétil interceptado';
     if(outcome.fantastic){
      const defense=targetDefense(source,valid.attacker,valid.attack),redirect=getMarvelOutcome(message.rolls[0],defense,{message,targetActor:valid.attacker.actor});
      if(redirect?.success){const snap={...damageSnapshot(source,valid.attacker.actor),marvelDie:damageSnapshot(message,caster.actor).marvelDie};entries=[lot13DamageEntry(scene,valid.attacker,snap,{fantastic:redirect.fantastic,category})];label+='; redirecionado ao atacante';}
      else label+='; redirecionamento errou';
     }
    }else label+=' — falha, ataque original permanece';
   }
  }
  // Explicit GM approval; mark before posting to prevent repeated effects.
  await message.setFlag(S,DONE,{at:Date.now(),signature:rollSignature(message.rolls?.[0])});
  if(mark)await source.setFlag(S,mark.key,mark.value);
  if(prone)await prone.toggleStatusEffect('mmrpg.prone',{active:true});
  if(entries.length)await postDamage(message,entries,label);
  await ChatMessage.create({speaker:message.speaker,content:`<p><b>${esc(label)}</b>.</p>`});
  return true;
 }finally{processing.delete(message.id);if(lockedSource)sourceLocks.delete(lockedSource);}
}
export function registerNativePriorityLot13Hooks(hooks=globalThis.Hooks){hooks?.on?.('renderChatMessageHTML',(message,html)=>{
 if(!game.user?.isGM||!flag(message,KEY)||flag(message,DONE)||!html?.querySelector)return;
 const container=html.querySelector('.message-content');if(!container||container.querySelector('.m616-lot13-confirm'))return;
 const btn=document.createElement('button');btn.type='button';btn.className='m616-lot13-confirm m616-gm-confirm';btn.textContent='Confirmar efeito especial (Mestre)';
 btn.addEventListener('click',async()=>{btn.disabled=true;try{const ok=await chooseD616Dialog({title:'Confirmar gatilho',content:'<p>Confirme o gatilho, o objeto/tamanho ou projétil físico e a resolução dos dados. Para objeto do cenário, confirme também a Defesa indicada na rolagem. Esta ação aplica o efeito especial e prepara o dano, quando houver.</p>',buttons:[{action:'yes',label:'Confirmar',value:true},{action:'cancel',label:'Cancelar',value:false}]});if(ok)await confirmLot13(message);}catch(e){ui.notifications?.warn?.(String(e?.message??e));}finally{btn.disabled=!!flag(message,DONE);}});container.append(btn);
});}
