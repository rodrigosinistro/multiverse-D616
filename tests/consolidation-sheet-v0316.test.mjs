import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {readCompendiumItems} from './helpers/read-compendium.mjs';
import {normalizeItemEffectDurations} from '../scripts/active-effect-v14-compat.mjs';
import {powerIdentity} from '../apps/charactermancer/scripts/utils/mmc-power-catalog.mjs';
const source=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
const script=source.slice(source.indexOf('function d616IsDuplicateActorItem('),source.indexOf('\nclass D616ActorSheetV2Common'));
const drop=new Function('foundry','normalizeItemEffectDurations','powerIdentity',script+';return d616DropActorItem;')({utils:{deepClone:structuredClone}},normalizeItemEffectDurations,powerIdentity);
const data=Object.fromEntries(['powers','traits','tags','origins','occupations'].map(k=>[k,readCompendiumItems(k)]));
const pick=(kind,name)=>data[kind].find(i=>i.name===name);
const p=(name,set)=>data.powers.find(i=>i.name===name&&i.system.powerSet===set);
const fixture=(items=[],editable=true)=>({isEditable:editable,actor:{items:structuredClone(items),system:{defaultElement:'ice'},async createEmbeddedDocuments(type,docs){assert.equal(type,'Item');this.items.push(...structuredClone(docs));return docs}}});
const doc=o=>({toObject(){return structuredClone(o)}});
test('C20: direct drop permits both Flare variants, rejects duplicate of each and respects editability',async()=>{
  const magic=p('Flare','Magic'),illusion=p('Flare','Illusion');const sheet=fixture([magic]);
  assert.ok(await drop(sheet,doc(illusion)));assert.equal(sheet.actor.items.length,2);
  assert.equal(await drop(sheet,doc(illusion)),null);assert.equal(await drop(sheet,doc(magic)),null);
  sheet.isEditable=false;assert.equal(await drop(sheet,doc(p('Mighty 1','Basic'))),null);assert.equal(sheet.actor.items.length,2);
  // The wizard validates rank; authorized manual sheet editing retains its
  // existing adjudication path (e.g. a GM-approved Rank exception).
  sheet.isEditable=true;sheet.actor.system.attributes={rank:{value:3}};
  assert.ok(await drop(sheet,doc(p('Energy Absorption','Basic'))));
});
test('C21: repeatable Traits/Tags can be dropped directly; unrelated nonrepeatable items remain deduplicated',async()=>{
  const famous=pick('traits','Famous'),mentor=pick('tags','Mentor'),villainous=pick('tags','Villainous');
  const sheet=fixture([famous,mentor,villainous]);
  assert.ok(await drop(sheet,doc(famous)));assert.ok(await drop(sheet,doc(mentor)));
  assert.equal(await drop(sheet,doc(villainous)),null);
  assert.equal(sheet.actor.items.filter(i=>i.name==='Famous').length,2);
  assert.equal(sheet.actor.items.filter(i=>i.name==='Mentor').length,2);
});
test('C01/C03/C20/C22: direct Origin import skips existing same-set power, preserves distinct grants and creates v14 effects',async()=>{
  const brood=pick('origins','Alien: Brood');
  const sheet=fixture([p('Mighty 1','Basic'),pick('tags','Villainous')]);
  assert.ok(await drop(sheet,doc(brood)));
  assert.equal(sheet.actor.items.filter(i=>i.name==='Mighty 1').length,1);
  assert.equal(sheet.actor.items.filter(i=>i.name==='Villainous').length,1);
  assert.ok(!sheet.actor.items.some(i=>i.name==='Villianous'));
  const flight=sheet.actor.items.find(i=>i.name==='Flight 1');assert.ok(flight.effects[0].system.changes);
  assert.ok(flight.effects[0].system.changes.some(c=>c.key==='system.movement.flight.noncomFactor'));
  assert.ok(!Object.hasOwn(flight.effects[0],'changes'));
});
test('C04/C21: Occupation grant preserves repeatability and parent remains unique',async()=>{
  const s=fixture([pick('traits','Famous')]);
  assert.ok(await drop(s,doc(pick('occupations','Entertainer'))));
  assert.equal(s.actor.items.filter(i=>i.name==='Famous').length,2);
  assert.equal(s.actor.items.filter(i=>i.name==='Famous').every(i=>i.system.multiple),true);
  assert.equal(await drop(s,doc(pick('occupations','Entertainer'))),null);
});
