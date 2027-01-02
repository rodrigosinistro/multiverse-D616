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
 return {id,uuid:'Actor.'+id,documentName:'Actor',name:id,effects:[],items:new Map(),system:{health:{value:100,max:100},focus:{value:60,max:60},healthDamageReduction:0,focusDamageReduction:0,abilities:{ego:{defense:10},agl:{defense:10},mle:{defense:10},res:{defense:10},log:{defense:10}}},async update(p){
    for(const [key,value] of Object.entries(p)){if(key.includes('.'))foundry.utils.setProperty(this,key,value);else merger(this,{[key]:value});}
 }, 
 async createEmbeddedDocuments(t,docs){this.effects.push(...docs.map((e,i)=>({...e,id:'ef'+i})));}};
}
function message(id,data={}){
 return {id,flags:{[S]:data},speaker:{scene:'sc',token:'caster',actor:'caster'},getFlag(ns,k){return this.flags[ns]?.[k]},async setFlag(ns,k,v){(this.flags[ns]??={})[k]=v;},isAuthor:true};
}
const roll=(fantastic=false)=>({total:20,options:{},terms:[{roll:{terms:[{rolls:[{dice:[{results:[{result:3,active:true}]}]},{dice:[{constructor:{name:'MarvelDie'},results:[{result:fantastic?1:2,active:true}]}]},{dice:[{results:[{result:3,active:true}]}]}]}]}}]});
function world({power=null,fantastic=false}={}){
 const gm={id:'gm',isGM:true,active:true},assistant={id:'assistant',isGM:true,active:true},owner={id:'owner',isGM:false,active:true},other={id:'other',isGM:false,active:true};
 const caster=actor('caster'),a=actor('a'),b=actor('b');
 a.testUserPermission=(user,level)=>level===3&&(user.isGM||user.id===owner.id);
 b.testUserPermission=(user,level)=>level===3&&(user.isGM||user.id===other.id);
 const scene={id:'sc',tokens:new Map()};
 const tokens=[caster,a,b].map(ac=>({id:ac.id,uuid:'Scene.sc.Token.'+ac.id,documentName:'Token',actor:ac,parent:scene,x:0,y:0,width:1,height:1}));
 for(const t of tokens)scene.tokens.set(t.id,t);
 const tokenById=id=>scene.tokens.get(id);
 const msgs=new Map(),notices=[],chat=[];
 const harness=authorityHarness({on(){}});
 const users=new Map([[gm.id,gm],[assistant.id,assistant],[owner.id,owner],[other.id,other]]);users.activeGM=gm;
 globalThis.game={user:gm,users,actors:new Map([['caster',caster],['a',a],['b',b]]),scenes:new Map([['sc',scene]]),messages:msgs,
 settings:{get(ns,k){return k==='noExcessProtectionDamage'?true:k==='disableAllAutomations'?false:undefined;}}};
 globalThis.ui={notifications:{warn:x=>notices.push(x),error:x=>notices.push(x),info:x=>notices.push(x)}};
 globalThis.CONFIG={statusEffects:{}};
 globalThis.fromUuidSync=uuid=>tokens.find(t=>t.uuid===uuid)??[caster,a,b].find(v=>v.uuid===uuid)??null;
 globalThis.fromUuid=async uuid=>fromUuidSync(uuid);
 globalThis.ChatMessage={getSpeaker:()=>({actor:'caster'}),create:async p=>{if(p.flags?.[S]?.authorityRequest)return harness.create(p);chat.push(p);return {id:'post'+chat.length}}};
 for(const callback of ready)callback();
 registerOngoingPowerHooks();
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
 return {gm,assistant,owner,other,caster,a,b,scene,source,card,click,notices,chat,msgs,harness};
}
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};


