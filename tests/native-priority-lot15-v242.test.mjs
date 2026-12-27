import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calculatePowerDamage} from '../scripts/power-fantastic-damage.mjs';
import {validSnapShootingTargets} from '../scripts/power-target-rules.mjs';
const opts={marvelDie:4,damageMultiplier:4,ability:3,damageReduction:1,enabled:true};
const heroic={items:[{type:'tag',name:'Heroic'}]};
test('Penance Stare halves ordinary and Fantastic damage only for Heroic tag, raw and adjusted',()=>{
 const f=(powerName,targetActor,fantastic)=>calculatePowerDamage({...opts,powerName,targetActor,fantastic});
 assert.equal(f('Penance Stare',heroic,false).damage,8);assert.equal(f('Penance Stare',heroic,false).rawDamage,10);assert.equal(f('Penance Stare',heroic,true).damage,15);assert.equal(f('Penance Stare',heroic,true).rawDamage,19);assert.equal(f('Penance Stare',{items:[{type:'trait',name:'Heroic'}]},true).damage,30);assert.equal(f('Smash',heroic,true).damage,30);
});
test('Snap Shooting requires one or two distinct targets, both use existing damage factors',()=>{
 assert.equal(validSnapShootingTargets([]),false);assert.equal(validSnapShootingTargets([{uuid:'a'}]),true);assert.equal(validSnapShootingTargets([{uuid:'a'},{uuid:'b'}]),true);assert.equal(validSnapShootingTargets(['a','a']),false);assert.equal(validSnapShootingTargets(['a','b','c']),false);
 assert.equal(calculatePowerDamage({...opts,powerName:'Snap Shooting'}).damage,8);assert.equal(calculatePowerDamage({...opts,powerName:'Snap Shooting',fantastic:true}).damage,15);
});
test('Molecular selection offers only map centre and cancel, no actor list',()=>{
 const s=readFileSync(new URL('../scripts/native-priority-lot13.mjs',import.meta.url),'utf8');const part=s.slice(s.indexOf('if(isMolecular(item)){'),s.indexOf('const radius=2*dampenFactor(item)'));
 assert.match(part,/Selecionar centro no mapa/);assert.doesNotMatch(part,/candidates\.map|objectUuid:/);assert.match(part,/captureCanvasCircle/);assert.match(part,/molecularWithinReach/);
});
