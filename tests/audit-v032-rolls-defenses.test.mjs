import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {readCompendiumItems} from './helpers/read-compendium.mjs';
import {testDocument} from './helpers/mmc-test-dom.mjs';
import {resolvePowerRoll,checkPowerOutcome,hasNaturalUltimateFantastic} from '../scripts/power-rolls.mjs';
import {normalizeConditionDefense,getMarvelOutcome} from '../scripts/power-conditions.mjs';
import {SUPPRESS,boostSuccessfulOutcome,suppressFantastic} from '../scripts/power-control-rules.mjs';
import {adjudicateTargetOutcome,rollSignature,MULTI_TARGET_DECISION_KEY} from '../scripts/multi-target-combat.mjs';
import {naturalSixM6,combatAttackLabel,combatChatVisibleOutcome} from '../scripts/combat-chat-v164.mjs';
import {teamFantasticForTarget} from '../scripts/team-maneuvers-effects.mjs';
import {quickTossOutcome} from '../scripts/native-priority-lot2.mjs';
import {isAttackItem} from '../scripts/activated-movement-powers.mjs';
import {shouldPromptForTargets} from '../scripts/smart-targets.mjs';

const SYS='multiverse-d616';
const items=readCompendiumItems('powers');
const historical=JSON.parse(readFileSync(new URL('fixtures/catalog-v302/powers.json',import.meta.url),'utf8')).items;
const item=id=>{const p=items.find(x=>x._id===id);assert.ok(p,id);return structuredClone(p);};
const oldItem=id=>{const p=historical.find(x=>x._id===id);assert.ok(p,id);return structuredClone(p);};
const source=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
// Execute the production preview method and production damage adjudication
// loop with the same data. Only Foundry UI/document access and absent barriers
// are mocked; the defense resolution and outcome code are real imports.
const start=source.indexOf('  async _enrichAttackTargets(html) {');
const end=source.indexOf('  /* -------------------------------------------- */',start);
assert.ok(start>=0&&end>start);
const method=source.slice(start,end);
const damageStart=source.indexOf('    const attackTarget=chatMessage.getFlag("multiverse-d616","attackTarget")');
const damageEnd=source.indexOf('    if(!targetResultsReady',damageStart);
assert.ok(damageStart>0&&damageEnd>damageStart);
const damageLoop=source.slice(damageStart,damageEnd);
function elem(tag){
  const el=testDocument.createElement(tag);
  el.classList={add(...classes){el.className=classes.join(' ');}};
  return el;
}
function messageFixture({info,actor,total,attack=true,gm=true}){
  const token={uuid:'Scene.s.Token.target',name:'Alvo',documentName:'Token',actor};
  const ref={uuid:token.uuid,name:token.name};
  const flags={ability:info.ability,attackTarget:info.attackTarget,powerCheck:info.checkOnly,
    powerTargetNumber:info.targetNumber,targets:actor?[ref]:[]};
  const roll={total,isFantastic:false,terms:[]};
  const chatMessage={id:'attack',rolls:[roll],speaker:{},getFlag:(_,key)=>flags[key]};
  const game={user:{isGM:gm,id:gm?'gm':'player'},i18n:{localize:k=>k},scenes:new Map(),actors:new Map()};
  const ctx={game,foundry:{utils:{escapeHTML:x=>String(x)},dice:{terms:{ParentheticalTerm:class{},PoolTerm:class{}}}},
    document:{createElement:elem},fromUuid:async uuid=>uuid===token.uuid?token:null,
    mmIsInitiativeMessage:()=>false,M616_SYSTEM_ID:SYS,mmD616CollectLocalTargets:()=>[],
    normalizeConditionDefense,checkPowerOutcome,hasNaturalUltimateFantastic,getMarvelOutcome,
    boostSuccessfulOutcome,suppressFantastic,naturalSixM6,teamFantasticForTarget,
    adjudicateTargetOutcome,rollSignature,MULTI_TARGET_DECISION_KEY,combatAttackLabel,combatChatVisibleOutcome,
    findCrossingElementalBarrier:()=>null,quickTossOutcome,chatMessage,roll,item:null,abilityAbr:info.ability,
    resolvedTargets:actor?[{ref,document:token,actor}]:[]};
  const content=elem('div'),html={querySelectorAll:()=>[],querySelector:s=>s==='.message-content'?content:null};
  return {async preview(){
    const run=runInNewContext('({'+method+'})._enrichAttackTargets',ctx);
    await run.call(chatMessage,html);
    return content.children.map(c=>c.innerHTML||c.textContent||'').join('\n');
  },damage(){
    return runInNewContext('(()=>{'+damageLoop+'\nreturn outcomes;})()',ctx).get(ref.uuid);
  }};
}

