import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {testDocument} from './helpers/mmc-test-dom.mjs';
import {S,flag} from '../scripts/lot32-state.mjs';
import {LINK} from '../scripts/native-priority-lot35.mjs';
import {REQ39,DONE39,STATE39,RESULT39,isLot39,requestLot39,resolveLot39,endLot39,sweepLot39,detectionPlan39,detectLot39,currentIllusionMembers39,registerLot39Hooks,CLOAK39,NETWORK39,HISTORY39,RESIST39,RESIST_DONE39,REMIND39,syncOwned39,remindLot39,listNetworkResistanceShortcuts,requestNetworkResistance,resolveNetworkResistance,useNetworkResistanceShortcut} from '../scripts/native-priority-lot39.mjs';
import {concentrationPowerEffectData,handleConcentrationOnUse} from '../scripts/concentration.js';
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
function fixture(name='Cloak'){
  const a=actor('a'),b=actor('b'),d=actor('d'),item=power(a,name);
  a.system.focus.value=60;b.system.focus.value=40;d.system.abilities.log.defense=20;
  const scene=doc({id:'s',grid:{size:100,distance:5,type:1},dimensions:{sceneRect:{x:0,y:0,width:4000,height:4000}},
    async updateEmbeddedDocuments(type,changes,opts){assert.equal(type,'Token');assert.equal(opts.d616GroupForced,true);return changes.map(x=>{const t=this.tokens.get(x._id);patch(t,x);return t;});}});
  const token=(a,x,y)=>doc({id:a.id,uuid:'Scene.s.Token.'+a.id,parent:scene,actor:a,name:a.name,x,y,width:1,height:1,elevation:0,object:{visible:true,isVisible:true}});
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
const ref=t=>({uuid:t.actor.uuid,actorId:t.actor.id,sceneId:t.parent.id,tokenId:t.id});
function makeLink(f,target=ref(f.thrown),targetName=f.b.name){
  const i=f.a.items.find(x=>x.name==='Telepathic Link')??power(f.a,'Telepathic Link');
  return status(f.a,'mmrpg.concentration-power.'+i.id,{
    concentrationPower:{transient:true,itemId:i.id,countsTowardLevel:true},
    [LINK]:{version:1,kind:'link',source:ref(f.source),target,targetName,messageId:'link-card'}});
}
const state=a=>a.effects.filter(e=>flag(e,STATE39));
const request=async(f,selection={})=>{
  game.user=f.player;
  const m=await requestLot39(f.item,{scene:f.scene,source:f.source,select:async()=>selection});
  game.user=f.gm;return m;
};
const resolve=(m,approved={},options={})=>resolveLot39(m,{confirm:async()=>approved,...options});
const cast=async(f,selection={},approved={})=>{
  const m=await request(f,selection);assert.ok(m?.id);
  assert.equal(await resolve(m,approved),true);return m;
};
const advance=(f,name)=>{
  f.combat.round++;f.bank.action=0;f.item=power(f.a,name);
};
const selection=(...xs)=>({memberIds:xs});
const names=['Cloak','Cloak Group','Fool','Grand Fool','Mirage','Grand Mirage','Telepathic Network'];
test('scope is six illusions and only supporting network, never other Telepathy or a homonym',()=>{
  for(const name of names){
    const p=powers.find(i=>i.name===name);assert.equal(isLot39(p),true);
    assert.equal(isLot39({...p,type:'trait'}),false);
    assert.equal(isLot39({...p,system:{...p.system,powerSet:'Magic'}}),false);
  }
  for(const name of ['Telepathic Link','Command','Memory Blip','Edit Memory','Control Emotion'])assert.equal(isLot39(powers.find(i=>i.name===name)),false);
});
for(const name of names.slice(0,4))test(name+' — Focus, one action and one concentration, no direct token mutation; scoped Cloak invisibility only',async()=>{
  const f=fixture(name),before=f.scene.tokens.map(t=>[t.x,t.y,t.hidden,t.alpha,t.texture]);
  const group=name==='Cloak Group'||name==='Grand Fool';
  const m=await cast(f,group?selection(f.b.id):{});
  assert.equal(f.a.system.focus.value,group?50:55);assert.equal(f.bank.action,1);
  assert.equal(state(f.a).length,1);
  assert.equal(flag(state(f.a)[0],STATE39).members.length,group?2:1);
  assert.deepEqual(m.whisper.sort(),['a','gm']);
  assert.equal(m.blind,false);assert.match(m.content,/Concentração ativa/);
  assert.equal(f.b.effects.length,name==='Cloak Group'?1:0);assert.equal(f.d.effects.length,0);
  assert.equal(f.a.effects.filter(e=>flag(e,CLOAK39)).length,name==='Cloak'||name==='Cloak Group'?1:0);
  assert.deepEqual(f.scene.tokens.map(t=>[t.x,t.y,t.hidden,t.alpha,t.texture]),before);
  assert.equal(state(f.a)[0].showIcon,0);assert.equal(state(f.a)[0].flags.autoanimations.isEnabled,false);
  assert.equal(await resolve(m),false);assert.equal(await endLot39(m),true);
  assert.equal(state(f.a).length,0);assert.equal(f.a.effects.filter(e=>flag(e,CLOAK39)).length,0);assert.equal(f.b.effects.length,0);assert.equal(f.a.system.focus.value,group?50:55);
});
test('group range uses 3D distance and applies a strict one-per-rank limit',async()=>{
  const f=fixture('Cloak Group');f.a.system.attributes.rank.value=2;
  f.target.x=1500;
  await assert.rejects(()=>request(f,selection(f.d.id)),/alcance/);
  f.target.x=1000;f.target.elevation=50;
  await assert.rejects(()=>request(f,selection(f.d.id)),/alcance/);
  await assert.rejects(()=>request(f,selection(f.b.id,f.b.id)),/Seleção/);
  f.target.elevation=0;const m=await cast(f,selection(f.b.id,f.d.id));
  assert.equal(currentIllusionMembers39(m).length,3);
  f.thrown.x=1600;assert.equal(currentIllusionMembers39(m).length,2);
  f.thrown.x=600;assert.equal(currentIllusionMembers39(m).length,3);
});
test('camouflage range and direct Logic defense; familiarity only applies to Fool variants',async()=>{
  for(const name of ['Cloak','Fool','Grand Fool']){
    const f=fixture(name);f.a.system.attributes.rank.value=3;
    const m=await cast(f,name==='Grand Fool'?selection(f.d.id):{});
    const p=detectionPlan39(m,f.b.id,f.a.id,'vig',true);
    assert.equal(p.tn,15);assert.equal(p.modifiers.length,name==='Cloak'?0:1);
    f.thrown.x=6400;assert.throws(()=>detectionPlan39(m,f.b.id,f.a.id),/alcance/);
    f.thrown.x=6300;assert.equal(detectionPlan39(m,f.b.id,f.a.id).tn,15);
  }
});
test('detection success is individual, repeated success blocked, failure leaves illusion and unrelated observers intact',async()=>{
  const f=fixture('Grand Fool'),m=await cast(f,selection(f.d.id));
  let q={observerId:f.b.id,subjectId:f.a.id,ability:'vig',familiar:true};
  assert.equal(await detectLot39(m,{choose:async()=>q,roll:async p=>({success:false,total:p.tn-1})}),true);
  assert.equal(flag(state(f.a)[0],STATE39).detected.length,0);
  assert.equal(await detectLot39(m,{choose:async()=>q,roll:async p=>({success:true,total:p.tn})}),true);
  assert.equal(flag(state(f.a)[0],STATE39).detected.length,1);
  assert.throws(()=>detectionPlan39(m,f.b.id,f.a.id),/já bem-sucedida/);
  assert.equal(detectionPlan39(m,f.b.id,f.d.id).tn,15);
  assert.deepEqual(f.messages.at(-1).whisper.sort(),['b','gm']);
  assert.equal(f.b.effects.length,0);assert.equal(f.bank.action,1);assert.equal(f.b.system.focus.value,40);
});
test('detection requires GM, cancels without altering state, and rechecks range after roll',async()=>{
  const f=fixture('Cloak'),m=await cast(f);
  const choose=async()=>({observerId:f.b.id,subjectId:f.a.id,ability:'vig'});
  game.user=f.targetUser;assert.equal(await detectLot39(m,{choose}),false);
  game.user=f.gm;assert.equal(await detectLot39(m,{choose:async()=>null}),false);
  assert.equal(await detectLot39(m,{choose,roll:async()=>{f.thrown.x=20000;return {success:true,total:20};}}),false);
  assert.equal(flag(state(f.a)[0],STATE39).detected.length,0);
});
test('Mirage requires its exact active outgoing link and no added attack roll',async()=>{
  const f=fixture('Mirage');
  await assert.rejects(()=>request(f,{dependencyId:'bad'}),/Telepathic Link/);
  const l=makeLink(f);l.disabled=true;
  await assert.rejects(()=>request(f,{dependencyId:l.id}),/Telepathic Link/);
  l.disabled=false;f.thrown.x=80000;
  const m=await cast(f,{dependencyId:l.id});assert.equal(f.a.system.focus.value,50);
  assert.equal(currentIllusionMembers39(m)[0].uuid,f.b.uuid);
  assert.equal(f.b.effects.length,0);assert.equal(f.d.effects.length,0);
  await f.a.deleteEmbeddedDocuments('ActiveEffect',[l.id]);await sweepLot39();
  assert.equal(state(f.a).length,0);assert.deepEqual(currentIllusionMembers39(m),[]);
});
test('network voluntary path requires known/dimension GM confirmation, supports remote actor without token, no distance limit',async()=>{
  const f=fixture('Telepathic Network');const remote=actor('remote');
  game.actors.push(remote);f.b.readable=true;f.thrown.x=200000;
  const m=await request(f,selection(f.b.uuid));assert.equal(f.a.system.focus.value,60);
  assert.equal(await resolve(m,selection(f.b.uuid,remote.uuid)),true);
  assert.deepEqual(currentIllusionMembers39(m).map(r=>r.uuid),[f.b.uuid,remote.uuid]);
  assert.equal(f.a.system.focus.value,55);assert.equal(f.b.effects.length,0);assert.equal(remote.effects.length,0);
});
test('network enforces unique members and limit of five other people per rank; GM can refuse',async()=>{
  const f=fixture('Telepathic Network');f.a.system.attributes.rank.value=1;
  const members=Array.from({length:6},(_,i)=>actor('r'+i));
  game.actors.push(...members);
  const m=await request(f,selection());
  assert.equal(await resolve(m,selection(...members.map(x=>x.uuid))),false);
  assert.equal(f.a.system.focus.value,60);assert.equal(f.bank.action,0);
  const m2=await request(f,selection());assert.equal(await resolve(m2,null),false);
  assert.equal(state(f.a).length,0);
});
test('Grand Mirage requires exact network, confirms complete co-located subset, dependent cleanup preserves independent powers',async()=>{
  const f=fixture('Telepathic Network');f.b.readable=true;f.d.readable=true;
  const n=await cast(f,selection(f.b.uuid,f.d.uuid),selection(f.b.uuid,f.d.uuid));
  const network=state(f.a)[0];advance(f,'Grand Mirage');
  await assert.rejects(()=>request(f,{dependencyId:'other'}),/Telepathic Network/);
  const g=await cast(f,{dependencyId:network.id},selection(f.b.uuid));
  assert.deepEqual(currentIllusionMembers39(g).map(r=>r.uuid),[f.b.uuid]);
  advance(f,'Cloak');const c=await cast(f);
  assert.equal(state(f.a).length,3);
  assert.equal(await endLot39(n),true);
  assert.equal(state(f.a).length,1);assert.equal(flag(state(f.a)[0],STATE39).kind,'cloak');
  assert.deepEqual(currentIllusionMembers39(g),[]);assert.equal(currentIllusionMembers39(c).length,1);
});
test('network and grand mirage reject arbitrary non-member, duplicate or empty group',async()=>{
  const f=fixture('Telepathic Network');f.b.readable=true;
  await cast(f,selection(f.b.uuid),selection(f.b.uuid));const n=state(f.a)[0];advance(f,'Grand Mirage');
  for(const bad of [selection(f.d.uuid),selection(f.b.uuid,f.b.uuid),selection()]){
    const m=await request(f,{dependencyId:n.id});assert.equal(await resolve(m,bad),false);
    assert.equal(f.a.system.focus.value,55);assert.equal(f.bank.action,0);
  }
});
test('concentration, action, focus, cancellation, stale turns and range checked before committing',async()=>{
  const f=fixture('Cloak Group');let m=await request(f,selection(f.b.id));
  f.thrown.x=2000;assert.equal(await resolve(m),false);assert.equal(f.a.system.focus.value,60);
  f.thrown.x=600;m=await request(f,selection(f.b.id));f.combat.round++;
  assert.equal(await resolve(m),false);assert.equal(f.bank.action,0);
  m=await request(f,selection(f.b.id));f.bank.action=1;
  assert.equal(await resolve(m),false);assert.equal(f.a.system.focus.value,60);
  f.bank.action=0;m=await request(f,selection(f.b.id));
  assert.equal(await resolve(m,{}, {concentrate:async()=>false}),false);
  assert.equal(f.a.system.focus.value,60);assert.equal(f.bank.action,0);
  f.a.system.focus.value=2;await assert.rejects(()=>request(f,selection(f.b.id)),/Focus/);
  f.a.system.focus.value=60;f.a.statuses.add('mmrpg.concentration.5');
  await assert.rejects(()=>request(f,selection(f.b.id)),/Limite/);
});
test('ownership, primary GM, source exact, and custom concentration icon isolation',async()=>{
  const f=fixture('Cloak');
  game.user=f.targetUser;await assert.rejects(()=>requestLot39(f.item,{scene:f.scene,source:f.source,select:async()=>({})}),/Selecione/);
  const m=await request(f);game.user=f.targetUser;assert.equal(await resolve(m),false);
  game.user=f.gm;assert.equal(await resolve(m),true);
  const normal=concentrationPowerEffectData(power(f.a,'Telepathic Link'),true);
  assert.equal(normal.showIcon,2);
  const own=concentrationPowerEffectData(f.item,true);
  assert.equal(own.showIcon,0);assert.equal(own.flags.autoanimations.isEnabled,false);
});
test('sweep removes disabled or missing source; no changes to other effects',async()=>{
  const f=fixture('Cloak'),m=await cast(f);const other=makeLink(f);
  state(f.a)[0].disabled=true;await sweepLot39();assert.equal(state(f.a).length,0);
  assert.ok(f.a.effects.includes(other));assert.deepEqual(currentIllusionMembers39(m),[]);
});
test('integration: item dispatch, request rules, hooks and manifest',()=>{
  const src=read('multiverse-d616.mjs');
  assert.match(src,/if\(isLot39\(this\)\).*requestLot39/);
  assert.match(src,/registerLot39Hooks\(\)/);
  assert.match(read('scripts/native-request-chat-rules.mjs'),/35,36,37,39,40\]/);
  assert.equal(JSON.parse(read('system.json')).version,'0.3.18');
});
test('real detection adapter uses the native private dice message, normal TN and familiar Edge',async()=>{
  const f=fixture('Fool'),m=await cast(f);
  let rolled;
  CONFIG.Dice={MarvelMultiverseRoll:class {
    constructor(formula,data,options){rolled={formula,data,options};this.total=15;this.options=options;}
    async evaluate(){return this;}
    async toMessage(data,options){assert.equal(options.create,false);return {...data,rolls:[this]};}
  }};
  foundry.applications={api:{DialogV2:{wait:async opts=>opts.buttons[0].callback(null,{form:{elements:{}}})}}};
  const q={observerId:f.b.id,subjectId:f.a.id,ability:'vig',familiar:true};
  assert.equal(await detectLot39(m,{choose:async()=>q}),true);
  assert.equal(rolled.formula,'{1d6,1dm,1d6}+@vig.value');
  const dice=f.messages.find(x=>flag(x,'nativeLot39Detection'));
  assert.ok(dice);assert.deepEqual(dice.whisper.sort(),['b','gm']);
  assert.equal(dice.blind,false);assert.equal(flag(dice,'powerTargetNumber'),15);
  assert.equal(flag(dice,'skipPowerConditions'),true);assert.deepEqual(flag(dice,'targets'),[]);
  assert.equal(flag(dice,'conditionEdges').net,1);
  assert.equal(flag(state(f.a)[0],STATE39).detected.length,1);
});
test('chat buttons are restricted to the active GM; dependency deletion hook retires Mirage',async()=>{
  const f=fixture('Mirage'),l=makeLink(f),m=await cast(f,{dependencyId:l.id});
  const callbacks=new Map();registerLot39Hooks({on:(event,fn)=>callbacks.set(event,fn)});
  const btns=[];globalThis.document={createElement:()=>({addEventListener(){}})};
  const html={querySelector:s=>s==='.message-content'?{querySelector:()=>null,append:b=>btns.push(b)}:null};
  game.user=f.player;callbacks.get('renderChatMessageHTML')(m,html);assert.equal(btns.length,0);
  game.user=f.gm;callbacks.get('renderChatMessageHTML')(m,html);
  assert.deepEqual(btns.map(b=>b.textContent),['Ver participantes (Mestre)','Encerrar efeito (Mestre)']);
  assert.ok(btns.every(b=>b.className.includes('m616-gm-confirm')));
  await f.a.deleteEmbeddedDocuments('ActiveEffect',[l.id]);
  callbacks.get('deleteActiveEffect')(l);
  await new Promise(r=>setImmediate(r));
  assert.equal(state(f.a).length,0);
});
test('concurrent requests cannot double spend; exact link lost during approval cancels without cost',async()=>{
  const f=fixture('Mirage'),l=makeLink(f),m=await request(f,{dependencyId:l.id});
  assert.equal(await resolve(m,{}, {confirm:async()=>{await f.a.deleteEmbeddedDocuments('ActiveEffect',[l.id]);return {};}}),false);
  assert.equal(f.a.system.focus.value,60);assert.equal(f.bank.action,0);
  const l2=makeLink(f),m2=await request(f,{dependencyId:l2.id});
  const results=await Promise.all([resolve(m2),resolve(m2)]);
  assert.deepEqual(results,[true,false]);assert.equal(f.a.system.focus.value,50);assert.equal(f.bank.action,1);
});

