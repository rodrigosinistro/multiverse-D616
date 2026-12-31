import {authorityHarness,tick} from './helpers/authority-documents.mjs';
/** Isolated Node client for the offline multiplayer integration test.
 * Real Turn Tracker/HUD core modules, mock Foundry documents and a broker
 * which supplies authenticated sender IDs independently of the payload.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
const parentPort={postMessage(){}};const workerData={id:'gm',lightning:false};
import {randomUUID} from 'node:crypto';
import {hudResourceState} from '../scripts/combat/hud-resource-state.mjs';
import {combatantsInInitiativeOrder} from '../scripts/combat/compact-combat-core.mjs';

const SYS='multiverse-d616';
const clients=[['gm',4],['assistant',3],['owner',1],['other',1]];
const users=new Map(clients.map(([id,role])=>[id,{id,role,active:true,get isGM(){return this.role===3||this.role===4;}}]));
users.find=fn=>[...users.values()].find(fn);
users[Symbol.iterator]=users.values;
Object.defineProperty(users,'activeGM',{get(){return users.find(u=>u.active&&u.isGM)}});
const me=users.get(workerData.id);
let nextChoice=null,dialogCount=0,dialogContent='',delayWrites=0;
const events=new Map();
const call=(name,...args)=>{for(const fn of events.get(name)??[])fn(...args)};
globalThis.Hooks={on(name,fn){events.set(name,[...(events.get(name)??[]),fn]);},once(name,fn){this.on(name,fn);}};
globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{OWNER:3}};
globalThis.foundry={utils:{randomID:randomUUID,escapeHTML:String,hasProperty(o,p){return p.split('.').reduce((a,k)=>a?.[k],o)!==undefined;}}};
foundry.applications={api:{DialogV2:{wait:async options=>{dialogCount++;dialogContent=options.content;const mode=nextChoice;nextChoice=null;return mode;}}}};
globalThis.window={innerWidth:1200,innerHeight:800,addEventListener(){},setTimeout,clearTimeout};
globalThis.requestAnimationFrame=cb=>cb();
globalThis.document={getElementById(id){return id==='m616-turn-tracker-window'?popup:null;}};
const popup={hidden:false,classList:{contains(){return false}},style:{},querySelector(){return null;}};
globalThis.ui={notifications:{warn(){},info(){},error(){}}};

const scene={id:'scene',grid:{distance:5,size:100},tokens:new Map(),regions:new Map()};
const makeCombatant=(id,owner,hidden=false)=>{
  const actor={id:'actor-'+id,uuid:'Actor.actor-'+id,name:'Actor '+id,type:'character',documentName:'Actor',
    items:new Map(),effects:[],statuses:new Set(),system:{movement:{run:{value:6}},focus:{value:10},attributes:{rank:{value:3}}},
    async update(data){if(delayWrites)await new Promise(r=>setTimeout(r,delayWrites));if(Object.hasOwn(data,'system.focus.value')){this.system.focus.value=data['system.focus.value'];parentPort.postMessage({kind:'actorWrite',id,focus:this.system.focus.value});}return this;},
    async createEmbeddedDocuments(type,docs){return docs.map(d=>({id:randomUUID(),...d}));},
    async deleteEmbeddedDocuments(_type,ids){this.effects=this.effects.filter(e=>!ids.includes(e.id));},

    testUserPermission(user){return user.isGM||user.id===owner;},
    get isOwner(){return this.testUserPermission(me);}};
  const power={id:'reaction-'+id,name:'Test Reaction',type:'power',actor,
    system:{action:'Reaction',duration:'Instant',powerSet:'Basic'}};
  actor.items.set(power.id,power);
  actor.items.set('ordinary-'+id,{id:'ordinary-'+id,name:'Test Standard',type:'power',actor,system:{action:'Standard',duration:'Instant',powerSet:'Basic'}});
  const token={id:'token-'+id,parent:scene,actor,movementAction:'walk',hidden,
    texture:{src:'icons/svg/mystery-man.svg'},get isOwner(){return actor.isOwner}};
  scene.tokens.set(token.id,token);
  const cb={id,actor,token,tokenId:token.id,sceneId:scene.id,name:actor.name,hidden,initiative:20,
    flags:{[SYS]:{turnTracker:{actionUsed:0,reactionUsed:0,movementUsed:0,movementMax:6,
      resetKey:'battle:regular:1:0:a',reactionSpendOrder:[],scopedReactionUsed:[]}}},
    getFlag(ns,key){return this.flags[ns]?.[key]},
    async unsetFlag(ns,key){return this.setFlag(ns,key,null);},
    async setFlag(ns,key,value){
      if(delayWrites)await new Promise(r=>setTimeout(r,delayWrites));
      this.flags[ns]??={};this.flags[ns][key]=structuredClone(value);
      // Mimic the authoritative client's local Document update and the
      // asynchronous notification to the remaining isolated clients.
      parentPort.postMessage({kind:'write',id,ns,key,value});
      call('updateCombatant',this,{flags:{[ns]:{[key]:value}}},{},me.id);
      return this;
    }};
  return cb;
};
const a=makeCombatant('a','owner'),b=makeCombatant('b','other'),secret=makeCombatant('secret','gm',true);
if(workerData.lightning)a.actor.items.set('lightning',{id:'lightning',name:'Lightning Actions',type:'power',actor:a.actor,system:{powerSet:'Super-Speed',action:'Reaction',duration:'Permanent'}});
const combat={id:'battle',name:'Integration',scene,started:true,round:1,turn:0,combatant:a,
  turns:[a,b,secret],combatants:new Map([[a.id,a],[b.id,b],[secret.id,secret]]),getFlag(){return null}};
for(const cb of combat.turns)cb.combat=combat;
globalThis.fromUuid=async uuid=>combat.turns.find(c=>c.actor.uuid===uuid)?.actor??null;
globalThis.canvas={scene,tokens:{controlled:[],placeables:[]}};
let socketHandler;
globalThis.game={system:{id:SYS},ready:true,user:me,users,combat,combats:new Map([[combat.id,combat]]),
  settings:{get(_ns,key){if(key==='compactCombatHUD')return true;return undefined;}},
  socket:{on(_channel,fn){socketHandler=fn;},emit(channel,payload){parentPort.postMessage({kind:'packet',channel,payload});}}};
const harness=authorityHarness(globalThis.Hooks);
await import('../scripts/combat/turn-tracker.mjs');
call('ready');
const tracker=game.multiverseD616.turnTracker;
const {attributeActionPosition}=await import('../scripts/combat/turn-tracker-core.mjs');
const {withAttributeAction}=await import('../scripts/attribute-rolls.mjs');
const {debitFocus,refundFocus}=await import('../scripts/focus-transactions.mjs');
const state=id=>tracker.getState(combat.combatants.get(id));
const inspect=id=>{
  const cb=combat.combatants.get(id),actor=cb.actor;
  const token={id:cb.token.id,document:cb.token,actor,get isOwner(){return actor.isOwner}};
  return {state:state(id),hud:hudResourceState({actor,token,combat,tracker,isGM:me.isGM}),
    strip:combatantsInInitiativeOrder(combat,me.isGM).map(c=>c.id)};
};
game.messages=new Map();
combat.setInitiative=async function(id,v){this.combatants.get(id).initiative=v;};

test('MP16: owner cannot replace initiative after combat started or without a valid roll',async()=>{
 const original=a.initiative;
 const res=await harness.incoming('initiativeResolve',{combatId:combat.id,combatantId:a.id,initiative:999,messageId:null},'owner').completion;
 assert.equal(res.value,false);assert.equal(a.initiative,original);
});
test('MP17: unrelated message is never changed; only the author may resolve a linked roll',async()=>{
 combat.started=false;combat.getFlag=(ns,k)=>k==='initiativePhase'?{active:true,promptId:'phase'}:null;
 a.flags[SYS].initiativeResolution={pending:true,modifier:'edge',promptId:'phase'};
 const m={id:'unrelated',author:users.get('other'),flags:{},async update(p){Object.assign(this.flags,p);}};
 game.messages.set(m.id,m);
 let result=await harness.incoming('initiativeResolve',{combatId:combat.id,combatantId:a.id,initiative:null,messageId:m.id},'owner').completion;
 assert.equal(result.value,false);assert.deepEqual(m.flags,{});
 const proper={id:'correct',author:users.get('gm'),flags:{[SYS]:{initiative:{version:1,combatId:combat.id,combatantId:a.id,promptId:'phase',modifier:'edge',resolved:true,resolution:'edge'}}},
 rolls:[{total:24,options:{nativeInitiativeRoll:true,nativeInitiativeCombatant:{combatId:combat.id,combatantId:a.id}}}]};
 game.messages.set(proper.id,proper);
 const payload={combatId:combat.id,combatantId:a.id,initiative:24,messageId:proper.id};
 assert.equal((await harness.incoming('initiativeResolve',payload,'owner').completion).value,false);
 proper.author=users.get('owner');
 assert.equal((await harness.incoming('initiativeResolve',{...payload,initiative:999},'owner').completion).value,false);
 assert.equal((await harness.incoming('initiativeResolve',payload,'owner').completion).value,true);
 assert.equal(a.initiative,24);assert.equal(a.flags[SYS].initiativeResolution.pending,false);
});
test('MP18: parallel legitimate requests receive only one claim and one fallback roll',async()=>{
 combat.started=false;combat.getFlag=(ns,k)=>k==='initiativePhase'?{active:true,promptId:'new-phase'}:null;
 a.initiative=null;b.initiative=null;game.messages.clear();
 let calls=0;let release,notify;const barrier=new Promise(r=>release=r),firstCall=new Promise(r=>notify=r);
 combat.rollInitiative=async id=>{calls++;notify();await barrier;combat.combatants.get(id).initiative=15;};
 const payload={combatId:combat.id,combatantIds:[a.id],promptId:'new-phase'};
 delayWrites=5;
 const first=harness.incoming('initiativeClaim',payload,'owner'),second=harness.incoming('initiativeClaim',payload,'owner');
 const [r1,r2]=await Promise.all([first.completion,second.completion]);delayWrites=0;
 const claims=[...r1.value,...r2.value];assert.equal(claims.length,1);
 const args={combatId:combat.id,combatantId:a.id,claimId:claims[0].claimId};
 const run1=harness.incoming('initiativeFallback',args,'owner'),run2=harness.incoming('initiativeFallback',args,'owner');
 await firstCall;await tick();assert.equal(calls,1);release();
 await Promise.all([run1.completion,run2.completion]);assert.equal(calls,1);assert.equal(a.initiative,15);
 combat.started=true;
});
