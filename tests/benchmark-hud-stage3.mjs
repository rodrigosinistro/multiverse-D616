// Comparative operation counts (NOT Foundry FPS/latency). Run once per
// installation: node tests/benchmark-hud-stage3.mjs /path/to/multiverse-d616
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const base=resolve(process.argv[2]??new URL('..',import.meta.url).pathname);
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
const hud=new NativeActionHud();
let scans=0;
actor.items.filter=function(...args){scans++;return Array.prototype.filter.apply(this,args)};
const snapshot=hud.readShortcutSnapshot?.(actor);
hud.signature(actor,'powers',false,snapshot,null);
hud.renderPowers(node(),actor,snapshot);
const filteredItemCollections=scans;
let gridWrites=0,rectReads=0,sizeWrites=0;
const buttons=Array.from({length:25},()=>({style:{removeProperty(){gridWrites++}}}));
const body={clientWidth:230,dataset:{shortcuts:'25'},style:{setProperty(){gridWrites++}},
  querySelectorAll(sel){return sel.includes('slot-empty')?[]:buttons}};
const root={isConnected:true,style:{setProperty(){sizeWrites++}},querySelector(sel){return sel.includes('__body')?body:sel.includes('__profile')?{getBoundingClientRect(){rectReads++;return {width:440}}}:null},
  getBoundingClientRect(){rectReads++;return {width:670}}};
hud.root=root;hud.updatePersistentProfile=()=>{};hud.updateHud3Status=()=>{};
hud.applyPersistentSize(body);hud.reflowPersistentHotbar(body);
hud._lastSignature=hud.signature(actor,'powers',false);
gridWrites=rectReads=sizeWrites=0;
for(let i=0;i<20;i++) await hud.render();
const stableHud={gridWrites,rectReads,sizeWrites};
// Isolate strip hooks; requestAnimationFrame completes each independent
// event before the next arrives, so frame coalescing does not skew counts.
hooks.clear();
let frames=0;
globalThis.requestAnimationFrame=fn=>{frames++;fn()};
await load('scripts/combat/compact-combat-display.mjs');
const cb={id:'cb',name:'Hero',tokenId:token.id,actor,token,initiative:18,hidden:false,defeated:false};
game.combat={id:'test',scene:canvas.scene,started:true,round:1,turn:0,turns:[cb],combatant:cb};
fire('ready');frames=0;
for(let i=0;i<20;i++){
  fire('hoverToken',{document:token});fire('canvasPan');
  fire('updateToken',token,{x:i,y:i});
  fire('updateToken',{id:'outside',parent:canvas.scene},{name:'Unrelated'});
  fire('refreshToken',{document:{id:'outside',parent:canvas.scene}});
  fire('updateActor',actor,{'system.health.value':30});
  fire('updateActor',{id:'other',uuid:'Actor.other'},{name:'Other'});
}
console.log(JSON.stringify({filteredItemCollections,stableHud,stripFrames:frames},null,2));
