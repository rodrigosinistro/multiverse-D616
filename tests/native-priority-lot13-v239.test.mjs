import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolvePowerRoll} from '../scripts/power-rolls.mjs';
import {damageSnapshot,lot13DamageEntry,molecularTargets,molecularPointObject,molecularWithinReach,lot13CanceledEntry,inspectLot13Source,confirmLot13} from '../scripts/native-priority-lot13.mjs';
import {rollSignature} from '../scripts/multi-target-combat.mjs';
const S='multiverse-d616';
const items=JSON.parse(readFileSync(new URL('./fixtures/catalog-v302/powers.json',import.meta.url))).items;
const power=n=>({...items.find(p=>p.name===n),id:n});
function actor(id,dr=0){return {id,uuid:`Actor.${id}`,name:id,items:new Map(),effects:[],system:{reach:1,healthDamageReduction:dr,abilities:{mle:{value:3,defense:13},agl:{value:2,defense:12},ego:{value:3,defense:13}}},async toggleStatusEffect(k,o){this.status={k,...o};}};}
function setup(){const scene={id:'s',grid:{size:100},tokens:new Map()};const add=(id,x,dr=0)=>{const a=actor(id,dr),t={id,actor:a,parent:scene,x:x*100,y:0,width:1,height:1,name:id};scene.tokens.set(id,t);return t;};const caster=add('caster',0),attacker=add('attacker',1,2),object=add('object',1),near=add('near',3,2),far=add('far',4);const messages=new Map(),posts=[];globalThis.canvas={scene,grid:{size:100}};globalThis.game={user:{id:'gm',isGM:true},users:[{id:'gm',isGM:true}],scenes:new Map([['s',scene]]),messages,combat:{started:true,id:'c',round:1,turn:1},settings:{get:()=>false}};globalThis.ChatMessage={create:async m=>{posts.push(m);return {id:`p${posts.length}`};}};return {scene,caster,attacker,object,near,far,messages,posts};}
const pos='c:1:1';
function roll(total,face=4){return {total,terms:[{rolls:[{dice:[{results:[{result:3,active:true}]}]},{dice:[{results:[{result:face,active:true}]}]},{dice:[{results:[{result:3,active:true}]}]}]}]};}
function msg(id,speaker,flags,r){return {id,speaker,flags:{[S]:flags},rolls:r?[r]:[],getFlag(ns,k){return this.flags[ns]?.[k];},async setFlag(ns,k,v){this.flags[ns][k]=v;}};}
function source(f,{kind='close',total=8,face=4}={}){const item={id:'weapon',name:'weapon',type:'weapon',system:{attackKind:kind,attackTarget:kind==='close'?'mle':'agl'}};f.attacker.actor.items.set(item.id,item);const m=msg('source',{scene:'s',token:'attacker'},{itemId:item.id,ability:kind==='close'?'mle':'agl',attackTarget:item.system.attackTarget,damageType:'health',damageMultiplier:{finalDM:5},nativeLot13AbilityDamage:3,nativeLot13Position:pos,targets:[{uuid:'Scene.s.Token.caster'}]},roll(total,face));f.messages.set(m.id,m);return m;}
function request(f,name,kind,sourceMsg,r,extra={}){const item=power(name);f.caster.actor.items.set(item.id,item);return msg('request',{scene:'s',token:'caster'},{itemId:item.id,ability:kind==='blink'?'ego':'mle',damageMultiplier:{finalDM:4},nativeLot13AbilityDamage:3,nativeLot13:{version:1,itemId:item.id,sceneId:'s',casterId:'caster',position:pos,kind,...(sourceMsg?{sourceId:sourceMsg.id,signature:rollSignature(sourceMsg.rolls[0]),attackTotal:sourceMsg.rolls[0].total}:{}),...extra},...(kind==='molecular'?{targets:[{uuid:'Scene.s.Token.object'}]}:{})},r);}
test('Blink Defense uses Ego and inherent Edge; Molecular check cannot invoke ordinary damage',()=>{const b=resolvePowerRoll(power('Blink Defense')),m=resolvePowerRoll(power('Molecular Destabilization'));assert.equal(b.ability,'ego');assert.equal(b.edgeMode,'edge');assert.equal(b.checkOnly,true);assert.equal(m.ability,'mle');assert.equal(m.checkOnly,true);assert.equal(m.attack,false);});
test('Damage entries reuse DM and RD; Fantastic Molecular ignores RD, half rounds upward',()=>{const f=setup(),s={marvelDie:4,damageMultiplier:5,abilityDamage:3,flatBonus:0};assert.equal(lot13DamageEntry(f.scene,f.near,s).damage,15);assert.equal(lot13DamageEntry(f.scene,f.near,s,{fantastic:true,ignoreDR:true}).damage,46);assert.equal(lot13DamageEntry(f.scene,f.near,s,{half:true}).damage,8);});
test('Molecular radius excludes caster and object; exact edge included',()=>{const f=setup();assert.deepEqual(molecularTargets(f.scene,f.object,f.caster).map(t=>t.id),['attacker','near']);assert.deepEqual(molecularTargets(f.scene,f.object,f.caster,1).map(t=>t.id),['attacker']);});
test('Reverse requires stance and a miss in current turn; creates one damage card and applies prone',async()=>{const f=setup(),s=source(f),item=power('Reverse-Momentum Throw');assert.equal(inspectLot13Source(item,s,f.scene,f.caster),null);const stance={...power('Defense Stance')};f.caster.actor.items.set(stance.id,stance);f.caster.actor.effects=[{flags:{[S]:{concentrationPower:{transient:true,itemId:stance.id}}}}];assert.ok(inspectLot13Source(item,s,f.scene,f.caster));assert.equal(inspectLot13Source(item,s,f.scene,f.caster,{position:'c:1:2'}),null);const r=request(f,item.name,'reverse',s);assert.equal(await confirmLot13(r),true);assert.equal(f.attacker.actor.status.k,'mmrpg.prone');assert.equal(f.posts[0].flags[S].damageApplication.entries[0].damage,8);assert.equal(await confirmLot13(r),false);assert.equal(inspectLot13Source(item,s,f.scene,f.caster),null);});
test('Blink: success cancels original only, no damage on normal success; failure leaves attack intact',async()=>{let f=setup(),s=source(f,{kind:'ranged',total:14});let r=request(f,'Blink Defense','blink',s,roll(15));assert.equal(await confirmLot13(r),true);assert.equal(lot13CanceledEntry(s,{targetUuid:'Scene.s.Token.caster'}),true);assert.equal(lot13CanceledEntry(s,{targetUuid:'Scene.s.Token.near'}),false);assert.equal(f.posts.length,1);f=setup();s=source(f,{kind:'ranged',total:14});r=request(f,'Blink Defense','blink',s,roll(10));await confirmLot13(r);assert.equal(lot13CanceledEntry(s,{targetUuid:'Scene.s.Token.caster'}),false);});
test('Blink Fantastic redirects using defensive Marvel die; stale original rejected',async()=>{const f=setup(),s=source(f,{kind:'ranged',total:14,face:2}),r=request(f,'Blink Defense','blink',s,roll(17,1));await confirmLot13(r);const e=f.posts[0].flags[S].damageApplication.entries[0];assert.equal(e.targetUuid,'Scene.s.Token.attacker');assert.equal(e.marvelDie,6);assert.equal(e.damage,42);const g=setup(),old=source(g,{kind:'ranged',total:14}),req=request(g,'Blink Defense','blink',old,roll(17,1));old.rolls[0]=roll(16);await assert.rejects(confirmLot13(req),/alterado/);});
test('Molecular resolves object hit once; Fantastic ignores Health RD, miss posts no damage',async()=>{let f=setup(),r=request(f,'Molecular Destabilization','molecular',null,roll(17,1),{objectUuid:'Scene.s.Token.object'});await confirmLot13(r);let entries=f.posts[0].flags[S].damageApplication.entries;assert.equal(entries.length,2);assert.ok(entries.every(e=>e.damage===54&&e.damageReduction===0));assert.equal(await confirmLot13(r),false);f=setup();r=request(f,'Molecular Destabilization','molecular',null,roll(5),{objectUuid:'Scene.s.Token.object'});await confirmLot13(r);assert.equal(f.posts.length,1);assert.equal(f.posts[0].flags,undefined);});
test('Reverse preserves Fantastic face on a failed attack, and basic Melee is eligible',async()=>{const f=setup(),s=source(f,{total:9,face:1});s.flags[S].nativeLot13BasicAttack=true;delete s.flags[S].itemId;s.flags[S].nativeLot13BasicDM=5;const stance=power('Defense Stance');f.caster.actor.items.set(stance.id,stance);f.caster.actor.effects=[{flags:{[S]:{concentrationPower:{transient:true,itemId:stance.id}}}}];const r=request(f,'Reverse-Momentum Throw','reverse',s);await confirmLot13(r);assert.equal(f.posts[0].flags[S].damageApplication.entries[0].damage,21);});

