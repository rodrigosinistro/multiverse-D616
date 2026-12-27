import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';
import {readCompendiumItems} from './helpers/read-compendium.mjs';
import {CATALOG_IDENTITIES} from '../scripts/catalog-integrity.mjs';
import {createMmcCatalogRepository,isMmcCatalogItem,CORRECTED_POWER_IDS} from '../apps/charactermancer/scripts/utils/mmc-compendium-catalog.mjs';
import {resolvePowerRoll} from '../scripts/power-rolls.mjs';
import {reconcilePowerCatalog} from '../apps/charactermancer/scripts/utils/mmc-power-catalog.mjs';
import {loadBundledPowerCatalog,inspectPowerIndex} from '../scripts/system-diagnostics.mjs';

const kinds=['powers','occupations','origins','traits','tags'];
const stock=Object.fromEntries([...kinds,'items'].map(k=>[k,readCompendiumItems(k)]));
const powers=stock.powers;
const mkDoc=(data,visible=true)=>({...structuredClone(data),visible,toObject:()=>structuredClone(data)});
const mkItem=(id,name,type,sys={})=>({_id:id,name,type,system:sys,effects:[]});
function mkPack(id,contents,{visible=true,fail=false,block=null}={}){
  const p={collection:id,documentName:'Item',visible,indexCalls:0,documentCalls:0,queries:[],contents:contents.map(d=>mkDoc(d)),
    async getIndex(){p.indexCalls++;if(fail)throw Error('index');return p.contents.map(({_id,name,type})=>({_id,name,type}));},
    async getDocuments(query){p.documentCalls++;p.queries.push(query??null);if(block)await block();if(fail)throw Error('read');return p.contents.filter(d=>!query?true:query._id__in.includes(d._id));}};
  return p;
}
function mock({extras=[],world=[],missing=null}={}){
  const packs=new Map([...kinds,'items'].filter(k=>k!==missing).map(k=>['multiverse-d616.'+k,mkPack('multiverse-d616.'+k,stock[k])]));
  for(const p of extras)packs.set(p.collection,p);
  return {packs,items:{contents:world.map(d=>mkDoc(d))},user:{id:'player',isGM:false},system:{id:'multiverse-d616'}};
}
const pack=(g,k)=>g.packs.get('multiverse-d616.'+k);
const find=(data,kind,name)=>data[kind].find(d=>d.name===name);

test('Stage 1: actual system packs match generated identities; no duplicate rules in integrity manifest',async()=>{
  for(const [kind,items] of Object.entries(stock)){
    assert.deepEqual(items.map(d=>[d._id,d.name,d.type]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:0),CATALOG_IDENTITIES[kind]);
  }
  const identity=await loadBundledPowerCatalog();
  assert.equal(identity.length,400);
  assert.deepEqual(Object.keys(identity[0]).sort(),['_id','name','type']);
  assert.equal(inspectPowerIndex(identity,powers).findings.length,0);
  assert.ok(inspectPowerIndex(identity,powers.slice(1)).findings.some(x=>x.code==='missing-power'));
});

test('Stage 1: official reads are single-flight, five full pack calls, no equipment read; repeated renders reuse one snapshot',async()=>{
  const g=mock(),r=createMmcCatalogRepository(g);
  const [a,b]=await Promise.all([r.read(),r.read()]);
  assert.equal(a,b);
  assert.equal(await r.read(),a);
  assert.deepEqual(kinds.map(k=>a[k].length),[400,18,41,79,62]);
  assert.deepEqual(kinds.map(k=>pack(g,k).documentCalls),[1,1,1,1,1]);
  assert.equal(pack(g,'items').documentCalls,0);
  assert.equal(kinds.reduce((sum,k)=>sum+pack(g,k).indexCalls,0),0);
  assert.equal(a.powers.reduce((sum,p)=>sum+p.effects.length,0),52);
  assert.equal(find(a,'origins','Weird Science: Power Cosmic').system.minimumRank,5);
  assert.ok(find(a,'origins','Monstrous: Marvel Zombie').system.traits.some(t=>t.name==='Hard to Kill'));
  for(const name of ['Mythic','Mythic: Asgardian','Mythic: Olympian'])
    assert.ok(find(a,'origins',name).system.tags.some(t=>t.name==='Allspeak'));
  assert.ok(find(a,'origins','Animal'));
  assert.equal(find(a,'powers','Restoring Factor').system.powerSet,'Basic');
  assert.ok(find(a,'powers','Burrow'));
  assert.ok(find(a,'traits','Weakness: Cadmium'));
  assert.equal(find(a,'powers','Command Animal').img,'systems/multiverse-d616/icons/animal-control-tiger.png');
  assert.equal(a.powers.filter(p=>p.name==='Flare').length,2);
  for(const p of a.powers.filter(p=>p.name==='Flare'))assert.equal(resolvePowerRoll(p).checkOnly,true);
  assert.ok(find(a,'powers','Mighty 1').effects.length);
});


