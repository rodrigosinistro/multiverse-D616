import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {readCompendiumItems} from './helpers/read-compendium.mjs';
import {testDocument} from './helpers/mmc-test-dom.mjs';
import {createMmcLookup,createMmcListView,bindMmcListAction} from '../apps/charactermancer/scripts/utils/mmc-list-search.mjs';
import {samePower,powersInSelectedSet,prepareCharacterPowers,powerIdentity} from '../apps/charactermancer/scripts/utils/mmc-power-catalog.mjs';
import {isElementalControlPower,hasPlasmaPower,isCadmiumWeakness,cadmiumTraitData} from '../scripts/godzilla-powers.mjs';
import {effectiveActorTokenSize,tokenSizeDimensions} from '../scripts/token-size.mjs';
import {normalizeItemEffectDurations} from '../scripts/active-effect-v14-compat.mjs';
const source=readFileSync(new URL('../apps/charactermancer/scripts/charactermancer.js',import.meta.url),'utf8');
const model=JSON.parse(readFileSync(new URL('../apps/charactermancer/data/actor-modelo.json',import.meta.url),'utf8'));
const data=Object.fromEntries(['powers','traits','tags','origins','occupations'].map(k=>[k,readCompendiumItems(k)]));
const pick=(kind,name)=>data[kind].find(x=>x.name===name);
const p=(name,set)=>data.powers.find(x=>x.name===name&&(!set||x.system.powerSet===set));
function harness(rank=3){
  const actors=[],notices=[],errors=[],existing={id:'existing',items:[]};actors.push(existing);
  const opts={failItems:false,shortItems:false,failDelete:false,gate:null,uuidGate:null,closeFails:false,createCalls:0,deleteCalls:0};
  const ctx={foundry:{applications:{api:{ApplicationV2:class {}}},utils:{deepClone:structuredClone,mergeObject:(a,b)=>({...b,...a})}},
    Hooks:{once(){},on(){}},console:{warn(){},error(...args){errors.push(args)},log(){}},document:testDocument,requestAnimationFrame:f=>f(),setTimeout:f=>f(),
    game:{i18n:{lang:'pt-BR'}},ui:{notifications:{warn:s=>notices.push(s),error:s=>notices.push(s),info:s=>notices.push(s)}},
    CONFIG:{MULTIVERSE_D616:{elements:{gravity:{label:'Gravity'},plasma:{label:'Plasma'}}}},
    Actor:{async create(actorData,options){
      opts.createCalls++;assert.equal(options.renderSheet,false);
      const actor={id:'new-'+opts.createCalls,name:actorData.name,data:structuredClone(actorData),items:[],sheet:{async render(){assert.equal(actor.items.length,actor.expectedItems??actor.items.length)}},
        async createEmbeddedDocuments(type,items){
          assert.equal(type,'Item');actor.expectedItems=items.length;
          if(opts.failItems)throw Error('Item validation denied');
          if(opts.shortItems){this.items.push(structuredClone(items[0]));return this.items;}
          this.items.push(...structuredClone(items));return items;
        },
        async delete(){opts.deleteCalls++;if(opts.failDelete)throw Error('Permission denied');actors.splice(actors.indexOf(this),1);return this;}
      };actors.push(actor);if(opts.gate)await opts.gate;return actor;
    }},
    fromUuid:async()=>{if(opts.uuidGate)await opts.uuidGate;return null;},
    createMmcLookup,createMmcListView,bindMmcListAction,samePower,powersInSelectedSet,prepareCharacterPowers,powerIdentity,isElementalControlPower,hasPlasmaPower,isCadmiumWeakness,cadmiumTraitData,tokenSizeDimensions,normalizeItemEffectDurations};
  const C=vm.runInNewContext(source.replace(/^import .*;\s*$/gm,'')+'\nMMCCharactermancer;',ctx);
  const app=new C();Object.assign(app.mmcState,{rank,data,actorModel:structuredClone(model),powerSets:[...new Set(data.powers.map(x=>x.system.powerSet).filter(x=>x!=='Basic'))],powerSet:'Resize'});
  app.close=()=>{if(opts.closeFails)throw Error('close failure');};app._refreshPowerChips=()=>{};app.render=()=>{};app.step=5;
  const finalize=async()=>{app.step=5;await app._onNext();return actors.length>1?actors.at(-1):null;};
  const fail=async(pattern)=>{assert.equal(await finalize(),null);assert.equal(opts.createCalls,0);assert.ok(notices.some(x=>pattern.test(x)),notices.join(' | '));};
  function button(item){app.mmcState.powerSet=item.system.powerSet==='Basic'?'Resize':item.system.powerSet;app.mmcState.search.powers=item.name;const r=app._renderPowers();return r.querySelector(`[data-add-power="${item._id}"]`);}
  function select(item){const b=button(item);assert.ok(b,item.name+' should be selectable');b.emit('click');}
  function changeRank(r){const b=app._renderRankStep().querySelector(`[data-pick-rank="${r}"]`);assert.ok(b);b.emit('click');}
  return {app,opts,actors,existing,notices,errors,finalize,fail,select,button,changeRank};
}