test('Molecular scenery point does not require a token or a victim marked as the object',async()=>{
 const f=setup(),p={x:150,y:50},obj=molecularPointObject(f.scene,p);
 assert.ok(molecularWithinReach(f.scene,f.caster,obj,true));
 assert.equal(molecularWithinReach(f.scene,f.caster,molecularPointObject(f.scene,{x:250,y:50}),true),false);
 const r=request(f,'Molecular Destabilization','molecular',null,roll(17,1),{point:p,objectDefense:10});
 r.flags[S].targets=[{uuid:'Scene.s.Token.near'},{uuid:'Scene.s.Token.far'}];
 r.flags[S].powerTargetNumber=10;
 assert.equal(await confirmLot13(r),true);
 const entries=f.posts[0].flags[S].damageApplication.entries;
 assert.deepEqual(entries.map(e=>e.targetUuid),['Scene.s.Token.attacker','Scene.s.Token.object','Scene.s.Token.near']);
 assert.ok(entries.every(e=>e.damage===54&&e.damageReduction===0));
});
test('Molecular scenery fails without correct TN or when beyond Reach; miss produces no damage card',async()=>{
 let f=setup(),r=request(f,'Molecular Destabilization','molecular',null,roll(5),{point:{x:150,y:50},objectDefense:10});r.flags[S].powerTargetNumber=11;
 await assert.rejects(confirmLot13(r),/Defesa/);
 r.flags[S].powerTargetNumber=10;await confirmLot13(r);assert.equal(f.posts.length,1);assert.equal(f.posts[0].flags,undefined);
 f=setup();r=request(f,'Molecular Destabilization','molecular',null,roll(17),{point:{x:450,y:50},objectDefense:10});r.flags[S].powerTargetNumber=10;
 await assert.rejects(confirmLot13(r),/Reach/);
});

