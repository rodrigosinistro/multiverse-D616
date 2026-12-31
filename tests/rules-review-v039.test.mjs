import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {readCompendiumItems} from './helpers/read-compendium.mjs';
import {normalizeCustomRule,passivePowerBenefits,CUSTOM_RULES_KEY,CUSTOM_RULES_ENABLED_KEY} from '../scripts/custom-automations.mjs';
import {explicitForcedMovementFlag,movementActionIntent} from '../scripts/movement-concentration.mjs';
import {spiderMovementMode} from '../scripts/spider-movement.mjs';
import {resolvePowerRoll,isUnopposedSignLanguageCheck} from '../scripts/power-rolls.mjs';
import {assessGuardHit,consumeGuard,guardTargetDefense} from '../scripts/elemental-shields.mjs';
import {conditionsForOutcome} from '../scripts/power-conditions.mjs';
const powers=readCompendiumItems('powers');
const power=name=>structuredClone(powers.find(p=>p.name===name));
const lightning=power('Lightning Actions');
let ruleCount=0;
const rule=(name,effects,fields={})=>normalizeCustomRule({id:'r'+(++ruleCount),name:name+' '+ruleCount,enabled:true,trigger:'passivePower',powerName:name,effects:effects.map(effectType=>({effectType})),...fields});
const settings=(rules,extra={})=>({get:(_ns,k)=>({[CUSTOM_RULES_KEY]:rules,[CUSTOM_RULES_ENABLED_KEY]:true,disableAllAutomations:false,...extra})[k]});
const actor=(...items)=>({items,system:{}});
const original=['extraAction','extraReaction','initiativeMarvelM'];
test('Lightning Actions: errata: obsolete duplicate rules give no extra resources; native M remains',()=>{
 const rules=[rule(lightning.name,original),rule(lightning.name,['extraAction','extraReaction','extraAction','extraReaction']),rule(lightning.name,original,{powerSet:lightning.system.powerSet})];
 const b=passivePowerBenefits(actor(lightning,{...lightning,_id:'copy'}),settings(rules));
 assert.equal(b.extraActions,0);assert.equal(b.extraReactions,0);assert.equal(b.marvelM,true);assert.equal(b.initiativeEdge,false);
});
test('Lightning Actions: legacy effects are ignored; independently configured Edge and unrelated passives are preserved',()=>{
 const other={type:'power',name:'Independent Power',system:{powerSet:'Other'}};
 const rules=[rule(lightning.name,['extraAction']),rule(lightning.name,['extraReaction']),rule(lightning.name,['initiativeMarvelM']),rule(lightning.name,['initiativeEdge']),rule(other.name,['extraAction','extraReaction'])];
 const b=passivePowerBenefits(actor(lightning,other),settings(rules));
 assert.equal(b.extraActions,1);assert.equal(b.extraReactions,1);assert.equal(b.marvelM,true);assert.equal(b.initiativeEdge,true);
});
test('Lightning Actions: native initiative is independent of Central, lost when the power is removed',()=>{
 const ruleOn=rule(lightning.name,original);
 for(const b of [passivePowerBenefits(actor(lightning),settings([])),passivePowerBenefits(actor(lightning),settings([{...ruleOn,enabled:false}])),passivePowerBenefits(actor(lightning),settings([ruleOn],{[CUSTOM_RULES_ENABLED_KEY]:false}))]){
  assert.equal(b.extraActions,0);assert.equal(b.extraReactions,0);assert.equal(b.marvelM,true);assert.equal(b.initiativeEdge,false);
 }
 assert.equal(passivePowerBenefits(actor(),settings([ruleOn])).marvelM,false);
});
test('Foundry v14: deprecated own/inherited forced accessor is never invoked by either movement path',()=>{
 let called=0;
 const deprecated=()=>{called++;throw new Error('deprecated accessor');};
 const own=Object.defineProperty({method:'dragging'},'forced',{get:deprecated});
 const inherited=Object.assign(Object.create(Object.defineProperty({},'forced',{get:deprecated})),{method:'keyboard'});
 const owner={isGM:false};
 for(const operation of [own,inherited]){
  assert.equal(explicitForcedMovementFlag(operation),false);
  assert.equal(movementActionIntent({operation,user:owner,owned:true}),'voluntary');
  assert.equal(spiderMovementMode({movementAction:'walk'},operation),'run');
 }
 assert.equal(called,0);
});
test('explicit forced movements, system flags and movement intent classification survive the compatibility fix',()=>{
 assert.equal(explicitForcedMovementFlag({forced:true}),true);
 assert.equal(explicitForcedMovementFlag({forced:false}),false);
 for(const movement of [{forced:true},{d616GroupForced:true},{d616VehicleSync:true},{method:'push'},{method:'knockback'}])assert.equal(movementActionIntent({movement}),'forced');
 assert.equal(spiderMovementMode({movementAction:'walk'},{forced:true}),null);
 assert.equal(movementActionIntent({movement:{method:'api',constrained:false}}),'review');
 assert.equal(movementActionIntent({movement:{method:'undo'}}),'administrative');
});
test('canonical Sign Language has no invented target number, no defense (no damage), preserves an explicit GM TN',()=>{
 const sign=power('Understand Sign Language'),r=resolvePowerRoll(sign);
 assert.equal(r.ability,'log');assert.equal(r.targetNumber,0);assert.equal(r.checkOnly,true);assert.equal(r.attack,false);assert.ok(!r.attackTarget);
 assert.equal(isUnopposedSignLanguageCheck(sign),true);
 sign.system.rollTargetNumber=19;
 assert.equal(resolvePowerRoll(sign).targetNumber,19);
 assert.equal(isUnopposedSignLanguageCheck(sign),true);
 sign.system.attackTarget='vig';
 assert.equal(isUnopposedSignLanguageCheck(sign),false);
 sign.system.powerSet='Other';
 assert.equal(isUnopposedSignLanguageCheck(sign),false);
});
test('Sign Language freezes an empty target selection without collecting or modifying live targets; other reviewed powers keep their selection',()=>{
 const code=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
 const statement=code.match(/const lockedPowerTargets=(.*?);/)[1];
 let calls=0;
 // The production statement's this is supplied with Function#call.
 const evaluateReal=(item,reviewedSelection)=>runInNewContext('(function(){return '+statement+';}).call(thisArg)',{thisArg:item,isUnopposedSignLanguageCheck,reviewedSelection,mmD616CollectLocalTargets:()=>{calls++;return [{uuid:'marked'}];},powerRoll:resolvePowerRoll(item)});
 assert.equal(evaluateReal(power('Understand Sign Language'),false).length,0);
 assert.equal(calls,0);
 assert.equal(evaluateReal(power('Speed Blast'),true)[0].uuid,'marked');
 assert.equal(calls,1);
 assert.equal(evaluateReal(power('Speed Blast'),false),null);
 assert.match(code,/systemFlags\.targets=targets;\s*systemFlags\.powerTargetSelection=\{version:1,frozen:true\}/);
});
test('old Elemental and Telekinetic Barrier rule: absorbs entire hit, destroys only above threshold, removes only matching effect',async()=>{
 for(const name of ['Elemental Barrier','Telekinetic Barrier']){
  const guard={name,threshold:10,effect:{id:'guard'}};
  const target={effects:[guard.effect,{id:'other'}],system:{abilities:{ego:{defense:15},log:{defense:18}}},async deleteEmbeddedDocuments(type,ids){assert.equal(type,'ActiveEffect');this.effects=this.effects.filter(e=>!ids.includes(e.id));}};
  assert.equal(guardTargetDefense(target,guard),name.startsWith('Telekinetic')?18:15);
  for(const damage of [9,10,11]){
   const r=assessGuardHit(damage,guard);
   assert.equal(r.threshold,10);assert.equal(r.blocked,true);assert.equal(r.damageToTarget,0);assert.equal(r.destroyed,damage>10);
   await consumeGuard(target,guard,r);
   assert.equal(target.effects.length,damage>10?1:2);
  }
  assert.deepEqual(target.effects,[{id:'other'}]);
  assert.equal(assessGuardHit(11,guard,{allowOverflow:true}).damageToTarget,1);
 }
});
test('Speed Blast actual compendium: opposed Agility check, never caster Prone; success and Fantastic conditions on victim',()=>{
 const item=power('Speed Blast'),roll=resolvePowerRoll(item);
 assert.equal(roll.ability,'agl');assert.equal(roll.attackTarget,'agl');assert.equal(roll.checkOnly,true);assert.equal(roll.attack,false);
 assert.deepEqual(conditionsForOutcome(item.name,{success:true,fantastic:false}).map(c=>c.status),['stunned']);
 assert.deepEqual(conditionsForOutcome(item.name,{success:true,fantastic:true}).map(c=>c.status),['stunned','prone']);
 assert.deepEqual(conditionsForOutcome(item.name,{success:true,fantastic:true},{self:true}),[]);
 assert.deepEqual(conditionsForOutcome(item.name,{success:false,fantastic:false}),[]);
});
