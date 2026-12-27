import test from 'node:test';
import assert from 'node:assert/strict';
const hooks=new Map();
globalThis.Hooks={on(name,fn){hooks.set(name,[...(hooks.get(name)??[]),fn])},once(name,fn){this.on(name,fn)}};
globalThis.game={i18n:{lang:'pt-BR'},actors:new Map()};
globalThis.foundry={utils:{escapeHTML:String,deepClone:structuredClone,mergeObject(a,b){return {...a,...b}}}};
const item={id:'p',uuid:'Actor.a.Item.p',type:'power',name:'Blizzard',
  system:{action:'Standard',duration:'Instant',cost:{value:5,type:'Focus'},description:'The hero creates a freezing storm that spreads through the area.'}};
const items=[item];items.get=id=>items.find(x=>x.id===id);
const actor={id:'a',name:'Hero',items};
game.actors.set(actor.id,actor);
await import('../scripts/chat-power-details.js');
const renderHooks=hooks.get('renderChatMessageHTML');
const emit=async(message,html)=>{for(const fn of renderHooks)await fn(message,html)};
function card(text='',{roll=false,existing=false,edge=false}={}){
  let reads=0,inserts=0,html='',position;
  const root={get innerText(){reads++;return text},querySelector(selector){
      if(selector==='.message-content')return root;
      if(selector==='.mcpd-card')return existing||inserts?{}:null;
      if(selector==='.mm-attack-edge-mode')return edge?root:null;
      return roll&&selector.includes('.dice-roll')?{}:null;
    },querySelectorAll(){return []},
    insertAdjacentHTML(where,value){inserts++;html+=value;position=where}};
  return {root,metrics:()=>({reads,inserts,html,position})};
}
test('actorless chat messages do not force innerText reads for power details',async()=>{
  for(let i=0;i<20;i++){
    const c=card('test message');
    await emit({id:String(i),flavor:'Power: Blizzard',speaker:{}},c.root);
    assert.equal(c.metrics().reads,0);assert.equal(c.metrics().inserts,0);
  }
});

test('remote power description fallback renders preserved metadata, without duplicate card on re-render',async()=>{
  const c=card('Blizzard description',{edge:true});
  await emit({id:'remote',flavor:'Power: Blizzard',speaker:{actor:'a'}},c.root);
  assert.equal(c.metrics().reads,1);
  assert.equal(c.metrics().inserts,1);
  assert.match(c.metrics().html,/Ação.*Standard/);
  assert.match(c.metrics().html,/Custo.*5 Focus/);
  assert.equal(c.metrics().position,'beforebegin');
  await emit({id:'remote',flavor:'Power: Blizzard',speaker:{actor:'a'}},c.root);
  assert.equal(c.metrics().inserts,1);
});

test('local captured power reads its rendered description once; dice and damage cards remain untouched',async()=>{
  let handler;
  for(const fn of hooks.get('renderActorSheet'))fn({actor},{off(){},on(_type,_selector,cb){handler=cb}});
  handler({currentTarget:{dataset:{itemId:'p'}}});
  const c=card(item.system.description);
  await emit({id:'local',flavor:'Power: Blizzard',speaker:{actor:'a'}},c.root);
  assert.equal(c.metrics().reads,1);assert.equal(c.metrics().inserts,1);
  const roll=card('dice',{roll:true});
  await emit({id:'roll',flavor:'Power: Blizzard',speaker:{actor:'a'}},roll.root);
  assert.equal(roll.metrics().reads,0);assert.equal(roll.metrics().inserts,0);
  // Explicit dice/result selectors are unchanged across both legacy paths.
  const old=card('description',{existing:true});
  await emit({id:'existing',flavor:'Power: Blizzard',speaker:{actor:'a'}},old.root);
  assert.equal(old.metrics().inserts,0);
});

test('chat tooltips resolve speaker once and keep the same metadata on every item element',async()=>{
  globalThis.window={innerWidth:1000,innerHeight:700};
  globalThis.document={createElement(){return {classList:{add(){}},style:{}}},body:{appendChild(){}},addEventListener(){}};
  game.system={id:'multiverse-d616'};
  game.settings={get(_s,k){return k==='enable'?true:k==='systemId'?'multiverse-d616':{};}};
  let actorLookups=0;
  game.actors={get(id){actorLookups++;return id==='a'?actor:null}};
  const before=hooks.get('renderChatMessageHTML').length;
  await import('../scripts/hover-tooltips.js');
  hooks.get('ready').at(-1)();
  const tooltip=hooks.get('renderChatMessageHTML')[before];
  const elements=Array.from({length:12},()=>({dataset:{itemId:'p'}}));
  tooltip({speaker:{actor:'a'}},{querySelectorAll(){return elements}});
  assert.equal(actorLookups,1);
  for(const el of elements){assert.equal(el.dataset.mmhtTitle,'Blizzard');assert.equal(el.dataset.mmhtCost,'5');assert.equal(el.dataset.mmhtType,'Power');}
  let queries=0;
  tooltip({speaker:{}},{querySelectorAll(){queries++;return []}});
  assert.equal(queries,0);
});
