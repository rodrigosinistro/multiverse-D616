import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {randomUUID} from 'node:crypto';

const IDS=['gm','assistant','owner','other'];
function broker({lightning=false,bonus=false}={}){
  const workers=new Map(),pending=new Map(),writes=[],packets=[],failures=[];
  let serial=0;
  function promiseFor(id,timeout=7000){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{pending.delete(id);reject(Error('Integration timeout: '+id));},timeout);
      pending.set(id,{resolve:value=>{clearTimeout(timer);pending.delete(id);resolve(value)},reject:error=>{clearTimeout(timer);pending.delete(id);reject(error)}});
    });
  }
  function broadcastPacket(payload,sender){
    const deliveryId='delivery-'+(++serial);
    return Promise.all([...workers].filter(([id])=>id!==sender).map(([id,w])=>{
      const key=deliveryId+'|'+id,p=promiseFor(key);
      w.postMessage({kind:'packet',payload,sender,deliveryId});return p;
    }));
  }
  const ready=IDS.map(id=>{
    const w=new Worker(new URL('./helpers/integrated-worker.mjs',import.meta.url),{workerData:{id,lightning,bonus}});
    workers.set(id,w);
    const p=promiseFor('ready|'+id);
    w.on('error',e=>{failures.push(e.message);for(const v of [...pending.values()])v.reject(e);});
    w.on('message',m=>{
      if(m.kind==='ready')pending.get('ready|'+id)?.resolve(true);
      if(m.kind==='response')pending.get(m.requestId)?.resolve(m.result);
      if(m.kind==='delivered')pending.get(m.deliveryId+'|'+id)?.resolve(true);
      if(m.kind==='error'){
        const err=Error(m.message);failures.push(m.message);
        pending.get(m.requestId??m.deliveryId+'|'+id)?.reject(err);
      }
      if(m.kind==='packet'){
        packets.push({sender:id,...m});
        // Authenticated transport ID is derived from the worker, never the packet.
        void broadcastPacket(m.payload,id).catch(e=>failures.push(e.message));
      }
      if(m.kind==='combatWrite'){for(const [other,client] of workers)if(other!==id)client.postMessage({...m,kind:'combatFlag',sender:id});}
      if(m.kind==='actorWrite'){for(const [other,client] of workers)if(other!==id)client.postMessage({...m,kind:'actorFlag'});}
      if(m.kind==='write'){
        writes.push({sender:id,...m});
        for(const [other,client] of workers)if(other!==id)client.postMessage({...m,kind:'flag',sender:id});
      }
    });
    return p;
  });
  const command=(client,op,args={})=>{
    const requestId=randomUUID(),p=promiseFor(requestId);
    workers.get(client).postMessage({kind:'command',op,requestId,...args});
    return p;
  };
  const inspect=async()=>Object.fromEntries(await Promise.all(IDS.map(async id=>[id,await command(id,'inspect')])));
  const waitForWrites=async n=>{
    const deadline=Date.now()+5000;
    while(writes.length<n&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,5));
    assert.equal(writes.length,n);
  };
  return {ready:Promise.all(ready),command,inspect,writes,packets,failures,waitForWrites,broadcastPacket,
    async close(){await Promise.all([...workers.values()].map(w=>w.terminate()));}};
}

