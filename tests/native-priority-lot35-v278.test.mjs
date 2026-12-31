import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {S,flag} from '../scripts/lot32-state.mjs';
import {REQ35,DONE35,RESULT35,LINK,CONTROL,HISTORY,isLot35,requestLot35,resolveLot35,endLot35,resistLot35,registerLot35Hooks,orderModifiers,linkDisposition,expired,expiryFor,sweepLot35,actorFor,RESIST_REQ,RESIST_DONE,canRequestLinkResistance,requestLinkResistance,resolveLinkResistance,refuseLinkResistance,listLinkResistanceShortcuts,useLinkResistanceShortcut,invalidateLinkResistanceHudIndex} from '../scripts/native-priority-lot35.mjs';
import {TELEPATHIC_LINK_TEXT,prepareTelepathicLinkText} from '../scripts/telepathic-link-text.mjs';
import {nativeRequestRules} from '../scripts/native-request-chat-rules.mjs';
import {choicesFor} from '../scripts/lot32-swap.mjs';
import {resolveConditionEdges} from '../scripts/condition-edge.mjs';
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
    system:{attributes:{rank:{value:5}},health:{value:80,max:80},focus:{value:60,max:60},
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
function fixture(name='Telepathic Link'){
  const a=actor('a'),b=actor('b'),d=actor('d'),item=power(a,name);
  a.system.focus.value=100;b.system.focus.value=0;
  const scene=doc({id:'s',grid:{size:100,distance:5,type:1},dimensions:{sceneRect:{x:0,y:0,width:4000,height:4000}},
    async updateEmbeddedDocuments(type,changes,opts){assert.equal(type,'Token');assert.equal(opts.d616GroupForced,true);return changes.map(x=>{const t=this.tokens.get(x._id);patch(t,x);return t;});}});
  const token=(a,x,y)=>doc({id:a.id,uuid:'Scene.s.Token.'+a.id,parent:scene,actor:a,name:a.name,x,y,width:1,height:1,elevation:0});
  const source=token(a,300,300),thrown=token(b,600,300),target=token(d,1000,300);
  scene.tokens=collect([source,thrown,target]);
  const combatants=collect(scene.tokens.map(t=>({id:'c'+t.id,actor:t.actor,token:t,tokenId:t.id})));
  const combat=doc({id:'combat',started:true,round:1,turn:0,combatant:combatants[0],combatants,turns:combatants});
  const player={id:'a',isGM:false},gm={id:'gm',isGM:true},observer={id:'obs',isGM:false},messages=collect([]),bank={action:0,reaction:0,targetAction:0};
  const tracker={async trackItemUse(i,r,cb){assert.equal(i.actor,a);assert.equal(cb.actor,a);if(bank[r])return false;bank[r]++;return true;},
    async consumeAction(cb){assert.equal(cb.actor,b);if(bank.targetAction)return false;bank.targetAction++;return true;},
    async refundAction(cb){if(cb?.actor===b)bank.targetAction--;else bank.action--;},async refundReaction(){bank.reaction--;}};
  globalThis.game={user:player,users:Object.assign(collect([player,gm,observer]),{activeGM:gm}),combat,
    actors:collect([a,b,d]),scenes:collect([scene]),messages,multiverseD616:{turnTracker:tracker}};
  game.time={worldTime:500};game.actors=collect([a,b,d]);
  globalThis.canvas={scene};globalThis.ui={notifications:{warn(){}}};
  globalThis.CONFIG={statusEffects:[]};globalThis.foundry={utils:{randomID:()=>String(++n)}};
  globalThis.ChatMessage={async create(data){const m=doc({...data,author:game.user});messages.push(m);return m;}};
  return {a,b,d,item,scene,source,thrown,target,combat,player,gm,observer,messages,bank};
}
const success={success:true,fantastic:false,total:18},fantastic={success:true,fantastic:true,total:23},failure={success:false,fantastic:false,total:7};
const concentrate=async(a,item)=>{await a.createEmbeddedDocuments('ActiveEffect',[{name:item.name,flags:{[S]:{concentrationPower:{transient:true,itemId:item.id}}}}]);return true;};
const selectTarget=f=>({targetId:f.b.id});
async function request(f,item=f.item,selection=selectTarget(f)){
  game.user=f.player;
  const m=await requestLot35(item,{scene:f.scene,source:f.source,select:async()=>selection});
  assert.ok(m?.id); game.user=f.gm; return m;
}
async function link(f,mode='willing',result=success,selection=selectTarget(f),ref=null){
  const m=await request(f,f.item,selection);
  assert.equal(await resolveLot35(m,{confirm:async()=>({mode,ref}),roll:async()=>result,concentrate}),true);
  return m;
}
async function order(f,k='Command',result=success,harm='none',onRoll=()=>{}){
  const i=f.a.items.find(i=>i.name===k)??power(f.a,k),m=await request(f,i,{});
  const ok=await resolveLot35(m,{confirm:async()=>({harm}),roll:async p=>{onRoll(p);return result;},concentrate});
  return {m,ok};
}
const next=f=>{f.combat.round++;f.combat.turn=0;f.combat.combatant=f.combat.combatants[0];f.bank.action=0;};
test('exact identity: four Telepathy powers; no similarly named foreign powers',()=>{
  for(const name of ['Telepathic Link','Command','Orders','Domination']){
    assert.equal(isLot35(powers.find(p=>p.name===name)),true);
    assert.equal(isLot35({type:'power',name,system:{powerSet:'Other'}}),false);
  }
});
test('voluntary link identifies target, takes one action, no Focus, private client cannot resolve',async()=>{
  const f=fixture(),m=await request(f);
  game.user=f.observer;
  assert.equal(await resolveLot35(m,{confirm:async()=>{throw Error('observer dialog');}}),false);
  game.user=f.gm;
  assert.equal(await resolveLot35(m,{confirm:async()=>({mode:'willing'}),roll:async()=>{throw Error('no roll');},concentrate}),true);
  assert.equal(f.a.system.focus.value,100);assert.equal(f.bank.action,1);
  const fx=f.a.effects.find(e=>flag(e,LINK));assert.equal(flag(fx,LINK).target.uuid,f.b.uuid);
  assert.match(m.content,/Descrição/);assert.match(m.content,/Efeito/);
  assert.equal(await resolveLot35(m),false);assert.equal(await endLot35(m),true);assert.equal(f.a.effects.length,0);
});
test('a second link cannot overwrite the first; no same-turn command if standard spent',async()=>{
  const f=fixture();await link(f);next(f);game.user=f.player;
  await assert.rejects(()=>requestLot35(f.item,{select:async()=>({targetId:f.d.id})}),/anterior/);
});
test('errata: forced normal link uses Logic vs Vigilance +1, remains active next turn and allows Command',async()=>{
  const f=fixture(),m=await request(f);
  await resolveLot35(m,{confirm:async()=>({mode:'force'}),roll:async p=>{assert.equal(p.tn,14);return success;},concentrate});
  const fx=f.a.effects.find(e=>flag(e,LINK));assert.ok(fx);assert.deepEqual(flag(fx,LINK).clock,{});
  assert.match(m.content,/Vínculo forçado mantido enquanto durar a concentração/);
  assert.match(m.content,/vínculo telepático permanece ativo/);
  assert.equal(linkDisposition(f.a,f.b),null);
  f.combat.turn=1;await sweepLot35();assert.equal(f.a.effects.length,1);
  next(f);await sweepLot35();assert.equal(f.a.effects.length,1);
  const cmd=await order(f,'Command');assert.equal(cmd.ok,true);assert.equal(f.a.system.focus.value,95);
  assert.equal(flag(f.b.effects[0],CONTROL).kind,'command');
  assert.equal(await endLot35(m),true);assert.equal(f.a.effects.length,0);
  assert.equal(f.b.effects.length,1);
});
test('forced failed attempt blocks until next game day; no Focus or link',async()=>{
  const f=fixture(),m=await link(f,'force',failure);
  assert.equal(flag(m,DONE35),'failed');assert.equal(linkDisposition(f.a,f.b),'blocked');assert.equal(f.a.effects.length,0);
  next(f);const m2=await request(f);
  await assert.rejects(()=>resolveLot35(m2,{confirm:async()=>({mode:'willing'}),concentrate}),/próximo dia/);
  game.time.worldTime=86400;assert.equal(linkDisposition(f.a,f.b),null);
  assert.equal(await resolveLot35(m2,{confirm:async()=>({mode:'willing'}),concentrate}),true);
});
test('fantastic forced link persists, same-day contact bypasses blockage, other targets unaffected',async()=>{
  const f=fixture(),m=await link(f,'force',fantastic);
  assert.equal(linkDisposition(f.a,f.b),'unblockable');assert.equal(linkDisposition(f.a,f.d),null);
  next(f);await sweepLot35();assert.equal(f.a.effects.length,1);await endLot35(m);
  const again=await request(f);
  assert.equal(await resolveLot35(again,{confirm:async()=>({mode:'force'}),concentrate,roll:async()=>{throw Error('must not roll');}}),true);
});
test('remote target resolved by GM; selection can never substitute an on-scene target',async()=>{
  const f=fixture(),remote=actor('remote');game.actors.push(remote);
  const m=await link(f,'willing',success,{targetId:'remote',remoteName:'Pessoa conhecida'},{uuid:remote.uuid,actorId:remote.id});
  assert.equal(flag(f.a.effects[0],LINK).target.uuid,remote.uuid);
  assert.equal(actorFor(flag(f.a.effects[0],LINK).target),remote);
  await endLot35(m);next(f);
  const m2=await request(f);
  await resolveLot35(m2,{confirm:async()=>({mode:'willing',ref:{uuid:f.d.uuid,actorId:f.d.id}}),concentrate});
  assert.equal(flag(f.a.effects[0],LINK).target.uuid,f.b.uuid);
});
test('Command requires active link; costs 5, double Trouble for self-harm, expires next turn independent of link',async()=>{
  const f=fixture(),i=power(f.a,'Command');
  game.user=f.player;
  await assert.rejects(()=>requestLot35(i,{select:async()=>({})}),/Telepathic Link/);
  const m=await link(f);next(f);
  const {m:cmd,ok}=await order(f,'Command',success,'self',p=>{assert.equal(p.tn,16);assert.deepEqual(p.modifiers.map(x=>x.sign),[-1,-1]);});
  assert.equal(ok,true);assert.equal(f.a.system.focus.value,95);
  assert.equal(flag(f.b.effects[0],CONTROL).kind,'command');assert.match(cmd.content,/turno do alvo/);
  await endLot35(m);assert.equal(f.b.effects.length,1);next(f);await sweepLot35();assert.equal(f.b.effects.length,0);
});
test('Orders and Domination require target Focus zero; no charge on rejection',async()=>{
  const f=fixture();await link(f);next(f);f.b.system.focus.value=1;
  for(const name of ['Orders','Domination']){
    const i=power(f.a,name),m=await request(f,i,{});
    await assert.rejects(()=>resolveLot35(m,{confirm:async()=>({harm:'none'}),concentrate}),/sem Focus/);
  }
  assert.equal(f.a.system.focus.value,100);assert.equal(f.bank.action,0);
});
test('Orders: 15 Focus, fantastic Edge preserved until next attempt against same target, timed by world clock',async()=>{
  const f=fixture();const m=await link(f);next(f);
  const {m:o}=await order(f,'Orders',fantastic);
  assert.equal(f.a.system.focus.value,85);assert.equal(f.b.effects.length,1);
  await endLot35(m);game.time.worldTime+=3599;await sweepLot35();assert.equal(f.b.effects.length,1);
  game.time.worldTime++;await sweepLot35();assert.equal(f.b.effects.length,0);
  next(f);await link(f);next(f);
  const {m:failed}=await order(f,'Orders',failure,'other',p=>assert.deepEqual(p.modifiers.map(x=>x.sign),[-1,1]));
  assert.equal(flag(failed,DONE35),'failed');assert.equal(f.a.system.focus.value,70);
  assert.equal(flag(f.a,HISTORY).some(x=>x.kind==='orders'&&x.edge),false);
  assert.equal(await endLot35(o),false);
});
test('Domination persists across end of concentration and combat; resistance uses original TN and stacking Heroic Edge',async()=>{
  const f=fixture(),m=await link(f);next(f);
  const {m:d}=await order(f,'Domination',fantastic,'none',p=>assert.deepEqual(p.modifiers.map(x=>x.sign),[-1]));
  assert.equal(f.a.system.focus.value,80);assert.equal(flag(f.b.effects[0],CONTROL).tn,23);
  assert.deepEqual(f.b.effects[0].statuses,['mmrpg.dominated']);
  assert.equal(choicesFor(f.b,'status').length,0);
  await endLot35(m);game.combat=null;game.time.worldTime+=100000;await sweepLot35();assert.equal(f.b.effects.length,1);
  f.b.items.push({name:'Heroic',type:'tag'});
  assert.equal(await resistLot35(d,{confirm:async()=>'self',roll:async p=>{assert.equal(p.tn,23);assert.deepEqual(p.modifiers.map(x=>x.sign),[1,1]);return failure;}}),true);
  assert.equal(f.b.effects.length,1);
  assert.equal(await resistLot35(d,{confirm:async()=>'other',roll:async p=>{assert.equal(p.tn,23);assert.deepEqual(p.modifiers.map(x=>x.sign),[1]);return success;}}),true);
  assert.equal(f.b.effects.length,0);
});
test('approval canceled or roll canceled: no Focus, refund reserved action and no effect',async()=>{
  const f=fixture();await link(f);next(f);
  const i=power(f.a,'Command'),m=await request(f,i,{});
  assert.equal(await resolveLot35(m,{confirm:async()=>null}),false);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,100);
  assert.equal(await resolveLot35(m,{confirm:async()=>({harm:'none'}),roll:async()=>null}),false);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,100);assert.equal(f.b.effects.length,0);
});
test('target Focus changes during roll: fail safely without charging or writing an order',async()=>{
  const f=fixture();await link(f);next(f);
  const {ok}=await order(f,'Orders',success,'none',()=>{f.b.system.focus.value=5;});
  assert.equal(ok,false);assert.equal(f.a.system.focus.value,100);assert.equal(f.bank.action,0);assert.equal(f.b.effects.length,0);
});
test('native effect failure rolls back Focus and action; another effect is never removed',async()=>{
  const f=fixture();await link(f);next(f);
  const unrelated=status(f.b,'mmrpg.ablaze');
  f.b.createEmbeddedDocuments=async()=>{throw Error('simulated failure');};
  const {ok}=await order(f,'Command');assert.equal(ok,false);
  assert.equal(f.a.system.focus.value,100);assert.equal(f.bank.action,0);assert.deepEqual(f.b.effects.map(e=>e.id),[unrelated.id]);
});
test('off-combat round is six world seconds; permanent effects have no clock',()=>{
  const f=fixture();game.combat=null;
  const clock=expiryFor('command',f.source);assert.equal(expired(clock,null,505),false);assert.equal(expired(clock,null,506),true);
  assert.equal(expired(expiryFor('domination',f.source),null,1e10),false);
});
test('scoped double Trouble crosses native resolver without losing the second modifier',()=>{
  const f=fixture();
  const ctx=resolveConditionEdges({actor:f.a,item:f.item,ability:'log',additionalSources:orderModifiers('command','self',true)});
  assert.equal(ctx.net,-1);assert.equal(ctx.troubles,2);assert.equal(ctx.edges,1);
  assert.equal(resolveConditionEdges({actor:f.a,item:f.item,ability:'log'}).net,0);
});
test('native dispatch, rules preservation, condition markers, blue GM controls and no approval checkbox',()=>{
  const source=read('scripts/native-priority-lot35.mjs'),main=read('multiverse-d616.mjs');
  assert.match(main,/if\(isLot35\(this\)\)/);assert.match(main,/registerLot35Hooks\(\)/);
  assert.match(source,/m616-lot35 m616-gm-confirm/);assert.doesNotMatch(source,/type="checkbox"/);assert.doesNotMatch(source,/<textarea|name="order"|f\.order\.value/);
  assert.match(read('scripts/native-request-chat-rules.mjs'),/33,35,36,37,39,40\]/);
  const c=JSON.parse(read('data/conditions.json')).conditions;
  assert.ok(c.find(x=>x.id==='mmrpg.telepathic-command'));assert.ok(c.find(x=>x.id==='mmrpg.telepathic-orders'));
});
test('real concentration helper creates the tracked slot with actor metadata and standard concentration status',async()=>{
  const f=fixture(),m=await request(f);
  assert.equal(await resolveLot35(m,{confirm:async()=>({mode:'willing'})}),true);
  assert.ok(f.a.statuses.has('mmrpg.concentration.1'));
  const e=f.a.effects.find(e=>flag(e,LINK));assert.ok(e);
  assert.match(flag(e,'concentrationPower').description,/Alvo: b/);
  assert.equal(flag(e,'concentrationPower').countsTowardLevel,true);
});
test('ordinary action already spent: no duplicate command or Focus charge',async()=>{
  const f=fixture();await link(f);
  const {ok}=await order(f,'Command');assert.equal(ok,false);
  assert.equal(f.bank.action,1);assert.equal(f.a.system.focus.value,100);assert.equal(f.b.effects.length,0);
});
test('stale request after moving initiative or changing request author cannot spend resources',async()=>{
  const f=fixture(),m=await request(f);f.combat.turn=1;f.combat.combatant=f.combat.combatants[1];
  await assert.rejects(()=>resolveLot35(m,{confirm:async()=>({mode:'willing'}),concentrate}),/turno indisponível/);
  f.combat.turn=0;f.combat.combatant=f.combat.combatants[0];m.author=f.observer;
  await assert.rejects(()=>resolveLot35(m,{confirm:async()=>({mode:'willing'}),concentrate}),/não autorizada/);
  assert.equal(f.bank.action,0);assert.equal(f.a.effects.length,0);
});

