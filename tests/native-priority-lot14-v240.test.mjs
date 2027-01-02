import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectLot14Source,braceReduction,confirmLot14Brace,retroBraceChoices,braceHealthRefund,confirmRetroactiveBrace,validLot14Counter,isLot14Brace,isLot14Counter} from '../scripts/native-priority-lot14.mjs';
import {rollSignature} from '../scripts/multi-target-combat.mjs';
import {resolvePowerRoll} from '../scripts/power-rolls.mjs';
const S='multiverse-d616',pos='c:1:1';
const catalog=JSON.parse(readFileSync(new URL('./fixtures/catalog-v302/powers.json',import.meta.url))).items;
const power=(name,set)=>({...catalog.find(i=>i.name===name&&(!set||i.system.powerSet===set)),id:name});
function roll(total,face=4){return {total,terms:[{rolls:[{dice:[{results:[{result:3,active:true}]}]},{dice:[{results:[{result:face,active:true}]}]},{dice:[{results:[{result:3,active:true}]}]}]}]};}
function msg(id,token,flags,r){return {id,speaker:{scene:'s',token},flags:{[S]:flags},rolls:r?[r]:[],getFlag(ns,k){return this.flags[ns]?.[k]},async setFlag(ns,k,v){this.flags[ns][k]=v}};}
function setup({total=8,kind='close',category='health',x=1}={}){
 const scene={id:'s',grid:{size:100},tokens:new Map()};
 const add=(id,x)=>{const a={id,uuid:`Actor.${id}`,name:id,items:new Map(),system:{reach:1,attributes:{rank:{value:3}},abilities:{mle:{value:3,defense:13},agl:{value:3,defense:13}}}};const t={id,name:id,actor:a,x:x*100,y:0,width:1,height:1,parent:scene};scene.tokens.set(id,t);return t;};
 const caster=add('caster',0),attacker=add('attacker',x),item={id:'w',type:'weapon',system:{attackKind:kind,attackTarget:kind==='close'?'mle':'agl'}};attacker.actor.items.set('w',item);
 const source=msg('source','attacker',{itemId:'w',ability:item.system.attackTarget,attackTarget:item.system.attackTarget,damageType:category,damageMultiplier:{finalDM:5},nativeLot13AbilityDamage:3,nativeLot13Position:pos,targets:[{uuid:'Scene.s.Token.caster'}]},roll(total));
 const messages=new Map([[source.id,source]]),posts=[];globalThis.game={user:{isGM:true},users:[],scenes:new Map([['s',scene]]),messages,combat:{started:true,id:'c',round:1,turn:1},settings:{get:()=>false}};globalThis.ChatMessage={create:async m=>posts.push(m)};
 return {scene,caster,attacker,source,messages,posts};
}
const ctx=(f,i)=>({version:1,sceneId:'s',casterId:'caster',itemId:i.id,sourceId:'source',position:pos,attackerId:'attacker',targetUuid:'Scene.s.Token.caster',signature:rollSignature(f.source.rolls[0])});
test('Riposte and Point-Blank Parry use standard damaging roll and retain Reaction classification',()=>{for(const n of ['Riposte','Point-Blank Parry']){const i=power(n);assert.ok(isLot14Counter(i));assert.equal(i.system.action,'Reaction');assert.equal(resolvePowerRoll(i).attack,true);}});
test('Riposte requires a missed Melee attack; Parry allows a nearby ranged miss',()=>{let f=setup();assert.ok(inspectLot14Source(power('Riposte'),f.source,f.scene,f.caster));f=setup({kind:'ranged'});assert.equal(inspectLot14Source(power('Riposte'),f.source,f.scene,f.caster),null);assert.ok(inspectLot14Source(power('Point-Blank Parry'),f.source,f.scene,f.caster));f=setup({x:5});assert.equal(inspectLot14Source(power('Point-Blank Parry'),f.source,f.scene,f.caster),null);});
test('Counter rejects hit, stale turn, unrelated victim, or repeated source',()=>{const i=power('Riposte');let f=setup({total:17});assert.equal(inspectLot14Source(i,f.source,f.scene,f.caster),null);f=setup();assert.equal(inspectLot14Source(i,f.source,f.scene,f.caster,{position:'c:1:2'}),null);f.messages.set('used',msg('used','caster',{nativeLot14Counter:ctx(f,i)},roll(17)));assert.equal(inspectLot14Source(i,f.source,f.scene,f.caster),null);f.messages.delete('used');f.source.flags[S].targets=[{uuid:'Scene.s.Token.other'}];assert.equal(inspectLot14Source(i,f.source,f.scene,f.caster),null);});
test('Counter damage validation refuses altered source and substituted target',()=>{const f=setup(),i=power('Riposte');f.caster.actor.items.set(i.id,i);const m=msg('counter','caster',{nativeLot14Counter:ctx(f,i),targets:[{uuid:'Scene.s.Token.attacker'}]},roll(17));f.messages.set(m.id,m);assert.ok(validLot14Counter(m));m.flags[S].targets=[{uuid:'Scene.s.Token.other'}];assert.equal(validLot14Counter(m),false);m.flags[S].targets=[{uuid:'Scene.s.Token.attacker'}];f.source.rolls[0]=roll(10);assert.equal(validLot14Counter(m),false);});
test('Both Brace variants require unresolved hit and never a Focus attack',()=>{for(const set of ['Martial Arts','Shield Bearer']){const i=power('Brace for Impact',set);assert.ok(isLot14Brace(i));let f=setup({total:17});assert.ok(inspectLot14Source(i,f.source,f.scene,f.caster));f.source.flags[S].combatChatResolution={targets:[]};assert.equal(inspectLot14Source(i,f.source,f.scene,f.caster),null);f=setup({total:17,category:'focus'});assert.equal(inspectLot14Source(i,f.source,f.scene,f.caster),null);}});
test('Brace GM confirmation binds one original roll, clamps damage and ignores other targets and Focus',async()=>{const f=setup({total:17}),i=power('Brace for Impact','Martial Arts');f.caster.actor.items.set(i.id,i);const req=msg('req','caster',{nativeLot14BraceRequest:{...ctx(f,i),amount:10}});assert.equal(await confirmLot14Brace(req),true);assert.equal(await confirmLot14Brace(req),false);const e={targetUuid:'Scene.s.Token.caster',category:'health'};assert.equal(braceReduction(f.source,e,22),10);assert.equal(braceReduction(f.source,e,6),6);assert.equal(braceReduction(f.source,{...e,category:'focus'},22),0);assert.equal(braceReduction(f.source,{...e,targetUuid:'Scene.s.Token.other'},22),0);assert.equal(braceReduction(f.source,e,0),0);f.source.rolls[0]=roll(18);assert.equal(braceReduction(f.source,e,22),0);});
test('Brace refuses invalid cost, duplicate original and stale signature',async()=>{const f=setup({total:17}),i=power('Brace for Impact','Shield Bearer');f.caster.actor.items.set(i.id,i);const req=msg('req','caster',{nativeLot14BraceRequest:{...ctx(f,i),amount:16}});await assert.rejects(confirmLot14Brace(req),/Focus inválido/);req.flags[S].nativeLot14BraceRequest.amount=5;await confirmLot14Brace(req);const duplicate=msg('req2','caster',{nativeLot14BraceRequest:{...ctx(f,i),amount:5}});await assert.rejects(confirmLot14Brace(duplicate),/inválido/);});