const wait=async predicate=>{const end=Date.now()+6000;while(Date.now()<end){if(await predicate())return;await new Promise(r=>setTimeout(r,20));}assert.fail('Synchronization timed out');};
async function make(t,options){const env=broker(options);t.after(()=>env.close());await env.ready;return env;}
const state=async(env,id='owner')=>(await env.command(id,'inspect')).state;
async function choose(env,mode){assert.equal(await env.command('owner','chooseLightning',{mode}),true);await wait(async()=> (await state(env)).lightningMode===mode);}
async function active(env,id,flag){await Promise.all(IDS.map(client=>env.command(client,'setActive',{userId:id,active:flag})));}
test('INT-01 actual catalog Lightning + bonus transition + receipt invalidation + HUD', {timeout:30000},async t=>{
 const env=await make(t,{lightning:true,bonus:true});await wait(async()=> (await env.command('owner','lightningDialog')).count===1);
 assert.equal(await env.command('owner','initiativeOption'),true);
 assert.equal(await env.command('other','initiativeOption',{id:'b'}),false);
 const bonusKey=(await state(env)).lightningKey;assert.match(bonusKey,/bonus/);
 await choose(env,'attack');
 const receipt=await env.command('owner','consumeAction',{receipt:true});assert.ok(receipt?.id);
 assert.equal(await env.command('owner','attack'),true);
 assert.equal(await env.command('owner','attack'),false);
 assert.equal((await env.command('owner','inspect')).hud.actions,0);
 assert.equal(await env.command('gm','next'),true);
 await wait(async()=> (await state(env)).lightningKey!==bonusKey&&(await env.command('owner','phase')).bonus===null);
 let s=await state(env);assert.match(s.lightningKey,/regular/);assert.equal(s.actionUsed,0);assert.equal(s.lightningMode,null);
 assert.equal(await env.command('owner','refundReceipt',{receipt}),false);
 await choose(env,'reaction');
 assert.equal(await env.command('owner','attack'),false);
 assert.equal(await env.command('owner','reaction'),true);
 assert.equal(await env.command('owner','reaction'),true);
 assert.equal(await env.command('owner','reaction'),false);
 const observed=await env.inspect();for(const id of IDS){assert.equal(observed[id].state.reactionUsed,2);assert.equal(observed[id].state.actionMax,0);}
 assert.equal(observed.owner.hud.reactions,0);assert.equal(observed.other.hud,null);
 assert.deepEqual(env.failures,[]);
});
test('INT-02 Lightning choice and turn receipt persist across GM failover; Assistant authorizes remaining action', {timeout:30000},async t=>{
 const env=await make(t,{lightning:true});await wait(async()=> (await env.command('owner','lightningDialog')).count===1);
 await choose(env,'attack');const s0=await state(env);
 const receipt=await env.command('owner','consumeAction',{receipt:true});assert.ok(receipt?.id);
 await active(env,'gm',false);
 const result=await Promise.all([env.command('owner','attack'),env.command('owner','attack')]);
 assert.deepEqual(result.sort(),[false,true]);await wait(async()=> (await state(env)).actionUsed===2);
 assert.equal((await state(env)).lightningMode,'attack');assert.equal((await state(env)).lightningKey,s0.lightningKey);
 assert.equal(await env.command('owner','refundReceipt',{receipt}),true);await wait(async()=> (await state(env)).actionUsed===1);
 assert.equal(await env.command('owner','refundReceipt',{receipt}),false);assert.equal(await env.command('owner','attack'),true);
 assert.equal(env.writes.at(-1).sender,'assistant');assert.deepEqual(env.failures,[]);
});
test('INT-03 Lightning Time-Out Bubble has its own bank and restores original bank on exit', {timeout:30000},async t=>{
 const env=await make(t,{lightning:true});await wait(async()=> (await env.command('owner','lightningDialog')).count===1);
 await choose(env,'attack');assert.equal(await env.command('owner','attack'),true);
 const before=await state(env);assert.equal(before.actionUsed,1);
 assert.equal(await env.command('gm','timeOut',{rounds:2,participants:['b']}),true);
 await wait(async()=> (await state(env)).lightningKey!==before.lightningKey);
 const exclusive=await state(env);assert.match(exclusive.lightningKey,/time-out/);assert.equal(exclusive.actionUsed,0);
 // Automatic dialog may have been open/closed by the mock; wait for complete phase synchronization.
 await wait(async()=> (await env.command('owner','phase')).time?.remaining===2);
 await new Promise(r=>setTimeout(r,350));await choose(env,'reaction');
 assert.equal(await env.command('owner','reaction'),true);
 assert.equal(await env.command('gm','endTimeOut'),true);
 await wait(async()=> (await state(env)).lightningKey===before.lightningKey);
 await new Promise(r=>setTimeout(r,350));
 const after=await state(env);assert.equal(after.actionUsed,1);assert.equal(after.lightningMode,'attack');assert.equal(after.reactionUsed,0);
 assert.equal(await env.command('owner','attack'),true);assert.equal(await env.command('owner','attack'),false);
 assert.deepEqual(env.failures,[]);
});
test('INT-04 known Focus receipt risk: refund after primary GM disconnect', {timeout:30000},async t=>{
 const env=await make(t,{});const receipt=await env.command('owner','focus',{amount:4});
 assert.ok(receipt?.id);await wait(async()=> await env.command('owner','focusInspect')===6);
 await active(env,'gm',false);
 const ok=await env.command('owner','focusRefund',{receipt});const value=await env.command('owner','focusInspect');
 assert.deepEqual({ok,value},{ok:true,value:10});
});
test('INT-10 duplicate Focus debit receipt must remain rejected after GM failover', {timeout:30000},async t=>{
 const env=await make(t,{});const receipt=await env.command('owner','focus',{amount:4});
 assert.ok(receipt?.id);await wait(async()=> await env.command('owner','focusInspect')===6);
 await active(env,'gm',false);
 await env.broadcastPacket({type:'focusTransactionRequest',userId:'owner',requestId:receipt.id,actorUuid:'Actor.actor-a',request:{id:receipt.id,operation:'debit',amount:4}},'owner');
 await wait(async()=>env.packets.some(p=>p.sender==='assistant'&&p.payload.type==='turnTrackerResult'&&p.payload.requestId===receipt.id));
 const ack=env.packets.find(p=>p.sender==='assistant'&&p.payload.type==='turnTrackerResult'&&p.payload.requestId===receipt.id).payload;
 assert.deepEqual({ok:ack.success,value:await env.command('owner','focusInspect')},{ok:false,value:6});
});
