import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {combatantChangeAffectsActorSheets,makeCombatSheetRefreshScheduler} from '../scripts/combat/sheet-refresh-core.mjs';

const flag='flags.multiverse-d616.turnTracker';
test('only a known Turn Tracker flag-only update skips actor sheet redraws',()=>{
  const irrelevant=[
    {flags:{'multiverse-d616':{turnTracker:{movementUsed:3,actionUsed:1}}}},
    {[flag]:{reactionUsed:1}},
    {[flag+'.movementUsed']:3,_stats:{modifiedTime:12},_id:'cb'},
    {'flags.multiverse-d616':{turnTracker:{actionUsed:0}}},
  ];
  const relevant=[
    undefined,null,{},{_id:'cb'},{name:'Hero'},
    {[flag+'.actionUsed']:1,initiative:20},
    {[flag+'.movementUsed']:2,hidden:true},
    {flags:{'multiverse-d616':{turnTracker:{},temporaryMovementPower:{}}}},
    {flags:{'multiverse-d616':{'-=turnTracker':null}}},
    {flags:{other:{turnTracker:{}}}}, {actorId:'new'},{tokenId:'new'},
    {[flag+'.actionUsed']:0,'flags.other.flag':true},
  ];
  for(const payload of irrelevant)assert.equal(combatantChangeAffectsActorSheets(payload),false,JSON.stringify(payload));
  for(const payload of relevant)assert.equal(combatantChangeAffectsActorSheets(payload),true,JSON.stringify(payload));
  const source=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
  assert.match(source,/hook === 'updateCombatant' && !combatantChangeAffectsActorSheets\(changed\)/);
});

test('isolated counter spends schedule zero sheet redraws; roster changes remain scheduled',()=>{
  let frames=0,renders=0;
  const schedule=makeCombatSheetRefreshScheduler(()=>renders++,cb=>{frames++;cb();});
  const hook=change=>{if(combatantChangeAffectsActorSheets(change))schedule()};
  for(let n=0;n<40;n++)hook({[flag+'.movementUsed']:n});
  assert.equal(frames,0);
  hook({[flag+'.movementUsed']:1,tokenId:'replacement'});
  hook({initiative:18});
  assert.equal(frames,2);assert.equal(renders,2);
});