test('three control powers require no text at request or approval and do not store or disclose order prose',async()=>{
  for(const name of ['Command','Orders','Domination']){
    const f=fixture();await link(f);next(f);const i=power(f.a,name);
    const m=await request(f,i,{order:'Texto privado de teste'});
    assert.equal(Object.hasOwn(flag(m,REQ35),'order'),false);
    assert.doesNotMatch(m.content,/Texto privado de teste/);
    assert.match(m.content,/Descrição|Efeito/);
    // Simulate a request created before the update: it still resolves without text.
    flag(m,REQ35).order='Ordem legada';
    assert.equal(await resolveLot35(m,{confirm:async()=>({harm:'none'}),roll:async()=>success,concentrate}),true);
    assert.doesNotMatch(m.content,/Ordem legada|Texto privado de teste/);
    const state=flag(f.b.effects[0],CONTROL);
    assert.ok(state);assert.equal(Object.hasOwn(state,'order'),false);
    assert.match(m.content,/turno do alvo/);
  }
});
test('Command and Orders still require valid mechanical classification without an order field',async()=>{
  for(const name of ['Command','Orders']){
    const f=fixture();await link(f);next(f);const i=power(f.a,name);
    const m=await request(f,i,{});
    await assert.rejects(()=>resolveLot35(m,{confirm:async()=>({}),concentrate}),/Categoria/);
    assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,100);assert.equal(f.b.effects.length,0);
  }
});

