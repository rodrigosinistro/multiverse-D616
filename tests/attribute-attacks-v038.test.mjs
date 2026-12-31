import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareAttributeRoll,attributeDamageType,withAttributeAction} from '../scripts/attribute-rolls.mjs';
import {attributeActionPosition,validateAttributeActionRequest} from '../scripts/combat/turn-tracker-core.mjs';
import {attributeAttackCombatant} from '../scripts/combat/turn-tracker.mjs';
import {normalizeConditionDefense} from '../scripts/power-conditions.mjs';
import {validatePowerDamageRecipients} from '../scripts/power-target-rules.mjs';
import {runInNewContext} from 'node:vm';

const S='multiverse-d616';
const hero={id:'hero',uuid:'Actor.hero',name:'Hero',type:'character',items:[],effects:[],statuses:new Set(),system:{abilities:{}}};
function fixture({choice='marked',marked=['a'],auto=true,actionMax=1,actor=hero}={}){
 const scene={id:'scene',tokens:new Map()};
 const target={id:'enemy',uuid:'Actor.enemy',name:'Enemy',items:[{type:'trait',name:'Brawling'}],effects:[],statuses:new Set(),system:{abilities:{}}};
 const doc={id:'a',uuid:'Scene.scene.Token.a',actor:target,parent:scene,name:'Enemy'};
 scene.tokens.set('a',doc);
 let selected=marked.slice(),dialog=null,actionUsed=0,reserves=0,refunds=0,published=0,warnings=[];
 const combat={id:'battle',scene,started:true,round:1,turn:0,combatant:{id:'heroCombatant'},flags:{[S]:{}}};
 const tracker={
   async reserveAttributeAttack(who,position,speaker){
     reserves++;assert.equal(who,actor);assert.equal(position,attributeActionPosition(combat));
     if(actionUsed>=actionMax)return null;
     actionUsed++;return {position};
   },
   async refundAttributeAttack(receipt){
     refunds++;if(receipt.position!==attributeActionPosition(combat))return false;
     actionUsed--;return true;
   }
 };
 globalThis.game={combat,settings:{get(_ns,key){if(key==='automation_turnActions')return auto;return 'manual';}},
   user:{id:'p',isGM:false,get targets(){return new Set(selected.map(id=>({document:scene.tokens.get(id),actor:target})));},
   updateTokenTargets(ids){selected=ids.slice();}},multiverseD616:{turnTracker:tracker}};
 globalThis.canvas={scene};globalThis.ui={notifications:{warn:s=>warnings.push(s)}};
 globalThis.foundry={applications:{api:{DialogV2:{wait:async data=>{
   dialog=data;
   const button=data.buttons.find(b=>b.action===choice);
   return button?.callback({}, {form:{elements:{}}},{})??null;
 }}}}};
 return {scene,combat,tracker,warnings,get selection(){return selected;},get dialog(){return dialog;},
   get actionUsed(){return actionUsed;},get reserves(){return reserves;},get refunds(){return refunds;},
   get published(){return published;},async publish(){published++;return {id:'chat'+published};}};
}
for(const [key,damage] of [['mle','health'],['agl','health'],['ego','focus'],['log','focus']]){
 test(`${key} com alvo gasta uma Ação e gera exclusivamente dano ${damage}`,async()=>{
   const f=fixture();
   const p=await prepareAttributeRoll(hero,key);
   assert.equal(p.flags.attackTarget,key);assert.equal(p.flags.damageType,damage);assert.equal(attributeDamageType(key),damage);
   assert.equal(p.targetActors.length,1);
   assert.ok(await withAttributeAction(hero,p,{token:'hero'},()=>f.publish()));
   assert.equal(f.actionUsed,1);assert.equal(f.reserves,1);assert.equal(f.published,1);
   assert.equal(f.refunds,0);
   assert.equal(await withAttributeAction(hero,p,{token:'hero'},()=>f.publish()),null);
   assert.equal(f.actionUsed,1);assert.equal(f.published,1);
 });
}
test('Sem alvo está na janela original e é ataque sem alvo congelado, debitando uma Ação',async()=>{
 const f=fixture({choice:'none'});
 const p=await prepareAttributeRoll(hero,'ego');
 assert.ok(f.dialog.buttons.some(b=>b.action==='none'&&b.label==='Sem alvo'));
 assert.match(f.dialog.content,/continue sem alvo/);
 assert.deepEqual(f.selection,[]);assert.deepEqual(p.flags.targets,[]);
 assert.equal(p.flags.powerTargetSelection.frozen,true);assert.equal(p.flags.damageType,'focus');assert.equal(p.attack,true);
 await withAttributeAction(hero,p,{},()=>f.publish());assert.equal(f.actionUsed,1);
});
test('Sem alvo é permitido também sem marcação inicial; não vira powerCheck',async()=>{
 const f=fixture({choice:'none',marked:[]});const p=await prepareAttributeRoll(hero,'agl');
 assert.equal(p.flags.powerCheck,undefined);assert.equal(p.attack,true);assert.equal(p.flags.attackTarget,'agl');
 await withAttributeAction(hero,p,{},()=>f.publish());assert.equal(f.actionUsed,1);
});
test('cancelar preserva alvo e não tenta gastar nenhuma Ação',async()=>{
 const f=fixture({choice:'cancel'});const p=await prepareAttributeRoll(hero,'mle');
 assert.equal(p,null);assert.deepEqual(f.selection,['a']);assert.equal(f.reserves,0);assert.equal(f.actionUsed,0);
});
test('Brawling altera a defesa, nunca o tipo de dano do ataque Agility',async()=>{
 const f=fixture();const p=await prepareAttributeRoll(hero,'agl');
 assert.equal(normalizeConditionDefense(p.flags.attackTarget,p.targetActors[0]),'mle');assert.equal(p.flags.damageType,'health');
});
test('Non-Combat, Resilience e Vigilance não debitam Ação nem ganham categoria de dano',async()=>{
 const f=fixture();
 for(const k of ['mle','agl','ego','log','res','vig']){
   const p=await prepareAttributeRoll(hero,k,'noncom');assert.equal(p.flags.damageType,undefined);
   assert.ok(await withAttributeAction(hero,p,{},()=>f.publish()));
 }
 for(const k of ['res','vig']){const p=await prepareAttributeRoll(hero,k);
   assert.equal(p.attack,false);await withAttributeAction(hero,p,{},()=>f.publish());}
 f.combat.started=false;
 for(const k of ['mle','agl','log','ego']){const p=await prepareAttributeRoll(hero,k);assert.equal(p.attack,false);
   await withAttributeAction(hero,p,{},()=>f.publish());}
 assert.equal(f.reserves,0);assert.equal(f.actionUsed,0);assert.equal(attributeDamageType('vig'),null);
});
test('automação de Controle de Turno desligada preserva a opção do Mestre, sem débito automático',async()=>{
 const f=fixture({auto:false});const p=await prepareAttributeRoll(hero,'mle');
 assert.ok(await withAttributeAction(hero,p,{},()=>f.publish()));assert.equal(f.actionUsed,0);assert.equal(f.reserves,0);
});
test('falha confirmada para gerar card devolve apenas a ação reservada',async()=>{
 const f=fixture();const p=await prepareAttributeRoll(hero,'log');
 assert.equal(await withAttributeAction(hero,p,{},async()=>null),null);assert.equal(f.actionUsed,0);assert.equal(f.refunds,1);
 await assert.rejects(()=>withAttributeAction(hero,p,{},async()=>{throw Error('Falha de chat');}),/Falha de chat/);
 assert.equal(f.actionUsed,0);assert.equal(f.refunds,2);
});
test('dois créditos de Ação são consumidos um por ataque, sem alterar os outros recursos',async()=>{
 const f=fixture({actionMax:2});const p=await prepareAttributeRoll(hero,'mle');
 assert.ok(await withAttributeAction(hero,p,{},()=>f.publish()));assert.ok(await withAttributeAction(hero,p,{},()=>f.publish()));
 assert.equal(await withAttributeAction(hero,p,{},()=>f.publish()),null);assert.equal(f.actionUsed,2);
});
test('avanço de turno durante a seleção ou antes da reserva cancela o ataque sem débito',async()=>{
 const f=fixture();
 assert.equal(await prepareAttributeRoll(hero,'mle','value',{choose:async()=>{f.combat.turn++;return {targetIds:[]};}}),null);
 const p=await prepareAttributeRoll(hero,'mle');f.combat.turn++;
 assert.equal(await withAttributeAction(hero,p,{},()=>f.publish()),null);assert.equal(f.reserves,0);
});
test('guarda do GM limita a reserva/refund a Ação, posição e banco atuais (inclusive bonus e Time-Out)',()=>{
 const f=fixture();const c=f.combat;const state={resetKey:'bank',actionUsed:1};
 const context={attributePosition:attributeActionPosition(c),attributeResetKey:'bank'};
 assert.equal(validateAttributeActionRequest({...context,operation:'consume',resources:['action']},c,state),true);
 assert.equal(validateAttributeActionRequest({...context,operation:'consume',resources:['reaction']},c,state),false);
 assert.equal(validateAttributeActionRequest({...context,operation:'adjust',resource:'action',delta:-1},c,state),true);
 assert.equal(validateAttributeActionRequest({...context,operation:'adjust',resource:'action',delta:-1},c,{...state,resetKey:'new'}),false);
 c.flags[S].bonusRound={active:true};
 assert.equal(validateAttributeActionRequest({...context,operation:'consume',resources:['action']},c,state),false);
 const bonus=attributeActionPosition(c);c.flags[S].timeOutPhase={messageId:'phase',remaining:2,cursor:0};
 assert.notEqual(attributeActionPosition(c),bonus);
 const time=attributeActionPosition(c);c.flags[S].timeOutPhase.remaining--;
 assert.notEqual(attributeActionPosition(c),time);
});
test('ataque de tokens vinculados debita combatente do speaker, não a primeira cópia',()=>{
 const a={id:'a',actor:hero,tokenId:'ta'},b={id:'b',actor:hero,tokenId:'tb'};
 const combat={started:true,scene:{id:'scene'},combatants:new Map([['a',a],['b',b]]),combatant:a};
 assert.equal(attributeAttackCombatant(hero,combat,{scene:'scene',token:'tb'},[]),b);
 assert.equal(attributeAttackCombatant(hero,combat,{},[{id:'tb'}]),b);
 assert.equal(attributeAttackCombatant(hero,combat,{},[]),a);
 const synthetic={...hero,uuid:'Scene.scene.Token.s.Actor.hero',token:{id:'s'}};
 assert.equal(attributeAttackCombatant(synthetic,combat,{},[]),null);
});
test('todos os caminhos usam o mesmo débito e o dano usa as flags oficiais, sem alterar poderes',()=>{
 const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
 const main=read('multiverse-d616.mjs');
 assert.equal((main.match(/await withAttributeAction\(this.actor,attributeRoll,speaker,/g)||[]).length,2);
 assert.match(read('scripts/native-action-hud.mjs'),/await withAttributeAction\(actor,prepared,speaker,/);
 assert.match(read('scripts/hotbar-extensions.js'),/await withAttributeAction\(actor,prepared,speaker,/);
 assert.match(main,/chatMessage.getFlag\("multiverse-d616", "damageType"\)/);
 assert.match(main,/category:damageType/);
 assert.match(read('scripts/combat/turn-tracker.mjs'),/operation:'consume',resources:\['action'\],\.\.\.context/);
});

test('dano derivado de Sem alvo permanece sem destinatário mesmo quando um token é marcado depois',()=>{
 const f=fixture();
 const flags={nativeAttributeAttack:{version:1},powerTargetSelection:{version:1,frozen:true},targets:[],authorTargets:['Scene.scene.Token.a']};
 const source={getFlag:(_s,k)=>flags[k]};
 assert.equal(validatePowerDamageRecipients(source,[]).ok,true);
 assert.equal(validatePowerDamageRecipients(source,[{targetUuid:'Scene.scene.Token.a'}]).ok,false);
 const main=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
 assert.match(main,/nativeAttributeAttack:\{version:1\},powerTargetSelection:\{version:1,frozen:true\}/);
 const helper=readFileSync(new URL('../scripts/damage-reduction-helper.js',import.meta.url),'utf8');
 const normalize=helper.slice(helper.indexOf('function normalizeTargetRefs('),helper.indexOf('/**\n * Preserve an authoritative target list'));
 const legacy=helper.slice(helper.indexOf('function getLegacyTargetRefs('),helper.indexOf('/* ---------------- Rendering'));
 const vm={MODULE_ID:S,flags,resolveTokenUuidsFromNames:()=>['Scene.scene.Token.a']};
 runInNewContext(normalize+legacy+'; result=getLegacyTargetRefs({flags:{[MODULE_ID]:flags}},{});',vm);
 assert.equal(vm.result.length,0);
});
test('dano de ataque de atributo com alvo só aceita o alvo original',()=>{
 const flags={nativeAttributeAttack:{version:1},powerTargetSelection:{version:1,frozen:true},targets:[{uuid:'Scene.scene.Token.a'}]};
 const source={getFlag:(_s,k)=>flags[k]};
 assert.equal(validatePowerDamageRecipients(source,[{targetUuid:'Scene.scene.Token.a'}]).ok,true);
 assert.equal(validatePowerDamageRecipients(source,[{targetUuid:'Scene.scene.Token.b'}]).ok,false);
});
