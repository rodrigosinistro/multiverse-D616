import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fantasticKinds,installFantasticAnimations,FANTASTIC_LABELS} from '../scripts/fantastic-animations.mjs';
import {fantasticTurnPosition,stampFantasticAttackPosition,isForwardFantasticTurn,
  isFantasticAttackCandidate,publishFantasticTurnMiss,installFantasticTurnMisses} from '../scripts/fantastic-turn-misses.mjs';
import {rollSignature} from '../scripts/multi-target-combat.mjs';
import {combatChatPublicResolution} from '../scripts/combat-chat-v164.mjs';

const S='multiverse-d616', MISS='fantasticTurnMiss';
const fail=FANTASTIC_LABELS.failure;
class MarvelDie{constructor(n){this.results=[{result:n,active:true}];}}
const makeRoll=(m=1,total=12,options={})=>{
 const term=d=>({dice:[d],terms:[d]});
 return {total,options,formula:'{1d6,1dm,1d6}',terms:[{rolls:[term({results:[{result:2,active:true}]}),term(new MarvelDie(m)),term({results:[{result:3,active:true}]})]}]};
};
const combat=()=>({id:'c',started:true,round:1,turn:0,scene:{id:'s'},flags:{[S]:{}},getFlag(s,k){return this.flags[s]?.[k];}});
const gameWith=c=>({user:{id:'gm',isGM:true},users:{activeGM:{id:'gm'}},combat:c,combats:new Map([['c',c]]),messages:new Map()});
function makeAttack(id='a',extra={}){
 return {id,visible:true,isContentVisible:true,speaker:{scene:'s',actor:'a',token:'a'},flavor:'ability: Melee',
  rolls:[makeRoll()],flags:{[S]:{ability:'mle',attackTarget:'mle',targets:[{uuid:'Scene.s.Token.b'}]}},
  getFlag(s,k){return this.flags[s]?.[k];},
  async setFlag(s,k,v){assert.equal(k,MISS);this.flags[s][k]=v;this.writes=(this.writes??0)+1;},
  async _handleDamageChatButton(id,flavor,opts){
   assert.deepEqual(opts,{previewMissesOnly:true});
   this.checks=(this.checks??0)+1;
   return {noHit:true,targets:[{targetUuid:'Scene.s.Token.b',label:fail}]};
  },...extra};
}
const confirmed=(message,label=fail,action='full')=>message.flags[S].combatChatResolution=combatChatPublicResolution(
 [{targetUuid:'Scene.s.Token.b',label}],[],{signature:rollSignature(message.rolls[0]),action});
function setup(game,isApplying=()=>false){
 const events={};
 installFantasticTurnMisses({game,isApplying,hooks:{on(n,fn){events[n]=fn;}}});
 const create=m=>{stampFantasticAttackPosition(m,m.rolls[0],game.combat);game.messages.set(m.id,m);events.createChatMessage(m);return m;};
 const advance=async(turn,round=game.combat.round,options={})=>{
  Object.assign(game.combat,{turn,round});await events.updateCombat(game.combat,{turn,round},options);
 };
 return {events,create,advance};
}

