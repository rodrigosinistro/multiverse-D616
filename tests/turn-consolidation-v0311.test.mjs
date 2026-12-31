import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {debitFocus,refundFocus,applyFocusTransaction} from '../scripts/focus-transactions.mjs';
import {validateFocusSpend,focusAvailable} from '../scripts/focus-cost.mjs';
import {beginFocusMaintenance,processFocusMaintenanceTurn} from '../scripts/focus-maintenance.mjs';
import {validateTurnConsumption,consumeTurnResources,resetTurnState} from '../scripts/combat/turn-tracker-core.mjs';
import {recordSpend,validRefundRecord,markRefund,canRecordSpend} from '../scripts/combat/turn-resource-receipts.mjs';
const S='multiverse-d616',main=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
globalThis.game={user:{id:'gm',isGM:true},users:{activeGM:{id:'gm'}},combat:null};
globalThis.ChatMessage={create:async()=>{},getSpeaker:()=>({})};
globalThis.ui={notifications:{warn(){},error(){}}};
globalThis.foundry={utils:{randomID:randomUUID}};
const make=()=>{
 const a={id:'a',uuid:'Actor.'+randomUUID(),name:'Hero',isOwner:true,system:{focus:{value:20},attributes:{rank:{value:3}}},effects:[],
  flags:{[S]:{}},getFlag(ns,key){return this.flags[ns]?.[key]},
  async update(data){if(Object.hasOwn(data,'system.focus.value'))this.system.focus.value=data['system.focus.value'];for(const [key,value] of Object.entries(data))if(key.startsWith('flags.'+S+'.'))this.flags[S][key.slice(('flags.'+S+'.').length)]=structuredClone(value);},
  async deleteEmbeddedDocuments(_,ids){this.effects=this.effects.filter(e=>!ids.includes(e.id));}};
 const item={id:'upkeep',uuid:a.uuid+'.Item.upkeep',actor:a,name:'Venom Sword',type:'power',system:{cost:'5 Focus per round',duration:'Concentration'}};
 a.items=new Map([[item.id,item]]);
 const e={id:'conc',disabled:false,parent:a,flags:{[S]:{concentrationPower:{transient:true,itemId:item.id}}},async update(data){
  const root='flags.'+S+'.focusMaintenance';
  for(const [k,v] of Object.entries(data)){if(k===root)this.flags[S].focusMaintenance=v;else if(k.startsWith(root+'.'))this.flags[S].focusMaintenance[k.slice(root.length+1)]=v;}
 }};
 a.effects=[e];
 const combat=round=>({id:'combat',started:true,round,turn:0,combatant:{id:'a-cb',actor:a}});
 return {a,item,e,combat};
};
const run=(body,ctx)=>vm.runInNewContext('(async function(){'+body+'\n})',ctx);
const quiet={error(){},warn(){}};

