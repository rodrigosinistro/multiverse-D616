import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LOT43_POWERS,lot43Rule,lot43TargetsValid,lot43OriginalContext,lot43Confirmed,
  lot43Eligibility,lot43Visibility,confirmLot43BonusDamage,lot43Invocation,claimLot43Bonus,
  validateLot43BonusRoll,markLot43BonusPublished,useLot43Bonus} from '../scripts/fantastic-bonus-attacks.mjs';
import {rollSignature} from '../scripts/multi-target-combat.mjs';
import {combatChatPublicResolution} from '../scripts/combat-chat-v164.mjs';
import {getPowerDamageFactor} from '../scripts/power-fantastic-damage.mjs';
const S='multiverse-d616';
const names=Object.keys(LOT43_POWERS);
const catalog=JSON.parse(readFileSync(new URL('./fixtures/catalog-v302/powers.json',import.meta.url),'utf8'));
function findPower(obj,name){
 if(!obj||typeof obj!=='object')return null;
 if(obj.name===name&&obj.type==='power')return obj;
 for(const child of Object.values(obj)){const found=findPower(child,name);if(found)return found;}
 return null;
}
const roll=()=>({total:18,terms:[{rolls:[5,1,4].map(result=>({dice:[{results:[{result,active:true}]}]}))}]});
function doc(id,flags={},extra={}){
 return {id,flags:{[S]:flags},visible:true,isContentVisible:true,
  getFlag(s,k){return this.flags[s]?.[k];},
  async setFlag(s,k,v){this.flags[s][k]=v;return this;},
  async unsetFlag(s,k){delete this.flags[s][k];return this;},...extra};
}
function fixture(name='Chain Strikes'){
 const gm={id:'gm',isGM:true,active:true},player={id:'p',isGM:false,active:true},other={id:'other',isGM:false,active:true};
 const actor={id:'actor',uuid:'Actor.actor',items:new Map(),testUserPermission:u=>u.id==='p'||u.id==='other'};
 const item={...structuredClone(findPower(catalog,name)),id:'power',actor};
 actor.items.set(item.id,item);
 const scene={id:'scene',tokens:new Map()};
 const token=id=>({id,uuid:'Scene.scene.Token.'+id,parent:scene,actor:id==='source'?actor:{id:'a'+id}});
 const sourceToken=token('source'),target=token('target'),target2=token('target2');
 for(const t of [sourceToken,target,target2])scene.tokens.set(t.id,t);
 const combat={started:true,id:'combat',round:3,turn:0,combatant:{id:'c1',tokenId:sourceToken.id,sceneId:scene.id,actor},
  flags:{[S]:{}}};
 const users=new Map([[gm.id,gm],[player.id,player],[other.id,other]]);users.activeGM=gm;
 const settingsData=new Map();
 const game={user:gm,users,combat,settings:{get(s,k){return settingsData.get(k);}},scenes:new Map([[scene.id,scene]]),messages:new Map()};
 globalThis.game=game;globalThis.canvas={scene};
 const speaker={scene:scene.id,token:sourceToken.id,actor:actor.id};
 const source=doc('attack',{itemId:item.id},{speaker,author:player,rolls:[roll()],whisper:[],blind:false});
 game.messages.set(source.id,source);
 const mark=(targets=[target],opts={})=>{source.flags[S].lot43Attack=lot43OriginalContext(item,targets,speaker,combat,opts);return source.flags[S].lot43Attack;};
 const resultsFor=(targets=[target],label='ACERTO FANTÁSTICO',action='full',extra={})=>{
  const signature=rollSignature(source.rolls[0]),records=targets.map(t=>({targetUuid:t.uuid,label}));
  const entries=targets.map(t=>({targetUuid:t.uuid,hit:true,fantastic:label!=='ACERTOU'}));
  const results=targets.map(t=>({targetUuid:t.uuid,delta:5,heal:action==='heal',blocked:false,...extra}));
  source.flags[S].combatChatResolution=combatChatPublicResolution(records,results,{action,signature});
  const damage=doc('damage',{sourceMessageId:source.id,damageApplication:{sourceMessageId:source.id,rollSignature:signature,entries},
    mmdrResolved:{action,results}});
  game.messages.set(damage.id,damage);
  return {damage,results};
 };
 const cards=[];
 const grant=async({targets=[target],label='ACERTO FANTÁSTICO',action='full',extra={}}={})=>{
  mark(targets);
  const {damage,results}=resultsFor(targets,label,action,extra);
  return confirmLot43BonusDamage(damage,action,results,{game,create:async data=>{cards.push(data);return {id:'grant'};}});
 };
 return {game,gm,player,other,actor,item,combat,source,speaker,target,target2,sourceToken,scene,mark,resultsFor,grant,cards,settingsData};
}

