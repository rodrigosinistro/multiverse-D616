import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {readCompendiumItems} from './helpers/read-compendium.mjs';
import {reviewedPowerTargetRule,powerTargetSelectionOptions,validatePowerTargets,validatePowerRecipients,validatePowerDamageRecipients} from '../scripts/power-target-rules.mjs';
import {resolveItemRange,evaluateAttackTargets,confirmAttackPreflight,currentReviewedAttackSnapshot} from '../scripts/combat-preflight.mjs';
import {rangeSnapshot,rangeRequestContext} from '../scripts/combat-preflight-approval.mjs';
const S='multiverse-d616';
const powers=readCompendiumItems('powers');
const table=[
 ['Spider-Strike','Spider-Powers',1,2,1],
 ['Fast Strikes','Martial Arts',1,2,1],
 ['Fast Attacks','Melee Weapons',1,2,1],
 ['Furious Attacks','Melee Weapons',1,2,1],
 ['Weapons Blazing','Ranged Weapons',1,2,null],
 ['Flying Double Kick','Martial Arts',2,2,1],
 ['Snap Shooting','Ranged Weapons',1,2,null],
 ['Chain Strikes','Martial Arts',1,1,1],
 ['Crushing Grip','Martial Arts',1,1,1],
 ['Crushing Grip','Super-Strength',1,1,1],
 ['Spin & Throw','Martial Arts',1,1,1],
 ['Telekinetic Crush','Telekinesis',1,1,null,false],
 ['Banging Heads','Martial Arts',2,2,1],
 ['Banging Heads','Super-Strength',2,2,1],
 ['Slow-Motion Shoot-Dodge','Ranged Weapons',1,2,null],
 ['Double Tap','Ranged Weapons',1,1,2],
 ['Telekinetic Attack','Telekinesis',1,1,15],
 ['Penance Stare','Magic',1,1,9],
 ['Hellfire Chains','Magic',null,null,30,true],
 ['Flare','Illusion',null,null,5,false],
 ['Flare','Magic',null,null,5,false],
 ['Venom Burst','Spider-Powers',null,null,5,false],
 ['Thunder','Weather Control',null,null,10,false],
 ['Supernova','Elemental Control',null,null,10,false],
 ['Dance of Death','Ranged Weapons',null,null,5,true],
 ['Orchestra of Overkill','Ranged Weapons',null,null,10,true],
 ['Ground-Shaking Stomp','Super-Strength',null,null,4,false],
 ['Sniping','Ranged Weapons',1,1,null]
];
const get=(name,set)=>powers.find(p=>p.name===name&&(!set||p.system.powerSet===set));
function fixture(name,set,{disabled=false,isGM=true,positions=[1,1,3]}={}){
 const scene={id:'s',grid:{size:100,distance:5,type:1},tokens:new Map()};
 const actor={id:'caster',uuid:'Actor.caster',name:'Caster',system:{reach:1,attributes:{rank:{value:3}}},effects:[],items:new Map(),testUserPermission:()=>true};
 function token(id,x,otherActor){const t={id,uuid:'Scene.s.Token.'+id,name:id,parent:scene,x:x*100,y:0,width:1,height:1,elevation:0,actor:otherActor??{id,uuid:'Actor.'+id,effects:[]}};scene.tokens.set(id,t);return t;}
 const source=token('caster',0,actor),targets=positions.map((x,n)=>token('t'+n,x));
 const item={...get(name,set),id:'owned',actor};assert.ok(item._id,name);actor.items.set(item.id,item);
 let warnings=[],dialogs=[],decisions=[];
 const select=(...ts)=>{globalThis.game.user.targets=new Set(ts);};
 globalThis.game={user:{isGM,id:isGM?'gm':'player',targets:new Set(targets)},settings:{get:()=>disabled},scenes:new Map([[scene.id,scene]]),actors:new Map([[actor.id,actor]])};
 globalThis.canvas={ready:true,scene,grid:{size:100},tokens:{placeables:[source,...targets]}};
 globalThis.foundry={canvas:{geometry:{PointSourcePolygon:{testCollision:()=>false}}},applications:{api:{DialogV2:{wait:async d=>{dialogs.push(d);return decisions.shift();}}}}};
 globalThis.ui={notifications:{warn:s=>warnings.push(s)}};
 const run=(ts=targets,opts={})=>evaluateAttackTargets({item,actor,source,targets:ts,scene,grid:canvas.grid,...opts});
 const preflight=opts=>confirmAttackPreflight(item,{attackTarget:item.system.attackTarget},opts);
 return {item,actor,scene,source,targets,select,run,preflight,warnings,dialogs,decisions};
}
test('all 28 audited identities resolve, no accidental expansion by name alone',()=>{
 assert.equal(powers.filter(reviewedPowerTargetRule).length,table.length);
 assert.equal(table.length,28);
 for(const [name,set] of table)assert.ok(reviewedPowerTargetRule(get(name,set)),name+' '+set);
 const p=get('Spider-Strike');
 assert.equal(reviewedPowerTargetRule({...p,system:{...p.system,powerSet:'Custom'}}),null);
 assert.equal(reviewedPowerTargetRule({...p,type:'weapon'}),null);
});
for(const [name,set,min,max,limit,sight] of table){
 test(name+' / '+set+' — real compendium target limits and distance boundaries',()=>{
  const f=fixture(name,set),p=f.item;
  const rule=reviewedPowerTargetRule(p);
  assert.equal(rule.min,min);assert.equal(rule.max,max);
  for(let n=0;n<=4;n++){
   const refs=Array.from({length:n},(_,i)=>({uuid:'Scene.s.Token.test'+i}));
   assert.equal(validatePowerTargets(p,refs).ok,max===null||n>=min&&n<=max,name+' count '+n);
  }
  if(max!==null){
   assert.equal(validatePowerTargets(p,[{uuid:'a'},{uuid:'a'}]).ok,false);
   assert.equal(validatePowerTargets(p,[{uuid:''}]).ok,false);
   const original=Array.from({length:max},(_,i)=>({uuid:'t'+i}));
   assert.equal(validatePowerRecipients(p,original,[{targetUuid:'t0'}]).ok,true);
   assert.equal(validatePowerRecipients(p,original,[{targetUuid:'extra'}]).ok,false);
   assert.equal(validatePowerRecipients(p,[...original,{uuid:'extra'}],[{targetUuid:'t0'}]).ok,false);
  }
  if(max===null){
   assert.equal(validatePowerRecipients(p,['a','b'],[{targetUuid:'a'}]).ok,true);
   assert.equal(validatePowerRecipients(p,['a','b'],[{targetUuid:'extra'}]).ok,false);
   assert.equal(validatePowerRecipients(p,[],[{targetUuid:'extra'}]).ok,false);
  }
  if(limit===null){assert.equal(resolveItemRange(p,f.actor).type,'unknown');return;}
  const [a,b]=f.targets;a.x=100*limit;b.x=100*(limit+1);
  const [at,over]=f.run([a,b]);
  assert.equal(at.limit,limit,name);
  assert.equal(at.distance,limit);assert.equal(at.warning.length,0);
  assert.match(over.warning.join(),/fora do alcance/);
  if(sight!==undefined){
   const blocked=f.run([a],{polygonClass:{testCollision:()=>true}})[0];
   assert.equal(blocked.sight,sight?'blocked':'not-checked');
   assert.equal(blocked.warning.some(w=>w.includes('linha de visão')),sight);
  }
 });
}
test('mandatory cardinality is independent of default combat intelligence, including bonuses',async()=>{
 const f=fixture('Spider-Strike',undefined,{disabled:true});let approvals=0;
 assert.equal((await f.preflight({requestApproval:async()=>{approvals++;return true;}})).ok,false);
 assert.equal(f.dialogs.length+approvals,0);assert.equal(f.warnings.length,1);
 f.select(f.targets[0]);assert.equal((await f.preflight()).ok,true);
 f.select();assert.equal((await f.preflight()).ok,false);
 for(const name of ['Chain Strikes','Fast Attacks','Weapons Blazing','Slow-Motion Shoot-Dodge']){
  const p=get(name);assert.deepEqual(powerTargetSelectionOptions(p,{bonus:true}),{minTargets:1,maxTargets:1,requireTargets:true});
  assert.equal(validatePowerTargets(p,['a','b'],{bonus:true}).ok,false);
 }
});
test('out-of-range request is private; denied or stale player authorization never succeeds',async()=>{
 const f=fixture('Spider-Strike',undefined,{isGM:false});const [a,,c]=f.targets;f.select(a,c);
 let count=0;
 const denied=await f.preflight({requestApproval:async ({targets})=>{count++;assert.deepEqual(targets.map(t=>t.id),[a.id,c.id]);return false;}});
 assert.equal(denied.ok,false);assert.equal(count,1);assert.equal(f.dialogs.length,0);
 const accepted=await f.preflight({requestApproval:async()=>true});
 assert.equal(accepted.ok,true);assert.equal(accepted.gmApproved,true);assert.deepEqual(accepted.overridden,[]);
 assert.equal(accepted.scopeSnapshot,currentReviewedAttackSnapshot(f.item));
 c.x+=100;assert.notEqual(accepted.scopeSnapshot,currentReviewedAttackSnapshot(f.item));
 const stale=await f.preflight({requestApproval:async()=>{c.x+=100;return true;}});
 assert.equal(stale.ok,false);
});
test('GM reselect retains exact limits; invalid new counts fail even if UI returns true',async()=>{
 const f=fixture('Flying Double Kick');const [a,b,c]=f.targets;f.select(a,c);
 f.decisions.push('select');
 let called=0;
 const result=await f.preflight({chooseTargets:async (item,options)=>{
   called++;assert.equal(item,f.item);assert.deepEqual(options,{force:true,minTargets:2,maxTargets:2,requireTargets:true});f.select(a,b,c);return true;
 }});
 assert.equal(result.ok,false);assert.equal(called,1);assert.equal(f.warnings.length,1);
 f.select(a,c);f.decisions.push('select');
 const good=await f.preflight({chooseTargets:async()=>{f.select(a,b);return true;}});
 assert.equal(good.ok,true);assert.equal(good.results.length,2);
});
test('GM may explicitly override range but not target count; snapshot includes Rank and Reach',async()=>{
 const f=fixture('Ground-Shaking Stomp');f.targets[0].x=500;f.select(f.targets[0]);
 f.decisions.push('proceed');const r=await f.preflight();
 assert.equal(r.ok,true);assert.equal(r.overridden.length,1);
 f.actor.system.reach=2;assert.notEqual(r.scopeSnapshot,currentReviewedAttackSnapshot(f.item));
 f.actor.system.attributes.rank.value=4;assert.equal(f.run([f.targets[0]])[0].limit,6);
});
test('telekinetic placeholder, explicit values, ranged weapon ambiguity, Sniping minimum and remote area',()=>{
 const f=fixture('Telekinetic Attack');
 assert.equal(resolveItemRange(f.item,f.actor).spaces,15);
 f.item.system={...f.item.system,range:'7 spaces'};assert.equal(resolveItemRange(f.item,f.actor).spaces,7);
 f.item.system.attackRange=4;assert.equal(resolveItemRange(f.item,f.actor).spaces,4);
 f.item.system.attackRange=0;f.item.system.range='depends on object';assert.equal(resolveItemRange(f.item,f.actor).type,'unknown');
 assert.equal(resolveItemRange({...f.item,system:{...f.item.system,powerSet:'Custom',range:'Varies'}},f.actor).type,'unknown');
 const sn=fixture('Sniping');sn.targets[0].x=1900;sn.targets[1].x=2000;
 assert.match(sn.run(sn.targets.slice(0,1))[0].warning.join(),/pelo menos 20/);
 assert.equal(sn.run([sn.targets[1]])[0].warning.length,0);
 assert.equal(reviewedPowerTargetRule(get('Elemental Barrage')),null);
});
test('elevation, footprint, gridless, Dampen and Boost apply to reviewed distances',()=>{
 const f=fixture('Spider-Strike');const a=f.targets[0];a.elevation=5;
 assert.match(f.run([a])[0].warning.join(),/fora do alcance/);
 a.elevation=0;f.source.width=2;a.x=200;assert.equal(f.run([a])[0].distance,1);
 f.actor.system.reach=2;f.actor.effects=[{flags:{[S]:{nativeDampenedPower:{targetItemId:f.item.id}}}}];
 assert.equal(f.run([a])[0].limit,1);
 const q=fixture('Flare','Magic');q.targets[0].x=800;q.scene.grid.type=0;
 q.actor.effects=[{flags:{[S]:{nativeBoostedPower:{targetItemId:q.item.id}}}}];
 const [at]=q.run([q.targets[0]],{grid:{size:100,isGridless:true,measurePath:()=>({spaces:0,distance:40})}});
 assert.equal(at.distance,8);assert.equal(at.limit,10);assert.equal(at.warning.length,0);
 q.actor.effects=[{flags:{[S]:{nativeDampenedPower:{targetItemId:q.item.id}}}}];
 assert.equal(q.run([q.targets[0]])[0].limit,2.5);
});
test('Control Weather still limits reviewed finite distances without double applying reduction',()=>{
 const f=fixture('Double Tap');
 const w={id:'weather',type:'power',name:'Control Weather 1',system:{powerSet:'Weather Control'}};
 f.actor.items.set(w.id,w);
 f.actor.effects=[{flags:{[S]:{concentrationPower:{transient:true,itemId:w.id},nativeLot29Weather:{sceneId:f.scene.id,sourceId:f.source.id,sourceActorUuid:f.actor.uuid,itemId:w.id,level:1,diameter:1}}}}];
 f.targets[0].x=200;const r=f.run([f.targets[0]])[0];
 assert.equal(r.limit,1);assert.match(r.warning.join(),/Control Weather/);
});
test('actual GM approval context rejects excess targets and changed token positions',()=>{
 const f=fixture('Spider-Strike');const [a,b,c]=f.targets;
 const m={speaker:{scene:f.scene.id,token:f.source.id,actor:f.actor.id},author:{id:'player'},flags:{[S]:{}}};
 const request=targets=>{m.flags[S].combatRangeRequest={sceneId:f.scene.id,sourceId:f.source.id,itemId:f.item.id,targets:targets.map(t=>t.id),snapshot:rangeSnapshot(f.scene,f.source,targets,f.item),expires:Date.now()+10000};};
 request([a,b,c]);assert.equal(rangeRequestContext(m),null);
 request([a,b]);assert.ok(rangeRequestContext(m));b.x+=100;assert.equal(rangeRequestContext(m),null);
});
test('damage receipt validation uses the full original attack and rejects a new recipient',()=>{
 const f=fixture('Flying Double Kick');const [a,b,c]=f.targets;
 const flags={itemId:f.item.id,targets:[a,b].map(t=>({uuid:t.uuid}))};
 const src={speaker:{scene:f.scene.id,token:f.source.id,actor:f.actor.id},getFlag:(_,k)=>flags[k]};
 assert.equal(validatePowerDamageRecipients(src,[{targetUuid:a.uuid}]).ok,true);
 assert.equal(validatePowerDamageRecipients(src,[{targetUuid:c.uuid}]).ok,false);
 flags.targets.push({uuid:c.uuid});
 assert.equal(validatePowerDamageRecipients(src,[{targetUuid:a.uuid}]).ok,false);
});
test('actual damage-confirmation guard runs before any HP/Focus damage application',async()=>{
 const f=fixture('Spider-Strike'),[a,b,c]=f.targets;
 const flags={itemId:f.item.id,targets:[a,b,c].map(t=>({uuid:t.uuid}))};
 const src={id:'src',speaker:{scene:f.scene.id,token:f.source.id,actor:f.actor.id},getFlag:(_,k)=>flags[k],rolls:[{}]};
 const m={id:'damage',getFlag:(_,k)=>k==='sourceMessageId'?'src':undefined};
 game.messages=new Map([['src',src]]);
 const code=readFileSync(new URL('../scripts/damage-reduction-helper.js',import.meta.url),'utf8');
 const start=code.indexOf('async function confirmDamageMessageLocal('),end=code.indexOf('      if(sourceMessage&&!claimed)',start);
 const pendingDamageCards=new Set();let entries=[{targetUuid:a.uuid}],passed=0;
 const check=vm.runInNewContext('('+code.slice(start,end)+'passed();}finally{pendingDamageCards.delete(message.id);}})',{
  game,ui,MODULE_ID:S,pendingDamageCards,getStructuredEntries:()=>entries,validLot14Counter:()=>true,
  rollSignature:()=>null,damageCardStillCurrent:()=>true,validatePowerDamageRecipients,passed:()=>passed++,messageList:()=>[],damageSourceId:()=>null,authorityGM:()=>null
 });
 // Validation uses the same global game context as the actual runtime.
 await check(m);assert.equal(passed,0);assert.equal(f.warnings.length,1);
 flags.targets.pop();entries=[{targetUuid:c.uuid}];await check(m);assert.equal(passed,0);assert.equal(f.warnings.length,2);
 entries=[{targetUuid:a.uuid}];await check(m);assert.equal(passed,1);assert.equal(pendingDamageCards.size,0);
});
test('Item.roll freezes reviewed targets before deductions, and chat never recaptures those targets',()=>{
 const code=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
 const start=code.indexOf('async roll() {'),initial=code.indexOf('const initialTargetCheck=',start),preflight=code.indexOf('await confirmAttackPreflight',start),prep=code.indexOf('await mmPreSpendFocusForPowerUse',start),lock=code.indexOf('const lockedPowerTargets=',start),concentration=code.indexOf('await handleConcentrationOnUse',start);
 assert.ok(start<initial&&initial<preflight&&preflight<prep&&prep<lock&&lock<concentration);
 assert.match(code.slice(prep,lock),/if\(!checkReviewedSelection\(this\)\)return false/);
 assert.match(code,/systemFlags\.powerTargetSelection=\{version:1,frozen:true\}/);
 assert.match(code,/!messageData\.flags\?\.\[M616_SYSTEM_ID\]\?\.powerTargetSelection\?\.frozen/);
});