test('v0311 L01-09: failed initial maintenance refunds exact Focus and resource; removes only newly created concentration',async()=>{
 const {a,item,e,combat}=make();game.combat=combat(1);
 const old={id:'previous',flags:{[S]:{concentrationPower:{transient:true,itemId:'other'}}}};
 a.effects=[old,e];
 const paid=await debitFocus(a,5);assert.equal(a.system.focus.value,15);
 e.update=async()=>{throw Error('simulated effect write failure');};
 const start=main.indexOf('    let activationRefunded=false;');
 const end=main.indexOf('    try{\n      const __okConc',start);
 const maintain=main.indexOf('    try {\n      if(!lot43Bonus)await beginFocusMaintenance(this.actor, this);');
 const after=main.indexOf('    let growFeedback',maintain);
 assert.ok(start>0&&end>start&&maintain>0&&after>maintain);
 let refunds=0,reported=0;
 const exec=run(main.slice(start,end)+main.slice(maintain,after)+'\nreturn true;',{
   focusCommitted:paid,concentrationBefore:new Set([old.id]),getConcentrationPowerEffects:actor=>actor.effects,refundFocus,
   refundScoped:async()=>{refunds++;},lot43Bonus:null,beginFocusMaintenance,console:quiet,ui:{notifications:{error(){reported++;},warn(){}}}
 });
 assert.equal(await exec.call(item),undefined);assert.equal(a.system.focus.value,20);
 assert.equal(refunds,1);assert.equal(reported,1);assert.deepEqual(a.effects,[old]);
 assert.equal(await refundFocus(a,paid),false);
});
test('v0311 L01-10: failed upkeep debit leaves no paid marker, can retry exactly once',async()=>{
 const {a,item,e,combat}=make();game.combat=combat(1);await beginFocusMaintenance(a,item);
 game.combat=combat(2);const normal=a.update;
 a.update=async()=>{throw Error('simulated debit failure');};
 const log=console.error;console.error=()=>{};
 try{await processFocusMaintenanceTurn(game.combat);}finally{console.error=log;}
 assert.equal(a.system.focus.value,20);assert.equal(e.flags[S].focusMaintenance.lastPaidKey,'combat:1:0:a-cb');assert.equal(e.flags[S].focusMaintenance.turnsElapsed,0);
 a.update=normal;
 await processFocusMaintenanceTurn(game.combat);await processFocusMaintenanceTurn(game.combat);
 assert.equal(a.system.focus.value,15);assert.equal(e.flags[S].focusMaintenance.lastPaidKey,'combat:2:0:a-cb');assert.equal(e.flags[S].focusMaintenance.turnsElapsed,1);
});
test('v0311: failed upkeep marker rolls back debit, preserving the original duration and allowing retry',async()=>{
 const {a,item,e,combat}=make();game.combat=combat(1);await beginFocusMaintenance(a,item);
 game.combat=combat(2);const normal=e.update;e.update=async()=>{throw Error('simulated marker failure');};
 const old=console.error;console.error=()=>{};
 try{await processFocusMaintenanceTurn(game.combat);}finally{console.error=old;}
 assert.equal(a.system.focus.value,20);assert.equal(e.flags[S].focusMaintenance.turnsElapsed,0);
 e.update=normal;await processFocusMaintenanceTurn(game.combat);
 assert.equal(a.system.focus.value,15);assert.equal(e.flags[S].focusMaintenance.turnsElapsed,1);
});
test('v0311: generic pipeline rejects before Focus, bypasses passive/outside-combat/authorized bonus',async()=>{
 const a=make().a,item={actor:a};
 const start=main.indexOf('    let scopedReserved=false,turnReceipt=null;');
 const end=main.indexOf('    const concentrationBefore',start);
 assert.ok(start>0&&end>start);
 const fragment=main.slice(start,end);
 for(const [combat,bonus,resources,actorInCombat,expectedCalls,expectedResult] of [
  [true,false,['action'],true,1,false],[false,false,['action'],true,0,true],
  [true,true,['action'],true,0,true],[true,false,[],true,0,true],[true,false,['action'],false,0,true],
 ]){
  let reserve=0;
  const ctx={game:{combat:{started:combat},multiverseD616:{turnTracker:{hasCombatant:()=>actorInCombat,reserveItemUse:async()=>{reserve++;return null;}}}},
    automationEnabled:()=>true,lot43Bonus:bonus,holdCombatant:null,holdApproval:null,scopedReaction:false,explicitTelespot:false,explicitBoost:false,weatherResource:null,blinkResource:null,
    classifyItemAction:()=>({resources}),ui:{notifications:{warn(){}}},console:quiet};
  const result=await run(fragment+'\nreturn true;',ctx).call(item);
  assert.equal(reserve,expectedCalls);assert.equal(result,expectedResult);
 }
});
test('v0311: partial ordinary movement and already-converted second allowance remain valid',()=>{
 const state={actionUsed:0,actionMax:1,reactionUsed:0,reactionMax:1,movementUsed:3,movementMax:6};
 assert.equal(validateTurnConsumption(state,['movement']),true);
 const spent=consumeTurnResources(state,['movement']);
 assert.equal(spent.movementUsed,6);assert.equal(validateTurnConsumption(spent,['movement']),false);
 const converted={...spent,actionUsed:1,movementExtraActionUsed:true,movementUsed:8};
 assert.equal(validateTurnConsumption(converted,['movement']),true);
 const exhausted=consumeTurnResources(converted,['movement']);
 assert.equal(exhausted.movementUsed,12);assert.equal(exhausted.actionUsed,1);
 assert.equal(validateTurnConsumption(exhausted,['movement']),false);
});
test('v0311: actor-specific receipts cannot be repaid twice or after reset, retains replay tombstone',()=>{
 const before={actionUsed:0,actionMax:1,reactionUsed:0,reactionMax:2,movementUsed:0,movementMax:6};
 const owner={id:'owner',isGM:false},other={id:'other',isGM:false};
 const after=recordSpend({...before,reactionUsed:1},before,{requestId:'r1',resources:['reaction'],resourcePosition:'p'},owner,'Generic');
 assert.equal(validRefundRecord(after,'r1','reaction',other),null);
 const receipt=validRefundRecord(after,'r1','reaction',owner);assert.ok(receipt);
 const refunded=markRefund({...after,reactionUsed:0},receipt,'reaction');
 assert.equal(validRefundRecord({...refunded,reactionUsed:1},'r1','reaction',owner),null);
 const reset=resetTurnState(after,'next',6);
 assert.equal(validRefundRecord({...reset,reactionUsed:1},'r1','reaction',owner),null);assert.equal(canRecordSpend(reset,'r1'),false);
});
test('v0311: actor Focus permissions and replay protection',async()=>{
 const {a}=make(),owner={id:'player',isGM:false},other={id:'other',isGM:false};a.testUserPermission=u=>u.id===owner.id;
 const req={id:randomUUID(),operation:'debit',amount:5};
 assert.equal(await applyFocusTransaction(a,req,other),false);assert.equal(a.system.focus.value,20);
 assert.equal(await applyFocusTransaction(a,req,owner),true);assert.equal(a.system.focus.value,15);
 assert.equal(await applyFocusTransaction(a,req,owner),false);assert.equal(a.system.focus.value,15);
 assert.equal(await applyFocusTransaction(a,{id:randomUUID(),operation:'refund',spendId:req.id},other),false);
 assert.equal(await applyFocusTransaction(a,{id:randomUUID(),operation:'refund',spendId:req.id},owner),true);
 assert.equal(a.system.focus.value,20);
});
