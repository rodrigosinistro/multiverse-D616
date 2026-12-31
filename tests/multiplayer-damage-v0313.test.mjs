import {authorityHarness,tick} from './helpers/authority-documents.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const S='multiverse-d616';
const handlers=[],ready=[];
globalThis.Hooks={once(n,cb){if(n==='ready')ready.push(cb);},on(){}};
globalThis.document={addEventListener(name,cb){if(name==='click')handlers.push(cb);}};
globalThis.foundry={dice:{terms:{ParentheticalTerm:class ParentheticalTerm{}}},utils:{getProperty:(obj,path)=>path.split('.').reduce((v,p)=>v?.[p],obj),
  setProperty:(obj,path,value)=>{const keys=path.split('.');let p=obj;for(const key of keys.slice(0,-1))p=p[key]??={};p[keys.at(-1)]=value;},
  escapeHTML:x=>String(x)}};
await import('../scripts/damage-reduction-helper.js');
await import('../scripts/damage-reduction-helper.js?client=assistant');
assert.equal(handlers.length,2);
const {rollSignature}=await import('../scripts/multi-target-combat.mjs');
function merger(t,src){for(const [k,v] of Object.entries(src)){if(v&&typeof v==='object'&&!Array.isArray(v)){t[k]??={};merger(t[k],v);}else t[k]=v;}}
function actor(id){
 return {id,uuid:'Actor.'+id,documentName:'Actor',name:id,effects:[],items:new Map(),system:{health:{value:100,max:100},focus:{value:60,max:60},healthDamageReduction:0,focusDamageReduction:0,abilities:{ego:{defense:10},agl:{defense:10},mle:{defense:10},res:{defense:10},log:{defense:10}}},async update(p){merger(this,p);},
 async createEmbeddedDocuments(t,docs){this.effects.push(...docs.map((e,i)=>({...e,id:'ef'+i})));}};
}
function message(id,data={}){
 return {id,flags:{[S]:data},speaker:{scene:'sc',token:'caster',actor:'caster'},getFlag(ns,k){return this.flags[ns]?.[k]},async setFlag(ns,k,v){(this.flags[ns]??={})[k]=v;},isAuthor:true};
}
const roll=(fantastic=false)=>({total:20,options:{},terms:[{roll:{terms:[{rolls:[{dice:[{results:[{result:3,active:true}]}]},{dice:[{constructor:{name:'MarvelDie'},results:[{result:fantastic?1:2,active:true}]}]},{dice:[{results:[{result:3,active:true}]}]}]}]}}]});
function world({power=null,fantastic=false}={}){
 const gm={id:'gm',isGM:true,active:true},assistant={id:'assistant',isGM:true,active:true};
 const caster=actor('caster'),a=actor('a'),b=actor('b');
 const scene={id:'sc',tokens:new Map()};
 const tokens=[caster,a,b].map(ac=>({id:ac.id,uuid:'Scene.sc.Token.'+ac.id,documentName:'Token',actor:ac,parent:scene,x:0,y:0,width:1,height:1}));
 for(const t of tokens)scene.tokens.set(t.id,t);
 const tokenById=id=>scene.tokens.get(id);
 const msgs=new Map(),notices=[],chat=[];
 const harness=authorityHarness({on(){}});
 const users=new Map([[gm.id,gm],[assistant.id,assistant]]);users.activeGM=gm;
 globalThis.game={user:gm,users,actors:new Map([['caster',caster],['a',a],['b',b]]),scenes:new Map([['sc',scene]]),messages:msgs,
 settings:{get(ns,k){return k==='noExcessProtectionDamage'?true:k==='disableAllAutomations'?false:undefined;}}};
 globalThis.ui={notifications:{warn:x=>notices.push(x),error:x=>notices.push(x),info:x=>notices.push(x)}};
 globalThis.CONFIG={statusEffects:{}};
 globalThis.fromUuidSync=uuid=>tokens.find(t=>t.uuid===uuid)??[caster,a,b].find(v=>v.uuid===uuid)??null;
 globalThis.fromUuid=async uuid=>fromUuidSync(uuid);
 globalThis.ChatMessage={getSpeaker:()=>({actor:'caster'}),create:async p=>{if(p.flags?.[S]?.authorityRequest)return harness.create(p);chat.push(p);return {id:'post'+chat.length}}};
 for(const callback of ready)callback();
 const item=power?{id:'pw',name:power,type:'power',system:{attackTarget:'agl'}}:null;
 if(item)caster.items.set(item.id,item);
 function source(id,targets=[a]){
   const m=message(id,{itemId:item?.id,attackTarget:'agl',targets:targets.map(a=>({uuid:tokenById(a.id).uuid}))});
   m.rolls=[roll(fantastic)];msgs.set(id,m);return m;
 }
 function card(id,src,targets=[a],damage=10){
   const entries=targets.map(x=>({targetUuid:tokenById(x.id).uuid,actorUuid:x.uuid,name:x.name,category:'health',hit:true,damage,rawDamage:damage,damageReduction:0}));
   const m=message(id,{sourceMessageId:src.id,damageApplication:{version:1,isFantastic:fantastic,rollSignature:rollSignature(src.rolls[0]),sourceMessageId:src.id,entries,chatOutcomeRecords:entries.map(e=>({targetUuid:e.targetUuid,label:'ACERTOU',category:'health'}))}});
   msgs.set(id,m);return m;
 }
 function click(m,client=0){
   const el={dataset:{messageId:m.id},querySelectorAll:()=>[]};
   const btn={dataset:{action:'full'},closest:()=>el};
   return handlers[client]({target:{closest:()=>btn},preventDefault(){},stopImmediatePropagation(){}});
 }
 return {gm,assistant,caster,a,b,scene,source,card,click,notices,chat,msgs,harness};
}
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};

