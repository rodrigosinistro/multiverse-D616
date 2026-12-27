import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {performance} from 'node:perf_hooks';
import {readCompendiumItems} from './helpers/read-compendium.mjs';
import {legacyPrereqs,legacyReconcile} from './fixtures/catalog-v302/legacy-mmc-reference.mjs';
import {reconcilePowerCatalog} from '../apps/charactermancer/scripts/utils/mmc-power-catalog.mjs';
import {createMmcLookup,createMmcListView,bindMmcListAction} from '../apps/charactermancer/scripts/utils/mmc-list-search.mjs';

const data=Object.fromEntries(['powers','traits','tags','origins','occupations'].map(kind=>[kind,readCompendiumItems(kind)]));
const byName=(kind,name)=>data[kind].find(x=>x.name===name);
const src=readFileSync(new URL('../apps/charactermancer/scripts/charactermancer.js',import.meta.url),'utf8');
const MMC=vm.runInNewContext(src.replace(/^import .*;\s*$/gm,'')+'\nMMCCharactermancer;',{
  foundry:{applications:{api:{ApplicationV2:class {}}}},Hooks:{once(){},on(){}},console
});
const serialize=x=>JSON.parse(JSON.stringify(x));
const power=(id,name,effect,extra={})=>({_id:id,name,system:{powerSet:'Custom',effect,...extra},effects:[]});

test('Stage 2: reconciliation with indexed identities retains exact previous output, including all current compendium powers',()=>{
  const base=data.powers;
  const duplicate=structuredClone(base.slice(0,18)).map(p=>({...p,_id:'imported-'+p._id}));
  const corrections=new Map([[base[5]._id,{name:base[5].name,prerequisites:'Rank 4'}]]);
  const result=reconcilePowerCatalog(base,duplicate,base.slice(10,20),corrections);
  assert.deepEqual(result,legacyReconcile(base,duplicate,base.slice(10,20),corrections));
  assert.equal(result.length,400);
});

test('Stage 2: indexed reconciliation preserves first match for ID/content collisions, changed IDs and key mutations',()=>{
  const rows=[power('a','X','one'),power('b','X','two'),power('c','Y','three')];
  const pack=[power('b','X','one'),power('b','X','three'),power('d','X','three'),power('a','Z','four'),power('c','Y','')];
  const world=[power('d','Z','four'),power('b','X','three'),power('a','Y','')];
  assert.deepEqual(reconcilePowerCatalog(rows,pack,world),legacyReconcile(rows,pack,world));
  // Deterministic permutations with collisions, missing effects and stubs.
  let seed=1357;const rand=n=>{seed=(seed*1664525+1013904223)>>>0;return seed%n;};
  for(let trial=0;trial<100;trial++){
    const gen=()=>Array.from({length:30},()=>power('id'+rand(14),'P'+rand(9),['','one','two','three'][rand(4)],{powerSet:'Set'+rand(3)}));
    const b=gen(),p=gen(),w=gen();
    assert.deepEqual(reconcilePowerCatalog(b,p,w),legacyReconcile(b,p,w),'trial '+trial);
  }
});

test('Stage 2: all prerequisites retain exact outcomes and missing messages at ranks 1–6 with different grants and abilities',()=>{
  const app=new MMC();
  const chosen=[byName('powers','Grow 1'),byName('powers','Jump 1'),byName('powers','Speed Run 1')];
  let checks=0;
  for(let rank=1;rank<=6;rank++){
    const state={data,rank,abilities:{mle:rank,agl:{value:rank+1},res:1,ego:3,log:rank,vig:2},
      chosenPowers:rank%2?chosen:[],origin:rank%2?byName('origins','Mythic'):byName('origins','Alien: Brood'),
      occupation:byName('occupations','Assassin'),selectedTraits:[byName('traits','Abrasive')],selectedTags:[byName('tags','Amphibious')]};
    const ctx={allP:data.powers,grantedNameSet:new Set(['Shrink 2']),grantedIdSet:new Set([chosen[0]._id])};
    const shared={...ctx,reuseFacts:true};
    const extra=['Grow 2 or Shrink 2','Pré: Rank 5, Logic 4+','Trait: Abrasive; Tag: Amphibious',
      'Mythic Origin','Power: Grow 1','Unknown Rule','Grow 1 or Unrecognized','None','Nenhum','Rank 2, Rank 2'];
    for(const pre of [...data.powers.map(p=>p.system.prerequisites),...extra]){
      const expected=legacyPrereqs(pre,state,ctx);
      assert.deepEqual(serialize(app._meetsAllPrereqs(pre,state,shared)),expected,'rank '+rank+' / '+pre);
      checks++;
    }
  }
  assert.equal(checks,2460);
});