import {setSmartTargetIds} from '../scripts/smart-targets.mjs';

test('v14 counter targeting works when User.updateTokenTargets is absent, releases other targets',async()=>{
 const a={id:'a'},b={id:'b'},user={targets:new Set([b])};
 const placeables=[a,b].map(t=>({document:t,setTarget(active,opts){assert.equal(opts.user,user);assert.equal(opts.releaseOthers,false);if(active)user.targets.add(t);else user.targets.delete(t);}}));
 await setSmartTargetIds(['a'],{user,placeables});assert.deepEqual([...user.targets],[a]);
});
test('Counter and pre-damage Brace do not require incoming damage multiplier snapshot',()=>{
 let f=setup();delete f.source.flags[S].damageMultiplier;delete f.source.flags[S].nativeLot13AbilityDamage;
 assert.ok(inspectLot14Source(power('Riposte'),f.source,f.scene,f.caster));assert.ok(inspectLot14Source(power('Point-Blank Parry'),f.source,f.scene,f.caster));
 f=setup({total:17});delete f.source.flags[S].damageMultiplier;assert.ok(inspectLot14Source(power('Brace for Impact'),f.source,f.scene,f.caster));
});
function retroSetup(set='Martial Arts'){
 const f=setup({total:17}),i=power('Brace for Impact',set),a=f.caster.actor;
 a.items.set(i.id,i);a.system.health={value:62,max:90};a.system.focus={value:60,max:120};
 a.update=async changes=>{for(const [k,v] of Object.entries(changes))a.system[k.split('.')[1]].value=v;};
 a.testUserPermission=u=>u.id==='player';
 const targetUuid='Scene.s.Token.caster',candidate={targetUuid,actorUuid:a.uuid,healthBefore:90,healthAfter:62,damage:28,position:pos};
 const damage=msg('damage','attacker',{mmdrResolved:{at:1,braceCandidates:[candidate]}});
 const announce=msg('announce','attacker',{nativeBraceReceipt:{damageMessageId:damage.id,position:pos,targets:[{targetUuid,damage:28}]}});announce.author={isGM:true};
 const req=msg('request','caster',{nativeRetroBraceRequest:{version:1,announcementId:announce.id,sceneId:'s',casterId:'caster',itemId:i.id,targetUuid,position:pos,amount:10}});req.author={id:'player',isGM:false};
 f.messages.set(damage.id,damage);f.messages.set(announce.id,announce);f.messages.set(req.id,req);
 const state={reactionUsed:0,reactionMax:1};game.combat.combatants=[{tokenId:'caster',sceneId:'s',actor:a}];game.multiverseD616={turnTracker:{getState:()=>state,consumeReaction:async()=>{if(state.reactionUsed>=state.reactionMax)return false;state.reactionUsed++;return true;},refundReaction:async()=>{state.reactionUsed--;}}};
 return {...f,i,a,damage,announce,req,state,candidate};
}
test('Both Brace versions can restore 10 Health after confirmed 28 damage and spend 10 Focus + 1 Reaction exactly once',async()=>{
 for(const set of ['Martial Arts','Shield Bearer']){
  const f=retroSetup(set);assert.deepEqual(retroBraceChoices(f.i,f.scene,f.caster),[f.announce]);
  assert.equal(await confirmRetroactiveBrace(f.req),true);assert.equal(f.a.system.health.value,72);assert.equal(f.a.system.focus.value,50);assert.equal(f.state.reactionUsed,1);
  assert.equal(await confirmRetroactiveBrace(f.req),false);assert.equal(retroBraceChoices(f.i,f.scene,f.caster).length,0);
 }
});
test('Retroactive Brace rejects changed Health, stale turn, exhausted reaction and invalid cost without spending',async()=>{
 for(const [mutate,pattern] of [[f=>f.a.system.health.value=61,/Health mudou/],[f=>game.combat.turn=2,/turno/],[f=>f.state.reactionUsed=1,/Reação/],[f=>f.req.flags[S].nativeRetroBraceRequest.amount=16,/Limite/]]){
  const f=retroSetup();mutate(f);const old=f.a.system.health.value;await assert.rejects(confirmRetroactiveBrace(f.req),pattern);assert.equal(f.a.system.focus.value,60);assert.equal(f.a.system.health.value,old);
 }
});
test('Brace never restores more than the counterfactual damage allows when initial Health is low',()=>{
 assert.equal(braceHealthRefund({healthBefore:5,healthAfter:0,damage:28},15),0);
 assert.equal(braceHealthRefund({healthBefore:20,healthAfter:0,damage:28},15),7);
 assert.equal(braceHealthRefund({healthBefore:90,healthAfter:62,damage:28},10),10);
});
