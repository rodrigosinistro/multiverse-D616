import test from 'node:test';
import assert from 'node:assert/strict';
import {hudResourceOnlyChange} from '../scripts/hud-refresh-scope.mjs';

const hooks = new Map();
globalThis.Hooks = {once(){}, on(name,fn){hooks.set(name,[...(hooks.get(name)??[]),fn]);}};
globalThis.window = {innerWidth:1600,innerHeight:900,addEventListener(){}};
globalThis.game = {user:{isGM:true,id:'gm'},combat:null,messages:new Map(),
  settings:{get:(_sys,key)=>key==='nativeActionHudPersistent'||key==='nativeActionHudEnabled'},
  i18n:{localize:key=>key}};
globalThis.canvas = {scene:{id:'scene',tokens:[]},tokens:{controlled:[]}};
const {NativeActionHud} = await import('../scripts/native-action-hud.mjs');
const system='multiverse-d616';
function actorFixture(items=[]) {
  return {id:'hero',uuid:'Actor.hero',name:'Hero',img:'hero.webp',items,effects:[],statuses:new Set(),
    system:{attributes:{rank:{value:3}},abilities:{res:{value:3},vig:{value:4}},
      health:{value:60,max:90},focus:{value:40,max:60},karma:{value:2}}};
}
function select(actor) {canvas.tokens.controlled=[{actor,document:{id:'token',parent:canvas.scene}}];}
function power(name,extra={}) {return {id:name,name,type:'power',system:{duration:'Permanent',...extra}};}
function hudFixture(actor) {game.combat=null;select(actor);hooks.clear();return new NativeActionHud();}
function fire(name,...args){for (const fn of hooks.get(name)??[]) fn(...args);}
function node(){
  return {children:[],dataset:{},classList:{add(){},remove(){}},append(...items){this.children.push(...items)},
    appendChild(item){this.children.push(item)},setAttribute(){},removeAttribute(){},style:{}};
}
globalThis.document={createElement:node};

test('resource-only classification is narrow and handles Foundry nested and dotted changes',()=>{
  for(const value of [
    {'system.health.value':30}, {system:{focus:{value:10,max:60}}}, {'system.health':{max:90,value:45}},
    {_id:'hero',_stats:{modifiedTime:5},'system.focus.value':0},
  ]) assert.equal(hudResourceOnlyChange(value),true,JSON.stringify(value));
  for(const value of [
    undefined,{}, {_id:'hero'}, {system:{}}, {'system.health.value':NaN}, {'system.focus.value':null},
    {system:{health:{value:0,other:8}}}, {'system.health.value':20,ownership:{player:0}},
    {'system.focus.value':0,flags:{[system]:{power:true}}}, {system:{abilities:{res:{value:2}}}},
    {'system.health.-=value':null}, {'system.health.value':'20'},
  ]) assert.equal(hudResourceOnlyChange(value),false,JSON.stringify(value));
});

test('selected actor Health/Focus updates request lightweight render, while mixed changes and effects remain full',()=>{
  const actor=actorFixture(),hud=hudFixture(actor),calls=[];
  hud.scheduleRender=force=>calls.push(force);
  fire('updateActor',actor,{'system.health.value':50});
  fire('updateActor',actor,{system:{focus:{value:20}}});
  fire('updateActor',actor,{'system.health.value':0,flags:{}});
  fire('updateActor',actor,{name:'new'});
  fire('updateItem',{parent:actor});
  fire('updateActiveEffect',{parent:actor});
  fire('updateActor',{id:'other',uuid:'Actor.other'},{'system.focus.value':4});
  assert.deepEqual(calls,[false,false,true,true,true,true]);
});

