import test from 'node:test';
import assert from 'node:assert/strict';

const events=new Map(),timers=[];
const hooks={on(name,fn){events.set(name,[...(events.get(name)??[]),fn]);},once(name,fn){this.on(name,fn)}};
globalThis.Hooks=hooks;
const emit=(name,...args)=>{for(const fn of events.get(name)??[])fn(...args)};
globalThis.window={innerWidth:1600,innerHeight:900,addEventListener(){},setTimeout(fn){timers.push(fn);return timers.length}};
globalThis.requestAnimationFrame=fn=>fn();
globalThis.foundry={utils:{escapeHTML:String,hasProperty(object,path){return path.split('.').reduce((o,k)=>o?.[k],object)!==undefined;}}};
const content={innerHTML:'',querySelector(){return null}};
const popup={hidden:false,classList:{contains(){return false}},style:{},querySelector(sel){return sel.includes('popup-content')?content:null}};
globalThis.document={getElementById(id){return id==='m616-turn-tracker-window'?popup:null}};
globalThis.canvas={scene:{id:'scene'}};
let stateReads=0,rosterReads=0,userLookups=0,socketHandler;
const actors=Array.from({length:12},(_,i)=>({id:'a'+i,uuid:'Actor.a'+i,name:'Hero '+i,items:[],effects:[],
  system:{movement:{run:{value:6}},abilities:{}}}));
const members=actors.map((actor,i)=>({id:'c'+i,actor,tokenId:'tok'+i,name:actor.name,initiative:20-i,
  token:{id:'tok'+i,texture:{src:'icons/svg/mystery-man.svg'},movementAction:'walk'},
  hidden:false,defeated:false,state:{actionUsed:0,reactionUsed:0,movementUsed:0},
  getFlag(_sys,key){if(key==='turnTracker'){stateReads++;return this.state;}return null;}}));
const collection=new Map(members.map(c=>[c.id,c]));
const combat={id:'test',started:true,round:1,turn:0,combatant:members[0],scene:{id:'scene'},turns:members,
  get combatants(){rosterReads++;return collection;},getFlag(){return null}};
for(const c of members)c.combat=combat;
const gm={id:'gm',isGM:true,active:true};
globalThis.game={ready:true,system:{id:'multiverse-d616'},user:gm,combat,
  users:{find(){return null;},get(id){userLookups++;return id==='gm'?gm:null;}},
  settings:{get(_sys,key){return key==='compactCombatHUD';}},
  socket:{on(_channel,fn){socketHandler=fn;}}};
await import('../scripts/combat/turn-tracker.mjs');
const flush=()=>{while(timers.length)timers.shift()();};
emit('ready');
const tracker=game.multiverseD616.turnTracker;

test('hidden detailed tracker avoids scanning roster while mechanical hooks stay installed',()=>{
  assert.equal(popup.hidden,true);
  rosterReads=stateReads=0;
  for(let i=0;i<30;i++){
    emit('updateActor',actors[0],{system:{focus:{value:20}}});
    emit('updateItem',{parent:actors[0]});
    emit('createActiveEffect',{parent:actors[0]});
    emit('updateToken',{id:'tok0',parent:{id:'scene'}},{name:'Hero'});
  }
  flush();
  assert.equal(rosterReads,0);assert.equal(stateReads,0);
  assert.ok(events.get('moveToken')?.length);
  assert.ok(events.get('preUpdateCombat')?.length);
  assert.ok(events.get('combatStart')?.length);
});

test('open detailed tracker reads each live state once and still displays updates, trait changes and visibility',()=>{
  stateReads=0;
  tracker.openWindow();
  flush();
  assert.equal(stateReads,12);
  assert.match(content.innerHTML,/Rodada 1 · Turno 1/);
  assert.match(content.innerHTML,/Hero 11/);
  members[0].state.actionUsed=1;
  stateReads=0;
  emit('updateCombatant',members[0],{flags:{'multiverse-d616':{turnTracker:{actionUsed:1}}}});
  flush();
  assert.equal(stateReads,12);
  assert.match(content.innerHTML,/m616-popup-resource is-exhausted/);
  // Actor/item/effect hooks remain active even when a remote trait changes the maximum.
  actors[0].items.push({type:'trait',name:'Combat Reflexes'});
  emit('createItem',{parent:actors[0]});
  flush();
  assert.match(content.innerHTML,/0 de 2 usados/);
  game.user={id:'player',isGM:false};
  members[11].hidden=true;
  tracker.openWindow();flush();
  assert.doesNotMatch(content.innerHTML,/Hero 11/);
  assert.doesNotMatch(content.innerHTML,/m616-popup-navigation/);
  game.user=gm;
});

test('queued repaint does not reopen compact hidden tracker; next explicit open remains current',()=>{
  tracker.openWindow();flush();
  emit('updateActor',actors[0],{name:'Hero 0'});
  tracker.setCompactMode(true);
  stateReads=0;
  flush();
  assert.equal(stateReads,0);
  assert.equal(popup.hidden,true);
  tracker.openWindow();flush();
  assert.equal(popup.hidden,false);assert.equal(stateReads,12);
});

test('shared socket ignores unrelated feature packets but retains authenticated sender checks for tracker messages',async()=>{
  assert.equal(typeof socketHandler,'function');
  userLookups=0;
  for(let i=0;i<100;i++)await socketHandler({type:'someOtherNativePower',userId:'gm'},'gm');
  assert.equal(userLookups,0);
  await socketHandler({type:'turnTrackerResult',userId:'gm'},'gm');
  assert.equal(userLookups,1);
  await socketHandler({type:'turnTrackerRequest',userId:'fake'},'gm');
  assert.equal(userLookups,1,'mismatched sender rejected before user lookup');
});
