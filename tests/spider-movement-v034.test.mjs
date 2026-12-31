import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {readCompendiumItems} from './helpers/read-compendium.mjs';
import {rollSignature} from '../scripts/multi-target-combat.mjs';
import {combatChatPublicResolution} from '../scripts/combat-chat-v164.mjs';
import {SPIDER_MOVEMENT,STRIKE_ANCHOR,spiderPosition,spiderStrikeAnchor,spiderDodgeCandidate,spiderLedger,planSpiderDodgeDeclaration,cancelSpiderDodgeDeclaration,chooseSpiderDodgeSource,planSpiderResolution,spiderMovementMode,spendSpiderMovement,spiderMovementHint} from '../scripts/spider-movement.mjs';
import {declareNativeReactiveDodge} from '../scripts/native-power-spider-defenses.mjs';
import {recordMovementDistance,consumeTurnResources,adjustTurnState,validateTurnConsumption,sanitizeTurnState} from '../scripts/combat/turn-tracker-core.mjs';
import {nativeReactionUsage,nativeReactionSpendOrder,GENERIC_REACTION} from '../scripts/combat/native-scoped-reactions.mjs';
import {HIT_N_RUN_CREDIT,spendHitNRunCredit} from '../scripts/native-power-hit-n-run-movement.mjs';
const S='multiverse-d616',raw=readCompendiumItems('powers'),spider=raw.find(p=>p.name==='Spider-Strike'),dodge=raw.find(p=>p.name==='Spider-Dodge');
function fixture({disabled=false}={}){
 const scene={id:'s',grid:{distance:5,size:100},tokens:new Map()},gm={id:'gm',isGM:true},player={id:'player',isGM:false};
 const docs=new Map(),combat={id:'c',started:true,round:1,turn:0,scene,combatants:new Map(),flags:{[S]:{}},getFlag(s,k){return this.flags[s]?.[k];}};
 function make(id){
  const actor={id,uuid:'Actor.'+id,system:{movement:{run:{value:10},jump:{value:8,active:true},climb:{value:6,active:true},flight:{value:20,active:true}}},effects:[],items:new Map(),testUserPermission:()=>true};
  const t={id,uuid:'Scene.s.Token.'+id,parent:scene,actor,movementAction:'walk',name:id};
  const c={id:'c'+id,name:id,actor,token:t,tokenId:t.id,sceneId:'s',combat,flags:{[S]:{}},updates:[],
    getFlag(s,k){return this.flags[s]?.[k];},async setFlag(s,k,v){this.flags[s][k]=structuredClone(v);},
    async unsetFlag(s,k){delete this.flags[s][k];},
    async update(data){this.updates.push(data);for(const [k,v] of Object.entries(data))this.flags[S][k.split('.').at(-1)]=structuredClone(v);}};
  scene.tokens.set(t.id,t);combat.combatants.set(c.id,c);docs.set(t.uuid,t);return c;
 }
 const a=make('a'),b=make('b'),c=make('c');combat.combatant=a;
 const strikeItem={...spider,id:'strike',actor:a.actor},dodgeItem={...dodge,id:'dodge',actor:b.actor};
 a.actor.items.set(strikeItem.id,strikeItem);b.actor.items.set(dodgeItem.id,dodgeItem);
 globalThis.game={user:gm,combat,scenes:new Map([['s',scene]]),messages:new Map(),settings:{get:(_s,k)=>k==='automation_turnActions'?!disabled:undefined}};
 globalThis.canvas={scene,tokens:{controlled:[]}};
 const stamp=()=>JSON.stringify([combat.id,combat.round,combat.turn,combat.getFlag(S,'bonusRound')?.active===true]);
 const makeMessage=(id,ability='agl',targets=[b,c],attacker=a)=>{
  const flags={[S]:{ability,attackTarget:'agl',targets:targets.map(x=>({uuid:x.token.uuid})),fantasticAttackPosition:stamp()}};
  const m={id,flags,speaker:{actor:attacker.actor.id,scene:scene.id,token:attacker.tokenId,alias:attacker.name},rolls:[{total:11,terms:[]}],author:gm,
   getFlag(s,k){return this.flags[s]?.[k];},async setFlag(s,k,v){this.flags[s][k]=v;}};
  game.messages.set(id,m);return m;
 };
 const strike=(id='strike-msg',targets=[b,c])=>{
  const m=makeMessage(id,'mle',targets);
  m.flags[S].itemId=strikeItem.id;
  m.flags[S][STRIKE_ANCHOR]=spiderStrikeAnchor(strikeItem,m.speaker,m.flags[S].targets,combat);
  return m;
 };
 const publish=(m,labels=['ERROU','FALHA FANTÁSTICA'],action='full')=>{
  m.flags[S].combatChatResolution=combatChatPublicResolution(m.flags[S].targets.map((r,i)=>({targetUuid:r.uuid,label:labels[i],category:'health'})),[],{action,signature:rollSignature(m.rolls[0])});return m;
 };
 const grant=async(m,cb=a)=>{
  const result=planSpiderResolution({source:m,combatant:cb,combat});
  if(result)await cb.setFlag(S,SPIDER_MOVEMENT,result.ledger);return result;
 };
 const spend=async(cb,distance,mode)=>{
  const r=spendSpiderMovement(cb,combat,distance,mode);if(r.changed)await cb.setFlag(S,SPIDER_MOVEMENT,r.ledger);return r;
 };
 const claim=async(m,cb=b)=>{
  const ledger=planSpiderDodgeDeclaration({item:dodgeItem,source:m,combatant:cb,combat});
  if(ledger)await cb.setFlag(S,SPIDER_MOVEMENT,ledger);return ledger;
 };
 return {scene,combat,a,b,c,strikeItem,dodgeItem,gm,player,strike,makeMessage,publish,grant,spend,claim};
}
test('compendium real: strike free after attacks irrespective of hit; dodge conditional on miss',()=>{
 assert.match(spider.system.effect,/Após os ataques.*metade de sua velocidade gratuitamente/);
 assert.match(dodge.system.effect,/Se o ataque errar.*Jump Speed/);
});
test('strike does not grant before GM adjudication; ordinary, fantastic, and all misses earn one credit per attack',async()=>{
 for(const labels of [['ACERTOU','ERROU'],['ACERTO FANTÁSTICO','ERROU'],['ERROU','FALHA FANTÁSTICA']]){
  const f=fixture(),m=f.strike();assert.ok(m.getFlag(S,STRIKE_ANCHOR));
  assert.equal(await f.grant(m),null);
  const g=await f.grant(f.publish(m,labels));assert.equal(g.granted.length,1);assert.deepEqual(g.granted[0].limits,{run:5,jump:4,climb:3});
  assert.equal(await f.grant(m),null);assert.equal(spiderLedger(f.a,f.combat).entries.length,1);
 }
});
test('single targeted strike can grant after all-miss quick resolution; healing never grants',async()=>{
 const f=fixture(),m=f.strike('single',[f.b]);assert.equal(await f.grant(f.publish(m,['ERROU'],'heal')),null);
 assert.ok(await f.grant(f.publish(m,['ERROU'],'half')));
});
test('strike rejects missing/mismatched receipt, altered roll, unrelated speaker, wrong target count and stale turn',async()=>{
 const f=fixture(),m=f.publish(f.strike());
 m.flags[S].combatChatResolution.targets.pop();assert.equal(await f.grant(m),null);
 f.publish(m);m.rolls[0].total++;assert.equal(await f.grant(m),null);
 f.publish(m);m.speaker.token=f.b.tokenId;assert.equal(await f.grant(m),null);
 m.speaker.token=f.a.tokenId;m.flags[S].targets.push({uuid:f.a.token.uuid});f.publish(m,['ERROU','ERROU','ERROU']);assert.equal(await f.grant(m),null);
 const next=f.publish(f.strike('next',[f.b]));f.combat.turn++;f.combat.combatant=f.b;assert.equal(await f.grant(next),null);
});
test('strike locks on first mode, allows partial legs, wrong mode uses normal movement, excess only charged',async()=>{
 const f=fixture();await f.grant(f.publish(f.strike()));
 assert.match(spiderMovementHint(f.a,f.combat),/5 corrida.*4 salto.*3 escalada/);
 let p=await f.spend(f.a,2,'jump');assert.equal(p.free,2);assert.equal(p.charged,0);
 assert.doesNotMatch(spiderMovementHint(f.a,f.combat),/corrida|escalada/);
 p=await f.spend(f.a,1,'run');assert.equal(p.free,0);assert.equal(p.charged,1);
 p=await f.spend(f.a,3,'jump');assert.equal(p.free,2);assert.equal(p.charged,1);
 p=await f.spend(f.a,1,'jump');assert.equal(p.free,0);assert.equal(p.charged,1);
 assert.equal(spiderMovementHint(f.a,f.combat),'');
});
test('running, jumping, climbing each uses own half speed, including fractional spaces',async()=>{
 for(const [mode,speed] of [['run',11],['jump',7],['climb',5]]){
  const f=fixture();f.a.actor.system.movement[mode].value=speed;await f.grant(f.publish(f.strike()));
  const result=await f.spend(f.a,10,mode);assert.equal(result.free,speed/2);assert.equal(result.charged,10-speed/2);
 }
});
test('credits respect unavailable modes and reduced live speed; do not grow with a later speed buff',async()=>{
 const f=fixture();f.a.actor.system.movement.climb.active=false;await f.grant(f.publish(f.strike()));
 assert.equal((await f.spend(f.a,3,'climb')).free,0);
 assert.equal((await f.spend(f.a,2,'flight')).free,0);
 f.a.actor.system.movement.run.value=4;assert.equal((await f.spend(f.a,1,'run')).free,1);
 f.a.actor.system.movement.run.value=20;const r=await f.spend(f.a,10,'run');assert.equal(r.free,4);assert.equal(r.charged,6);
});
test('two distinct paid strikes earn distinct credits, but replaying an attack cannot replenish them',async()=>{
 const f=fixture(),x=f.publish(f.strike('x')),y=f.publish(f.strike('y'));
 await f.grant(x);await f.grant(y);const first=await f.spend(f.a,11,'run');assert.equal(first.free,5);assert.equal(first.charged,6);assert.equal((await f.spend(f.a,5,'run')).free,5);
 assert.equal(await f.grant(x),null);assert.equal(await f.grant(y),null);
});
test('dodge requires real unresolved Agility attack and exactly the defender token (not just actor id)',async()=>{
 const f=fixture(),m=f.makeMessage('atk');
 assert.ok(spiderDodgeCandidate(m,f.b,f.combat));
 assert.ok(await f.claim(m));assert.equal(await f.claim(m),null);
 const other=f.makeMessage('other','mle');assert.equal(await f.claim(other),null);
 const wrong=f.makeMessage('wrong','agl',[f.c]);assert.equal(await f.claim(wrong),null);
 const resolved=f.publish(f.makeMessage('resolved'));assert.equal(await f.claim(resolved),null);
 const old=f.makeMessage('old');old.flags[S].fantasticAttackPosition='old';assert.equal(await f.claim(old),null);
 const wrongToken=f.makeMessage('wrong-token');wrongToken.speaker.token='missing';assert.equal(await f.claim(wrongToken),null);
});
test('dodge recognizes basic Agility flavor when attack has no embedded item, not non-combat checks',()=>{
 const f=fixture(),m=f.makeMessage('basic');delete m.flags[S].ability;delete m.flags[S].attackTarget;
 m.flavor='ability: Agility';assert.ok(spiderDodgeCandidate(m,f.b,f.combat));
 m.title='Agility (Non-Combat)';assert.equal(spiderDodgeCandidate(m,f.b,f.combat),null);
});
test('dodge reserves one reaction before result, then jump only after exact recipient miss while attacker still active',async()=>{
 const f=fixture(),m=f.makeMessage('atk');await f.claim(m);
 assert.equal((await f.spend(f.b,4,'jump')).free,0);
 f.publish(m,['ERROU','ACERTOU']);const g=await f.grant(m,f.b);assert.equal(g.granted[0].limits.jump,8);
 assert.equal(f.combat.combatant,f.a);
 assert.equal((await f.spend(f.b,1,'run')).free,0);
 let r=await f.spend(f.b,5,'jump');assert.equal(r.free,5);assert.equal(r.charged,0);
 assert.equal((await f.spend(f.b,2,'jump')).free,0);
 assert.equal(await f.grant(m,f.b),null);
});
test('dodge hit on defender (even if another victim missed) closes pending without credit',async()=>{
 const f=fixture(),m=f.makeMessage('atk');await f.claim(m);f.publish(m,['ACERTOU','ERROU']);
 const g=await f.grant(m,f.b);assert.deepEqual(g.granted,[]);assert.equal(g.ledger.entries[0].state,'closed');
 assert.equal((await f.spend(f.b,8,'jump')).free,0);
});
test('dodge jump over cap charges only excess; impossible to spend a second jump',async()=>{
 const f=fixture(),m=f.makeMessage('atk');await f.claim(m);await f.grant(f.publish(m),f.b);
 const r=await f.spend(f.b,10,'jump');assert.equal(r.free,8);assert.equal(r.charged,2);assert.equal((await f.spend(f.b,1,'jump')).free,0);
});
test('dodge final receipt must match the final roll; even unchanged dice (GM confirmed miss) still valid',async()=>{
 const f=fixture(),m=f.makeMessage('atk');await f.claim(m);f.publish(m);m.rolls[0].total=5;
 assert.equal(await f.grant(m,f.b),null);assert.ok(await f.grant(f.publish(m),f.b));
});
test('no credits outside combat, after phase transition, after next turn, in Time-Out or when disabled',async()=>{
 const f=fixture();await f.grant(f.publish(f.strike()));
 f.combat.flags[S].bonusRound={active:true};assert.equal((await f.spend(f.a,3,'run')).free,0);
 f.combat.flags[S].timeOutPhase={remaining:1};assert.equal(spiderPosition(f.combat),null);
 assert.equal((await f.spend(f.a,3,'run')).free,0);
 const d=fixture({disabled:true});assert.equal(d.strike().getFlag(S,STRIKE_ANCHOR),null);assert.equal(await d.claim(d.makeMessage('disabled')),null);
 const n=fixture();const m=n.makeMessage('atk');await n.claim(m);n.combat.turn=1;n.combat.combatant=n.b;
 assert.equal(await n.grant(n.publish(m),n.b),null);
});
test('eligible source dialog excludes hidden, old, unrelated and duplicate claims; manual explicitly available',async()=>{
 const f=fixture(),ok=f.makeMessage('ok'),hidden=f.makeMessage('hidden'),wrong=f.makeMessage('wrong','mle'),used=f.makeMessage('used');
 hidden.isContentVisible=false;await f.claim(used);
 const chosen=await chooseSpiderDodgeSource(f.dodgeItem,f.b,f.combat,{choose:async d=>{
  assert.deepEqual(d.buttons.map(b=>b.value),['ok','manual',null]);return 'ok';
 }});assert.equal(chosen,ok.id);
});
test('declaration cancels without spending, linked declaration spends exactly via GM path, chat failure refunds linked claim',async()=>{
 const f=fixture(),m=f.makeMessage('atk');let manual=0,linked=0,canceled=0;
 const tracker={trackItemUse:async()=>{manual++;return true;},getState:()=>({reactionUsed:0,reactionMax:1}),
  declareSpiderDodge:async (cb,i,id)=>{linked++;assert.equal(id,m.id);return !!await f.claim(m,cb);},
  cancelSpiderDodge:async(cb,id)=>{canceled++;const l=cancelSpiderDodgeDeclaration(cb,f.combat,id);assert.ok(l);await cb.setFlag(S,SPIDER_MOVEMENT,l);return true;}};
 game.multiverseD616={turnTracker:tracker};
 const options={tracker,combat:f.combat,speaker:()=>({actor:f.b.actor.id}),selectSource:async()=>null,createMessage:async d=>d};
 assert.equal(await declareNativeReactiveDodge(f.dodgeItem,options),false);assert.equal(linked+manual,0);
 options.selectSource=async()=>m.id;options.createMessage=async()=>{throw Error('chat failed');};
 await assert.rejects(declareNativeReactiveDodge(f.dodgeItem,options),/chat failed/);
 assert.equal(linked,1);assert.equal(canceled,1);assert.equal(manual,0);
 assert.equal(spiderLedger(f.b,f.combat).entries.length,0);
 options.createMessage=async d=>d;
 const card=await declareNativeReactiveDodge(f.dodgeItem,options);
 assert.match(card.content,/Reação vinculada/);assert.equal(linked,2);assert.equal(manual,0);
});
test('mixed or forced movement and teleport are never classified as a Spider credit path',()=>{
 const f=fixture();assert.equal(spiderMovementMode(f.a.token), 'run');
 assert.equal(spiderMovementMode(f.a.token,{pending:{waypoints:[{action:'jump'}]}}),'jump');
 assert.equal(spiderMovementMode(f.a.token,{passed:{waypoints:[{action:'walk'}]},pending:{waypoints:[{action:'jump'}]}}),null);
 assert.equal(spiderMovementMode(f.a.token,{forced:true}),null);
 assert.equal(spiderMovementMode(f.a.token,{method:'undo'}),null);
 assert.equal(spiderMovementMode(f.a.token,{pending:{waypoints:[{action:'jump',teleport:true}]}}),null);
});
test('actual GM turn-tracker transaction preserves normal bank and charges only remainder; no duplicate Hit n Run spending',async()=>{
 const f=fixture();const m=f.publish(f.strike());await f.grant(m);
 const trackerCode=readFileSync(new URL('../scripts/combat/turn-tracker.mjs',import.meta.url),'utf8');
 const start=trackerCode.indexOf('async function applyRequest('),end=trackerCode.indexOf('\nasync function requestUpdate(',start);
 const rawState={actionMax:1,actionUsed:1,reactionMax:1,reactionUsed:0,movementMax:10,movementUsed:10,movementExtraActionUsed:false,scopedReactionUsed:[],reactionSpendOrder:[]};
 const cb=f.a;cb.flags[S].turnTracker=rawState;
 cb.flags[S][HIT_N_RUN_CREDIT]={version:1,combatId:f.combat.id,combatantId:cb.id,round:1,turn:0,remaining:2};
 const apply=vm.runInNewContext('('+trackerCode.slice(start,end)+')',{
  game,holdAttackRule:()=>null,resolveActualPower:(a,id)=>a?.items?.get?.(id),SYSTEM_ID:S,FLAG_KEY:'turnTracker',SPIDER_MOVEMENT,HIT_N_RUN_CREDIT,resolveCombatant:()=>cb,canControl:()=>true,
  combatForId:()=>f.combat,timeOutPhase:()=>null,phaseAllows:()=>true,actorTimeTagged:()=>false,combatantActor:c=>c.actor,
  movementSpeedFor:()=>10,stateFor:c=>c.flags[S].turnTracker,ensureLightningBank:async(_combat,c)=>c.flags[S].turnTracker,hasLightningActions:()=>false,lightningRoundKey:()=>"",persistState:async(c,state)=>c.setFlag(S,'turnTracker',state),
  spiderPosition,spendSpiderMovement,spendHitNRunCredit,recordMovementDistance,endMovementConcentration:async()=>0,formatValue:n=>String(n),movementAlert:()=>{}
 });
 const payload={operation:'movementDistance',distance:3,spiderMode:'run',spiderAt:spiderPosition(f.combat)};
 assert.equal(await apply(payload,f.gm),true);assert.equal(cb.flags[S].turnTracker.movementUsed,10);assert.equal(cb.flags[S][HIT_N_RUN_CREDIT].remaining,2);
 assert.equal(cb.updates.length,1);assert.equal(cb.flags[S][SPIDER_MOVEMENT].entries[0].used,3);
 assert.equal(await apply({...payload,distance:6},f.gm),true);
 assert.equal(cb.flags[S].turnTracker.movementUsed,12);assert.equal(cb.flags[S].turnTracker.actionUsed,1);assert.equal(cb.flags[S][HIT_N_RUN_CREDIT],undefined);
 // A player socket payload cannot consume a Spider credit.
 const other=f.publish(f.strike('other'));await f.grant(other);
 await apply({...payload,distance:1},f.player);assert.equal(cb.flags[S].turnTracker.movementUsed,13);
 assert.equal(cb.flags[S][SPIDER_MOVEMENT].entries.at(-1).used,0);
});
test('actual GM reaction transaction validates source, consumes once atomically and rejects replay',async()=>{
 const f=fixture(),m=f.makeMessage('atk'),cb=f.b;
 cb.flags[S].turnTracker={actionMax:1,actionUsed:0,reactionMax:2,reactionUsed:0,movementMax:10,movementUsed:0,scopedReactionUsed:[],reactionSpendOrder:[]};
 const code=readFileSync(new URL('../scripts/combat/turn-tracker.mjs',import.meta.url),'utf8');
 const apply=vm.runInNewContext('('+code.slice(code.indexOf('async function applyRequest('),code.indexOf('\nasync function requestUpdate('))+')',{
  game,holdAttackRule:()=>null,resolveActualPower:(a,id)=>a?.items?.get?.(id),SYSTEM_ID:S,FLAG_KEY:'turnTracker',SPIDER_MOVEMENT,resolveCombatant:()=>cb,canControl:()=>true,
  combatForId:()=>f.combat,timeOutPhase:()=>null,phaseAllows:()=>true,actorTimeTagged:()=>false,combatantActor:c=>c.actor,
  movementSpeedFor:()=>10,stateFor:c=>c.flags[S].turnTracker,ensureLightningBank:async(_combat,c)=>c.flags[S].turnTracker,hasLightningActions:()=>false,lightningRoundKey:()=>"",validateTurnConsumption,consumeTurnResources,adjustTurnState,
  planSpiderDodgeDeclaration,cancelSpiderDodgeDeclaration,nativeReactionUsage,nativeReactionSpendOrder,GENERIC_REACTION,
  nativeScopedReactionDecision:()=>({ok:true,scope:GENERIC_REACTION}),genericReactionMaximum:()=>2
 });
 const p={operation:'consume',resources:['reaction'],itemId:'dodge',spiderDodgeSourceId:m.id};
 assert.equal(await apply(p,f.player),true);assert.equal(cb.flags[S].turnTracker.reactionUsed,1);assert.equal(cb.updates.length,1);
 assert.equal(await apply(p,f.player),false);assert.equal(cb.flags[S].turnTracker.reactionUsed,1);
 assert.equal(await apply({...p,spiderDodgeSourceId:'missing'},f.player),false);
 assert.equal(await apply({operation:'adjust',resource:'reaction',delta:-1,spiderDodgeCancelId:m.id},f.player),true);
 assert.equal(cb.flags[S].turnTracker.reactionUsed,0);assert.equal(cb.flags[S][SPIDER_MOVEMENT].entries.length,0);
});
test('both real GM damage-resolution entry points call credit resolution only after publishing final receipt',()=>{
 const code=readFileSync(new URL('../scripts/damage-reduction-helper.js',import.meta.url),'utf8');
 for(const name of ['sourceMessage','source'])assert.match(code,new RegExp('await '+name+'\\.setFlag\\(MODULE_ID,\'combatChatResolution\',published\\);\\s*try\\{await game\\.multiverseD616\\?\\.turnTracker\\?\\.resolveSpiderMovement\\?\\.\\('+name+'\\)'));
 const tracker=readFileSync(new URL('../scripts/combat/turn-tracker.mjs',import.meta.url),'utf8');
 assert.match(tracker,/movementDestinationKey[\s\S]*destinationWasProcessed/);
 assert.match(tracker,/spiderAt===spiderPosition\(combat\)/);
});

