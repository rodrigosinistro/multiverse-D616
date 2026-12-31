import assert from 'node:assert/strict';
import test from 'node:test';
globalThis.Hooks={on(){},once(){}};
const {listNetworkResistanceShortcuts,observeNetworkResistanceHudMessage,NETWORK39,RESIST39,RESIST_DONE39}=await import('../scripts/native-priority-lot39.mjs');
const S='multiverse-d616',player={id:'player',isGM:false},gm={id:'gm',isGM:true,active:true};
let reads=0,collectionReads=0;
const unrelated=Array.from({length:1200},(_,i)=>({id:'chat'+i,getFlag(_s,k){if(k===RESIST39)reads++;return undefined}}));
const docs=new Map(unrelated.map(m=>[m.id,m]));
Object.defineProperty(docs,'contents',{get(){collectionReads++;return [...docs.values()]}});
globalThis.game={user:player,users:{activeGM:gm},combat:null,messages:docs};
const actor={id:'hero',uuid:'Actor.hero',type:'character',statuses:new Set(),testUserPermission:u=>u.id===player.id,
 effects:Array.from({length:3},(_,i)=>({id:'e'+i,disabled:false,flags:{[S]:{[NETWORK39]:{version:1,target:{uuid:'Actor.hero'},source:{uuid:'Actor.telepath'+i},sourceEffectId:'src'+i,tn:14}}}}))};
await test('PERF-02: network resistance reads history once and not for every marker/snapshot',()=>{
for(let i=0;i<10;i++) {
 const result=listNetworkResistanceShortcuts(actor);
 assert.equal(result.length,3);assert.ok(result.every(x=>x.reason===null));
}
assert.equal(reads,1200);assert.equal(collectionReads,1);
console.log('Network resistance HUD:',{messages:1200,markers:3,snapshots:10,collectionReads,flagReads:reads});
});
await test('PERF-02: creation, reassignment, resolution, deletion and permission changes are reflected without a full scan',()=>{
const doc={id:'pending',speaker:{actor:'hero'},author:player,flags:{[S]:{[RESIST39]:{version:1,target:{uuid:actor.uuid},markerId:'e1',turn:null}}}};
docs.set(doc.id,doc);observeNetworkResistanceHudMessage(doc);
const pending=listNetworkResistanceShortcuts(actor);
assert.equal(pending.filter(x=>x.reason?.includes('aguardando')).length,1);
doc.flags[S][RESIST39].markerId='e2';observeNetworkResistanceHudMessage(doc);
assert.match(listNetworkResistanceShortcuts(actor).find(x=>x.id==='e2').reason,/aguardando/);
doc.flags[S][RESIST_DONE39]='resolved';observeNetworkResistanceHudMessage(doc);
assert.ok(listNetworkResistanceShortcuts(actor).every(x=>x.reason===null));
delete doc.flags[S][RESIST_DONE39];
doc.author={id:'intruder'};observeNetworkResistanceHudMessage(doc);
assert.ok(listNetworkResistanceShortcuts(actor).every(x=>x.reason===null));
doc.author=player;observeNetworkResistanceHudMessage(doc);
assert.ok(listNetworkResistanceShortcuts(actor).some(x=>x.reason));
docs.delete(doc.id);observeNetworkResistanceHudMessage(doc,{deleted:true});
assert.ok(listNetworkResistanceShortcuts(actor).every(x=>x.reason===null));
assert.equal(collectionReads,1);assert.equal(reads,1200);
assert.deepEqual(listNetworkResistanceShortcuts(actor,{id:'intruder',isGM:false}),[]);
});
