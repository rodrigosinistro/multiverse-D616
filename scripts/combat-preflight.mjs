import {requestRangeApproval,rangeSnapshot,registerRangeApprovalHooks} from './combat-preflight-approval.mjs';
import {weatherRange,weatherSources} from './lot29-weather-rules.mjs';
import {dampenFactor,halveKnownRange} from './power-control-rules.mjs';
/**
 * Multiverse-D616 v0.2.24 — conservative, non-blocking pre-attack validation.
 * Uses the explicit range on an Item whenever available, plus a small set of
 * known legacy power ranges. Missing/ambiguous ranges are never invented.
 * Foundry V14 sight walls are consulted via PointSourcePolygon.testCollision.
 * No Focus, concentration, targets, or actor state are changed by inspection.
 */
import {tokenCenter,fogSightBlocked} from './elemental-area-geometry.mjs';
import {chooseSmartTargets} from './smart-targets.mjs';
import {reviewedPowerTargetRule,powerTargetSelectionOptions,validatePowerTargets} from './power-target-rules.mjs';

const SYSTEM='multiverse-d616';
export const DISABLE_COMBAT_INTELLIGENCE_SETTING='cancelarCombateInteligente';
/** A world-wide GM setting: checked means do not run range/sight preflight. */
export function registerCombatIntelligenceSettings(){
  game.settings.register(SYSTEM,DISABLE_COMBAT_INTELLIGENCE_SETTING,{
    name:'Cancelar Combate Inteligente',
    hint:'Marcado: não verificar alcance ou linha de visão antes dos ataques. Desmarque para ativar os avisos de Combate Inteligente.',
    scope:'world',config:true,type:Boolean,default:true,
  });
}
export function combatIntelligenceDisabled(settings=globalThis.game?.settings){
  try {return settings?.get?.(SYSTEM,DISABLE_COMBAT_INTELLIGENCE_SETTING) !== false;}
  catch(_e){return true;}
}
const LEGACY_RANGE=Object.freeze({
  'Elemental Grab':{type:'rank',value:5},
  'Telekinetic Grab':{type:'rank',value:5},
  'Elemental Barrier':{type:'rank',value:10},
});
const IGNORED_AREA=new Set(['Elemental Prison','Elemental Sphere']);
const clean=value=>String(value??'').replace(/<[^>]*>/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
const htmlEscape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dec=n=>Number(n.toFixed(1)).toLocaleString('pt-BR');
export function parseAttackRange(raw,rank=0) {
  const r=clean(raw);
  const level=Number(rank);
  if (!r||['varies','varia','variable','variavel'].includes(r))return {type:'unknown',spaces:null};
  if(['reach','alcance','touch','toque','melee'].includes(r))return {type:'reach',spaces:null};
  if(['unlimited','ilimitado','ilimitada'].includes(r))return {type:'unlimited',spaces:Infinity};
  const match=/^(\d+(?:[.,]\d+)?)(?:\s*(?:spaces?|espacos?))?(.*)$/.exec(r);
  if(!match)return {type:'unknown',spaces:null};
  const value=Number(match[1].replace(',','.'));
  const tail=match[2].trim();
  const rankSyntax=/^(?:(?:per|por)\s+(?:o\s+)?(?:rank|nivel)|(?:times|vezes|x|multiplicado por)\s+(?:(?:the|o|do|da|character'?s|personagem|seu|sua)\s+)*(?:rank|nivel)(?:\s+(?:do\s+personagem|do|da|personagem|character))?|(?:per|por)\s+(?:character'?s\s+)?(?:rank|nivel))$/;
  if(!tail)return {type:'fixed',spaces:value};
  if(rankSyntax.test(tail))return level>0?{type:'rank',spaces:value*level}:{type:'unknown',spaces:null};
  return {type:'unknown',spaces:null};
}
export function resolveItemRange(item,actor) {return halveKnownRange(resolveOriginalItemRange(item,actor),item);}
function resolveOriginalItemRange(item,actor) {
  const s=item?.system??{};
  const rank=Number(actor?.system?.attributes?.rank?.value??actor?.system?.rank??0);
  const numeric=Number(s.attackRange);
  if(Number.isFinite(numeric)&&numeric>0)return {type:'fixed',spaces:numeric,source:'attackRange'};
  const parsed=parseAttackRange(s.range,rank);
  if(parsed.type!=='unknown')return {...parsed,source:'range'};
  // Keep explicit numeric/text ranges and custom unrecognized text. The
  // audited Telekinetic Attack alone used the stock placeholder 'Varies'.
  const audited=reviewedPowerTargetRule(item);
  const raw=clean(s.range);
  if(audited?.rangeType && (!raw || (item.name==='Telekinetic Attack'&&['varies','varia','variable','variavel'].includes(raw)))){
    const {rangeType,value}=audited;
    if(rangeType==='reach')return {type:'reach',spaces:null,source:'auditLegacy'};
    if(rangeType==='fixed'||rangeType==='radius')return {type:rangeType==='radius'?'radius':'fixed',spaces:value,source:'auditLegacy'};
    if(rangeType==='rank'&&rank>0)return {type:'rank',spaces:value*rank,source:'auditLegacy'};
    const reach=Number(actor?.system?.reach??1);
    if(rangeType==='reachRank'&&rank>0&&Number.isFinite(reach)&&reach>=0)
      return {type:'reachRank',spaces:reach+rank,source:'auditLegacy'};
  }
  if(!String(s.range??'').trim() && item?.type==='power' && LEGACY_RANGE[item.name]){
    const known=LEGACY_RANGE[item.name];
    return rank>0?{type:known.type,spaces:known.value*rank,source:'legacyDescription'}:{type:'unknown',spaces:null};
  }
  return parsed;
}
export function tokenGapInSpaces(a,b,gridSize) {
  const aa=a?.document??a,bb=b?.document??b;
  const g=Number(gridSize);
  if(!aa||!bb||!Number.isFinite(g)||g<=0)return null;
  const values=[aa.x,aa.y,aa.width,aa.height,bb.x,bb.y,bb.width,bb.height].map(Number);
  if(values.some(n=>!Number.isFinite(n)))return null;
  const [ax,ay,aw,ah,bx,by,bw,bh]=values;
  const x=Math.max(0,(bx-ax-aw*g)/g,(ax-bx-bw*g)/g);
  const y=Math.max(0,(by-ay-ah*g)/g,(ay-by-bh*g)/g);
  const overlap=ax<bx+bw*g&&ax+aw*g>bx&&ay<by+bh*g&&ay+ah*g>by;
  return overlap?0:1+Math.max(x,y);
}
export function centerDistanceInSpaces(a,b,scene,grid) {
  const from=tokenCenter(a,scene),to=tokenCenter(b,scene);
  const g=Number(grid?.size??scene?.grid?.size);
  if(!from||!to||!Number.isFinite(g)||g<=0)return null;
  const geometric = Math.hypot(from.x-to.x,from.y-to.y)/g;
  try{
    const result=grid?.measurePath?.([from,to]);
    // Foundry V14: GridlessGrid always reports `spaces: 0`, even when the
    // path is many units long. Respect its measured scene-unit distance instead.
    const isGridless = grid?.isGridless === true || grid?.type === 0 || scene?.grid?.type === 0;
    const spaces=Number(result?.spaces);
    const distance=Number(result?.distance);
    const unit=Number(scene?.grid?.distance ?? grid?.distance);
    if(isGridless || (spaces === 0 && geometric > 0.01)){
      if(Number.isFinite(distance)&&distance>=0&&Number.isFinite(unit)&&unit>0)return distance/unit;
      return geometric;
    }
    if(result?.spaces != null && Number.isFinite(spaces)&&spaces>=0)return spaces;
    if(result?.distance != null&&Number.isFinite(distance)&&distance>=0&&Number.isFinite(unit)&&unit>0)return distance/unit;
  }catch(_e){} // Measurement API unavailable — conservative geometric fallback.
  return geometric;
}
export function casterTokenForItem(actor,scene,placeables=[]){
  if(!actor||!scene)return null;
  // Exact token association is most reliable for synthetic/unlinked actors.
  const tokenDoc=actor.token?.document??actor.token;
  if(tokenDoc?.parent?.id===scene.id && tokenDoc?.id){
    const existing=placeables.find(t=>(t.document??t)?.id===tokenDoc.id);
    if(existing)return existing.document??existing;
  }
  const candidates=placeables.filter(t=>{
    const doc=t?.document??t;
    const tokenActor=t.actor??doc.actor;
    return doc?.parent?.id===scene.id && (
      tokenActor===actor || doc.actor===actor ||
      (actor.isToken && actor.token?.id===doc.id) ||
      // Foundry may materialize a different Actor wrapper for the same token.
      (tokenActor?.uuid && actor?.uuid && tokenActor.uuid===actor.uuid) ||
      (doc.actorLink!==false && (tokenActor?.id===actor.id || doc.actorId===actor.id))
    );
  });
  const picked=candidates.find(t=>t.controlled)??candidates[0];
  return picked?.document??picked??null;
}
export function sightCollision({source,target,scene,polygonClass}){
  if(!polygonClass||typeof polygonClass.testCollision!=='function')return 'unknown';
  const from=tokenCenter(source,scene),to=tokenCenter(target,scene);
  if(!from||!to)return 'unknown';
  // V14's PointSourcePolygon sight test understands region/wall restrictions.
  // Height differences may require a 3-D source decision by the Narrator.
  const a=Number((source?.document??source)?.elevation??0);
  const b=Number((target?.document??target)?.elevation??0);
  if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a-b)>0.01)return 'unknown';
  try{
    const result=polygonClass.testCollision(from,to,{type:'sight',mode:'any',scene});
    return typeof result==='boolean'?(result?'blocked':'clear'):'unknown';
  }catch(_e){return 'unknown';}
}
export function evaluateAttackTargets({item,actor,source,targets,scene,grid,polygonClass}){
  if(!item||!source||!scene||!Array.isArray(targets)||!targets.length)return [];
  const range=resolveItemRange(item,actor);
  const reach=Number(actor?.system?.reach??1)*dampenFactor(item);
  const isArea=IGNORED_AREA.has(item.name);
  const reviewed=reviewedPowerTargetRule(item);
  const isAttack=item?.type==='weapon'||Boolean(item?.system?.attackTarget)||Boolean(item?.system?.attackKind);
  if(!isAttack || isArea)return [];
  return targets.filter(t=> (t?.document??t)?.parent?.id===scene.id).map(token=>{
    const doc=token.document??token;
    const physicalReach=range.type==='reach'||range.type==='reachRank';
    let dist=physicalReach
      ?tokenGapInSpaces(source,doc,grid?.size??scene?.grid?.size)
      :centerDistanceInSpaces(source,doc,scene,grid);
    // Scoped legacy ranges previously had no validation. Include elevation
    // in the measured distance using scene units, without altering the
    // established 2D/native semantics of every unrelated power.
    const elevation=Number(doc.elevation??0)-Number((source.document??source).elevation??0);
    const unit=Number(scene.grid?.distance??grid?.distance);
    if(reviewed&&Number.isFinite(dist)&&Number.isFinite(elevation)&&unit>0)
      dist=Math.hypot(dist,elevation/unit);
    const base=range.type==='reach'?(Number.isFinite(reach)&&reach>=0?reach:null):range.spaces;
    const factor=weatherRange(scene,source,doc);
    const limit=Number.isFinite(base)?base*factor:base;
    const outOfRange=Number.isFinite(dist)&&Number.isFinite(limit)&&dist>limit+1e-6;
    // Only test a sight wall for ranged attacks. Melee/touch through a wall is
    // a Narrator judgement, rather than claiming the wall is always opaque.
    const kind=clean(item.system?.attackKind??item.system?.kind);
    const ranged=reviewed?.sight===false?false:reviewed?.sight===true?true:kind==='ranged'||(kind!=='close'&&!physicalReach&&Boolean(item?.system?.attackTarget));
    const sight=ranged?sightCollision({source,target:doc,scene,polygonClass}):'not-checked';
    const warning=[];
    if(outOfRange)warning.push(`fora do alcance (${dec(dist)} de ${dec(limit)} espaços)${factor<1?' — Control Weather':''}`);
    if(item?.type==='power'&&item?.name==='Sniping'&&item?.system?.powerSet==='Ranged Weapons'&&Number.isFinite(dist)&&dist<20-1e-6)
      warning.push(`Sniping exige alvo a pelo menos 20 espaços (${dec(dist)} espaços)`);
    if(sight==='blocked')warning.push('possível bloqueio de linha de visão');
    if(ranged&&fogSightBlocked(scene,source,doc))warning.push('Control Fog: visão bloqueada após 10 espaços de névoa');
    return {id:doc.id,name:String(doc.name??doc.actor?.name??'Alvo'),distance:dist,limit,rangeType:range.type,sight,warning};
  });
}
export function summarizePreflight(results){
  return results.filter(r=>r.warning?.length).map(r=>({name:r.name,warning:[...r.warning]}));
}
function selectedTokens(scene){
  let selected=Array.from(game.user?.targets??[]);
  if(!selected.length)selected=Array.from(globalThis.canvas?.tokens?.placeables??[]).filter(t=>
    Array.from(t.targeted??[]).some(u=>u===game.user||u===game.user?.id||u?.id===game.user?.id));
  return selected.map(t=>t.document??t).filter(t=>t.parent?.id===scene.id);
}
function refsFor(scene,targets){return targets.map(t=>t.uuid??('Scene.'+scene.id+'.Token.'+t.id));}
function activeReview(item,scene){return !combatIntelligenceDisabled()||dampenFactor(item)!==1||weatherSources(scene).length>0;}
function reviewedSnapshot(item,scene,targets,source,results,checked){
  if(!reviewedPowerTargetRule(item))return null;
  return JSON.stringify([scene.id,item.id,refsFor(scene,targets).sort(),
    checked&&source?rangeSnapshot(scene,source,targets,item):null,
    checked?results.map(r=>[r.id,r.distance,r.limit,r.rangeType,r.sight,r.warning]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))):null]);
}
/** Called just before committing resources, including after the Focus prompt.
 * An authorization is for the selected tokens/positions actually reviewed.
 */
