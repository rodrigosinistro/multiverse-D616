import assert from 'node:assert/strict';
import test from 'node:test';
import {registerAuthorityHandler,requestAuthority,sweepExpiredAuthorityMessages} from '../scripts/multiplayer-authority.mjs';
const S='multiverse-d616',hooks=new Map(),gm={id:'gm',isGM:true,active:true},player={id:'p',active:true},remote={id:'remote',active:true},users=new Map([['gm',gm],['p',player],['remote',remote]]);
users.activeGM=gm;
globalThis.Hooks={on(n,f){hooks.set(n,[...(hooks.get(n)??[]),f]);},once(n,f){this.on(n,f)}};
const fire=(n,...args)=>{for(const f of hooks.get(n)??[])f(...args)};
globalThis.game={user:gm,users,ready:false};
const messages=new Map();let deleted=0,mutations=0,periodicCalls=0;
const now=Date.now();
function doc(id,{expiresAt=now-700000,recipientId='gm',requesterId='p',content='Solicitação interna Multiverse-D616',result=false}={}){
 const d={id,content,author:users.get(requesterId),whisper:[requesterId,recipientId],flags:{[S]:{authorityRequest:{version:1,id:'q'+id,kind:'vehicleCrew',requesterId,recipientId,expiresAt}}},
   async delete(){deleted++;messages.delete(this.id);fire('deleteChatMessage',this,{},gm.id)}};
 if(result)d.flags[S].authorityResult={id:'q'+id,recipientId:requesterId,ok:true};
 messages.set(id,d);return d;
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
await test('PERF-04: cleanup runs after ready, protects ordinary/private non-protocol chat, live or remote in-flight requests',async()=>{
 const realInterval=globalThis.setInterval;let timer;
 globalThis.setInterval=(f,ms)=>{periodicCalls++;assert.equal(ms,60000);timer=f;return {unref(){}}};
 try{
   registerAuthorityHandler('vehicleCrew',()=>mutations++);
   const expired=doc('expired'),fresh=doc('fresh',{expiresAt:now+50000}),
     ordinary=doc('ordinary',{content:'Aventura normal'}),remotePending=doc('remotePending',{recipientId:'remote'}),
     remoteDone=doc('remoteDone',{recipientId:'remote',result:true});
   messages.set('public',{id:'public',content:'Hello',flags:{}});
   game.messages=messages;
   registerAuthorityHandler('another',()=>mutations++);
   assert.equal(deleted,0);
   game.ready=true;fire('ready');await tick();
   assert.equal(deleted,2);assert.equal(periodicCalls,1);assert.equal(mutations,0);
   assert.equal(messages.has(expired.id),false);assert.equal(messages.has(remoteDone.id),false);
   for(const d of [fresh,ordinary,remotePending])assert.ok(messages.has(d.id));
   assert.ok(messages.has('public'));
   remote.active=false;timer();await tick();
   assert.equal(messages.has(remotePending.id),false);assert.equal(deleted,3);
   // Only the primary GM may perform the sweep.
   game.user=player;assert.equal(await sweepExpiredAuthorityMessages(now+1000000),0);game.user=gm;
 }finally{globalThis.setInterval=realInterval;}
});
await test('PERF-04: timed-out request with late acknowledgement is eventually pruned without replay',async()=>{
 game.user=player;
 globalThis.foundry={utils:{randomID:()=> 'lateRequest'}};
 let newDoc;
 globalThis.ChatMessage={async create(data){
   newDoc={...data,id:'late',author:player,async delete(){deleted++;messages.delete(this.id);fire('deleteChatMessage',this,{},player.id)}};
   messages.set(newDoc.id,newDoc);fire('createChatMessage',newDoc,{},player.id);return newDoc;
 }};
 await assert.rejects(requestAuthority('vehicleCrew',{},gm,{timeout:5}),/Sem confirmação/);
 const result={id:'lateRequest',recipientId:'p',ok:true,value:null};
 newDoc.flags[S].authorityResult=result;fire('updateChatMessage',newDoc,{flags:{[S]:{authorityResult:result}}},{},gm.id);
 assert.ok(messages.has(newDoc.id));game.user=gm;
 assert.equal(await sweepExpiredAuthorityMessages(newDoc.flags[S].authorityRequest.expiresAt+599999),0);
 assert.equal(await sweepExpiredAuthorityMessages(newDoc.flags[S].authorityRequest.expiresAt+600001),1);
 assert.equal(messages.has(newDoc.id),false);assert.equal(mutations,0);
 // The other recent request is still inside the grace period; ordinary chat remains.
 assert.ok(messages.has('fresh'));
 assert.ok(messages.has('ordinary'));assert.ok(messages.has('public'));
});
await test('PERF-04: expired message is not swept while its addressed local handler is still running',async()=>{
 let release,executions=0;
 const blocked=new Promise(resolve=>release=resolve);
 registerAuthorityHandler('slow',async()=>{executions++;return blocked});
 const slow=doc('slow',{expiresAt:Date.now()+1000});
 slow.flags[S].authorityRequest.kind='slow';
 slow.setFlag=async function(s,k,v){this.flags[s][k]=v;fire('updateChatMessage',this,{flags:{[s]:{[k]:v}}},{},gm.id)};
 fire('createChatMessage',slow,{},player.id);
 assert.equal(executions,1);
 const later=slow.flags[S].authorityRequest.expiresAt+600001;
 await sweepExpiredAuthorityMessages(later);
 assert.ok(messages.has(slow.id));
 release('done');await tick();
 assert.equal(slow.flags[S].authorityResult?.ok,true);
 await sweepExpiredAuthorityMessages(later);
 assert.equal(messages.has(slow.id),false);assert.equal(executions,1);
});