const {processRecurringPowerTurn,restoreOutsideCombat,registerOngoingPowerHooks}=await import('../scripts/ongoing-power-effects.mjs');
const {applyFocusTransaction}=await import('../scripts/focus-transactions.mjs');
const {readCompendiumItems}=await import('./helpers/read-compendium.mjs');
const powers=readCompendiumItems('powers');
const grant=(actor,name)=>{const p=powers.find(p=>p.name===name);assert.ok(p);actor.items.set(p._id,{...p,id:p._id,actor});};
function combatFor(w,{round=1,turn=1,previousRound=1,previousTurn=0}={}){
 const combatants=[w.a,w.b].map((actor,i)=>({id:'cb'+i,actor,token:w.scene.tokens.get(actor.id)}));
 const combat={id:'battle-'+Math.random(),started:true,round,turn,previous:{round:previousRound,turn:previousTurn},combatants,turns:combatants,combatant:combatants[turn]};
 game.combat=combat;return combat;
}
async function holdWrite(actor,filter){
 const blocked=defer(),release=defer(),seen=[];const update=actor.update;
 actor.update=async function(p){
  if(filter(p)){seen.push(p);blocked.resolve();await release.promise;}
  return update.call(this,p);
 };
 return {blocked:blocked.promise,release:release.resolve,seen};
}
test('INT-05 Focus damage and ordinary Focus debit share the same Actor lock',async()=>{
 const w=world();w.a.system.focus.value=30;const gate=await holdWrite(w.a,p=>Object.hasOwn(p,'system.focus.value'));
 const spend=applyFocusTransaction(w.a,{id:'int05-spend',operation:'debit',amount:4},w.gm);await gate.blocked;
 const c=w.card('c',w.source('s'),[w.a],10);
 c.flags[S].damageApplication.entries[0].category='focus';c.flags[S].damageApplication.chatOutcomeRecords[0].category='focus';
 const damage=w.click(c);await tick();assert.equal(w.a.system.focus.value,30);
 gate.release();assert.equal(await spend,true);await damage;assert.equal(w.a.system.focus.value,16);assert.ok(c.getFlag(S,'mmdrResolved'));
});
test('INT-06 Restoring Factor in combat and generic Focus debit are serialized',async()=>{
 const w=world();grant(w.a,'Restoring Factor');w.a.system.focus.value=30;w.a.system.abilities.vig={value:4};
 const combat=combatFor(w);
 const gate=await holdWrite(w.a,p=>Object.hasOwn(p,'flags.'+S+'.restoringFactorTurns'));
 const recovery=processRecurringPowerTurn(combat,{turn:1});await gate.blocked;
 const spend=applyFocusTransaction(w.a,{id:'int06-spend',operation:'debit',amount:5},w.gm);
 await tick();assert.equal(w.a.system.focus.value,30);
 gate.release();await Promise.all([recovery,spend]);assert.equal(w.a.system.focus.value,29);
 await processRecurringPowerTurn(combat,{turn:1});assert.equal(w.a.system.focus.value,29);
});
test('INT-07 narrative Restoring Factor and generic Focus debit must preserve both deltas',async()=>{
 const w=world();grant(w.a,'Restoring Factor');w.a.system.focus.value=30;w.a.system.abilities.vig={value:4};
 const gate=await holdWrite(w.a,p=>p['system.focus.value']===34);
 const recovery=restoreOutsideCombat(w.a);await gate.blocked;
 const spend=applyFocusTransaction(w.a,{id:'int07-spend',operation:'debit',amount:5},w.gm);
 await tick();assert.equal(w.a.system.focus.value,30);gate.release();assert.equal(await recovery,true);assert.equal(await spend,true);
 assert.equal(w.a.system.focus.value,29);
});
test('INT-08 Healing Factor end-turn recovery and confirmed attack damage preserve both Health deltas',async()=>{
 const w=world();grant(w.a,'Healing Factor');w.a.system.health.value=50;w.a.system.abilities.res.value=4;
 const combat=combatFor(w),gate=await holdWrite(w.a,p=>Object.hasOwn(p,'flags.'+S+'.healingFactorTurns'));
 const recovery=processRecurringPowerTurn(combat,{turn:1});await gate.blocked;
 const c=w.card('c',w.source('s'),[w.a],10),damage=w.click(c);await tick();assert.equal(w.a.system.health.value,50);
 gate.release();await Promise.all([recovery,damage]);
 assert.ok(c.getFlag(S,'mmdrResolved'));assert.ok(w.a.flags[S].healingFactorTurns.length);
 assert.equal(w.a.system.health.value,44);
});
test('INT-09 Flames of the Faltine end-round tick and confirmed attack damage preserve both Health deltas',async()=>{
 const w=world();w.a.system.health.value=50;
 const combat=combatFor(w,{round:2,turn:0,previousRound:1,previousTurn:1});
 const effect={id:'flames',disabled:false,flags:{[S]:{ongoingPower:{kind:'faltineFlames',combatId:combat.id,appliedRound:1,lastProcessedRound:null,sourceMessageId:'different',sourceRollSignature:'sig'}}},
   async update(p){for(const [k,v] of Object.entries(p))foundry.utils.setProperty(this,k,v);}};
 w.a.effects.push(effect);
 const gate=await holdWrite(w.a,p=>Object.hasOwn(p,'flags.'+S+'.faltineRoundReceipts'));
 const burn=processRecurringPowerTurn(combat,{round:2,turn:0});await gate.blocked;
 const c=w.card('c',w.source('s'),[w.a],10),damage=w.click(c);await tick();assert.equal(w.a.system.health.value,50);
 gate.release();await Promise.all([burn,damage]);
 assert.ok(c.getFlag(S,'mmdrResolved'));assert.ok(w.a.flags[S].faltineRoundReceipts.length);
 assert.equal(w.a.system.health.value,35);
});
const {healOutsideCombat}=await import('../scripts/ongoing-power-effects.mjs');
test('INT-11 narrative Healing Factor and confirmed attack damage preserve both Health deltas',async()=>{
 const w=world();grant(w.a,'Healing Factor');w.a.system.health.value=50;w.a.system.abilities.res.value=4;
 const gate=await holdWrite(w.a,p=>p['system.health.value']===54);
 const recovery=healOutsideCombat(w.a);await gate.blocked;
 const c=w.card('c',w.source('s'),[w.a],10),damage=w.click(c);await tick();assert.equal(w.a.system.health.value,50);
 gate.release();await Promise.all([recovery,damage]);
 assert.ok(c.getFlag(S,'mmdrResolved'));assert.equal(w.a.system.health.value,44);
});
const {activateEnergyAbsorption,pendingAbsorption}=await import('../scripts/energy-absorption-custom.mjs');
test('INT-14 Energy Absorption activation and ordinary Focus debit preserve both expenses',async()=>{
 const w=world();grant(w.a,'Energy Absorption');
 const item=[...w.a.items.values()].find(i=>i.name==='Energy Absorption');
 w.a.system.focus.value=40;w.a.system.attributes={rank:{value:4}};
 const combat=combatFor(w,{round:1,turn:0,previousRound:1,previousTurn:0});
 const tracker={getState:()=>({reactionUsed:0,reactionMax:1}),consumeReaction:async()=>({id:'r'}),refundReaction:async()=>true};
 const gate=await holdWrite(w.a,p=>p['system.focus.value']===25);
 const activating=activateEnergyAbsorption(item,{tracker,tokenDoc:combat.combatant.token});
 await Promise.race([gate.blocked,activating.then(()=>{throw Error('Activation ended before Focus write: '+w.notices.join('; '));})]);
 const spend=applyFocusTransaction(w.a,{id:'int14-spend',operation:'debit',amount:5},w.gm);
 await tick();assert.equal(w.a.system.focus.value,40);gate.release();
 assert.equal(await activating,true);assert.equal(await spend,true);assert.ok(pendingAbsorption(w.a));
 assert.equal(w.a.system.focus.value,20);
});

