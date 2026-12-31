import test from 'node:test';
import assert from 'node:assert/strict';
import {hasLightningActions,isLightningActions,lightningRoundKey,lightningChoiceAllowed,lightningItemPatch,LIGHTNING_EFFECT} from '../scripts/combat/lightning-actions.mjs';
import {resolveTurnResourceState,genericReactionMaximum} from '../scripts/combat/reaction-limits.mjs';
import {classifyItemAction,validateTurnConsumption,recordMovementDistance,sanitizeTurnState,movementPreviewNotice} from '../scripts/combat/turn-tracker-core.mjs';
import {nativeScopedReactionDecision} from '../scripts/combat/native-scoped-reactions.mjs';
import {prepareCombatantInitiativeRoll} from '../scripts/combat/initiative-passive-roll.mjs';
import {readCompendiumItems,readCompendiumEntries} from './helpers/read-compendium.mjs';
const power=(name='Lightning Actions',powerSet='Super-Speed')=>({id:name,name,type:'power',system:{powerSet,action:'Reaction'}});
const actor=(...items)=>({items,effects:[]});
test('v0310: each errata mode permits exactly the allocated resources including zero, without extra movement',()=>{
 const a=actor(power(),power());
 for(const [mode,actions,reactions] of [['none',1,1],['attack',2,0],['reaction',0,2]]){
  const state=resolveTurnResourceState(sanitizeTurnState({},6),a,mode);
  assert.deepEqual([state.actionMax,state.reactionMax,state.movementMax],[actions,reactions,6]);
  assert.deepEqual([validateTurnConsumption(state,['action']),validateTurnConsumption(state,['reaction'])],[actions>0,reactions>0]);
  assert.equal(recordMovementDistance(state,7,6).actionSpent,actions>0);
  if(!actions)assert.equal(movementPreviewNotice(state,6,7).kind,'exceeded');
 }
});
test('v0310: independent Combat Reflexes and restricted Always Ready slots remain independent of conversion',()=>{
 const mart=power('Always Ready','Martial Arts'),use=power('Test Martial Reaction','Martial Arts'),a=actor(power(),mart,use,{type:'trait',name:'Combat Reflexes'});
 assert.equal(genericReactionMaximum(a,'attack'),1);
 assert.equal(resolveTurnResourceState({},a,'attack').reactionMax,2);
 const b=actor(power(),mart,use),state=resolveTurnResourceState(sanitizeTurnState({},5),b,'attack');
 assert.equal(genericReactionMaximum(b,'attack'),0);
 assert.equal(nativeScopedReactionDecision({actor:b,state,itemId:use.id,genericMax:0}).scope,'Martial Arts');
 assert.equal(nativeScopedReactionDecision({actor:b,state,genericMax:0}).ok,false);
});
test('v0310: already used resources cannot be converted away; a committed selection cannot be changed',()=>{
 assert.equal(lightningChoiceAllowed({state:{actionUsed:1,reactionUsed:0},mode:'reaction',actionMax:0,genericMax:2}),false);
 assert.equal(lightningChoiceAllowed({state:{actionUsed:0,reactionUsed:1,reactionSpendOrder:['general']},mode:'attack',actionMax:2,genericMax:0}),false);
 assert.equal(lightningChoiceAllowed({state:{actionUsed:0,reactionUsed:1,reactionSpendOrder:['Martial Arts']},mode:'attack',actionMax:2,genericMax:0}),true);
 assert.equal(lightningChoiceAllowed({state:{lightningMode:'none'},mode:'attack',actionMax:2,genericMax:0}),false);
});
test('v0310: bonus, regular and exclusive rounds have distinct keys; nonparticipants cannot convert',()=>{
 const cb={id:'x'},flags={};const combat={id:'battle',started:true,round:1,getFlag:(_s,k)=>flags[k]};
 const normal=lightningRoundKey(combat,cb);flags.bonusRound={active:true,eligibleIds:['x'],startedAt:1};const bonus=lightningRoundKey(combat,cb);
 assert.notEqual(normal,bonus);assert.equal(lightningRoundKey(combat,{id:'other'}),'');
 delete flags.bonusRound;flags.timeOutPhase={combatantId:'x',remaining:2,messageId:'time'};
 const t=lightningRoundKey(combat,cb);assert.notEqual(t,normal);flags.timeOutPhase.remaining=1;assert.notEqual(lightningRoundKey(combat,cb),t);
 delete flags.timeOutPhase;assert.equal(lightningRoundKey(combat,cb),normal);
});
test('v0310: migrated owned Lightning is permanent, no resource debit; other Power Set name is not native',()=>{
 assert.equal(classifyItemAction(power()).kind,'none');assert.equal(isLightningActions(power('Lightning Actions','Magic')),false);
 assert.equal(hasLightningActions(actor(power('Lightning Actions','Magic'))),false);
 const p=readCompendiumItems('powers').find(p=>p.name==='Lightning Actions');assert.equal(p._id,'udQL9oQ3jtyI2Ypc');assert.equal(p.system.effect,LIGHTNING_EFFECT);assert.equal(p.system.action,'Permanent');assert.equal(p.system.prerequisites,'Rank 4');
 assert.equal(lightningItemPatch(p),null);
 const old={...p,system:{...p.system,action:'Reaction',effect:'<p>O personagem ganha uma ação padrão extra e uma reação extra a cada turno. Além disso, ele pode transformar seu dado Marvel em um sucesso fantástico ao fazer um teste de iniciativa.</p>'}};
 assert.deepEqual(lightningItemPatch(old),{'system.effect':LIGHTNING_EFFECT,'system.action':'Permanent'});
 assert.equal(lightningItemPatch({...old,system:{...old.system,effect:'Custom description'}}),null);
 const macro=readCompendiumEntries('macros-d616').get('!macros!fc4c80e61885addd');assert.equal(macro.flags['multiverse-d616'].nativeAutomation.status,'native-active');
});
test('v0310: native initiative forces M without any Central settings, no power no change',()=>{
 class R{constructor(formula,data,options){Object.assign(this,{formula,data,options});}}
 const original={formula:'{1d6,1dm,1d6}',data:{},options:{}};
 assert.equal(prepareCombatantInitiativeRoll({actor:actor(power())},original,R).options.forceMarvelM,true);
 assert.equal(prepareCombatantInitiativeRoll({actor:actor()},original,R),original);
});
