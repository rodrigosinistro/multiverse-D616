import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';

const catalog = kind => JSON.parse(readFileSync(new URL(`./fixtures/catalog-v302/${kind}.json`, import.meta.url), 'utf8')).items;
const compendium = kind => parseWrites(readFileSync(new URL(`../packs/mmc-${kind}-v0186/000002.log`, import.meta.url)));
const items = docs => [...docs.entries()].filter(([key])=>key.startsWith('!items!')).map(([,item])=>item);
const byName = (data,name) => {
  const matches=data.filter(d=>d.name===name);
  assert.equal(matches.length,1,name+' must occur exactly once');
  return matches[0];
};

function readVarint(buffer, offset) {
  let value = 0;
  let factor = 1;
  while (true) {
    assert.ok(offset < buffer.length, 'Invalid varint');
    const byte = buffer[offset++];
    value += (byte & 0x7f) * factor;
    if ((byte & 0x80) === 0) return { value, offset };
    factor *= 128;
  }
}
function parseWrites(buffer) {
  const batches = [];
  let fragments = [];
  for (let pos = 0; pos < buffer.length;) {
    const remainingInBlock = 32768 - (pos % 32768);
    if (remainingInBlock < 7) { pos += remainingInBlock; continue; }
    const length = buffer.readUInt16LE(pos + 4);
    const type = buffer[pos + 6];
    pos += 7;
    if (!length && !type) { pos += 32768 - (pos % 32768); continue; }
    assert.ok([1, 2, 3, 4].includes(type), `Invalid record type ${type}`);
    assert.ok(length <= 32768 - (pos % 32768), 'Record crosses a block boundary');
    fragments.push(buffer.subarray(pos, pos + length));
    pos += length;
    if (type === 1 || type === 4) {
      batches.push(Buffer.concat(fragments));
      fragments = [];
    }
  }
  assert.equal(fragments.length, 0, 'Unfinished LevelDB record');
  const documents = new Map();
  for (const batch of batches) {
    const count = batch.readUInt32LE(8);
    let offset = 12;
    for (let i = 0; i < count; i++) {
      const operation = batch[offset++];
      let part = readVarint(batch, offset); offset = part.offset;
      const key = batch.subarray(offset, offset + part.value).toString('utf8'); offset += part.value;
      if (operation === 1) {
        part = readVarint(batch, offset); offset = part.offset;
        const value = JSON.parse(batch.subarray(offset, offset + part.value).toString('utf8'));
        offset += part.value;
        documents.set(key, value);
      } else if (operation === 0) documents.delete(key);
      else assert.fail(`Unexpected LevelDB operation: ${operation}`);
    }
    assert.equal(offset, batch.length, 'Trailing data in WriteBatch');
  }
  return documents;
}


const restored = {
  traits: ['From Range','Hard to Kill','The Hunger'],
  tags: ['Ageless','Allspeak','Media Awareness','Signature Item','Worthy'],
  origins: ['Monstrous: Marvel Zombie','Weird Science: Power Cosmic']
};
const expectedCounts={traits:79,tags:62,origins:41,powers:400,occupations:18,items:13};

test('L45: all canonical catalog entries appear in the packs by ID; Animal remains available',()=>{
  for (const [kind,count] of Object.entries(expectedCounts)) {
    const json=catalog(kind),docs=compendium(kind),records=items(docs);
    assert.equal(records.length,count,kind);
    assert.equal(new Set(records.map(d=>d._id)).size,count,kind+' duplicate ID');
    for (const entry of json) {
      const actual=docs.get('!items!'+entry._id);
      assert.ok(actual,kind+' missing '+entry.name);
      assert.equal(actual.name,entry.name);
      assert.equal(actual.type,entry.type);
    }
  }
  const origins=items(compendium('origins'));
  assert.equal(byName(origins,'Animal')._id,'YcgwAM2mlBlGBF3i');
  assert.equal(catalog('origins').length,40);
});