test('errata: old forced-link clock is ignored, including ending combat and advancing world time',async()=>{
  const f=fixture();const m=await link(f,'force',success);
  const e=f.a.effects.find(e=>flag(e,LINK));flag(e,LINK).clock={combatId:f.combat.id,anchorId:f.combat.combatants[0].id,round:f.combat.round,turn:0};
  next(f);await sweepLot35();assert.equal(f.a.effects.length,1);
  game.combat=null;game.time.worldTime+=200000;await sweepLot35();assert.equal(f.a.effects.length,1);
  const {ok}=await order(f,'Command');assert.equal(ok,true);
  await f.a.deleteEmbeddedDocuments('ActiveEffect',[e.id]);
  await assert.rejects(()=>requestLot35(power(f.a,'Orders'),{scene:f.scene,source:f.source,select:async()=>({})}),/Telepathic Link/);
  assert.equal(await endLot35(m),false);
});
test('errata: legacy embedded item and pending card use corrected rules, custom text remains intact',async()=>{
  const f=fixture();f.item.system.effect=TELEPATHIC_LINK_TEXT.old;
  assert.equal(nativeRequestRules(f.item).effect,TELEPATHIC_LINK_TEXT.current);
  prepareTelepathicLinkText(f.item);assert.equal(f.item.system.effect,TELEPATHIC_LINK_TEXT.current);
  const custom={...f.item,system:{...f.item.system,effect:'Texto da mesa'}};prepareTelepathicLinkText(custom);
  assert.equal(custom.system.effect,'Texto da mesa');
  const m=await request(f);flag(m,'nativeRequestPowerRules').effect=TELEPATHIC_LINK_TEXT.old;
  assert.equal(await resolveLot35(m,{confirm:async()=>({mode:'force'}),roll:async()=>success,concentrate}),true);
  assert.equal(flag(m,'nativeRequestPowerRules').effect,TELEPATHIC_LINK_TEXT.current);
  assert.doesNotMatch(m.content,/comunicar com o alvo por um turno/);
  assert.match(read('multiverse-d616.mjs'),/prepareTelepathicLinkText\(this\)/);
});

