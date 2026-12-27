import test from 'node:test';
import assert from 'node:assert/strict';

const hooks=new Map();
globalThis.Hooks={once(name,fn){this.on(name,fn)},on(name,fn){hooks.set(name,[...(hooks.get(name)??[]),fn])}};
const emit=(name,...args)=>{for(const fn of hooks.get(name)??[])fn(...args)};
await import('../scripts/condition-token-vfx.mjs');

function setup({status=false,deferred=false}={}){
  const actor={id:'a',effects:[],statuses:new Set(status?['mmrpg.paralyzed']:[])};
  const token={id:'tok',document:{id:'tok',uuid:'Scene.s.Token.tok',parent:{id:'s'}},actor};
  let scans=0,queries=0,plays=0,ends=0,release;
  let config=[{status:'mmrpg.paralyzed',path:'worlds/test/ice.webm',scale:1}];
  let live=new Set();
  const promise=deferred?new Promise(resolve=>{release=resolve}):Promise.resolve();
  globalThis.canvas={tokens:{get placeables(){scans++;return [token]}}};
  globalThis.game={user:{id:'gm',isGM:true},users:{activeGM:{id:'gm'}},
    settings:{get(){return config},register(_ns,_key,data){this.configChange=data.onChange;}}};
  globalThis.Sequencer={EffectManager:{
    getEffects({name}){queries++;return [...live].filter(k=>!name||k===name).map(name=>({data:{name}}));},
    async endEffects({name}){ends++;live.delete(name);}
  }};
  globalThis.Sequence=class {
    effect(){return this}file(){return this}attachTo(){return this}persist(){return this}
    name(key){this.key=key;return this}scaleToObject(){return this}
    async play(){plays++;await promise;live.add(this.key);}
  };
  emit('canvasTearDown');
  emit('init');
  return {actor,token,release,metrics:()=>({scans,queries,plays,ends,live:live.size}),
    changeConfig(next){config=next;game.settings.configChange();}};
}
const drain=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};

test('no condition-VFX scene scanning on players, inactive GMs or clients without Sequencer',async()=>{
  const f=setup();
  game.user={id:'player',isGM:false};
  for(let i=0;i<30;i++){emit('updateActor',f.actor,{});emit('createActiveEffect',{parent:f.actor});}
  emit('canvasReady');await drain();assert.equal(f.metrics().scans,0);
  game.user={id:'assistant',isGM:true};emit('updateActor',f.actor);emit('canvasReady');await drain();
  assert.equal(f.metrics().scans,0);
  game.user={id:'gm',isGM:true};delete globalThis.Sequencer;
  emit('updateActor',f.actor);emit('canvasReady');await drain();assert.equal(f.metrics().scans,0);
});

test('condition VFX draws once for a burst, sees latest state and removes effects on change',async()=>{
  const f=setup({status:true});
  for(let i=0;i<10;i++){
    emit('updateActor',f.actor,{});emit('updateActiveEffect',{parent:f.actor});emit('drawToken',f.token);
  }
  await drain();
  assert.deepEqual(f.metrics(),{scans:20,queries:2,plays:1,ends:0,live:1});
  f.actor.statuses.clear();emit('deleteActiveEffect',{parent:f.actor});emit('updateActor',f.actor);await drain();
  assert.equal(f.metrics().ends,1);assert.equal(f.metrics().live,0);
  f.actor.statuses.add('mmrpg.paralyzed');emit('createActiveEffect',{parent:f.actor});await drain();
  assert.equal(f.metrics().plays,2);
  f.changeConfig([]);await drain();assert.equal(f.metrics().ends,2);
});

test('updates during asynchronous Sequencer play serialize and reconcile final condition state',async()=>{
  const f=setup({status:true,deferred:true});
  emit('canvasReady');await drain();
  assert.equal(f.metrics().plays,1);
  // Effect deleted before asynchronous play completes. Do not race a second
  // play/end call with the first call, but reconcile immediately afterward.
  f.actor.statuses.clear();
  for(let i=0;i<8;i++)emit('updateActor',f.actor);
  emit('deleteActiveEffect',{parent:f.actor});await drain();
  assert.equal(f.metrics().plays,1);assert.equal(f.metrics().ends,0);
  f.release();await drain();
  assert.equal(f.metrics().plays,1);assert.equal(f.metrics().ends,1);
  assert.equal(f.metrics().live,0);
});

test('scene teardown or token deletion cancels queued work before it starts',async()=>{
  const f=setup({status:true});
  emit('drawToken',f.token);emit('canvasTearDown');await drain();
  assert.equal(f.metrics().plays,0);
  emit('drawToken',f.token);emit('deleteToken',f.token.document);await drain();
  assert.equal(f.metrics().plays,0);
  emit('drawToken',f.token);await drain();assert.equal(f.metrics().plays,1);
});

test('in-flight operation from a torn-down canvas cannot refill the local visual cache',async()=>{
  const f=setup({status:true,deferred:true});
  emit('drawToken',f.token);await drain();
  assert.equal(f.metrics().plays,1);
  emit('canvasTearDown');
  f.release();await drain();
  // Returning to the scene reconciles the persistent Sequencer visual instead
  // of incorrectly trusting a cache entry from the previous canvas.
  emit('drawToken',f.token);await drain();
  assert.equal(f.metrics().plays,2);assert.equal(f.metrics().ends,1);
});