test('MP01: distinct cards for one attack cannot debit twice',async()=>{
 const w=world(),s=w.source('s'),c1=w.card('c1',s),c2=w.card('c2',s);
 const pending=defer(),reached=defer(),set=c1.setFlag;
 c1.setFlag=async function(...args){if(args[1]==='mmdrResolved'){reached.resolve();await pending.promise;}return set.apply(this,args);};
 const first=w.click(c1);await reached.promise;const second=w.click(c2);await tick();
 assert.equal(w.a.system.health.value,90);pending.resolve();await Promise.all([first,second]);
 assert.equal(w.a.system.health.value,90);assert.ok(c1.getFlag(S,'mmdrResolved'));assert.equal(c2.getFlag(S,'mmdrResolved'),undefined);
});
test('MP02: simultaneous GM and Assistant share one authoritative debit',async()=>{
 const w=world(),s=w.source('s'),c=w.card('c',s);
 const pending=defer(),reached=defer(),set=c.setFlag;let count=0;
 c.setFlag=async function(...args){if(args[1]==='mmdrResolved'&&++count===1){reached.resolve();await pending.promise;}return set.apply(this,args);};
 const first=w.click(c);await reached.promise;
 game.user=w.assistant;const second=w.click(c,1);await tick();const req=w.harness.docs.at(-1);assert.ok(req);
 game.user=w.gm;w.harness.deliver(req,w.assistant.id);pending.resolve();await first;await req.completion;
 game.user=w.assistant;w.harness.reply(req,w.gm.id);await second;
 assert.equal(w.a.system.health.value,90);assert.equal(count,1);
});
test('MP03: simultaneous distinct attacks preserve both Health deltas',async()=>{
 const w=world(),c1=w.card('c1',w.source('s1')),c2=w.card('c2',w.source('s2'));
 const reached=defer(),release=defer(),update=w.a.update;const values=[];
 w.a.update=async function(p){if(p.system?.health){values.push(p.system.health.value);reached.resolve();await release.promise;}return update.call(this,p);};
 const p1=w.click(c1),p2=w.click(c2);await reached.promise;await tick();assert.deepEqual(values,[90]);
 release.resolve();await Promise.all([p1,p2]);assert.deepEqual(values,[90,80]);
 assert.equal(w.a.system.health.value,80);assert.ok(c1.getFlag(S,'mmdrResolved'));assert.ok(c2.getFlag(S,'mmdrResolved'));
});
test('MP04: retry only the unprocessed target of a partially applied attack',async()=>{
 const w=world(),s=w.source('s',[w.a,w.b]),c=w.card('c',s,[w.a,w.b]);const update=w.b.update;
 w.b.update=async()=>{throw Error('simulated failed document write')};
 await w.click(c);assert.equal(w.a.system.health.value,90);assert.equal(w.b.system.health.value,100);assert.equal(c.getFlag(S,'mmdrResolved'),undefined);
 w.b.update=update;await w.click(c);assert.equal(w.a.system.health.value,90);assert.equal(w.b.system.health.value,90);assert.ok(c.getFlag(S,'mmdrResolved'));
});
test('MP05: Assistant confirmation applies damage AND Shield Bash Prone through primary',async()=>{
 const w=world({power:'Shield Bash',fantastic:true}),s=w.source('s'),c=w.card('c',s);
 game.user=w.assistant;const p=w.click(c,1);await tick();const req=w.harness.docs.at(-1);
 assert.equal(w.a.system.health.value,100);game.user=w.gm;w.harness.deliver(req,w.assistant.id);await req.completion;
 game.user=w.assistant;w.harness.reply(req,w.gm.id);await p;
 assert.equal(w.a.system.health.value,90);assert.ok(w.a.effects.some(e=>e.statuses?.includes('mmrpg.prone')));
});
test('MP06: publication failure cannot replay a completed attack; subsequent confirmation repairs chat',async()=>{
 const w=world(),s=w.source('s'),c1=w.card('c1',s),c2=w.card('c2',s);const set=s.setFlag;
 s.setFlag=async function(ns,k,v){if(k==='combatChatResolution')throw Error('simulated publication failure');return set.call(this,ns,k,v);};
 await w.click(c1);assert.equal(w.a.system.health.value,90);assert.ok(c1.getFlag(S,'mmdrResolved'));assert.equal(s.getFlag(S,'combatChatResolution'),undefined);
 s.setFlag=set;await w.click(c2);assert.equal(w.a.system.health.value,90);assert.ok(s.getFlag(S,'combatChatResolution'));
});
test('MP04 extra: a lost per-target chat receipt after the Actor update is recovered from the atomic resource receipt',async()=>{
 const w=world(),s=w.source('s'),c=w.card('c',s);const set=c.setFlag;let fail=true;
 c.setFlag=async function(ns,k,v){if(fail&&k==='mmdrProgress'&&v.entries?.[0]?.state==='done'){fail=false;throw Error('receipt transmission failed');}return set.call(this,ns,k,v);};
 await w.click(c);assert.equal(w.a.system.health.value,90);assert.equal(c.getFlag(S,'mmdrResolved'),undefined);
 await w.click(c);assert.equal(w.a.system.health.value,90);assert.ok(c.getFlag(S,'mmdrResolved'));
});