test('expiration retains source IDs across initiative rewind, blocks regrant after ledger cleared',async()=>{
 const f=fixture(),m=f.publish(f.strike());await f.grant(m);
 const previous=f.combat.turn;f.combat.turn=1;f.combat.combatant=f.b;
 const expired=spiderLedger(f.a,f.combat);assert.deepEqual(expired.entries,[]);assert.equal(expired.history.length,1);
 await f.a.setFlag(S,SPIDER_MOVEMENT,expired);
 f.combat.turn=previous;f.combat.combatant=f.a;
 assert.equal(await f.grant(m),null);assert.equal((await f.spend(f.a,2,'run')).free,0);
});
test('Dodge has priority in jump and does not merge with a separate Strike credit',async()=>{
 const f=fixture(),s=f.publish(f.strike());await f.grant(s);
 // A second legitimate grant for the same combatant in this turn is possible
 // during an enemy reaction. Test the allocator against both persisted credits.
 const ledger=spiderLedger(f.a,f.combat);
 ledger.entries.push({key:'dodge:enemy',kind:'dodge',state:'ready',sourceId:'enemy',limits:{jump:8},mode:'jump',used:0});
 await f.a.setFlag(S,SPIDER_MOVEMENT,ledger);
 const first=await f.spend(f.a,10,'jump');assert.equal(first.free,8);assert.equal(first.charged,2);
 assert.equal((await f.spend(f.a,4,'jump')).free,4);
});
test('the geometric measurement fallback counts vertical jumps in scene units',()=>{
 const f=fixture(),code=readFileSync(new URL('../scripts/combat/turn-tracker.mjs',import.meta.url),'utf8');
 const start=code.indexOf('function movementSpacesFromPositions('),end=code.indexOf('\nasync function recordMovementForCombatant(',start);
 const measure=vm.runInNewContext('('+code.slice(start,end)+')',{canvas:{grid:{}},sceneDistancePerSpace:()=>5,SYSTEM_ID:S,console});
 assert.equal(measure(f.a.token,{x:0,y:0,elevation:0},{x:0,y:0,elevation:20}),4);
 assert.equal(measure(f.a.token,{x:0,y:0,elevation:0},{x:300,y:0,elevation:20}),5);
});
