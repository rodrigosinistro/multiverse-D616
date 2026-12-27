import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerD616MovementActions} from '../scripts/combat/native-movement-actions.mjs';
import {combatantMovementMaximum,sanitizeTurnState} from '../scripts/combat/turn-tracker-core.mjs';
import {distanceStatus} from '../scripts/combat/native-distance-core.mjs';
import {hudMovementSnapshot} from '../scripts/hud3-presentation.mjs';
import {hudResourceState} from '../scripts/combat/hud-resource-state.mjs';
const src=path=>readFileSync(new URL(path,import.meta.url),'utf8');
const special=['glide','swingline','levitation'];
const labels=['Planar','Balanço','Levitação'];
const actor=()=>({id:'zima',uuid:'Actor.zima',effects:[],system:{movement:{
 run:{value:6,noncom:6,active:true},flight:{value:90,noncom:4500,active:true},
 glide:{value:12,noncom:12,active:true},swingline:{value:18,noncom:18,active:true},
 levitation:{value:6,noncom:6,active:true},
}}});
const config=()=>({walk:{label:'Caminhada',order:0},fly:{label:'Voo',order:1},swim:{label:'Natação',order:2},
 burrow:{label:'Escavação',order:3},crawl:{label:'Rastejar',order:4},climb:{label:'Escalada',order:5},
 jump:{label:'Pulo',order:6},blink:{label:'Teleporte',order:7,teleport:true}});

test('registers 3 valid Foundry movement descriptors at system init; no native mode changes',()=>{
 const actions=config(),prior=structuredClone(actions);
 assert.deepEqual(registerD616MovementActions(actions),special);
 for(const key of Object.keys(prior))assert.deepEqual(actions[key],prior[key]);
 for(const [i,key] of special.entries()){
  const d=actions[key];
  assert.equal(d.label,labels[i]);assert.equal(typeof d.canSelect,'function');
  assert.equal(d.measure,true);assert.equal(d.visualize,true);assert.equal(d.teleport,false);
  assert.equal(d.walls,'move');assert.equal(d.terrainAction,'fly');
  assert.ok(d.order>actions.fly.order&&d.order<actions.swim.order);
 }
 const main=src('../multiverse-d616.mjs');
 assert.match(main,/Hooks\.once\("init",[\s\S]*?CONFIG\.MULTIVERSE_D616 = MULTIVERSE_D616;\s*registerD616MovementActions\(\);/);
});
test('idempotent, preserves a mode registered by a module, absent API is harmless',()=>{
 const actions=config(),other={label:'External',order:20};
 actions.glide=other;
 assert.deepEqual(registerD616MovementActions(actions),['swingline','levitation']);
 assert.equal(actions.glide,other);
 const lev=actions.levitation;
 assert.deepEqual(registerD616MovementActions(actions),[]);
 assert.equal(actions.levitation,lev);
 assert.deepEqual(registerD616MovementActions(null),[]);
});
test('only own capability can select, not zero speed or missing actor',()=>{
 const actions=config();registerD616MovementActions(actions);
 const a=actor(),token={actor:a};
 for(const key of special)assert.equal(actions[key].canSelect(token),true);
 a.system.movement.glide.active=false;
 a.system.movement.swingline.value=0;
 delete a.system.movement.levitation;
 for(const key of special){assert.equal(actions[key].canSelect(token),false);assert.equal(actions[key].canSelect({actor:null}),false);}
});
test('prototype and synthetic token actor accessor supported without document updates',()=>{
 const actions=config();registerD616MovementActions(actions);
 const prototype={get actor(){return actor();}};
 const a=actor(),synthetic={actor:a,movementAction:'walk'};
 assert.equal(actions.glide.canSelect(prototype),true);
 assert.equal(actions.levitation.canSelect(synthetic),true);
 assert.equal(synthetic.movementAction,'walk');
});
test('Munnopor prevents selecting both web modes even if prepared data is stale',()=>{
 const actions=config();registerD616MovementActions(actions);
 const a=actor();a.effects=[{flags:{'multiverse-d616':{nativeMunnoporRegionId:'fog'}}}];
 assert.equal(actions.glide.canSelect({actor:a}),false);
 assert.equal(actions.swingline.canSelect({actor:a}),false);
 assert.equal(actions.levitation.canSelect({actor:a}),true);
});
test('selection drives the existing tracker, distance preview and HUD with same speed and no reset',()=>{
 const actions=config();registerD616MovementActions(actions);
 const a=actor(),document={id:'t',actor:a,parent:{id:'s'},isOwner:true,movementAction:'walk'};
 const token={id:'t',actor:a,document,isOwner:true},cb={id:'cb',actor:a,tokenId:'t',token:document,sceneId:'s',getFlag(){return null}};
 const combat={started:true,scene:{id:'s'},combatants:[cb]};
 const raw={movementUsed:2,actionUsed:0,reactionUsed:0};
 const tracker={getState:c=>sanitizeTurnState(raw,combatantMovementMaximum(c))};
 for(const [i,key] of special.entries()){
  assert.equal(actions[key].canSelect(document),true);
  document.movementAction=key; // committed native selection, simulated
  const max=[12,18,6][i];
  assert.equal(combatantMovementMaximum(cb),max);
  const info=distanceStatus({actor:a,action:key,used:2,proposal:3,token:document});
  assert.deepEqual(info,{mode:key,maximum:max,used:2,proposal:3,remaining:max-5,exceeds:false});
  const mode=hudMovementSnapshot(a,token,combat,actions);
  assert.equal(mode.label,labels[i]);assert.equal(mode.icon,actions[key].icon);
  const resources=hudResourceState({actor:a,token,combat,tracker});
  assert.equal(resources.mode,key);assert.equal(resources.maximum,max);assert.equal(resources.remaining,max-2);
  assert.equal(tracker.getState(cb).movementUsed,2);
 }
 document.movementAction='fly';
 assert.equal(combatantMovementMaximum(cb),90);
 document.movementAction='walk';
 assert.equal(combatantMovementMaximum(cb),6);
});
test('removing a granted capability keeps zero budget while selected',()=>{
 const a=actor(),actions=config();registerD616MovementActions(actions);
 const doc={actor:a,movementAction:'glide'};
 a.system.movement.glide.active=false;
 assert.equal(actions.glide.canSelect(doc),false);
 assert.equal(combatantMovementMaximum({actor:a,token:doc}),0);
 assert.equal(distanceStatus({actor:a,action:'glide',proposal:1}).exceeds,true);
 assert.equal(doc.movementAction,'glide'); // no automatic token write
});
test('Speed sheet retains combat/noncombat values and gives every label/value a common grid',()=>{
 const hbs=src('../templates/actor/actor-character-sheet.hbs');
 assert.match(hbs,/mm-stat-block -speed/);
 assert.match(hbs,/mm-speed-name">\{\{mvmnt.label\}\}:/);
 assert.match(hbs,/mm-speed-value">\s*\{\{#if @root.showCombatMovement\}\}\s*\{\{mvmnt.value\}\}\s*\{\{else\}\}\s*\{\{mvmnt.noncom\}\}/);
 const css=src('../css/multiverse-d616.css');
 assert.match(css,/\.mm-speed-fields \{[^}]*grid-template-columns: minmax\(0, 1fr\) max-content;/);
 assert.match(css,/\.mm-speed-fields \.mm-speed-row \{\s*display: contents;/);
 assert.match(css,/\.mm-speed-fields \.mm-speed-value \{[^}]*text-align: right;/);
});