const {prepareCombatantInitiativeRoll}=await import('../scripts/combat/initiative-passive-roll.mjs');
const {resolveTurnResourceState}=await import('../scripts/combat/reaction-limits.mjs');
const {sanitizeTurnState,validateTurnConsumption,consumeTurnResources}=await import('../scripts/combat/turn-tracker-core.mjs');
const {hudResourceState}=await import('../scripts/combat/hud-resource-state.mjs');
const {hasHealingFactor}=await import('../scripts/ongoing-power-effects.mjs');
const {hasRestoringFactor}=await import('../scripts/godzilla-powers.mjs');
const {normalizeCustomRule,CUSTOM_RULES_KEY,CUSTOM_RULES_ENABLED_KEY}=await import('../scripts/custom-automations.mjs');
test('INT-12 actual wizard output feeds native Lightning, Combat Reflexes, legacy Central and HUD without duplicate benefits',async()=>{
 const h=harness(4);h.app.mmcState.origin=pick('origins','Monstrous: Werewolf');
 h.app.mmcState.selectedTraits=[pick('traits','Combat Reflexes')];
 h.select(p('Lightning Actions','Super-Speed'));h.select(p('Restoring Factor','Basic'));
 const created=await h.finalize();assert.ok(created);
 const actor={...created.data,id:'new',uuid:'Actor.new',items:created.items.map((i,k)=>({...i,id:'item'+k})),effects:[]};
 for(const i of actor.items)i.actor=actor;
 assert.equal(hasHealingFactor(actor),true);assert.equal(hasRestoringFactor(actor),true);
 const lightning=normalizeCustomRule({id:'legacy-LA',name:'Old rule',trigger:'passivePower',powerName:'Lightning Actions',effects:[{effectType:'extraAction'},{effectType:'extraReaction'},{effectType:'initiativeMarvelM'}],enabled:true});
 globalThis.game={settings:{get(_s,k){return {[CUSTOM_RULES_KEY]:[lightning],[CUSTOM_RULES_ENABLED_KEY]:true}[k];}}};
 const scene={id:'sc'},token={id:'token',actor,isOwner:true,document:{id:'token',parent:scene,movementAction:'walk'}};
 const cb={id:'cb',actor,tokenId:'token',sceneId:'sc',getFlag(){return null}};
 const combat={id:'encounter',scene,started:true,combatants:[cb]};
 class Roll{constructor(formula,data,options){Object.assign(this,{formula,data,options});}}
 assert.equal(prepareCombatantInitiativeRoll(cb,{formula:'{1d6,1dm,1d6}',options:{},data:{}},Roll).options.forceMarvelM,true);
 let state=resolveTurnResourceState(sanitizeTurnState({},6),actor,'attack');
 assert.deepEqual([state.actionMax,state.reactionMax],[2,1]); // Combat Reflexes retains its one independent reaction.
 assert.equal(validateTurnConsumption(state,['action']),true);state=consumeTurnResources(state,['action']);
 const hud=hudResourceState({actor,token,combat,tracker:{getState:()=>state}});
 assert.deepEqual([hud.actions,hud.reactions,hud.remaining],[1,1,6]);
 assert.equal(actor.items.filter(p=>p.name==='Mighty 1').length,1);
 assert.equal(actor.items.filter(p=>p.name==='Lightning Actions').length,1);
});
