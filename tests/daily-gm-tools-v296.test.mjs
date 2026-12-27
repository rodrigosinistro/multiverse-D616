import test from 'node:test';
import assert from 'node:assert/strict';
import {recoverDailyPlayers,startNewGameDay} from '../scripts/combat/daily-gm-tools.mjs';
import {linkDisposition,HISTORY} from '../scripts/native-priority-lot35.mjs';

const hooks=new Map();
globalThis.Hooks={
  on(name,fn){const fns=hooks.get(name)??[];fns.push(fn);hooks.set(name,fns);},
  once(){}
};
// Exercise the real registered tracker hook, without needing a live canvas.
await import('../scripts/combat/turn-tracker.mjs');
const sceneHook=hooks.get('getSceneControlButtons');
assert.equal(sceneHook.length,1);
const SYS='multiverse-d616';
const TRACKER='m616TurnTracker',RECOVER='m616DailyRecovery',DAY='m616NewGameDay';
const user=role=>({id:`u-${role}`,role,get isGM(){return this.role===3||this.role===4;}});
const actor=(id,type,owner,health,focus)=>({
  id,name:id,type,hasPlayerOwner:owner,system:{health:{value:1,max:health},
    focus:{value:2,max:focus},karma:{value:3}},flags:{other:7},effects:[{id:'condition'}]
});
function world(role=4,actors=[]){
  const notices=[],updates=[],chat=[],advances=[];
  globalThis.ui={notifications:Object.fromEntries(['warn','info','error'].map(level=>[level,message=>notices.push({level,message})]))};
  globalThis.game={system:{id:SYS},user:user(role),actors,combat:{started:true},time:{
    worldTime:3*86400+1234,
    async advance(seconds){advances.push(seconds);this.worldTime+=seconds;return this.worldTime;}
  }};
  globalThis.Actor={async updateDocuments(data){
    updates.push(structuredClone(data));
    for(const d of data){
      const a=actors.find(a=>a.id===d._id);
      a.system.health.value=d['system.health.value'];
      a.system.focus.value=d['system.focus.value'];
    }
  }};
  globalThis.ChatMessage={async create(d){chat.push(structuredClone(d));}};
  return {notices,updates,chat,advances};
}
function controls(){
  const select={name:'select',order:5,active:true};
  const other={name:'other',order:6,button:true};
  return {tokens:{name:'tokens',active:true,tools:{select,other}},
    walls:{name:'walls',tools:{draw:{order:6}}}};
}
function register(c){sceneHook[0](c);return c.tokens.tools;}