// v282: voluntary resistance to an involuntarily imposed link (house rule).
const targetTurn=f=>{f.combat.turn=1;f.combat.combatant=f.combat.combatants[1];f.bank.targetAction=0;};
const targetUser=f=>({id:f.b.id,isGM:false});
async function resistanceRequest(f,m){
  game.user=targetUser(f);
  const req=await requestLinkResistance(m);
  assert.ok(flag(req,RESIST_REQ));game.user=f.gm;return req;
}
test('v282: only forced links record original final roll and target metadata; owner, GM only',async()=>{
  const f=fixture(),m=await link(f,'force',success),state=flag(f.a.effects[0],LINK);
  assert.deepEqual(state.resistance,{tn:18,protectedDay:null});
  assert.equal(flag(m,RESULT35).resistance.tn,18);
  assert.equal(canRequestLinkResistance(m,targetUser(f)),true);
  assert.equal(canRequestLinkResistance(m,f.gm),true);
  assert.equal(canRequestLinkResistance(m,f.player),false);
  assert.equal(canRequestLinkResistance(m,f.observer),false);
  await endLot35(m);assert.equal(canRequestLinkResistance(m,targetUser(f)),false);
  next(f);const willing=await link(f);
  assert.equal(flag(willing,RESULT35).resistance,undefined);
  assert.equal(canRequestLinkResistance(willing,targetUser(f)),false);
});
test('v282: successful resistance at exact TN spends target standard action only and removes only linked concentration',async()=>{
  const f=fixture(),m=await link(f,'force',success),unrelated=status(f.a,'mmrpg.ablaze'),control=status(f.b,'mmrpg.dominated',{[CONTROL]:{kind:'domination'}});
  const sourceFocus=f.a.system.focus.value,targetFocus=f.b.system.focus.value;
  targetTurn(f);const req=await resistanceRequest(f,m);
  assert.equal(f.bank.targetAction,0);
  assert.equal(await resolveLinkResistance(req,{confirm:async()=>true,roll:async p=>{
    assert.equal(p.a,f.b);assert.equal(p.tn,18);assert.equal(p.source,f.thrown);assert.deepEqual(p.modifiers,[]);
    return success;
  }}),true);
  assert.equal(flag(req,RESIST_DONE),'success');assert.equal(flag(m,RESULT35).linkEnded,true);
  assert.deepEqual(f.a.effects.map(e=>e.id),[unrelated.id]);assert.deepEqual(f.b.effects.map(e=>e.id),[control.id]);
  assert.equal(f.bank.action,1);assert.equal(f.bank.targetAction,1);
  assert.equal(f.a.system.focus.value,sourceFocus);assert.equal(f.b.system.focus.value,targetFocus);
  assert.equal(await resolveLinkResistance(req),false);
  assert.equal(canRequestLinkResistance(m,targetUser(f)),false);
});
test('v282: failed resistance costs target action, leaves link and allows retry on a later turn',async()=>{
  const f=fixture(),m=await link(f,'force',success);targetTurn(f);
  const req=await resistanceRequest(f,m);
  assert.equal(await resolveLinkResistance(req,{confirm:async()=>true,roll:async()=>failure}),true);
  assert.equal(flag(req,RESIST_DONE),'failed');assert.equal(f.bank.targetAction,1);
  assert.equal(f.a.effects.length,1);assert.equal(canRequestLinkResistance(m,targetUser(f)),true);
  f.combat.round++;targetTurn(f);
  const retry=await resistanceRequest(f,m);
  assert.equal(await resolveLinkResistance(retry,{confirm:async()=>true,roll:async()=>success}),true);
  assert.equal(f.a.effects.length,0);
});
test('v282: fantastic protection lasts current game day, including forced reconnection',async()=>{
  const f=fixture(),m=await link(f,'force',fantastic);
  assert.equal(canRequestLinkResistance(m,targetUser(f)),false);
  await endLot35(m);next(f);
  const again=await link(f,'force',fantastic);
  assert.equal(flag(again,RESULT35).resistance.tn,23);
  assert.equal(canRequestLinkResistance(again,targetUser(f)),false);
  game.time.worldTime=86400;targetTurn(f);
  assert.equal(canRequestLinkResistance(again,targetUser(f)),true);
  const req=await resistanceRequest(f,again);
  assert.equal(await resolveLinkResistance(req,{confirm:async()=>true,roll:async p=>{assert.equal(p.tn,23);return success;}}),true);
  assert.equal(f.a.effects.length,0);
});
test('v282: refusal, canceled roll and spent action never remove link or spend extra resources',async()=>{
  const f=fixture(),m=await link(f,'force',success);targetTurn(f);
  const req=await resistanceRequest(f,m);
  assert.equal(await refuseLinkResistance(req),true);assert.equal(flag(req,RESIST_DONE),'refused');
  const req2=await resistanceRequest(f,m);
  assert.equal(await resolveLinkResistance(req2,{confirm:async()=>false}),false);assert.equal(f.bank.targetAction,0);
  const req3=await resistanceRequest(f,m);
  assert.equal(await resolveLinkResistance(req3,{confirm:async()=>true,roll:async()=>null}),false);
  assert.equal(f.bank.targetAction,0);assert.equal(f.a.effects.length,1);
  f.bank.targetAction=1;const req4=await resistanceRequest(f,m);
  assert.equal(await resolveLinkResistance(req4,{confirm:async()=>true,roll:async()=>{throw Error('must not roll');}}),false);
  assert.equal(f.bank.targetAction,1);assert.equal(f.a.effects.length,1);
});
test('v282: wrong turn, forged author, changed initiative and tampered TN cannot spend or remove',async()=>{
  const f=fixture(),m=await link(f,'force',success);
  game.user=targetUser(f);await assert.rejects(()=>requestLinkResistance(m),/turno/);
  targetTurn(f);const req=await resistanceRequest(f,m);
  req.author=f.observer;
  assert.equal(await resolveLinkResistance(req,{confirm:async()=>true,roll:async()=>{throw Error('must not roll');}}),false);
  const req2=await resistanceRequest(f,m);
  assert.equal(await resolveLinkResistance(req2,{confirm:async()=>{f.combat.turn=0;f.combat.combatant=f.combat.combatants[0];return true;}}),false);
  targetTurn(f);const req3=await resistanceRequest(f,m);
  flag(m,RESULT35).resistance.tn=1;
  assert.equal(await resolveLinkResistance(req3,{confirm:async()=>true}),false);
  assert.equal(f.bank.targetAction,0);assert.equal(f.a.effects.length,1);
});
test('v282: duplicate pending requests blocked, non-GM cannot resolve, stale effect cannot affect replacements',async()=>{
  const f=fixture(),m=await link(f,'force',success);targetTurn(f);
  const req=await resistanceRequest(f,m);
  game.user=targetUser(f);
  await assert.rejects(()=>requestLinkResistance(m),/aguardando/);
  assert.equal(await resolveLinkResistance(req,{confirm:async()=>true}),false);
  game.user=f.gm;await endLot35(m);
  const replacement=status(f.a,'mmrpg.concentration.1');
  assert.equal(await resolveLinkResistance(req,{confirm:async()=>true}),false);
  assert.equal(f.bank.targetAction,0);assert.deepEqual(f.a.effects.map(e=>e.id),[replacement.id]);
});
test('v282: remote forced-link actor can request outside combat with GM approval',async()=>{
  const f=fixture(),remote=actor('remote');game.actors.push(remote);
  const m=await link(f,'force',success,{targetId:'remote',remoteName:'Pessoa conhecida'},{uuid:remote.uuid,actorId:remote.id});
  game.combat=null;game.user={id:remote.id,isGM:false};
  const req=await requestLinkResistance(m);game.user=f.gm;
  assert.equal(await resolveLinkResistance(req,{confirm:async()=>true,roll:async p=>{assert.equal(p.a,remote);return success;}}),true);
  assert.equal(f.bank.targetAction,0);assert.equal(f.a.effects.length,0);
});
test('v282: legacy links with missing original TN stay active but no automated resistance is guessed',async()=>{
  const f=fixture(),m=await link(f,'force',success);
  delete flag(m,RESULT35).resistance;delete flag(f.a.effects[0],LINK).resistance;
  targetTurn(f);game.user=targetUser(f);
  assert.equal(canRequestLinkResistance(m),false);
  await assert.rejects(()=>requestLinkResistance(m),/indisponível/);
  assert.equal(f.a.effects.length,1);
});
test('v282: original chat render exposes button to target only, even if source is private',async()=>{
  const f=fixture(),m=await link(f,'force',success);targetTurn(f);
  const registered={};registerLot35Hooks({on(n,fn){registered[n]=fn;}});
  const oldDocument=globalThis.document;
  globalThis.document={createElement:()=>({addEventListener(){}})};
  try{
    function labels(user,message=m){
      game.user=user;const elements=[];
      const html={querySelector:()=>({querySelector:()=>null,append:b=>elements.push(b.textContent)})};
      registered.renderChatMessageHTML(message,html);return elements;
    }
    assert.deepEqual(labels(targetUser(f)),['Resistir ao Telepathic Link']);
    assert.deepEqual(labels(f.observer),[]);
    assert.deepEqual(labels(f.player),[]);
    assert.ok(labels(f.gm).includes('Resistir ao Telepathic Link'));
    const req=await resistanceRequest(f,m);
    assert.deepEqual(labels(f.gm,req),['Aprovar resistência (Mestre)','Recusar resistência (Mestre)']);
    assert.deepEqual(labels(targetUser(f),req),[]);
  }finally{globalThis.document=oldDocument;}
});
test('v282: native Logic roll uses confirmed (rerolled) total and exact TN succeeds',async()=>{
  const f=fixture(),m=await link(f,'force',success);targetTurn(f);
  const req=await resistanceRequest(f,m);let rollMessage;
  CONFIG.Dice={MarvelMultiverseRoll:class{
    constructor(formula,data){assert.equal(formula,'{1d6,1dm,1d6}+@log.value');assert.equal(data.log.value,f.b.system.abilities.log.value);this.total=16;this.terms=[];this.options={};}
    async evaluate(){return this;}
    async toMessage(data){rollMessage=await ChatMessage.create({...data,rolls:[this]});return rollMessage;}
  }};
  foundry.applications={api:{DialogV2:{wait:async args=>{
    if(args.window.title==='Confirmar resultado'){
      assert.match(args.content,/TN 18/);
      rollMessage.rolls[0].total=18;
    }
    return args.buttons[0].callback(null,{form:{elements:{}}});
  }}}};
  assert.equal(await resolveLinkResistance(req),true);
  assert.equal(flag(req,RESIST_DONE),'success');assert.equal(f.a.effects.length,0);
  assert.equal(flag(rollMessage,'powerTargetNumber'),18);
  assert.match(req.content,/resultado 18/);
});
test('v282: stale concentration removed mid-roll refunds action in the same turn, unrelated effects untouched',async()=>{
  const f=fixture(),m=await link(f,'force',success);targetTurn(f);
  const req=await resistanceRequest(f,m),fx=f.a.effects[0],unrelated=status(f.a,'mmrpg.ablaze');
  assert.equal(await resolveLinkResistance(req,{confirm:async()=>true,roll:async()=>{
    await f.a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);return success;
  }}),false);
  assert.equal(f.bank.targetAction,0);
  assert.deepEqual(f.a.effects.map(e=>e.id),[unrelated.id]);
});
test('v282: day transition refreshes fantastic card and concentration deletion marks original card ended',async()=>{
  const f=fixture(),m=await link(f,'force',fantastic),fx=f.a.effects[0];
  const registered={};registerLot35Hooks({on(n,fn){(registered[n]??=[]).push(fn);}});
  game.time.worldTime=86400;
  for(const fn of registered.updateWorldTime)fn();
  await Promise.resolve();
  assert.match(m.content,/Proteção diária encerrada/);
  assert.equal(canRequestLinkResistance(m,targetUser(f)),true);
  await f.a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);
  for(const fn of registered.deleteActiveEffect)fn(fx);
  await Promise.resolve();
  assert.equal(flag(m,RESULT35).linkEnded,true);
  assert.match(m.content,/Vínculo telepático encerrado/);
  assert.equal(canRequestLinkResistance(m,targetUser(f)),false);
});

