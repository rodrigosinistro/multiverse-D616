import test from 'node:test';
import assert from 'node:assert/strict';
import {requestTurnResourceApproval,decideTurnResourceApproval,registerTurnResourceApprovalHooks} from '../scripts/combat/turn-resource-approval.mjs';
const S='multiverse-d616',KEY='turnResourceApproval';
const gm={id:'gm',isGM:true,active:true},player={id:'player',isGM:false,active:true};
function fixture(){
 const callbacks=new Map(),messages=[];
 globalThis.game={user:gm,users:{activeGM:gm}};
 globalThis.ChatMessage={create:async data=>{
   const m={...data,id:'m'+messages.length,getFlag(ns,k){return this.flags[ns]?.[k]},
     async update(changed){this.content=changed.content;this.flags[S][KEY]=changed['flags.'+S+'.'+KEY];return this;}};
   messages.push(m);return m;
 }};
 registerTurnResourceApprovalHooks({on:(name,fn)=>callbacks.set(name,fn)});
 return {messages,callbacks,request:(id,opts={})=>requestTurnResourceApproval({
   combatant:{id:'cb',name:'Hero <unsafe>'},user:player,payload:{requestId:id,combatId:'c',combatantId:'cb'},
   resources:['action','reaction'],use:'Power <name>',valid:()=>true,timeout:1000,...opts})};
}
const tick=()=>new Promise(r=>setImmediate(r));
class Element{
 constructor(){this.children=[];this.className='';this.disabled=false;this.listeners={};}
 append(e){this.children.push(e);}
 querySelector(s){if(s==='.message-content')return this.content??null;return this.children.find(e=>'.'+e.className===s)??null;}
 querySelectorAll(s){return s==='button'?this.children:[];}
 addEventListener(name,fn){this.listeners[name]=fn;}
}
test('v0319 card has GM-only live buttons, escaped labels, private participants, and one-use decision',async()=>{
 const f=fixture(),promise=f.request('r1');await tick();const m=f.messages[0];
 assert.match(m.content,/Hero &lt;unsafe&gt;/);assert.match(m.content,/Power &lt;name&gt;/);assert.deepEqual(m.whisper,['gm','player']);
 globalThis.document={createElement:()=>new Element()};
 const html=new Element();html.content=new Element();
 game.user=player;f.callbacks.get('renderChatMessageHTML')(m,html);assert.equal(html.content.children.length,0);
 assert.equal(await decideTurnResourceApproval(m,true),false);
 game.user=gm;f.callbacks.get('renderChatMessageHTML')(m,html);
 const buttons=html.content.children[0].children;
 assert.deepEqual(buttons.map(b=>b.textContent),['Autorizar (Mestre)','Recusar (Mestre)']);
 await buttons[0].listeners.click();assert.equal(await promise,true);
 assert.equal(m.getFlag(S,KEY).status,'approved');assert.equal(await decideTurnResourceApproval(m,true),false);
});
test('v0319 expiry and changed context fail closed; forged message cannot approve',async()=>{
 const f=fixture();let live=true;
 let pending=f.request('r2',{valid:()=>live});await tick();const m=f.messages[0];
 assert.equal(await decideTurnResourceApproval({...m,id:'forged'},true),false);
 live=false;f.callbacks.get('updateCombat')();assert.equal(await pending,false);assert.equal(m.getFlag(S,KEY).status,'expired');
 pending=f.request('r3',{timeout:10});assert.equal(await pending,false);
 assert.equal(f.messages[1].getFlag(S,KEY).status,'expired');
});

test('v0320: only a published GM decision is classified as a refusal',async()=>{
 const f=fixture(),statuses=[];
 let attempt=f.request('r4',{onDecision:s=>statuses.push(s)});await tick();
 await decideTurnResourceApproval(f.messages[0],false);assert.equal(await attempt,false);
 assert.deepEqual(statuses,['denied']);
 attempt=f.request('r5',{onDecision:s=>statuses.push(s)});await tick();
 f.messages[1].update=async()=>{throw Error('simulated failed write')};
 const warn=console.warn;console.warn=()=>{};
 try{await decideTurnResourceApproval(f.messages[1],false);assert.equal(await attempt,false);}finally{console.warn=warn;}
 assert.deepEqual(statuses,['denied']);
});