test('Stage 2: one prerequisite index per render; fresh validation after selection/revocation',()=>{
  const app=new MMC();
  const state={data,rank:3,chosenPowers:[]};
  let builds=0;const build=app._preparePrereqFacts.bind(app);
  app._preparePrereqFacts=(...a)=>{builds++;return build(...a);};
  const ctx={allP:data.powers,reuseFacts:true};
  for(const p of data.powers)app._meetsAllPrereqs(p.system.prerequisites,state,ctx);
  assert.equal(builds,1);
  assert.equal(app._meetsAllPrereqs('Grow 1',state).ok,false);
  state.chosenPowers=[byName('powers','Grow 1')];
  assert.equal(app._meetsAllPrereqs('Grow 1',state).ok,true);
  state.chosenPowers=[];
  assert.equal(app._meetsAllPrereqs('Grow 1',state).ok,false);
  assert.equal(builds,4);
});

test('Stage 2: name/description search retains order, case semantics, identity and namesakes',()=>{
  const all=data.powers;
  const query=createMmcLookup(all);
  for(const q of ['', 'FLARE','jump','  jump','power','not found']){
    assert.deepEqual(query.search(q),all.filter(p=>p.name.toLowerCase().includes(q.toLowerCase())));
  }
  assert.equal(query.search('Flare').filter(p=>p.name==='Flare').length,2);
  const traits=createMmcLookup(data.traits,{description:true});
  for(const q of ['','ABRASIVE','o personagem','  ','not found']){
    assert.deepEqual(traits.search(q),data.traits.filter(t=>t.name.toLowerCase().includes(q.toLowerCase())||String(t.system.description||'').toLowerCase().includes(q.toLowerCase())));
  }
  for(const item of all)assert.equal(query.byId.get(item._id),item);
});

test('Stage 2: cached rows are lazy, reused across narrowing/widening, and no-op queries cause no DOM writes',()=>{
  const items=[power('a','Alpha',''),power('b','Beta',''),power('c','Alpine','')];
  const fake={scrollTop:42,children:[],writes:0,replaceChildren(...nodes){this.children=nodes;this.writes++;}};
  let builds=0;
  const update=createMmcListView(fake,createMmcLookup(items),item=>({item,n:++builds}));
  update('alp');assert.equal(builds,2);const [one,two]=fake.children;
  assert.equal(update('ALP'),false);assert.equal(fake.writes,1);
  update('alpha');assert.equal(fake.children[0],one);
  update('');assert.equal(builds,3);assert.equal(fake.children[2],two);
  update('not here');assert.equal(fake.children.length,0);
  update('alp');assert.deepEqual(fake.children,[one,two]);assert.equal(builds,3);assert.equal(fake.scrollTop,42);
});

test('Stage 2: delegated click ignores disabled/foreign elements and never binds repeatedly',()=>{
  const events=[];const root={addEventListener(name,handler){events.push({name,handler});},contains(button){return button.inside;}};
  let fired=0;bindMmcListAction(root,'data-add-power',()=>fired++);
  const invoke=button=>events[0].handler({target:{closest:()=>button}});
  invoke({inside:true,disabled:false});invoke({inside:true,disabled:true});invoke({inside:false,disabled:false});invoke(null);
  assert.equal(fired,1);assert.equal(events.length,1);
});

