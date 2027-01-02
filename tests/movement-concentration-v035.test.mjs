import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {readCompendiumItems} from './helpers/read-compendium.mjs';
import {movementConcentrationEffects,movementConcentrationEnabled,isShieldWall,endMovementConcentration,movementActionIntent,confirmMovementActionIntent} from '../scripts/movement-concentration.mjs';
import {clearFortuneDependents} from '../scripts/native-power-fortune.mjs';
import {SPIDER_MOVEMENT,spiderPosition,spendSpiderMovement} from '../scripts/spider-movement.mjs';
import {HIT_N_RUN_CREDIT,spendHitNRunCredit} from '../scripts/native-power-hit-n-run-movement.mjs';
import {adjustTurnState,recordMovementDistance,consumeTurnResources,validateTurnConsumption,resetTurnState,movementIsTeleport,movementSpacesFromHook} from '../scripts/combat/turn-tracker-core.mjs';
import {nativeReactionUsage,nativeReactionSpendOrder,GENERIC_REACTION} from '../scripts/combat/native-scoped-reactions.mjs';

const S='multiverse-d616', raw=readCompendiumItems('powers');
const code=readFileSync(new URL('../scripts/combat/turn-tracker.mjs',import.meta.url),'utf8');
const shield=raw.find(p=>p.name==='Shield Wall'),ops=raw.find(p=>p.name==='Operations Center');
function fixture(){
 const gm={id:'gm',isGM:true},owner={id:'owner',isGM:false},stranger={id:'stranger',isGM:false};
 const users=new Map([[gm.id,gm],[owner.id,owner],[stranger.id,stranger]]);users.activeGM=gm;
 const settings=new Map(),scene={id:'scene',tokens:new Map(),grid:{size:100,distance:5}};
 const items=new Map();
 const makeItem=(source,id)=>{const item={...source,id};items.set(id,item);return item;};
 makeItem(shield,'shield');makeItem(shield,'shield2');makeItem(ops,'ops');
 makeItem({...shield,name:'Other Power'},'other');makeItem({...shield,system:{...shield.system,powerSet:'Other'}},'wrongSet');
 const actor={id:'a',uuid:'Actor.a',name:'Hero & <Hero>',items,system:{movement:{run:{value:10},jump:{value:8,active:true},climb:{value:6,active:true}}},effects:[],testUserPermission:u=>u.id==='owner'||u.isGM,
  removed:[],async deleteEmbeddedDocuments(type,ids){assert.equal(type,'ActiveEffect');this.removed.push(...ids);const es=this.effects.filter(e=>ids.includes(e.id));this.effects=this.effects.filter(e=>!ids.includes(e.id));for(const e of es)await clearFortuneDependents(e);}};
 function effect(id,itemId,extra={},holder={}){const e={id,parent:actor,flags:{[S]:{concentrationPower:{transient:true,itemId,...holder}}},...extra};actor.effects.push(e);return e;}
 effect('wall','shield');effect('wall2','shield2');effect('center','ops');effect('otherE','other');effect('wrong','wrongSet');effect('disabled','ops',{disabled:true});effect('expired','ops',{duration:{expired:true}});effect('manual','shield',{}, {transient:false});
 const ally={id:'ally',uuid:'Actor.ally',effects:[{id:'buff',flags:{[S]:{nativeFortune:{sourceActorUuid:actor.uuid,sourceEffectId:'center'}}}},{id:'unrelated',flags:{[S]:{nativeFortune:{sourceActorUuid:'Actor.other',sourceEffectId:'center'}}}},{id:'other-source-effect',flags:{[S]:{nativeFortune:{sourceActorUuid:actor.uuid,sourceEffectId:'else'}}}}],async deleteEmbeddedDocuments(_t,ids){this.effects=this.effects.filter(e=>!ids.includes(e.id));}};
 const token={id:'t',uuid:'Scene.scene.Token.t',actor,parent:scene,x:0,y:0,elevation:0,flags:{},getFlag(s,k){return this.flags[s]?.[k];}};
 scene.tokens.set(token.id,token);
 const combat={id:'c',started:true,round:1,turn:0,scene,combatants:new Map(),getFlag:()=>null};
 const cb={id:'cb',name:actor.name,actor,token,tokenId:token.id,sceneId:scene.id,combat,flags:{[S]:{turnTracker:{actionMax:1,actionUsed:0,reactionMax:1,reactionUsed:0,movementMax:10,movementUsed:0,scopedReactionUsed:[],reactionSpendOrder:[]}}},
 getFlag(s,k){return this.flags[s]?.[k];},async setFlag(s,k,v){this.flags[s][k]=v;},async unsetFlag(s,k){delete this.flags[s][k];},
 async update(changes){for(const [key,v] of Object.entries(changes)){const [,ns,flag]=key.split('.');this.flags[ns][flag]=v;}}};
 combat.combatant=cb;combat.combatants.set(cb.id,cb);
 globalThis.game={user:gm,users,combat,actors:[actor,ally],scenes:new Map([[scene.id,scene]]),settings:{get:(_s,k)=>settings.get(k)}};
 const state=()=>cb.getFlag(S,'turnTracker'),ids=()=>movementConcentrationEffects(actor).map(e=>e.id);
 const apply=vm.runInNewContext('('+code.slice(code.indexOf('async function applyRequest('),code.indexOf('\nasync function requestUpdate('))+')',{
  game,holdAttackRule:()=>null,resolveActualPower:(a,id)=>a?.items?.get?.(id),SYSTEM_ID:S,FLAG_KEY:'turnTracker',SPIDER_MOVEMENT,HIT_N_RUN_CREDIT,resolveCombatant:()=>cb,canControl:()=>true,combatForId:()=>combat,timeOutPhase:()=>null,phaseAllows:()=>true,actorTimeTagged:()=>false,combatantActor:c=>c.actor,movementSpeedFor:()=>10,stateFor:state,ensureLightningBank:async()=>state(),hasLightningActions:()=>false,lightningRoundKey:()=>"",persistState:async(c,s)=>c.setFlag(S,'turnTracker',s),
  isShieldWall,endMovementConcentration,adjustTurnState,consumeTurnResources,validateTurnConsumption,resetTurnState,recordMovementDistance,spiderPosition,spendSpiderMovement,spendHitNRunCredit,formatValue:String,movementAlert:()=>{},nativeReactionUsage,nativeReactionSpendOrder,GENERIC_REACTION,nativeScopedReactionDecision:()=>({ok:true,scope:GENERIC_REACTION}),genericReactionMaximum:()=>1
 });
 const spend=(operation,fields={},user=gm)=>apply({operation,...fields},user);
 function freeSpider(kind='strike',mode='run',limit=5){cb.flags[S][SPIDER_MOVEMENT]={version:1,combatId:combat.id,position:spiderPosition(combat),history:[],entries:[{key:kind+':1',kind,state:'ready',sourceId:'1',limits:{[mode]:limit},mode,used:0}]};}
 function freeHNR(n=5){cb.flags[S][HIT_N_RUN_CREDIT]={version:1,combatId:combat.id,combatantId:cb.id,round:combat.round,turn:combat.turn,remaining:n};}
 function move(distance,mode='run'){return spend('movementDistance',{distance,spiderMode:mode,spiderAt:spiderPosition(combat)});}
 return {gm,owner,stranger,actor,ally,scene,token,cb,combat,settings,state,ids,spend,freeSpider,freeHNR,move};
}
test('actual compendium links both powers to Movement Action use; only active exact power effects match',()=>{
 const f=fixture();
 assert.equal(shield.system.action,'Movement');assert.equal(ops.system.action,'Standard');
 assert.deepEqual(f.ids(),['wall','wall2','center']);
});
test('committed ordinary movement ends both powers; exact fortune dependents are removed once',async()=>{
 const f=fixture();await f.move(2);
 assert.equal(f.state().movementUsed,2);assert.deepEqual(f.ids(),[]);
 assert.deepEqual(f.actor.removed,['wall','wall2','center']);
 assert.deepEqual(f.ally.effects.map(e=>e.id),['unrelated','other-source-effect']);
 assert.equal(f.actor.effects.length,5);await f.move(1);assert.equal(f.actor.removed.length,3);
});
test('own Shield Wall activation preserves only the activating item, not other Wall or Center',async()=>{
 const f=fixture();await f.spend('consume',{resources:['movement'],itemId:'shield'},f.owner);
 assert.equal(f.state().movementUsed,10);assert.deepEqual(f.ids(),['wall']);
 await f.move(1);assert.deepEqual(f.ids(),[]);
});
test('generic explicit movement, or an unrelated Movement power, ends both concentrations',async()=>{
 for(const itemId of [undefined,'other']){
  const f=fixture();await f.spend('consume',{resources:['movement'],itemId});
  assert.deepEqual(f.ids(),[]);
 }
});
test('Standard / Reaction usage and reserve grants do not themselves end concentration',async()=>{
 const f=fixture();await f.spend('consume',{resources:['action'],itemId:'other'});
 await f.spend('consume',{resources:['reaction'],itemId:'other'});
 assert.deepEqual(f.ids(),['wall','wall2','center']);
});
test('movement adjustment only ends concentration when bank debit increases; reset/refund never do',async()=>{
 const f=fixture();f.state().movementUsed=3;
 await f.spend('adjust',{resource:'movement',delta:-2});await f.spend('adjust',{resource:'movement',delta:0});await f.spend('reset');
 assert.equal(f.state().movementUsed,0);assert.equal(f.ids().length,3);
 await f.spend('adjust',{resource:'movement',delta:1});assert.equal(f.ids().length,0);
});
test('rejected spend never removes concentration',async()=>{
 const f=fixture();f.state().actionUsed=1;
 assert.equal(await f.spend('consume',{resources:['action','movement']}),false);assert.equal(f.ids().length,3);
});
test('full Spider-Strike credit preserves concentration and Hit n Run grant',async()=>{
 const f=fixture();f.freeSpider();f.freeHNR();await f.move(3);
 assert.equal(f.state().movementUsed,0);assert.equal(f.ids().length,3);
 assert.equal(f.cb.getFlag(S,HIT_N_RUN_CREDIT).remaining,5);
 assert.equal(f.cb.getFlag(S,SPIDER_MOVEMENT).entries[0].used,3);
});
test('one free Spider-Dodge jump preserves concentration; next non-free movement ends it',async()=>{
 const f=fixture();f.freeSpider('dodge','jump',8);await f.move(5,'jump');
 assert.equal(f.ids().length,3);assert.equal(f.state().movementUsed,0);
 assert.equal(f.cb.getFlag(S,SPIDER_MOVEMENT).entries[0].state,'closed');
 await f.move(1,'jump');assert.equal(f.ids().length,0);
});
test('only paid remainder of Spider / Hit n Run movement ends concentration',async()=>{
 const f=fixture();f.freeSpider();f.freeHNR(2);await f.move(7);
 assert.equal(f.state().movementUsed,0);assert.equal(f.ids().length,3);
 await f.move(1);assert.equal(f.state().movementUsed,1);assert.equal(f.ids().length,0);
 const h=fixture();h.freeHNR(2);await h.move(3);assert.equal(h.state().movementUsed,1);assert.equal(h.ids().length,0);
});
test('disabled group/master settings and non-GM never initiate cleanup',async()=>{
 for(const key of ['automation_concentration','automation_turnActions','disableAllAutomations']){
  const f=fixture();f.settings.set(key,key==='disableAllAutomations');
  assert.equal(movementConcentrationEnabled(),false);await f.move(2);assert.equal(f.ids().length,3);
 }
 const f=fixture();game.user=f.owner;assert.equal(await endMovementConcentration(f.actor),0);assert.equal(f.ids().length,3);
});
test('cleanup failure is isolated from the already committed movement',async()=>{
 const f=fixture();f.actor.deleteEmbeddedDocuments=async()=>{throw Error('test rejection');};
 const orig=console.error;console.error=()=>{};
 try{assert.equal(await f.move(2),true);assert.equal(f.state().movementUsed,2);assert.equal(f.ids().length,3);}
 finally{console.error=orig;}
});
test('intent uses explicit forced metadata, including native operation and update options',()=>{
 const f=fixture();
 for(const input of [{groupForced:true},{embarked:true},{movement:{forced:true}},{operation:{d616GroupForced:true}},{operation:{movement:{forced:true}}},{operation:{options:{d616VehicleSync:true}}},{movement:{method:'knockback'}}])
  assert.equal(movementActionIntent({...input,user:f.gm}),'forced');
 for(const method of ['config','paste','undo'])assert.equal(movementActionIntent({movement:{method},user:f.owner,owned:true}),'administrative');
});
test('only actual non-GM owner movement is presumed voluntary; API/GM/unknown needs review',()=>{
 const f=fixture();
 for(const method of ['dragging','keyboard','hud']){
  assert.equal(movementActionIntent({movement:{method},user:f.owner,owned:true}),'voluntary');
  assert.equal(movementActionIntent({movement:{method},user:f.gm,owned:true}),'review');
  assert.equal(movementActionIntent({movement:{method},user:f.stranger,owned:false}),'review');
 }
 for(const method of ['api','updateToken',''])assert.equal(movementActionIntent({movement:{method,constrained:false},user:f.owner,owned:true}),'review');
});
test('review dialog preserves concentration by default, escapes actor name, no dialog if irrelevant',async()=>{
 const f=fixture();
 assert.equal(await confirmMovementActionIntent(f.actor,3,{choose:async d=>{
  assert.equal(d.defaultAction,'preserve');assert.equal(d.closeValue,null);assert.match(d.content,/Hero &amp; &lt;Hero&gt;/);return null;
 }}),false);
 assert.equal(await confirmMovementActionIntent(f.actor,3,{choose:async()=>false}),false);
 assert.equal(await confirmMovementActionIntent(f.actor,3,{choose:async()=>true}),true);
 await endMovementConcentration(f.actor);
 assert.equal(await confirmMovementActionIntent(f.actor,3,{choose:async()=>{throw Error('dialog undesired');}}),true);
});

