import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {readCompendiumItems} from './helpers/read-compendium.mjs';
import {holdAttackRule,inspectHoldAttack} from '../scripts/linked-attack-rules.mjs';
import {sourceMatchesHold,restraintIdentity,telekineticOriginLive} from '../scripts/hold-provenance.mjs';
import {telekineticHold,slipGroups,tossPlan} from '../scripts/lot33-rules.mjs';
import {authorizeHoldUse,rangeSnapshot,resolveRangeApproval,requestRangeApproval,acceptRangeDecision,consumeHoldApproval,claimTelekineticBinding,resolveActualPower} from '../scripts/combat-preflight-approval.mjs';
import {validatePowerTargets} from '../scripts/power-target-rules.mjs';
import {resolvePowerRoll} from '../scripts/power-rolls.mjs';
import {syncPowerConditions,confirmPowerDamageFromCard} from '../scripts/power-conditions.mjs';
import {listPowerEscapes} from '../scripts/power-escapes.mjs';
import {endConcentrationOnLastEscape} from '../scripts/held-concentration.mjs';
import {consumeTurnResources,validateTurnConsumption} from '../scripts/combat/turn-tracker-core.mjs';
import {nativeReactionUsage,GENERIC_REACTION} from '../scripts/combat/native-scoped-reactions.mjs';

const S='multiverse-d616',REQ='combatRangeRequest',DONE='combatRangeDecision',powers=readCompendiumItems('powers');
let uid=0;
const collect=()=>{const c=[];c.get=id=>c.find(x=>x.id===id);return c;};
function doc(data){
 return {id:'doc'+(++uid),flags:{},...data,getFlag(s,k){return this.flags[s]?.[k];},
  async setFlag(s,k,v){(this.flags[s]??={})[k]=v;return this;},
  async update(ch){for(const [k,v] of Object.entries(ch)){const parts=k.split('.'),last=parts.pop(),dest=parts.reduce((o,p)=>o[p]??={},this);dest[last]=v;}return this;}
 };
}
function fixture(name='Crushing Grip',set='Martial Arts'){
 const gm={id:'gm',isGM:true},player={id:'a',isGM:false},other={id:'other',isGM:false};
 const users=Object.assign(new Map([[gm.id,gm],[player.id,player],[other.id,other]]),{activeGM:gm});
 const actors=new Map(),scene={id:'scene',grid:{type:1,size:100,distance:5},dimensions:{sceneRect:{x:0,y:0,width:4000,height:4000}},tokens:collect()};
 function actor(id){
  const a=doc({id,uuid:'Actor.'+id,type:'character',name:id,items:collect(),effects:collect(),statuses:new Set(),
    system:{reach:1,attributes:{rank:{value:3}},focus:{value:40,max:40},abilities:{log:{value:5,defense:14,damageMultiplier:3},mle:{value:5,defense:14,damageMultiplier:3},res:{defense:14},agl:{defense:14}}},
    testUserPermission(u){return u.id===id||u.isGM;},async createEmbeddedDocuments(_t,rows){const result=rows.map(data=>doc({...data,parent:this}));this.effects.push(...result);return result;},
    async deleteEmbeddedDocuments(_t,ids){for(const id of ids){const at=this.effects.findIndex(e=>e.id===id);if(at>=0)this.effects.splice(at,1);}}});actors.set(id,a);return a;
 }
 function token(a,id,x){const t=doc({id,uuid:'Scene.scene.Token.'+id,parent:scene,actor:a,x,y:100,width:1,height:1,elevation:0,name:id,documentName:'Token'});scene.tokens.push(t);return t;}
 const a=actor('a'),b=actor('b'),c=actor('c'),source=token(a,'source',100),target=token(b,'target',200),enemy=token(c,'enemy',500);
 function power(owner,n,s){const d=powers.find(i=>i.name===n&&(!s||i.system.powerSet===s));assert.ok(d,n);const i=doc({...d,id:d._id,actor:owner});owner.items.push(i);return i;}
 const item=power(a,name,set),combat={id:'combat',started:true,round:1,turn:0,scene,combatants:collect()},messages=new Map();
 const state={actionMax:1,actionUsed:0,reactionMax:1,reactionUsed:0,movementMax:5,movementUsed:0,scopedReactionUsed:[],reactionSpendOrder:[]};
 const cb={id:'cb',actor:a,token:source,tokenId:source.id,sceneId:scene.id,combat};combat.combatants.push(cb);combat.combatant=cb;
 globalThis.game={user:gm,users,actors,scenes:new Map([[scene.id,scene]]),combat,messages,settings:{get:()=>undefined}};
 globalThis.canvas={scene,ready:true,grid:{size:100},tokens:{placeables:scene.tokens}};
 globalThis.ui={notifications:{warn(){},info(){}}};globalThis.CONFIG={statusEffects:[]};
 globalThis.foundry={utils:{randomID:()=>String(++uid)}};globalThis.fromUuid=async id=>scene.tokens.find(t=>t.uuid===id)??[...actors.values()].find(a=>a.uuid===id);
 globalThis.ChatMessage={async create(data){const m=doc({...data,author:game.user});messages.set(m.id,m);return m;}};
 const add=(a,status,flags={})=>{const e=doc({parent:a,statuses:[status],flags:{core:{statusId:status},[S]:flags}});a.effects.push(e);return e;};
 function physical({from=source,to=target,manual=false,status='mmrpg.grabbed',legacy=false}={}){
  return add(to.actor,status,manual?{}:{powerCondition:{messageId:'grab-'+(++uid),sourceActorUuid:from.actor.uuid,...(!legacy?{sourceTokenUuid:from.uuid}:{}),recipientUuid:to.uuid,sourceItemId:'technique',powerName:'Grappling Technique',status:status==='mmrpg.pinned'?'pinned':'grabbed'}});
 }
 function remote({from=source,to=target,legacy=false,pin=false}={}){
  const i=from.actor.items.find(i=>i.name==='Telekinetic Grab')??power(from.actor,'Telekinetic Grab');
  const fx=add(from.actor,'concentration',{concentrationPower:{transient:true,itemId:i.id}});
  const info={messageId:'tk-'+(++uid),sourceActorUuid:from.actor.uuid,...(!legacy?{sourceTokenUuid:from.uuid}:{}),recipientUuid:to.uuid,sourceItemId:i.id,concentrationEffectId:fx.id,powerName:i.name};
  const e=add(to.actor,'mmrpg.power-grabbed',{powerCondition:{...info,status:'grabbed'}}),p=pin?add(to.actor,'mmrpg.pinned',{powerCondition:{...info,status:'pinned'}}):null;
  return {i,fx,e,p,info};
 }
 const inspect=()=>inspectHoldAttack({item,source,target});
 const authorize=(choose=async()=>true)=>authorizeHoldUse({item,scene,source,targets:[target],choose});
 const consume=(proof,user=gm)=>consumeHoldApproval(proof,{combatant:cb,item,user});
 return {gm,player,other,a,b,c,source,target,enemy,scene,item,combat,cb,state,power,token,add,physical,remote,inspect,authorize,consume,messages};
}

