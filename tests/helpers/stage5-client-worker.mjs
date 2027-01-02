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
if(workerData.lightning)users[Symbol.iterator]=users.values;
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
const movementNotices=[];
globalThis.ui={notifications:{warn(m){movementNotices.push(String(m));},info(){},error(){}}};

const scene={id:'scene',grid:{distance:5,size:100},tokens:new Map(),regions:new Map()};
const makeCombatant=(id,owner,hidden=false)=>{
  const actor={id:'actor-'+id,uuid:'Actor.actor-'+id,name:'Actor '+id,type:'character',documentName:'Actor',
    items:new Map(),effects:[],statuses:new Set(),system:{movement:{run:{value:6}},focus:{value:10},attributes:{rank:{value:3}}},
    flags:{[SYS]:{}},getFlag(ns,key){return this.flags[ns]?.[key]},
    async update(data){
      if(delayWrites)await new Promise(r=>setTimeout(r,delayWrites));
      if(Object.hasOwn(data,'system.focus.value'))this.system.focus.value=data['system.focus.value'];
      for(const [key,value] of Object.entries(data))if(key.startsWith('flags.'+SYS+'.'))this.flags[SYS][key.slice(('flags.'+SYS+'.').length)]=structuredClone(value);
      parentPort.postMessage({kind:'actorWrite',id,focus:this.system.focus.value,flags:structuredClone(this.flags)});return this;
    },
    async createEmbeddedDocuments(type,docs){return docs.map(d=>({id:randomUUID(),...d}));},
    async deleteEmbeddedDocuments(_type,ids){this.effects=this.effects.filter(e=>!ids.includes(e.id));},

    testUserPermission(user){return user.isGM||user.id===owner;},
    get isOwner(){return this.testUserPermission(me);}};
  const power={id:'reaction-'+id,name:'Test Reaction',type:'power',actor,
    system:{action:'Reaction',duration:'Instant',powerSet:'Basic'}};
  actor.items.set(power.id,power);
  actor.items.set('ordinary-'+id,{id:'ordinary-'+id,name:'Test Standard',type:'power',actor,system:{action:'Standard',duration:'Instant',powerSet:'Basic'}});
  const token={id:'token-'+id,parent:scene,actor,movementAction:'walk',hidden,x:0,y:0,elevation:0,async update(data){Object.assign(this,data);return this;},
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
const approvalMessages=new Map();
const {decideTurnResourceApproval}=await import('../../scripts/combat/turn-resource-approval.mjs');
if(workerData.approvalCards)globalThis.ChatMessage={create:async data=>{
  const m={...structuredClone(data),id:randomUUID(),getFlag(ns,key){return this.flags[ns]?.[key]},
    async update(change){this.content=change.content;this.flags[SYS].turnResourceApproval=change['flags.'+SYS+'.turnResourceApproval'];return this;}};
  approvalMessages.set(m.id,m);return m;
}};
await import('../../scripts/combat/turn-tracker.mjs');
call('ready');
const tracker=game.multiverseD616.turnTracker;
const {attributeActionPosition}=await import('../../scripts/combat/turn-tracker-core.mjs');
const {withAttributeAction}=await import('../../scripts/attribute-rolls.mjs');
const {debitFocus,refundFocus}=await import('../../scripts/focus-transactions.mjs');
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
    if(m.kind==='actorFlag'){const actor=combat.combatants.get(m.id).actor;actor.system.focus.value=m.focus;if(m.flags)actor.flags=structuredClone(m.flags);return;}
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
      case 'setupMovementConcentration':{
        const wall={id:'wall-'+cb.id,name:'Shield Wall',type:'power',actor:cb.actor,system:{powerSet:'Shield Bearer',action:'Movement'}};
        const power={id:'move-power-'+cb.id,name:'Test Movement',type:'power',actor:cb.actor,system:{powerSet:'Basic',action:'Movement'}};
        cb.actor.items.set(wall.id,wall);cb.actor.items.set(power.id,power);
        cb.actor.effects=[{id:'wall-effect',flags:{[SYS]:{concentrationPower:{transient:true,itemId:wall.id}}}}];
        result=true;break;
      }
      case 'concentrationCount':result=cb.actor.effects.length;break;
      case 'reserveMovementItem':{
        const receipt=await tracker.reserveItemUse(cb.actor.items.get('move-power-'+cb.id),null,cb);
        result=receipt?{id:receipt.id,combatId:receipt.combatId,combatantId:receipt.combatantId,resources:receipt.resources,position:receipt.position}:null;break;
      }
      case 'refundItemReceipt':result=await tracker.refundItemUse(m.receipt);break;
      case 'finishMovementItem':result=await tracker.finishItemUse({...m.receipt,item:cb.actor.items.get('move-power-'+cb.id)});break;
      case 'position':result=attributeActionPosition(combat);break;
      case 'delayWrites':delayWrites=m.ms;result=true;break;
      case 'consumeAction':result=await tracker.consumeAction(cb,m.receipt?{receipt:true}:undefined);break;
      case 'ordinaryPower':result=await tracker.trackItemUse(cb.actor.items.get('ordinary-'+cb.id),null,cb);break;
      case 'reset':result=await tracker.reset(cb);break;
      case 'grantInspect':result=cb.getFlag(SYS,'temporaryMovementPower');break;
      case 'addTeleport':cb.actor.items.set('teleport-'+cb.id,{id:'teleport-'+cb.id,name:'Teleport 1',type:'power',actor:cb.actor,system:{action:'Standard, ou movement',duration:'Instant',powerSet:'Teleportation'}});result=true;break;
      case 'teleport':result=await tracker.trackItemUse(cb.actor.items.get('teleport-'+cb.id),m.resource??'movement',cb);break;
      case 'focus':result=await debitFocus(cb.actor,m.amount);break;
      case 'focusRefund':result=await refundFocus(cb.actor,m.receipt);break;
      case 'focusInspect':result=cb.actor.system.focus.value;break;
      case 'refundReceipt':result=await tracker.refundAction(cb,m.receipt);break;
      case 'manualOverride':{const receipt=await tracker.reserveItemUse(cb.actor.items.get('ordinary-'+cb.id),null,cb);result=receipt?{id:receipt.id,combatId:receipt.combatId,combatantId:receipt.combatantId,position:receipt.position,resources:receipt.resources}:false;break;}
      case 'tokenPosition':result={x:cb.token.x,y:cb.token.y};break;
      case 'dragToken':{
        const token=cb.token,origin={x:token.x,y:token.y,elevation:0},user=m.actorUser??'owner';
        const changed={x:token.x+m.spaces*100},options={movement:{method:'dragging'}};
        if(m.coordinateFallback)call('preUpdateToken',token,changed,options,user);
        token.x=changed.x;
        if(m.coordinateFallback)call('updateToken',token,changed,options,user);
        const destination={x:token.x+(m.reportedOffset??0),y:token.y,elevation:0};
        call('moveToken',token,{id:randomUUID(),method:'dragging',origin,destination,spaces:m.spaces},{},users.get(user));
        result=true;break;
      }
      case 'movementNotices':result=movementNotices;break;
      case 'approvalCards':result=[...approvalMessages.values()].map(m=>({id:m.id,whisper:m.whisper,status:m.getFlag(SYS,'turnResourceApproval').status,content:m.content}));break;
      case 'decideApproval':result=await decideTurnResourceApproval(approvalMessages.get(m.messageId),m.approve);break;
      case 'inspect':result=inspect(cb.id);break;
      case 'lightningDialog':result={count:dialogCount,content:dialogContent};break;
      case 'chooseLightning':nextChoice=m.mode;result=await tracker.openLightningActions(cb.actor.items.get('lightning'));break;
      case 'moveTurn':combat.turn=m.turn;combat.combatant=combat.turns[m.turn];call('updateCombat',combat,{turn:m.turn},{},'gm');result=true;break;
      case 'role':result=me.isGM;break;
      case 'addScoped':cb.actor.items.set('always-ready',{id:'always-ready',name:'Always Ready',type:'power',actor:cb.actor,system:{powerSet:'Martial Arts',action:'Permanent'}});cb.actor.items.set('test-scoped',{id:'test-scoped',name:'Test Martial Reaction',type:'power',actor:cb.actor,system:{powerSet:'Martial Arts',action:'Reaction'}});result=true;break;
      case 'scoped':result=await tracker.trackItemUse(cb.actor.items.get('test-scoped'),'reaction',cb);break;
      case 'reaction':result=await tracker.trackItemUse(cb.actor.items.get('reaction-'+cb.id),'reaction',cb);break;
      case 'refund':result=await tracker.refundReaction(cb);break;
      case 'move':result=await tracker.consumeMovement(cb);break;
      case 'attack':result=!!await withAttributeAction(cb.actor,{attack:true,position:attributeActionPosition(combat)},
        {scene:scene.id,token:cb.tokenId},async()=>m.fail?null:{id:'roll'});break;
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
