import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {randomUUID} from 'node:crypto';

const IDS=['gm','assistant','owner','other'];
function broker(){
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
    const w=new Worker(new URL('./helpers/stage5-client-worker.mjs',import.meta.url),{workerData:{id}});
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

test('Stage 5: isolated GM/Assistant/player clients synchronize authoritative turn flags, roles and routed acknowledgements', {timeout:30000},async t=>{
  const env=broker();t.after(()=>env.close());await env.ready;
  const {command,writes,packets,inspect}=env;
  assert.deepEqual(await Promise.all(IDS.map(id=>command(id,'role'))),[true,true,false,false]);
  const initial=await inspect();
  for(const id of IDS)assert.equal(initial[id].state.reactionUsed,0);
  assert.deepEqual(initial.gm.strip,['a','b','secret']);
  assert.deepEqual(initial.assistant.strip,['a','b','secret']);
  assert.deepEqual(initial.owner.strip,['a','b']);
  assert.deepEqual(initial.other.strip,['a','b']);
  assert.equal(initial.owner.hud.reactions,1);assert.equal(initial.other.hud,null);

  // Two simultaneous authenticated requests for the same remaining Reaction.
  const results=await Promise.all([command('owner','reaction'),command('owner','reaction')]);
  assert.deepEqual(results.sort(),[false,true]);
  await env.waitForWrites(1);
  assert.equal(writes[0].sender,'gm');
  let states=await inspect();
  for(const id of IDS)assert.equal(states[id].state.reactionUsed,1);
  assert.equal(states.owner.hud.reactions,0);assert.equal(states.other.hud,null);
  const acks=packets.filter(p=>p.payload.type==='turnTrackerResult');
  assert.equal(acks.length,2);
  assert.ok(acks.every(a=>a.sender==='gm'&&a.payload.userId==='gm'&&a.payload.recipientUserId==='owner'));
  assert.equal(new Set(acks.map(a=>a.payload.requestId)).size,2);

  // Actor ownership is rechecked by the authoritative receiver, not just by UI.
  assert.equal(await command('other','move'),false);
  const before=packets.length;
  await env.broadcastPacket({type:'turnTrackerRequest',userId:'other',combatId:'battle',combatantId:'a',
    operation:'consume',resources:['movement'],requestId:'unauthorized'},'other');
  assert.equal(writes.length,1);
  assert.ok(packets.slice(before).some(p=>p.payload.requestId==='unauthorized'&&p.payload.success===false&&p.payload.recipientUserId==='other'));
  await env.broadcastPacket({type:'turnTrackerRequest',userId:'gm',combatId:'battle',combatantId:'a',
    operation:'consume',resources:['movement'],requestId:'spoof'},'other');
  assert.equal(writes.length,1);assert.ok(!packets.some(p=>p.payload.requestId==='spoof'));

  // Assistant has the existing GM-level controls and can refund directly.
  assert.equal(await command('assistant','refund'),true);
  await env.waitForWrites(2);assert.equal(writes.at(-1).sender,'assistant');
  states=await inspect();for(const id of IDS)assert.equal(states[id].state.reactionUsed,0);

  // GM disconnects: server mock updates presence; the existing primary-GM
  // election picks the assistant, and only the assistant authorizes a spend.
  await Promise.all(IDS.map(id=>command(id,'setActive',{userId:'gm',active:false})));
  assert.equal(await command('owner','reaction'),true);
  await env.waitForWrites(3);assert.equal(writes.at(-1).sender,'assistant');
  assert.equal(await command('owner','move'),true);
  await env.waitForWrites(4);assert.equal(writes.at(-1).sender,'assistant');
  states=await inspect();
  for(const id of IDS){assert.equal(states[id].state.reactionUsed,1);assert.equal(states[id].state.movementUsed,6);}
  assert.equal(states.owner.hud.remaining,0);

  // Same combatant, next round: one primary-GM reset; every HUD reads it.
  await Promise.all(IDS.map(id=>command(id,'newRound',{round:2})));
  await env.waitForWrites(5);assert.equal(writes.at(-1).sender,'assistant');
  states=await inspect();
  for(const id of IDS){assert.equal(states[id].state.reactionUsed,0);assert.equal(states[id].state.movementUsed,0);assert.equal(states[id].state.actionUsed,0);}
  assert.equal(states.owner.hud.reactions,1);assert.equal(states.owner.hud.remaining,6);
  assert.deepEqual(env.failures,[]);
});