test('L45: the ten Secret Wars documents retain the full canonical data and IDs',()=>{
  for (const [kind,names] of Object.entries(restored)) {
    const source=catalog(kind),docs=compendium(kind),records=items(docs);
    for (const name of names) {
      const original=byName(source,name);
      const expected={...original,sort:original.sort??0,ownership:original.ownership??{default:0}};
      assert.deepEqual(byName(records,name),expected);
      assert.deepEqual(docs.get('!items!'+original._id),expected);
    }
  }
});

test('L45: Mythic, Asgardian and Olympian origins grant Allspeak once, including when pack overrides the JSON',()=>{
  const source=catalog('origins'),docs=compendium('origins');
  const tag=byName(items(compendium('tags')),'Allspeak');
  assert.equal(tag._id,'9d4a7fe2ca17d47b');
  const merged=new Map(source.map(o=>[o.name.toLowerCase(),o]));
  for (const o of items(docs)) merged.set(o.name.toLowerCase(),o);
  for (const name of ['Mythic','Mythic: Asgardian','Mythic: Olympian']) {
    const expected=byName(source,name),actual=merged.get(name.toLowerCase());
    assert.deepEqual(actual.system.tags,expected.system.tags);
    const grants=actual.system.tags.filter(t=>t._id===tag._id);
    assert.equal(grants.length,1,name);
    assert.deepEqual(grants[0].system,tag.system);
    assert.equal(grants[0]._key,'!items!'+tag._id);
    assert.deepEqual(actual.system.traits,expected.system.traits);
    assert.deepEqual(actual.system.powers,expected.system.powers);
  }
});

test('L45: restored origins retain their granted tags, traits and powers with valid ID references and minimum rank',()=>{
  const docs=compendium('origins'),tags=compendium('tags'),traits=compendium('traits'),powers=compendium('powers');
  const zombie=byName(items(docs),'Monstrous: Marvel Zombie');
  assert.ok(zombie.system.tags.some(t=>t.name==='Deceased'));
  for (const name of ['Hard to Kill','The Hunger']) assert.ok(zombie.system.traits.some(t=>t.name===name));
  const cosmic=byName(items(docs),'Weird Science: Power Cosmic');
  assert.equal(cosmic.system.minimumRank,5);
  assert.equal(cosmic.system.powers.length,1);
  assert.equal(cosmic.system.powers[0].name,'Power Cosmic');
  for (const origin of [zombie,cosmic]) {
    for (const [kind,pack] of [['tags',tags],['traits',traits],['powers',powers]]) {
      for (const ref of origin.system[kind]) {
        // The approved origin specializes the two generic traits while retaining
        // their original IDs. Do not flatten those embedded choices.
        const variants={'Infector: The Hunger':['Infector','The Hunger virus'],'Signature Attack: Bite':['Signature Attack','Bite']};
        const variant=variants[ref.name];
        if (variant) {
          assert.equal(ref.system.restriction,variant[1]);
          assert.equal(pack.get('!items!'+ref._id)?.name,variant[0]);
        } else {
          assert.equal(pack.get('!items!'+ref._id)?.name,ref.name,origin.name+' '+ref.name);
        }
      }
    }
  }
});

test('L45: all four Animal Control icons are bundled and their power rules match the canonical data',()=>{
  const source=catalog('powers'),docs=compendium('powers');
  for (const name of ['Call Animal 1','Call Animal 2','Call Animal 3','Command Animal']) {
    const expected=byName(source,name),actual=docs.get('!items!'+expected._id);
    assert.equal(actual.img,expected.img);
    assert.equal(actual.img,'systems/multiverse-d616/icons/animal-control-tiger.png');
    assert.ok(existsSync(new URL('../icons/animal-control-tiger.png',import.meta.url)));
    assert.equal(actual.folder,expected.folder);
    assert.deepEqual(actual.system,expected.system);
  }
  assert.equal([...docs.keys()].filter(k=>k.startsWith('!items.effects!')).length,52);
  assert.equal([...docs.keys()].filter(k=>k.startsWith('!folders!')).length,27);
});
