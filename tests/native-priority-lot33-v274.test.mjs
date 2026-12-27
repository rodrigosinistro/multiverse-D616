import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import './bootstrap-v234.mjs';
import {S,flag} from '../scripts/lot32-state.mjs';
import {hasElementalForm,isElementalDispersed,syncElementalForm,FORM_FLAG,FORM_STATUS} from '../scripts/elemental-form.mjs';
import {slipGroups,telekineticHold,tossLandings,tossPlan} from '../scripts/lot33-rules.mjs';
import {REQ33,DONE33,isLot33,requestLot33,resolveLot33,refuseLot33,tossDamageEntries,registerLot33Hooks} from '../scripts/native-priority-lot33.mjs';
import {eligibleHealingTarget} from '../scripts/native-priority-lot21.mjs';
import {chooseSwap,approveSwap} from '../scripts/lot32-dialogs.mjs';
import {choicesFor,swapStatusCatalog,excludedSwapStatuses} from '../scripts/lot32-swap.mjs';

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const powers=JSON.parse(read('tests/fixtures/catalog-v302/powers.json')).items;
const collect=xs=>Object.assign(xs,{get(id){return this.find(d=>d.id===id);}});
let n=0;
function patch(d,data){for(const [k,v] of Object.entries(data)){
  if(k==='_id')continue;
  const parts=k.split('.'),prop=parts.pop(),dest=parts.reduce((o,p)=>o[p]??={},d);
  dest[prop]=structuredClone(v);
}}
function doc(data){return Object.assign({id:'doc'+(++n),flags:{}},data,{
  getFlag(s,k){return this.flags?.[s]?.[k];},
  async setFlag(s,k,v){(this.flags[s]??={})[k]=structuredClone(v);return this;},
  async update(data){patch(this,data);return this;}
});}
function actor(id){
  return doc({id,uuid:'Actor.'+id,name:id,documentName:'Actor',type:'character',items:collect([]),effects:collect([]),statuses:new Set(),
    system:{attributes:{rank:{value:3}},health:{value:80,max:80},focus:{value:60,max:60},
      abilities:{log:{value:5,damageMultiplier:3,defense:15},agl:{value:2,defense:12},mle:{defense:14},vig:{defense:13}}},
    testUserPermission(user,level){return user.id===id||level==='OBSERVER'&&this.readable===true;},
    getRollData(){return this.system.abilities;},
    async createEmbeddedDocuments(type,data){assert.equal(type,'ActiveEffect');const ds=data.map(d=>doc({...structuredClone(d),parent:this}));this.effects.push(...ds);return ds;},
    async deleteEmbeddedDocuments(type,ids){assert.equal(type,'ActiveEffect');for(const id of ids){const k=this.effects.findIndex(e=>e.id===id);if(k>=0)this.effects.splice(k,1);}},
    async toggleStatusEffect(id,{active}){if(active)this.statuses.add(id);else this.statuses.delete(id);}
  });
}
function power(a,name){
  const data=structuredClone(powers.find(i=>i.name===name));
  const i=doc({...data,id:data._id,actor:a,parent:a});a.items.push(i);return i;
}
function status(a,id,f={},extra={}){
  const effect=doc({name:id,parent:a,statuses:[id],disabled:false,flags:{core:{statusId:id},[S]:f},...extra});
  a.effects.push(effect);return effect;
}
function fixture(name='Telekinetic Toss'){
  const a=actor('a'),b=actor('b'),d=actor('d'),item=power(a,name);
  const scene=doc({id:'s',grid:{size:100,distance:5,type:1},dimensions:{sceneRect:{x:0,y:0,width:4000,height:4000}},
    async updateEmbeddedDocuments(type,changes,opts){assert.equal(type,'Token');assert.equal(opts.d616GroupForced,true);return changes.map(x=>{const t=this.tokens.get(x._id);patch(t,x);return t;});}});
  const token=(a,x,y)=>doc({id:a.id,uuid:'Scene.s.Token.'+a.id,parent:scene,actor:a,name:a.name,x,y,width:1,height:1,elevation:0});
  const source=token(a,300,300),thrown=token(b,600,300),target=token(d,1000,300);
  scene.tokens=collect([source,thrown,target]);
  const combatants=collect(scene.tokens.map(t=>({id:'c'+t.id,actor:t.actor,token:t,tokenId:t.id})));
  const combat=doc({id:'combat',started:true,round:1,turn:0,combatant:combatants[0],combatants,turns:combatants});
  const player={id:'a',isGM:false},gm={id:'gm',isGM:true},observer={id:'obs',isGM:false},messages=collect([]),bank={action:0,reaction:0};
  const tracker={async trackItemUse(i,r,cb){assert.equal(i.id,item.id);assert.equal(cb.actor,a);if(bank[r])return false;bank[r]++;return true;},
    async refundAction(){bank.action--;},async refundReaction(){bank.reaction--;}};
  globalThis.game={user:player,users:Object.assign(collect([player,gm,observer]),{activeGM:gm}),combat,
    actors:collect([a,b,d]),scenes:collect([scene]),messages,multiverseD616:{turnTracker:tracker}};
  globalThis.canvas={scene};globalThis.ui={notifications:{warn(){}}};
  globalThis.CONFIG={statusEffects:[]};globalThis.foundry={utils:{randomID:()=>String(++n)}};
  globalThis.ChatMessage={async create(data){const m=doc({...data,author:game.user});messages.push(m);return m;}};
  return {a,b,d,item,scene,source,thrown,target,combat,player,gm,observer,messages,bank};
}
function grab(f,{from=f.a,target=f.thrown,pinned=true,concentration=null,sourceId='grab'}={}){
  const i=from.items.find(i=>i.name==='Telekinetic Grab')??power(from,'Telekinetic Grab');
  const fx=concentration??doc({name:'Telekinetic Grab',parent:from,flags:{[S]:{concentrationPower:{itemId:i.id,transient:true}}}});
  if(!concentration)from.effects.push(fx);
  const info={messageId:sourceId,recipientUuid:target.uuid,sourceActorUuid:from.uuid,sourceItemId:i.id,
    powerName:'Telekinetic Grab',concentrationEffectId:fx.id};
  const g=status(target.actor,'mmrpg.power-grabbed',{powerCondition:{...info,status:'grabbed'}});
  const p=pinned?status(target.actor,'mmrpg.pinned',{powerCondition:{...info,status:'pinned'}}):null;
  return {i,fx,g,p};
}
const choice=(f,resource='action')=>({resource,thrownId:f.thrown.id,targetId:f.target.id});
const dice={marvelDie:4,damageMultiplier:3,abilityDamage:5,flatBonus:0};
async function request(f,selection=choice(f)){
  game.user=f.player;
  assert.equal(await requestLot33(f.item,{select:async()=>selection}),true);
  const m=f.messages.at(-1);game.user=f.gm;return m;
}
const confirm=async(_c,p)=>({approved:true,landing:p.landings?.[0]?.id});
const run=(m,result={success:true,fantastic:false,damage:dice},extra={})=>resolveLot33(m,{confirm,roll:async()=>result,...extra});

