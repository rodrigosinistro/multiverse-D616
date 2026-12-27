import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolvePowerRoll,disruptPersonHealthDr} from '../scripts/power-rolls.mjs';
import {calculatePowerDamage,getPowerDamageFactor} from '../scripts/power-fantastic-damage.mjs';
import {conditionsForOutcome,mustConfirmPowerDamage} from '../scripts/power-conditions.mjs';
import {buildItemRollFormula} from '../scripts/roll-formula.mjs';
import {plasmaHealthDr} from '../scripts/godzilla-powers.mjs';
import {applyAdamantiumToHealthDr} from '../scripts/adamantium.mjs';

const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const items=JSON.parse(read('./fixtures/catalog-v302/powers.json')).items;
const power=name=>structuredClone(items.find(i=>i.name===name));
const hit={success:true,fantastic:false};
const ft={success:true,fantastic:true};
const miss={success:false,fantastic:true};

test('L42 Disrupt Person ignores all Health DR on confirmed hit, both ordinary and Fantastic',()=>{
  const item=power('Disrupt Person');assert.equal(item._id,'A70FXgxaGzAv5AcS');
  const base={powerName:item.name,marvelDie:5,damageMultiplier:4,ability:2,enabled:true};
  for(const dr of [0,1,2,4,9]){
    for(const outcome of [hit,ft]){
      const resolved=disruptPersonHealthDr(item,dr,{category:'health',outcome});
      assert.deepEqual(resolved,{effectiveDr:0,ignored:dr,bypass:true});
      const result=calculatePowerDamage({...base,fantastic:outcome.fantastic,damageReduction:resolved.effectiveDr});
      assert.equal(result.damage,outcome.fantastic?44:22);
      assert.equal(result.rawDamage,result.damage);
      assert.equal(result.damageReduction,0);
    }
  }
  assert.equal(calculatePowerDamage({...base,damageReduction:2}).damage,12,'normal RD pipeline remains intact');
});
test('L42 bypass is scoped: not Focus, misses, pending hits, weapons, homonyms or other Phasing powers',()=>{
  const item=power('Disrupt Person'),args={category:'health',outcome:hit};
  for(const [i,params] of [
    [item,{...args,category:'focus'}],[item,{...args,outcome:miss}],
    [item,{...args,outcome:{success:true,pending:true}}],[item,{...args,outcome:undefined}],
    [{...item,type:'weapon'},args],[{...item,system:{...item.system,powerSet:'Basic'}},args],
    [power('Disrupt Nerves'),args],[power('Whirling Frenzy'),args]
  ]) assert.deepEqual(disruptPersonHealthDr(i,3,params),{effectiveDr:3,ignored:0,bypass:false});
  assert.deepEqual(conditionsForOutcome('Disrupt Person',hit),[]);
  assert.deepEqual(conditionsForOutcome('Disrupt Person',miss),[]);
  const rules=conditionsForOutcome('Disrupt Person',ft);
  assert.deepEqual(rules.map(r=>[r.status,r.expires]),[['stunned','round']]);
  assert.ok(mustConfirmPowerDamage('Disrupt Person'));
});
test('L42 other piercing rules are unchanged, including Adamantium and Plasma',()=>{
  const a=applyAdamantiumToHealthDr(4,1,'health','weapon');
  const weapon={type:'weapon',name:'Disrupt Person',system:{powerSet:'Phasing'}};
  assert.equal(disruptPersonHealthDr(weapon,a.effectiveDr,{category:'health',outcome:ft}).effectiveDr,3);
  const p=plasmaHealthDr(4,{meta:{key:'plasma'},outcome:ft,category:'health'});
  assert.equal(p.effectiveDr,2);
  assert.equal(disruptPersonHealthDr(power('Elemental Blast'),p.effectiveDr,{category:'health',outcome:ft}).effectiveDr,2);
});
test('L42 Leaping Leglock keeps the original attacker and target conditions, adds target prone on hits',()=>{
  assert.deepEqual(conditionsForOutcome('Leaping Leglock',hit).map(r=>r.status),['grabbed','prone']);
  assert.deepEqual(conditionsForOutcome('Leaping Leglock',ft).map(r=>r.status),['grabbed','stunned','prone']);
  assert.deepEqual(conditionsForOutcome('Leaping Leglock',ft,{self:true}).map(r=>r.status),['prone']);
  assert.deepEqual(conditionsForOutcome('Leaping Leglock',hit,{self:true}).map(r=>r.status),['prone']);
  assert.deepEqual(conditionsForOutcome('Leaping Leglock',miss),[]);
  assert.deepEqual(conditionsForOutcome('Leaping Leglock',miss,{self:true}),[]);
  assert.equal(conditionsForOutcome('Leaping Leglock',ft).find(r=>r.status==='stunned').expires,'turn');
  assert.ok(mustConfirmPowerDamage('Leaping Leglock'));
});
test('L42 Whirling Frenzy new catalog and exact legacy owned items roll Melee vs Melee without rewriting',()=>{
  const item=power('Whirling Frenzy');assert.equal(item._id,'3M1lf4tmhqJFOo9x');
  assert.equal(item.system.ability,'mle');assert.equal(item.system.attackTarget,'mle');
  const old=structuredClone(item);old.system.ability=old.system.attackTarget='agl';
  const before=structuredClone(old);
  for(const i of [item,old]){
    const r=resolvePowerRoll(i);
    assert.equal(r.ability,'mle');assert.equal(r.attackTarget,'mle');
    assert.ok(r.attack && r.canRoll);assert.equal(r.damageType,'health');
    assert.equal(buildItemRollFormula(i.system.formula,r.ability),'{1d6,1dm,1d6} + @mle.value');
  }
  assert.deepEqual(old,before);
  for(const [i,ability,defense] of [
    [{...old,system:{...old.system,attackTarget:'res'}},'agl','res'],
    [{...old,system:{...old.system,ability:'ego'}},'ego','agl'],
    [{...old,system:{...old.system,powerSet:'Basic'}},'agl','agl'],
    [{...old,type:'weapon'},'agl','agl'],
    [{...old,name:'Custom Whirling Frenzy'},'agl','agl']
  ]){
    const r=resolvePowerRoll(i);assert.equal(r.ability,ability);assert.equal(r.attackTarget,defense);
  }
  assert.equal(getPowerDamageFactor(item.name,{enabled:true}),0.5);
  assert.equal(getPowerDamageFactor(item.name,{enabled:true,fantastic:true}),1);
  assert.equal(items.length,400);
});
test('L42 integrated damage snapshot and card use effective DR, preserve guard pipeline',()=>{
  const main=read('../multiverse-d616.mjs'),helper=read('../scripts/damage-reduction-helper.js');
  assert.ok(main.includes('disruptPersonHealthDr(item,plasma.effectiveDr'));
  assert.equal(main.split('damageReduction:disrupt.effectiveDr').length-1,2);
  assert.ok(main.includes('disruptPersonHealthBypass:true'));
  assert.ok(main.includes('originalDamageReduction: piercing.originalDr'));
  assert.ok(helper.includes('entry?.disruptPersonHealthBypass===true'));
  assert.ok(helper.includes('selectElementalDefense({actor,boundary,mode,category:entry.category})'));
  assert.ok(helper.includes('assessGuardHit(rawAmount,guard'));
  assert.ok(helper.includes('hurledShieldDamageForEntry(entry'));
  assert.ok(helper.includes('entry.disruptPersonIgnored'));
  assert.ok(main.includes('attackTarget: (isMolecular(this)&&lot13Context?.point)?null:(powerRoll.attackTarget ?? null)'));
});
