import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {S,flag} from '../scripts/lot32-state.mjs';
import {LINK} from '../scripts/native-priority-lot35.mjs';
import {REQ40,DONE40,SHAPE40,PARTIAL40,MINDS40,MIND_CARD40,isLot40,requestLot40,resolveLot40,blindRange40,blindPlan40,shapePlan40,shapeSizes40,psychePlan40,psycheLinks40,reconcileLot40,cleanupLegacyPartial40,removeMind40,dayLot40,storedMinds40} from '../scripts/native-priority-lot40.mjs';
import {shapeMovement40} from '../scripts/lot40-state.mjs';
import {phaseSelfActive,phasePhysicalContact} from '../scripts/native-priority-lot3.mjs';
import {phaseWalkActive} from '../scripts/lot24-state.mjs';
import {listLot40TrayEntries,mayRemoveLot40TrayEffect,removeLot40TrayEffect,LOT40_TRAY_PREFIX} from '../scripts/lot40-tray.mjs';
import {resolvePowerRoll} from '../scripts/power-rolls.mjs';
import {parseFocusCost,validateFocusSpend} from '../scripts/focus-cost.mjs';
import {handleConcentrationOnUse} from '../scripts/concentration.js';
import {effectiveActorTokenSize} from '../scripts/token-size.mjs';
import {naturalGrowSize,isResizeChoiceEffect} from '../scripts/grow-size.mjs';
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
    system:{size:'average',attributes:{rank:{value:5}},health:{value:80,max:80},focus:{value:60,max:60},
      abilities:{ego:{value:5,defense:15},log:{value:5,damageMultiplier:3,defense:15},agl:{value:2,defense:12},mle:{defense:14},vig:{defense:13}}},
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
function fixture(name='Teleport Blind'){
  const a=actor('a'),b=actor('b'),d=actor('d'),item=power(a,name);
  a.system.focus.value=60;b.system.focus.value=40;d.system.abilities.log.defense=20;
  const scene=doc({id:'s',grid:{size:100,distance:5,type:1},dimensions:{sceneRect:{x:0,y:0,width:4000,height:4000}},
    async updateEmbeddedDocuments(type,changes,opts){assert.equal(type,'Token');assert.equal(opts.d616GroupForced,true);return changes.map(x=>{const t=this.tokens.get(x._id);patch(t,x);return t;});}});
  const token=(a,x,y)=>doc({id:a.id,uuid:'Scene.s.Token.'+a.id,parent:scene,actor:a,name:a.name,x,y,width:1,height:1,elevation:0,async update(data){patch(this,data);return this;},object:{visible:true,isVisible:true}});
  const source=token(a,300,300),thrown=token(b,600,300),target=token(d,1000,300);
  scene.tokens=collect([source,thrown,target]);
  const combatants=collect(scene.tokens.map(t=>({id:'c'+t.id,actor:t.actor,token:t,tokenId:t.id})));
  const combat=doc({id:'combat',started:true,round:1,turn:0,combatant:combatants[0],combatants,turns:combatants});
  const player={id:'a',isGM:false},targetUser={id:'b',isGM:false},gm={id:'gm',isGM:true},observer={id:'obs',isGM:false},messages=collect([]),bank={action:0,reaction:0,targetAction:0};
  const tracker={getState(){return {movementUsed:bank.movement??0,movementMax:5};},
    async consumeMovement(){if(bank.movement>=5)return false;bank.movement=5;return true;},
    async refundMovement(cb,n){bank.movement-=n;},
    async trackItemUse(i,r,cb){assert.equal(i.actor,a);assert.equal(cb.actor,a);if(bank[r])return false;bank[r]++;return true;},
    async consumeAction(cb){assert.equal(cb.actor,a);if(bank.action)return false;bank.action++;return true;},
    async refundAction(cb){if(cb?.actor===b)bank.targetAction--;else bank.action--;},async refundReaction(){bank.reaction--;}};
  globalThis.game={user:player,users:Object.assign(collect([player,targetUser,gm,observer]),{activeGM:gm}),combat,
    actors:collect([a,b,d]),scenes:collect([scene]),messages,multiverseD616:{turnTracker:tracker}};
  game.time={worldTime:500};game.actors=collect([a,b,d]);
  globalThis.canvas={scene};globalThis.ui={notifications:{warn(){}}};
  globalThis.CONFIG={statusEffects:[],MULTIVERSE_D616:{sizeEffects:Object.fromEntries(['small','average','big'].map((k,i)=>[k,{name:k+' Effects',disabled:false,transfer:true,flags:{[S]:{managedSize:true}},changes:[{key:'system.size',mode:5,value:k},{key:'system.abilities.mle.damageMultiplier',mode:2,value:i-1}]}]))}};globalThis.foundry={utils:{randomID:()=>String(++n)}};
  globalThis.ChatMessage={async create(data){const m=doc({...data,author:game.user});messages.push(m);return m;}};
  return {a,b,d,item,scene,source,thrown,target,combat,player,targetUser,gm,observer,messages,bank};
}
const ref=t=>({uuid:t.actor.uuid,actorId:t.actor.id,sceneId:t.parent.id,tokenId:t.id});
function makeLink(f,target=ref(f.thrown),targetName=f.b.name){
  const i=f.a.items.find(x=>x.name==='Telepathic Link')??power(f.a,'Telepathic Link');
  return status(f.a,'mmrpg.concentration-power.'+i.id,{
    concentrationPower:{transient:true,itemId:i.id,countsTowardLevel:true},
    [LINK]:{version:1,kind:'link',source:ref(f.source),target,targetName,messageId:'link-card'}});
}
const request=async(f,selection={resource:'action'})=>{
 game.user=f.player;
 const m=await requestLot40(f.item,{scene:f.scene,source:f.source,select:async()=>selection});
 game.user=f.gm;return m;
};
const resolve=(m,p,options={})=>resolveLot40(m,{confirm:async()=>p,...options});
const context=f=>({a:f.a,item:f.item,scene:f.scene,source:f.source,r:{}});
test('only three remaining canonical scoped powers route into lot 40',()=>{
 for(const name of ['Teleport Blind','Shape-Shift','Copy Psyche']){
  const i=powers.find(x=>x.name===name);assert.ok(isLot40(i));assert.equal(isLot40({...i,system:{...i.system,powerSet:'Homebrew'}}),false);
 }
 assert.equal(isLot40(powers.find(x=>x.name==='Teleport 1')),false);
 assert.equal(isLot40(powers.find(x=>x.name==='Partial Phase')),false);
});
test('Blind combat and noncombat ranges; exact center/elevation and bounds',()=>{
 const f=fixture();assert.equal(blindRange40(f.item),50);
 assert.equal(blindRange40(f.item,{started:false}),500);
 const c=context(f);
 assert.throws(()=>blindPlan40(c,{point:{x:19000,y:350,elevation:0}}),/alcance/);
 assert.throws(()=>blindPlan40(c,{point:{x:650,y:350,elevation:0}}),/ocupado/);
 assert.throws(()=>blindPlan40(c,{point:{x:-50,y:350,elevation:0}}),/cena/);
 assert.deepEqual(blindPlan40(c,{point:{x:450,y:350,elevation:10}}).move.p,{x:400,y:300,elevation:10});
});
test('Blind spends exactly one standard action and 15 Focus; no second reserve or duplicate',async()=>{
 const f=fixture();const m=await request(f,{resource:'action',wish:'Outro cômodo'});
 assert.equal(await resolve(m,{point:{x:450,y:350,elevation:0}}),true);
 assert.equal(f.a.system.focus.value,45);assert.equal(f.bank.action,1);assert.equal(f.source.x,400);
 assert.equal(flag(m,DONE40),'success');assert.equal(await resolve(m,{point:{x:550,y:350,elevation:0}}),false);
});
test('Blind normal movement spends only movement; used movement denies without Focus',async()=>{
 const f=fixture();f.bank.movement=5;
 let m=await request(f,{resource:'movement',wish:'Outro cômodo'});
 assert.equal(await resolve(m,{point:{x:450,y:350,elevation:0}}),false);assert.equal(f.a.system.focus.value,60);
 f.bank.movement=1;m=await request(f,{resource:'movement',wish:'Outro cômodo'});
 assert.equal(await resolve(m,{point:{x:450,y:350,elevation:0}}),true);assert.equal(f.bank.movement,5);assert.equal(f.bank.action,0);
});
test('Blind solid computes escape multiplier and applies damage; fatal stays in solid',async()=>{
 for(const fatal of [false,true]){
  const f=fixture();const m=await request(f,{resource:'action',wish:'Sala'});
  const p={point:{x:450,y:350,elevation:0},exit:{x:450,y:550,elevation:0},solid:true,damage:fatal?200:14,fatal};
  assert.equal(blindPlan40(context(f),p).multiplier,2);
  assert.equal(await resolve(m,p),true);assert.equal(f.source.y,fatal?300:500);assert.equal(f.a.system.health.value,80-p.damage);
 }
});
test('Blind cancel, stale turn, invalid destination or move failure refund resources',async()=>{
 for(const type of ['cancel','stale','bounds','move']){
  const f=fixture();const m=await request(f,{resource:'movement',wish:'Sala'});f.bank.movement=2;
  if(type==='stale')f.combat.turn=1;
  assert.equal(await resolve(m,type==='cancel'?null:{point:{x:type==='bounds'?-50:450,y:350,elevation:0}},type==='move'?{move:async()=>{throw Error('fail');}}:{}),false);
  assert.equal(f.a.system.focus.value,60);assert.equal(f.bank.movement,2);
 }
});
test('Shape limits natural size, rejects incompatible size choices; grants GM-selected form speeds',async()=>{
 const f=fixture('Shape-Shift');assert.deepEqual(shapeSizes40(f.a),['small','average','big']);
 assert.throws(()=>shapePlan40(f.a,{form:'Gigante',size:'huge',flight:0,swim:0}),/inválida/);
 const g=status(f.a,'grow',{growChoice:true});
 assert.throws(()=>shapePlan40(f.a,{form:'Pássaro',size:'small',flight:6,swim:0}),/Encerre/);
 await f.a.deleteEmbeddedDocuments('ActiveEffect',[g.id]);
 const m=await request(f,{resource:'reaction',wish:'Pássaro',size:'small'});
 assert.equal(await resolve(m,{form:'Pássaro',size:'small',flight:6,swim:0,capabilities:'Voo natural'}),true);
 assert.equal(f.a.system.focus.value,60);assert.equal(f.bank.reaction,1);
 assert.equal(naturalGrowSize(f.a),'average');assert.equal(effectiveActorTokenSize(f.a),'small');
 assert.deepEqual(shapeMovement40(f.a),{flight:6,swim:0});
 assert.ok(isResizeChoiceEffect(f.a.effects.find(e=>flag(e,SHAPE40))));
 const back=await request(f,{resource:'action',size:'normal'});
 assert.equal(await resolve(back,{normal:true}),true);assert.equal(effectiveActorTokenSize(f.a),'average');assert.deepEqual(shapeMovement40(f.a),{});
});
test('Partial Phase returns to the generic fixed-cost text-only pipeline',async()=>{
 const f=fixture('Partial Phase');
 assert.equal(isLot40(f.item),false);
 assert.equal(resolvePowerRoll(f.item).canRoll,false);
 assert.equal(resolvePowerRoll(f.item).attack,false);
 assert.equal(parseFocusCost(f.item.system.cost).fixed,5);
 assert.equal(validateFocusSpend(f.a,5).ok,true);
 assert.match(f.item.system.description,/tangível/);
 assert.match(f.item.system.effect,/roupas/);
 assert.equal(await handleConcentrationOnUse(f.a,f.item),true);
 assert.equal(f.a.effects.length,0);
 await assert.rejects(requestLot40(f.item,{source:f.source,scene:f.scene,select:async()=>{throw Error('Must not open dialog');}}),/Selecione/);
 assert.equal(f.a.system.focus.value,60);assert.equal(f.messages.length,0);
 const main=read('multiverse-d616.mjs');
 assert.match(main,/if\(isLot40\(this\)\).*requestLot40\(this\)/);
 assert.match(main,/await mmPreSpendFocusForPowerUse\(this.actor/);
 assert.match(main,/await mmCommitFocusForPowerUse\(this.actor, preFocus\)/);
 assert.match(main,/content: `<div>\$\{this.system.description\}<\/div><div>\$\{/);
});
test('old Partial Phase markers cannot disable Phase Self immunity or its other powers',async()=>{
 const f=fixture('Partial Phase');const i=power(f.a,'Phase Self');
 const full=status(f.a,'mmrpg.concentration-power.'+i.id,{concentrationPower:{transient:true,itemId:i.id}});
 const old=status(f.a,'legacy-partial',{[PARTIAL40]:{version:1,parts:'Mãos',phaseId:full.id,tangible:true}});
 const unrelated=status(f.a,'mmrpg.grabbed');
 const walk=status(f.a,'phase-walk',{nativeLot24State:{kind:'walk'}});
 assert.equal(phaseWalkActive(f.a),true);
 assert.equal(phaseSelfActive(f.a),true);
 assert.equal(phasePhysicalContact(f.a,f.b,'health'),false);
 game.user=f.gm;await reconcileLot40(f.a);
 assert.equal(f.a.effects.get(old.id),undefined);
 assert.ok(f.a.effects.get(full.id));assert.ok(f.a.effects.get(unrelated.id));assert.ok(f.a.effects.get(walk.id));
 assert.equal(phaseWalkActive(f.a),true);assert.equal(phaseSelfActive(f.a),true);
});
test('GM migration retires only v292 Partial Phase effects across actors and scene tokens',async()=>{
 const f=fixture('Partial Phase');
 const e=status(f.a,'legacy-partial',{[PARTIAL40]:{version:1,phaseId:null}});
 const other=status(f.a,'custom-partial',{}, {name:'Partial Phase'});
 const disabled=status(f.b,'legacy-disabled',{[PARTIAL40]:{version:1,phaseId:null}},{disabled:true});
 const shape=status(f.d,'shape',{[SHAPE40]:{version:1,size:'big',form:'Gigante'}});
 const synthetic=actor('synthetic');
 const synthToken=doc({id:'synthetic',parent:f.scene,actor:synthetic});
 const synthMarker=status(synthetic,'legacy-synthetic',{[PARTIAL40]:{version:1}});
 f.scene.tokens.push(synthToken);
 await cleanupLegacyPartial40();assert.ok(f.a.effects.get(e.id)); // player cannot sweep world
 game.user=f.gm;await cleanupLegacyPartial40();await cleanupLegacyPartial40();
 assert.equal(f.a.effects.get(e.id),undefined);
 assert.equal(f.b.effects.get(disabled.id),undefined);
 assert.equal(synthetic.effects.get(synthMarker.id),undefined);
 assert.ok(f.a.effects.get(other.id));assert.ok(f.d.effects.get(shape.id));
 assert.equal(f.a.system.focus.value,60);
});
test('old pending Partial Phase chat card cannot consume an action or Focus',async()=>{
 const f=fixture('Partial Phase'),m=doc({flags:{[S]:{[REQ40]:{kind:'partial',version:1}}}});
 game.user=f.gm;
 assert.equal(await resolveLot40(m,{confirm:async()=>{throw Error('obsolete dialog')}}),false);
 assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,60);
});
test('Shape-Shift tray appears with safe label; owner removes exact effect and restores size/movement free',async()=>{
 const f=fixture('Shape-Shift');f.a.isToken=true;f.a.token=f.source;f.source.depth=1;
 const a=f.a,unrelated=status(a,'mmrpg.grabbed');
 const m=await request(f,{resource:'action',wish:'Gigante',size:'big'});
 assert.equal(await resolve(m,{form:'<Gigante>',size:'big',flight:10,swim:4,capabilities:'<Movimento>'}),true);
 assert.deepEqual([f.source.width,f.source.height,f.source.depth],[2,2,2]);
 const [entry]=listLot40TrayEntries(a);
 assert.ok(entry.id.startsWith(LOT40_TRAY_PREFIX));assert.match(entry.icon,/super-powers\.svg$/);
 assert.match(entry.name,/&lt;Gigante&gt;/);assert.match(entry.description,/&lt;Movimento&gt;/);
 assert.equal(mayRemoveLot40TrayEffect(a,entry.id,f.observer),false);
 game.user=f.observer;assert.equal(await removeLot40TrayEffect(a,entry.id),false);
 assert.equal(effectiveActorTokenSize(a),'big');assert.equal(listLot40TrayEntries(a).length,1);
 game.user=f.player;assert.equal(mayRemoveLot40TrayEffect(a,entry.id),true);
 assert.equal(await removeLot40TrayEffect(a,entry.id),true);
 assert.deepEqual([f.source.width,f.source.height,f.source.depth],[1,1,1]);
 assert.equal(naturalGrowSize(a),'average');assert.equal(effectiveActorTokenSize(a),'average');
 assert.deepEqual(shapeMovement40(a),{});assert.ok(a.effects.get(unrelated.id));
 assert.equal(f.a.system.focus.value,60);assert.equal(f.bank.action,1);
 assert.equal(listLot40TrayEntries(a).length,0);
 assert.equal(await removeLot40TrayEffect(a,entry.id),false);
});
test('GM removes linked Shape-Shift from tray and restores prototype and active token; owner removes legacy Partial icon',async()=>{
 const f=fixture('Shape-Shift'),a=f.a;
 a.prototypeToken={width:1,height:1,depth:1};f.source.depth=1;
 a.getActiveTokens=()=>[f.source];f.source.actorLink=true;
 const m=await request(f,{resource:'reaction',wish:'Grande',size:'big'});
 assert.equal(await resolve(m,{form:'Grande',size:'big',flight:4,swim:0}),true);
 assert.deepEqual([a.prototypeToken.width,a.prototypeToken.height,a.prototypeToken.depth],[2,2,2]);
 const [entry]=listLot40TrayEntries(a);assert.equal(await removeLot40TrayEffect(a,entry.id),true);
 assert.deepEqual([f.source.width,f.source.height,f.source.depth],[1,1,1]);
 assert.deepEqual([a.prototypeToken.width,a.prototypeToken.height,a.prototypeToken.depth],[1,1,1]);
 const old=status(a,'legacy-partial',{[PARTIAL40]:{version:1}});
 const [legacy]=listLot40TrayEntries(a);assert.match(legacy.name,/Partial Phase/);
 game.user=f.player;assert.equal(await removeLot40TrayEffect(a,legacy.id),true);assert.equal(a.effects.get(old.id),undefined);
 assert.equal(f.bank.reaction,1);assert.equal(f.a.system.focus.value,60);
});
test('condition tray dispatches new entries before GM-only guard without exposing other effects',()=>{
 const hud=read('scripts/conditions-hud.js');
 assert.match(hud,/lot40ById = new Map/);
 assert.match(hud,/mayRemoveLot40TrayEffect\(actor,sid\)/);
 assert.match(hud,/if\(String\(condId\).startsWith\(LOT40_TRAY_PREFIX\)\)return removeLot40TrayEffect\(actor,condId\);\s*if \(!game.user\?\.isGM\) return;/);
});
test('Copy Psyche requires exact link, stores only snapshot, rank cap and original protected',async()=>{
 const f=fixture('Copy Psyche');
 assert.equal(psycheLinks40(f.a).length,0);
 const l=makeLink(f);assert.equal(psycheLinks40(f.a).length,1);
 const m=await request(f,{resource:'action',op:'copy',linkId:l.id});
 assert.equal(await resolve(m,{}),true);assert.equal(f.a.system.focus.value,45);
 const rows=storedMinds40(f.a);assert.equal(rows.length,1);assert.equal(rows[0].origin.uuid,f.b.uuid);
 assert.equal(f.b.system.focus.value,40);assert.ok(!rows[0].system);
 assert.throws(()=>psychePlan40({...context(f),r:{op:'eraseSelf'}},{mindId:'original'}),/original/);
 assert.throws(()=>psychePlan40({...context(f),r:{op:'copy',linkId:l.id}},{}),/já está/);
 f.a.statuses.add('mmrpg.shattered');await reconcileLot40(f.a);assert.deepEqual(storedMinds40(f.a),[]);
});
test('Copy Psyche unwilling transfer requires demoralization; failure spends, success stores and no ownership edits',async()=>{
 const f=fixture('Copy Psyche'),l=makeLink(f);
 const r={resource:'action',op:'send',linkId:l.id,mindId:'original'};
 let m=await request(f,r);assert.equal(await resolve(m,{willing:false}),false);assert.equal(f.a.system.focus.value,60);
 f.b.system.focus.value=0;f.b.statuses.add('mmrpg.demoralized');
 m=await request(f,r);assert.equal(await resolve(m,{willing:false},{roll:async p=>{assert.equal(p.tn,16);return {success:false,fantastic:false};}}),true);
 assert.equal(storedMinds40(f.b).length,0);assert.equal(f.a.system.focus.value,45);
 f.bank.action=0;m=await request(f,r);assert.equal(await resolve(m,{willing:false},{roll:async()=>({success:true,fantastic:true})}),true);
 assert.equal(storedMinds40(f.b).length,1);assert.equal(storedMinds40(f.b)[0].origin.uuid,f.a.uuid);
 assert.equal(f.b.system.focus.value,0);assert.equal(f.a.system.focus.value,30);
 assert.match(m.content,/restauração de Focus/);
});
test('Copy Psyche expiry of link during approval denies without resources; host removal test failure then success',async()=>{
 const f=fixture('Copy Psyche'),l=makeLink(f);
 let m=await request(f,{resource:'action',op:'copy',linkId:l.id});
 assert.equal(await resolveLot40(m,{confirm:async()=>{l.disabled=true;return {};}}),false);
 assert.equal(f.a.system.focus.value,60);
 l.disabled=false;m=await request(f,{resource:'action',op:'copy',linkId:l.id});assert.equal(await resolve(m,{}),true);
 const card=f.messages.find(x=>flag(x,MIND_CARD40));const id=storedMinds40(f.a)[0].id;
 assert.equal(await removeMind40(card,{choose:async()=>id,roll:async()=>({success:false})}),true);assert.equal(f.a.system.focus.value,40);assert.equal(storedMinds40(f.a).length,1);
 assert.equal(await removeMind40(card,{choose:async()=>id,roll:async()=>({success:true})}),true);assert.equal(storedMinds40(f.a).length,0);
});
test('daily reminder only to host and GM; no duplicate on same day',async()=>{
 const f=fixture('Copy Psyche'),l=makeLink(f);
 const m=await request(f,{resource:'action',op:'copy',linkId:l.id});await resolve(m,{});
 await dayLot40();game.time.worldTime+=86400;await dayLot40();await dayLot40();
 const reminders=f.messages.filter(x=>x.content?.includes('Novo dia:'));assert.equal(reminders.length,1);
 assert.deepEqual(new Set(reminders[0].whisper),new Set(['a','gm']));
});
test('Mind capacity is per host Rank; insufficient Focus and stale links do not spend',async()=>{
 const f=fixture('Copy Psyche'),l=makeLink(f);
 f.b.system.attributes.rank.value=1;
 await f.b.setFlag(S,MINDS40,[{id:'extra',origin:ref(f.target),name:'d',logic:5,defense:20}]);
 const selection={resource:'action',op:'send',linkId:l.id,mindId:'original'};
 let m=await request(f,selection);assert.equal(await resolve(m,{willing:true}),false);assert.equal(f.a.system.focus.value,60);
 await f.b.setFlag(S,MINDS40,[]);f.a.system.focus.value=15;m=await request(f,selection);
 assert.equal(await resolve(m,{willing:true}),true);assert.equal(f.a.system.focus.value,0);assert.equal(storedMinds40(f.b).length,1);
});
test('Trigger checks and native dispatch stay local to the three remaining powers',()=>{
 const main=read('multiverse-d616.mjs');
 assert.match(main,/if\(isLot40\(this\)\).*requestLot40\(this\)/);
 assert.match(main,/registerLot40Hooks\(\)/);
 assert.match(read('scripts/native-request-chat-rules.mjs'),/39,40\]/);
 assert.match(read('scripts/combat/turn-tracker.mjs'),/if \(!validateTurnConsumption\(current, resources, movementMax\)\) return false/);
});
