import test from 'node:test';
import assert from 'node:assert/strict';
import {withActorEffectWrite,deleteLiveEffects} from '../scripts/effect-write-queue.mjs';
test('simultaneous automatic condition removal and healing delete only once',async()=>{
 const a={uuid:'Actor.a',effects:[{id:'ko'},{id:'other'}],writes:0,async deleteEmbeddedDocuments(type,ids){assert.equal(type,'ActiveEffect');assert.ok(ids.every(id=>this.effects.some(e=>e.id===id)));await Promise.resolve();this.effects=this.effects.filter(e=>!ids.includes(e.id));this.writes++;}};
 const first=withActorEffectWrite(a,()=>a.deleteEmbeddedDocuments('ActiveEffect',['ko']));
 const second=deleteLiveEffects(a,['ko']);const third=deleteLiveEffects(a,['ko']);
 await first;assert.equal(await second,0);assert.equal(await third,0);assert.equal(a.writes,1);assert.deepEqual(a.effects,[{id:'other'}]);
});
test('real write failures propagate and do not poison future writes',async()=>{
 const a={uuid:'Actor.b',effects:[{id:'x'}],async deleteEmbeddedDocuments(){throw Error('permission denied');}};
 await assert.rejects(deleteLiveEffects(a,['x']),/permission denied/);
 a.deleteEmbeddedDocuments=async()=>{a.effects=[];};assert.equal(await deleteLiveEffects(a,['x']),1);
});
