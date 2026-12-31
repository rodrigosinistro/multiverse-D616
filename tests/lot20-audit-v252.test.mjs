import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {auditPowerCatalog} from '../scripts/power-catalog-audit.mjs';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
const items=JSON.parse(read('./fixtures/catalog-v302/powers.json')).items.filter(i=>!['Burrow','Restoring Factor'].includes(i.name));
const summary=JSON.parse(read('../audit/lot20-power-summary-v252.json'));
const csv=read('../audit/lot20-power-coverage-v252.csv').trim().split(/\r?\n/);
test('Lote 20: exactly one audited row for each of the 398 catalog IDs',()=>{
 assert.equal(csv.length,399);const ids=csv.slice(1).map(x=>x.split(';')[2]);
 assert.equal(new Set(ids).size,398);assert.deepEqual(ids.sort(),items.map(i=>i._id).sort());
});
test('Lote 20: published coverage totals match each classified row and power set',()=>{
 const counts={},sets={};for(const line of csv.slice(1)){const [set,,id,status]=line.split(';');assert.ok(id);counts[status]=(counts[status]??0)+1;sets[set]??={};sets[set][status]=(sets[set][status]??0)+1;}
 assert.deepEqual(counts,summary.classification);assert.deepEqual(sets,summary.bySet);assert.equal(Object.keys(sets).length,27);
});
test('Lote 20: runtime audit totals match distributed catalog; report retains stable source',()=>{
 // Historical data and report are frozen. v0.3.2 classifies exactly the
 // three audited checks correctly even for legacy copies.
 const expected=structuredClone(summary.runtime);
 expected.totals.nonDamagingChecks+=3;expected.totals.otherRolls-=3;
 assert.deepEqual(auditPowerCatalog(items),expected);assert.equal(summary.base,'0.2.251');assert.equal(summary.release,'0.2.252');assert.equal(summary.divergentRecords,4);
});
