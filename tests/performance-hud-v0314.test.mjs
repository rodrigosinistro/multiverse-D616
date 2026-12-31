// Comparative operation counts (NOT Foundry FPS/latency). Run once per
// installation: node tests/benchmark-hud-stage3.mjs /path/to/multiverse-d616
import assert from 'node:assert/strict';
import test from 'node:test';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const base=resolve(new URL('..',import.meta.url).pathname);
const load=path=>import(pathToFileURL(resolve(base,path)));
const hooks=new Map();
globalThis.Hooks={on(name,fn){hooks.set(name,[...(hooks.get(name)??[]),fn])},once(name,fn){this.on(name,fn)}};
const fire=(name,...args)=>{for(const fn of hooks.get(name)??[])fn(...args)};
globalThis.window={innerWidth:1600,innerHeight:900,addEventListener(){}};
globalThis.game={ready:true,system:{id:'multiverse-d616'},user:{id:'gm',isGM:true},combat:null,
  messages:new Map(),settings:{get:(_sys,key)=>key==='nativeActionHudPersistent'||key==='nativeActionHudEnabled'},
  i18n:{localize:key=>key}};
globalThis.canvas={scene:{id:'scene',tokens:[]},tokens:{controlled:[]}};
globalThis.foundry={utils:{escapeHTML:String}};
const node=()=>({children:[],dataset:{},classList:{add(){},remove(){},toggle(){}},append(...x){this.children.push(...x)},
  appendChild(x){this.children.push(x)},setAttribute(){},removeAttribute(){},addEventListener(){},style:{removeProperty(){}}});
const dom=new Map();
globalThis.document={createElement:node,getElementById(id){return dom.get(id)},body:{style:{setProperty(){},removeProperty(){}},appendChild(n){dom.set(n.id,n)}}};
const {NativeActionHud}=await load('scripts/native-action-hud.mjs');
const item={id:'p',name:'Blizzard',type:'power',system:{duration:'Instant'}};
const actor={id:'hero',uuid:'Actor.hero',name:'Hero',items:[item],effects:[],statuses:new Set(),
  system:{abilities:{res:{value:3},vig:{value:4}},health:{value:60,max:90},focus:{value:40,max:60}}};
const token={id:'tok',parent:canvas.scene,actor,texture:{src:'a.webp'}};
canvas.tokens.controlled=[{actor,document:token}];
hooks.clear(); const hud=new NativeActionHud();
let scans=0;
actor.items.filter=function(...args){scans++;return Array.prototype.filter.apply(this,args)};