function hookFixture(f,{choice=true,grant=null,advance=null,validAdvance=true}={}){
 const calls=[],seen=new Set(),timers=[],warnings=[],pendingCoordinateOrigins=new Map(),processedMovements=new Set();
 let review=0,grantUsed=0;
 const destinationKey=(token,destination=token)=>token.id+':'+[destination.x,destination.y,destination.elevation??0].join(':');
 const api=vm.runInNewContext(code.slice(code.indexOf('function committedTokenPosition('),code.indexOf('\nfunction hasOwnPath('))+'\n({trackTokenMovement,captureCoordinateOrigin,scheduleCoordinateMovementFallback})',{
  game,SYSTEM_ID:S,CONST:{DOCUMENT_OWNERSHIP_LEVELS:{OWNER:3}},automationEnabled:()=>true,isPrimaryGM:()=>true,
  movementActionIntent,movementConcentrationEnabled,movementConcentrationEffects,groupMoveIsForced:()=>false,combatantForToken:()=>f.cb,combatantActor:c=>c.actor,
  movementDestinationKey:destinationKey,destinationWasProcessed:key=>seen.has(key),rememberProcessedDestination:key=>seen.add(key),
  processedMovements,pendingCoordinateOrigins,movementRevisions:new WeakMap(),fallbackMovementKeys:new Map(),DESTINATION_DEDUPE_MS:750,attributeActionPosition:spiderPosition,spiderPosition,spiderMovementMode:()=> 'run',movementSpacesFromHook,movementSpacesFromPositions:(_t,a,b)=>Math.hypot(b.x-a.x,b.y-a.y)/100,sceneDistancePerSpace:()=>5,
  movementGrant:()=>grant,clearMovementGrant:async()=>{grantUsed++;grant=null;},movementIsTeleport,
  turnResetKey:()=>f.combat.round+':'+f.combat.turn,confirmMovementActionIntent:async()=>{review++;return typeof choice==='function'?choice():choice;},
  ADVANCE_CREDIT:'advance',validateAdvanceCredit:()=>({valid:validAdvance}),movementSpeedFor:()=>10,movementAlert:(_c,m)=>warnings.push(m),
  recordMovementForCombatant:async(_c,n,_source,mode,at)=>{calls.push(n);return f.spend('movementDistance',{distance:n,spiderMode:mode,spiderAt:at});},
  window:{setTimeout:fn=>timers.push(fn)},COORDINATE_FALLBACK_DELAY_MS:250,console
 });
 if(advance)f.cb.flags[S].advance=advance;
 const event=(method='dragging')=>({id:'id1',method,spaces:2,origin:{x:0,y:0,elevation:0},destination:{x:200,y:0,elevation:0}});
 return {...api,calls,seen,timers,warnings,event,review:()=>review,grantUsed:()=>grantUsed};
}
test('native and fallback forced moves bypass both ordinary and free credit consumption',async()=>{
 const f=fixture();f.freeSpider();f.freeHNR();const h=hookFixture(f);
 h.captureCoordinateOrigin(f.token,{x:200},{d616GroupForced:true},'gm');
 f.token.x=200;h.scheduleCoordinateMovementFallback(f.token,{x:200},{d616GroupForced:true},'gm');
 await h.trackTokenMovement(f.token,h.event(),{d616GroupForced:true},f.gm);
 assert.equal(h.calls.length,0);assert.equal(h.review(),0);assert.equal(f.ids().length,3);
 assert.equal(f.cb.getFlag(S,SPIDER_MOVEMENT).entries[0].used,0);assert.equal(f.cb.getFlag(S,HIT_N_RUN_CREDIT).remaining,5);
});
test('native voluntary owner move charges actual distance exactly once; fallback not double charged',async()=>{
 const f=fixture(),h=hookFixture(f);
 h.captureCoordinateOrigin(f.token,{x:200},{movement:{method:'dragging'}},'owner');
 f.token.x=200;h.scheduleCoordinateMovementFallback(f.token,{x:200},{movement:{method:'dragging'}},'owner');
 await h.trackTokenMovement(f.token,h.event(),{},f.owner);
 for(const timer of h.timers)timer();await new Promise(r=>setImmediate(r));
 assert.deepEqual(h.calls,[2]);assert.equal(h.review(),0);assert.equal(f.ids().length,0);
});
test('GM reviews ambiguous movement before spending; preserve choice leaves credit and bank intact',async()=>{
 const f=fixture();f.freeSpider();f.freeHNR();const h=hookFixture(f,{choice:false});
 await h.trackTokenMovement(f.token,h.event(),{},f.gm);
 assert.equal(h.review(),1);assert.equal(h.calls.length,0);assert.equal(f.ids().length,3);
 assert.equal(f.cb.getFlag(S,SPIDER_MOVEMENT).entries[0].used,0);assert.equal(f.cb.getFlag(S,HIT_N_RUN_CREDIT).remaining,5);
});
test('GM confirmation records paid movement; stale turn during confirmation leaves bank unchanged',async()=>{
 const f=fixture(),h=hookFixture(f);await h.trackTokenMovement(f.token,h.event('api'),{},f.gm);
 assert.equal(h.review(),1);assert.equal(f.ids().length,0);
 const g=fixture(),j=hookFixture(g,{choice:()=>{g.combat.turn++;return true;}});
 await j.trackTokenMovement(g.token,j.event(),{},g.gm);assert.equal(j.calls.length,0);assert.equal(g.ids().length,3);assert.equal(j.warnings.length,1);
});
test('actual Advance and teleport grant paths preserve concentration; identified forced moves preserve pending reserves',async()=>{
 const f=fixture(),h=hookFixture(f,{advance:{maximum:5,enemyTokenId:'enemy'}});
 await h.trackTokenMovement(f.token,h.event(),{},f.owner);
 assert.equal(h.calls.length,0);assert.equal(f.ids().length,3);assert.equal(f.cb.getFlag(S,'advance'),undefined);
 const g=fixture(),j=hookFixture(g,{grant:{maximum:10,powerName:'Teleport'}});
 await j.trackTokenMovement(g.token,j.event(),{forced:true},g.gm);
 assert.equal(j.grantUsed(),0);assert.equal(g.ids().length,3);
 await j.trackTokenMovement(g.token,{...j.event(),id:'second',destination:{x:300,y:0}}, {},g.owner);
 assert.equal(j.grantUsed(),1);assert.equal(j.calls.length,0);assert.equal(g.ids().length,3);
});
test('fallback alone follows the same rules and ignores raw administrative coordinates',async()=>{
 const f=fixture(),h=hookFixture(f);
 h.captureCoordinateOrigin(f.token,{x:200},{method:'config'},'gm');f.token.x=200;h.scheduleCoordinateMovementFallback(f.token,{x:200},{method:'config'},'gm');
 assert.equal(h.timers.length,0);
 h.captureCoordinateOrigin(f.token,{x:400},{method:'dragging'},'owner');f.token.x=400;h.scheduleCoordinateMovementFallback(f.token,{x:400},{method:'dragging'},'owner');
 for(const timer of h.timers)timer();await new Promise(r=>setImmediate(r));
 assert.deepEqual(h.calls,[2]);assert.equal(f.ids().length,0);
});
test('no legacy coordinate cleanup remains; movement power requests await GM result',()=>{
 const read=n=>readFileSync(new URL('../scripts/'+n,import.meta.url),'utf8');
 assert.doesNotMatch(read('native-power-guarded-passives.mjs'),/updateToken/);
 assert.doesNotMatch(read('native-power-fortune.mjs'),/updateToken/);
 assert.match(code,/requestUpdate\(combatant,\{operation:\x27consume\x27,resources,itemId:item\?\.id[\s\S]*?\{receipt:true\}\)/);
});