test('same per-render snapshot feeds signature and actual shortcuts; resource transitions and temporary effects remain observable',()=>{
  const items=[power('Healing Factor'),power('Restoring Factor',{powerSet:'Basic'}),
    power('Energy Absorption',{duration:'Concentration'})];
  let scans=0;
  items.filter=function(...args){scans++;return Array.prototype.filter.apply(this,args)};
  const actor=actorFixture(items),hud=hudFixture(actor);
  const snapshot=hud.readShortcutSnapshot(actor);
  const initial=hud.signature(actor,'powers',false,snapshot,null);
  const body=node();
  hud.renderPowers(body,actor,snapshot);
  assert.equal(scans,1,'only one enumeration of filtered actor HUD items for signature and shortcut rendering');
  const actions=body.children.map(n=>n.dataset.action);
  assert.ok(actions.includes('healing-factor-outside'));
  assert.ok(actions.includes('restoring-factor-outside'));
  assert.ok(actions.includes('power'));
  actor.system.health.value=65;actor.system.focus.value=42;
  assert.equal(hud.signature(actor,'powers',false),initial,'ordinary resource changes do not alter commands');
  actor.system.health.value=90;
  const healed=hud.signature(actor,'powers',false);
  assert.notEqual(healed,initial);
  const one=node();hud.renderPowers(one,actor);
  assert.ok(!one.children.some(n=>n.dataset.action==='healing-factor-outside'));
  assert.ok(one.children.some(n=>n.dataset.action==='restoring-factor-outside'));
  actor.system.focus.value=60;
  const full=hud.signature(actor,'powers',false);
  assert.notEqual(full,healed);
  const both=node();hud.renderPowers(both,actor);
  assert.ok(!both.children.some(n=>n.dataset.action==='restoring-factor-outside'));
  actor.statuses.add('mmrpg.bleeding');
  assert.notEqual(hud.signature(actor,'powers',false),full);
  const cond=node();hud.renderPowers(cond,actor);
  assert.ok(cond.children.some(n=>n.dataset.action==='condition-recovery'));
  actor.flags={[system]:{energyAbsorptionCredit:{remaining:8}}};
  const blocked=hud.signature(actor,'powers',false);
  const locked=node();hud.renderPowers(locked,actor);
  assert.equal(locked.children.find(n=>n.dataset.itemId==='Energy Absorption').disabled,true);
  assert.match(locked.children.find(n=>n.dataset.itemId==='Energy Absorption').title,/8 Focus/);
  actor.flags[system].energyAbsorptionCredit.remaining=0;
  assert.notEqual(hud.signature(actor,'powers',false),blocked);
  const unlocked=node();hud.renderPowers(unlocked,actor);
  assert.equal(unlocked.children.find(n=>n.dataset.itemId==='Energy Absorption').disabled,false);
  actor.system.health.value=40;actor.system.focus.value=20;
  game.combat={started:true,round:1,turn:0,turns:[]};
  const inCombat=hud.readShortcutSnapshot(actor);
  assert.equal(inCombat.naturalHealing,false);
  assert.equal(inCombat.restoring,false);
  game.combat=null;
});

test('lightweight persistent HUD updates retain grid and avoid repeated sizing, but detect changed width',async()=>{
  const actor=actorFixture(),hud=hudFixture(actor);
  let gridWrites=0,rectangleReads=0,profileUpdates=0,statusUpdates=0,sizeCalls=0;
  const buttons=Array.from({length:25},()=>({style:{removeProperty(){gridWrites++}}}));
  const body={clientWidth:230,dataset:{shortcuts:"25"},style:{setProperty(){gridWrites++}},
    querySelectorAll(sel){return sel.includes('slot-empty')?[]:buttons}};
  const root={isConnected:true,style:{setProperty(){sizeCalls++}},querySelector(sel){return sel.includes('__body')?body:null},
    getBoundingClientRect(){rectangleReads++;return {width:670}}};
  hud.root=root;hud.updatePersistentProfile=()=>profileUpdates++;hud.updateHud3Status=()=>statusUpdates++;
  hud.applyPersistentSize(body);
  hud.reflowPersistentHotbar(body);
  assert.equal(body.dataset.visibleColumns,'5');assert.equal(body.dataset.visibleRows,'5');
  hud._lastSignature=hud.signature(actor,'powers',false);
  gridWrites=0;sizeCalls=0;
  for(let i=0;i<20;i++){actor.system.health.value=i+40;await hud.render();}
  assert.equal(profileUpdates,20);assert.equal(statusUpdates,20);
  assert.equal(sizeCalls,0);assert.equal(gridWrites,0);assert.equal(rectangleReads,0);
  body.clientWidth=145;await hud.render();
  assert.equal(body.dataset.visibleColumns,'3');assert.equal(body.dataset.visibleRows,'9');
  assert.equal(gridWrites,52,'actual changed width reflows all commands once');
  const oldSetting=game.settings.get;
  game.settings.get=(sys,key)=>key==='nativeActionHudPersistentSize'?{width:600,height:260}:oldSetting(sys,key);
  await hud.render();
  assert.equal(sizeCalls,2,'changed saved geometry must still be applied');
  game.settings.get=oldSetting;
});