const body={clientWidth:230,dataset:{shortcuts:'1'},style:{setProperty(){},removeProperty(){}},querySelectorAll(){return []}};
hud.root={isConnected:true,style:{setProperty(){}},querySelector(sel){return sel.includes('__body')?body:null},getBoundingClientRect(){return {width:670}}};
hud.updatePersistentProfile=()=>{};hud.updateHud3Status=()=>{};
hud.applyPersistentSize=()=>false;hud.reflowPersistentHotbar=()=>{};
hud._lastSignature=hud.signature(actor,'powers',false);
hud._persistentFlow={body,width:230};
let frames=0,snapshots=0;
globalThis.requestAnimationFrame=fn=>{frames++;fn()};
const read=hud.readShortcutSnapshot.bind(hud);
hud.readShortcutSnapshot=x=>{snapshots++;return read(x)};
await test('PERF-01: irrelevant chat content and private acknowledgements schedule no HUD snapshot; relevant/mixed updates still do',()=>{
const ordinary={id:'chat',flags:{}};
const ack={id:'authority',flags:{'multiverse-d616':{authorityRequest:{version:1},authorityResult:{ok:true}}}};
for(let i=0;i<50;i++){fire('updateChatMessage',ordinary,{content:'edit '+i});fire('updateChatMessage',ack,{'flags.multiverse-d616.authorityResult':{ok:true}});}
assert.equal(frames,0);assert.equal(snapshots,0);
console.log('HUD chat updates:',{frames,snapshots,ordinary:50,authorityAck:50});
frames=snapshots=0;
fire('createChatMessage',ordinary);fire('deleteChatMessage',ordinary);
assert.equal(frames,0);
const network={id:'n',flags:{'multiverse-d616':{nativeLot39NetworkResistanceRequest:{version:1,target:{uuid:'Actor.other'},markerId:'mark'}}}};
game.messages.set(network.id,network);fire('createChatMessage',network);
assert.equal(frames,1);
delete network.flags['multiverse-d616'].nativeLot39NetworkResistanceRequest;
fire('updateChatMessage',network,{'flags.multiverse-d616.-=nativeLot39NetworkResistanceRequest':null});
assert.equal(frames,2);
fire('updateChatMessage',ordinary,{speaker:{actor:'other'},content:'edit'});
fire('updateChatMessage',ack,{'flags.multiverse-d616.authorityResult':{},speaker:{actor:'other'}});
assert.equal(frames,4);assert.equal(snapshots,4);
});
await test('PERF-06: current owned token chosen with one traversal, fallback without a combat preserved',()=>{
globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{OWNER:3}};
game.user={id:'player',isGM:false,character:actor};actor.isOwner=true;actor.testUserPermission=()=>true;
canvas.tokens.controlled=[];
canvas.tokens.placeables=Array.from({length:12},(_,i)=>({id:'tok'+i,actor,isOwner:true,document:{id:'tok'+i}}));
const roster=Array.from({length:60},(_,i)=>({id:'cb'+i,tokenId:'tok'+i}));
let enumerations=0,entries=0;
game.combat={combatants:{*values(){enumerations++;for(const c of roster){entries++;yield c}}},combatant:roster[8]};
const selected=hud.hudActionToken;
assert.equal(selected.id,'tok8');assert.equal(enumerations,1);assert.equal(entries,60);
console.log('HUD fallback selection:',{tokens:12,combatants:60,enumerations,entries,selected:selected.id});
game.combat=null;assert.equal(hud.hudActionToken.id,'tok0');
actor.testUserPermission=()=>false;assert.equal(hud.hudActionToken,null);
actor.testUserPermission=()=>true;
});
hooks.clear();game.user={id:'gm',isGM:true};game.settings.get=(_s,k)=>k==='compactCombatHUD'?true:undefined;
let images=0,markupWrites=0;
const cbs=Array.from({length:20},(_,i)=>({id:'c'+i,name:'Hero '+i,actor,tokenId:'t'+i,token:{texture:{get src(){images++;return 'a.webp'}}},initiative:20-i,hidden:false,defeated:false}));
game.combat={id:'test',scene:canvas.scene,started:true,round:1,turn:0,turns:cbs,combatant:cbs[0]};
for(const c of cbs)c.parent=game.combat;
const actualCreate=document.createElement;document.createElement=()=>{const n=actualCreate();Object.defineProperty(n,'innerHTML',{set(){markupWrites++}});return n};
await load('scripts/combat/compact-combat-display.mjs');
await test('PERF-05: private counters and other encounters never repaint public initiative; initiative/visibility changes still do',()=>{
fire('ready');frames=images=markupWrites=0;
for(let i=0;i<60;i++)fire('updateCombatant',cbs[0],{'flags.multiverse-d616.turnTracker.actionUsed':i%3});
assert.equal(frames,0);assert.equal(images,0);assert.equal(markupWrites,0);
console.log('Initiative counter-only updates:',{events:60,combatants:20,frames,images,markupWrites});
fire('updateCombatant',{parent:{id:'other'}},{initiative:55});assert.equal(frames,0);
cbs[0].initiative=23;fire('updateCombatant',cbs[0],{flags:{'multiverse-d616':{turnTracker:{actionUsed:1}}},initiative:23});
assert.equal(frames,1);assert.equal(markupWrites,1);
game.user={id:'player',isGM:false};
cbs[0].hidden=true;fire('updateCombatant',cbs[0],{hidden:true});
assert.equal(frames,2);assert.equal(markupWrites,2);
});