// v283 — synthetic M shortcut, independent of the card's position in the chat.
test('v283: only target owner and GM see the M entry; a private source is supported',async()=>{
  const f=fixture(),m=await link(f,'force',success);
  targetTurn(f);
  game.user=targetUser(f);
  assert.deepEqual(listLinkResistanceShortcuts(f.b),[{id:m.id,tn:18,sourceName:'a',reason:null}]);
  assert.deepEqual(listLinkResistanceShortcuts(f.a),[]);
  game.user=f.observer;assert.deepEqual(listLinkResistanceShortcuts(f.b),[]);
  game.user=f.player;assert.deepEqual(listLinkResistanceShortcuts(f.b),[]);
  game.user=f.gm;assert.equal(listLinkResistanceShortcuts(f.b)[0].id,m.id);
  await endLot35(m);assert.deepEqual(listLinkResistanceShortcuts(f.b),[]);
});
test('v283: Fantastic M entry is visible but blocked until next world day; turn and action gates remain',async()=>{
  const f=fixture(),m=await link(f,'force',fantastic);
  targetTurn(f);
  assert.match(listLinkResistanceShortcuts(f.b)[0].reason,/Sucesso Fantástico/);
  await assert.rejects(()=>useLinkResistanceShortcut(f.b,m.id),/Sucesso Fantástico/);
  game.time.worldTime+=86400;
  assert.equal(listLinkResistanceShortcuts(f.b)[0].reason,null);
  f.combat.turn=0;f.combat.combatant=f.combat.combatants[0];
  assert.match(listLinkResistanceShortcuts(f.b)[0].reason,/turno/);
  targetTurn(f);
  game.multiverseD616.turnTracker.getState=()=>({actionUsed:1,actionMax:1});
  assert.match(listLinkResistanceShortcuts(f.b)[0].reason,/Ação Padrão indisponível/);
  assert.equal(f.bank.targetAction,0);
});
test('v283: player shortcut makes same GM approval request, disables while pending, retry after failure',async()=>{
  const f=fixture(),m=await link(f,'force',success);targetTurn(f);
  game.user=targetUser(f);
  const req=await useLinkResistanceShortcut(f.b,m.id);
  assert.equal(flag(req,RESIST_REQ).originalId,m.id);
  assert.equal(flag(req,RESIST_REQ).targetUuid,f.b.uuid);
  assert.match(listLinkResistanceShortcuts(f.b)[0].reason,/aguardando/);
  assert.equal(f.bank.targetAction,0);
  await assert.rejects(()=>useLinkResistanceShortcut(f.b,m.id),/aguardando/);
  game.user=f.gm;
  assert.equal(await resolveLinkResistance(req,{confirm:async()=>true,roll:async()=>failure}),true);
  assert.equal(f.bank.targetAction,1);
  assert.equal(f.a.effects.length,1);
  game.multiverseD616.turnTracker.getState=()=>({actionUsed:f.bank.targetAction,actionMax:1});
  assert.match(listLinkResistanceShortcuts(f.b)[0].reason,/Ação Padrão indisponível/);
  f.combat.round++;targetTurn(f);
  assert.equal(listLinkResistanceShortcuts(f.b)[0].reason,null);
});
test('v283: GM shortcut immediately opens existing approval flow and success removes M, not other effects',async()=>{
  const f=fixture(),m=await link(f,'force',success),other=status(f.a,'mmrpg.ablaze');targetTurn(f);
  const req=await useLinkResistanceShortcut(f.b,m.id,{confirm:async()=>true,roll:async p=>{
    assert.equal(p.a,f.b);assert.equal(p.tn,18);return success;
  }});
  assert.equal(flag(req,RESIST_DONE),'success');
  assert.equal(f.bank.targetAction,1);assert.equal(f.bank.action,1);
  assert.deepEqual(f.a.effects.map(e=>e.id),[other.id]);
  assert.deepEqual(listLinkResistanceShortcuts(f.b),[]);
  await assert.rejects(()=>useLinkResistanceShortcut(f.b,m.id),/não está mais disponível/);
});
test('v283: voluntary and legacy links do not create a synthetic resistance',async()=>{
  const f=fixture(),m=await link(f);targetTurn(f);
  assert.deepEqual(listLinkResistanceShortcuts(f.b),[]);
  await endLot35(m);next(f);
  const forced=await link(f,'force',success);targetTurn(f);
  delete flag(forced,RESULT35).resistance;
  delete flag(f.a.effects[0],LINK).resistance;
  invalidateLinkResistanceHudIndex(forced);
  assert.deepEqual(listLinkResistanceShortcuts(f.b),[]);
});
test('v283: index reuses chat collection between HUD refreshes and invalidates only relevant chat events',async()=>{
  const f=fixture(),m=await link(f,'force',success);targetTurn(f);
  let scans=0;const values=f.messages.values;
  f.messages.values=function(){scans++;return values.call(this);};
  invalidateLinkResistanceHudIndex();
  assert.equal(listLinkResistanceShortcuts(f.b).length,1);
  for(let i=0;i<20;i++)assert.equal(listLinkResistanceShortcuts(f.b).length,1);
  assert.equal(scans,1);
  assert.equal(invalidateLinkResistanceHudIndex({flags:{}}),false);
  listLinkResistanceShortcuts(f.b);assert.equal(scans,1);
  assert.equal(invalidateLinkResistanceHudIndex(m),true);
  listLinkResistanceShortcuts(f.b);assert.equal(scans,2);
  f.messages.splice(f.messages.findIndex(x=>x.id===m.id),1);
  invalidateLinkResistanceHudIndex(m);
  assert.deepEqual(listLinkResistanceShortcuts(f.b),[]);
});
test('v283: actual HUD render places M in native powers and delegated click submits owner request',async()=>{
  const f=fixture(),m=await link(f,'force',success);targetTurn(f);
  game.user=targetUser(f);
  game.settings={get:()=>false};game.i18n={localize:k=>k};
  globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{OWNER:3}};
  globalThis.window={addEventListener(){}};
  const {NativeActionHud}=await import('../scripts/native-action-hud.mjs');
  const hud=new NativeActionHud();
  Object.defineProperty(hud,'selectedActor',{value:f.b});
  hud.renderVehicleCommands=()=>{};hud.getFavoriteKeys=()=>[];hud.scheduleRender=()=>{};
  const element=tag=>({tag,dataset:{},className:'',children:[],disabled:false,
    classList:{add(){},remove(){}},append(...c){this.children.push(...c);},appendChild(c){this.children.push(c);}});
  globalThis.document={createElement:element};
  const body=element('div');
  hud.renderPowers(body,f.b);
  const button=body.children.find(e=>e.dataset?.action==='link-resistance');
  assert.ok(button);assert.equal(button.disabled,false);
  assert.equal(button.children[0].src,`systems/${S}/icons/m.svg`);
  assert.match(button.children[1].textContent,/Resistir: Telepathic Link/);
  assert.match(button.title,/Logic TN 18/);
  assert.ok(!body.children.some(e=>e.className==='mmrpg-native-action-hud__empty'));
  await hud.onClick({target:{closest(selector){
    return selector.includes("[data-action='link-resistance']")?button:null;
  }}});
  const req=f.messages.find(x=>flag(x,RESIST_REQ));
  assert.equal(flag(req,RESIST_REQ).originalId,m.id);
  assert.equal(button.disabled,true);
  assert.equal(f.bank.targetAction,0);
});
test('v283: simultaneous incoming links use separate M identities and TNs',async()=>{
  const f=fixture(),first=await link(f,'force',success);
  const item=power(f.d,'Telepathic Link');
  game.combat.turn=2;game.combat.combatant=game.combat.combatants[2];
  game.user={id:f.d.id,isGM:false};
  const second=await requestLot35(item,{scene:f.scene,source:f.target,select:async()=>({targetId:f.b.id})});
  game.user=f.gm;
  game.multiverseD616.turnTracker.trackItemUse=async (i,r,cb)=>{assert.equal(i.actor,f.d);assert.equal(cb.actor,f.d);return true;};
  assert.equal(await resolveLot35(second,{confirm:async()=>({mode:'force'}),roll:async()=>({...success,total:21}),concentrate}),true);
  targetTurn(f);
  assert.deepEqual(listLinkResistanceShortcuts(f.b).map(e=>[e.id,e.tn]),[[first.id,18],[second.id,21]]);
  await endLot35(first);
  assert.deepEqual(listLinkResistanceShortcuts(f.b).map(e=>[e.id,e.tn]),[[second.id,21]]);
});

