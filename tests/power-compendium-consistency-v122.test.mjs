import test from 'node:test';
import assert from 'node:assert/strict';
import {TELEPATHIC_LINK_TEXT,prepareTelepathicLinkText} from '../scripts/telepathic-link-text.mjs';
import {SHIELD_THROW_TEXT,prepareShieldThrowText} from '../scripts/shield-throw-text.mjs';
import { readFileSync } from 'node:fs';

const readCatalog = () => JSON.parse(readFileSync(new URL('./fixtures/catalog-v302/powers.json', import.meta.url), 'utf8')).items;
const pack = () => readFileSync(new URL('../packs/mmc-powers-v0186/000002.log', import.meta.url));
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

test('todos os poderes do catálogo estão no compêndio com ID e nome correspondentes', () => {
  const catalog = readCatalog();
  const documents = parseWrites(pack());
  const packed = [...documents.keys()].filter((key) => key.startsWith('!items!'));
  assert.equal(catalog.length, 400);
  assert.equal(packed.length, catalog.length, 'Número de poderes no compêndio difere do catálogo');
  for (const power of catalog) {
    const entry = documents.get(`!items!${power._id}`);
    assert.ok(entry, `Poder ausente do compêndio: ${power.name}`);
    assert.equal(entry.name, power.name, `Nome divergente para ${power._id}`);
    assert.equal(entry.type, 'power');
    assert.ok(documents.has(`!folders!${power.folder}`), `Pasta ausente para ${power.name}`);
  }
});

test('os quatro poderes emocionais de Telepatia estão pesquisáveis no compêndio', () => {
  const documents = parseWrites(pack());
  for (const name of ['Control Emotion', 'Control Group Emotion', 'Sense Emotion', 'Sway Emotion']) {
    const matches = [...documents.entries()]
      .filter(([key, item]) => key.startsWith('!items!') && item.name === name);
    assert.equal(matches.length, 1, `${name} deve existir exatamente uma vez`);
    assert.equal(matches[0][1].system.powerSet, 'Telepathy');
  }
});

test('v277: four Shield Bearer rules agree between the real pack, catalogue and legacy Item preparation',()=>{
  const catalog=readCatalog(),documents=parseWrites(pack());
  assert.equal(Object.keys(SHIELD_THROW_TEXT).length,4);
  for(const [name,rule] of Object.entries(SHIELD_THROW_TEXT)){
    const item=catalog.find(i=>i.name===name&&i.system.powerSet==='Shield Bearer');
    assert.ok(item);
    const packed=documents.get('!items!'+item._id);
    assert.equal(packed.system.effect,item.system.effect);
    assert.equal(packed.system.effect,rule.current);
    assert.match(rule.current,/início do próximo turno/);
    const old={...item,system:{...item.system,effect:rule.old}};
    prepareShieldThrowText(old);assert.equal(old.system.effect,rule.current);
    const custom={...item,system:{...item.system,effect:'Texto personalizado'}};
    prepareShieldThrowText(custom);assert.equal(custom.system.effect,'Texto personalizado');
    const wrong={...item,system:{...item.system,powerSet:'Magic',effect:rule.old}};
    prepareShieldThrowText(wrong);assert.equal(wrong.system.effect,rule.old);
  }
});

test('v280: Telepathic Link errata is identical in Charactermancer and Foundry Powers pack',()=>{
  const item=readCatalog().find(i=>i.name==='Telepathic Link'&&i.system.powerSet==='Telepathy');
  assert.equal(item.system.effect,TELEPATHIC_LINK_TEXT.current);
  const doc=parseWrites(pack()).get('!items!'+item._id);
  assert.equal(doc.system.effect,TELEPATHIC_LINK_TEXT.current);
  const old={...item,system:{...item.system,effect:TELEPATHIC_LINK_TEXT.old}};
  prepareTelepathicLinkText(old);assert.equal(old.system.effect,TELEPATHIC_LINK_TEXT.current);
  const foreign={...item,system:{...item.system,powerSet:'Magic',effect:TELEPATHIC_LINK_TEXT.old}};
  prepareTelepathicLinkText(foreign);assert.equal(foreign.system.effect,TELEPATHIC_LINK_TEXT.old);
});