test('Stage 1: all 400 powers retain effective roll routing, prerequisites, and embedded effects of v0.2.302',async()=>{
  const legacy=JSON.parse(readFileSync(new URL('./fixtures/catalog-v302/powers.json',import.meta.url),'utf8')).items;
  const corrections=new Map(legacy.filter(p=>CORRECTED_POWER_IDS.includes(p._id)).map(p=>[p._id,{name:p.name,prerequisites:p.system.prerequisites}]));
  // Reproduce both reconciliation passes previously made by the wizard.
  const before=reconcilePowerCatalog(reconcilePowerCatalog(legacy,powers,[],corrections),powers,[],corrections);
  const after=(await createMmcCatalogRepository(mock()).read()).powers;
  assert.equal(after.length,before.length);
  const byId=new Map(after.map(p=>[p._id,p]));
  for(const p of before){
    const live=byId.get(p._id);
    assert.ok(live,p.name);
    assert.equal(live.name,p.name);
    assert.equal(live.system.prerequisites,p.system.prerequisites,p.name);
    assert.deepEqual(resolvePowerRoll(live),resolvePowerRoll(p),p.name);
    assert.deepEqual(live.effects,p.effects,p.name);
  }
  // The frozen development snapshots are no longer runtime application data.
  for(const kind of [...kinds,'items']){
    assert.ok(!existsSync(new URL('../apps/charactermancer/data/'+kind+'.json',import.meta.url)));
    assert.ok(existsSync(new URL('./fixtures/catalog-v302/'+kind+'.json',import.meta.url)));
  }
  const manifest=JSON.parse(readFileSync(new URL('../system.json',import.meta.url),'utf8'));
  assert.ok(!manifest.esmodules.some(path=>path.includes('mmc-load-traits-tags')));
});

test('Stage 1: private packs are never queried, visible mixed packs only request relevant IDs, custom same-name precedence retained',async()=>{
  const custom=mkPack('world.homebrew',[mkItem('custom','Homemade','power',{powerSet:'Basic',effect:'Custom'}),mkItem('custom-origin','Mythic','origin',{description:'Homebrew'}),mkItem('junk','Sword','weapon')]);
  const hidden=mkPack('world.secret',[mkItem('secret','Hidden Spell','power')],{visible:false});
  const weapons=mkPack('world.weapons',[mkItem('junk2','Other sword','weapon')]);
  const g=mock({extras:[custom,hidden,weapons],world:[mkItem('world-origin','Mythic','origin',{description:'World override'}),mkItem('world-tag','Custom Tag','tag')]});
  const r=createMmcCatalogRepository(g),data=await r.read();
  assert.equal(hidden.indexCalls,0);assert.equal(hidden.documentCalls,0);
  assert.equal(weapons.indexCalls,1);assert.equal(weapons.documentCalls,0);
  assert.equal(custom.indexCalls,1);assert.deepEqual(custom.queries,[{_id__in:['custom','custom-origin']}]);
  assert.ok(find(data,'powers','Homemade'));assert.ok(!find(data,'powers','Hidden Spell'));
  assert.equal(find(data,'origins','Mythic').system.description,'World override');
  assert.ok(find(data,'tags','Custom Tag'));
  assert.equal(await r.read(),data);
});

test('Stage 1: selective invalidation, deleted custom Items do not linger, revoked pack visibility removes content without fetching private docs',async()=>{
  const extra=mkPack('world.custom',[mkItem('p','Temporary','power',{powerSet:'Basic',effect:'extra'})]);
  const g=mock({extras:[extra],world:[mkItem('world-tag','Temporary tag','tag')]}),r=createMmcCatalogRepository(g);
  const before=await r.read();assert.ok(find(before,'tags','Temporary tag'));
  g.items.contents=[];r.invalidateWorld();
  const afterWorld=await r.read();assert.ok(!find(afterWorld,'tags','Temporary tag'));
  assert.equal(extra.documentCalls,1);
  extra.contents=[];r.invalidatePack(extra);
  const afterPack=await r.read();assert.ok(!find(afterPack,'powers','Temporary'));assert.equal(extra.indexCalls,2);
  extra.contents=[mkDoc(mkItem('new','New power','power',{powerSet:'Basic',effect:'different'}))];
  r.invalidatePack(extra);assert.ok(find(await r.read(),'powers','New power'));
  const calls=extra.documentCalls;extra.visible=false;
  assert.ok(!find(await r.read(),'powers','New power'));assert.equal(extra.documentCalls,calls);
  assert.ok(kinds.every(k=>pack(g,k).documentCalls===1));
  r.close();await assert.rejects(r.read(),/fechado/);
});

