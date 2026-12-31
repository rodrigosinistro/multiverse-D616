import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {attributeRollSpec,opposedAttributeRoll,prepareAttributeRoll} from '../scripts/attribute-rolls.mjs';
import {normalizeConditionDefense} from '../scripts/power-conditions.mjs';
import {applyInitiativePrivacy,isInitiativeRoll,initiativeActor,initiativeRecipients,initiativeAudienceAllows} from '../scripts/initiative-message.mjs';

const S='multiverse-d616';
const actor={uuid:'Actor.hero',name:'Hero',items:[],effects:[],system:{abilities:{}}};
function fixture({started=true,marked=['a'],response='marked',combatScene='scene',traits=[]}={}){
 const scene={id:'scene',tokens:new Map()};
 for(const id of ['a','b']){
   const target={uuid:'Actor.'+id,name:id,items:traits.map(name=>({type:'trait',name})),effects:[],system:{abilities:{}}};
   const doc={id,uuid:`Scene.scene.Token.${id}`,actor:target,parent:scene,name:id};
   scene.tokens.set(id,doc);
 }
 let selected=marked.slice(),calls=0,buttons=[],warnings=[];
 globalThis.game={combat:{id:'c',started,round:started?1:0,scene:{id:combatScene}},settings:{get(){return 'manual';}},user:{
    isGM:false,id:'p',get targets(){return new Set(selected.map(id=>({document:scene.tokens.get(id),actor:scene.tokens.get(id)?.actor})));},
    updateTokenTargets(ids){selected=ids.slice();}
 }};
 globalThis.canvas={scene};globalThis.ui={notifications:{warn:s=>warnings.push(s)}};
 globalThis.foundry={applications:{api:{DialogV2:{wait:async data=>{
   calls++;buttons=data.buttons.map(b=>b.action);
   const button=data.buttons.find(b=>b.action===response);
   return button?.callback({}, {form:{elements:{}}},{})??null;
 }}}}};
 return {scene,get calls(){return calls},get selected(){return selected},get buttons(){return buttons},warnings};
}
test('atributos das fichas identificados pelo código da fórmula, e não pelo rótulo localizado',()=>{
 for(const k of ['mle','agl','res','vig','ego','log']){
  assert.deepEqual(attributeRollSpec(`{1d6,1dm,1d6}+@abilities.${k}.value`),{ability:k,mode:'value'});
  assert.deepEqual(attributeRollSpec(`{1d6,1dm,1d6}+@abilities.${k}.noncom`),{ability:k,mode:'noncom'});
 }
 assert.equal(attributeRollSpec('1d6+@initiative'),null);
});
for(const k of ['mle','agl','log','ego']){
 test(`combate: ${k} abre Smart Targets mesmo no modo manual, congela o alvo e usa a defesa correspondente`,async()=>{
   const f=fixture();const p=await prepareAttributeRoll(actor,k);
   assert.equal(f.calls,1);assert.ok(f.buttons.includes('none'));assert.equal(p.attack,true);
   assert.equal(p.flags.ability,k);assert.equal(p.flags.attackTarget,k);
   assert.equal(p.flags.nativeLot13BasicAttack===true,k==='mle');
   assert.equal(p.flags.powerTargetSelection.frozen,true);
   assert.deepEqual(p.flags.targets.map(t=>t.uuid),['Scene.scene.Token.a']);
   assert.equal(normalizeConditionDefense(p.flags.attackTarget,p.targetActors[0]),k);
   game.user.updateTokenTargets(['b']);assert.deepEqual(p.flags.targets.map(t=>t.uuid),['Scene.scene.Token.a']);
 });
}
for(const [ability,trait,defense] of [['agl','Brawling','mle'],['mle','Evasion','agl'],['log','Wisdom','ego'],['ego','Integrity','log']]){
 test(`defesas: ${trait} continua redirecionando ${ability} para ${defense}`,async()=>{
   fixture({traits:[trait]});const p=await prepareAttributeRoll(actor,ability);
   assert.equal(p.flags.attackTarget,ability);
   assert.equal(normalizeConditionDefense(p.flags.attackTarget,p.targetActors[0]),defense);
 });
}
test('fora de combate, os seis atributos são testes sem alvo mesmo com alvo marcado',async()=>{
 const f=fixture({started:false});
 for(const k of ['mle','agl','res','vig','ego','log']){
   const p=await prepareAttributeRoll(actor,k);
   assert.equal(p.attack,false);assert.equal(p.flags.powerCheck,true);
   assert.deepEqual(p.flags.targets,[]);assert.equal(p.flags.powerTargetSelection.frozen,true);
   assert.equal(p.flags.attackTarget,undefined);
 }
 assert.equal(f.calls,0);assert.deepEqual(f.selected,['a']);
});
test('testes NON-COMBAT explícitos e Resilience/Vigilance permanecem sem alvo em combate',async()=>{
 const f=fixture();
 for(const k of ['mle','agl','res','vig','ego','log']){
   const p=await prepareAttributeRoll(actor,k,'noncom');assert.equal(p.attack,false);assert.deepEqual(p.flags.targets,[]);
 }
 for(const k of ['res','vig'])assert.equal((await prepareAttributeRoll(actor,k)).attack,false);
 assert.equal(f.calls,0);assert.deepEqual(f.selected,['a']);
});
test('cancelamento não cria roll nem altera seleção; dois marcados não permitem confirmar como um',async()=>{
 for(const marked of [['a'],['a','b'],[]]){
   const f=fixture({marked,response:'cancel'});
   assert.equal(await prepareAttributeRoll(actor,'agl'),null);
   assert.equal(f.calls,1);assert.deepEqual(f.selected,marked);
   assert.equal(f.buttons.includes('marked'),marked.length===1);
 }
});
test('combate de outra cena não obriga selecionar alvo local',async()=>{
 const f=fixture({combatScene:'other'});
 assert.equal(opposedAttributeRoll('agl','value'),false);
 assert.equal((await prepareAttributeRoll(actor,'agl')).attack,false);assert.equal(f.calls,0);
});
test('confirmação sem alvo válido é cancelada sem criar card',async()=>{
 const f=fixture({marked:[]});
 assert.equal(await prepareAttributeRoll(actor,'mle','value',{choose:async()=>true}),null);
 assert.equal(f.warnings.length,1);
});
test('Edge/Trouble do alvo entra no teste de atributo oposto',async()=>{
 const f=fixture();f.scene.tokens.get('a').actor.statuses=new Set(['mmrpg.restrained']);
 const p=await prepareAttributeRoll(actor,'agl');
 assert.equal(p.conditionEdges.sources.some(s=>String(s.source).includes('Alvo')),true);
});
const users=[{id:'gm',isGM:true},{id:'assistant',isGM:true},{id:'p1'},{id:'p2',active:false},{id:'observer'},{id:'other'}];
const owned=(...ids)=>({testUserPermission:(user,level)=>level==='OWNER'&&ids.includes(user.id)});
const hero=owned('p1'),creature=owned('p1','p2'),npc=owned();
const world={users,actors:new Map([['hero',hero],['npc',npc]]),scenes:new Map([['s',{tokens:new Map([['synthetic',{actor:creature}],['npc',{actor:npc}]])}]])};
function message(speaker,{flags={},rolls=[{options:{nativeInitiativeRoll:true}}],flavor='Initiative',whisper=[],blind=true}={}){
 return {speaker,flags,rolls,flavor,whisper,blind,updateSource(data){const marker=data['flags.multiverse-d616.initiativePrivacy'];if(marker)(this.flags[S]??={}).initiativePrivacy=marker;Object.assign(this,data);}};
}
test('iniciativa do herói: mestres + proprietário, excluindo observador e outros jogadores',()=>{
 const m=message({actor:'hero'});
 assert.equal(applyInitiativePrivacy(m,{},world),true);
 assert.deepEqual(m.whisper,['gm','assistant','p1']);assert.equal(m.blind,false);
});
test('iniciativa de criatura sintética: todos os donos, mesmo offline, sem duplicação',()=>{
 const m=message({actor:'npc',scene:'s',token:'synthetic'});
 applyInitiativePrivacy(m,{},world);assert.deepEqual(m.whisper,['gm','assistant','p1','p2']);
 assert.equal(initiativeActor(m,{},world),creature);
});
test('criatura sem proprietário: somente mestres; token sintético ausente não herda a ficha base',()=>{
 for(const token of ['npc','deleted']){
   const m=message({actor:'hero',scene:'s',token});
   applyInitiativePrivacy(m,{},world);assert.deepEqual(m.whisper,['gm','assistant']);
 }
});
test('card com flags do fluxo de rodada bônus resolve o combatente exato',()=>{
 const combat={id:'c',combatants:new Map([['ct',{actor:creature}]])};
 const m=message({actor:'npc'},{flags:{[S]:{initiative:{combatId:'c',combatantId:'ct'}}},rolls:[{options:{}}]});
 applyInitiativePrivacy(m,{}, {...world,combats:new Map([['c',combat]])});
 assert.deepEqual(m.whisper,['gm','assistant','p1','p2']);
});
test('roll serializado é detectado; outros cards e solicitações de iniciativa não são alterados',()=>{
 const m=message({actor:'hero'},{rolls:[JSON.stringify({options:{nativeInitiativeRoll:true}})],flavor:'Rolagem'});
 assert.equal(isInitiativeRoll(m),true);
 for(const other of [message({actor:'hero'},{rolls:[],flavor:'Role iniciativa'}),message({actor:'hero'},{rolls:[{options:{}}],flavor:'ability: Melee'})]){
   assert.equal(applyInitiativePrivacy(other,{},world),undefined);assert.deepEqual(other.whisper,[]);assert.equal(other.blind,true);
 }
});
test('sem destinatários, falha fechada em vez de publicar',()=>{
 const m=message({actor:'missing'});
 assert.equal(applyInitiativePrivacy(m,{}, {actors:new Map(),users:[]}),false);
 assert.deepEqual(initiativeRecipients(null,{users}),['gm','assistant']);
});
test('ficha, HUD e macros usam a mesma preparação; documento aplica privacidade após o modo nativo',()=>{
 const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
 const main=read('multiverse-d616.mjs');
 assert.equal((main.match(/await prepareAttributeRoll\(this.actor,/g)||[]).length,2);
 assert.match(read('scripts/native-action-hud.mjs'),/await prepareAttributeRoll\(actor,key,field/);
 assert.match(read('scripts/hotbar-extensions.js'),/await prepareAttributeRoll\(actor,key,safeMode/);
 assert.match(main,/await super\._preCreate\(data,options,user\)[\s\S]{0,120}applyInitiativePrivacy\(this,data\)/);
 assert.match(read('scripts/damage-reduction-helper.js'),/!scopedFlags\.powerTargetSelection\?\.frozen/);
 assert.match(main,/normalizeConditionDefense\(attackTarget,target\)/);
});

test('card novo não mostra placeholders nem conteúdo a jogadores não autorizados; histórico permanece intacto',()=>{
 const m=message({actor:'hero'});
 assert.equal(initiativeAudienceAllows(m,users[5]),true);
 applyInitiativePrivacy(m,{},world);
 for(const user of users)assert.equal(initiativeAudienceAllows(m,user),['gm','assistant','p1'].includes(user.id));
 const ordinary=message({actor:'hero'},{flavor:'ability: Initiative check',rolls:[{options:{}}],flags:{[S]:{ability:'vig'}}});
 assert.equal(applyInitiativePrivacy(ordinary,{},world),undefined);
});

test('iniciativa direta pelo Combatant preserva o dono exato mesmo sem flags ou speaker completo',()=>{
 const combat={id:'c',combatants:new Map([['ct',{actor:creature}]])};
 const m=message({actor:'npc'},{flavor:'Roll',rolls:[{options:{nativeInitiativeRoll:true,nativeInitiativeCombatant:{combatId:'c',combatantId:'ct'}}}]});
 applyInitiativePrivacy(m,{}, {...world,combats:new Map([['c',combat]])});
 assert.deepEqual(m.whisper,['gm','assistant','p1','p2']);
});
