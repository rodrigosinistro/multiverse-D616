import {authorityHarness,tick} from './helpers/authority-documents.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const S='multiverse-d616',SCOPE='m616-concentration';
const once=[];
globalThis.Hooks={once(n,f){if(n==='ready')once.push(f);},on(){}};
const conc=await import('../scripts/concentration.js');
const register=once.find(f=>String(f).includes('registerConcentrationSocket'));
assert.ok(register);
const sleep=()=>new Promise(r=>setImmediate(r));
const gm={id:'gm',name:'GM',active:true,isGM:true},owner={id:'owner',name:'Owner',active:true,isGM:false},other={id:'other',name:'Other',active:true,isGM:false};
function fixture({rank=1}={}){
 let id=0;const messages=new Map();Object.defineProperty(messages,'contents',{get(){return [...messages.values()]}});
 const harness=authorityHarness({once(n,f){if(n==='ready')once.push(f);},on(){}});
 const actor={id:'a',uuid:'Actor.a',documentName:'Actor',name:'Hero',items:new Map(),effects:[],system:{attributes:{rank:{value:rank}}},
 testUserPermission:u=>u.id===owner.id,
 async toggleStatusEffect(status,{active}){
  if(!active)this.effects=this.effects.filter(f=>!f.statuses?.includes(status));
  else if(!this.effects.some(f=>f.statuses?.includes(status)))this.effects.push({id:'lvl'+(++id),statuses:[status],disabled:false,parent:this});
 },
 async createEmbeddedDocuments(_type,docs){const rows=docs.map(d=>({...d,id:'fx'+(++id),parent:this}));this.effects.push(...rows);return rows;},
 async deleteEmbeddedDocuments(_type,ids){this.effects=this.effects.filter(e=>!ids.includes(e.id));}};
 const power=(id,name='Power')=>({id,_id:id,uuid:actor.uuid+'.Item.'+id,name,type:'power',actor,system:{duration:'Concentration'}});
 const p1=power('p1','Telekinetic Grab'),p2=power('p2','Elemental Grab');actor.items.set(p1.id,p1);actor.items.set(p2.id,p2);
 const users=[gm,owner,other];users.get=id=>users.find(u=>u.id===id);users.activeGM=gm;
 globalThis.game={user:gm,users,messages,actors:new Map([['a',actor]]),settings:{get(){return undefined}},
 multiverseD616:{}};
 globalThis.CONST={DOCUMENT_OWNERSHIP_LEVELS:{OWNER:3}};
 globalThis.CONFIG={statusEffects:{}};
 globalThis.ui={notifications:{warn(){},error(){}}};
 globalThis.window=globalThis;
 globalThis.foundry={utils:{escapeHTML:t=>String(t)}};
 const docs=new Map([[actor.uuid,actor],[p1.uuid,p1],[p2.uuid,p2]]);
 globalThis.fromUuidSync=id=>docs.get(id)??null;globalThis.fromUuid=async id=>fromUuidSync(id);
 globalThis.ChatMessage={getSpeaker:()=>({actor:actor.id}),getWhisperRecipients:()=>[gm],
 async create(data){if(data.flags?.[S]?.authorityRequest)return harness.create(data);
 const m={...data,id:'msg'+(++id),getFlag(s,k){return this.flags?.[s]?.[k]},async update(p){Object.assign(this,p);if(p['flags.multiverse-d616.resolved']!==undefined)this.flags[S].resolved=p['flags.multiverse-d616.resolved'];}};messages.set(m.id,m);return m;}};
 register();
 const deliver=(payload,sender)=>harness.incoming('concentrationMutation',payload,sender);
 async function activate(p=p1){return conc.handleConcentrationOnUse(actor,p);}
 return {actor,p1,p2,power,messages,harness,deliver,activate,docs};
}

