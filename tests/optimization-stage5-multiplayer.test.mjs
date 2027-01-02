import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {randomUUID} from 'node:crypto';

const IDS=['gm','assistant','owner','other'];
function broker({lightning=false,approvalCards=false}={}){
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
    const w=new Worker(new URL('./helpers/stage5-client-worker.mjs',import.meta.url),{workerData:{id,lightning,approvalCards}});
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

  // Assistant retains GM-level controls, but the primary GM writes the refund.
  assert.equal(await command('assistant','refund'),true);
  await env.waitForWrites(2);assert.equal(writes.at(-1).sender,'gm');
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


test('v038: ataques de atributos debitam exatamente uma Ação no GM, sincronizam o HUD e revertem falha confirmada', {timeout:30000},async t=>{
 const env=broker();t.after(()=>env.close());await env.ready;
 const {command,writes,packets,inspect}=env;
 const results=await Promise.all([command('owner','attack'),command('owner','attack')]);
 assert.deepEqual(results.sort(),[false,true]);
 await env.waitForWrites(1);
 let states=await inspect();
 for(const id of IDS){assert.equal(states[id].state.actionUsed,1);assert.equal(states[id].state.reactionUsed,0);assert.equal(states[id].state.movementUsed,0);}
 assert.equal(states.owner.hud.actions,0);assert.equal(writes[0].sender,'gm');
 assert.equal(await command('other','attack'),false);
 assert.equal(writes.length,1);
 await Promise.all(IDS.map(id=>command(id,'newRound',{round:2})));
 await env.waitForWrites(2);
 states=await inspect();for(const id of IDS)assert.equal(states[id].state.actionUsed,0);
 assert.equal(await command('owner','attack',{fail:true}),false);
 await env.waitForWrites(4);
 states=await inspect();for(const id of IDS)assert.equal(states[id].state.actionUsed,0);
 assert.equal(await command('owner','attack'),true);
 await env.waitForWrites(5);
 states=await inspect();for(const id of IDS)assert.equal(states[id].state.actionUsed,1);
 const requests=packets.filter(p=>p.payload.type==='turnTrackerRequest'&&p.payload.attributePosition);
 assert.ok(requests.every(p=>p.sender==='owner'&&p.payload.requestId));
 assert.equal(env.failures.length,0);
});

test('v0310: Lightning Actions round dialog is private; GM locks mode, preserves spend, rejects replay and stale choices', {timeout:30000},async t=>{
 const env=broker({lightning:true});t.after(()=>env.close());await env.ready;
 const {command,inspect,packets}=env;
 const wait=async predicate=>{const end=Date.now()+6000;while(Date.now()<end){if(await predicate())return;await new Promise(r=>setTimeout(r,30));}assert.fail('Lightning synchronization timed out');};
 await wait(async()=> (await command('owner','lightningDialog')).count===1);
 const dialog=await command('owner','lightningDialog');
 assert.match(dialog.content,/Sem Conversão/);assert.match(dialog.content,/Priorizar Ataques/);assert.match(dialog.content,/Priorizar Reação/);
 assert.equal((await command('other','lightningDialog')).count,0);
 assert.equal((await command('gm','lightningDialog')).count,0);
 const initial=await inspect();const key=initial.owner.state.lightningKey;
 assert.ok(key);assert.equal(initial.owner.state.actionMax,1);assert.equal(initial.owner.state.reactionMax,1);
 await env.broadcastPacket({type:'turnTrackerRequest',userId:'other',combatId:'battle',combatantId:'a',operation:'lightningChoice',mode:'reaction',lightningKey:key,requestId:'unauthorized-la'},'other');
 assert.ok(packets.some(p=>p.payload.requestId==='unauthorized-la'&&p.payload.success===false));
 assert.equal(await command('owner','chooseLightning',{mode:'attack'}),true);
 await wait(async()=> (await inspect()).owner.state.lightningMode==='attack');
 const attack=await inspect();for(const id of IDS){assert.equal(attack[id].state.actionMax,2);assert.equal(attack[id].state.reactionMax,0);}
 assert.equal(await command('owner','reaction'),false);
 assert.equal(await command('owner','attack'),true);
 assert.equal(await command('owner','attack'),true);
 assert.equal(await command('owner','attack'),false);
 await env.broadcastPacket({type:'turnTrackerRequest',userId:'owner',combatId:'battle',combatantId:'a',operation:'lightningChoice',mode:'reaction',lightningKey:key,requestId:'replay-la'},'owner');
 assert.ok(packets.some(p=>p.payload.requestId==='replay-la'&&p.payload.success===false));
 await Promise.all(IDS.map(id=>command(id,'newRound',{round:2})));
 await wait(async()=> (await inspect()).owner.state.lightningKey!==key);
 await wait(async()=> (await command('owner','lightningDialog')).count>=3);
 const round2=await inspect();assert.equal(round2.owner.state.actionUsed,0);assert.equal(round2.owner.state.lightningMode,null);
 await env.broadcastPacket({type:'turnTrackerRequest',userId:'owner',combatId:'battle',combatantId:'a',operation:'lightningChoice',mode:'attack',lightningKey:key,requestId:'stale-la'},'owner');
 assert.ok(packets.some(p=>p.payload.requestId==='stale-la'&&p.payload.success===false));
 assert.equal(await command('owner','chooseLightning',{mode:'reaction'}),true);
 assert.equal(await command('owner','attack'),false);assert.equal(await command('owner','reaction'),true);
 // Navigate away and back within the same round, without replenishing the bank.
 await Promise.all(IDS.map(id=>command(id,'moveTurn',{turn:1})));
 await Promise.all(IDS.map(id=>command(id,'moveTurn',{turn:0})));
 await wait(async()=> (await inspect()).owner.state.reactionUsed===1);
 assert.equal(await command('owner','reaction'),true);assert.equal(await command('owner','reaction'),false);
});

async function l01(t){const env=broker();t.after(()=>env.close());await env.ready;return env;}
const bank=async env=>(await env.command('gm','inspect')).state;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function l01Request(env,id,more,position){
  const resourcePosition=position??await env.command('owner','position');
  await env.broadcastPacket({type:'turnTrackerRequest',userId:'owner',combatId:'battle',combatantId:'a',requestId:id,resourcePosition,...more},'owner');
  for(let n=0;n<60;n++){
    const ack=env.packets.findLast(p=>p.payload.type==='turnTrackerResult'&&p.payload.requestId===id);
    if(ack)return ack.payload.success;
    await pause(5);
  }
  assert.fail('No ACK '+id);
}
test('v0311 L01-01: ordinary Action and Standard power wait for authoritative ACK',async t=>{
  const env=await l01(t);
  assert.deepEqual((await Promise.all([env.command('owner','consumeAction'),env.command('owner','ordinaryPower')])).sort(),[false,true]);
  await env.waitForWrites(1);assert.equal((await bank(env)).actionUsed,1);
  assert.equal(await env.command('owner','ordinaryPower'),false);
  assert.equal(await env.command('owner','consumeAction'),false);
  assert.equal(env.writes.length,1);
});
test('v0311 L01-02: only GM/Assistant can manually reset own or other combatant banks',async t=>{
  const env=await l01(t);assert.equal(await env.command('owner','attack'),true);
  assert.equal(await env.command('owner','reset'),false);
  assert.equal(await l01Request(env,'owner-reset',{operation:'reset'}),false);
  assert.equal((await bank(env)).actionUsed,1);
  assert.equal(await env.command('assistant','reset'),true);
  await env.waitForWrites(2);assert.equal(env.writes.at(-1).sender,'gm');assert.equal((await bank(env)).actionUsed,0);
});
test('v0311 L01-03: delayed ordinary request cannot debit a later combat position',async t=>{
  const env=await l01(t),position=await env.command('owner','position');
  await Promise.all(IDS.map(id=>env.command(id,'newRound',{round:2})));
  await env.waitForWrites(1);
  assert.equal(await l01Request(env,'old-position',{operation:'consume',resources:['reaction'],itemId:'reaction-a'},position),false);
  assert.equal((await bank(env)).reactionUsed,0);
});
test('v0311 L01-04: refund is bound to original spend and cannot erase a subsequent spend',async t=>{
  const env=await l01(t);
  const first=await env.command('owner','consumeAction',{receipt:true});
  assert.ok(first.id);
  assert.equal(await env.command('gm','refundReceipt',{receipt:first}),true);
  const second=await env.command('owner','consumeAction',{receipt:true});
  assert.ok(second.id&&second.id!==first.id);
  assert.equal(await env.command('owner','refundReceipt',{receipt:first}),false);
  assert.equal(await l01Request(env,'duplicate-refund',{operation:'adjust',resource:'action',delta:-1,spendId:first.id}),false);
  assert.equal(await l01Request(env,'no-receipt',{operation:'adjust',resource:'action',delta:-1}),false);
  assert.equal(await l01Request(env,second.id,{operation:'consume',resources:['action']}),false);
  assert.equal((await bank(env)).actionUsed,1);
  assert.equal(await env.command('owner','refundReceipt',{receipt:second}),true);
  assert.equal((await bank(env)).actionUsed,0);
});
test('v0311 L01-05: exhausted Movement denies full spend and Teleport; valid teleport still grants Rank allowance',async t=>{
  const env=await l01(t);await Promise.all(IDS.map(id=>env.command(id,'addTeleport')));
  assert.equal(await env.command('owner','move'),true);
  assert.equal(await env.command('owner','move'),false);
  assert.equal(await env.command('owner','teleport'),false);
  assert.equal(await env.command('gm','grantInspect'),undefined);
  assert.equal(await env.command('gm','reset'),true);
  assert.equal(await env.command('owner','teleport'),true);
  const grant=await env.command('gm','grantInspect');
  assert.equal(grant.maximum,30);assert.ok(grant.effectId);
  assert.equal(await env.command('owner','teleport'),false);
  assert.equal((await env.command('gm','grantInspect')).effectId,grant.effectId);
});
test('v0311 L01-06: unowned/unauthorized grant and replay rejected; amount derived by GM',async t=>{
  const env=await l01(t);
  assert.equal(await l01Request(env,'fake-grant',{operation:'grantPowerMovement',maximum:60,powerName:'Teleport'}),false);
  assert.equal(await env.command('gm','grantInspect'),undefined);
  await Promise.all(IDS.map(id=>env.command(id,'addTeleport')));
  assert.equal(await env.command('owner','teleport',{resource:'action'}),true);
  const grant=await env.command('gm','grantInspect');
  assert.equal(grant.maximum,30);assert.equal((await bank(env)).actionUsed,1);
  const packet=env.packets.find(p=>p.sender==='owner'&&p.payload.operation==='grantPowerMovement');
  assert.ok(packet?.payload.spendId);
  assert.equal(await l01Request(env,'grant-replay',{operation:'grantPowerMovement',spendId:packet.payload.spendId,maximum:999}),false);
  assert.equal((await env.command('gm','grantInspect')).effectId,grant.effectId);
});
test('v0311 L01-07: simultaneous GM/Assistant spend serialized by primary GM',async t=>{
  const env=await l01(t);await Promise.all(['gm','assistant'].map(id=>env.command(id,'delayWrites',{ms:50})));
  assert.deepEqual((await Promise.all([env.command('gm','reaction'),env.command('assistant','reaction')])).sort(),[false,true]);
  await env.waitForWrites(1);assert.equal(env.writes[0].sender,'gm');
  assert.equal((await bank(env)).reactionUsed,1);
});
test('v0311 L01-08: concurrent Focus from two clients debited once, exact one-shot refund',async t=>{
  const env=await l01(t);await env.command('gm','delayWrites',{ms:60});
  const results=await Promise.all([env.command('gm','focus',{amount:8}),env.command('owner','focus',{amount:8})]);
  assert.equal(results.filter(Boolean).length,1);
  const receipt=results.find(Boolean);assert.equal(receipt.amount,8);
  assert.equal(await env.command('gm','focusInspect'),2);
  assert.equal(await env.command('gm','focusRefund',{receipt}),true);
  assert.equal(await env.command('gm','focusRefund',{receipt}),false);
  assert.equal(await env.command('gm','focusInspect'),10);
});
async function waitApproval(env){
  const deadline=Date.now()+4000;
  while(Date.now()<deadline){
    const cards=await env.command('gm','approvalCards');
    const card=cards.find(c=>c.status==='pending');
    if(card)return card;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  throw Error('No pending approval card');
}
test('v0319: player and GM exhausted resources are paused, privately approved/denied, and resume exactly once',async t=>{
  const env=broker({approvalCards:true});t.after(()=>env.close());await env.ready;
  assert.equal(await env.command('owner','consumeAction'),true);
  let attempt=env.command('owner','manualOverride');let card=await waitApproval(env);
  assert.deepEqual(card.whisper.sort(),['gm','owner']);assert.match(card.content,/Ação Padrão/);
  assert.equal((await bank(env)).actionUsed,1);
  assert.equal(await env.command('gm','decideApproval',{messageId:card.id,approve:false}),false);
  assert.equal(await attempt,false);
  attempt=env.command('owner','manualOverride');card=await waitApproval(env);
  assert.equal(await env.command('gm','decideApproval',{messageId:card.id,approve:true}),true);
  const receipt=await attempt;assert.ok(receipt.id);
  assert.equal((await bank(env)).actionUsed,1);
  assert.equal(await env.command('gm','decideApproval',{messageId:card.id,approve:true}),false);
  assert.equal(await env.command('owner','refundReceipt',{receipt}),true);
  assert.equal((await bank(env)).actionUsed,1);
  assert.equal(await env.command('owner','refundReceipt',{receipt}),false);
  assert.equal(await env.command('owner','reaction'),true);
  attempt=env.command('owner','reaction');card=await waitApproval(env);assert.match(card.content,/Reação/);
  assert.equal(await env.command('gm','decideApproval',{messageId:card.id,approve:true}),true);
  assert.equal(await attempt,true);assert.equal((await bank(env)).reactionUsed,1);
  assert.equal(await env.command('owner','move'),true);
  attempt=env.command('gm','move');card=await waitApproval(env);assert.match(card.content,/Movimento/);assert.deepEqual(card.whisper,['gm']);
  assert.equal(await env.command('gm','decideApproval',{messageId:card.id,approve:true}),true);
  assert.equal(await attempt,true);assert.equal((await bank(env)).movementUsed,6);
  assert.equal(await env.command('other','manualOverride'),false);
});

test('v0319: generic Reaction exception does not spend a remaining scoped Reaction',async t=>{
  const env=broker({approvalCards:true});t.after(()=>env.close());await env.ready;
  await Promise.all(IDS.map(id=>env.command(id,'addScoped')));
  assert.equal(await env.command('owner','reaction'),true);
  const attempt=env.command('owner','reaction');const card=await waitApproval(env);
  assert.equal((await bank(env)).reactionUsed,1);assert.deepEqual((await bank(env)).scopedReactionUsed,[]);
  assert.equal(await env.command('gm','decideApproval',{messageId:card.id,approve:true}),true);
  assert.equal(await attempt,true);assert.equal((await bank(env)).reactionUsed,1);
  assert.equal(await env.command('owner','scoped'),true);
  assert.equal((await bank(env)).reactionUsed,2);assert.deepEqual((await bank(env)).scopedReactionUsed,['Martial Arts']);
});
test('v0319: measured excess movement waits; denial restores token, approval records distance',async t=>{
  const env=broker({approvalCards:true});t.after(()=>env.close());await env.ready;
  await env.command('owner','consumeAction');await env.command('owner','move');
  await env.command('gm','dragToken',{spaces:2,reportedOffset:50,coordinateFallback:true});
  let card=await waitApproval(env);assert.match(card.content,/Deslocamento no mapa/);
  assert.deepEqual(card.whisper.sort(),['gm','owner']);assert.equal((await bank(env)).movementUsed,6);
  assert.equal(await env.command('gm','decideApproval',{messageId:card.id,approve:false}),false);
  let deadline=Date.now()+2000;
  while((await env.command('gm','tokenPosition')).x!==0&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));
  assert.equal((await env.command('gm','tokenPosition')).x,0);assert.equal((await bank(env)).movementUsed,6);
  // Retrying the exact same destination after refusal is a new native operation.
  await env.command('gm','dragToken',{spaces:2,reportedOffset:50,coordinateFallback:true});card=await waitApproval(env);
  assert.equal(await env.command('gm','decideApproval',{messageId:card.id,approve:true}),true);
  deadline=Date.now()+2000;while((await bank(env)).movementUsed!==8&&Date.now()<deadline)await new Promise(r=>setTimeout(r,10));
  assert.equal((await bank(env)).movementUsed,8);assert.equal((await env.command('gm','tokenPosition')).x,200);
});
test('v0319: pending approval never blocks other combatants and stale turn expires',async t=>{
  const env=broker({approvalCards:true});t.after(()=>env.close());await env.ready;
  await env.command('owner','consumeAction');
  const attempt=env.command('owner','manualOverride');const card=await waitApproval(env);
  assert.equal(await env.command('other','consumeAction',{id:'b'}),true);
  await env.command('gm','moveTurn',{turn:1});
  assert.equal(await attempt,false);
  assert.equal(await env.command('gm','decideApproval',{messageId:card.id,approve:true}),false);
  assert.equal((await bank(env)).actionUsed,1);
});

test('v0311: canceled reserved Movement preserves existing Concentration; actual finalization ends only the affected effect',async t=>{
 const env=await l01(t);
 await Promise.all(IDS.map(id=>env.command(id,'setupMovementConcentration')));
 const receipt=await env.command('owner','reserveMovementItem');
 assert.ok(receipt?.id);assert.equal(await env.command('gm','concentrationCount'),1);
 assert.equal(await env.command('owner','refundItemReceipt',{receipt}),true);
 assert.equal((await bank(env)).movementUsed,0);assert.equal(await env.command('gm','concentrationCount'),1);
 const next=await env.command('owner','reserveMovementItem');
 assert.ok(next?.id);assert.equal(await env.command('gm','concentrationCount'),1);
 assert.equal(await env.command('owner','finishMovementItem',{receipt:next}),true);
 assert.equal(await env.command('gm','concentrationCount'),0);
 assert.equal((await bank(env)).movementUsed,6);
});

test('v0320: planned destination may differ from committed coordinates without blocking ordinary GM or player movement',async t=>{
  const env=broker({approvalCards:true});t.after(()=>env.close());await env.ready;
  await env.command('gm','dragToken',{spaces:2,reportedOffset:50,coordinateFallback:true});
  await env.waitForWrites(1);
  assert.equal((await bank(env)).movementUsed,2);
  assert.equal((await env.command('gm','tokenPosition')).x,200);
  await env.command('gm','dragToken',{spaces:2,reportedOffset:50,actorUser:'gm',coordinateFallback:true});
  await env.waitForWrites(2);
  assert.equal((await bank(env)).movementUsed,4);
  await new Promise(r=>setTimeout(r,300));
  assert.equal((await bank(env)).movementUsed,4);
  assert.deepEqual(await env.command('gm','approvalCards'),[]);
  assert.deepEqual(await env.command('gm','movementNotices'),[]);
  assert.equal((await env.command('gm','tokenPosition')).x,400);
  // Crossing the first allowance still automatically converts the available Standard Action.
  await env.command('gm','dragToken',{spaces:3,reportedOffset:50,coordinateFallback:true});
  await env.waitForWrites(3);
  assert.equal((await bank(env)).movementUsed,7);
  assert.equal((await bank(env)).actionUsed,1);
  assert.deepEqual(await env.command('gm','approvalCards'),[]);
});
test('v0320: unavailable approval transport is not a refusal and never rolls back the token',async t=>{
  const env=broker();t.after(()=>env.close());await env.ready;
  await env.command('owner','consumeAction');await env.command('owner','move');
  await env.command('gm','dragToken',{spaces:2,reportedOffset:50});
  const deadline=Date.now()+2000;let notices=[];
  while(!notices.length&&Date.now()<deadline){notices=await env.command('gm','movementNotices');await new Promise(r=>setTimeout(r,10));}
  assert.ok(notices.some(m=>m.includes('Deslocamento não confirmado')));
  assert.ok(notices.every(m=>!m.includes('Movimento recusado')));
  assert.equal((await env.command('gm','tokenPosition')).x,200);
  assert.equal((await bank(env)).movementUsed,6);
});
test('v0320: refusal must not overwrite a newer movement',async t=>{
  const env=broker({approvalCards:true});t.after(()=>env.close());await env.ready;
  await env.command('owner','consumeAction');await env.command('owner','move');
  await env.command('gm','dragToken',{spaces:2,reportedOffset:50});
  const card=await waitApproval(env);
  await env.command('gm','dragToken',{spaces:1,reportedOffset:50});
  await env.command('gm','decideApproval',{messageId:card.id,approve:false});
  await new Promise(r=>setTimeout(r,100));
  assert.equal((await env.command('gm','tokenPosition')).x,300);
  assert.equal((await bank(env)).movementUsed,6);
});
