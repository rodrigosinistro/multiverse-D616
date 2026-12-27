import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {S,flag} from '../scripts/lot32-state.mjs';
import {LINK,requestLot35,resolveLot35,endLot35,DONE35} from '../scripts/native-priority-lot35.mjs';
import {REQ37,DONE37,RESULT37,MEMORY37,REC37,REC_DONE37,isLot37,requestLot37,resolveLot37,listMemoryRecoveryShortcuts,releaseMemoryRecovery,requestMemoryRecovery,resolveMemoryRecovery,useMemoryRecoveryShortcut,recoveryModifiers,registerLot37Hooks} from '../scripts/native-priority-lot37.mjs';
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
function fixture(name='Memory Blip'){
  const a=actor('a'),b=actor('b'),d=actor('d'),item=power(a,name);
  a.system.focus.value=60;b.system.focus.value=40;d.system.abilities.log.defense=20;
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
const ref=t=>({uuid:t.actor.uuid,actorId:t.actor.id,sceneId:t.parent.id,tokenId:t.id});
function makeLink(f,target=ref(f.thrown),targetName=f.b.name){
  const i=f.a.items.find(x=>x.name==='Telepathic Link')??power(f.a,'Telepathic Link');
  return status(f.a,'mmrpg.concentration-power.'+i.id,{
    concentrationPower:{transient:true,itemId:i.id,countsTowardLevel:true},
    [LINK]:{version:1,kind:'link',source:ref(f.source),target,targetName,messageId:'link-card'}});
}
const mems=a=>a.effects.filter(e=>flag(e,MEMORY37));
const outcome=(tn,total=tn+1,fantastic=false)=>({total,success:total>=tn,fantastic});
const rollSuccess=async p=>outcome(p.tn);
async function request(f,{select=async()=>true}={}){
  game.user=f.player;const m=await requestLot37(f.item,{scene:f.scene,source:f.source,select});
  game.user=f.gm;return m;
}
const resolve=(m,roll=rollSuccess,options={})=>resolveLot37(m,{confirm:async(c,p)=>({tn:p.minimum}),roll,...options});
async function cast(f,{roll=rollSuccess,confirm,link=true}={}){
  if(link&&!f.a.effects.some(e=>flag(e,LINK)))makeLink(f);
  const m=await request(f);assert.ok(m?.id);
  assert.equal(await resolve(m,roll,confirm?{confirm}:{}),true);return m;
}
async function recoverRequest(f,fx=mems(f.b)[0],{release=true,asGM=false}={}){
  game.user=f.gm;
  if(release&&!flag(fx,MEMORY37).recoveryAllowed)assert.equal(await releaseMemoryRecovery(f.b,fx.id),true);
  game.user=asGM?f.gm:f.targetUser;const m=await requestMemoryRecovery(f.b,fx.id);game.user=f.gm;return m;
}
const recover=(m,roll=rollSuccess,options={})=>resolveMemoryRecovery(m,{confirm:async()=>({tn:17}),roll,...options});
const advance=f=>{f.combat.round++;f.combat.turn=0;f.combat.combatant=f.combat.combatants[0];f.bank.action=0;};
test('exact official identity — two Telepathy powers only',()=>{
  for(const name of ['Memory Blip','Edit Memory']){
    const p=powers.find(i=>i.name===name);assert.equal(isLot37(p),true);
    assert.equal(isLot37({...p,system:{...p.system,powerSet:'Magic'}}),false);
  }
  for(const name of ['Telepathic Link','Command','Orders','Domination','Sway Emotion','Control Emotion','Control Group Emotion'])
    assert.equal(isLot37(powers.find(i=>i.name===name)),false);
});
test('requires active outgoing link, never retargets from current marked tokens',async()=>{
  const f=fixture();await assert.rejects(()=>request(f),/Telepathic Link/);
  const l=makeLink(f);l.disabled=true;await assert.rejects(()=>request(f),/Telepathic Link/);
  l.disabled=false;game.user=f.player;game.user.targets=new Set([{document:f.target,actor:f.d}]);
  const m=await request(f);assert.equal(flag(m,REQ37).target.uuid,f.b.uuid);
  assert.equal(await resolve(m,p=>{assert.equal(p.target,f.b);return outcome(p.tn);}),true);
  assert.equal(mems(f.b).length,1);assert.equal(mems(f.d).length,0);
});
test('Memory Blip costs one action and 5 Focus; successful record permanent and unmarked',async()=>{
  const f=fixture(),m=await cast(f,{roll:p=>{assert.equal(p.tn,16);assert.equal(p.a,f.a);return outcome(p.tn);}});
  assert.equal(f.bank.action,1);assert.equal(f.a.system.focus.value,55);assert.equal(f.b.system.focus.value,40);assert.equal(f.b.system.health.value,80);
  assert.equal(f.a.effects.length,1);const fx=mems(f.b)[0],d=flag(fx,MEMORY37);
  assert.equal(d.kind,'blip');assert.equal(d.source.uuid,f.a.uuid);assert.equal(d.target.uuid,f.b.uuid);
  assert.equal(d.fantastic,false);assert.equal(d.recoveryAllowed,false);assert.equal(fx.showIcon,0);assert.deepEqual(fx.statuses,[]);assert.deepEqual(fx.duration,{});
  assert.match(m.content,/Memória esquecida/);assert.match(m.content,/Descrição/);assert.equal(flag(m,DONE37),'success');
  assert.equal(flag(m,RESULT37).effectId,fx.id);
  assert.equal(await resolve(m),false);
});
test('Memory Blip tie fails; Fantastic failure does not leave a memory record',async()=>{
  const f=fixture(),m=await cast(f,{roll:p=>outcome(p.tn,15,true)});
  assert.equal(flag(m,DONE37),'failed');assert.equal(f.a.system.focus.value,55);assert.equal(f.bank.action,1);
  assert.equal(mems(f.b).length,0);assert.equal(f.a.effects.length,1);
});
test('Edit Memory uses GM complexity increase and 15 Focus; no other new concentration',async()=>{
  const f=fixture('Edit Memory');
  const m=await cast(f,{confirm:async(c,p)=>{assert.equal(p.minimum,16);return {tn:22};},roll:p=>{assert.equal(p.tn,22);return outcome(p.tn,23,true);}});
  assert.equal(f.a.system.focus.value,45);assert.equal(f.bank.action,1);assert.equal(f.a.effects.length,1);
  assert.equal(flag(mems(f.b)[0],MEMORY37).castingTN,22);assert.equal(flag(mems(f.b)[0],MEMORY37).fantastic,true);
  assert.match(m.content,/Memória alterada/);assert.match(m.content,/Trouble/);
});
test('invalid TNs cannot override Memory Blip defense or lower Edit Memory defense floor',async()=>{
  for(const name of ['Memory Blip','Edit Memory']){
    const f=fixture(name);makeLink(f);const m=await request(f);
    assert.equal(await resolve(m,()=>{throw Error('no roll');},{confirm:async()=>({tn:name==='Memory Blip'?17:15})}),false);
    assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,60);assert.equal(mems(f.b).length,0);
  }
});
test('Wisdom defense substitution respected for Logic vs Logic',async()=>{
  const f=fixture();f.b.items.push({type:'trait',name:'Wisdom'});f.b.system.abilities.ego.defense=18;
  await cast(f,{roll:p=>{assert.equal(p.tn,19);return outcome(p.tn);}});
});
test('remote world Actor can be linked and altered without a token in scene or accessible target defense for requester',async()=>{
  const f=fixture();makeLink(f,{uuid:f.b.uuid,actorId:f.b.id});
  f.scene.tokens.splice(f.scene.tokens.indexOf(f.thrown),1);
  const abilities=f.b.system.abilities;delete f.b.system.abilities;const m=await request(f);f.b.system.abilities=abilities;
  assert.equal(await resolve(m),true);assert.equal(mems(f.b).length,1);
  const r=await recoverRequest(f);assert.equal(r.speaker.actor,f.b.id);assert.equal(r.speaker.token,undefined);
  assert.equal(await recover(r),true);
});
test('actual v0.2.284 Telepathic Link flags interoperate; ending link does not end memory',async()=>{
  const f=fixture(),link=power(f.a,'Telepathic Link');
  game.user=f.player;
  const m=await requestLot35(link,{scene:f.scene,source:f.source,select:async()=>({targetId:f.b.id})});
  game.user=f.gm;
  assert.equal(await resolveLot35(m,{confirm:async()=>({mode:'willing'})}),true);
  assert.equal(flag(m,DONE35),'success');advance(f);
  const memory=await cast(f,{link:false});assert.equal(flag(memory,DONE37),'success');
  assert.equal(await endLot35(m),true);assert.equal(mems(f.b).length,1);
  game.time.worldTime+=86400;game.combat=null;
  assert.equal(listMemoryRecoveryShortcuts(f.b,f.gm).length,1);
});
test('permanent memory survives removal of link, caster, chat and combat, recovery still identifies caster on Fantastic',async()=>{
  const f=fixture();await cast(f);const fx=mems(f.b)[0];
  f.a.effects.splice(0);game.actors.splice(game.actors.indexOf(f.a),1);f.scene.tokens.splice(f.scene.tokens.indexOf(f.source),1);
  game.messages.splice(0);game.combat=null;game.time.worldTime+=86400*90;
  const r=await recoverRequest(f,fx);assert.equal(await recover(r,p=>outcome(p.tn,p.tn+1,true)),true);
  assert.match(r.content,/a memória original foi recuperada/i);assert.match(r.content,/quem fez isso — a\./);assert.equal(mems(f.b).length,0);
});
test('cast and recovery whispers have separate audiences; no source shown to ordinary target in authorization',async()=>{
  const f=fixture(),m=await cast(f);
  assert.deepEqual([...m.whisper].sort(),['a','gm']);
  const fx=mems(f.b)[0];assert.deepEqual(listMemoryRecoveryShortcuts(f.b,f.targetUser),[]);
  game.user=f.gm;assert.equal(await releaseMemoryRecovery(f.b,fx.id),true);
  const notice=f.messages.at(-1);assert.deepEqual([...notice.whisper].sort(),['b','gm']);assert.doesNotMatch(notice.content,/Memory Blip|Edit Memory|Telepathic Link/);
  const [entry]=listMemoryRecoveryShortcuts(f.b,f.targetUser);
  assert.equal(entry.name,'Questionar memória');assert.equal(entry.detail,undefined);
  const r=await recoverRequest(f,fx,{release:false});assert.deepEqual([...r.whisper].sort(),['b','gm']);
  assert.equal(await recover(r),true);assert.doesNotMatch(r.content,/quem fez isso|Memory Blip|Edit Memory/);
});
test('M shortcut only visible to target owner after release; GM sees and can release from HUD without chat',async()=>{
  const f=fixture();await cast(f);const fx=mems(f.b)[0];game.messages.splice(0);
  assert.equal(listMemoryRecoveryShortcuts(f.b,f.observer).length,0);
  assert.equal(listMemoryRecoveryShortcuts(f.b,f.targetUser).length,0);
  assert.equal(listMemoryRecoveryShortcuts(f.b,f.gm).length,1);
  game.user=f.targetUser;assert.equal(await releaseMemoryRecovery(f.b,fx.id),false);
  await assert.rejects(()=>requestMemoryRecovery(f.b,fx.id),/indisponível/);
  game.user=f.gm;assert.equal(await useMemoryRecoveryShortcut(f.b,fx.id,{chooseGM:async()=>'release'}),true);
  assert.equal(listMemoryRecoveryShortcuts(f.b,f.targetUser).length,1);
  assert.equal(listMemoryRecoveryShortcuts(f.b,f.observer).length,0);
  assert.equal(await releaseMemoryRecovery(f.b,fx.id,false),true);
  assert.equal(listMemoryRecoveryShortcuts(f.b,f.targetUser).length,0);
});
test('ordinary recovery: GM-defined TN, no action/reaction/focus, failure disables authorized M and retains effect',async()=>{
  const f=fixture();await cast(f);const fx=mems(f.b)[0],r=await recoverRequest(f,fx);f.bank.targetAction=1;f.bank.reaction=1;
  assert.equal(await recover(r,p=>{assert.equal(p.tn,17);assert.equal(p.a,f.b);assert.deepEqual(p.modifiers,[]);return outcome(p.tn,16);}),true);
  assert.equal(flag(r,REC_DONE37),'failed');assert.equal(flag(fx,MEMORY37).recoveryAllowed,false);
  assert.equal(mems(f.b).length,1);assert.equal(listMemoryRecoveryShortcuts(f.b,f.targetUser).length,0);
  assert.equal(f.bank.targetAction,1);assert.equal(f.bank.reaction,1);assert.equal(f.b.system.focus.value,40);
  const again=await recoverRequest(f,fx);assert.equal(await recover(again),true);assert.equal(mems(f.b).length,0);
  assert.match(again.content,/memória original foi recuperada/);
});
test('Fantastic cast gives exactly one Trouble source on every later recovery, not on unrelated rolls',async()=>{
  const f=fixture('Edit Memory');await cast(f,{roll:p=>outcome(p.tn,23,true)});const fx=mems(f.b)[0];
  assert.deepEqual(recoveryModifiers(flag(fx,MEMORY37)).map(x=>x.sign),[-1]);
  const r=await recoverRequest(f,fx);
  assert.equal(await recover(r,p=>{assert.equal(p.modifiers.length,1);assert.equal(p.modifiers[0].sign,-1);return outcome(p.tn,16);}),true);
  const r2=await recoverRequest(f,fx);
  assert.equal(await recover(r2,p=>{assert.equal(p.modifiers[0].sign,-1);return outcome(p.tn,20);}),true);
  assert.match(r2.content,/original e alterada são lembradas/);assert.doesNotMatch(r2.content,/quem fez isso/);
});
test('recovering one of several permanent records leaves other memories, concentration, and unrelated conditions intact',async()=>{
  const f=fixture();await cast(f);advance(f);await cast(f,{roll:p=>outcome(p.tn,23,true)});
  advance(f);f.item=power(f.a,'Edit Memory');await cast(f);
  const records=mems(f.b),other=status(f.b,'mmrpg.charmed');
  const r=await recoverRequest(f,records[1]);assert.equal(await recover(r),true);
  assert.deepEqual(mems(f.b),[records[0],records[2]]);assert.ok(f.b.effects.includes(other));assert.equal(f.a.effects.length,1);
});
test('stale target/link identity, wrong requester, removed link and changed turn cannot consume resources',async()=>{
  const f=fixture();const l=makeLink(f);const m=await request(f);
  await l.setFlag(S,LINK,{...flag(l,LINK),target:ref(f.target)});
  assert.equal(await resolve(m),false);assert.equal(f.bank.action,0);
  await l.setFlag(S,LINK,{...flag(l,LINK),target:ref(f.thrown)});
  const m2=await request(f);m2.author=f.observer;assert.equal(await resolve(m2),false);
  const m3=await request(f);advance(f);assert.equal(await resolve(m3),false);
  const m4=await request(f);l.disabled=true;assert.equal(await resolve(m4),false);
  assert.equal(f.a.system.focus.value,60);assert.equal(mems(f.b).length,0);
});
test('link removed during roll cancels and refunds a standard action; no effects or Focus charged',async()=>{
  const f=fixture(),l=makeLink(f),m=await request(f);
  assert.equal(await resolve(m,p=>{l.disabled=true;return outcome(p.tn);}),false);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,60);assert.equal(mems(f.b).length,0);
});
test('Focus insufficiency, refusal, spent action and canceled roll do not charge',async()=>{
  const f=fixture('Edit Memory');makeLink(f);
  f.a.system.focus.value=4;await assert.rejects(()=>request(f),/Focus insuficiente/);
  f.a.system.focus.value=60;const m=await request(f);
  assert.equal(await resolve(m,rollSuccess,{confirm:async()=>null}),false);
  const m2=await request(f);assert.equal(await resolve(m2,async()=>null),false);assert.equal(f.bank.action,0);
  const m3=await request(f);f.bank.action=1;assert.equal(await resolve(m3),false);assert.equal(f.bank.action,1);
  assert.equal(f.a.system.focus.value,60);assert.equal(mems(f.b).length,0);
});
test('target write failure refunds paid Focus and standard action, preserves link and unrelated effect',async()=>{
  const f=fixture();makeLink(f);const unrelated=status(f.b,'mmrpg.charmed'),m=await request(f);
  f.b.createEmbeddedDocuments=async()=>{throw Error('mock failed');};
  assert.equal(await resolve(m),false);assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,60);
  assert.ok(f.b.effects.includes(unrelated));assert.equal(f.a.effects.length,1);
});
test('duplicate pending recovery is blocked; revoked authorization and deleted record invalidate an old request',async()=>{
  const f=fixture();await cast(f);const fx=mems(f.b)[0],r=await recoverRequest(f,fx);
  game.user=f.targetUser;await assert.rejects(()=>requestMemoryRecovery(f.b,fx.id),/aguardando/);
  game.user=f.gm;assert.equal(await releaseMemoryRecovery(f.b,fx.id,false),true);
  assert.equal(await recover(r,()=>{throw Error('no roll');}),false);
  const r2=await recoverRequest(f,fx);await f.b.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);
  assert.equal(await recover(r2,()=>{throw Error('no roll');}),false);
});
test('recovery cancellation, invalid TN, forged author, and non-GM do not remove record',async()=>{
  const f=fixture();await cast(f);const fx=mems(f.b)[0],r=await recoverRequest(f,fx);
  game.user=f.observer;assert.equal(await recover(r),false);game.user=f.gm;
  assert.equal(await recover(r,rollSuccess,{confirm:async()=>null}),false);
  const r2=await recoverRequest(f,fx);assert.equal(await recover(r2,rollSuccess,{confirm:async()=>({tn:0})}),false);
  const r3=await recoverRequest(f,fx);r3.author=f.observer;assert.equal(await recover(r3),false);
  const r4=await recoverRequest(f,fx);assert.equal(await recover(r4,async()=>null),false);
  assert.ok(f.b.effects.includes(fx));assert.equal(f.b.system.focus.value,40);
});
test('no active GM means player cannot request cast or recovery; never create a public fallback',async()=>{
  const f=fixture();makeLink(f);game.users.activeGM=null;
  await assert.rejects(()=>request(f),/Mestre/);game.users.activeGM=f.gm;
  await cast(f);const fx=mems(f.b)[0];await releaseMemoryRecovery(f.b,fx.id,true);
  game.users.activeGM=null;game.user=f.targetUser;
  assert.match(listMemoryRecoveryShortcuts(f.b)[0].reason,/Mestre/);
  await assert.rejects(()=>requestMemoryRecovery(f.b,fx.id),/Mestre/);
});
test('GM direct M allows a narrative test after loss of the original chat without releasing to owner beforehand',async()=>{
  const f=fixture();await cast(f);const fx=mems(f.b)[0];game.messages.splice(0);game.user=f.gm;
  const r=await useMemoryRecoveryShortcut(f.b,fx.id,{chooseGM:async()=>'test',confirm:async()=>({tn:19}),roll:p=>outcome(p.tn)});
  assert.equal(flag(r,REC_DONE37),'success');assert.equal(mems(f.b).length,0);
});
test('native dice card uses final rerolled result, private creation overrides roll mode and clears local targets',async()=>{
  const f=fixture('Edit Memory');makeLink(f);const m=await request(f);let renderedCount=0;
  class FakeRoll{
    constructor(formula,data,options){assert.equal(formula,'{1d6,1dm,1d6}+@log.value');this.total=4;this.options=options;}
    async evaluate(){return this;}
    async toMessage(data,options){
      assert.equal(options.create,false);renderedCount++;
      return {...data,whisper:[],blind:true,flags:{[S]:{...data.flags[S],targets:[{uuid:'unrelated'}]}},rolls:[{total:24,isFantastic:true,options:{}}]};
    }
  }
  globalThis.CONFIG.Dice={MarvelMultiverseRoll:FakeRoll};
  const prev=globalThis.foundry;globalThis.foundry={...prev,applications:{api:{DialogV2:{wait:async opts=>opts.buttons[0].callback(null,{form:{elements:{}}},null)}}}};
  try{
    assert.equal(await resolveLot37(m,{confirm:async()=>({tn:23})}),true);
    assert.equal(renderedCount,1);assert.equal(flag(mems(f.b)[0],MEMORY37).fantastic,true);
    const die=f.messages.find(x=>flag(x,'nativeLot37Check'));assert.ok(die);
    assert.deepEqual([...die.whisper].sort(),['a','gm']);assert.equal(die.blind,false);
    assert.deepEqual(flag(die,'targets'),[]);assert.equal(flag(die,'powerCheck'),true);assert.equal(flag(die,'skipPowerConditions'),true);
  }finally{globalThis.foundry=prev;}
});
test('native recovery card applies Trouble source, correct audience and no source name on ordinary success',async()=>{
  const f=fixture();await cast(f,{roll:p=>outcome(p.tn,23,true)});const r=await recoverRequest(f);
  class FakeRoll{
    constructor(formula,data,options){assert.equal(options.edgeMode,-1);this.total=17;this.options=options;}
    async evaluate(){return this;}
    async toMessage(data,options){assert.equal(options.create,false);return {...data,rolls:[{total:17,isFantastic:false,options:{}}]};}
  }
  globalThis.CONFIG.Dice={MarvelMultiverseRoll:FakeRoll};
  const prev=globalThis.foundry;globalThis.foundry={...prev,applications:{api:{DialogV2:{wait:async opts=>opts.buttons[0].callback(null,{form:{elements:{}}},null)}}}};
  try{
    assert.equal(await resolveMemoryRecovery(r,{confirm:async()=>({tn:17})}),true);
    const die=f.messages.find(x=>flag(x,'nativeLot37Check'));assert.deepEqual([...die.whisper].sort(),['b','gm']);
    assert.equal(flag(die,'conditionEdges').net,-1);assert.doesNotMatch(r.content,/quem fez isso/);assert.equal(mems(f.b).length,0);
  }finally{globalThis.foundry=prev;}
});
test('native dispatch, dedicated M shortcut, GM blue controls and no memory text input',()=>{
  const main=read('multiverse-d616.mjs'),hud=read('scripts/native-action-hud.mjs'),s=read('scripts/native-priority-lot37.mjs');
  assert.match(main,/if\(isLot37\(this\)\)/);assert.match(main,/registerLot37Hooks\(\)/);
  assert.match(hud,/listMemoryRecoveryShortcuts\(actor\)/);assert.match(hud,/dataset\.action='memory-recovery'/);
  assert.match(hud,/useMemoryRecoveryShortcut\(actor,actionButton\.dataset\.effectId\)/);
  assert.match(s,/m616-lot37 m616-gm-confirm/);assert.doesNotMatch(s,/<textarea|type="checkbox"/);
  assert.match(read('scripts/native-request-chat-rules.mjs'),/33,35,36,37,39,40\]/);
});
test('outside combat, including an unstarted combat, use focus without consuming the action tracker',async()=>{
  for(const started of [false,null]){
    const f=fixture();if(started===null)game.combat=null;else f.combat.started=false;
    await cast(f);assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,55);
    const r=await recoverRequest(f);assert.equal(await recover(r),true);
  }
});
test('actual native recovery benefits do not consume the resource tracker and preserve Charmed Life and tactical behavior',async()=>{
  const f=fixture();await cast(f);const r=await recoverRequest(f);
  f.b.items.push({type:'power',name:'Charmed Life',system:{powerSet:'Luck'}});
  await f.b.setFlag(S,'nativeCharmedLife',{armed:true,combatId:f.combat.id,round:1});
  const tactical=status(f.b,'tactical',{nativeTacticalOnce:{version:1,kind:'marvelM',sourceActorUuid:f.d.uuid,sourceCombatantId:f.combat.combatants[2].id,combatId:f.combat.id,round:1,turn:0}});
  class FakeRoll {
    constructor(formula,data,opts){assert.equal(opts.forceMarvelM,true);assert.equal(opts.edgeMode,1);this.total=18;this.options=opts;this.isFantastic=true;}
    async evaluate(){return this;}
    async toMessage(data){return {...data,rolls:[this]};}
  }
  globalThis.CONFIG.Dice={MarvelMultiverseRoll:FakeRoll};const prev=globalThis.foundry;
  globalThis.foundry={...prev,applications:{api:{DialogV2:{wait:async opts=>opts.buttons[0].callback(null,{form:{elements:{}}},null)}}}};
  try{
    assert.equal(await resolveMemoryRecovery(r,{confirm:async()=>({tn:17})}),true);
    assert.equal(flag(f.b,'nativeCharmedLife').armed,false);assert.equal(f.b.effects.get(tactical.id),undefined);
    assert.match(r.content,/quem fez isso — a/);assert.equal(f.bank.targetAction,0);
  }finally{globalThis.foundry=prev;}
});
test('recovery authorization revision prevents reusing a stale request after disallow and release',async()=>{
  const f=fixture();await cast(f);const fx=mems(f.b)[0],r=await recoverRequest(f,fx);
  await releaseMemoryRecovery(f.b,fx.id,false);await releaseMemoryRecovery(f.b,fx.id,true);
  assert.equal(await recover(r,()=>{throw Error('stale roll must not run');}),false);
  const fresh=await recoverRequest(f,fx,{release:false});assert.equal(await recover(fresh),true);
});
test('target flag mutation while the GM rolls invalidates recovery but does not delete the record',async()=>{
  const f=fixture();await cast(f);const fx=mems(f.b)[0],r=await recoverRequest(f,fx);
  assert.equal(await recover(r,async p=>{await fx.setFlag(S,MEMORY37,{...flag(fx,MEMORY37),fantastic:true});return outcome(p.tn);}),false);
  assert.ok(f.b.effects.includes(fx));
});
test('GM-only chat actions render without leaking management buttons to either player',async()=>{
  const f=fixture();await cast(f);const m=f.messages[0];
  const hooks={};registerLot37Hooks({on(name,fn){hooks[name]=fn;}});
  const make=()=>{const labels=[];return {labels,html:{querySelector(){return {querySelector(){return null;},append(b){labels.push(b.textContent);}};}}};};
  const old=globalThis.document;globalThis.document={createElement(){return {addEventListener(){}};}};
  try{
    game.user=f.gm;const g=make();hooks.renderChatMessageHTML(m,g.html);assert.deepEqual(g.labels,['Liberar tentativa (Mestre)','Retirar autorização (Mestre)','Testar recuperação (Mestre)']);
    for(const user of [f.player,f.targetUser,f.observer]){
      game.user=user;const p=make();hooks.renderChatMessageHTML(m,p.html);assert.deepEqual(p.labels,[]);
    }
  }finally{globalThis.document=old;}
});
