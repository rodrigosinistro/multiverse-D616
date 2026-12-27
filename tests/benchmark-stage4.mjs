// Isolated comparative operation counts; not actual Foundry latency or FPS.
// node tests/benchmark-stage4.mjs /path/to/multiverse-d616
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const base=resolve(process.argv[2]??new URL('..',import.meta.url).pathname);
const load=path=>import(pathToFileURL(resolve(base,path)));
const hooks=new Map(),timers=[];
globalThis.Hooks={on(name,fn){hooks.set(name,[...(hooks.get(name)??[]),fn])},once(name,fn){this.on(name,fn)}};
const emit=(name,...args)=>{for(const fn of hooks.get(name)??[])fn(...args)};
globalThis.window={innerWidth:1600,innerHeight:900,addEventListener(){},setTimeout(fn){timers.push(fn);return timers.length}};
globalThis.requestAnimationFrame=fn=>fn();
globalThis.foundry={utils:{escapeHTML:String,hasProperty(object,path){return path.split('.').reduce((o,k)=>o?.[k],object)!==undefined;},deepClone:structuredClone,mergeObject(a,b){return {...a,...b}}}};
const content={innerHTML:'',querySelector(){return null}};
const popup={hidden:false,classList:{contains(){return false}},style:{},querySelector(sel){return sel.includes('popup-content')?content:null}};
globalThis.document={getElementById:id=>id==='m616-turn-tracker-window'?popup:null,createElement(){return {classList:{add(){}},style:{}}},body:{appendChild(){}},addEventListener(){}};
globalThis.canvas={scene:{id:'scene'}};
let stateReads=0,rosterReads=0,userLookups=0,socketHandler;
const actors=Array.from({length:12},(_,i)=>({id:'a'+i,uuid:'Actor.a'+i,name:'Hero '+i,items:[],effects:[],system:{movement:{run:{value:6}},abilities:{}}}));
const members=actors.map((actor,i)=>({id:'c'+i,actor,tokenId:'tok'+i,name:actor.name,initiative:20-i,
  token:{id:'tok'+i,texture:{src:'icons/svg/mystery-man.svg'},movementAction:'walk'},
  hidden:false,defeated:false,
  getFlag(_sys,key){if(key==='turnTracker'){stateReads++;return {actionUsed:0,reactionUsed:0,movementUsed:0};}return null;}}));
const collection=new Map(members.map(c=>[c.id,c]));
const combat={id:'test',started:true,round:1,turn:0,combatant:members[0],scene:canvas.scene,turns:members,
  get combatants(){rosterReads++;return collection;},getFlag(){return null}};
for(const c of members)c.combat=combat;
const gm={id:'gm',isGM:true,active:true},player={id:'p',isGM:false,active:true};
globalThis.game={ready:true,system:{id:'multiverse-d616'},user:gm,combat,
  users:{find(){return null},get(id){userLookups++;return id==='gm'?gm:null}},
  settings:{get(_sys,key){return key==='compactCombatHUD'}},socket:{on(_channel,fn){socketHandler=fn}}};
await load('scripts/combat/turn-tracker.mjs');
emit('ready');
const flush=()=>{while(timers.length)timers.shift()()};
rosterReads=0;
for(let i=0;i<30;i++){
  emit('updateActor',actors[0],{system:{focus:{value:20}}});
  emit('updateItem',{parent:actors[0]});
  emit('createActiveEffect',{parent:actors[0]});
  emit('updateToken',{id:'tok0',parent:canvas.scene},{name:'Hero'});
}
flush();
const hiddenPopupRosterReads=rosterReads;
stateReads=0;
game.multiverseD616.turnTracker.openWindow();flush();
const openPopupStateReads=stateReads;
userLookups=0;
for(let i=0;i<100;i++)await socketHandler({type:'unrelatedNativeFeature',userId:'gm'},'gm');
const unrelatedSocketUserLookups=userLookups;

const sheet=await load('scripts/combat/sheet-refresh-core.mjs');
let sheetRenders=0;
const schedule=sheet.makeCombatSheetRefreshScheduler(()=>sheetRenders++,cb=>cb());
for(let i=0;i<40;i++){
  const changed={'flags.multiverse-d616.turnTracker.movementUsed':i};
  // Prior version routed every updateCombatant through this scheduler.
  // Current version invokes the exact predicate wired in multiverse-d616.mjs.
  if(!sheet.combatantChangeAffectsActorSheets||sheet.combatantChangeAffectsActorSheets(changed))schedule();
}

hooks.clear();
await load('scripts/condition-token-vfx.mjs');
let scans=0,queries=0;
const token={id:'tok',actor:actors[0],document:{uuid:'Scene.scene.Token.tok',id:'tok',parent:canvas.scene}};
canvas.tokens={get placeables(){scans++;return [token]}};
game.users.activeGM=gm;game.settings.get=()=>[];
globalThis.Sequencer={EffectManager:{getEffects(){queries++;return []},async endEffects(){}}};
globalThis.Sequence=class {};
const drain=async()=>{for(let i=0;i<40;i++)await Promise.resolve()};
for(let i=0;i<30;i++)emit('updateActor',actors[0]);await drain();
const gmBurstVfxQueries=queries;
game.user=player;scans=0;
for(let i=0;i<30;i++)emit('updateActor',actors[0]);await drain();
const playerVfxSceneScans=scans;

hooks.clear();
game.i18n={lang:'pt-BR'};
game.actors=new Map();
await load('scripts/chat-power-details.js');
let innerTextReads=0;
const html={get innerText(){innerTextReads++;return 'ordinary description'},querySelector(s){return s==='.message-content'?this:null}};
for(let i=0;i<20;i++){
  for(const fn of hooks.get('renderChatMessageHTML'))await fn({id:'msg'+i,flavor:'Power: Blizzard',speaker:{}},html);
}
const actorlessChatTextReads=innerTextReads;

hooks.clear();
const item={id:'p',type:'power',name:'Power',system:{cost:'5 Focus'}};
let actorLookups=0;
game.actors={get(){actorLookups++;return {items:new Map([[item.id,item]])}}};
game.settings.get=(_s,k)=>k==='enable'?true:k==='systemId'?'multiverse-d616':{};
await load('scripts/hover-tooltips.js');
emit('ready');
const elements=Array.from({length:12},()=>({dataset:{itemId:'p'}}));
emit('renderChatMessageHTML',{speaker:{actor:'a'}},{querySelectorAll(){return elements}});
console.log(JSON.stringify({sheetRenders,hiddenPopupRosterReads,openPopupStateReads,
  unrelatedSocketUserLookups,gmBurstVfxQueries,playerVfxSceneScans,actorlessChatTextReads,tooltipActorLookups:actorLookups},null,2));
