import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRankXClasses, rankXContext, rankXEditPatch, rankXUpdateAllowed, registerRankXHooks, isRankXActor, RANK_X_LISTS, RANK_X_BIO} from '../scripts/rank-x.mjs';
import {prepareAttributeRoll} from '../scripts/attribute-rolls.mjs';
import {filterValidTargetIds,setSmartTargetIds} from '../scripts/smart-targets.mjs';
import {applyFocusTransaction} from '../scripts/focus-transactions.mjs';

const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const gm = {id:'gm',isGM:true}, player = {id:'p',isGM:false};
const narrative = () => ({type:'rankx',name:'Narrative entity',img:'icons/svg/mystery-man.svg',system:{
  biography:{origin:'Cosmic'},history:'History <script>text</script>',standardBehavior:'Acts as narrator',
  narrativePowers:[{name:'Cosmic power',description:'Free text'}],traits:[],tags:[],narrativeLimitations:[],narrativeItems:[]
}});
function fakeFoundry() {
  class StringField {constructor(options){this.options=options;}}
  class SchemaField {constructor(fields){this.fields=fields;}}
  class ArrayField {constructor(field,options){this.field=field;this.options=options;}}
  class TypeDataModel {}
  class ActorSheetV2 {async _prepareContext(){return {};} async _onRender(){}}
  return {data:{fields:{StringField,SchemaField,ArrayField}},abstract:{TypeDataModel},
    applications:{api:{HandlebarsApplicationMixin:base=>base},sheets:{ActorSheetV2}}};
}
function fixture() {
  const callbacks={};
  const game={user:gm,users:new Map([[gm.id,gm],[player.id,player]])};
  const warnings=[];
  registerRankXHooks({on:(name,callback)=>callbacks[name]=callback},{getGame:()=>game,warn:()=>warnings.push(true)});
  return {callbacks,game,warnings};
}
test('Rank X explicitly registered and localized, compatible with Foundry v14',()=>{
  const types=JSON.parse(read('template.json')).Actor.types;
  assert.deepEqual(types,['character','npc','vehicle','rankx']);
  for(const lang of ['en','pt-BR']) assert.equal(JSON.parse(read('lang/'+lang+'.json')).TYPES.Actor.rankx,'Rank X');
  const manifest=JSON.parse(read('system.json'));
  assert.equal(manifest.version,'0.3.18');
  assert.equal(manifest.compatibility.minimum,'14');
  assert.ok(manifest.styles.includes('styles/rank-x-sheet.css'));
  const main=read('multiverse-d616.mjs');
  assert.match(main,/rankx:\s*RankXDataModel/);
  assert.match(main,/types:\["rankx"\],makeDefault:true/);
  assert.match(main,/registerRankXHooks\(Hooks\)/);
});
test('independent schema has narrative strings/lists and no combat resources',()=>{
  const {RankXDataModel,MarvelMultiverseRankXSheet}=createRankXClasses(fakeFoundry());
  const schema=RankXDataModel.defineSchema();
  assert.deepEqual(Object.keys(schema).sort(),['biography','history','standardBehavior',...Object.keys(RANK_X_LISTS)].sort());
  assert.deepEqual(Object.keys(schema.biography.fields),Object.keys(RANK_X_BIO));
  assert.deepEqual(schema.narrativePowers.options.initial,[]);
  assert.deepEqual(Object.keys(schema.narrativePowers.field.fields),['name','description']);
  assert.equal(schema.history.options.initial,'');
  assert.ok(MarvelMultiverseRankXSheet.PARTS.sheet.template.endsWith('actor-rankx-sheet.hbs'));
  assert.equal(isRankXActor(narrative()),true);
  for(const type of ['character','npc','vehicle'])assert.equal(isRankXActor({type}),false);
});
test('sheet context renders all narrative categories, supports limited privacy',()=>{
  const actor=narrative(), context=rankXContext(actor,true,true);
  assert.equal(context.actorName,actor.name);
  assert.equal(context.identitySections.length,2);
  assert.equal(context.narrativeSections.length,3);
  assert.equal(context.narrativeSections[0].rows[0].description,'Free text');
  assert.equal(context.biography.find(b=>b.label==='Origin').value,'Cosmic');
  assert.equal(context.history,actor.system.history);
  const limited=rankXContext(actor,false,false);
  assert.equal(limited.history,'');
  assert.deepEqual(limited.narrativeSections,[]);
  assert.deepEqual(limited.biography,[]);
  assert.equal(limited.rankXEditable,false);
});
test('edit one field without overwriting another; latest list is preserved',()=>{
  const actor=narrative();
  assert.deepEqual(rankXEditPatch(actor,{kind:'field',path:'system.history',value:'Updated'}),{'system.history':'Updated'});
  assert.deepEqual(rankXEditPatch(actor,{kind:'field',path:'system.biography.otherNames',value:'Alias'}),{'system.biography.otherNames':'Alias'});
  actor.system.narrativePowers.push({name:'Second',description:'Other'});
  const next=rankXEditPatch(actor,{kind:'entry',list:'narrativePowers',index:0,field:'description',value:'Changed'});
  assert.deepEqual(next['system.narrativePowers'],[{name:'Cosmic power',description:'Changed'},{name:'Second',description:'Other'}]);
  assert.equal(actor.system.narrativePowers[0].description,'Free text');
  assert.equal(rankXEditPatch(actor,{kind:'add',list:'traits'})['system.traits'].length,1);
  assert.deepEqual(rankXEditPatch(actor,{kind:'remove',list:'narrativePowers',index:1})['system.narrativePowers'],[actor.system.narrativePowers[0]]);
  assert.throws(()=>rankXEditPatch(actor,{kind:'field',path:'system.health.value',value:30}));
  assert.throws(()=>rankXEditPatch(actor,{kind:'remove',list:'traits',index:5}));
});
test('Rank X document updates reject mechanical fields, permit narrative and token metadata',()=>{
  for(const changes of [{'system.health.value':5},{system:{focus:{value:3}}},{'system.attributes.rank.value':7},{system:{biography:{size:'Colossal',fake:3}}},{type:'npc'},{'system.-=history':null},{items:[{name:'ordinary item'}]}])assert.equal(rankXUpdateAllowed(changes),false);
  for(const changes of [{name:'Test',img:'image.webp'},{system:{history:'a',biography:{size:'Colossal'},tags:[]}},{'system.narrativePowers':[{name:'x',description:'y'}]},{'system.biography.size':'Unknown'},{'prototypeToken.width':5},{'ownership.p':2},{items:[],effects:[]}])assert.equal(rankXUpdateAllowed(changes),true);
});
test('GM can create Rank X without token resource bars; player and embedded mechanical documents are rejected',()=>{
  const {callbacks}=fixture();
  const actor=narrative(), changes=[];
  actor.updateSource=change=>changes.push(change);
  assert.equal(callbacks.preCreateActor(actor,{type:'rankx'}, {},gm.id),undefined);
  assert.deepEqual(changes[0],{'prototypeToken.bar1.attribute':null,'prototypeToken.bar2.attribute':null,'prototypeToken.displayBars':0});
  assert.equal(callbacks.preCreateActor(actor,{type:'rankx'}, {},player.id),false);
  assert.equal(callbacks.preCreateActor(actor,{type:'rankx',items:[{}]}, {},gm.id),false);
  assert.equal(callbacks.preCreateActor({type:'character'}, {}, {},player.id),undefined);
  assert.equal(callbacks.preCreateItem({parent:actor}),false);
  assert.equal(callbacks.preCreateActiveEffect({parent:{actor}}),false);
  assert.equal(callbacks.preCreateItem({parent:{type:'npc'}}),undefined);
});
test('Rank X write guard respects actor type and GM authority, including token deltas',()=>{
  const {callbacks}=fixture(), actor=narrative();
  assert.equal(callbacks.preUpdateActor(actor,{'system.history':'x'}, {},gm.id),undefined);
  assert.equal(callbacks.preUpdateActor(actor,{'system.history':'x'}, {},player.id),false);
  assert.equal(callbacks.preUpdateActor(actor,{'system.health.value':1}, {},gm.id),false);
  assert.equal(callbacks.preUpdateActor({type:'npc'},{type:'rankx'}, {},gm.id),false);
  assert.equal(callbacks.preUpdateActor({type:'character'},{'system.health.value':1}, {},player.id),undefined);
  assert.equal(callbacks.preUpdateToken({actor},{x:100,y:150},{},gm.id),undefined);
  assert.equal(callbacks.preUpdateToken({actor},{delta:{system:{health:{value:1}}}},{},gm.id),false);
  assert.equal(callbacks.preUpdateToken({actor},{'delta.system.focus.value':1},{},gm.id),false);
  assert.equal(callbacks.preUpdateToken({actor},{x:100},{},player.id),false);
});
test('combatant creation blocked by actor or token, and manual targeting cleared locally',()=>{
  const {callbacks,game}=fixture(), actor=narrative();
  assert.equal(callbacks.preCreateCombatant({actor},{}),false);
  assert.equal(callbacks.preCreateCombatant({token:{actor}},{}),false);
  game.actors=new Map([['x',actor]]);
  assert.equal(callbacks.preCreateCombatant({}, {actorId:'x'}),false);
  assert.equal(callbacks.preCreateCombatant({actor:{type:'npc'}},{}),undefined);
  const targets=[], token={actor,setTarget:(...args)=>targets.push(args)};
  callbacks.targetToken(player,token,true); assert.equal(targets.length,0);
  callbacks.targetToken(gm,token,true); assert.equal(targets[0][0],false);
  callbacks.targetToken(gm,token,false); assert.equal(targets.length,1);
});
test('native target selectors and Focus transactions exclude Rank X',async()=>{
  const previous=globalThis.game;
  globalThis.game={user:gm};
  try{
    const scene={tokens:new Map([['x',{actor:narrative()}],['n',{actor:{type:'npc'}}]])};
    assert.deepEqual(filterValidTargetIds(['x','n'],scene),['n']);
    const targets=[];
    await setSmartTargetIds(['x','n'],{user:{updateTokenTargets:ids=>targets.push(...ids)},placeables:[{id:'x',actor:narrative()},{id:'n',actor:{type:'npc'}}]});
    assert.deepEqual(targets,['n']);
    assert.equal(await prepareAttributeRoll(narrative(),'mle'),null);
    assert.equal(await applyFocusTransaction(narrative(),{id:'test',operation:'debit',amount:0},gm),false);
  }finally{globalThis.game=previous;}
});
test('sheet edit queue enforces GM and preserves list edits across rerender',async()=>{
  const previous=globalThis.game;
  const {MarvelMultiverseRankXSheet}=createRankXClasses(fakeFoundry());
  const sheet=new MarvelMultiverseRankXSheet(), actor=narrative();
  sheet.actor=actor;sheet.isEditable=true;
  actor.update=async patch=>{for(const [k,v] of Object.entries(patch)){const [system,key]=k.split('.');actor[system][key]=v;}};
  let renders=0;sheet.render=async()=>{renders++;};
  try{
    globalThis.game={user:gm};
    await Promise.all([sheet._rankXEdit({kind:'entry',list:'narrativePowers',index:0,field:'description',value:'New'}),sheet._rankXEdit({kind:'add',list:'narrativePowers'},true)]);
    assert.equal(actor.system.narrativePowers[0].description,'New');
    assert.equal(actor.system.narrativePowers.length,2);
    assert.equal(renders,1);
    globalThis.game={user:player};
    await sheet._rankXEdit({kind:'remove',list:'narrativePowers',index:0},true);
    assert.equal(actor.system.narrativePowers.length,2);
  }finally{globalThis.game=previous;}
});
test('sheet escapes plain text and existing combat entry points are guarded',()=>{
  const template=read('templates/actor/actor-rankx-sheet.hbs');
  assert.doesNotMatch(template,/\{\{\{/);
  assert.match(template,/Rank X/);
  assert.match(template,/Narrative Attributes/);
  assert.match(template,/Standard Behavior/);
  assert.doesNotMatch(template,/system\.(?:health|focus|attributes|abilities)\./);
  assert.match(read('scripts/conditions-hud.js'),/async function __mmrpg_applyFromStats2\(actor\) \{\s*if\(actor\?\.type==='rankx'\)return;/);
  assert.match(read('scripts/native-action-hud.mjs'),/get selectedActor\(\) \{\s*if\(this.selectedToken\?\.actor\?\.type==='rankx'\)return null;/);
  assert.match(read('scripts/damage-reduction-helper.js'),/if \(actor\?\.type === 'rankx'\) return null;/);
});
