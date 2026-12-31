import test from 'node:test';
import assert from 'node:assert/strict';
import {applyFocusTransaction,withFocusLock,withHealthLock} from '../scripts/focus-transactions.mjs';
const S='multiverse-d616',KEY='focusTransactionReceipts',PATH='flags.'+S+'.'+KEY;
const owner={id:'owner',isGM:false},other={id:'other',isGM:false},gm={id:'gm',isGM:true};
function actor(id='a',system={focus:{value:30},attributes:{rank:{value:4}}},flags={}){
 return {id,uuid:'Actor.'+id,system:structuredClone(system),flags:structuredClone(flags),writes:[],reject:false,
   testUserPermission(user,level){return level===3&&(user.id===owner.id||user.id===other.id||user.isGM);},
   async update(patch){
     if(this.reject)throw Error('Database failure');
     if(Object.hasOwn(patch,'system.focus.value'))this.system.focus.value=patch['system.focus.value'];
     if(Object.hasOwn(patch,PATH))(this.flags[S]??={})[KEY]=structuredClone(patch[PATH]);
     this.writes.push(structuredClone(patch));
   }};
}
const debit=(a,id,amount=5,user=owner)=>applyFocusTransaction(a,{id,operation:'debit',amount},user);
const refund=(a,spendId,user=owner)=>applyFocusTransaction(a,{id:'refund-'+spendId,operation:'refund',spendId},user);
test('v0317: DB rejection of debit leaves no receipt; retry writes value and receipt atomically',async()=>{
 const a=actor();a.reject=true;await assert.rejects(debit(a,'pay'),/Database failure/);
 assert.equal(a.system.focus.value,30);assert.equal(a.flags[S],undefined);
 a.reject=false;assert.equal(await debit(a,'pay'),true);assert.equal(a.writes.length,1);
 assert.equal(a.writes[0]['system.focus.value'],25);assert.equal(a.writes[0][PATH][0].id,'pay');
 assert.equal(await debit(a,'pay'),false);assert.equal(a.writes.length,1);
});
test('v0317: refund rejection does not mutate stored receipt; reload and retry exactly once',async()=>{
 const a=actor();assert.equal(await debit(a,'pay'),true);
 a.reject=true;await assert.rejects(refund(a,'pay'),/Database failure/);
 assert.equal(a.system.focus.value,25);assert.equal(a.flags[S][KEY][0].refunded,false);
 const reloaded=actor(a.id,a.system,a.flags);
 const fresh=await import('../scripts/focus-transactions.mjs?fresh-v0317');
 assert.equal(await fresh.applyFocusTransaction(reloaded,{id:'resend',operation:'refund',spendId:'pay'},gm),true);
 assert.equal(reloaded.system.focus.value,30);assert.equal(reloaded.flags[S][KEY][0].refunded,true);
 assert.equal(await refund(reloaded,'pay'),false);assert.equal(await debit(reloaded,'pay'),false);
});
test('v0317: same-author permission on refund, different actor isolated, malformed ids/amounts denied',async()=>{
 const a=actor('a'),b=actor('b');assert.equal(await debit(a,'pay'),true);
 assert.equal(await refund(a,'pay',other),false);assert.equal(await refund(b,'pay',gm),false);
 for(const amount of [-1,1.5,21,Infinity])assert.equal(await debit(a,'invalid',amount),false);
 assert.equal(await debit(a,'x'.repeat(129)),false);
 assert.equal(await debit(b,'pay'),true);assert.equal(await refund(a,'pay',gm),true);
 assert.equal(a.system.focus.value,30);assert.equal(b.system.focus.value,25);
});
test('v0317: same Actor Health and Focus and different Actors do not block each other',async()=>{
 const a=actor(),b=actor('b');let unblock,entered;
 const held=new Promise(r=>unblock=r),start=new Promise(r=>entered=r);
 const first=withHealthLock(a,async()=>{entered();await held;});await start;
 const done=[];
 const queued=withHealthLock(a,()=>done.push('same-health'));
 await withFocusLock(a,()=>done.push('focus'));
 await withHealthLock(b,()=>done.push('other-health'));
 assert.deepEqual(done,['focus','other-health']);unblock();await Promise.all([first,queued]);
 assert.deepEqual(done,['focus','other-health','same-health']);
});
test('v0317: queued debit does not start on former primary GM after handover',async()=>{
 const before=globalThis.game, assistant={id:'assistant',isGM:true};
 globalThis.game={user:gm,users:{activeGM:gm}};
 const a=actor();let unblock,entered;
 const gate=new Promise(r=>unblock=r),start=new Promise(r=>entered=r);
 const hold=withFocusLock(a,async()=>{entered();await gate;});await start;
 const request=debit(a,'waiting',5,owner);
 try{
   game.users.activeGM=assistant;unblock();await hold;
   assert.equal(await request,false);assert.equal(a.system.focus.value,30);assert.equal(a.writes.length,0);
   game.user=assistant;assert.equal(await debit(a,'waiting'),true);assert.equal(a.system.focus.value,25);
 }finally{unblock();globalThis.game=before;}
});