test('four exact attack identities, original ability/defenses and one-target restriction',()=>{
 for(const [name,set,ability,defense] of [['Crushing Grip','Martial Arts','mle','res'],['Crushing Grip','Super-Strength','mle','res'],['Spin & Throw','Martial Arts','mle','mle'],['Telekinetic Crush','Telekinesis','log','res']]){
  const f=fixture(name,set);assert.ok(holdAttackRule(f.item));assert.equal(holdAttackRule({...f.item,system:{...f.item.system,powerSet:'Custom'}}),null);
  const profile=resolvePowerRoll(f.item);assert.equal(profile.ability,ability);assert.equal(profile.attackTarget,defense);
  assert.equal(validatePowerTargets(f.item,[]).ok,false);assert.equal(validatePowerTargets(f.item,[f.target.uuid]).ok,true);assert.equal(validatePowerTargets(f.item,[f.target.uuid,f.enemy.uuid]).ok,false);
 }
});
test('physical attacks require a live physical grab by the actual source, not Pinned or another actor',()=>{
 for(const [name,set] of [['Crushing Grip','Martial Arts'],['Crushing Grip','Super-Strength'],['Spin & Throw','Martial Arts']]){
  const f=fixture(name,set);assert.equal(f.inspect().ok,false);f.physical({status:'mmrpg.pinned'});f.physical({from:f.enemy});f.remote();
  assert.equal(f.inspect().ok,false);const e=f.physical();assert.equal(f.inspect().ok,true);e.disabled=true;assert.equal(f.inspect().ok,false);
 }
});
test('manual physical grab requires explicit GM confirmation; declining does not grant authority',async()=>{
 const f=fixture();f.physical({manual:true});assert.equal(f.inspect().manual,true);
 assert.equal(await f.authorize(async d=>{assert.match(d.content,/manualmente|manual/);return false;}),false);
 const p=await f.authorize();assert.ok(p);assert.equal(f.consume(p),true);
});
test('Spin & Throw requires GM lifting confirmation even with known hold, including movement on a miss',async()=>{
 const f=fixture('Spin & Throw','Martial Arts');f.physical();assert.equal(f.inspect().lift,true);
 assert.equal(await f.authorize(async d=>{assert.match(d.content,/levantar/);assert.match(d.content,/falha/);return false;}),false);
 assert.ok(await f.authorize());
});
test('new token origin rejects another linked token; legacy original message resolves exact source',()=>{
 const f=fixture();const sibling=f.token(f.a,'sibling',300),e=f.physical({from:sibling});
 assert.equal(f.inspect().ok,false);delete e.flags[S].powerCondition.sourceTokenUuid;
 assert.equal(f.inspect().ok,false,'ambiguous legacy source without message is not attributed to any sibling');
 const id=e.flags[S].powerCondition.messageId;f.messages.set(id,{speaker:{scene:f.scene.id,token:sibling.id}});assert.equal(f.inspect().ok,false);
 f.messages.set(id,{speaker:{scene:f.scene.id,token:f.source.id}});assert.equal(f.inspect().ok,true);
});
test('legacy single actor token may recover an old hold even if original message is gone',()=>{
 const f=fixture();f.physical({legacy:true});assert.equal(f.inspect().ok,true);
});
test('Telekinetic Crush and Toss require exact active, transient, usable Telekinetic Grab',()=>{
 const f=fixture('Telekinetic Crush','Telekinesis');f.physical();f.remote({from:f.enemy});assert.equal(f.inspect().ok,false);
 const h=f.remote();assert.equal(f.inspect().ok,true);assert.ok(telekineticHold(f.source,f.target));
 h.fx.disabled=true;assert.equal(f.inspect().ok,false);h.fx.disabled=false;
 h.fx.flags[S].concentrationPower.transient=false;assert.equal(f.inspect().ok,false);
 h.fx.flags[S].concentrationPower.transient=true;
 h.e.flags[S].powerCondition.sourceTokenUuid=f.token(f.a,'sibling',400).uuid;assert.equal(f.inspect().ok,false);
});
test('GM approval is one-shot, exact actor/item/token and live restraint, invalid after removal',async()=>{
 const f=fixture();const e=f.physical(),p=await f.authorize();assert.ok(p);
 assert.equal(f.consume(p,f.other),false);e.disabled=true;assert.equal(f.consume(p),false);e.disabled=false;
 const q=await f.authorize();assert.equal(f.consume(q),true);assert.equal(f.consume(q),false);
 const r=await f.authorize();f.target.x+=100;assert.equal(f.consume(r),false);
});
test('player private request is GM resolved and cannot be approved if no hold exists',async()=>{
 const f=fixture();game.user=f.player;
 const result=requestRangeApproval({item:f.item,scene:f.scene,source:f.source,targets:[f.target],purpose:'hold',timeout:1500});await Promise.resolve();
 const m=[...f.messages.values()][0];assert.deepEqual(m.whisper,[f.gm.id,f.player.id]);
 assert.equal(await resolveRangeApproval(m,true),false);game.user=f.gm;
 assert.equal(await resolveRangeApproval(m,true),false);
 assert.equal(acceptRangeDecision(m,{},f.gm.id),true);assert.equal(await result,false);
});
test('private target effect is validated only on GM; successful auth binds the actual player and cannot be replayed',async()=>{
 const f=fixture();f.physical();game.user=f.player;
 const waiting=f.authorize();await Promise.resolve();
 const m=[...f.messages.values()][0];game.user=f.gm;
 assert.equal(await resolveRangeApproval(m,true),true);
 assert.equal(acceptRangeDecision(m,{},f.player.id),false);assert.equal(acceptRangeDecision(m,{},f.gm.id),true);
 const p=await waiting;assert.equal(p.id,m.id);assert.equal(f.consume(p),false);assert.equal(f.consume(p,f.player),true);assert.equal(f.consume(p,f.player),false);
});
test('actual GM turn transaction rejects absent/stale proof before spending Reaction',async()=>{
 const f=fixture(),e=f.physical(),proof=await f.authorize();
 let state=f.state;
 const code=readFileSync(new URL('../scripts/combat/turn-tracker.mjs',import.meta.url),'utf8');
 const apply=vm.runInNewContext('('+code.slice(code.indexOf('async function applyRequest('),code.indexOf('\nasync function requestUpdate('))+')',{
  game,SYSTEM_ID:S,resolveCombatant:()=>f.cb,canControl:()=>true,combatForId:()=>f.combat,timeOutPhase:()=>null,phaseAllows:()=>true,actorTimeTagged:()=>false,
  combatantActor:c=>c.actor,movementSpeedFor:()=>5,stateFor:()=>state,ensureLightningBank:async()=>state,hasLightningActions:()=>false,lightningRoundKey:()=>"",persistState:async(_c,s)=>{state=s;},validateTurnConsumption,consumeTurnResources,resolveActualPower,holdAttackRule,consumeHoldApproval,
  nativeScopedReactionDecision:()=>({ok:true,scope:GENERIC_REACTION}),nativeReactionUsage,GENERIC_REACTION,genericReactionMaximum:()=>1
 });
 const base={operation:'consume',resources:['reaction'],itemId:f.item.id};
 assert.equal(await apply(base,f.gm),false);assert.equal(state.reactionUsed,0);
 e.disabled=true;assert.equal(await apply({...base,holdApproval:proof},f.gm),false);assert.equal(state.reactionUsed,0);
 e.disabled=false;const fresh=await f.authorize();assert.equal(await apply({...base,holdApproval:fresh},f.gm),true);assert.equal(state.reactionUsed,1);
});
function fantasticRoll(){return {total:20,options:{},terms:[{roll:{terms:[{rolls:[{dice:[{results:[{active:true,result:3}]}]},{dice:[{constructor:{name:'MarvelDie'},results:[{active:true,result:1}]}]},{dice:[{results:[{active:true,result:3}]}]}]}]}}]};}
async function crushCard(f){
 const proof=await f.authorize();assert.ok(proof);assert.equal(f.consume(proof),true);
 const m=await ChatMessage.create({speaker:{scene:f.scene.id,token:f.source.id,actor:f.a.id},rolls:[fantasticRoll()],flags:{[S]:{itemId:f.item.id,holdApproval:proof,attackTarget:'res',targets:[{uuid:f.target.uuid,actorUuid:f.b.uuid}]}}});
 await syncPowerConditions(m);
 assert.equal(f.b.effects.filter(e=>e.flags[S]?.powerCondition?.powerName==='Telekinetic Crush').length,0);
 assert.ok(m.getFlag(S,'nativeHoldBinding'));return m;
}
test('Fantastic Crush Pin remains linked to original hold, one escape TN20, Toss accepts group',async()=>{
 const f=fixture('Telekinetic Crush','Telekinesis'),h=f.remote(),m=await crushCard(f);
 const dmg={id:'damage',getFlag:(_s,k)=>k==='sourceMessageId'?m.id:null};
 await confirmPowerDamageFromCard(dmg,'full',[{targetUuid:f.target.uuid,delta:8,category:'health'}]);
 const pin=f.b.effects.find(e=>e.flags[S]?.powerCondition?.powerName==='Telekinetic Crush');assert.ok(pin);
 assert.equal(restraintIdentity(pin).concentrationEffectId,h.fx.id);assert.equal(restraintIdentity(pin).messageId,h.info.messageId);
 assert.equal(slipGroups(f.b).length,1);assert.equal(telekineticHold(f.source,f.target).effects.length,2);assert.equal(telekineticHold(f.source,f.target).other.length,0);
 assert.deepEqual(listPowerEscapes(f.b).map(x=>[x.power,x.tn]),[['Telekinetic Grab',20]]);
 await f.b.deleteEmbeddedDocuments('ActiveEffect',[h.e.id]);assert.equal(await endConcentrationOnLastEscape(h.e),false);
 await f.b.deleteEmbeddedDocuments('ActiveEffect',[pin.id]);assert.equal(await endConcentrationOnLastEscape(pin),true);
 assert.equal(f.a.effects.get(h.fx.id),undefined);
});
test('late confirmed Crush damage cannot recreate Pin after original Grab escaped',async()=>{
 const f=fixture('Telekinetic Crush','Telekinesis'),h=f.remote(),m=await crushCard(f);
 await f.b.deleteEmbeddedDocuments('ActiveEffect',[h.e.id]);await endConcentrationOnLastEscape(h.e);
 await confirmPowerDamageFromCard({id:'damage',getFlag:(_s,k)=>k==='sourceMessageId'?m.id:null},'full',[{targetUuid:f.target.uuid,delta:8,category:'health'}]);
 assert.equal(f.b.effects.length,0);
});
test('new exact token provenance used in shared Toss and ordinary conditions',()=>{
 const main=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8'),conditions=readFileSync(new URL('../scripts/power-conditions.mjs',import.meta.url),'utf8');
 assert.match(main,/authorizeHoldUse\(\{item:this,scene,source,targets\}\)/);assert.match(main,/reserveItemUse\?\.\(this,weatherResource[\s\S]*?holdCombatant,holdApproval\)/);
 assert.match(conditions,/sourceTokenUuid:casterToken\?\.uuid/);
});