test('Stage 2: benchmark of logical prerequisite index builds and catalog merge (not Foundry frame timing)',()=>{
  const app=new MMC(),state={rank:3,data,chosenPowers:[]},ctx={allP:data.powers};
  const prereqs=data.powers.map(p=>p.system.prerequisites);
  let t=performance.now();const older=prereqs.map(p=>legacyPrereqs(p,state,ctx));const legacyMs=performance.now()-t;
  t=performance.now();const shared={...ctx,reuseFacts:true},newer=prereqs.map(p=>serialize(app._meetsAllPrereqs(p,state,shared)));const optimizedMs=performance.now()-t;
  assert.deepEqual(newer,older);
  t=performance.now();const before=legacyReconcile(data.powers);const oldMergeMs=performance.now()-t;
  t=performance.now();const after=reconcilePowerCatalog(data.powers);const newMergeMs=performance.now()-t;
  assert.deepEqual(after,before);
  console.info('Stage 2 benchmark',JSON.stringify({powers:prereqs.length,prerequisiteIndexesBefore:prereqs.filter(p=>p&&!/^none$/i.test(p.trim())).length,prerequisiteIndexesAfter:1,legacyMs,optimizedMs,oldMergeMs,newMergeMs}));
});

test('Stage 2: wizard power page interaction simulation: search, delegated buttons, fresh prerequisites and no typeahead rerender',async()=>{
  const {testDocument}=await import('./helpers/mmc-test-dom.mjs');
  const {samePower,powersInSelectedSet}=await import('../apps/charactermancer/scripts/utils/mmc-power-catalog.mjs');
  const ctx={foundry:{applications:{api:{ApplicationV2:class {}}},utils:{deepClone:structuredClone}},
    Hooks:{once(){},on(){}},console,document:testDocument,requestAnimationFrame:fn=>fn(),setTimeout:fn=>fn(),
    game:{i18n:{lang:'pt-BR'}},ui:{notifications:{warn(){}}},
    CONFIG:{MULTIVERSE_D616:{elements:{gravity:{label:'Gravity'},plasma:{label:'Plasma'}}}},
    samePower,powersInSelectedSet,isElementalControlPower:p=>p?.system?.powerSet==='Elemental Control',
    createMmcLookup,createMmcListView,bindMmcListAction};
  const C=vm.runInNewContext(src.replace(/^import .*;\s*$/gm,'')+'\nMMCCharactermancer;',ctx);
  const app=new C();
  app.mmcState.data=data;app.mmcState.rank=3;app.step=4;app.mmcState.powerSet='Magic';app.mmcState.powerSets=['Magic','Resize','Elemental Control'];
  let renders=0,root,info;
  app.render=()=>{renders++;root=app._renderPowers();};app._mmcShowPowerEffect=p=>{info=p;};
  app.render();
  const search=value=>{const input=root.querySelector('input[name="search-powers-basic"]');input.value=value;input.emit('input');return input;};
  search('Flare');const exact=data.powers.find(p=>p.name==='Flare'&&p.system.powerSet==='Magic');
  assert.equal(root.querySelectorAll('[data-power-info]').length,1);
  const first=root.querySelector('[data-power-info]');search('zzzz');assert.equal(root.querySelectorAll('[data-power-info]').length,0);search('Flare');
  assert.equal(root.querySelector('[data-power-info]'),first);
  first.emit('click');assert.equal(info._id,exact._id);
  const input=search('Energy Absorption');
  assert.equal(root.querySelectorAll('[data-add-power]').length,0);
  assert.equal(renders,1);
  input.emit('keydown',{key:'Escape'});assert.equal(app.mmcState.search.powers,'');assert.equal(renders,1);
  app.mmcState.rank=4;app.render();search('Energy Absorption');
  const button=root.querySelector('[data-add-power]');assert.ok(button);
  button.emit('click');assert.equal(app.mmcState.chosenPowers.length,1);
  assert.ok(root.querySelector('[data-remove-power]'));
  root.querySelector('[data-remove-power]').emit('click');
  assert.equal(app.mmcState.chosenPowers.length,0);
  app.mmcState.rank=5;app.mmcState.powerSet='Resize';app.mmcState.search.powers='Grow 2';app.render();
  assert.equal(root.querySelectorAll('[data-add-power]').length,0);
  search('Grow 1');root.querySelector('[data-add-power]').emit('click');
  search('Grow 2');assert.equal(root.querySelectorAll('[data-add-power]').length,1);
  // Reject selection on a detached stale snapshot after catalog replacement.
  const stale=root.querySelector('[data-add-power]');app.mmcState.data={...data};stale.emit('click');assert.equal(app.mmcState.chosenPowers.length,1);
});