export function currentReviewedAttackSnapshot(item){
  if(!reviewedPowerTargetRule(item)||!usableCanvas()||!item?.actor)return null;
  const scene=canvas.scene,targets=selectedTokens(scene);
  const checked=activeReview(item,scene),source=checked?casterTokenForItem(item.actor,scene,canvas.tokens.placeables):null;
  const results=source?evaluateAttackTargets({item,actor:item.actor,source,targets,scene,grid:canvas.grid,
    polygonClass:globalThis.foundry?.canvas?.geometry?.PointSourcePolygon??null}):[];
  return reviewedSnapshot(item,scene,targets,source,results,checked);
}
function usableCanvas(){return globalThis.canvas?.ready&&canvas?.scene&&canvas?.tokens?.placeables;}
/** Use the Foundry v14 ApplicationV2 dialog when available; retain the old
 * API only as a compatibility fallback for unusual host/test environments.
 * Nothing is charged before a user chooses whether to proceed.
 */
export async function askCombatPreflight(title,content){
  const DialogV2=globalThis.foundry?.applications?.api?.DialogV2;
  if(typeof DialogV2?.wait==='function')return DialogV2.wait({
    window:{title},position:{width:450},classes:['m616-combat-preflight-dialog'],
    content,rejectClose:false,
    buttons:[
      {action:'proceed',label:'Continuar mesmo assim'},
      {action:'select',label:'Trocar alvos',default:true},
      {action:'cancel',label:'Cancelar'},
    ],
  });
  return Dialog.wait({title,content,buttons:{
    proceed:{label:'Continuar mesmo assim',callback:()=> 'proceed'},
    select:{label:'Trocar alvos',callback:()=> 'select'},
    cancel:{label:'Cancelar',callback:()=> 'cancel'},
  },default:'select',close:()=> 'cancel'},
  {classes:['dialog','m616-combat-preflight-dialog'],width:450});
}