test('forward turn emits only a visual notice for actual fantastic miss with no damage confirmation',async()=>{
 const c=combat(),g=gameWith(c),{create,advance}=setup(g);
 const m=create(makeAttack());
 assert.equal(m.getFlag(S,'fantasticAttackPosition'),JSON.stringify(['c',1,0,false]));
 assert.deepEqual(fantasticKinds(m),[]);
 await advance(1);
 assert.equal(m.checks,1);assert.equal(m.writes,1);
 assert.deepEqual(fantasticKinds(m),['failure']);
 assert.equal(m.getFlag(S,'combatChatResolution'),undefined);
 await advance(2);assert.equal(m.writes,1);
});
test('checks, initiative, noncombat, canceled, empty targets, ordinary rolls and attacks on another scene do not qualify',async()=>{
 const c=combat(),g=gameWith(c),{create,advance}=setup(g);
 const cases=[
  {flag:{powerCheck:true}},{flag:{initiative:{}}},{extra:{title:'Melee (Non-Combat)'}},
  {flag:{nativeCatchBulletsCanceled:true}},{flag:{targets:[]}},{extra:{rolls:[makeRoll(4)]}},
  {extra:{speaker:{scene:'other',actor:'a'}}},{extra:{visible:false}},{extra:{isContentVisible:false}}
 ];
 const messages=cases.map((x,i)=>{
  const m=makeAttack('bad'+i,x.extra);Object.assign(m.flags[S],x.flag);return create(m);
 });
 await advance(1);
 assert.ok(messages.every(m=>!m.writes&&!m.checks));
});
test('DANO, 1/2 DANO, CURA and in-flight explicit actions have precedence',async()=>{
 const g=gameWith(combat()),{create,advance}=setup(g,m=>m.id==='pending');
 const msgs=['full','half','heal'].map(action=>{const m=create(makeAttack(action));confirmed(m,fail,action);return m;});
 msgs.push(create(makeAttack('pending')));
 await advance(1);
 assert.ok(msgs.every(m=>!m.checks&&!m.writes));
});
test('a hit, mixed or unresolved target result is not a fantastic miss',async()=>{
 const g=gameWith(combat()),{create,advance}=setup(g);
 const cases=[undefined,{noHit:false,targets:[{label:fail}]},{noHit:true,targets:[{label:'ERROU'}]}];
 for(let i=0;i<cases.length;i++){
  const m=create(makeAttack('result'+i,{async _handleDamageChatButton(){return cases[i];}}));
  assert.equal(m.writes,undefined);
 }
 await advance(1);
 assert.ok([...g.messages.values()].every(m=>!m.writes));
});
test('primary GM alone may publish; permission and roll signature checked again after async evaluation',async()=>{
 const g=gameWith(combat());
 const m=makeAttack('a');g.messages.set(m.id,m);
 g.user.isGM=false;assert.equal(await publishFantasticTurnMiss(m,{game:g}),false);
 g.user.isGM=true;g.users.activeGM.id='other';assert.equal(await publishFantasticTurnMiss(m,{game:g}),false);
 g.users.activeGM.id='gm';
 m._handleDamageChatButton=async()=>{m.rolls[0]=makeRoll(1,13);return {noHit:true,targets:[{label:fail}]};};
 assert.equal(await publishFantasticTurnMiss(m,{game:g}),false);
 assert.equal(m.writes,undefined);
 m._handleDamageChatButton=async()=>{confirmed(m);return {noHit:true,targets:[{label:fail}]};};
 assert.equal(await publishFantasticTurnMiss(m,{game:g}),false);
 assert.equal(m.writes,undefined);
});
test('forward rollover, bonus-to-normal transition, reverse navigation, and Time-Out guards',()=>{
 const c=combat(),before=fantasticTurnPosition(c);
 Object.assign(c,{round:2,turn:0});assert.equal(isForwardFantasticTurn(before,fantasticTurnPosition(c)),true);
 Object.assign(c,{round:1,turn:0});assert.equal(isForwardFantasticTurn(before,fantasticTurnPosition(c)),false);
 c.flags[S].bonusRound={active:true};c.turn=4;
 const bonus=fantasticTurnPosition(c);c.flags[S].bonusRound=null;c.turn=0;
 assert.equal(isForwardFantasticTurn(bonus,fantasticTurnPosition(c)),true);
 c.turn=2;
 assert.equal(isForwardFantasticTurn(before,fantasticTurnPosition(c),{m616TimeOutTransition:true}),false);
 assert.equal(isForwardFantasticTurn(before,fantasticTurnPosition(c),{m616BubbleTransition:true}),false);
 assert.equal(isForwardFantasticTurn(fantasticTurnPosition(c),before),false);
});
test('reconnect indexes stamped current turn attacks only; never old historical chat',async()=>{
 const c=combat(),g=gameWith(c);
 const old=makeAttack('old');stampFantasticAttackPosition(old,old.rolls[0],c);g.messages.set(old.id,old);
 c.turn=1;
 const current=makeAttack('current');stampFantasticAttackPosition(current,current.rolls[0],c);g.messages.set(current.id,current);
 const {advance}=setup(g);
 await advance(2);
 assert.equal(old.writes,undefined);assert.equal(current.writes,1);
});
test('no duplicate animation on later confirmation; stale visual receipt never overrides new roll or hidden message',async()=>{
 const g=gameWith(combat()),m=makeAttack();g.messages.set(m.id,m);
 const events={},shown=[];
 installFantasticAnimations({hooks:{on(n,fn){events[n]=fn;}},presenter:{show(k){shown.push(k);}}});
 events.createChatMessage(m);
 await publishFantasticTurnMiss(m,{game:g});
 events.updateChatMessage(m,{'flags.multiverse-d616.fantasticTurnMiss':m.flags[S][MISS]});
 confirmed(m);
 events.updateChatMessage(m,{flags:{[S]:{combatChatResolution:m.flags[S].combatChatResolution}}});
 assert.deepEqual(shown,['failure']);
 m.isContentVisible=false;assert.deepEqual(fantasticKinds(m),[]);
 m.isContentVisible=true;delete m.flags[S].combatChatResolution;
 m.rolls[0]=makeRoll(4,19);assert.deepEqual(fantasticKinds(m),[]);
});
test('native integration returns before any damage card creation and forbids target recapture',()=>{
 const code=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
 const start=code.indexOf('  async _handleDamageChatButton(');
 const end=code.indexOf('    if (previewMissesOnly) return;',start);
 assert.ok(end>start);
 const readOnly=code.slice(start,end);
 assert.match(readOnly,/if \(previewMissesOnly\) resolveMisses=true/);
 assert.match(readOnly,/if \(!previewMissesOnly && !targetRefs.length && chatMessage.isAuthor && !chatMessage.getFlag\('multiverse-d616','powerTargetSelection'\)\?\.frozen\)/);
 assert.match(readOnly,/if\(resolveMisses && resolvedTargets.length && \[\.\.\.outcomes.values\(\)\].every\(x=>x && !x.success\)\)/);
 assert.doesNotMatch(readOnly,/ChatMessage\.create/);
 assert.match(code,/stampFantasticAttackPosition\(messageData, this, game.combat\)/);
 const damage=readFileSync(new URL('../scripts/damage-reduction-helper.js',import.meta.url),'utf8');
 assert.match(damage,/installFantasticTurnMisses\(\{isApplying: source => pendingAttackActions.has\(source.id\)/);
 assert.match(damage,/pendingDamageCards.has\(card.id\)\|\|card.getFlag\?\.\(MODULE_ID,'mmdrResolved'\)/);
 assert.equal(isFantasticAttackCandidate(makeAttack()),true);
});

test('real native preview evaluates a Fantastic miss without generating damage, and rejects hits, missing targets and unresolved decisions',async()=>{
 const {default:vm}=await import('node:vm');
 const {normalizeConditionDefense,getMarvelOutcome}=await import('../scripts/power-conditions.mjs');
 const {adjudicateTargetOutcome,targetResultsReady,MULTI_TARGET_DECISION_KEY}=await import('../scripts/multi-target-combat.mjs');
 const {naturalSixM6,combatAttackLabel}=await import('../scripts/combat-chat-v164.mjs');
 const {boostSuccessfulOutcome,suppressFantastic}=await import('../scripts/power-control-rules.mjs');
 const {quickTossOutcome}=await import('../scripts/native-priority-lot2.mjs');
 const {validatePowerTargets,powerTargetSelectionOptions}=await import('../scripts/power-target-rules.mjs');
 const code=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
 const start=code.indexOf('  async _handleDamageChatButton('),end=code.indexOf('    if (previewMissesOnly) return;',start)+'    if (previewMissesOnly) return;'.length;
 const m=makeAttack();
 const sourceActor={system:{abilities:{mle:{value:4}}},items:new Map()};
 const targetActor={system:{abilities:{mle:{defense:16}}},items:new Map()};
 const source={documentName:'Token',actor:sourceActor,id:'a'};
 const target={documentName:'Token',actor:targetActor,id:'b'};
 const docs=new Map([['Scene.s.Token.a',source],['Scene.s.Token.b',target]]);
 let notices=0;
 const game=gameWith(combat());game.MarvelMultiverse={dice:{MarvelDie}};
 game.messages.set(m.id,m);game.scenes=new Map([['s',{tokens:new Map([['a',source]])}]]);
 // The core function body is executed as shipped, truncated only after its
 // preview guard. If it ever reaches damage preparation, the test throws.
 const fixture=vm.runInNewContext('({'+code.slice(start,end)+'\nthrow new Error("Preview reached damage preparation");}})',{
  game,ui:{notifications:{warn(){notices++;},error(){notices++;}}},console,
  M616_SYSTEM_ID:S,MULTIVERSE_D616:{damageAbility:{mle:'Melee'},damageAbilityAbr:{Melee:'mle'}},
  foundry:{dice:{terms:{ParentheticalTerm:class{},PoolTerm:class{}}},utils:{escapeHTML:s=>s}},
  fromUuid:async id=>docs.get(id),mmGetDamageMultiplierContext:()=>({base:3,otherBonus:0,otherPenalty:0}),
  mmD616CollectLocalTargets:()=>{throw Error('preview must not recapture targets');},
  normalizeConditionDefense,getMarvelOutcome,rollSignature,adjudicateTargetOutcome,targetResultsReady,MULTI_TARGET_DECISION_KEY,
  naturalSixM6,combatAttackLabel,boostSuccessfulOutcome,suppressFantastic,quickTossOutcome,validatePowerTargets,powerTargetSelectionOptions,
  findCrossingElementalBarrier:()=>null,guardTargetDefense:()=>{throw Error('no barrier in fixture');}
 });
 let result=await fixture._handleDamageChatButton(m.id,m.flavor,{previewMissesOnly:true});
 assert.equal(result.noHit,true);assert.equal(result.targets[0].label,fail);
 assert.equal(m.writes,undefined);
 targetActor.system.abilities.mle.defense=10;
 assert.equal(await fixture._handleDamageChatButton(m.id,m.flavor,{previewMissesOnly:true}),undefined);
 targetActor.system.abilities.mle.defense=16;m.flags[S].conditionEdges={ambiguousTargets:true};
 assert.equal(await fixture._handleDamageChatButton(m.id,m.flavor,{previewMissesOnly:true}),undefined);
 delete m.flags[S].conditionEdges;
 m.flags[S].targets.push({uuid:'Scene.s.Token.missing'});
 assert.equal(await fixture._handleDamageChatButton(m.id,m.flavor,{previewMissesOnly:true}),undefined);
 assert.equal(notices,0);
 // v0.3.3: execute the actual preparation entry point with an invalid saved
 // Spider-Strike selection; no preview, roll, or damage card may be generated.
 sourceActor.items.set('owned',{id:'owned',type:'power',name:'Spider-Strike',system:{powerSet:'Spider-Powers'}});
 m.flags[S].itemId='owned';
 m.flags[S].targets=[{uuid:'Scene.s.Token.b'},{uuid:'Scene.s.Token.c'},{uuid:'Scene.s.Token.d'}];
 assert.equal(await fixture._handleDamageChatButton(m.id,m.flavor,{previewMissesOnly:true}),undefined);
 assert.equal(notices,0);
 assert.equal(await fixture._handleDamageChatButton(m.id,m.flavor,{previewMissesOnly:false}),undefined);
 assert.equal(notices,1);
});