test('Stage 2: occupation, origin, trait and tag pages preserve search, grants, rank limits and repeatable selections',async()=>{
  const {testDocument}=await import('./helpers/mmc-test-dom.mjs');
  const ctx={foundry:{applications:{api:{ApplicationV2:class {}}},utils:{deepClone:structuredClone}},
    Hooks:{once(){},on(){}},console,document:testDocument,requestAnimationFrame:fn=>fn(),
    game:{i18n:{lang:'pt-BR'}},ui:{notifications:{warn(){}}},createMmcLookup,createMmcListView,bindMmcListAction};
  const C=vm.runInNewContext(src.replace(/^import .*;\s*$/gm,'')+'\nMMCCharactermancer;',ctx);
  const app=new C();app.mmcState.data=data;app.mmcState.rank=4;
  let root=app._renderListStep('origin');
  const search=(selector,q)=>{const input=root.querySelector(selector);input.value=q;input.emit('input');};
  search('.mmc-search','Weird Science: Power Cosmic');
  assert.equal(root.querySelectorAll('[data-pick]').length,0);
  app.mmcState.rank=5;root=app._renderListStep('origin');
  search('.mmc-search','Weird Science: Power Cosmic');root.querySelector('[data-pick]').emit('click');
  assert.equal(app.mmcState.origin.name,'Weird Science: Power Cosmic');
  root=app._renderListStep('occupation');
  search('.mmc-search','Assassin');root.querySelector('[data-pick]').emit('click');
  assert.equal(app.mmcState.occupation.name,'Assassin');
  app.mmcState.origin=byName('origins','Mythic');
  app.mmcState.occupation=null;
  let renders=0;
  app.render=()=>{renders++;root=app._renderTraitsTags();};
  app.render();
  const trait=data.traits.find(t=>t.system.multiple===true),tag=data.tags.find(t=>t.system.multiple===true);
  search('input[name="search-tags"]','Allspeak');
  assert.equal(root.querySelectorAll('[data-add-tag]').length,0,'origin grants Allspeak');
  search('input[name="search-traits"]',trait.name);
  assert.equal(renders,1);
  const tbtn='[data-add-trait="'+trait._id+'"]',gbtn='[data-add-tag="'+tag._id+'"]';
  root.querySelector(tbtn).emit('click');root.querySelector(tbtn).emit('click');
  assert.equal(app.mmcState.selectedTraits.length,2);
  root.querySelector('[data-remove-trait-index]').emit('click');assert.equal(app.mmcState.selectedTraits.length,1);
  search('input[name="search-tags"]',tag.name);root.querySelector(gbtn).emit('click');root.querySelector(gbtn).emit('click');
  assert.equal(app.mmcState.selectedTags.length,2);
  root.querySelector('[data-remove-tag-index]').emit('click');assert.equal(app.mmcState.selectedTags.length,1);
  assert.equal(app.mmcState.search.traits,trait.name);
  assert.equal(app.mmcState.search.tags,tag.name);
});
