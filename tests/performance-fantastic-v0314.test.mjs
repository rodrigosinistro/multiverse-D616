import assert from 'node:assert/strict';
import test from 'node:test';
const S='multiverse-d616',events=new Map(),ready=[];
globalThis.Hooks={once(n,cb){if(n==='ready')ready.push(cb)},on(n,fn){events.set(n,[...(events.get(n)??[]),fn])}};
globalThis.document={addEventListener(){}};
globalThis.foundry={dice:{terms:{ParentheticalTerm:class ParentheticalTerm{}}},utils:{getProperty:(obj,path)=>path.split('.').reduce((v,p)=>v?.[p],obj),escapeHTML:String}};
const combat={id:'c',started:true,round:1,turn:0,scene:{id:'s'},flags:{[S]:{}},getFlag(s,k){return this.flags[s]?.[k];}};
const gm={id:'gm',isGM:true,active:true};
const messages=new Map();let sourceReads=0;
Object.defineProperty(messages,'contents',{get(){return [...this.values()]}});
for(let i=0;i<1000;i++)messages.set('u'+i,{id:'u'+i,getFlag(_s,k){if(k==='sourceMessageId')sourceReads++;}});
globalThis.game={user:gm,users:{activeGM:gm},combat,combats:new Map([['c',combat]]),messages};
const {stampFantasticAttackPosition}=await import('../scripts/fantastic-turn-misses.mjs');
const {FANTASTIC_LABELS}=await import('../scripts/fantastic-animations.mjs');
await import('../scripts/damage-reduction-helper.js');
const readyHandler=ready.find(f=>f.toString().includes('installFantasticTurnMisses'));
assert.ok(readyHandler);readyHandler();
class MarvelDie{constructor(n){this.results=[{result:n,active:true}];}}
const term=d=>({dice:[d],terms:[d]});
const roll=()=>({total:12,options:{},formula:'{1d6,1dm,1d6}',terms:[{rolls:[term({results:[{result:2,active:true}]}),term(new MarvelDie(1)),term({results:[{result:3,active:true}]})]}]});
const makeAttack=i=>({
 id:'a'+i,visible:true,isContentVisible:true,speaker:{scene:'s',actor:'a',token:'a'},flavor:'ability: Melee',
 rolls:[roll()],flags:{[S]:{ability:'mle',attackTarget:'mle',targets:[{uuid:'Scene.s.Token.b'}]}},
 getFlag(s,k){return this.flags[s]?.[k]},
 async setFlag(s,k,v){this.flags[s][k]=v;this.writes=(this.writes??0)+1;},
 async _handleDamageChatButton(_id,_flavor,opts){assert.deepEqual(opts,{previewMissesOnly:true});this.checks=(this.checks??0)+1;
 return {noHit:true,targets:[{targetUuid:'Scene.s.Token.b',label:FANTASTIC_LABELS.failure}]}}
});
const fire=(n,...args)=>{for(const f of events.get(n)??[])f(...args)};
const attacks=Array.from({length:5},(_,i)=>makeAttack(i));
await test('PERF-03: 5 fantastic misses read 1000 unrelated messages once, preserving all receipts',async()=>{
for(const a of attacks){stampFantasticAttackPosition(a,a.rolls[0],combat);messages.set(a.id,a);for(const f of events.get('createChatMessage')??[])f(a,{},gm.id);}
const transition=events.get('updateCombat').find(f=>f.toString().includes('isForwardFantasticTurn'));
combat.turn=1;
await transition(combat,{turn:1},{});
assert.ok(attacks.every(m=>m.writes===1&&m.checks===1));
assert.equal(sourceReads,1000);
console.log('Fantastic miss actual integrated checks:',{unrelatedMessages:1000,attacks:5,sourceMessageIdReads:sourceReads,receipts:attacks.reduce((n,m)=>n+m.writes,0)});
});
await test('PERF-03: a resolution arriving during asynchronous preview prevents the visual miss',async()=>{
 const transition=events.get('updateCombat').find(f=>f.toString().includes('isForwardFantasticTurn'));
 const attack=makeAttack(10), card={id:'d10',flags:{[S]:{sourceMessageId:attack.id}},getFlag(s,k){return this.flags[s]?.[k]}};
 stampFantasticAttackPosition(attack,attack.rolls[0],combat);messages.set(attack.id,attack);fire('createChatMessage',attack,{},gm.id);
 messages.set(card.id,card);fire('createChatMessage',card,{},gm.id);
 const preview=attack._handleDamageChatButton;
 attack._handleDamageChatButton=async function(...args){
   const result=await preview.apply(this,args);
   card.flags[S].mmdrResolved=true;fire('updateChatMessage',card,{flags:{[S]:{mmdrResolved:true}}},{},gm.id);
   return result;
 };
 combat.turn=2;await transition(combat,{turn:2},{});
 assert.equal(attack.checks,1);assert.equal(attack.writes,undefined);assert.equal(sourceReads,1000);
});
