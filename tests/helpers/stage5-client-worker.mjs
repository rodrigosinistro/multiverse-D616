/** Isolated Node client for the offline multiplayer integration test.
 * Real Turn Tracker/HUD core modules, mock Foundry documents and a broker
 * which supplies authenticated sender IDs independently of the payload.
 */
import {parentPort,workerData} from 'node:worker_threads';
import {randomUUID} from 'node:crypto';
import {hudResourceState} from '../../scripts/combat/hud-resource-state.mjs';
import {combatantsInInitiativeOrder} from '../../scripts/combat/compact-combat-core.mjs';

const SYS='multiverse-d616';
const clients=[['gm',4],['assistant',3],['owner',1],['other',1]];
const users=new Map(clients.map(([id,role])=>[id,{id,role,active:true,get isGM(){return this.role===3||this.role===4;}}]));
users.find=fn=>[...users.values()].find(fn);
Object.defineProperty(users,'activeGM',{get(){return users.find(u=>u.active&&u.isGM)}});
const me=users.get(workerData.id);
const events=new Map();
const call=(name,...args)=>{for(const fn of events.get(name)??[])fn(...args)};
globalThis.Hooks={on(name,fn){events.set(name,[...(events.get(name)??[]),fn]);},once(name,fn){this.on(name,fn);}};
globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{OWNER:3}};
globalThis.foundry={utils:{randomID:randomUUID,escapeHTML:String,hasProperty(o,p){return p.split('.').reduce((a,k)=>a?.[k],o)!==undefined;}}};
globalThis.window={innerWidth:1200,innerHeight:800,addEventListener(){},setTimeout,clearTimeout};
globalThis.requestAnimationFrame=cb=>cb();
globalThis.document={getElementById(id){return id==='m616-turn-tracker-window'?popup:null;}};
const popup={hidden:false,classList:{contains(){return false}},style:{},querySelector(){return null;}};
globalThis.ui={notifications:{warn(){},info(){},error(){}}};

const scene={id:'scene',grid:{distance:5,size:100},tokens:new Map(),regions:new Map()};
const makeCombatant=(id,owner,hidden=false)=>{
  const actor={id:'actor-'+id,uuid:'Actor.actor-'+id,name:'Actor '+id,type:'character',
    items:new Map(),effects:[],statuses:new Set(),system:{movement:{run:{value:6}}},
    testUserPermission(user){return user.isGM||user.id===owner;},
    get isOwner(){return this.testUserPermission(me);}};
  const power={id:'reaction-'+id,name:'Test Reaction',type:'power',actor,
    system:{action:'Reaction',duration:'Instant',powerSet:'Basic'}};
  actor.items.set(power.id,power);
  const token={id:'token-'+id,parent:scene,actor,movementAction:'walk',hidden,
    texture:{src:'icons/svg/mystery-man.svg'},get isOwner(){return actor.isOwner}};
  scene.tokens.set(token.id,token);
  const cb={id,actor,token,tokenId:token.id,sceneId:scene.id,name:actor.name,hidden,initiative:20,
    flags:{[SYS]:{turnTracker:{actionUsed:0,reactionUsed:0,movementUsed:0,movementMax:6,
      resetKey:'battle:regular:1:0:a',reactionSpendOrder:[],scopedReactionUsed:[]}}},
    getFlag(ns,key){return this.flags[ns]?.[key]},
    async setFlag(ns,key,value){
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
const combat={id:'battle',name:'Integration',scene,started:true,round:1,turn:0,combatant:a,
  turns:[a,b,secret],combatants:new Map([[a.id,a],[b.id,b],[secret.id,secret]]),getFlag(){return null}};
for(const cb of combat.turns)cb.combat=combat;
globalThis.canvas={scene,tokens:{controlled:[],placeables:[]}};
let socketHandler;
globalThis.game={system:{id:SYS},ready:true,user:me,users,combat,combats:new Map([[combat.id,combat]]),
  settings:{get(_ns,key){if(key==='compactCombatHUD')return true;return undefined;}},
  socket:{on(_channel,fn){socketHandler=fn;},emit(channel,payload){parentPort.postMessage({kind:'packet',channel,payload});}}};
await import('../../scripts/combat/turn-tracker.mjs');
call('ready');
const tracker=game.multiverseD616.turnTracker;
const state=id=>tracker.getState(combat.combatants.get(id));
const inspect=id=>{
  const cb=combat.combatants.get(id),actor=cb.actor;
  const token={id:cb.token.id,document:cb.token,actor,get isOwner(){return actor.isOwner}};
  return {state:state(id),hud:hudResourceState({actor,token,combat,tracker,isGM:me.isGM}),
    strip:combatantsInInitiativeOrder(combat,me.isGM).map(c=>c.id)};
};
parentPort.on('message',async m=>{
  try{
    if(m.kind==='packet'){
      await socketHandler(m.payload,m.sender);
      parentPort.postMessage({kind:'delivered',deliveryId:m.deliveryId});
      return;
    }
    if(m.kind==='flag'){
      const cb=combat.combatants.get(m.id);
      cb.flags[m.ns]??={};cb.flags[m.ns][m.key]=m.value;
      call('updateCombatant',cb,{flags:{[m.ns]:{[m.key]:m.value}}},{},m.sender);
      return;
    }
    if(m.kind!=='command')return;
    const cb=combat.combatants.get(m.id??'a');
    let result;
    switch(m.op){
      case 'inspect':result=inspect(cb.id);break;
      case 'role':result=me.isGM;break;
      case 'reaction':result=await tracker.trackItemUse(cb.actor.items.get('reaction-'+cb.id),'reaction',cb);break;
      case 'refund':result=await tracker.refundReaction(cb);break;
      case 'move':result=await tracker.consumeMovement(cb);break;
      case 'setActive':users.get(m.userId).active=m.active;result=true;break;
      case 'newRound':combat.round=m.round;call('updateCombat',combat,{round:m.round},{},'gm');result=true;break;
      default:throw Error('Unknown fixture command: '+m.op);
    }
    parentPort.postMessage({kind:'response',requestId:m.requestId,result});
  }catch(e){
    parentPort.postMessage({kind:'error',requestId:m.requestId,deliveryId:m.deliveryId,message:e.stack??String(e)});
  }
});
parentPort.postMessage({kind:'ready'});
