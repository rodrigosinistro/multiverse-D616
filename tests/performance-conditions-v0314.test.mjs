import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
const S='multiverse-d616',data=JSON.parse(await readFile(new URL('../data/conditions.json',import.meta.url),'utf8'));
const hooks=new Map();
globalThis.Hooks={on(n,fn){hooks.set(n,[...(hooks.get(n)??[]),fn]);},once(n,fn){this.on(n,fn)}};
globalThis.window={addEventListener(){}};
globalThis.document={addEventListener(){},getElementById(){return null;},querySelector(){return {}}};
globalThis.FormApplication=class {};
let custom='';
globalThis.game={system:{id:S,version:'0.3.14'},user:{id:'gm',isGM:true},settings:{get(_s,k){return k==='customConditions'?custom:'';},register(){},registerMenu(){}},actors:[]};
globalThis.canvas={tokens:{controlled:[]}};
globalThis.CONFIG={statusEffects:{}};
globalThis.requestAnimationFrame=()=>{};
let fetches=0,parses=0,toggles=0;
const deferred=()=>{let resolve,reject;const promise=new Promise((r,j)=>{resolve=r;reject=j});return {promise,resolve,reject}};
const gate=deferred();
globalThis.fetch=async ()=>{fetches++;await gate.promise;return {async json(){parses++;return structuredClone(data)}}};
await import('../scripts/conditions-hud.js');
const {conditionReference}=await import('../scripts/condition-reference.mjs');
const actors=Array.from({length:10},(_,i)=>({id:'a'+i,uuid:'Actor.a'+i,system:{health:{value:10},focus:{value:10}},statuses:new Set(),effects:[],async toggleStatusEffect(){toggles++}}));
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const id=data.conditions[0].id;
await test('PERF-07: ready, canvas and ten concurrent status evaluations share one initial catalogue load',async()=>{
 game.actors=actors;
 const jobs=(hooks.get('ready')??[]).map(h=>h());
 for(const h of hooks.get('canvasReady')??[])h();
 jobs.push(...actors.map(a=>MMRPG_CHUD.applyFromStats(a)));
 await tick();assert.equal(fetches,1);
 gate.resolve();await Promise.all(jobs);await tick();
 assert.equal(parses,1);assert.equal(toggles,0);
 assert.equal(Object.keys(CONFIG.statusEffects).length,data.conditions.length);
 console.log('Initial catalogue:',{actors:10,fetches,parses,toggles});
});
await test('PERF-08: unchanged catalogue preserves reference identity without toggling statuses',async()=>{
 const initial=conditionReference(id);assert.ok(initial);
 for(let i=0;i<20;i++){await MMRPG_CHUD.applyFromStats(actors[i%actors.length]);assert.equal(conditionReference(id),initial);}
 assert.equal(fetches,1);assert.equal(toggles,0);
 // Forced palette reassertion restores status configuration without rebuilding shared text.
 CONFIG.statusEffects.foreign={id:'foreign'};
 for(const h of hooks.get('canvasReady'))h();await tick();
 assert.equal(CONFIG.statusEffects.foreign,undefined);
 assert.equal(conditionReference(id),initial);
});
await test('PERF-07/08: world overrides update references only for the newest generation, even when old fetch completes last',async()=>{
 const init=hooks.get('init').find(h=>h.toString().includes('__mmrpg_refreshConditions'));assert.ok(init);init();
 const update=hooks.get('updateSetting').find(h=>h.toString().includes('__mmrpg_refreshConditions'));assert.ok(update);
 const old=deferred(),newest=deferred(),queue=[old,newest];
 globalThis.fetch=async ()=>{fetches++;const next=queue.shift();await next.promise;return {async json(){parses++;return structuredClone(data)}}};
 custom=JSON.stringify([{...data.conditions[0],name:'Primeira'}]);update({key:S+'.customConditions'});
 const oldEvaluation=MMRPG_CHUD.applyFromStats(actors[0]);
 custom=JSON.stringify([{...data.conditions[0],name:'Última'}]);update({key:S+'.customConditions'});
 newest.resolve();await MMRPG_CHUD.applyFromStats(actors[1]);await tick();
 const current=conditionReference(id);assert.equal(current.name,'Última');assert.equal(CONFIG.statusEffects[id].name,'Última');
 old.resolve();await oldEvaluation;await tick();
 assert.equal(conditionReference(id),current);assert.equal(CONFIG.statusEffects[id].name,'Última');
 assert.equal(fetches,3);assert.equal(parses,3);assert.equal(toggles,0);
});
await test('PERF-10: sidebar replacement disconnects old observers and observes new nodes without duplicate observers',async()=>{
 const oldTabs={id:'sidebar-tabs',generation:1},oldSidebar={id:'sidebar',generation:1};
 const newTabs={id:'sidebar-tabs',generation:2},newSidebar={id:'sidebar',generation:2};
 let nodes=new Map([[oldTabs.id,oldTabs],[oldSidebar.id,oldSidebar]]);
 const observed=[],disconnected=[];
 class Observer {constructor(fn){this.fn=fn}observe(node){observed.push(node);this.node=node}disconnect(){disconnected.push(this.node);this.node=null}}
 globalThis.MutationObserver=Observer;globalThis.ResizeObserver=Observer;
 document.getElementById=id=>nodes.get(id);
 for(const h of hooks.get('canvasReady'))h();await tick();
 assert.deepEqual(observed,[oldTabs,oldSidebar]);
 nodes=new Map([[newTabs.id,newTabs],[newSidebar.id,newSidebar]]);
 for(const h of hooks.get('renderSidebar'))h();
 for(const h of hooks.get('canvasReady'))h();await tick();
 assert.deepEqual(observed,[oldTabs,oldSidebar,newTabs,newSidebar]);assert.deepEqual(disconnected,[oldTabs,oldSidebar]);
 nodes=new Map();for(const h of hooks.get('renderSidebar'))h();
 assert.deepEqual(disconnected,[oldTabs,oldSidebar,newTabs,newSidebar]);
});
