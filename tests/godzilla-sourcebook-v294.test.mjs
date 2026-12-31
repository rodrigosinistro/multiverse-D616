import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {hasBurrow,hasRestoringFactor,hasPlasmaPower,plasmaHealthDr,cadmiumTraitData,syncCadmiumWeakness} from '../scripts/godzilla-powers.mjs';
import {prepareD616Movement} from '../scripts/movement-calculator.mjs';
import {actorMovementForAction} from '../scripts/combat/turn-tracker-core.mjs';
import {nextRestoringFocus,processRecurringPowerTurn,restoreOutsideCombat} from '../scripts/ongoing-power-effects.mjs';
import {getElementalFantasticMetadata,applyElementalFantasticFromDamageMessage,postElementalFantasticConfirmation} from '../scripts/elemental-fantastic.mjs';
const SYS='multiverse-d616';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const catalog=JSON.parse(read('./fixtures/catalog-v302/powers.json')).items;
const traitCatalog=JSON.parse(read('./fixtures/catalog-v302/traits.json')).items;
const power=n=>structuredClone(catalog.find(i=>i.name===n));
const gm={id:'gm',isGM:true};
function world(){
  const messages=[];globalThis.game={user:gm,users:{activeGM:gm},settings:{get:()=>undefined},messages:new Map(),actors:[],scenes:[]};
  globalThis.foundry={utils:{escapeHTML:s=>s}};
  globalThis.ChatMessage={getSpeaker:({actor})=>({actor:actor.id}),create:async p=>messages.push(p)};
  globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{OWNER:3}};
  return messages;
}
function actor(id='a'){
  let idx=0;return {id,uuid:'Actor.'+id,name:id,documentName:'Actor',items:[],effects:[],flags:{},system:{focus:{value:15,max:20},health:{value:10,max:50},abilities:{vig:{value:3},agl:{value:5}},attributes:{rank:{value:3}},defaultElement:'',movement:{run:{value:5,active:true,noncom:5,calc:'rank'},burrow:{value:5,active:false,noncom:5}}},_source:{system:{size:'average',movement:{run:{value:5,noncom:5}}}},
    async update(changes){for(const [path,v] of Object.entries(changes)){let obj=this;const parts=path.split('.');for(const k of parts.slice(0,-1))obj=obj[k]??={};obj[parts.at(-1)]=v;}},
    getFlag(ns,k){return this.flags[ns]?.[k]},async setFlag(ns,k,v){(this.flags[ns]??={})[k]=v;},
    async createEmbeddedDocuments(type,payload){const records=payload.map(p=>({...structuredClone(p),id:'item'+ ++idx}));this[type==='Item'?'items':'effects'].push(...records);return records;},
    async deleteEmbeddedDocuments(type,ids){const k=type==='Item'?'items':'effects';this[k]=this[k].filter(i=>!ids.includes(i.id));},
    testUserPermission:()=>true
  };
}
test('catalog: both permanent powers exactly once; Basic and Rank 2; Cadmium trait matches the free grant',()=>{
  assert.equal(catalog.length,400);
  for(const [name,set,prereq] of [['Burrow','Super-Strength','Rank 2'],['Restoring Factor','Basic','']]){
    assert.equal(catalog.filter(i=>i.name===name).length,1);
    const p=power(name);assert.equal(p.system.powerSet,set);assert.equal(p.system.prerequisites,prereq);
    assert.equal(p.system.duration,'Permanent');assert.equal(p.system.action,'');assert.equal(p.system.cost,'');assert.equal(p.system.attack,false);
  }
  assert.equal(traitCatalog.filter(i=>i.name==='Weakness: Cadmium').length,1);
  assert.deepEqual(traitCatalog.find(i=>i.name==='Weakness: Cadmium').system,cadmiumTraitData().system);
});
test('Burrow follows effective Run including its noncombat speed and is unavailable if removed',()=>{
  world();const a=actor();a.items=[power('Burrow')];
  assert.ok(hasBurrow(a));prepareD616Movement(a.system,a);
  assert.equal(a.system.movement.burrow.value,18);
  assert.equal(a.system.movement.burrow.noncom,a.system.movement.run.noncom);
  assert.deepEqual(actorMovementForAction(a,'burrow'),{mode:'burrow',maximum:18});
  a.items=[];prepareD616Movement(a.system,a);
  assert.equal(a.system.movement.burrow.active,false);assert.equal(actorMovementForAction(a,'burrow').maximum,0);
});
test('Restoring Factor: Vigilance, cap, only ended own turn, no repeated recovery on duplicate or rewind',async()=>{
  const messages=world(),a=actor(),b=actor('b');a.items=[power('Restoring Factor')];
  assert.ok(hasRestoringFactor(a));assert.equal(nextRestoringFocus(a),18);
  const turns=[{id:'a',actor:a},{id:'b',actor:b}];
  const c={id:'c',started:true,round:1,turn:1,previous:{round:1,turn:0},turns,combatants:turns};game.combat=c;
  await processRecurringPowerTurn(c,{turn:1});assert.equal(a.system.focus.value,18);assert.equal(b.system.focus.value,15);
  await processRecurringPowerTurn(c,{turn:1});assert.equal(a.system.focus.value,18);
  c.previous={round:1,turn:1};c.round=2;c.turn=0;await processRecurringPowerTurn(c,{round:2,turn:0});assert.equal(a.system.focus.value,18);
  c.previous={round:2,turn:0};c.turn=1;await processRecurringPowerTurn(c,{turn:1});assert.equal(a.system.focus.value,20);
  await processRecurringPowerTurn(c,{turn:1});assert.equal(messages.length,2);
  c.previous={round:2,turn:1};c.turn=0;a.system.focus.value=10;await processRecurringPowerTurn(c,{turn:0});assert.equal(a.system.focus.value,10);
});
test('Restoring Factor narrative M respects combat, permission and maximum',async()=>{
  world();const a=actor();a.items=[power('Restoring Factor')];game.combat={started:true};
  assert.equal(await restoreOutsideCombat(a),false);game.combat=null;
  assert.ok(await restoreOutsideCombat(a));assert.equal(a.system.focus.value,18);
  assert.ok(await restoreOutsideCombat(a));assert.equal(a.system.focus.value,20);
  assert.equal(await restoreOutsideCombat(a),false);
  game.user={id:'player',isGM:false};a.testUserPermission=()=>false;a.system.focus.value=10;
  assert.equal(await restoreOutsideCombat(a),false);
});
test('Plasma DR only reduces the successful Fantastic Health hit, not ordinary, miss, Focus or other elements',()=>{
  const args={meta:{key:'plasma'},outcome:{success:true,fantastic:true},category:'health'};
  assert.deepEqual(plasmaHealthDr(4,args),{effectiveDr:2,ignored:2});
  assert.deepEqual(plasmaHealthDr(1,args),{effectiveDr:0,ignored:1});
  for(const changed of [{outcome:{success:true,fantastic:false}},{outcome:{success:false,fantastic:true}},{category:'focus'},{meta:{key:'fire'}},{enabled:false}])
    assert.deepEqual(plasmaHealthDr(4,{...args,...changed}),{effectiveDr:4,ignored:0});
});
test('Plasma grants exactly one free Cadmium trait, respects per-power override, removes only managed trait',async()=>{
  world();const a=actor();a.system.defaultElement='plasma';
  assert.equal(hasPlasmaPower(a),false);a.items=[power('Elemental Blast')];assert.ok(hasPlasmaPower(a));
  await Promise.all([syncCadmiumWeakness(a),syncCadmiumWeakness(a)]);assert.equal(a.items.filter(i=>i.type==='trait').length,1);
  a.items[0].system.element='fire';await syncCadmiumWeakness(a);assert.equal(a.items.filter(i=>i.type==='trait').length,0);
  a.items[0].system.element='plasma';await syncCadmiumWeakness(a);
  a.items.push({...cadmiumTraitData(),flags:{},id:'manual'});await syncCadmiumWeakness(a);
  assert.deepEqual(a.items.filter(i=>i.type==='trait').map(i=>i.id),['manual']);
  a.items.shift();await syncCadmiumWeakness(a);assert.equal(a.items[0].id,'manual');
});
test('New elements use per-target confirmed Fantastic, block/skip misses and do not duplicate',async()=>{
  for(const key of ['plasma','gravity']){
    const messages=world(),targets=[actor('a'),actor('b'),actor('c'),actor('d')];
    globalThis.fromUuid=async id=>targets.find(a=>a.uuid===id);
    const item=power('Elemental Blast');item.system.element='';const meta=getElementalFantasticMetadata(item,{system:{defaultElement:key}});
    assert.equal(meta.key,key);
    const entries=targets.map((a,i)=>({actorUuid:a.uuid,targetUuid:a.id,hit:i!==3,fantastic:i!==1}));
    const flags={[SYS]:{elementalFantastic:meta,damageApplication:{isFantastic:false,entries}}};
    const card={id:'card',flags,getFlag:(ns,k)=>flags[ns][k],async setFlag(ns,k,v){flags[ns][k]=v;}};
    const applied=await applyElementalFantasticFromDamageMessage(card,'full',new Set(['c']),new Set(),new Set(['a','b','c','d']));
    assert.deepEqual(applied.map(e=>e.targetUuid),['a']);
    assert.equal(targets[0].effects.length,key==='plasma'?1:0);
    if(key==='plasma')assert.deepEqual(targets[0].effects[0].statuses,['mmrpg.ablaze']);
    await postElementalFantasticConfirmation(card,applied);assert.equal(messages.length,1);
    assert.deepEqual(await applyElementalFantasticFromDamageMessage(card,'full',new Set(['c']),new Set(),new Set(['a','b','c','d'])),[]);
  }
});
test('Charactermancer, sheet, HUD and damage pipeline wire the new rules',()=>{
  const main=read('../multiverse-d616.mjs'),mancer=read('../apps/charactermancer/scripts/charactermancer.js'),hud=read('../scripts/native-action-hud.mjs');
  assert.match(main,/plasmaHealthDr\(piercing\.effectiveDr/);
  assert.match(main,/registerGodzillaPowerHooks\(\)/);
  assert.match(main,/burrow: \{ label:/);
  assert.match(main,/gravity: \{ label: "Gravity"/);
  assert.match(main,/plasma: \{ label: "Plasma"/);
  assert.match(mancer,/preparedTraits\.push\(cadmiumTraitData\(\)\)/);
  assert.match(mancer,/Object\.entries\(CONFIG\.MULTIVERSE_D616\.elements/);
  assert.match(hud,/restoring-factor-outside/);
});