test('Telespot automatic deflection cancels a normal hit, never a Fantastic hit',async()=>{
 let f=setup(),s=source(f,{kind:'ranged',total:16,face:4}),r=request(f,'Telespot','telespot',s,null,{mode:'deflect'});
 assert.equal(await confirmLot13(r),true);assert.equal(lot13CanceledEntry(s,{targetUuid:'Scene.s.Token.caster'}),true);assert.equal(await confirmLot13(r),false);
 f=setup();s=source(f,{kind:'ranged',total:16,face:1});r=request(f,'Telespot','telespot',s,null,{mode:'deflect'});await assert.rejects(confirmLot13(r),/Fantástico/);assert.equal(lot13CanceledEntry(s,{targetUuid:'Scene.s.Token.caster'}),false);
});
test('Telespot redirects to original attacker using original Marvel die, not defender die',async()=>{
 const f=setup();f.caster.actor.system.attributes={rank:{value:2}};const s=source(f,{kind:'ranged',total:16,face:4}),r=request(f,'Telespot','telespot',s,roll(17,1),{mode:'redirect',redirectId:'attacker'});r.flags[S].targets=[{uuid:'Scene.s.Token.attacker'}];
 assert.equal(await confirmLot13(r),true);const e=f.posts[0].flags[S].damageApplication.entries[0];assert.equal(e.marvelDie,4);assert.equal(e.damage,30);assert.equal(e.rawDamage,46);assert.equal(lot13CanceledEntry(s,{targetUuid:'Scene.s.Token.caster'}),true);
});
test('Telespot failed redirect preserves the original hit; original Fantastic damage is retained',async()=>{
 let f=setup();f.caster.actor.system.attributes={rank:{value:2}};let s=source(f,{kind:'ranged',total:16,face:4}),r=request(f,'Telespot','telespot',s,roll(7,2),{mode:'redirect',redirectId:'attacker'});r.flags[S].targets=[{uuid:'Scene.s.Token.attacker'}];await confirmLot13(r);assert.equal(f.posts.length,1);assert.equal(lot13CanceledEntry(s,{targetUuid:'Scene.s.Token.caster'}),false);
 f=setup();f.caster.actor.system.attributes={rank:{value:2}};s=source(f,{kind:'ranged',total:16,face:1});r=request(f,'Telespot','telespot',s,roll(16,2),{mode:'redirect',redirectId:'attacker'});r.flags[S].targets=[{uuid:'Scene.s.Token.attacker'}];await confirmLot13(r);assert.equal(f.posts[0].flags[S].damageApplication.entries[0].damage,42);
});
