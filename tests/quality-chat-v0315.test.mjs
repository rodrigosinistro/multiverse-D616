import test from 'node:test';
import assert from 'node:assert/strict';
const hooks=new Map(),settings=new Map(),events=new Map(),nodes=[];
globalThis.Hooks={on(n,f){hooks.set(n,[...(hooks.get(n)??[]),f])},once(n,f){this.on(n,f)}};
globalThis.foundry={utils:{deepClone:structuredClone,mergeObject:(a,b)=>({...a,...b}),escapeHTML:String}};
const base={id:'npc',uuid:'Actor.npc',items:new Map([['p',{id:'p',type:'power',name:'Power A',system:{cost:'5 Focus',description:'Base'}}]])};
const tokenActor={id:'npc',uuid:'Scene.s.Token.t.Actor.npc',items:new Map([['p',{id:'p',type:'power',name:'Power A',system:{cost:'15 Focus',description:'Token copy'}}]])};
base.items.find=tokenActor.items.find=function(fn){return [...this.values()].find(fn)};
const scene={tokens:new Map([['t',{actor:tokenActor}]])};
globalThis.game={system:{id:'multiverse-d616'},actors:new Map([['npc',base]]),scenes:new Map([['s',scene]]),i18n:{lang:'pt',localize:String},settings:{get(_s,k){return k==='enable'?false:k==='systemId'?'multiverse-d616':{}},register(_s,k,data){settings.set(k,data)}}};
class El{constructor(){this.dataset={itemId:'p',mmhtType:'Power',mmhtTitle:'A Power'};this.style={};this.classList={add(){}}}closest(){return this}contains(){return false}}
globalThis.HTMLElement=El;globalThis.window={innerWidth:1200,innerHeight:800};
globalThis.document={createElement(){return new El},addEventListener(n,f){events.set(n,[...(events.get(n)??[]),f])},body:{appendChild(el){nodes.push(el)}}};
await import('../scripts/hover-tooltips.js');
for(const h of hooks.get('init'))h();for(const h of hooks.get('ready'))h();
const tooltipHook=hooks.get('renderChatMessageHTML')[0];
const message={id:'msg',speaker:{actor:'npc',scene:'s',token:'t'},flavor:'power: Power A'};
test('Q08: initially disabled tooltips enable and disable live; listeners are bound once',()=>{
 const tip=nodes[0];const hover=()=>events.get('mouseover')[0]({target:new El});
 hover();assert.equal(tip.style.display,'none');
 settings.get('enable').onChange(true);hover();assert.equal(tip.style.display,'block');
 settings.get('enable').onChange(false);assert.equal(tip.style.display,'none');hover();assert.equal(tip.style.display,'none');
 settings.get('enable').onChange(true);hover();assert.equal(tip.style.display,'block');
 for(const h of hooks.get('ready'))h();assert.equal(events.get('mouseover').length,1);assert.equal(nodes.length,1);
});
test('Q18: chat item tooltip resolves synthetic token Actor before base Actor',()=>{
 const el=new El();tooltipHook(message,{querySelectorAll(){return [el]}});
 assert.equal(el.dataset.mmhtCost,'15 Focus');assert.equal(el.dataset.mmhtDesc,'Token copy');
 const normal=new El();tooltipHook({...message,speaker:{actor:'npc'}},{querySelectorAll(){return [normal]}});
 assert.equal(normal.dataset.mmhtCost,'5 Focus');
});
await import('../scripts/chat-power-details.js');
test('Q19: card detail fallback uses token Actor, preserves existing card and base-only speakers',async()=>{
 const hooks2=hooks.get('renderChatMessageHTML').slice(1);
 const make=()=>{let inserted='';const el={innerText:'Power description',querySelector(sel){return sel==='.mcpd-card'&&inserted?{}:null},querySelectorAll(){return []},insertAdjacentHTML(_,html){inserted+=html}};return {el,get:()=>inserted}};
 const run=async (m,c)=>{for(const hook of hooks2)await hook(m,c.el)};
 const c=make();await run(message,c);assert.match(c.get(),/15 Focus/);const first=c.get();
 await run(message,c);assert.equal(c.get(),first);
 const normal=make();await run({...message,speaker:{actor:'npc'}},normal);assert.match(normal.get(),/5 Focus/);
});