test('lot 33 uses exact Power Set identity; Elemental Form is passive',()=>{
  const f=fixture();assert.ok(isLot33(f.item));assert.ok(!isLot33({...f.item,system:{powerSet:'Magic'}}));
  assert.equal(isLot33(power(f.a,'Elemental Form')),false);
  assert.equal(isLot33(power(f.a,'Slip Free')),true);
});
test('Elemental Form disperses at zero, remains at negative and reforms only at 1 Health',async()=>{
  const f=fixture();game.user=f.gm;power(f.a,'Elemental Form');
  assert.equal(hasElementalForm(f.a),true);
  assert.equal(await syncElementalForm(f.a),null);
  f.a.system.health.value=0;
  assert.equal(await syncElementalForm(f.a,{announce:true}),'dispersed');
  const mark=f.a.effects.find(e=>flag(e,FORM_FLAG));assert.deepEqual(mark.statuses,[FORM_STATUS]);assert.equal(mark.showIcon,2);
  assert.match(f.messages.at(-1).content,/dispersou/);
  f.a.system.health.value=-100;assert.equal(await syncElementalForm(f.a),null);assert.equal(f.a.effects.length,1);
  f.a.system.health.value=0;assert.equal(await syncElementalForm(f.a),null);
  const unrelated=status(f.a,'mmrpg.deafened');
  f.a.system.health.value=1;assert.equal(await syncElementalForm(f.a,{announce:true}),'reformed');assert.deepEqual([...f.a.effects],[unrelated]);
  assert.match(f.messages.at(-1).content,/recompôs/);
});
test('Elemental Form ignores nonowners, ordinary actors and removes stale state when power removed',async()=>{
  const f=fixture();const i=power(f.a,'Elemental Form');f.a.system.health.value=0;
  assert.equal(await syncElementalForm(f.a),null);assert.equal(f.a.effects.length,0);
  game.user=f.gm;assert.ok(isElementalDispersed(f.a));await syncElementalForm(f.a);
  f.a.items.splice(f.a.items.indexOf(i),1);assert.equal(await syncElementalForm(f.a),'reformed');assert.equal(f.a.effects.length,0);
  await syncElementalForm(f.b);assert.equal(f.b.effects.length,0);
});
test('Elemental Form remains eligible for healing below ordinary death threshold',()=>{
  const f=fixture();power(f.a,'Elemental Form');f.a.system.health.value=-80;f.b.system.health.value=-80;
  assert.equal(eligibleHealingTarget('cure',f.d,f.a),true);
  assert.equal(eligibleHealingTarget('cure',f.d,f.b),false);
  status(f.a,'mmrpg.dead');assert.equal(eligibleHealingTarget('cure',f.d,f.a),false);
});
test('Slip Free groups exactly the triggering grab/pin and excludes other statuses/mixed effects',()=>{
  const f=fixture('Slip Free');const {g,p}=grab(f,{from:f.b,target:f.source});
  const other=status(f.a,'mmrpg.grabbed'),unrelated=status(f.a,'mmrpg.paralyzed');
  status(f.a,'mmrpg.pinned',{}, {statuses:['mmrpg.pinned','mmrpg.deafened']});
  const groups=slipGroups(f.a);assert.equal(groups.length,2);
  assert.deepEqual(groups[0].effects,[g,p]);assert.deepEqual(groups[1].effects,[other]);assert.ok(!groups.flatMap(x=>x.effects).includes(unrelated));
});
test('Slip Free uses one reaction, no Focus, preserves unrelated effects and releases last linked concentration',async()=>{
  const f=fixture('Slip Free'),{fx}=grab(f,{from:f.b,target:f.source}),unrelated=status(f.a,'mmrpg.deafened'),other=status(f.a,'mmrpg.grabbed');
  const g=slipGroups(f.a).find(g=>g.effects.length===2);
  const m=await request(f,{resource:'reaction',group:g.key,effectIds:g.effects.map(e=>e.id).sort()});
  assert.match(m.content,/Descrição/);assert.equal(await run(m),true);
  assert.equal(f.bank.reaction,1);assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,60);
  assert.deepEqual([...f.a.effects],[unrelated,other]);assert.ok(!f.b.effects.get(fx.id));assert.match(m.content,/Descrição/);
  assert.equal(await run(m),false);
});
test('Slip Free unavailable reaction does not remove the hold',async()=>{
  const f=fixture('Slip Free'),e=status(f.a,'mmrpg.pinned'),g=slipGroups(f.a)[0];
  const m=await request(f,{group:g.key,effectIds:[e.id]});f.bank.reaction=1;
  await assert.rejects(run(m),/Recurso indisponível/);assert.ok(f.a.effects.get(e.id));assert.equal(f.bank.reaction,1);
});
test('Slip Free stale group and non-active GM cannot approve',async()=>{
  const f=fixture('Slip Free'),e=status(f.a,'mmrpg.pinned'),g=slipGroups(f.a)[0];
  const m=await request(f,{group:g.key,effectIds:[e.id]});game.user=f.observer;
  assert.equal(await run(m),false);game.user=f.gm;await f.a.deleteEmbeddedDocuments('ActiveEffect',[e.id]);
  await assert.rejects(run(m),/contenção mudou/);assert.equal(f.bank.reaction,0);
});
test('Telekinetic Toss identifies only a live hold by the exact caster and token',()=>{
  const f=fixture(),physical=status(f.b,'mmrpg.grabbed');
  assert.equal(telekineticHold(f.source,f.thrown),null);f.b.effects.splice(f.b.effects.indexOf(physical),1);
  const foreign=grab(f,{from:f.d});assert.equal(telekineticHold(f.source,f.thrown),null);
  f.b.effects.splice(0);const {g,p,fx}=grab(f);const match=telekineticHold(f.source,f.thrown);
  assert.deepEqual(match.effects,[g,p]);fx.disabled=true;assert.equal(telekineticHold(f.source,f.thrown),null);
  assert.ok(foreign.fx);
});
for(const [label,outcome,amount,prone] of [
  ['miss',{success:false,fantastic:false},1,false],['hit',{success:true,fantastic:false},2,false],
  ['Fantastic',{success:true,fantastic:true},2,true],['Fantastic miss',{success:false,fantastic:true},1,false]
]){
  test('Telekinetic Toss '+label+' uses normal damage, moves and releases the held creature',async()=>{
    const f=fixture(),{fx}=grab(f),other=status(f.b,'mmrpg.deafened');
    f.b.system.healthDamageReduction=1;f.d.system.healthDamageReduction=2;
    const m=await request(f);assert.match(m.content,/Descrição/);
    assert.equal(await run(m,{...outcome,damage:dice}),true);
    assert.equal(flag(m,DONE33),'completed');
    assert.equal(f.a.system.focus.value,50);assert.equal(f.bank.action,1);assert.equal(f.a.effects.get(fx.id),undefined);
    assert.deepEqual([...f.b.effects],[other]);assert.ok(f.b.statuses.has('mmrpg.prone'));
    assert.equal(f.d.statuses.has('mmrpg.prone'),prone);
    assert.equal(f.thrown.x,f.target.x);assert.equal(f.thrown.y,f.target.y-100);
    const card=f.messages.find(x=>flag(x,'nativeLot33Damage')===m.id),entries=flag(card,'damageApplication').entries;
    assert.equal(entries.length,amount);assert.equal(entries[0].damage,13);assert.equal(entries[0].fantastic,false);
    if(amount===2)assert.equal(entries[1].damage,9);
    assert.equal(f.b.system.health.value,80);assert.equal(f.d.system.health.value,80); // GM confirms damage separately.
    assert.equal(await run(m),false);assert.match(m.content,/Descrição/);
  });
}
test('Telekinetic Toss preserves the same concentration when another target stays held',async()=>{
  const f=fixture(),{fx}=grab(f);const other=grab(f,{target:f.target,concentration:fx,sourceId:'second'});
  const m=await request(f,choice(f,'reaction'));
  await run(m);assert.ok(f.a.effects.get(fx.id));assert.ok(f.d.effects.get(other.g.id));assert.equal(f.bank.reaction,1);
});
test('Telekinetic Toss denies an unrelated hold without charging',async()=>{
  const f=fixture();grab(f,{from:f.d});const m=await request(f);await assert.rejects(run(m),/Telekinetic Grab ativo/);
  assert.equal(f.a.system.focus.value,60);assert.equal(f.bank.action,0);
});
test('Telekinetic Toss rejects stale positions, extra restraints and blocked landing spots',async()=>{
  const f=fixture();grab(f);const m=await request(f);f.thrown.x+=100;
  await assert.rejects(run(m),/posições/);f.thrown.x-=100;status(f.b,'mmrpg.grabbed');
  await assert.rejects(run(m),/outra contenção/);
  const other=f.scene.tokens[0];other.x=f.target.x;other.y=f.target.y-100;
  assert.ok(!tossLandings(f.scene,f.thrown,f.target).some(x=>x.id==='n'));
});
test('Telekinetic Toss out-of-range warning only GM; refusal leaves all resources and hold intact',async()=>{
  const f=fixture(),{g}=grab(f);f.target.x=3000;const m=await request(f);
  assert.doesNotMatch(m.content,/fora do alcance/);
  assert.equal(await resolveLot33(m,{confirm:async(_c,p)=>{assert.ok(p.warnings.length);return null;}}),false);
  assert.equal(await refuseLot33(m),true);assert.ok(f.b.effects.get(g.id));assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,60);
});
test('Toss canceled roll refunds reservation; no movement, damage card or Focus spent',async()=>{
  const f=fixture(),{g}=grab(f);const m=await request(f);
  assert.equal(await run(m,null),false);assert.equal(f.a.system.focus.value,60);assert.equal(f.bank.action,0);
  assert.equal(f.thrown.x,600);assert.ok(f.b.effects.get(g.id));assert.equal(f.messages.length,1);
});
test('Toss partial write is locked for GM review, cannot repeat spending',async()=>{
  const f=fixture();grab(f);const m=await request(f);
  await assert.rejects(run(m,undefined,{move:async()=>{throw Error('Falha na movimentação');}}),/Falha na movimentação/);
  assert.equal(flag(m,DONE33),'error');assert.equal(f.a.system.focus.value,50);assert.equal(await run(m),false);
});
test('Toss validates caller and rechecks targets after open approval',async()=>{
  const f=fixture();grab(f);const m=await request(f);game.user=f.player;assert.equal(await run(m),false);
  game.user=f.gm;await assert.rejects(run(m,undefined,{confirm:async(c,p)=>{f.target.x+=100;return confirm(c,p);}}),/posições/);
  assert.equal(f.bank.action,0);
});
test('Swap Status list exposes 19 real catalogue labels and not linked effects',()=>{
  const f=fixture('Swap Status');const cap=swapStatusCatalog();assert.equal(cap.length,19);assert.ok(cap.some(e=>e.label==='Em Chamas (Ablaze)'));
  status(f.a,'mmrpg.ablaze');status(f.a,'mmrpg.deafened',{powerCondition:{concentrationEffectId:'abc'}});status(f.a,'mmrpg.jinx');
  assert.deepEqual(choicesFor(f.a,'status').map(e=>e.status),['mmrpg.ablaze']);
  const excluded=excludedSwapStatuses(f.a);
  assert.equal(excluded.length,2);assert.match(excluded[0].reason,/Concentração/);assert.match(excluded[1].reason,/Estado especial/);
});
test('Swap Status private fiche: reference wishes reveal no actual target effect, GM preselects requested real conditions',async()=>{
  const f=fixture('Swap Status'),own=status(f.a,'mmrpg.prone'),actual=status(f.b,'mmrpg.deafened'),notRequested=status(f.b,'mmrpg.ablaze');
  const desired=swapStatusCatalog().find(e=>e.status==='mmrpg.deafened').id;
  let step=0;
  const r=await chooseSwap({req:{kind:'status'},...f},[f.thrown],async(_title,html,read)=>{
    if(step++===0)return {resource:'action',targetId:f.thrown.id};
    assert.match(html,/Ficha privada/);assert.doesNotMatch(html,new RegExp(actual.id));
    assert.match(html,/Quais condições são elegíveis/);
    return read({give:{type:'checkbox',checked:true,value:own.id},desired:[{checked:true,value:desired},{checked:false,value:'0'}]});
  });
  assert.equal(r.defer,true);assert.deepEqual(r.give,[own.id]);assert.equal(r.wish,'status:'+desired);assert.deepEqual(r.take,[]);
  game.user=f.gm;
  const p={target:f.thrown,own:choicesFor(f.a,'status'),other:choicesFor(f.b,'status'),distance:3,maximum:6,warnings:[]};
  const got=await approveSwap({req:{...r,kind:'status'},source:f.source,item:f.item},p,async(_title,html,read)=>{
    assert.match(html,new RegExp('name="take" value="'+actual.id+'" checked'));
    assert.doesNotMatch(html,new RegExp('name="take" value="'+notRequested.id+'" checked'));
    assert.match(html,/Surdo/);
    return read({give:{type:'checkbox',checked:true,value:own.id},take:[{checked:true,value:actual.id},{checked:false,value:notRequested.id}]});
  });
  assert.deepEqual(got,{approved:true,give:[own.id],take:[actual.id],resist:false});
});
test('Swap Status visible actors can independently uncheck all conditions on one side',async()=>{
  const f=fixture('Swap Status');f.b.readable=true;const e=status(f.b,'mmrpg.ablaze');let step=0;
  const r=await chooseSwap({req:{kind:'status'},...f},[f.thrown],async(_title,html,read)=>{
    if(step++===0)return {resource:'action',targetId:f.thrown.id};
    assert.match(html,/Nenhuma condição elegível ativa/);assert.match(html,/Em Chamas/);
    return read({take:{type:'checkbox',value:e.id,checked:true}});
  });
  assert.equal(r.defer,false);assert.deepEqual(r.give,[]);assert.deepEqual(r.take,[e.id]);
});
test('dispersed condition is registered, separate from Swap Status and hooked into item roll dispatch',()=>{
 const entry=JSON.parse(read('data/conditions.json')).conditions.find(c=>c.id===FORM_STATUS);
 assert.ok(entry);assert.equal(entry.icon,'icons/four-elements.svg');
 assert.match(read('multiverse-d616.mjs'),/registerLot33Hooks\(\)/);
 assert.match(read('multiverse-d616.mjs'),/if\(isLot33\(this\)\)/);
});
test('Slip Free generates one private chat offer for the combined grab and pin',async()=>{
  const f=fixture('Slip Free');game.user=f.gm;
  const handlers={};registerLot33Hooks({on(event,fn){(handlers[event]??=[]).push(fn);}});
  const {g,p}=grab(f,{from:f.b,target:f.source});
  handlers.createActiveEffect.forEach(fn=>{fn(g);fn(p);});
  await new Promise(resolve=>setTimeout(resolve,180));
  const offers=f.messages.filter(m=>flag(m,'nativeLot33SlipOffer'));
  assert.equal(offers.length,1);
  assert.deepEqual(offers[0].whisper,[f.player.id,f.gm.id]);
  assert.match(offers[0].content,/Descrição/);
  assert.equal(f.bank.reaction,0);assert.equal(f.a.effects.length,2);
});
test('Elemental Form denies voluntary movement to owner but preserves forced/GM movement',()=>{
  const f=fixture();power(f.a,'Elemental Form');f.a.system.health.value=0;
  const handlers={};registerLot33Hooks({on(e,fn){(handlers[e]??=[]).push(fn);}});
  const [guard]=handlers.preUpdateToken;
  assert.equal(guard(f.source,{x:500},{},f.player.id),false);
  assert.equal(guard(f.source,{x:500},{},f.gm.id),undefined);
  assert.equal(guard(f.source,{x:500},{d616GroupForced:true},f.player.id),undefined);
  assert.equal(guard(f.source,{rotation:30},{},f.player.id),undefined);
  f.a.system.health.value=1;assert.equal(guard(f.source,{x:500},{},f.player.id),undefined);
});
test('default Logic roll uses real damage snapshot and does not double a Fantastic',async()=>{
  const f=fixture();grab(f);const m=await request(f);
  const die=face=>({results:[{active:true,result:face}]});
  class MockRoll{
    constructor(formula,data,options){assert.match(formula,/@log.value/);this.options=options;this.total=18;
      this.terms=[{rolls:[{dice:[die(3)]},{dice:[die(1)]},{dice:[die(4)]}]}];}
    async evaluate(){return this;}
    async toMessage(data){return ChatMessage.create({...data,rolls:[this]});}
  }
  CONFIG.Dice={MarvelMultiverseRoll:MockRoll};
  foundry.applications={api:{DialogV2:{async wait(config){return config.buttons.find(b=>b.action==='ok').callback(null,{form:{elements:{}}});}}}};
  assert.equal(await resolveLot33(m,{confirm}),true);
  const roll=f.messages.find(m=>flag(m,'nativeLot33Check'));
  assert.equal(flag(roll,'powerTargetNumber'),13);
  assert.equal(flag(roll,'powerCheck'),true);assert.equal(flag(roll,'skipPowerConditions'),true);
  const damage=f.messages.find(m=>flag(m,'nativeLot33Damage')),entries=flag(damage,'damageApplication').entries;
  assert.equal(entries.length,2);assert.equal(entries[0].damage,23);assert.equal(entries[1].damage,23);
  assert.equal(entries[0].fantastic,false);assert.ok(f.d.statuses.has('mmrpg.prone'));
});