// v0.3.6: mind reading is a check, not an attack or an order.
test('v036: exact Mind Reading and Mind Interrogation identity, no request or spent resources without link',async()=>{
 for(const name of ['Mind Reading','Mind Interrogation']){
  const f=fixture(),i=power(f.a,name);
  assert.equal(isLot35(i),true);assert.equal(isLot35({...i,system:{...i.system,powerSet:'Magic'}}),false);
  game.user=f.player;
  await assert.rejects(requestLot35(i,{scene:f.scene,source:f.source,select:async()=>{throw Error('should not present dialog')}}),/Ative Telepathic Link/);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,100);
 }
});
test('v036: Mind Reading targets the linked Actor, Logic vs Logic +1, no damage or Control flags',async()=>{
 const f=fixture();await link(f);next(f);
 const i=power(f.a,'Mind Reading'),m=await request(f,i,{});
 const old=structuredClone(f.a.flags[S]?.[HISTORY]??null),targetFocus=f.b.system.focus.value;
 const ok=await resolveLot35(m,{confirm:async(_c,ref)=>{assert.equal(ref.uuid,f.b.uuid);return {};},
  roll:async p=>{assert.equal(p.target.uuid,f.b.uuid);assert.equal(p.tn,16);assert.equal(p.modifiers.length,0);return success;}});
 assert.equal(ok,true);assert.equal(flag(m,DONE35),'success');assert.match(m.content,/pensamentos superficiais/i);assert.match(m.content,/1 rodada/);
 assert.equal(f.a.system.focus.value,100);assert.equal(f.bank.action,1);
 assert.equal(f.b.effects.length,0);assert.equal(f.b.system.focus.value,targetFocus);assert.equal(f.a.effects.length,1);
 assert.deepEqual(f.a.flags[S]?.[HISTORY]??null,old);assert.equal(flag(m,RESULT35),undefined);
});
test('v036: Mind Interrogation success, Fantastic and miss cost exactly 5 Focus and one action',async()=>{
 for(const [outcome,expected] of [[success,/pergunta simples/i],[fantastic,/informações mais complexas/i],[failure,/falha/i]]){
  const f=fixture();await link(f);next(f);
  const m=await request(f,power(f.a,'Mind Interrogation'),{});
  assert.equal(await resolveLot35(m,{confirm:async()=>({}),roll:async p=>{assert.equal(p.tn,16);assert.equal(p.modifiers.length,0);return outcome;}}),true);
  assert.match(m.content,expected);assert.equal(f.a.system.focus.value,95);assert.equal(f.bank.action,1);assert.equal(f.b.effects.length,0);assert.equal(f.a.effects.length,1);
  assert.equal(await resolveLot35(m),false);
 }
});
test('v036: Fantastic Mind Reading allows a simple question, does not grant Edge for later checks',async()=>{
 const f=fixture();await link(f);next(f);const i=power(f.a,'Mind Reading');
 let m=await request(f,i,{});await resolveLot35(m,{confirm:async()=>({}),roll:async()=>fantastic});
 assert.match(m.content,/pergunta simples/i);next(f);m=await request(f,i,{});
 await resolveLot35(m,{confirm:async()=>({}),roll:async p=>{assert.equal(p.modifiers.length,0);return success;}});
});
test('v036: active Indecipherable rejects both mental reads before approval, roll, Focus and action',async()=>{
 for(const name of ['Mind Reading','Mind Interrogation']){
  const f=fixture();await link(f);next(f);power(f.b,'Indecipherable');
  const m=await request(f,power(f.a,name),{});
  assert.equal(await resolveLot35(m,{confirm:async()=>{throw Error('unexpected approval');},roll:async()=>{throw Error('unexpected roll')}}),false);
  assert.equal(flag(m,DONE35),'refused');assert.match(m.content,/Nenhum recurso consumido/);
  assert.equal(f.a.system.focus.value,100);assert.equal(f.bank.action,0);assert.equal(f.a.effects.length,1);
 }
});
test('v036: Indecipherable immunity is scoped to canonical active power and equipped equipment',async()=>{
 const {mindReadingImmune}=await import('../scripts/native-priority-lot35.mjs');
 const f=fixture(),i=power(f.b,'Indecipherable');assert.equal(mindReadingImmune(f.b),true);
 i.system.powerSet='Custom';assert.equal(mindReadingImmune(f.b),false);i.system.powerSet='Translation';
 const e=status(f.b,'mmrpg.power-suppressed',{nativeSuppressedPowers:{itemIds:[i.id]}});
 assert.equal(mindReadingImmune(f.b),false);e.disabled=true;assert.equal(mindReadingImmune(f.b),true);
 f.b.items.splice(f.b.items.indexOf(i),1);
 const carrier=doc({type:'weapon',actor:f.b,system:{equipped:false},flags:{[S]:{attachedPowers:[{id:'attached',data:{type:'power',name:'Indecipherable',system:{powerSet:'Translation',duration:'Permanent'}}}]}}});
 f.b.items.push(carrier);assert.equal(mindReadingImmune(f.b),false);carrier.system.equipped=true;assert.equal(mindReadingImmune(f.b),true);
});
test('v036: link foreign, expired, disabled or broken before resolution cannot authorize a mental read',async()=>{
 for(const mode of ['foreign','expired','disabled','missing']){
  const f=fixture();await link(f);next(f);const i=power(f.a,'Mind Interrogation'),m=await request(f,i,{});
  const fx=f.a.effects.find(e=>flag(e,LINK));
  if(mode==='foreign')fx.flags[S][LINK].source.uuid=f.d.uuid;
  if(mode==='expired')fx.duration={expired:true};
  if(mode==='disabled')fx.disabled=true;
  if(mode==='missing')await f.a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);
  await assert.rejects(resolveLot35(m,{confirm:async()=>{throw Error('invalid link')}}),/Telepathic Link/);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,100);
 }
});
test('v036: protection gained or link removed while resolving refunds reserved action and does not spend Focus',async()=>{
 for(const change of ['immune','broken']){
  const f=fixture();await link(f);next(f);const m=await request(f,power(f.a,'Mind Interrogation'),{});
  const result=await resolveLot35(m,{confirm:async()=>({}),roll:async()=>{
   if(change==='immune')power(f.b,'Indecipherable');
   else await f.a.deleteEmbeddedDocuments('ActiveEffect',[f.a.effects.find(e=>flag(e,LINK)).id]);
   return success;
  }});
  assert.equal(result,false);assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,100);
 }
});
test('v036: observer cannot resolve reading; cancellation and insufficient Focus do not charge',async()=>{
 const f=fixture();await link(f);next(f);const i=power(f.a,'Mind Interrogation'),m=await request(f,i,{});
 game.user=f.observer;assert.equal(await resolveLot35(m,{confirm:async()=>{throw Error('observer')}}),false);
 game.user=f.gm;assert.equal(await resolveLot35(m,{confirm:async()=>({}),roll:async()=>null}),false);
 assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,100);
 f.a.system.focus.value=4;game.user=f.player;await assert.rejects(requestLot35(i,{scene:f.scene,source:f.source,select:async()=>({})}),/Focus/);
 assert.equal(f.a.system.focus.value,4);assert.equal(f.bank.action,0);
});