test('only canonical named powers, initial costs, Edge and native damage factors preserved',()=>{
 for(const name of names){
  const f=fixture(name);
  assert.ok(lot43Rule(f.item));
  assert.equal(lot43Rule({...f.item,system:{...f.item.system,powerSet:'Basic'}}),null);
  assert.equal(lot43Rule({...f.item,type:'weapon'}),null);
  assert.equal(lot43TargetsValid(f.item,[f.target]),true);
  assert.equal(lot43TargetsValid(f.item,[f.target,f.target2]),name!=='Chain Strikes');
  assert.equal(lot43TargetsValid(f.item,[f.target,f.target2],{bonus:true}),false);
  assert.equal(lot43TargetsValid(f.item,[f.target,f.target]),false);
  assert.equal(lot43TargetsValid(f.item,[],{bonus:true}),false);
  if(name==='Chain Strikes'){
   assert.equal(f.item.system.cost,'5 Focus');assert.equal(f.item.system.attackEdgeMode,'edge');
   assert.equal(getPowerDamageFactor(name,{fantastic:false}),1);
   assert.equal(getPowerDamageFactor(name,{fantastic:true}),2);
  }else{
   assert.equal(f.item.system.cost,name==='Slow-Motion Shoot-Dodge'?'10 Focus':'');
   assert.equal(getPowerDamageFactor(name,{fantastic:false}),.5);
   assert.equal(getPowerDamageFactor(name,{fantastic:true}),1);
  }
 }
 assert.equal(lot43Rule({type:'power',name:'Slow-Motion Shoot-Dodge',system:{powerSet:'Ranged Weapons'}})?.maxTargets,2);
});
test('original context requires same combatant token, a legal target count and active automation; no change to ordinary attacks',()=>{
 const f=fixture('Fast Attacks');
 assert.ok(f.mark([f.target,f.target2]));
 assert.equal(f.mark([f.target,f.target2,f.target]),null);
 assert.equal(lot43OriginalContext(f.item,[f.target],{...f.speaker,token:'different'},f.combat),null);
 assert.equal(lot43OriginalContext(f.item,[f.target],f.speaker,{...f.combat,started:false}),null);
 f.settingsData.set('automationPowerOverrides',{'extraAttacks::Fast Attacks':false});
 assert.equal(f.mark(),null);
});
test('GM confirms a single opportunity per real Fantastic roll, even two targets or zero unblocked damage',async()=>{
 for(const name of names){
  const f=fixture(name);
  const targets=name==='Chain Strikes'?[f.target]:[f.target,f.target2];
  assert.equal(await f.grant({targets,label:'SUCESSO FANTÁSTICO',extra:{delta:0}}),true);
  assert.equal(f.cards.length,1);
  assert.ok(f.source.getFlag(S,'lot43BonusReady').confirmed);
  assert.equal(await f.grant({targets}),false);
  assert.equal(f.cards.length,1);
  f.game.user=f.player;assert.equal(lot43Eligibility(f.source).ok,true);
 }
});
test('ordinary, missed, healing, intercepted, stale or unconfirmed results never unlock',async()=>{
 for(const opts of [{label:'ACERTOU'},{label:'FALHA FANTÁSTICA'},{action:'heal'},{extra:{blocked:true}}]){
  const f=fixture();assert.equal(await f.grant(opts),false);
 }
 const f=fixture();f.mark();
 const {damage,results}=f.resultsFor();
 damage.flags[S].damageApplication.rollSignature='stale';
 assert.equal(lot43Confirmed({source:f.source,damageMessage:damage,action:'full',results}),false);
 damage.flags[S].damageApplication.rollSignature=rollSignature(f.source.rolls[0]);
 delete damage.flags[S].mmdrResolved;
 assert.equal(lot43Confirmed({source:f.source,damageMessage:damage,action:'full',results}),false);
});
test('mixed multi-target results only grant if the actual nonblocked hit was Fantastic',()=>{
 const f=fixture('Weapons Blazing');f.mark([f.target,f.target2]);
 const {damage,results}=f.resultsFor([f.target,f.target2]);
 damage.flags[S].damageApplication.entries[1].fantastic=false;
 f.source.flags[S].combatChatResolution.targets[1].label='ACERTOU';
 results[0].blocked=true;
 assert.equal(lot43Confirmed({source:f.source,damageMessage:damage,action:'full',results}),false);
 results[0].blocked=false;
 assert.equal(lot43Confirmed({source:f.source,damageMessage:damage,action:'full',results}),true);
});
test('same turn and exact actor, native permissions, private message and individual pause checked every time',async()=>{
 const f=fixture();await f.grant();
 assert.equal(lot43Eligibility(f.source).ok,false); // connected player is the responsible executor
 f.game.user=f.other;assert.equal(lot43Eligibility(f.source).ok,false);
 f.game.user=f.player;assert.equal(lot43Eligibility(f.source).ok,true);
 f.source.isContentVisible=false;assert.equal(lot43Eligibility(f.source).ok,false);
 f.source.isContentVisible=true;
 f.combat.turn=1;assert.equal(lot43Eligibility(f.source).ok,false);
 f.combat.turn=0;f.combat.round=4;assert.equal(lot43Eligibility(f.source).ok,false);
 f.combat.round=3;f.combat.flags[S].bonusRound={active:true};assert.equal(lot43Eligibility(f.source).ok,false);
 delete f.combat.flags[S].bonusRound;
 f.settingsData.set('automationPowerOverrides',{'extraAttacks::Chain Strikes':false});
 assert.equal(lot43Eligibility(f.source).ok,false);
 f.settingsData.delete('automationPowerOverrides');
 f.player.active=false;f.game.user=f.gm;assert.equal(lot43Eligibility(f.source).ok,true);
});
test('selected one target, no arbitrary invocation, credit consumed once, child can obtain next credit',async()=>{
 const f=fixture('Chain Strikes');await f.grant();f.game.user=f.player;
 let calls=0,child;
 assert.equal(lot43Invocation(f.item,{}),null);
 f.item.roll=async opts=>{
  calls++;
  const ctx=lot43Invocation(f.item,opts.lot43Bonus);assert.ok(ctx);
  assert.equal((await claimLot43Bonus(ctx,[f.target.uuid])).ok,true);
  assert.equal(validateLot43BonusRoll(ctx,[f.target.uuid]).ok,true);
  assert.equal(validateLot43BonusRoll(ctx,[f.target2.uuid]).ok,false);
  child=doc('child',{itemId:f.item.id,lot43BonusParent:{sourceMessageId:f.source.id,claimId:ctx.claimId},
    lot43Attack:lot43OriginalContext(f.item,[f.target],f.speaker,f.combat,{bonus:true,parentId:f.source.id})},
    {speaker:f.speaker,rolls:[roll()],author:f.player,whisper:[],blind:false});
  f.game.messages.set(child.id,child);markLot43BonusPublished(ctx,child);
 };
 assert.equal(await useLot43Bonus(f.source),child);assert.equal(calls,1);
 await assert.rejects(()=>useLot43Bonus(f.source),/utilizado/);
 assert.equal(calls,1);
 // Each new Fantastic attack gets its own distinct receipt. Same target allowed.
 f.game.user=f.gm;
 const sig=rollSignature(child.rolls[0]),results=[{targetUuid:f.target.uuid,heal:false,blocked:false,delta:4}];
 child.flags[S].combatChatResolution=combatChatPublicResolution([{targetUuid:f.target.uuid,label:'ACERTO FANTÁSTICO'}],results,{action:'full',signature:sig});
 const next=doc('child-damage',{sourceMessageId:child.id,damageApplication:{sourceMessageId:child.id,rollSignature:sig,
  entries:[{targetUuid:f.target.uuid,hit:true,fantastic:true}]},mmdrResolved:{action:'full',results}});
 assert.equal(await confirmLot43BonusDamage(next,'full',results,{game:f.game,create:async()=>({id:'next'})}),true);
 f.game.user=f.player;assert.equal(lot43Eligibility(child).ok,true);
});
test('cancellation, incorrect target, failure before publication, and changed turn release or do not spend the opportunity',async()=>{
 const f=fixture('Fast Attacks');await f.grant();f.game.user=f.player;
 f.item.roll=async()=>false;assert.equal(await useLot43Bonus(f.source),null);
 assert.equal(f.source.getFlag(S,'lot43BonusUsed'),undefined);
 f.item.roll=async opts=>{
  const ctx=lot43Invocation(f.item,opts.lot43Bonus);
  assert.equal((await claimLot43Bonus(ctx,[f.target,f.target2])).ok,false);
  assert.equal((await claimLot43Bonus(ctx,[f.sourceToken])).ok,false);
  assert.equal((await claimLot43Bonus(ctx,[f.target])).ok,true);
  throw Error('roll publication failed');
 };
 await assert.rejects(()=>useLot43Bonus(f.source),/publication failed/);
 assert.equal(f.source.getFlag(S,'lot43BonusUsed'),undefined);
 f.item.roll=async opts=>{
  const ctx=lot43Invocation(f.item,opts.lot43Bonus);
  assert.equal((await claimLot43Bonus(ctx,[f.target])).ok,true);
  f.combat.turn=1;
  assert.equal(validateLot43BonusRoll(ctx,[f.target]).ok,false);
 };
 await useLot43Bonus(f.source);assert.equal(f.source.getFlag(S,'lot43BonusUsed'),undefined);
});
test('parallel clicks cannot create two local rolls; error after publication never refunds',async()=>{
 const f=fixture();await f.grant();f.game.user=f.player;
 let calls=0,go;
 f.item.roll=async opts=>{
  calls++;
  const ctx=lot43Invocation(f.item,opts.lot43Bonus);
  assert.equal((await claimLot43Bonus(ctx,[f.target])).ok,true);
  await new Promise(r=>{go=r;});
  const child=doc('child',{lot43BonusParent:{sourceMessageId:f.source.id,claimId:ctx.claimId}});
  markLot43BonusPublished(ctx,child);
  throw Error('post-roll error');
 };
 const first=useLot43Bonus(f.source);
 await new Promise(r=>setImmediate(r));
 await assert.rejects(()=>useLot43Bonus(f.source),/utilizado/);
 go();await assert.rejects(()=>first,/post-roll error/);
 assert.ok(f.source.getFlag(S,'lot43BonusUsed'));assert.equal(calls,1);
});
test('privacy follows exact original audience; blind and whisper do not become public',async()=>{
 const f=fixture();
 f.source.whisper=['gm','p'];f.source.blind=false;
 await f.grant();assert.deepEqual(f.cards[0].whisper,['gm','p']);assert.equal(f.cards[0].blind,false);
 assert.deepEqual(lot43Visibility(f.source),{mode:'gm',data:{whisper:['gm','p'],blind:false}});
 f.source.blind=true;
 assert.equal(lot43Visibility(f.source).mode,'blind');
});
test('native item roller only bypasses Focus/action for an authorized bonus; old attack logic and damage sequencing kept',()=>{
 const core=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
 assert.match(core,/lot43Invocation\(this,options.lot43Bonus\)/);
 assert.match(core,/claimLot43Bonus\(lot43Bonus,lockedPowerTargets\?\?mmD616CollectLocalTargets\(\)\)/);
 assert.match(core,/isAmplificationPower\(this\)\?\{spent:0,bonus:0,summary:""\}:lot43Bonus\?\{spent:0,bonus:0,summary:""\}/);
 assert.match(core,/const trackedItem=trackingActive&&!lot43Bonus&&classifyItemAction\(this\)\.resources\.length>0/);
 assert.match(core,/lot43Bonus\?\{force:true,requireTargets:true,maxTargets:1\}/);
 assert.match(core,/const checked=validateLot43BonusRoll\(lot43Bonus,systemFlags.targets\?\?\[\]\)/);
 assert.match(core,/systemFlags.focusAuto=true;systemFlags.focusSpent=0/);
 assert.match(core,/markLot43BonusPublished\(lot43Bonus,createdRollMessage\)/);
 assert.match(core,/installLot43Hooks\(\)/);
 // Same native roll retains actual card-specific modifiers, not a copied damage snapshot.
 assert.match(core,/const itemEdgeMode = String\(powerRoll.edgeMode \|\| this.system.attackEdgeMode/);
 assert.match(core,/resolveConditionReroll\(createdRollMessage, conditionEdges\)/);
 const helper=readFileSync(new URL('../scripts/damage-reduction-helper.js',import.meta.url),'utf8');
 assert.ok(helper.indexOf('await confirmLot43BonusDamage(message,action,receipt)')>helper.indexOf("await sourceMessage.setFlag(MODULE_ID,'combatChatResolution',published)"));
});