/** Warn only on concrete violations. Continue is GM/player override, never an auto block. */
export async function confirmAttackPreflight(item,rollInfo,{requestApproval=requestRangeApproval,chooseTargets=chooseSmartTargets,bonus=false}={}){
  const scene=globalThis.canvas?.scene;
  const snapshot=()=>currentReviewedAttackSnapshot(item);
  const success=(results=[],overridden=[],extra={})=>({ok:true,results,overridden,...(reviewedPowerTargetRule(item)?{scopeSnapshot:snapshot()}:{}),...extra});
  const denied=(results=[])=>({ok:false,results,overridden:[]});
  function validSelection(){
    if(!scene||!powerTargetSelectionOptions(item,{bonus}).maxTargets)return true; // Item.roll also validates mandatory targets
    const checked=validatePowerTargets(item,refsFor(scene,selectedTokens(scene)),{bonus});
    if(!checked.ok)globalThis.ui?.notifications?.warn?.(checked.reason);
    return checked.ok;
  }
  if(!validSelection())return denied();
  if(!activeReview(item,scene))return success();
  if(!usableCanvas()||!item?.actor)return success();
  if(item.type!=='weapon'&&!(rollInfo?.attackTarget||rollInfo?.attack))return success();
  const from=casterTokenForItem(item.actor,scene,canvas.tokens.placeables);
  if(!from){
    if(selectedTokens(scene).length)globalThis.ui?.notifications?.warn?.(
      `Alcance de ${item.name} não verificado: token do atacante não localizado nesta cena.`);
    return success();
  }
  const polygonClass=globalThis.foundry?.canvas?.geometry?.PointSourcePolygon??null;
  const scopeOptions=powerTargetSelectionOptions(item,{bonus});
  for(let attempt=0;attempt<4;attempt++){
    if(canvas.scene?.id!==scene.id||!validSelection()||(reviewedPowerTargetRule(item)&&casterTokenForItem(item.actor,scene,canvas.tokens.placeables)?.id!==from.id))return denied();
    const results=evaluateAttackTargets({item,actor:item.actor,source:from,targets:selectedTokens(scene),scene,grid:canvas.grid,polygonClass});
    const scopeBefore=snapshot();
    const flagged=summarizePreflight(results).map(r=>({...r,warning:combatIntelligenceDisabled()&&dampenFactor(item)===1?r.warning.filter(w=>w.includes('Control Weather')):r.warning})).filter(r=>r.warning.length);
    if(!flagged.length)return success(results);
    // Concrete distances and the explicitly-required sight of audited powers
    // are approved by the GM. Don't display target/range details to players.
    if(game.user?.isGM===false&&flagged.some(r=>r.warning.some(w=>w.startsWith('fora do alcance')||w.startsWith('Sniping exige')||(reviewedPowerTargetRule(item)?.sight===true&&/visão|Control Fog/.test(w))))){
      const targets=selectedTokens(scene),state=rangeSnapshot(scene,from,targets,item);
      const approved=await requestApproval({item,scene,source:from,targets});
      const unchanged=canvas.scene?.id===scene.id&&rangeSnapshot(scene,from,selectedTokens(scene),item)===state&&snapshot()===scopeBefore;
      return approved&&unchanged&&validSelection()?success([],[],{gmApproved:true}):denied();
    }
    const rows=flagged.map(r=>`<li><strong>${htmlEscape(r.name)}</strong>: ${r.warning.map(htmlEscape).join('; ')}</li>`).join('');
    const decision=await askCombatPreflight(`${item.name} — Verificação de combate`,
      `<div class="m616-combat-preflight"><p>O sistema identificou situações que precisam de atenção:</p><ul>${rows}</ul><p>A análise é um aviso: o Mestre pode autorizar o ataque mesmo assim. Nenhum Focus foi gasto.</p></div>`);
    if(decision==='proceed')return canvas.scene?.id===scene.id&&snapshot()===scopeBefore&&validSelection()?success(results,flagged):denied();
    if(decision!=='select')return denied(results);
    // Keep the original power's maximum/minimum after re-selection.
    const ok=await chooseTargets(item,{force:true,...scopeOptions});
    if(!ok)return denied();
  }
  globalThis.ui?.notifications?.warn?.('Revise os alvos e tente novamente.');
  return denied();
}

export function registerCombatRangeApproval(hooks=globalThis.Hooks){registerRangeApprovalHooks(evaluateAttackTargets,hooks);}