test('v0.3.2 / ESP / lbIak9xp5RO0clFP: novo e antigo usam Logic vs Vigilance, oposição opcional',async()=>{
  const id='lbIak9xp5RO0clFP';
  for(const p of [item(id),oldItem(id)]){
    const info=resolvePowerRoll(p);
    assert.equal(info.ability,'log');assert.equal(info.attackTarget,'vig');
    assert.equal(info.optional,true);assert.equal(info.checkOnly,true);
    assert.equal(info.attack,false);assert.equal(isAttackItem(p),false);
    for(const [log,vig,success] of [[12,18,false],[18,12,true]]){
      const actor={items:[],effects:[],system:{abilities:{log:{defense:log},vig:{defense:vig}}}};
      const f=messageFixture({info,actor,total:15});
      const html=await f.preview();
      assert.match(html,new RegExp('Defesa: <b>'+vig+'</b>'));
      assert.match(html,new RegExp('class="target '+(success?'hit':'miss')+'"'));
      assert.doesNotMatch(html,/data-m616-quick/);
    }
    assert.equal(await messageFixture({info,total:15}).preview(),'','sem alvo, sem teste oposto');
  }
  const custom=oldItem(id);custom.system.attackTarget='ego';
  assert.equal(resolvePowerRoll(custom).attackTarget,'ego');
  custom.system.powerSet='Caseiro';custom.system.attackTarget='log';
  assert.equal(resolvePowerRoll(custom).attackTarget,'log');
  assert.equal(resolvePowerRoll(custom).optional,false);
  custom.system.powerSet='Telepathy';custom.system.attack=true;
  assert.equal(resolvePowerRoll(custom).attack,true,'ataque caseiro não é convertido');
});

for(const [id,name] of [['qtuUPTjtGj4sm5Kb','Understand Spoken Language'],['iuKh0lxRZYt8SKKf','Understand Written Language']])
test('v0.3.2 / '+name+' / '+id+': Logic TN 13, comparação automática sem alvo e sem DANO',async()=>{
  const legacy=oldItem(id);legacy.system.rollTargetNumber=0;legacy.system.powerCheck=false;
  for(const p of [item(id),legacy]){
    const info=resolvePowerRoll(p);
    assert.equal(info.ability,'log');assert.equal(info.attackTarget,null);
    assert.equal(info.targetNumber,13);assert.equal(info.checkOnly,true);
    assert.equal(info.attack,false);assert.equal(isAttackItem(p),false);
    assert.equal(shouldPromptForTargets(p,info),false);
    for(const [total,result] of [[12,'FALHA'],[13,'SUCESSO']]){
      // A marked token must not turn this fixed check into an opposed attack.
      const actor={items:[],effects:[],system:{abilities:{log:{defense:99}}}};
      const html=await messageFixture({info,actor,total,gm:false}).preview();
      assert.match(html.trim(),new RegExp('TN 13 \\| Total '+total+' \\| '+result+'$'));
      assert.doesNotMatch(html,/Defesa:|data-m616-quick/);
    }
  }
  legacy.system.rollTargetNumber=18;assert.equal(resolvePowerRoll(legacy).targetNumber,18);
  legacy.system.rollTargetNumber=0;legacy.system.attackTarget='ego';
  assert.equal(resolvePowerRoll(legacy).targetNumber,0);assert.equal(resolvePowerRoll(legacy).attackTarget,'ego');
  legacy.system.powerSet='Caseiro';assert.equal(resolvePowerRoll(legacy).checkOnly,false);
  assert.equal(resolvePowerRoll(items.find(p=>p.name==='Understand Sign Language')).targetNumber,0);
});

const defenseCases=[
  ['oNOWEQjs8ThfNr6O','Brawling','agl','mle'],
  ['DEpW2tZg8a68twPH','Evasion','mle','agl'],
  ['PGRJz0tbu73b76as','Integrity','ego','log'],
  ['IHiJS6dFPLqNbLrl','Wisdom','log','ego'],
];
for(const [id,name,base,alt] of defenseCases)test('v0.3.2 / '+name+' / '+id+': prévia, condições e dano usam defesa atual e respeitam supressão',async()=>{
  const p=item(id);
  const actor={items:new Map(),effects:[],system:{abilities:{[base]:{defense:18},[alt]:{defense:12}}}};
  p.id='owned';p.actor=actor;actor.items.set(p.id,p);
  const marker={id:'suppression',flags:{[SYS]:{[SUPPRESS]:{itemIds:[p.id]}}}};
  const info={ability:base==='log'?'ego':'log',attackTarget:base,attack:true,checkOnly:false,targetNumber:0};
  const verify=async(success,expected)=>{
    const f=messageFixture({info,actor,total:15});
    const html=await f.preview();
    assert.match(html,new RegExp('Defesa: <b>'+expected+'</b>'));
    assert.match(html,new RegExp('class="target '+(success?'hit':'miss')+'"'));
    assert.equal(f.damage().success,success);
    assert.equal(getMarvelOutcome({total:15},actor.system.abilities[normalizeConditionDefense(base,actor)].defense).success,success);
    const player=await messageFixture({info,actor,total:15,gm:false}).preview();
    assert.match(player,/Defesa: <b>\?\?<\/b>/);
    assert.doesNotMatch(player,/class="target (hit|miss)"/);
  };
  await verify(true,12);
  actor.effects.push(marker);await verify(false,18);
  marker.disabled=true;await verify(true,12);
  marker.disabled=false;marker.duration={expired:true};await verify(true,12);
  actor.effects=[];actor.items.clear();await verify(false,18);
  // The previous chat-only alias remains recognized consistently.
  p.name=name+' (teste)';actor.items.set(p.id,p);await verify(true,12);
  actor.items.clear();
  const data=item(id);
  const weapon={id:'equipment',type:'weapon',actor,system:{equipped:true},flags:{[SYS]:{attachedPowers:[{id:'attached',data}]}}};
  actor.items.set(weapon.id,weapon);await verify(true,12);
  weapon.system.equipped=false;await verify(false,18);
  // A custom explicit defense remains keyed to its own attribute, not the
  // ability rolled. No swaps for unrelated traits.
  assert.equal(normalizeConditionDefense('res',actor),'res');
});