const mark=(a,k)=>a.effects.filter(e=>flag(e,k));
function targetTurn(f,n=1){f.combat.turn=n;f.combat.combatant=f.combat.combatants[n];f.bank.targetAction=0;}
function sourceTurn(f){f.combat.turn=0;f.combat.combatant=f.combat.combatants[0];f.combat.round++;f.bank.action=0;}
async function forcedNetwork(f,others=[f.b.uuid],willing=[],roll=async()=>({success:true,fantastic:false,total:17})){
  f.b.readable=true;f.d.readable=true;
  const memberIds=[...others,...willing];
  const m=await request(f,selection(...memberIds));
  assert.equal(await resolve(m,{memberIds,forcedIds:others},{roll}),true);
  return m;
}
test('Cloak Group uses configured native Invisible status, updates range, and never strips independently owned Invisible effects',async()=>{
  const f=fixture('Cloak Group');
  CONFIG.specialStatusEffects={INVISIBLE:'native-invisible'};
  const other=status(f.b,'native-invisible',{externalPower:true});
  const m=await cast(f,selection(f.b.id));
  assert.deepEqual(mark(f.a,CLOAK39)[0].statuses,['native-invisible']);
  assert.deepEqual(mark(f.b,CLOAK39)[0].statuses,['native-invisible']);
  assert.equal(mark(f.b,CLOAK39)[0].flags.core.statusId,'native-invisible');
  await Promise.all([syncOwned39(),syncOwned39()]);
  assert.equal(mark(f.b,CLOAK39).length,1);
  f.thrown.x=1600;await syncOwned39();assert.equal(mark(f.b,CLOAK39).length,0);assert.ok(f.b.effects.includes(other));
  f.thrown.x=600;await syncOwned39();assert.equal(mark(f.b,CLOAK39).length,1);
  assert.equal(await endLot39(m),true);assert.equal(mark(f.a,CLOAK39).length,0);assert.equal(mark(f.b,CLOAK39).length,0);assert.ok(f.b.effects.includes(other));
});
test('Cloak and Cloak Group coexist on source; only exact source-owned marker removed',async()=>{
  const f=fixture('Cloak'),single=await cast(f);advance(f,'Cloak Group');const group=await cast(f,selection(f.b.id));
  assert.equal(mark(f.a,CLOAK39).length,2);assert.equal(mark(f.b,CLOAK39).length,1);
  assert.equal(await endLot39(single),true);assert.equal(mark(f.a,CLOAK39).length,1);assert.equal(mark(f.b,CLOAK39).length,1);
  assert.equal(await endLot39(group),true);assert.equal(mark(f.a,CLOAK39).length,0);assert.equal(mark(f.b,CLOAK39).length,0);
});
test('movement hook synchronizes Cloak Group range, deletion cleans only Cloak-owned marker',async()=>{
  const f=fixture('Cloak Group');await cast(f,selection(f.b.id));
  const callbacks=new Map();registerLot39Hooks({on:(event,fn)=>callbacks.set(event,fn)});
  await syncOwned39();f.thrown.x=2000;callbacks.get('updateToken')(f.thrown,{x:2000});
  await syncOwned39();assert.equal(mark(f.b,CLOAK39).length,0);
  f.thrown.x=500;callbacks.get('updateToken')(f.thrown,{x:500});await syncOwned39();assert.equal(mark(f.b,CLOAK39).length,1);
  const fx=state(f.a)[0];await f.a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);callbacks.get('deleteActiveEffect')(fx);
  await new Promise(r=>setImmediate(r));await syncOwned39();assert.equal(mark(f.b,CLOAK39).length,0);
});
test('offline/GM-controlled turns get private live reminder once per power; online owners do not',async()=>{
  const f=fixture('Cloak');f.combat.id='remind-'+(++n);f.player.active=true;f.targetUser.active=true;
  const m=await cast(f);
  assert.deepEqual(await remindLot39(f.combat),[]); // caster player online
  targetTurn(f);assert.deepEqual(await remindLot39(f.combat),[]); // observer player online
  f.targetUser.active=false;
  const [r]=await remindLot39(f.combat);assert.ok(r);
  assert.deepEqual(r.whisper,['gm']);assert.equal(flag(r,REMIND39).messageId,m.id);assert.equal(flag(r,REQ39),undefined);
  assert.equal(flag(r,REMIND39).target.uuid,f.b.uuid);assert.equal(await resolve(r),false);
  assert.deepEqual(await remindLot39(f.combat),[]);
  assert.equal(f.a.system.focus.value,55);assert.equal(f.bank.action,1);
  targetTurn(f,2);assert.equal((await remindLot39(f.combat)).length,1); // NPC with no player owner
  f.combat.round++;assert.equal((await remindLot39(f.combat)).length,1);
  f.target.x=20000;f.combat.round++;assert.equal((await remindLot39(f.combat)).length,0);
});
test('reminder buttons act on original live concentration even after original card deleted; never repeat approval',async()=>{
  const f=fixture('Fool');f.combat.id='remind-'+(++n);const m=await cast(f);targetTurn(f);
  const [r]=await remindLot39(f.combat);
  const idx=f.messages.findIndex(e=>e.id===m.id);f.messages.splice(idx,1);
  const callbacks=new Map();registerLot39Hooks({on:(event,fn)=>callbacks.set(event,fn)});
  const btns=[];globalThis.document={createElement:()=>({addEventListener(){}})};
  const html={querySelector:s=>s==='.message-content'?{querySelector:()=>null,append:b=>btns.push(b)}:null};
  callbacks.get('renderChatMessageHTML')(r,html);
  assert.deepEqual(btns.map(b=>b.textContent),['Ver participantes (Mestre)','Testar detecção (Mestre)','Encerrar efeito (Mestre)']);
  assert.equal(await detectLot39(r,{choose:async(s,p,preferred)=>{assert.equal(preferred,f.b.id);return {observerId:f.b.id,subjectId:f.a.id,ability:'vig'};},roll:async()=>({success:true,total:15})}),true);
  assert.equal(await endLot39(r),true);assert.equal(state(f.a).length,0);assert.equal(f.a.system.focus.value,55);
  f.combat.round++;assert.deepEqual(await remindLot39(f.combat),[]);
});
test('network: voluntary and forced members, independent Logic vs Vigilance roll, TN equals confirmed final roll and M only for forced',async()=>{
  const f=fixture('Telepathic Network');
  const m=await forcedNetwork(f,[f.b.uuid],[f.d.uuid],async p=>{assert.equal(p.target,f.b);assert.equal(p.tn,14);return {success:true,fantastic:false,total:19};});
  assert.equal(f.a.system.focus.value,55);assert.equal(f.bank.action,1);assert.equal(mark(f.b,NETWORK39).length,1);assert.equal(mark(f.d,NETWORK39).length,0);
  const d=flag(mark(f.b,NETWORK39)[0],NETWORK39);assert.equal(d.tn,19);assert.equal(d.sourceEffectId,state(f.a)[0].id);assert.equal(mark(f.b,NETWORK39)[0].showIcon,0);
  targetTurn(f);game.user=f.targetUser;
  assert.equal(listNetworkResistanceShortcuts(f.b)[0].tn,19);
  assert.equal(listNetworkResistanceShortcuts(f.b)[0].reason,null);
  game.user=f.observer;assert.deepEqual(listNetworkResistanceShortcuts(f.b),[]);
  game.user=f.gm;assert.equal(currentIllusionMembers39(m).length,2);
});
test('network M reserves one Standard action, success removes just that member and dependent Mirage coverage, preserves other participants',async()=>{
  const f=fixture('Telepathic Network'),m=await forcedNetwork(f,[f.b.uuid],[f.d.uuid]);
  const net=state(f.a)[0];advance(f,'Grand Mirage');const g=await cast(f,{dependencyId:net.id},selection(f.b.uuid));
  targetTurn(f);game.user=f.targetUser;const e=mark(f.b,NETWORK39)[0];
  const req=await requestNetworkResistance(f.b,e.id);assert.ok(flag(req,RESIST39));assert.deepEqual(req.whisper.sort(),['b','gm']);
  assert.match(listNetworkResistanceShortcuts(f.b)[0].reason,/aguardando/);
  game.user=f.gm;
  assert.equal(await resolveNetworkResistance(req,{confirm:async()=>true,roll:async p=>{assert.equal(p.a,f.b);assert.equal(p.tn,17);return {success:true,total:17};}}),true);
  assert.equal(flag(req,RESIST_DONE39),'success');assert.equal(f.bank.targetAction,1);assert.equal(f.b.system.focus.value,40);
  assert.equal(mark(f.b,NETWORK39).length,0);assert.deepEqual(currentIllusionMembers39(m).map(r=>r.uuid),[f.d.uuid]);
  assert.deepEqual(currentIllusionMembers39(g),[]);assert.equal(state(f.a).length,1);
  assert.equal(await resolveNetworkResistance(req),false);
});
test('network failure consumes target action, cancellation refunds it, last successful resistance ends the network',async()=>{
  const f=fixture('Telepathic Network');await forcedNetwork(f);targetTurn(f);
  const e=mark(f.b,NETWORK39)[0];
  let req=await useNetworkResistanceShortcut(f.b,e.id,{confirm:async()=>true,roll:async()=>({success:false,total:10})});
  assert.equal(flag(req,RESIST_DONE39),'failed');assert.equal(f.bank.targetAction,1);assert.equal(state(f.a).length,1);
  f.combat.round++;f.bank.targetAction=0;
  req=await useNetworkResistanceShortcut(f.b,e.id,{confirm:async()=>true,roll:async()=>null});
  assert.equal(flag(req,RESIST_DONE39),'canceled');assert.equal(f.bank.targetAction,0);assert.equal(mark(f.b,NETWORK39).length,1);
  req=await useNetworkResistanceShortcut(f.b,e.id,{confirm:async()=>true,roll:async()=>({success:true,total:18})});
  assert.equal(flag(req,RESIST_DONE39),'success');assert.equal(state(f.a).length,0);assert.equal(mark(f.b,NETWORK39).length,0);
});
test('network Fantastic protects only that member until new day; other members remain eligible',async()=>{
  const f=fixture('Telepathic Network');await forcedNetwork(f,[f.b.uuid,f.d.uuid],[],async p=>({success:true,fantastic:p.target===f.b,total:19}));
  targetTurn(f);assert.match(listNetworkResistanceShortcuts(f.b)[0].reason,/Fantástico/);
  await assert.rejects(()=>requestNetworkResistance(f.b,mark(f.b,NETWORK39)[0].id),/Fantástico/);
  targetTurn(f,2);assert.equal(listNetworkResistanceShortcuts(f.d)[0].reason,null);
  game.time.worldTime+=86400;targetTurn(f);assert.equal(listNetworkResistanceShortcuts(f.b)[0].reason,null);
});
test('network forced cast failure excludes only failed target and blocks same-day retry; next day works',async()=>{
  const f=fixture('Telepathic Network');const m=await forcedNetwork(f,[f.b.uuid],[f.d.uuid],async()=>({success:false,fantastic:false,total:11}));
  assert.deepEqual(currentIllusionMembers39(m).map(r=>r.uuid),[f.d.uuid]);assert.equal(mark(f.b,NETWORK39).length,0);
  assert.equal(flag(f.a,HISTORY39)[0].mode,'blocked');assert.equal(f.a.system.focus.value,55);
  await endLot39(m);sourceTurn(f);const blocked=await request(f,selection(f.b.uuid));
  assert.equal(await resolve(blocked,{memberIds:[f.b.uuid],forcedIds:[f.b.uuid]}),false);assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,55);
  game.time.worldTime+=86400;const later=await forcedNetwork(f);assert.equal(flag(later,DONE39),'success');assert.equal(f.a.system.focus.value,50);
});
test('all forced failures spend cast action and Focus but create no concentration; invalid forced subset and canceled roll spend nothing',async()=>{
  const f=fixture('Telepathic Network');f.b.readable=true;f.d.readable=true;
  let m=await request(f,selection(f.b.uuid));
  assert.equal(await resolve(m,{memberIds:[f.b.uuid],forcedIds:[f.d.uuid]}),false);assert.equal(f.bank.action,0);
  m=await request(f,selection(f.b.uuid));
  assert.equal(await resolve(m,{memberIds:[f.b.uuid],forcedIds:[f.b.uuid]},{roll:async()=>null}),false);assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,60);
  m=await forcedNetwork(f,[f.b.uuid],[],async()=>({success:false,fantastic:false,total:10}));
  assert.equal(flag(m,DONE39),'failed');assert.equal(f.bank.action,1);assert.equal(f.a.system.focus.value,55);assert.equal(state(f.a).length,0);
});
test('resistance reminder uses actual network and shows target button; player-owned online turn skipped',async()=>{
  const f=fixture('Telepathic Network');f.combat.id='remind-'+(++n);const m=await forcedNetwork(f,[f.b.uuid],[f.d.uuid]);
  targetTurn(f);f.targetUser.active=true;assert.deepEqual(await remindLot39(f.combat),[]);
  f.targetUser.active=false;const [r]=await remindLot39(f.combat);assert.ok(r);
  const cb=new Map();registerLot39Hooks({on:(event,fn)=>cb.set(event,fn)});
  const btns=[];globalThis.document={createElement:()=>({addEventListener(){}})};
  cb.get('renderChatMessageHTML')(r,{querySelector:s=>s==='.message-content'?{querySelector:()=>null,append:b=>btns.push(b)}:null});
  assert.ok(btns.some(b=>b.textContent==='Resistir: b (Mestre)'));
  await endLot39(m);assert.equal(mark(f.b,NETWORK39).length,0);
});
test('HUD includes M resistance with regular action handler, no chat-dependent lookup of source actor by player',()=>{
  const hud=read('scripts/native-action-hud.mjs');
  assert.match(hud,/listNetworkResistanceShortcuts\(actor\)/);assert.match(hud,/network-resistance/);
  assert.match(hud,/Resistir: Telepathic Network/);assert.match(hud,/useNetworkResistanceShortcut\(actor,actionButton.dataset.effectId\)/);
});

