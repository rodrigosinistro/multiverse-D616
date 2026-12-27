import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {S,flag} from '../scripts/lot32-state.mjs';
import {REQ36,DONE36,RESULT36,SOURCE36,TARGET36,IMMUNE36,RESIST36,RESIST_DONE36,isLot36,requestLot36,resolveLot36,endLot36,sweepLot36,emotionImmunity,requestEmotionResistance,resolveEmotionResistance,listEmotionResistanceShortcuts,useEmotionResistanceShortcut,registerLot36Hooks,listEmotionTrayEntries,gmRemoveEmotionTrayEffect} from '../scripts/native-priority-lot36.mjs';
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
function fixture(name='Control Emotion'){
  const a=actor('a'),b=actor('b'),d=actor('d'),item=power(a,name);
  a.system.focus.value=60;b.system.focus.value=40;d.system.abilities.ego.defense=20;
  const scene=doc({id:'s',grid:{size:100,distance:5,type:1},dimensions:{sceneRect:{x:0,y:0,width:4000,height:4000}},
    async updateEmbeddedDocuments(type,changes,opts){assert.equal(type,'Token');assert.equal(opts.d616GroupForced,true);return changes.map(x=>{const t=this.tokens.get(x._id);patch(t,x);return t;});}});
  const token=(a,x,y)=>doc({id:a.id,uuid:'Scene.s.Token.'+a.id,parent:scene,actor:a,name:a.name,x,y,width:1,height:1,elevation:0});
  const source=token(a,300,300),thrown=token(b,600,300),target=token(d,1000,300);
  scene.tokens=collect([source,thrown,target]);
  const combatants=collect(scene.tokens.map(t=>({id:'c'+t.id,actor:t.actor,token:t,tokenId:t.id})));
  const combat=doc({id:'combat',started:true,round:1,turn:0,combatant:combatants[0],combatants,turns:combatants});
  const player={id:'a',isGM:false},targetUser={id:'b',isGM:false},gm={id:'gm',isGM:true},observer={id:'obs',isGM:false},messages=collect([]),bank={action:0,reaction:0,targetAction:0};
  const tracker={async trackItemUse(i,r,cb){assert.equal(i.actor,a);assert.equal(cb.actor,a);if(bank[r])return false;bank[r]++;return true;},
    async consumeAction(cb){assert.equal(cb.actor,b);if(bank.targetAction)return false;bank.targetAction++;return true;},
    async refundAction(cb){if(cb?.actor===b)bank.targetAction--;else bank.action--;},async refundReaction(){bank.reaction--;}};
  globalThis.game={user:player,users:Object.assign(collect([player,targetUser,gm,observer]),{activeGM:gm}),combat,
    actors:collect([a,b,d]),scenes:collect([scene]),messages,multiverseD616:{turnTracker:tracker}};
  game.time={worldTime:500};game.actors=collect([a,b,d]);
  globalThis.canvas={scene};globalThis.ui={notifications:{warn(){}}};
  globalThis.CONFIG={statusEffects:[]};globalThis.foundry={utils:{randomID:()=>String(++n)}};
  globalThis.ChatMessage={async create(data){const m=doc({...data,author:game.user});messages.push(m);return m;}};
  return {a,b,d,item,scene,source,thrown,target,combat,player,targetUser,gm,observer,messages,bank};
}
const concentrate=async(a,item)=>{await a.createEmbeddedDocuments('ActiveEffect',[{name:item.name,statuses:['mmrpg.concentration-power.'+item.id],flags:{[S]:{concentrationPower:{transient:true,itemId:item.id}}}}]);return true;};
const outcome=(p,total=18,fantastic=false)=>({total,outcomes:p.plans.map(x=>({uuid:x.a.uuid,success:total>=x.tn,fantastic}))});
const standard=async p=>outcome(p);
const groupSelection=f=>({targetIds:[f.b.id,f.d.id],point:{x:850,y:350,elevation:0}});
const singleSelection=f=>({targetIds:[f.b.id]});
const hitEffect=a=>a.effects.find(e=>flag(e,TARGET36));
const sourceEffect=a=>a.effects.find(e=>flag(e,SOURCE36));
const playerRequest=async(f,selection=f.item.name==='Control Group Emotion'?groupSelection(f):singleSelection(f))=>{
  game.user=f.player;const m=await requestLot36(f.item,{scene:f.scene,source:f.source,select:async()=>selection});
  assert.ok(m?.id);game.user=f.gm;return m;
};
const resolve=async(m,roll=standard,options={})=>resolveLot36(m,{confirm:async()=>true,roll,concentrate,...options});
const cast=async(f,roll=standard,selection)=>{const m=await playerRequest(f,selection);assert.equal(await resolve(m,roll),true);return m;};
const resistance=async(f,target=f.b)=>{game.user=target===f.b?f.targetUser:f.gm;const m=await requestEmotionResistance(target,hitEffect(target).id);game.user=f.gm;return m;};
const resist=(m,roll=standard,options={})=>resolveEmotionResistance(m,{confirm:async()=>true,roll,...options});
const advance=f=>{f.combat.round++;f.combat.turn=0;f.combat.combatant=f.combat.combatants[0];f.bank.action=0;};
test('dispatch only three official Telepathy names, no Link, Command or foreign powers',()=>{
  for(const name of ['Sway Emotion','Control Emotion','Control Group Emotion']){
    assert.equal(isLot36(powers.find(p=>p.name===name)),true);
    assert.equal(isLot36({name,type:'power',system:{powerSet:'Magic'}}),false);
  }
  for(const name of ['Telepathic Link','Command','Domination','Sense Emotion','Memory Blip'])
    assert.equal(isLot36(powers.find(p=>p.name===name)),false);
});
test('Sway: free standard action, successful effect, no resistance or damage',async()=>{
  const f=fixture('Sway Emotion'),m=await cast(f,p=>{assert.equal(p.plans[0].tn,16);return outcome(p);});
  assert.equal(f.bank.action,1);assert.equal(f.a.system.focus.value,60);
  assert.equal(f.b.system.focus.value,40);assert.equal(f.b.system.health.value,80);
  assert.ok(sourceEffect(f.a));assert.ok(hitEffect(f.b));assert.equal(flag(m,DONE36),'success');
  assert.deepEqual(listEmotionResistanceShortcuts(f.b),[]);
  assert.match(m.content,/emoção suave/);assert.match(m.content,/Descrição/);
  assert.equal(await endLot36(m),true);assert.equal(f.a.effects.length,0);assert.equal(f.b.effects.length,0);
});
test('Sway Fantastic is narrative and hides token icon and owner tray; no resistance',async()=>{
  const f=fixture('Sway Emotion'),m=await cast(f,p=>outcome(p,18,true));
  assert.match(m.content,/não percebe a influência/);
  assert.equal(hitEffect(f.b).showIcon,0);
  assert.deepEqual(listEmotionTrayEntries(f.b,f.targetUser),[]);
  assert.equal(listEmotionTrayEntries(f.b,f.gm).length,1);
  await assert.rejects(()=>requestEmotionResistance(f.b,hitEffect(f.b).id),/indisponível/);
});
test('Control uses Ego defense + 1, 5 Focus, no damage, normal success creates a linked effect',async()=>{
  const f=fixture(),m=await cast(f,p=>{assert.equal(p.plans[0].tn,16);return outcome(p,16);});
  assert.equal(f.a.system.focus.value,55);assert.equal(f.bank.action,1);
  assert.equal(f.b.system.focus.value,40);assert.equal(f.b.system.health.value,80);
  const data=flag(hitEffect(f.b),TARGET36);
  assert.equal(data.source.uuid,f.a.uuid);assert.equal(data.target.uuid,f.b.uuid);assert.equal(data.sourceEffectId,sourceEffect(f.a).id);
  assert.equal(flag(sourceEffect(f.a),SOURCE36).entries.length,1);assert.equal(flag(m,RESULT36).entries[0].effectId,hitEffect(f.b).id);
  assert.match(m.content,/emoção intensa/);
  assert.equal(await resolve(m),false);
});
test('tie favors defense; failed roll spends one action and Focus, no effects',async()=>{
  const f=fixture(),m=await cast(f,p=>outcome(p,15,true));
  assert.equal(flag(m,DONE36),'failed');assert.equal(f.a.system.focus.value,55);assert.equal(f.bank.action,1);
  assert.equal(f.a.effects.length,0);assert.equal(f.b.effects.length,0);
});
test('group: one roll, two distinct defenses, mixed outcomes, one Concentration and 15 Focus',async()=>{
  const f=fixture('Control Group Emotion');let count=0;
  const m=await cast(f,p=>{count++;assert.deepEqual(p.plans.map(x=>x.tn),[16,21]);return outcome(p,18,true);});
  assert.equal(count,1);assert.equal(f.a.system.focus.value,45);assert.equal(f.bank.action,1);
  assert.ok(hitEffect(f.b));assert.ok(!hitEffect(f.d));assert.equal(f.a.effects.length,1);
  assert.match(m.content,/agir imediatamente/);assert.match(m.content,/Falha — nenhuma influência/);
});
test('group: tied second defense fails; distinct targets/center selected, not automatic whole scene',async()=>{
  const f=fixture('Control Group Emotion'),m=await cast(f,p=>outcome(p,20));
  assert.ok(hitEffect(f.b));assert.ok(!hitEffect(f.d));assert.equal(flag(m,RESULT36).entries.length,1);
});
test('group: both affected, each has distinct M shortcut, releasing one preserves the other',async()=>{
  const f=fixture('Control Group Emotion'),m=await cast(f,p=>outcome(p,23,true));
  assert.equal(listEmotionResistanceShortcuts(f.b,f.targetUser).length,1);
  assert.equal(listEmotionResistanceShortcuts(f.d,f.targetUser).length,0);
  assert.equal(listEmotionResistanceShortcuts(f.d,f.gm)[0].name,'Control Group Emotion');
  const fx=sourceEffect(f.a),other=hitEffect(f.d),r=await resistance(f);
  assert.equal(await resist(r,p=>{assert.equal(p.a,f.b);assert.equal(p.plans[0].tn,16);return outcome(p,18);}),true);
  assert.equal(flag(r,RESIST_DONE36),'success');assert.equal(f.b.effects.length,0);assert.equal(hitEffect(f.d),other);
  assert.equal(sourceEffect(f.a),fx);assert.match(flag(fx,'concentrationPower').description,/Alvos: d\./);
  assert.equal(f.bank.targetAction,0);assert.equal(f.b.system.focus.value,40);
  assert.equal(await endLot36(m),true);assert.equal(f.d.effects.length,0);assert.equal(f.a.effects.length,0);
});
test('single resistance: out of turn, even if action spent; failure retains influence with no resource spend',async()=>{
  const f=fixture(),m=await cast(f);f.bank.targetAction=1;
  const r=await resistance(f);assert.equal(flag(r,RESIST36).originalId,m.id);
  assert.equal(await resist(r,p=>outcome(p,15)),true);assert.equal(flag(r,RESIST_DONE36),'failed');
  assert.ok(hitEffect(f.b));assert.ok(sourceEffect(f.a));assert.equal(f.bank.targetAction,1);assert.equal(f.b.system.focus.value,40);
  const r2=await resistance(f);assert.equal(await resist(r2),true);assert.equal(f.a.effects.length,0);assert.equal(f.b.effects.length,0);
});
test('resistance is against current defense of the telepath, not original roll or target defense',async()=>{
  const f=fixture();await cast(f,p=>outcome(p,24));f.a.system.abilities.ego.defense=19;
  const r=await resistance(f);
  assert.equal(await resist(r,p=>{assert.equal(p.plans[0].a,f.a);assert.equal(p.plans[0].tn,20);return outcome(p,19);}),true);
  assert.equal(flag(r,RESIST_DONE36),'failed');assert.ok(hitEffect(f.b));
});
test('resistance Fantastic grants 24-hour independent immunity, macro advances through expiry',async()=>{
  const f=fixture();await cast(f);
  const r=await resistance(f);assert.equal(await resist(r,p=>outcome(p,18,true)),true);
  const im=emotionImmunity(f.b);assert.ok(im);assert.equal(flag(im,IMMUNE36).until,86900);
  assert.equal(f.a.effects.length,0);assert.equal(f.b.effects.length,1);assert.match(r.content,/descobre que a foi o responsável/);
  assert.equal(emotionImmunity(f.b,86899),im);assert.equal(emotionImmunity(f.b,86900),null);
  game.time.worldTime+=86400;await sweepLot36();assert.equal(f.b.effects.length,0);
  advance(f);await cast(f);assert.ok(hitEffect(f.b));
});
test('immune targets rejected independently of source and power; all immune spends nothing, partial group still one test',async()=>{
  const f=fixture('Control Group Emotion');await cast(f,p=>outcome(p,23));
  const r=await resistance(f);await resist(r,p=>outcome(p,18,true));
  assert.ok(emotionImmunity(f.b));assert.ok(sourceEffect(f.a));await endLot36(f.messages[0]);advance(f);
  const only=await playerRequest(f,{targetIds:['b'],point:{x:650,y:350,elevation:0}});
  assert.equal(await resolve(only,()=>{throw Error('must not roll');}),true);assert.equal(flag(only,DONE36),'immune');
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,45);
  const both=await playerRequest(f);assert.equal(await resolve(both,p=>{assert.deepEqual(p.plans.map(x=>x.a.uuid),[f.d.uuid]);return outcome(p,23);}),true);
  assert.equal(f.a.system.focus.value,30);assert.equal(f.bank.action,1);assert.ok(hitEffect(f.d));assert.ok(!hitEffect(f.b));
  await endLot36(both);
  // A second caster named d with Sway Emotion cannot influence the protected actor.
  const i=power(f.d,'Sway Emotion');game.user=f.gm;f.combat.turn=2;f.combat.combatant=f.combat.combatants[2];f.bank.action=0;
  const other=await requestLot36(i,{scene:f.scene,source:f.target,select:async()=>({targetIds:['b']})});
  assert.equal(await resolve(other,()=>{throw Error('must not roll');}),true);assert.equal(flag(other,DONE36),'immune');
  assert.equal(f.bank.action,0);
});
test('refusal, canceled roll and insufficient standard action do not spend Focus or leave effects',async()=>{
  const f=fixture(),m=await playerRequest(f);
  assert.equal(await resolve(m,standard,{confirm:async()=>false}),false);
  assert.equal(flag(m,DONE36),'refused');assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,60);
  const m2=await playerRequest(f);assert.equal(await resolve(m2,async()=>null),false);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,60);assert.equal(f.a.effects.length,0);
  const m3=await playerRequest(f);f.bank.action=1;assert.equal(await resolve(m3),false);
  assert.equal(f.bank.action,1);assert.equal(f.a.system.focus.value,60);
});
test('group cancellation and invalid area, duplicate targets, self and out of range rejected',async()=>{
  const f=fixture('Control Group Emotion');
  game.user=f.player;
  const request=selection=>requestLot36(f.item,{scene:f.scene,source:f.source,select:async()=>selection});
  assert.equal(await request(null),false);assert.equal(f.messages.length,0);
  await assert.rejects(()=>request({targetIds:['b'],point:{x:-1,y:0,elevation:0}}),/ponto válido/);
  await assert.rejects(()=>request({targetIds:['b','b'],point:groupSelection(f).point}),/repetições/);
  await assert.rejects(()=>request({targetIds:['a'],point:groupSelection(f).point}),/indisponível/);
  f.target.x=2400;await assert.rejects(()=>request(groupSelection(f)),/fora do alcance/);
  f.target.x=1000;f.target.elevation=100;await assert.rejects(()=>request(groupSelection(f)),/fora do alcance/);
  assert.equal(f.bank.action,0);
});
test('group center can be designated outside origin radius; GM verifies visibility of point',async()=>{
  const f=fixture('Control Group Emotion');f.thrown.x=2200;f.target.x=2300;
  const m=await cast(f,p=>outcome(p,23),{targetIds:['b','d'],point:{x:2250,y:350,elevation:0}});
  assert.equal(flag(m,DONE36),'success');assert.ok(hitEffect(f.b));assert.ok(hitEffect(f.d));
});
test('private target data not required by player before GM authorization',async()=>{
  const f=fixture();const original=f.b.system.abilities;delete f.b.system.abilities;
  const m=await playerRequest(f);f.b.system.abilities=original;
  assert.equal(await resolve(m),true);assert.ok(hitEffect(f.b));
});
test('request author, hidden target, GM ownership and stale turn are revalidated before spend',async()=>{
  const f=fixture();const m=await playerRequest(f);game.user=f.observer;assert.equal(await resolve(m),false);
  game.user=f.gm;m.author=f.observer;assert.equal(await resolve(m),false);assert.equal(f.bank.action,0);
  const m2=await playerRequest(f);f.thrown.hidden=true;assert.equal(await resolve(m2),false);assert.equal(f.bank.action,0);
  f.thrown.hidden=false;const m3=await playerRequest(f);advance(f);assert.equal(await resolve(m3),false);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,60);
});
test('stale range or defense during roll rejects and refunds; no lingering effects',async()=>{
  const f=fixture(),m=await playerRequest(f);assert.equal(await resolve(m,p=>{f.thrown.x=3500;return outcome(p);}),false);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,60);assert.equal(f.b.effects.length,0);
  f.thrown.x=600;const m2=await playerRequest(f);assert.equal(await resolve(m2,p=>{f.b.system.abilities.ego.defense=17;return outcome(p);}),false);
  assert.equal(f.bank.action,0);assert.equal(f.a.effects.length,0);
});
test('concentration limit, same power already concentrating, and disabled automation blocked',async()=>{
  const f=fixture();f.a.statuses.add('mmrpg.concentration.5');game.user=f.player;
  await assert.rejects(()=>requestLot36(f.item,{select:async()=>singleSelection(f)}),/Limite de Concentração/);
  f.a.statuses.clear();game.multiverseD616.automationEnabled=x=>x!=='concentration';
  await assert.rejects(()=>requestLot36(f.item,{select:async()=>singleSelection(f)}),/Ative a automação/);
  delete game.multiverseD616.automationEnabled;await cast(f);advance(f);game.user=f.player;
  await assert.rejects(()=>requestLot36(f.item,{select:async()=>singleSelection(f)}),/concentração anterior/);
});
test('partial write failure of group rolls back only Lot 36 effects and refunds paid resources',async()=>{
  const f=fixture('Control Group Emotion');const unrelated=status(f.b,'mmrpg.charmed');
  f.d.createEmbeddedDocuments=async()=>{throw Error('mock target create failure');};
  const m=await playerRequest(f);assert.equal(await resolve(m,p=>outcome(p,23)),false);
  assert.equal(f.a.system.focus.value,60);assert.equal(f.bank.action,0);assert.equal(f.a.effects.length,0);
  assert.deepEqual([...f.b.effects],[unrelated]);assert.equal(f.d.effects.length,0);
});
test('GM can end one selected target effect via unique tray ID; other powers and actors remain',async()=>{
  const f=fixture('Control Group Emotion');await cast(f,p=>outcome(p,23));
  const unrelated=status(f.b,'mmrpg.poisoned'),entry=listEmotionTrayEntries(f.b)[0];
  assert.equal(await gmRemoveEmotionTrayEffect(f.b,entry.id),true);
  assert.ok(f.b.effects.includes(unrelated));assert.ok(hitEffect(f.d));assert.ok(sourceEffect(f.a));
  assert.equal(listEmotionResistanceShortcuts(f.b).length,0);assert.equal(await gmRemoveEmotionTrayEffect(f.b,entry.id),false);
});
test('ending concentration cleans linked targets but not unrelated effects, including stale target tokens',async()=>{
  const f=fixture('Control Group Emotion');await cast(f,p=>outcome(p,23));
  const unrelated=status(f.b,'mmrpg.charmed');
  f.scene.tokens.splice(f.scene.tokens.indexOf(f.thrown),1);await sweepLot36();
  assert.equal(hitEffect(f.b),undefined);assert.ok(hitEffect(f.d));assert.ok(sourceEffect(f.a));
  await f.a.deleteEmbeddedDocuments('ActiveEffect',[sourceEffect(f.a).id]);await sweepLot36();
  assert.equal(hitEffect(f.d),undefined);assert.ok(f.b.effects.includes(unrelated));
});
test('source disabled clears only linked effects and slot; last target removed ends its own concentration',async()=>{
  const f=fixture();await cast(f);const fx=sourceEffect(f.a);fx.disabled=true;await sweepLot36();
  assert.equal(f.a.effects.length,0);assert.equal(f.b.effects.length,0);
  advance(f);await cast(f);await f.b.deleteEmbeddedDocuments('ActiveEffect',[hitEffect(f.b).id]);await sweepLot36();
  assert.equal(f.a.effects.length,0);
});
test('GM rejection, duplicate pending, owner-only M shortcut, forged request and stale effect do not roll',async()=>{
  const f=fixture();await cast(f);
  assert.equal(listEmotionResistanceShortcuts(f.b,f.observer).length,0);
  assert.equal(listEmotionResistanceShortcuts(f.b,f.targetUser).length,1);
  game.user=f.observer;await assert.rejects(()=>requestEmotionResistance(f.b,hitEffect(f.b).id),/indisponível/);
  const r=await resistance(f);game.user=f.targetUser;
  await assert.rejects(()=>requestEmotionResistance(f.b,hitEffect(f.b).id),/aguardando/);
  game.user=f.gm;assert.equal(await resist(r,()=>{throw Error('no roll');},{confirm:async()=>false}),false);
  assert.equal(flag(r,RESIST_DONE36),'refused');assert.ok(hitEffect(f.b));
  const m2=await resistance(f);m2.author=f.observer;assert.equal(await resist(m2,()=>{throw Error('no roll');}),false);
  const m3=await resistance(f);await f.b.deleteEmbeddedDocuments('ActiveEffect',[hitEffect(f.b).id]);
  assert.equal(await resist(m3,()=>{throw Error('no roll');}),false);assert.equal(listEmotionResistanceShortcuts(f.b).length,0);
});
test('M shortcut GM approval resolves native request; non-GM may request even with unreadable source',async()=>{
  const f=fixture();await cast(f);game.user=f.targetUser;f.a.readable=false;
  assert.equal(listEmotionResistanceShortcuts(f.b).length,1);
  const r=await useEmotionResistanceShortcut(f.b,hitEffect(f.b).id);assert.ok(r);assert.equal(flag(r,RESIST_DONE36),undefined);
  game.user=f.gm;assert.equal(await resist(r),true);assert.equal(f.b.effects.length,0);
});
test('resistance result canceled or caster defense changed, no immunity and no removal',async()=>{
  const f=fixture();await cast(f);const r=await resistance(f);
  assert.equal(await resist(r,async()=>null),false);assert.ok(hitEffect(f.b));assert.equal(emotionImmunity(f.b),null);
  const r2=await resistance(f);assert.equal(await resist(r2,p=>{f.a.system.abilities.ego.defense=18;return outcome(p,23,true);}),false);
  assert.ok(hitEffect(f.b));assert.equal(emotionImmunity(f.b),null);
});
test('real concentration helper occupies one slot for group regardless of number of affected targets',async()=>{
  const f=fixture('Control Group Emotion'),m=await playerRequest(f);
  assert.equal(await resolveLot36(m,{confirm:async()=>true,roll:p=>outcome(p,23)}),true);
  assert.equal(f.a.statuses.has('mmrpg.concentration.1'),true);
  assert.equal(flag(sourceEffect(f.a),'concentrationPower').countsTowardLevel,true);
  assert.equal(flag(sourceEffect(f.a),SOURCE36).entries.length,2);
});
test('native roller reads final rerolled dice once for group, not initial total; skip generic damage and conditions',async()=>{
  const f=fixture('Control Group Emotion'),m=await playerRequest(f);let rolls=0;
  class FakeRoll{
    constructor(formula,data,options){assert.equal(formula,'{1d6,1dm,1d6}+@ego.value');this.total=4;this.options=options;this.isFantastic=false;rolls++;}
    async evaluate(){return this;}
    async toMessage(data){const msg=await ChatMessage.create({...data,rolls:[{total:23,isFantastic:true,options:{}}]});return msg;}
  }
  globalThis.CONFIG.Dice={MarvelMultiverseRoll:FakeRoll};
  // Stub the existing native DialogV2 API used by ask(), not the controller roll.
  const previous=globalThis.foundry;
  globalThis.foundry={...previous,applications:{api:{DialogV2:{wait:async opts=>opts.buttons[0].callback(null,{form:{elements:{}}},null)}}}};
  try{
    assert.equal(await resolveLot36(m,{confirm:async()=>true,concentrate}),true);
    assert.equal(rolls,1);assert.ok(hitEffect(f.b));assert.ok(hitEffect(f.d));
    const rollCard=f.messages.find(x=>flag(x,'nativeLot36Check'));assert.ok(rollCard);assert.equal(flag(rollCard,'powerCheck'),true);
    assert.equal(flag(rollCard,'skipPowerConditions'),true);assert.equal(flag(rollCard,'powerTargetNumber'),undefined);
  }finally{globalThis.foundry=previous;}
});
test('native integration uses blue confirmation and M for both HUD modes; no legacy handler edits',()=>{
  const main=read('multiverse-d616.mjs'),hud=read('scripts/native-action-hud.mjs'),controller=read('scripts/native-priority-lot36.mjs'),tray=read('scripts/conditions-hud.js');
  assert.match(main,/if\(isLot36\(this\)\)/);assert.match(main,/registerLot36Hooks\(\)/);
  assert.match(hud,/listEmotionResistanceShortcuts\(actor\)/);assert.match(hud,/dataset\.action='emotion-resistance'/);
  assert.match(hud,/useEmotionResistanceShortcut\(actor,actionButton\.dataset\.effectId\)/);
  assert.match(hud,/img\.src=`systems\/\$\{SYSTEM_ID\}\/icons\/m\.svg`/);
  assert.match(tray,/listEmotionTrayEntries\(actor\)/);assert.match(controller,/m616-lot36 m616-gm-confirm/);
  assert.match(read('scripts/native-request-chat-rules.mjs'),/33,35,36,37,39,40\]/);assert.doesNotMatch(controller,/<textarea|type="checkbox"/);
});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function registerHooks(){
  const callbacks=new Map();registerLot36Hooks({on(name,fn){const arr=callbacks.get(name)??[];arr.push(fn);callbacks.set(name,arr);return arr.length;}});
  return (name,...args)=>{for(const fn of callbacks.get(name)??[])fn(...args);};
}
test('concentration deletion hook immediately removes exact target effects without waiting for next round',async()=>{
  const f=fixture('Control Group Emotion');game.user=f.gm;const fire=registerHooks();await settle();
  await cast(f,p=>outcome(p,23));const unrelated=status(f.b,'mmrpg.charmed'),fx=sourceEffect(f.a);
  await f.a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);fire('deleteActiveEffect',fx);await settle();await settle();
  assert.equal(hitEffect(f.b),undefined);assert.equal(hitEffect(f.d),undefined);assert.ok(f.b.effects.includes(unrelated));
});
test('world-time hook expires only new emotional immunity when macro advances 24h',async()=>{
  const f=fixture();game.user=f.gm;const fire=registerHooks();await settle();
  await cast(f);const r=await resistance(f);await resist(r,p=>outcome(p,18,true));
  const unrelated=status(f.b,'mmrpg.charmed'),im=emotionImmunity(f.b);
  game.time.worldTime+=86399;fire('updateWorldTime');await settle();assert.equal(emotionImmunity(f.b),im);
  game.time.worldTime++;fire('updateWorldTime');await settle();await settle();
  assert.equal(emotionImmunity(f.b),null);assert.equal(f.b.effects.get(im.id),undefined);assert.ok(f.b.effects.includes(unrelated));
});
test('target effect removal hook releases last concentration but not any independent power',async()=>{
  const f=fixture();game.user=f.gm;const fire=registerHooks();await settle();await cast(f);
  const unrelated=status(f.a,'mmrpg.concentration-power.unrelated',{concentrationPower:{transient:true,itemId:'unrelated'}}),fx=hitEffect(f.b);
  await f.b.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);fire('deleteActiveEffect',fx);await settle();await settle();
  assert.equal(sourceEffect(f.a),undefined);assert.ok(f.a.effects.includes(unrelated));
});
test('actual effect disabling hook removes only its own concentration and target state',async()=>{
  const f=fixture();game.user=f.gm;const fire=registerHooks();await settle();await cast(f);
  const fx=sourceEffect(f.a),unrelated=status(f.b,'mmrpg.charmed');
  fx.disabled=true;fire('updateActiveEffect',fx,{disabled:true});await settle();await settle();
  assert.equal(sourceEffect(f.a),undefined);assert.equal(hitEffect(f.b),undefined);assert.ok(f.b.effects.includes(unrelated));
});
test('Integrity still substitutes Logic defense for Ego without touching existing power rules',async()=>{
  const f=fixture();f.b.items.push({name:'Integrity',type:'trait'});f.b.system.abilities.log.defense=18;
  const m=await cast(f,p=>{assert.equal(p.plans[0].key,'log');assert.equal(p.plans[0].tn,19);return outcome(p,19);});
  assert.equal(flag(m,DONE36),'success');
});
test('default native resistance roll retains one-use tactical and Charmed Life mechanics',async()=>{
  const f=fixture();await cast(f);const r=await resistance(f);
  f.b.items.push({type:'power',name:'Charmed Life',system:{powerSet:'Luck'}});
  await f.b.setFlag(S,'nativeCharmedLife',{armed:true,combatId:f.combat.id,round:1});
  const tactical=status(f.b,'tactical',{nativeTacticalOnce:{version:1,kind:'marvelM',sourceActorUuid:f.d.uuid,sourceCombatantId:f.combat.combatants[2].id,combatId:f.combat.id,round:1,turn:0}});
  let rolls=0;
  class FakeRoll {
    constructor(formula,data,opts){assert.equal(formula,'{1d6,1dm,1d6}+@ego.value');assert.equal(opts.forceMarvelM,true);assert.equal(opts.edgeMode,1);this.total=18;this.options=opts;this.isFantastic=true;rolls++;}
    async evaluate(){return this;}
    async toMessage(data){return ChatMessage.create({...data,rolls:[this]});}
  }
  globalThis.CONFIG.Dice={MarvelMultiverseRoll:FakeRoll};
  const previous=globalThis.foundry;globalThis.foundry={...previous,applications:{api:{DialogV2:{wait:async opts=>opts.buttons[0].callback(null,{form:{elements:{}}},null)}}}};
  try {
    assert.equal(await resolveEmotionResistance(r,{confirm:async()=>true}),true);
    assert.equal(rolls,1);assert.equal(flag(f.b,'nativeCharmedLife').armed,false);assert.equal(f.b.effects.get(tactical.id),undefined);
    assert.ok(emotionImmunity(f.b));assert.equal(hitEffect(f.b),undefined);
  }finally{globalThis.foundry=previous;}
});
