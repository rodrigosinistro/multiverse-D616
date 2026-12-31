import {authorityHarness,tick} from './helpers/authority-documents.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {isResizeOtherPower,availableResizeOtherChoices,hasGrabbedStatus,withinTouch,
  validateResizeOtherUse,applyResizeOtherToTarget,promptResizeOtherChoice,registerResizeOtherSocket,requestResizeOther} from '../scripts/resize-other.mjs';
import { applyGrowChoice } from '../scripts/grow-size.mjs';
import { applyShrinkChoice } from '../scripts/shrink-size.mjs';
import { effectiveActorTokenSize } from '../scripts/token-size.mjs';
const SYSTEM='multiverse-d616';
let id=0;
const sizeIds=['microscopic','miniature','tiny','little','small','average','big','huge','gigantic','titanic','gargantuan'];
const sizeConfig={sizeEffects:Object.fromEntries(sizeIds.map(key=>[key,{
  name:key+' Effects',flags:{[SYSTEM]:{managedSize:true}},changes:[
    {key:'system.size',value:key,mode:5},
    {key:'system.abilities.mle.defense',value:key==='huge'?-2:0,mode:2},
  ]}]))};
const place=(actor,{x=0,y=0,size=1,linked=true}={})=>{
 const t={id:`t${++id}`,uuid:`Scene.TEST.Token.t${id}`,name:actor.name,
  parent:{id:'TEST'},actor,actorLink:linked,x,y,width:size,height:size,depth:size,
  async update(patch){Object.assign(this,patch)},};
 actor.token=t;
 return t;
};
function actor(name,powers=[],{natural='average',rank=3,synthetic=false}={}){
 const a={id:`actor${++id}`,uuid:`Actor.a${id}`,name,isToken:synthetic,isOwner:true,
  _source:{system:{size:natural}},system:{size:natural,attributes:{rank:{value:rank}}},
  items:{contents:powers.map((p,i)=>({name:p,type:'power',id:`item-${i}`}))},
  effects:{contents:[]},prototypeToken:{width:1,height:1,depth:1},
  async update(patch){for(const[k,v]of Object.entries(patch)){if(k.startsWith('prototypeToken.'))this.prototypeToken[k.slice(15)]=v;}},
  async createEmbeddedDocuments(type,rows){assert.equal(type,'ActiveEffect');for(const row of rows)this.effects.contents.push({...structuredClone(row),id:`fx-${++id}`});},
  async deleteEmbeddedDocuments(type,keys){assert.equal(type,'ActiveEffect');this.effects.contents=this.effects.contents.filter(e=>!keys.includes(e.id));},
  getActiveTokens(){return this.isToken?[this.token]:this.placed??[]},
 };
 return a;
}
function setup(){
 const a=actor('Caster',['Grow 3','Shrink 2']);const b=actor('Target');
 const source=place(a),target=place(b,{x:100});a.placed=[source];b.placed=[target];
 return{a,b,source,target,item:{id:'resize-item',name:'Resize Other',type:'power'}};
}

const gm={id:'GM',isGM:true,active:true},owner={id:'OWNER',isGM:false,active:true},other={id:'OTHER',isGM:false,active:true};
async function setupSocket(){
 const {a,b,source,target,item}=setup();a.items.contents.push(item);
 a.items.get=key=>a.items.contents.find(i=>i.id===key);
 a.testUserPermission=u=>u.id===owner.id;
 b.testUserPermission=u=>u.id===owner.id;
 const users=new Map([[gm.id,gm],[owner.id,owner],[other.id,other]]);users.activeGM=gm;
 const entries=new Map([[a.uuid,a],[source.uuid,source],[target.uuid,target]]);
 globalThis.fromUuid=async uuid=>entries.get(uuid)??null;
 globalThis.CONFIG={MULTIVERSE_D616:sizeConfig};globalThis.canvas={scene:{id:'TEST'},grid:{size:100},tokens:{placeables:[source]}};
 const harness=authorityHarness({on(){}});
 globalThis.game={user:gm,users,multiverseD616:{}};
 registerResizeOtherSocket();
 const request={
 casterUuid:a.uuid,itemId:item.id,targetTokenUuid:target.uuid,casterTokenUuid:source.uuid,choice:'big',voluntary:true};
 globalThis.ChatMessage={create:harness.create};
 return {a,b,source,target,item,request,entries,harness,deliver:(p,sender,opts)=>harness.incoming('resizeOther',p,sender,opts)};
}

test('MP13: document sender must match requester AND own caster',async()=>{
 const w=await setupSocket();const forged=w.deliver(w.request,other.id,{requesterId:owner.id});
 await tick();assert.equal(forged.getFlag(SYSTEM,'authorityResult'),undefined);assert.equal(w.target.width,1);
 assert.equal((await w.deliver(w.request,other.id).completion).ok,false);
 const legit=await w.deliver(w.request,owner.id).completion;assert.equal(legit.ok,true);assert.equal(w.target.width,2);
});
test('MP14: source token must belong to exact casting Actor',async()=>{
 const w=await setupSocket();w.source.x=5000;
 const stranger=actor('Stranger'),token=place(stranger,{x:0});w.entries.set(token.uuid,token);
 assert.equal(withinTouch(w.source,w.target,100),false);assert.equal(withinTouch(token,w.target,100),true);
 assert.equal((await w.deliver({...w.request,casterTokenUuid:token.uuid},owner.id).completion).ok,false);assert.equal(w.target.width,1);
});
test('MP15: only addressed GM may acknowledge the correlated Resize request',async()=>{
 const w=await setupSocket();game.user=owner;
 const p=requestResizeOther(w.a,w.item,{targetTokenUuid:w.target.uuid,casterTokenUuid:w.source.uuid,choice:'big',voluntary:true});
 await tick();const req=w.harness.docs.at(-1);const q=req.getFlag(SYSTEM,'authorityRequest');
 w.harness.reply(req,other.id,{id:q.id,recipientId:owner.id,ok:true,value:{category:'big'}});
 assert.equal(await Promise.race([p.then(()=>true),tick().then(()=>false)]),false);assert.equal(w.target.width,1);
 game.user=gm;w.harness.deliver(req,owner.id);await req.completion;game.user=owner;w.harness.reply(req,gm.id);
 assert.equal((await p).category,'big');assert.equal(w.target.width,2);
});