test('MP07: authenticated sender must own the actor; claimed identity is insufficient',async()=>{
 const w=fixture();await w.activate();
 const payload={operation:'REMOVE_STATUS',actorUuid:w.actor.uuid,statusId:'mmrpg.concentration.1'};
 const forged=w.harness.incoming('concentrationMutation',payload,other.id,{requesterId:owner.id});
 await tick();assert.equal(forged.getFlag(S,'authorityResult'),undefined);assert.equal(conc.getConcentrationLevel(w.actor),1);
 assert.equal((await w.deliver(payload,other.id).completion).ok,false);
 assert.equal((await w.deliver(payload,owner.id).completion).ok,true);assert.equal(conc.getConcentrationLevel(w.actor),0);
});
test('MP08: only authorized responder and listed choice can resolve a prompt',async()=>{
 const w=fixture();await w.activate();const activation=w.activate(w.p2);await tick();
 const m=[...w.messages.values()][0];assert.ok(m);
 const forged=w.harness.incoming('concentrationPrompt',{messageId:m.id,value:false},other.id,{requesterId:owner.id});
 await tick();assert.equal(forged.getFlag(S,'authorityResult'),undefined);
 const unauthorized=await w.harness.incoming('concentrationPrompt',{messageId:m.id,value:false},other.id).completion;
 assert.equal(unauthorized.value,false);assert.equal(m.getFlag(S,'resolved'),false);
 const bad=await w.harness.incoming('concentrationPrompt',{messageId:m.id,value:'invented'},owner.id).completion;
 assert.equal(bad.value,false);assert.equal(m.getFlag(S,'resolved'),false);
 assert.equal((await w.harness.incoming('concentrationPrompt',{messageId:m.id,value:false},owner.id).completion).value,true);
 assert.equal(await activation,false);assert.equal(m.getFlag(S,'resolved'),true);
});
test('MP09: replacement cannot reference an unrelated Item',async()=>{
 const w=fixture();await w.activate();
 const initial=conc.getConcentrationPowerEffects(w.actor,{activeOnly:true})[0];
 const foreign={id:'foreign',uuid:'Actor.unrelated.Item.foreign',name:'Unowned power',type:'power',system:{duration:'Concentration'},actor:{uuid:'Actor.unrelated'}};
 w.docs.set(foreign.uuid,foreign);
 const result=await w.deliver({operation:'REPLACE_POWER',actorUuid:w.actor.uuid,itemUuid:foreign.uuid,itemId:foreign.id,effectId:initial.id},owner.id).completion;
 assert.equal(result.ok,false);assert.equal(conc.getConcentrationPowerEffects(w.actor)[0].id,initial.id);
});
test('MP10: replacement cannot delete an unrelated manual ActiveEffect',async()=>{
 const w=fixture();await w.activate();
 const manual={id:'manual',name:'Manual effect',statuses:['mmrpg.bleeding'],disabled:false,parent:w.actor};w.actor.effects.push(manual);
 const payload={operation:'REPLACE_POWER',actorUuid:w.actor.uuid,itemUuid:w.p2.uuid,itemId:w.p2.id,effectId:manual.id};
 assert.equal((await w.deliver(payload,owner.id).completion).ok,false);
 assert.ok(w.actor.effects.includes(manual));assert.equal(conc.getConcentrationPowerEffects(w.actor,{activeOnly:true}).length,1);
 const target=conc.getConcentrationPowerEffects(w.actor)[0];
 assert.equal((await w.deliver({...payload,effectId:target.id},owner.id).completion).ok,true);
 assert.ok(w.actor.effects.includes(manual));assert.equal(conc.getConcentrationPowerEffects(w.actor)[0].flags[S].concentrationPower.itemId,w.p2.id);
});
test('MP11: simultaneous Rank-one activations cannot occupy two slots',async()=>{
 const w=fixture();const first=w.activate(w.p1),second=w.activate(w.p2);
 assert.equal(await first,true);await tick();
 const m=[...w.messages.values()][0];assert.ok(m);
 assert.equal(conc.getConcentrationPowerEffects(w.actor,{activeOnly:true}).length,1);
 await w.harness.incoming('concentrationPrompt',{messageId:m.id,value:false},owner.id).completion;
 assert.equal(await second,false);assert.equal(conc.getConcentrationLevel(w.actor),1);
});
test('MP12: reloaded origin cancels an abandoned prompt instead of reviving Item.roll',async()=>{
 const w=fixture();await w.activate();const activation=w.activate(w.p2);await tick();
 const m=[...w.messages.values()][0];assert.ok(m);assert.equal(m.getFlag(S,'resolved'),false);
 const reloaded=await import('../scripts/concentration.js?lost-client=true');
 const registerReload=once.filter(f=>String(f).includes('registerConcentrationSocket')).at(-1);
 game.multiverseD616={};registerReload();await tick();
 assert.equal(m.getFlag(S,'resolved'),true);assert.ok(reloaded);
 const settled=await Promise.race([activation.then(()=>true),new Promise(r=>setTimeout(()=>r(false),15))]);
 assert.equal(settled,false);assert.equal(conc.getConcentrationPowerEffects(w.actor,{activeOnly:true}).length,1);
});
test('MP11 extra: two owners using the document authority allocate at most one slot',async()=>{
 const w=fixture();
 const payload=p=>({operation:'ACTIVATE',actorUuid:w.actor.uuid,itemId:p.id,itemUuid:p.uuid});
 const r1=w.deliver(payload(w.p1),owner.id),r2=w.deliver(payload(w.p2),owner.id);
 const results=await Promise.all([r1.completion,r2.completion]);
 assert.equal(results.filter(r=>r.value?.activated).length,1);assert.equal(results.filter(r=>r.value?.full).length,1);
});