test('v296: scene controls show both tools directly after the existing tracker for GM and Assistant GM',()=>{
  for(const role of [3,4]){
    world(role);
    const c=controls(),oldOther=c.tokens.tools.other,oldWalls=c.walls;
    const tools=register(c);
    assert.equal(tools[TRACKER].title,'Abrir Controle de Turno');
    assert.equal(tools[RECOVER].title,'Recuperação dos Jogadores');
    assert.equal(tools[DAY].title,'Novo Dia de Jogo');
    assert.equal(tools[RECOVER].order,tools[TRACKER].order+1);
    assert.equal(tools[DAY].order,tools[TRACKER].order+2);
    assert.equal(tools[RECOVER].icon,'fa-solid fa-heart-pulse');
    assert.equal(tools[DAY].icon,'fa-solid fa-sun');
    for(const key of [TRACKER,RECOVER,DAY]){
      assert.equal(tools[key].button,true);
      assert.equal(tools[key].visible,true);
      assert.equal(typeof tools[key].onChange,'function');
    }
    assert.equal(c.tokens.active,true);
    assert.equal(tools.select.active,true);
    assert.equal(tools.other,oldOther);
    assert.equal(c.walls,oldWalls);
    register(c);
    assert.equal(Object.keys(tools).length,5,'no duplicate tools when rendered again');
    assert.equal(tools[DAY].order,tools[TRACKER].order+2);
  }
});
test('v296: players, trusted users and NONE see only the original tracker and cannot invoke either operation',async()=>{
  for(const role of [0,1,2]){
    const e=world(role,[actor('pc','character',true,90,120)]);
    const tools=register(controls());
    assert.ok(tools[TRACKER]);
    assert.equal(tools[RECOVER],undefined);
    assert.equal(tools[DAY],undefined);
    assert.equal(await recoverDailyPlayers(),false);
    assert.equal(await startNewGameDay(),false);
    assert.deepEqual(e.updates,[]);
    assert.deepEqual(e.advances,[]);
    assert.deepEqual(e.chat,[]);
    assert.equal(e.notices.filter(n=>n.level==='warn').length,2);
  }
});
test('v296: rechecks role on stale click and removes previously rendered privileged tools',async()=>{
  const e=world(3),c=controls(),tools=register(c);
  const recovery=tools[RECOVER].onChange,day=tools[DAY].onChange;
  game.user.role=2;
  assert.equal(await recovery(),false);
  assert.equal(await day(),false);
  register(c);
  assert.equal(tools[RECOVER],undefined);
  assert.equal(tools[DAY],undefined);
  assert.deepEqual(e.updates,[]);
  assert.deepEqual(e.advances,[]);
});
test('v296: recovery matches the supplied macro across the whole world for both roles',async()=>{
  for(const role of [3,4]){
    const a=actor('Zima','character',true,90,120),b=actor('Offline PC','character',true,120,30);
    const npc=actor('NPC','character',false,100,100),vehicle=actor('Vehicle','vehicle',true,200,40);
    const snapshots=[structuredClone(npc),structuredClone(vehicle)];
    const e=world(role,[a,b,npc,vehicle]),start=game.time.worldTime;
    const btn=register(controls())[RECOVER];
    assert.equal(await btn.onChange({},true),true);
    assert.deepEqual(e.updates,[[{_id:a.id,'system.health.value':90,'system.focus.value':120},
      {_id:b.id,'system.health.value':120,'system.focus.value':30}]]);
    assert.equal(a.system.health.value,90);assert.equal(a.system.focus.value,120);
    assert.equal(b.system.health.value,120);assert.equal(b.system.focus.value,30);
    assert.deepEqual([npc,vehicle],snapshots);
    for(const pc of [a,b]){
      assert.deepEqual(pc.effects,[{id:'condition'}]);
      assert.equal(pc.flags.other,7);assert.equal(pc.system.karma.value,3);
    }
    assert.equal(game.time.worldTime,start);assert.deepEqual(e.advances,[]);assert.deepEqual(e.chat,[]);
    assert.ok(e.notices.some(n=>n.level==='info'&&n.message.includes('Zima, Offline PC')));
  }
});
test('v296: no player-owned character means notification but no update',async()=>{
  const e=world(4,[actor('NPC','character',false,100,100)]);
  assert.equal(await recoverDailyPlayers(),false);
  assert.deepEqual(e.updates,[]);
  assert.match(e.notices[0].message,/Nenhum personagem de jogador/);
});
test('v296: new day advances exactly 86400, leaves Health/Focus unchanged, and expires actual Telepathic Link daily history by clock',async()=>{
  for(const role of [3,4]){
    const pc=actor('PC','character',true,90,120),e=world(role,[pc]);
    const target={uuid:'Actor.target'},initial=game.time.worldTime;
    const source={flags:{[SYS]:{[HISTORY]:[{uuid:target.uuid,kind:'link',mode:'blocked',day:Math.floor(initial/86400)}]}}};
    assert.equal(linkDisposition(source,target),'blocked');
    const btn=register(controls())[DAY];
    assert.equal(await btn.onChange({},true),true);
    assert.deepEqual(e.advances,[86400]);
    assert.equal(game.time.worldTime,initial+86400);
    assert.equal(linkDisposition(source,target),null,'daily history now belongs to the prior game day');
    assert.equal(pc.system.health.value,1);assert.equal(pc.system.focus.value,2);
    assert.deepEqual(e.updates,[]);
    assert.deepEqual(e.chat,[{content:"<h2>Um novo dia começou!</h2><p>O tempo de jogo avançou 24 horas.</p>"}]);
    assert.ok(e.notices.some(n=>n.message==='Novo dia de jogo iniciado!'));
  }
});
test('v296: repeated click during time advance does not advance twice; later clicks still work',async()=>{
  const e=world(4),initial=game.time.worldTime;
  let release;
  game.time.advance=async function(seconds){
    e.advances.push(seconds);
    await new Promise(resolve=>{release=resolve;});
    this.worldTime+=seconds;
  };
  const first=startNewGameDay();
  assert.equal(await startNewGameDay(),false);
  release();assert.equal(await first,true);
  assert.deepEqual(e.advances,[86400]);
  assert.equal(game.time.worldTime,initial+86400);
  const second=startNewGameDay();release();assert.equal(await second,true);
  assert.deepEqual(e.advances,[86400,86400]);assert.equal(e.chat.length,2);
});
test('v296: repeated recovery during a batch update does not submit twice',async()=>{
  const pc=actor('PC','character',true,90,120),e=world(3,[pc]);
  const original=Actor.updateDocuments;
  let release;
  Actor.updateDocuments=async data=>{await new Promise(resolve=>{release=resolve;});return original(data);};
  const first=recoverDailyPlayers();
  assert.equal(await recoverDailyPlayers(),false);
  release();assert.equal(await first,true);
  assert.equal(e.updates.length,1);
});
test('v296: failed operation does not claim success or leave its guard locked',async()=>{
  const e=world(4,[actor('PC','character',true,90,120)]);
  const originalError=console.error;console.error=()=>{};
  try{
    const update=Actor.updateDocuments;
    Actor.updateDocuments=async()=>{throw Error('denied');};
    assert.equal(await recoverDailyPlayers(),false);
    assert.equal(e.notices.at(-1).level,'error');assert.deepEqual(e.updates,[]);
    Actor.updateDocuments=update;assert.equal(await recoverDailyPlayers(),true);
    const advance=game.time.advance;
    game.time.advance=async()=>{throw Error('denied');};
    assert.equal(await startNewGameDay(),false);assert.deepEqual(e.chat,[]);
    assert.equal(e.notices.at(-1).level,'error');
    game.time.advance=advance;
    assert.equal(await startNewGameDay(),true);
  }finally{console.error=originalError;}
});
test('v296: a failed chat notice never misreports an already completed time advance',async()=>{
  const e=world(3),initial=game.time.worldTime;
  const originalError=console.error;console.error=()=>{};
  try{
    ChatMessage.create=async()=>{throw Error('chat unavailable');};
    assert.equal(await startNewGameDay(),true);
    assert.equal(game.time.worldTime,initial+86400);
    assert.deepEqual(e.advances,[86400]);
    assert.ok(e.notices.some(n=>n.level==='warn' && n.message.includes('O tempo avançou')));
    assert.ok(e.notices.some(n=>n.level==='info' && n.message==='Novo dia de jogo iniciado!'));
  }finally{console.error=originalError;}
});