test('v0317: authenticated owner narrative recovery waits behind confirmed damage; GM derives recovery amount',async()=>{
 const w=world();grant(w.a,'Healing Factor');w.a.system.health.value=50;w.a.system.abilities.res.value=4;
 const gate=await holdWrite(w.a,p=>p.system?.health?.value===40);
 const c=w.card('c',w.source('s'),[w.a],10),damage=w.click(c);await gate.blocked;
 const doc=w.harness.incoming('narrativeRecovery',{actorUuid:w.a.uuid,resource:'health',amount:999},w.owner.id);
 await tick();assert.equal(w.a.system.health.value,50);
 gate.release();await damage;assert.equal((await doc.completion).value,true);
 assert.equal(w.a.system.health.value,44);assert.ok(c.getFlag(S,'mmdrResolved'));
});
test('v0317: narrative authority rejects non-owners, nonexistent power, active combat and wrong resource',async()=>{
 const w=world();grant(w.a,'Healing Factor');w.a.system.health.value=50;w.a.system.abilities.res.value=4;
 const payload={actorUuid:w.a.uuid,resource:'health'};
 assert.equal((await w.harness.incoming('narrativeRecovery',payload,w.other.id).completion).value,false);
 assert.equal((await w.harness.incoming('narrativeRecovery',{...payload,resource:'focus'},w.owner.id).completion).value,false);
 assert.equal((await w.harness.incoming('narrativeRecovery',{...payload,resource:'karma'},w.owner.id).completion).value,false);
 assert.equal((await w.harness.incoming('narrativeRecovery',{...payload,actorUuid:'Actor.missing'},w.owner.id).completion).value,false);
 combatFor(w);
 assert.equal((await w.harness.incoming('narrativeRecovery',payload,w.owner.id).completion).value,false);
 assert.equal(w.a.system.health.value,50);assert.equal(w.chat.length,0);
});
test('v0317: Assistant narrative Focus recovery uses the primary GM queue',async()=>{
 const w=world();grant(w.a,'Restoring Factor');w.a.system.focus.value=30;w.a.system.abilities.vig={value:4};
 const gate=await holdWrite(w.a,p=>p['system.focus.value']===25);
 const debit=applyFocusTransaction(w.a,{id:'assistant-narrative',operation:'debit',amount:5},w.gm);
 await gate.blocked;
 const doc=w.harness.incoming('narrativeRecovery',{actorUuid:w.a.uuid,resource:'focus'},w.assistant.id);
 await tick();assert.equal(w.a.system.focus.value,30);gate.release();assert.equal(await debit,true);
 assert.equal((await doc.completion).value,true);assert.equal(w.a.system.focus.value,29);
});
test('v0317: recovery clicked by player creates private GM request, not local Actor update',async()=>{
 const w=world();grant(w.a,'Healing Factor');w.a.system.health.value=50;w.a.system.abilities.res.value=4;
 globalThis.game.user=w.owner;
 const result=healOutsideCombat(w.a);await tick();
 assert.equal(w.a.system.health.value,50);assert.equal(w.harness.docs.length,1);
 const doc=w.harness.docs[0],q=doc.getFlag(S,'authorityRequest');
 assert.equal(q.kind,'narrativeRecovery');assert.equal(q.recipientId,w.gm.id);assert.deepEqual(doc.whisper,[w.owner.id,w.gm.id]);
 game.user=w.gm;w.harness.deliver(doc,w.owner.id);
 const ack=await doc.completion;assert.equal(ack.value,true);
 game.user=w.owner;w.harness.reply(doc,w.gm.id,ack);
 assert.equal(await result,true);assert.equal(w.a.system.health.value,54);
});
test('v0317: queued narrative action is refused if combat starts while awaiting lock',async()=>{
 const w=world();grant(w.a,'Healing Factor');w.a.system.health.value=50;w.a.system.abilities.res.value=4;
 const gate=await holdWrite(w.a,p=>p.system?.health?.value===40);
 const damage=w.click(w.card('c',w.source('s'),[w.a],10));await gate.blocked;
 const recovery=healOutsideCombat(w.a);await tick();combatFor(w);gate.release();
 await damage;assert.equal(await recovery,false);assert.equal(w.a.system.health.value,40);
});
test('v0317: Energy Absorption revalidates available Focus and refuses after competing debit',async()=>{
 const w=world();grant(w.a,'Energy Absorption');
 const item=[...w.a.items.values()].find(i=>i.name==='Energy Absorption');
 w.a.system.focus.value=20;w.a.system.attributes={rank:{value:4}};combatFor(w,{turn:0});
 let reactions=0;
 const tracker={getState:()=>({reactionUsed:0,reactionMax:1}),consumeReaction:async()=>{reactions++;return true},refundReaction:async()=>{reactions--;return true}};
 const gate=await holdWrite(w.a,p=>p['system.focus.value']===10);
 const debit=applyFocusTransaction(w.a,{id:'competition',operation:'debit',amount:10},w.gm);
 await gate.blocked;const activation=activateEnergyAbsorption(item,{tracker});
 await tick();gate.release();assert.equal(await debit,true);assert.equal(await activation,false);
 assert.equal(w.a.system.focus.value,10);assert.equal(reactions,0);assert.equal(pendingAbsorption(w.a),undefined);
});
test('v0317: rejected Energy Absorption Reaction never debits Focus despite other debit',async()=>{
 const w=world();grant(w.a,'Energy Absorption');
 const item=[...w.a.items.values()].find(i=>i.name==='Energy Absorption');
 w.a.system.focus.value=40;w.a.system.attributes={rank:{value:4}};combatFor(w,{turn:0});
 const reaction=defer(),asked=defer();
 const tracker={getState:()=>({reactionUsed:0,reactionMax:1}),consumeReaction:async()=>{asked.resolve();return reaction.promise;}};
 const activation=activateEnergyAbsorption(item,{tracker});
 await asked.promise;assert.equal(w.a.system.focus.value,40);
 // Spending while awaiting authorization must not deadlock.
 assert.equal(await applyFocusTransaction(w.a,{id:'compensate',operation:'debit',amount:5},w.gm),true);
 reaction.resolve(false);assert.equal(await activation,false);assert.equal(w.a.system.focus.value,35);
 assert.equal(pendingAbsorption(w.a),undefined);
});
test('v0317: offline owner can still recover manually without a GM or authority packet',async()=>{
 const w=world();grant(w.a,'Healing Factor');grant(w.a,'Restoring Factor');
 w.a.system.health.value=50;w.a.system.focus.value=30;w.a.system.abilities.res.value=4;w.a.system.abilities.vig={value:4};
 game.users.activeGM=null;w.gm.active=false;w.assistant.active=false;game.user=w.owner;
 assert.equal(await healOutsideCombat(w.a),true);assert.equal(await restoreOutsideCombat(w.a),true);
 assert.equal(w.a.system.health.value,54);assert.equal(w.a.system.focus.value,34);assert.equal(w.harness.docs.length,0);
});
