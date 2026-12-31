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
test('C01/C03: Brood grants Mighty 1 and Villainous exactly once; later origin change cannot duplicate a selected power',async()=>{
  const h=harness(3);h.app.mmcState.origin=pick('origins','Alien: Brood');
  assert.equal(h.button(p('Mighty 1','Basic')),null);
  const a=await h.finalize();
  assert.equal(a.items.filter(i=>i.name==='Mighty 1').length,1);
  assert.equal(a.items.filter(i=>i.name==='Villainous').length,1);
  assert.equal(a.items.filter(i=>i.name==='Villianous').length,0);
  const h2=harness(3);h2.select(p('Mighty 1','Basic'));h2.app.mmcState.origin=pick('origins','Alien: Brood');await h2.fail(/já concedido/);
});
test('C08: downgrading Rank rejects a formerly valid minimum-Rank origin before any write',async()=>{
  const h=harness(5);h.app.mmcState.origin=pick('origins','Weird Science: Power Cosmic');h.changeRank(3);
  await h.fail(/Power Cosmic: requer Rank 5/);
  h.changeRank(5);assert.ok((await h.finalize()).items.some(i=>i.name==='Power Cosmic'));
});
test('C09: downgrading Rank rejects Energy Absorption and allows correction without losing choices',async()=>{
  const h=harness(4);h.select(p('Energy Absorption','Basic'));h.changeRank(3);
  await h.fail(/Energy Absorption: falta Rank 4/);assert.equal(h.app.mmcState.chosenPowers.length,1);
  h.changeRank(4);assert.ok((await h.finalize()).items.some(i=>i.name==='Energy Absorption'));
});
test('C10: removing a prerequisite Grow tier blocks creation; valid tier chain still collapses to highest',async()=>{
  const h=harness(5);h.select(p('Grow 1','Resize'));h.select(p('Grow 2','Resize'));
  h.app._renderPowers().querySelector(`[data-remove-power="${p('Grow 1')._id}"]`).emit('click');
  await h.fail(/Grow 2: falta Poder: Grow 1/);
  h.select(p('Grow 1','Resize'));const actor=await h.finalize();
  assert.ok(actor.items.some(i=>i.name==='Grow 2'));assert.ok(!actor.items.some(i=>i.name==='Grow 1'));
});
test('C11: removing Sorcerous in the actual tag UI blocks Bolts of Balthakk',async()=>{
  const h=harness(3);h.app.mmcState.selectedTags=[pick('tags','Sorcerous')];h.select(p('Bolts of Balthakk','Magic'));
  h.app._renderTraitsTags().querySelector('[data-remove-tag-index="0"]').emit('click');
  await h.fail(/Bolts of Balthakk: falta Tag: Sorcerous/);
  h.app.mmcState.selectedTags=[pick('tags','Sorcerous')];assert.ok(await h.finalize());
});
test('C12: prospective second set lowers cap before selection and final validation catches stale over-limit draft',async()=>{
  const h=harness(2),a=h.app;
  const candidates=data.powers.filter(p=>['Basic','Martial Arts'].includes(p.system.powerSet)&&a._meetsAllPrereqs(p.system.prerequisites,a.mmcState).ok);
  a.mmcState.chosenPowers=[candidates.find(p=>p.system.powerSet==='Martial Arts'),...candidates.filter(p=>p.system.powerSet==='Basic'&&!/\d$/.test(p.name)).slice(0,7)];
  assert.equal(a._computePowerLimit(),9);
  const second=data.powers.find(p=>p.system.powerSet==='Magic'&&a._meetsAllPrereqs(p.system.prerequisites,a.mmcState).ok);
  assert.equal(h.button(second),null);assert.equal(a.mmcState.chosenPowers.length,8);
  a.mmcState.chosenPowers.push(second);assert.equal(a._computePowerLimit(),8);await h.fail(/excedem o limite/);
});
test('C13: at Rank 1 the second non-Basic set is blocked, including after a downgrade',async()=>{
  const h=harness(2),a=h.app;
  const candidates=data.powers.filter(p=>p.system.powerSet!=='Basic'&&a._meetsAllPrereqs(p.system.prerequisites,a.mmcState).ok&&a._meetsAllPrereqs(p.system.prerequisites,{...a.mmcState,rank:1}).ok);
  const first=candidates[0],second=candidates.find(x=>x.system.powerSet!==first.system.powerSet);
  h.select(first);h.select(second);h.changeRank(1);await h.fail(/Rank 1: apenas Basic/);
  a.mmcState.chosenPowers=[first];assert.equal(h.button(second),null);assert.ok(await h.finalize());
});
test('C14: extra Traits are revalidated after downgrade, and repeatable traits are counted per occurrence',async()=>{
  const h=harness(4);h.app.mmcState.selectedTraits=data.traits.slice(0,4);h.changeRank(2);
  await h.fail(/Traços bônus/);
  h.app.mmcState.selectedTraits=[pick('traits','Famous'),pick('traits','Famous')];
  assert.equal((await h.finalize()).items.filter(i=>i.name==='Famous').length,2);
});
test('C15: correct Miniature option and legacy typo both produce recognized size and dimensions',async()=>{
  for(const size of ['MINIATURE','MINATURE']){
    const h=harness();assert.match(h.app._bioSelectSize('size','Tamanho',size),/value="MINIATURE" selected/);
    h.app.mmcState.bio.size=size;const actor=await h.finalize();
    assert.equal(actor.data.system.size,'miniature');assert.equal(effectiveActorTokenSize(actor.data),'miniature');
    assert.equal(actor.data.prototypeToken.width,.3);
  }
});
test('C16: all supported sizes initialize X, Y and Z dimensions while retaining token model and name',async()=>{
  for(const size of ['MICROSCOPIC','MINIATURE','TINY','LITTLE','SMALL','AVERAGE','BIG','HUGE','GIGANTIC','TITANIC','GARGANTUAN']){
    const h=harness();h.app.mmcState.bio.size=size;h.app.mmcState.bio.codename='Test Hero';
    const a=await h.finalize();const dim=tokenSizeDimensions(size);
    for(const [k,v] of Object.entries(dim))assert.equal(a.data.prototypeToken[k],v);
    assert.equal(a.data.prototypeToken.name,'Test Hero');assert.deepEqual(a.data.prototypeToken.texture,model.prototypeToken.texture);
  }
});
test('C17: failure or incomplete embedded write compensates only the new Actor and permits retry',async()=>{
  for(const key of ['failItems','shortItems']){
    const h=harness();h.app.mmcState.origin=pick('origins','Alien: Brood');h.opts[key]=true;
    assert.equal(await h.finalize(),null);assert.equal(h.actors.length,1);assert.equal(h.actors[0],h.existing);assert.equal(h.opts.deleteCalls,1);
    h.opts[key]=false;assert.ok(await h.finalize());assert.equal(h.actors.length,2);
  }
});
test('C17: if permissions or a module prevent compensation, report incomplete new Actor explicitly; never delete preexisting one',async()=>{
  const h=harness();h.app.mmcState.origin=pick('origins','Alien: Brood');h.opts.failItems=true;h.opts.failDelete=true;
  await h.finalize();assert.equal(h.actors[0],h.existing);assert.equal(h.opts.deleteCalls,1);assert.ok(h.notices.some(n=>/personagem incompleto/.test(n)));
  await h.finalize();assert.equal(h.opts.createCalls,1);
});
test('C18: concurrent Apply calls and repeated clicks after success produce one Actor only, even if close fails',async()=>{
  const h=harness();let release;h.opts.gate=new Promise(r=>release=r);h.opts.closeFails=true;
  const a=h.finalize(),b=h.finalize();await Promise.resolve();assert.equal(h.opts.createCalls,1);release();await Promise.all([a,b]);
  await h.finalize();assert.equal(h.opts.createCalls,1);assert.equal(h.actors.length,2);
});
test('C19: repository refresh rejects removed or changed selections; valid current custom document still imports',async()=>{
  const h=harness();const custom={...p('Flight 1','Basic'),_id:'custom',name:'Custom Power'};
  h.app.mmcState.chosenPowers=[custom];h.app.mmcState.data={...data,powers:[...data.powers,custom]};
  h.app._loaded=true;let current=data;h.app._catalogRepository={read:async()=>current};h.app._registerCatalogHooks=()=>{};
  await h.fail(/Custom Power: seleção removida ou alterada/);
  current={...data,powers:[...data.powers,{...custom,system:{...custom.system,effect:'changed'}}]};await h.fail(/Custom Power: seleção removida ou alterada/);
  h.app.mmcState.chosenPowers=[current.powers.at(-1)];assert.ok((await h.finalize()).items.some(x=>x.name==='Custom Power'));
});
test('C19: catalog invalidation while awaiting preparation is caught before a new Actor is created',async()=>{
  const h=harness();const custom={...p('Flight 1','Basic'),_id:'custom',name:'Custom Power',uuid:'Item.custom'};
  const enriched={...data,powers:[...data.powers,custom]};h.app.mmcState.data=enriched;h.app.mmcState.chosenPowers=[custom];
  let current=enriched,release,started;const startedPromise=new Promise(r=>started=r);
  h.opts.uuidGate=new Promise(r=>release=r);h.app._loaded=true;h.app._registerCatalogHooks=()=>{};
  h.app._catalogRepository={read:async()=>{started();return current;}};
  const pending=h.finalize();await startedPromise;current=data;release();await pending;
  assert.equal(h.opts.createCalls,0);assert.ok(h.notices.some(n=>/seleção removida/.test(n)));
});
