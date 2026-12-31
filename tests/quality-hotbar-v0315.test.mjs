import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const hooks=new Map(),tick=()=>new Promise(r=>setImmediate(r));
globalThis.Hooks={on(n,f){hooks.set(n,[...(hooks.get(n)??[]),f])},once(n,f){this.on(n,f)}};
class El{
 constructor(){this.dataset={};this.events=new Map();const classes=new Set();this.classList={add(c){classes.add(c)},remove(c){classes.delete(c)},contains(c){return classes.has(c)}}}
 closest(){return this}querySelector(){return null}removeAttribute(k){delete this[k]}setAttribute(k,v){this[k]=v}
 addEventListener(n,f){this.events.set(n,[...(this.events.get(n)??[]),f])}
}
globalThis.HTMLElement=El;
const slot=new El(),icon=new El();slot.querySelector=()=>icon;
const root={querySelectorAll(sel){return sel==='.mmht-hotbar'?[slot,icon].filter(x=>x.classList.contains('mmht-hotbar')):[]},querySelector(){return slot}};
globalThis.document={querySelector(){return null}};
const a={id:'m1',getFlag(){return 'Item.a'}},b={id:'m2',getFlag(){return 'Item.b'}};
const powers=new Map([['Item.a',{name:'Power A',type:'power',system:{cost:'10 Focus',description:'A desc',trigger:'A trigger'}}],['Item.b',{name:'Trait B',type:'trait',system:{description:'B desc'}}]]);
globalThis.Item={fromDropData:async d=>powers.get(d.uuid)};
globalThis.game={user:{hotbar:{1:'m1'}},macros:new Map([[a.id,a],[b.id,b]])};
const {enableAbilityDrag}=await import('../scripts/hotbar-extensions.js');
const run=()=>{for(const f of hooks.get('renderHotbar'))f({},root)};
test('Q04: V2 sheet activates existing ability drag helper; owner only and idempotent',()=>{
 const ability=new El();ability.dataset.formula='{1d6,1dm,1d6}+@abilities.mle.value';const sheet={querySelectorAll:()=>[ability]};
 const app={isEditable:false,actor:{uuid:'Actor.hero'}};
 enableAbilityDrag(app,sheet);assert.equal(ability.draggable,undefined);
 app.isEditable=true;enableAbilityDrag(app,sheet);enableAbilityDrag(app,sheet);
 assert.equal(ability.draggable,'true');assert.equal(ability.events.get('dragstart').length,1);
 let payload;const event={dataTransfer:{setData(_type,json){payload=JSON.parse(json)}}};
 ability.events.get('dragstart')[0](event);assert.deepEqual(payload,{type:'MMAbility',actorUuid:'Actor.hero',abilityKey:'mle',mode:'value'});
 app.isEditable=false;payload=null;ability.events.get('dragstart')[0](event);assert.equal(payload,null);
 assert.match(readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8'),/d616ActivateSheetTooltips\(this, root\);\s*enableAbilityDrag\(this, root\)/);
});
test('Q05: hotbar reused icon and slot clear old fields and empty slots',async()=>{
 game.user.hotbar={1:'m1'};run();await tick();
 assert.equal(slot.dataset.mmhtCost,'10 Focus');assert.equal(icon.dataset.mmhtTrigger,'A trigger');
 game.user.hotbar={1:'m2'};run();await tick();
 for(const x of [slot,icon]){assert.equal(x.dataset.mmhtTitle,'Trait B');assert.equal(x.dataset.mmhtCost,undefined);assert.equal(x.dataset.mmhtTrigger,undefined)}
 game.user.hotbar={};run();await tick();
 for(const x of [slot,icon]){assert.equal(x.dataset.mmhtTitle,undefined);assert.equal(x.classList.contains('mmht-hotbar'),false)}
});
test('Q06: deferred older item lookup cannot overwrite current slot or empty slot',async()=>{
 let release;const gate=new Promise(r=>release=r);
 Item.fromDropData=async d=>{if(d.uuid==='Item.a') await gate;return powers.get(d.uuid)};
 game.user.hotbar={1:'m1'};run();game.user.hotbar={1:'m2'};run();await tick();
 assert.equal(slot.dataset.mmhtTitle,'Trait B');release();await tick();assert.equal(slot.dataset.mmhtTitle,'Trait B');
 let release2; const gate2=new Promise(r=>release2=r);Item.fromDropData=async d=>{await gate2;return powers.get(d.uuid)};
 game.user.hotbar={1:'m1'};run();game.user.hotbar={};run();release2();await tick();assert.equal(slot.dataset.mmhtTitle,undefined);
});
test('Q07: macro creation and assignment rejection are caught; assignment is awaited',async()=>{
 const notifications=[],errors=[];globalThis.ui={notifications:{error(m){notifications.push(m)}}};
 const oldError=console.error;console.error=(...args)=>errors.push(args);
 try{
  game.macros={find(){return null}};
  const data={type:'MMAbility',actorUuid:'Actor.hero',abilityKey:'mle'};
  const drop=()=>{assert.equal(hooks.get('hotbarDrop')[0]({},data,1),false)};
  globalThis.Macro={create:async()=>{throw Error('create denied')}};drop();await tick();
  assert.equal(notifications.length,1);assert.match(String(errors[0][1]),/create denied/);
  Macro.create=async()=>({id:'created'});let release;game.user.assignHotbarMacro=()=>new Promise((_,reject)=>{release=reject});
  drop();await tick();assert.equal(notifications.length,1);
  release(Error('assign denied'));await tick();assert.equal(notifications.length,2);assert.match(String(errors[1][1]),/assign denied/);
 } finally {console.error=oldError}
});
