import test from 'node:test';
import assert from 'node:assert/strict';
import {karmaRecoveryAmount,karmaRecoveryDelta,karmaReach,submitKarma} from '../scripts/karma-hud.mjs';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Karma: example errata, ordinary recovery, failure and negative ability',()=>{
 assert.equal(karmaRecoveryAmount({success:true,fantastic:true,marvel:1,rank:4,ability:3}),54);
 assert.equal(karmaRecoveryAmount({success:true,marvel:4,rank:3,ability:2}),14);
 assert.equal(karmaRecoveryAmount({success:false,fantastic:true,marvel:1,rank:4,ability:3}),0);
 assert.equal(karmaRecoveryAmount({success:true,marvel:2,rank:1,ability:-3}),0);
});
test('Karma: capped, negative Health, over-max Focus not reduced',()=>{
 assert.equal(karmaRecoveryDelta({value:85,max:90},20),5);
 assert.equal(karmaRecoveryDelta({value:-5,max:90},54),54);
 assert.equal(karmaRecoveryDelta({value:130,max:120},54),0);
});
test('Karma: adjacent tokens and extended reach',()=>{
 assert.equal(karmaReach({x:0,y:0,width:1,height:1},{x:100,y:0,width:1,height:1},{grid:{size:100}}),1);
 assert.equal(karmaReach({x:0,y:0,width:2,height:2},{x:200,y:0,width:1,height:2},{grid:{size:100}}),1);
});
test('Karma: integration in both HUDs, old prompt, no retroactive rolls',()=>{
 assert.match(read('scripts/native-action-hud.mjs'),/karma\.dataset\.action='karma'/);
 assert.match(read('scripts/native-action-hud.mjs'),/openKarmaDialog\(this\.selectedActor,this\.hudActionToken\)/);
 assert.match(read('scripts/conditions-hud.js'),/await submitKarma\(actor,/);
 assert.match(read('multiverse-d616.mjs'),/registerKarmaHooks\(\)/);
 assert.match(read('multiverse-d616.mjs'),/chatMessage\.getFlag\(M616_SYSTEM_ID,'nativeKarmaRecovery'\)/);
});
function fakeActor(){return {id:'a',uuid:'Actor.a',name:'A',type:'character',system:{karma:{value:2},health:{value:10,max:90},focus:{value:10,max:90},abilities:{res:{value:3},vig:{value:2}},attributes:{rank:{value:4}}},getRollData(){return this.system},async update(changes){for(const [key,val] of Object.entries(changes)){const [,pool,field]=key.split('.');this.system[pool][field]=val;}}};}
test('Karma: live spend, successful Fantastic, capped, failure spends, no double use',async()=>{
 const actor=fakeActor(),messages=[];
 globalThis.game={user:{id:'gm',isGM:true},users:{},settings:{get:()=>true}};
 globalThis.ChatMessage={getSpeaker:()=>({}),create:async m=>messages.push(m)};
 globalThis.CONFIG={Dice:{MarvelMultiverseRoll:class {constructor(){this.total=16;this.isFantastic=true;this.dice=[{}, {result:1},{}];}async evaluate(){}async toMessage(m){messages.push(m);}}}};
 await submitKarma(actor,'health');assert.equal(actor.system.health.value,64);assert.equal(actor.system.karma.value,1);
 await submitKarma(actor,'edge');assert.equal(actor.system.karma.value,0);
 await assert.rejects(submitKarma(actor,'trouble'),/Sem Karma/);
 assert.equal(messages.length,3);
});
test('Karma: assisted Focus uses beneficiary scores and payer action, failure spends, denial does not spend',async()=>{
 const payer=fakeActor(),target=fakeActor(); target.id='b';target.uuid='Actor.b';target.name='B';target.system.focus.value=-5;target.system.attributes.rank.value=2;target.system.abilities.vig.value=4;
 const scene={id:'s',grid:{size:100}};const source={id:'s1',actor:payer,parent:scene,x:0,y:0},recipient={id:'t1',actor:target,parent:scene,x:500,y:0};
 let spent=0,approved=true,rollTotal=13;const combatant={id:'c',actor:payer,tokenId:source.id,token:source};
 globalThis.game={user:{id:'gm',isGM:true},users:{},combat:{id:'fight',started:true,round:1,turn:0,combatant},settings:{get:(_s,k)=>k==='automation_turnActions'},multiverseD616:{turnTracker:{getState:()=>({actionUsed:spent,actionMax:2}),consumeAction:async()=>{spent++;return true;}}}};
 globalThis.foundry={applications:{api:{DialogV2:{confirm:async()=>approved}}}};
 globalThis.ChatMessage={getSpeaker:()=>({}),create:async()=>{}};
 globalThis.CONFIG={Dice:{MarvelMultiverseRoll:class {constructor(formula,data){assert.match(formula,/@vig.value/);assert.equal(data.abilities.vig.value,4);this.total=rollTotal;this.isFantastic=false;this.dice=[{}, {result:4},{}];}async evaluate(){}async toMessage(){}}}};
 approved=false;await submitKarma(payer,'focus',{token:source,targetToken:recipient});assert.equal(spent,0);assert.equal(payer.system.karma.value,2);
 approved=true;await submitKarma(payer,'focus',{token:source,targetToken:recipient});assert.equal(target.system.focus.value,7);assert.equal(target.system.karma.value,2);assert.equal(payer.system.karma.value,1);assert.equal(spent,1);
 target.system.focus.value=-1;rollTotal=8;await submitKarma(payer,'focus',{token:source,targetToken:recipient});assert.equal(target.system.focus.value,-1);assert.equal(spent,2);assert.equal(payer.system.karma.value,0);
});