function dialog39(fn){
  foundry.applications={api:{DialogV2:{wait:async opts=>opts.buttons[0].callback(null,{form:{elements:fn(opts)}})}}};
}
const options39=(...values)=>({selectedOptions:values.map(value=>({value}))});
test('network player dialog lists only visible current-scene tokens, never readable world actors or other scenes',async()=>{
  const f=fixture('Telepathic Network');
  const remote=actor('SECRET_WORLD_ACTOR');remote.readable=true;game.actors.push(remote);
  const elsewhere=actor('SECRET_OTHER_SCENE');elsewhere.readable=true;game.actors.push(elsewhere);
  const another=doc({id:'other',tokens:collect([])});another.tokens.push(doc({id:'remote-token',name:'SECRET_OTHER_SCENE',actor:elsewhere,parent:another,object:{visible:true,isVisible:true}}));game.scenes.push(another);
  f.target.hidden=true;f.d.readable=true;f.target.name='SECRET_HIDDEN';
  const shadow=actor('SECRET_OUT_OF_SIGHT');shadow.readable=true;game.actors.push(shadow);
  f.scene.tokens.push(doc({id:'shadow',name:shadow.name,actor:shadow,parent:f.scene,object:{visible:true,isVisible:false}}));
  const unrendered=actor('SECRET_NOT_RENDERED');unrendered.readable=true;game.actors.push(unrendered);
  f.scene.tokens.push(doc({id:'not-rendered',name:unrendered.name,actor:unrendered,parent:f.scene}));
  f.thrown.name='VISIBLE_TOKEN_ALIAS';f.b.name='SECRET_REAL_NAME';
  dialog39(opts=>{
    assert.match(opts.content,/VISIBLE_TOKEN_ALIAS/);
    assert.doesNotMatch(opts.content,/SECRET_|remoteWilling|remoteForced/);
    assert.equal((opts.content.match(/<option /g)??[]).length,1);
    return {members:options39(f.b.uuid)};
  });
  const m=await requestLot39(f.item,{scene:f.scene,source:f.source});
  assert.match(m.content,/VISIBLE_TOKEN_ALIAS/);assert.doesNotMatch(m.content,/SECRET_/);
  assert.deepEqual(flag(m,REQ39).memberIds,[f.b.uuid]);
  for(const invalid of [remote.uuid,elsewhere.uuid,f.d.uuid,shadow.uuid,unrendered.uuid]){
    await assert.rejects(()=>requestLot39(f.item,{scene:f.scene,source:f.source,select:async()=>selection(invalid)}),/indisponível|alcance/);
  }
});
test('network GM initial and approval selectors also exclude entire world; remote typed privately preserves voluntary and forced network',async()=>{
  const f=fixture('Telepathic Network'),remote=actor('REMOTE_WILLING_EXACT'),forced=actor('REMOTE_FORCED_EXACT'),unrelated=actor('UNRELATED_WORLD_ACTOR');
  game.actors.push(remote,forced,unrelated);f.target.hidden=true;game.user=f.gm;
  dialog39(opts=>{
    assert.doesNotMatch(opts.content,/REMOTE_WILLING_EXACT|REMOTE_FORCED_EXACT|UNRELATED_WORLD_ACTOR/);
    assert.equal((opts.content.match(/<option /g)??[]).length,2); // GM can see hidden token on the casting scene.
    return {members:options39(f.b.uuid)};
  });
  const m=await requestLot39(f.item,{scene:f.scene,source:f.source});
  dialog39(opts=>{
    assert.doesNotMatch(opts.content,/REMOTE_WILLING_EXACT|REMOTE_FORCED_EXACT|UNRELATED_WORLD_ACTOR/);
    assert.equal((opts.content.match(/<option /g)??[]).length,4); // same two scene tokens in both selectors.
    assert.match(opts.content,/Contatos remotos \(opcional, somente Mestre\)/);
    return {members:options39(f.b.uuid),forced:options39(),remoteWilling:{value:'REMOTE_WILLING_EXACT'},remoteForced:{value:forced.uuid}};
  });
  assert.equal(await resolveLot39(m,{roll:async p=>{assert.equal(p.target,forced);return {success:true,fantastic:false,total:17};}}),true);
  assert.deepEqual(currentIllusionMembers39(m).map(x=>x.uuid),[f.b.uuid,remote.uuid,forced.uuid]);
  assert.equal(mark(forced,NETWORK39).length,1);assert.equal(mark(remote,NETWORK39).length,0);
  assert.equal(f.a.system.focus.value,55);assert.equal(f.bank.action,1);
});
test('network forged off-scene request is rejected again by GM, while ambiguous remote name spends nothing',async()=>{
  const f=fixture('Telepathic Network'),remote=actor('remote1'),other=actor('remote2');remote.name=other.name='Same remote';remote.readable=true;game.actors.push(remote,other);
  const m=await request(f,selection(f.b.uuid));const r=flag(m,REQ39);await m.setFlag(S,REQ39,{...r,memberIds:[remote.uuid]});
  assert.equal(await resolve(m,selection(remote.uuid)),false);assert.equal(f.a.system.focus.value,60);assert.equal(f.bank.action,0);
  const second=await request(f,selection(f.b.uuid));
  dialog39(()=>({members:options39(f.b.uuid),forced:options39(),remoteWilling:{value:'Same remote'},remoteForced:{value:''}}));
  assert.equal(await resolveLot39(second),false);assert.equal(f.a.system.focus.value,60);assert.equal(f.bank.action,0);
});

