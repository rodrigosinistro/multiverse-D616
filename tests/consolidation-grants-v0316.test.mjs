import test from 'node:test';
import assert from 'node:assert/strict';
import {readCompendiumItems,readCompendiumEntries} from './helpers/read-compendium.mjs';
import {samePower,powerIdentity} from '../apps/charactermancer/scripts/utils/mmc-power-catalog.mjs';
const data=Object.fromEntries(['powers','traits','tags','origins','occupations'].map(k=>[k,readCompendiumItems(k)]));
const pick=(k,n)=>data[k].find(x=>x.name===n);
const power=(n,s)=>data.powers.find(x=>x.name===n&&(!s||x.system.powerSet===s));
const grant=(kind,parent,type,name)=>pick(kind,parent).system[type].find(x=>x.name===name);
const powerGrants=data.origins.flatMap(o=>o.system.powers??[]);
test('C01: every bundled origin power resolves to its uniquely matching name and set, without duplicates',()=>{
  for(const g of powerGrants){
    const matches=data.powers.filter(p=>powerIdentity(p)===powerIdentity(g));
    assert.equal(matches.length,1,g.name);
    assert.ok(samePower(g,matches[0]),g.name);
    assert.equal(data.powers.filter(p=>samePower(g,p)).length,1,g.name);
  }
});
test('C02: Venom Webcasting matches Spider-Powers, not Macrodimensional Travel',()=>{
  const g=grant('origins','Symbiote: Venom','powers','Webcasting');
  assert.equal(g._id,power('Webcasting','Spider-Powers')._id);
  assert.ok(!samePower(g,power('Macrodimensional Travel','Resize')));
});
test('C03: both Villainous grants have canonical spelling',()=>{
  for(const [kind,name] of [['origins','Alien: Brood'],['occupations','Assassin']]){
    const p=pick(kind,name);
    assert.ok(p.system.tags.some(t=>t.name==='Villainous'));
    assert.ok(!p.system.tags.some(t=>t.name==='Villianous'));
  }
});
test('C04: all five repeatable grant records preserve the multiple flag and unrelated grants stay non-repeatable',()=>{
  const cases=[['Tycoon','traits','Famous'],['Entertainer','traits','Famous'],['Student','tags','Mentor'],['Student','tags','Obligation'],['Law Enforcer','tags','Authority']];
  for(const [occupation,type,name] of cases)assert.equal(grant('occupations',occupation,type,name).system.multiple,true);
  assert.notEqual(grant('occupations','Assassin','tags','Villainous').system.multiple,true);
});
test('C05: all six Mighty 1 grants retain the corrected Rank 2 requirement',()=>{
  const grants=powerGrants.filter(p=>p.name==='Mighty 1');assert.equal(grants.length,6);
  for(const g of grants)assert.equal(g.system.prerequisites,power('Mighty 1','Basic').system.prerequisites);
});
test('C06: both Elemental Protection 2 grants use the current prerequisites',()=>{
  const grants=powerGrants.filter(p=>p.name==='Elemental Protection 2');assert.equal(grants.length,2);
  for(const g of grants)assert.equal(g.system.prerequisites,'Elemental Protection 1, Rank 3');
});
test('C07: both Elemental Protection 2 grants preserve elemental classification',()=>{
  for(const g of powerGrants.filter(p=>p.name==='Elemental Protection 2'))assert.equal(g.system.isElemental,true);
});
test('C22: all legacy grant effects use current v14 data and canonical mechanics, including Military Situational Awareness',()=>{
  let n=0;
  for(const parent of [...data.origins,...data.occupations]){
    for(const type of ['powers','traits','tags']){
      for(const g of parent.system[type]??[]){
        for(const effect of g.effects??[]){
          const match=data[type].find(p=>type==='powers'?powerIdentity(p)===powerIdentity(g):p.name===g.name);
          assert.ok(match,g.name);
          const expected=match.effects.find(e=>e.name===effect.name);assert.ok(expected,g.name);
          assert.ok(effect.system?.changes, g.name);
          assert.deepEqual(effect.system,expected.system,g.name);
          assert.deepEqual(effect.duration,expected.duration,g.name);
          assert.ok(!Object.hasOwn(effect,'changes'),g.name);n++;
        }
      }
    }
  }
  assert.equal(n,20);
});
test('All seven release compendia retain counts; intentional specialized grants and same-name powers survive',()=>{
  assert.deepEqual(Object.values(data).map(d=>d.length),[400,79,62,41,18]);
  assert.equal(readCompendiumItems('items').length,13);
  assert.equal([...readCompendiumEntries('macros-d616').keys()].filter(k=>k.startsWith('!macros!')).length,162);
  assert.equal(data.powers.filter(p=>p.name==='Flare').length,2);
  const variants=data.origins.flatMap(o=>o.system.traits??[]).map(t=>t.name);
  assert.ok(variants.includes('Infector: The Hunger'));
  assert.ok(variants.includes('Signature Attack: Bite'));
});