test('Stage 1: required pack errors are explicit and retryable; never silently create an incomplete catalog',async()=>{
  const missing=mock({missing:'powers'});await assert.rejects(createMmcCatalogRepository(missing).read(),/powers/);
  const g=mock(),p=pack(g,'powers'),r=createMmcCatalogRepository(g),all=p.contents;
  p.contents=all.slice(1);await assert.rejects(r.read(),/incompleto/);
  p.contents=all;
  const data=await r.read();
  assert.equal(data.powers.length,400);assert.equal(p.documentCalls,2);
  assert.equal(pack(g,'traits').documentCalls,1);
});

test('Stage 1: correction map is derived from official powers and world overrides retain their stricter requirements',async()=>{
  const base=powers.find(p=>p.name==='Energy Absorption');assert.ok(CORRECTED_POWER_IDS.includes(base._id));
  const old={...base,system:{...base.system,prerequisites:'Rank 2'}};
  const extra=mkPack('world.old',[old]);
  const g=mock({extras:[extra]}),r=createMmcCatalogRepository(g);
  assert.equal(find(await r.read(),'powers','Energy Absorption').system.prerequisites,'Rank 4');
  g.items.contents=[mkDoc({...base,system:{...base.system,prerequisites:'Rank 5'}})];r.invalidateWorld();
  assert.equal(find(await r.read(),'powers','Energy Absorption').system.prerequisites,'Rank 5');
});

test('Stage 1: invalidation while an async pack read is pending does not publish the obsolete snapshot',async()=>{
  let release;const gate=new Promise(resolve=>release=resolve);
  const extra=mkPack('world.async',[mkItem('first','Old record','power',{powerSet:'Basic'})],{block:()=>gate});
  const g=mock({extras:[extra]}),r=createMmcCatalogRepository(g);
  const pending=r.read();
  while(extra.documentCalls===0)await new Promise(resolve=>setImmediate(resolve));
  extra.contents=[mkDoc(mkItem('second','Current record','power',{powerSet:'Basic',effect:'Current'}))];
  r.invalidatePack(extra);release();
  const value=await pending;
  assert.ok(!find(value,'powers','Old record'));assert.ok(find(value,'powers','Current record'));
  assert.equal(extra.documentCalls,2);
});

test('Stage 1: Charactermancer fetches only the actor template, caches data across renders, unregisters hooks on close',async()=>{
  const src=readFileSync(new URL('../apps/charactermancer/scripts/charactermancer.js',import.meta.url),'utf8');
  const model=JSON.parse(readFileSync(new URL('../apps/charactermancer/data/actor-modelo.json',import.meta.url),'utf8'));
  class App {constructor(){this.element=null;this.rendered=false;} async render(){this.rendered=true;return this;} _onClose(){}}
  const hooks=new Map(),removed=[],fetches=[],g=mock();
  const ctx={foundry:{applications:{api:{ApplicationV2:App}}},game:g,console,
    createMmcCatalogRepository,isMmcCatalogItem,
    Hooks:{once(){},on(name,fn){const id=hooks.size+1;hooks.set(id,{name,fn});return id;},off(name,id){removed.push([name,id]);hooks.delete(id);}},
    setTimeout,clearTimeout,
    fetch:async url=>{fetches.push(url);return {ok:true,json:async()=>model};}};
  const AppClass=vm.runInNewContext(src.replace(/^import .*;\s*$/gm,'')+'\nMMCCharactermancer;',ctx);
  const app=new AppClass();
  await app.render(true);const initial=app.mmcState.data;
  await app.render(false);await app.render(true);
  assert.deepEqual(fetches,['systems/multiverse-d616/apps/charactermancer/data/actor-modelo.json']);
  assert.equal(app.mmcState.data,initial);
  assert.equal(initial.powers.length,400);
  const hookCount=app._catalogHooks.length;
  app._onClose({});assert.equal(removed.length,hookCount);
  assert.equal(app._catalogRepository,null);
});