// v0.3.2: route real rendered child clicks through the HUD, including a refused
// request and the GM's confirmation. Previously the test only searched strings.
function interactiveElement(tag='div'){
  const el=testDocument.createElement(tag);
  const names=()=>el.className.split(/\s+/).filter(Boolean);
  el.classList={contains:c=>names().includes(c),add:c=>{el.className=[...names(),c].join(' ');},
    remove:c=>{el.className=names().filter(x=>x!==c).join(' ');},
    toggle(c,yes){if(yes)this.add(c);else this.remove(c);}};
  el.closest=selectors=>{for(let e=el;e;e=e.parent)if(selectors.split(',').some(s=>e.matches(s.trim())))return e;return null;};
  el.style.setProperty=(k,v)=>el.style[k]=v;
  el.removeAttribute=k=>delete el.attrs[k];
  return el;
}
for(const persistent of [false,true])test('v0.3.2 / Telepathic Network / 6xMTrUYWuhTRP3Jq: M real no HUD '+(persistent?'persistente':'clássico'),async()=>{
  const f=fixture('Telepathic Network'),m=await forcedNetwork(f,[f.b.uuid],[f.d.uuid]);
  targetTurn(f);
  game.user=f.targetUser;
  game.settings={get:(_s,k)=>k==='nativeActionHudPersistent'?persistent:undefined};
  game.i18n={lang:'pt-BR',localize:k=>k};
  canvas.tokens={controlled:[{document:f.thrown,actor:f.b}]};
  globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{OWNER:3}};
  globalThis.window={innerWidth:1500,innerHeight:900,addEventListener(){}};
  globalThis.document={createElement:interactiveElement};
  ui.notifications.error=assert.fail;
  const {NativeActionHud}=await import('../scripts/native-action-hud.mjs');
  const hud=new NativeActionHud();
  hud.scheduleRender=()=>{}; // no browser repaint in the DOM simulation
  const render=()=>{
    const body=interactiveElement();
    hud.renderPowers(body,f.b);
    if(persistent)hud.decoratePersistentHotbar(body);
    const btn=body.children.find(e=>e.dataset.action==='network-resistance');
    assert.ok(btn&&!btn.disabled);
    return btn;
  };
  let btn=render();
  const count=()=>f.messages.filter(x=>flag(x,RESIST39)).length;
  const n0=count();
  await hud.onClick({target:btn.querySelector('img')});
  assert.equal(count(),n0+1);
  assert.equal(btn.disabled,true);
  await hud.onClick({target:btn.querySelector('span')});
  assert.equal(count(),n0+1,'nenhuma solicitação duplicada');
  const canceled=f.messages.findLast(x=>flag(x,RESIST39));
  assert.deepEqual(canceled.whisper.sort(),['b','gm']);
  game.user=f.gm;
  assert.equal(await resolveNetworkResistance(canceled,{confirm:async()=>false}),false);
  assert.equal(f.bank.targetAction,0);
  game.user=f.targetUser;btn=render();
  await hud.onClick({target:btn.querySelector('span')});
  assert.equal(count(),n0+2);
  const accepted=f.messages.findLast(x=>flag(x,RESIST39));
  game.user=f.gm;
  assert.equal(await resolveNetworkResistance(accepted,{confirm:async()=>true,roll:async()=>({success:true,total:17})}),true);
  assert.equal(f.bank.targetAction,1);
  assert.equal(mark(f.b,NETWORK39).length,0);
  assert.deepEqual(currentIllusionMembers39(m).map(r=>r.uuid),[f.d.uuid]);
});
