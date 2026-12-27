import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isSlowMotionShootDodge,shootDodgeContext,shootDodgeExpired,shootDodgeLive,
 applyShootDodge,shootDodgeTargetModifier,endShootDodgeForToken,sweepShootDodge,
 listShootDodgeTrayEntries,mayRemoveShootDodge,removeShootDodgeTrayEffect,registerShootDodgeHooks} from '../scripts/slow-motion-shoot-dodge.mjs';
import {resolveConditionEdges} from '../scripts/condition-edge.mjs';
import {getPowerDamageFactor} from '../scripts/power-fantastic-damage.mjs';
import {lot43Rule,lot43TargetsValid} from '../scripts/fantastic-bonus-attacks.mjs';
import {automationCatalog} from '../scripts/automation-center.mjs';
const S='multiverse-d616',N='Slow-Motion Shoot-Dodge',K='nativeShootDodge';
const src=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
function fixture(){
 const gm={id:'gm',isGM:true},owner={id:'owner'},visitor={id:'visitor'},settings=new Map();
 let sequence=0;
 const actor=id=>({id,uuid:'Actor.'+id,name:id,items:new Map(),effects:new Map(),statuses:new Set(),system:{},
  testUserPermission(u){return u?.id==='owner'&&id==='defender';},
  async createEmbeddedDocuments(type,rows){assert.equal(type,'ActiveEffect');return rows.map(row=>{
   const e={...structuredClone(row),id:'effect-'+(++sequence)};this.effects.set(e.id,e);return e;});},
  async deleteEmbeddedDocuments(type,ids){assert.equal(type,'ActiveEffect');for(const id of ids)this.effects.delete(id);}});
 const a=actor('defender'),attacker=actor('attacker'),other=actor('other'),scene={id:'scene',tokens:new Map()};
 const tok=(id,a,x)=>({id,uuid:'Scene.scene.Token.'+id,parent:scene,actor:a,x,y:100,elevation:0});
 const token=tok('a',a,100),enemy=tok('b',attacker,200),third=tok('c',other,300);
 for(const t of [token,enemy,third])scene.tokens.set(t.id,t);
 const cb=t=>({id:'cb-'+t.id,tokenId:t.id,sceneId:scene.id,actor:t.actor,flags:{[S]:{turnTracker:{resetKey:'combat:regular:3:1:cb-a'}}}});
 const aCB=cb(token),bCB=cb(enemy),cCB=cb(third),turns=[bCB,aCB,cCB];
 const combat={id:'combat',started:true,round:3,turn:1,combatant:aCB,turns,combatants:new Map(turns.map(b=>[b.id,b])),flags:{[S]:{}}};
 for(const b of turns)b.parent=combat;
 const users=new Map([[gm.id,gm],[owner.id,owner],[visitor.id,visitor]]);users.activeGM=gm;
 const game={user:gm,users,combat,combats:new Map([[combat.id,combat]]),scenes:new Map([[scene.id,scene]]),
  actors:new Map([[a.id,a],[attacker.id,attacker],[other.id,other]]),settings:{get:(_,k)=>settings.get(k)}};
 globalThis.game=game;globalThis.canvas={scene};
 const catalog=JSON.parse(src('tests/fixtures/catalog-v302/powers.json'));
 const item={...catalog.items.find(i=>i.name===N),actor:a,id:'power'};
 a.items.set(item.id,item);
 const speaker={scene:scene.id,token:token.id,actor:a.id};
 const context=(opts={})=>shootDodgeContext(item,speaker,[enemy,third],{spent:10,game,...opts});
 const message={id:'roll',speaker,rolls:[{total:4}],flags:{[S]:{itemId:item.id,focusSpent:10}}};
 const activate=async()=>{const m=context();assert.ok(m);assert.equal(await applyShootDodge(item,m,message,{game}),true);return a.effects.values().next().value;};
 const mod=(opts={})=>shootDodgeTargetModifier(a,{attack:true,targeted:true,attackTarget:'agl',game,token,...opts});
 const turnAt=(round,turn)=>Object.assign(combat,{round,turn,combatant:turns[turn]});
 return {a,attacker,other,token,enemy,third,scene,aCB,bCB,cCB,turns,combat,game,gm,owner,visitor,settings,item,speaker,context,message,activate,mod,turnAt};
}
test('catalog scope and cost: only official Shoot-Dodge gets L44 with canonical half/full and bonus targeting',()=>{
 const f=fixture();assert.ok(isSlowMotionShootDodge(f.item));
 assert.equal(f.item.system.cost,'10 Focus');assert.equal(f.item.system.action,'Standard');
 assert.equal(f.item.system.ability,'agl');assert.equal(f.item.system.attackTarget,'agl');
 assert.equal(getPowerDamageFactor(N,{fantastic:false}),0.5);assert.equal(getPowerDamageFactor(N,{fantastic:true}),1);
 assert.equal(lot43Rule(f.item).maxTargets,2);
 assert.equal(lot43TargetsValid(f.item,[f.enemy,f.third],{bonus:true}),false);
 assert.equal(isSlowMotionShootDodge({...f.item,system:{...f.item.system,powerSet:'Basic'}}),false);
 assert.equal(isSlowMotionShootDodge({...f.item,name:'Slow-Motion Dodge'}),false);
 assert.ok(automationCatalog().extraAttacks.some(x=>x.power===N));
 assert.ok(automationCatalog().powerConditions.some(x=>x.power===N));
});
test('activation only after a real paid original roll, including a miss; no extra status or duplicate marker',async()=>{
 const f=fixture();const m=f.context();assert.ok(m);
 assert.equal(f.context({bonus:true}),null);assert.equal(f.context({spent:0}),null);
 assert.equal(await applyShootDodge(f.item,m,{...f.message,rolls:[]},{game:f.game}),false);
 assert.equal(await applyShootDodge(f.item,m,{...f.message,flags:{[S]:{itemId:'power',focusSpent:0}}},{game:f.game}),false);
 const e=await f.activate();assert.deepEqual(e.statuses,[]);assert.equal(e.showIcon,2);
 assert.equal(e.flags[S][K].messageId,'roll');
 assert.equal(await applyShootDodge(f.item,m,f.message,{game:f.game}),false);
 assert.equal(f.a.effects.size,1);
 assert.equal(f.mod().sign,-1);
});
test('owner and GM may apply; other actors, wrong token, no combat, and late/moved original may not',async()=>{
 const f=fixture();const m=f.context();f.game.user=f.visitor;
 assert.equal(await applyShootDodge(f.item,m,f.message,{game:f.game}),false);
 f.game.user=f.owner;f.token.x+=50;
 assert.equal(await applyShootDodge(f.item,m,f.message,{game:f.game}),false);
 f.token.x-=50;f.turnAt(3,2);
 assert.equal(await applyShootDodge(f.item,m,f.message,{game:f.game}),false);
 assert.equal(f.context(),null);
 f.turnAt(3,1);f.combat.started=false;
 assert.equal(f.context(),null);
 f.combat.started=true;assert.equal(await applyShootDodge(f.item,m,f.message,{game:f.game}),true);
});
test('defense scope: not an Agility roll vs other defense, not a non-attack check',async()=>{
 const f=fixture();await f.activate();
 assert.equal(f.mod({attackTarget:'Agility'}).sign,-1);
 for(const attackTarget of ['mle','vig','res','ego','log',null])assert.equal(f.mod({attackTarget}),null);
 assert.equal(f.mod({attack:false}),null);assert.equal(f.mod({targeted:false}),null);
 // Actual power attack: Logic vs Agility receives Trouble; Agility vs Vigilance does not.
 const power=defense=>({type:'power',name:'Homebrew',system:{attack:true,attackTarget:defense,ability:'log'}});
 const base={actor:f.attacker,targetActors:[f.a],targetTokens:[f.token],ability:'log',attack:true,targeted:true,kind:'ranged'};
 let edges=resolveConditionEdges({...base,item:power('agl')});
 assert.equal(edges.net,-1);assert.equal(edges.autoCount,0);
 edges=resolveConditionEdges({...base,item:power('vig'),ability:'agl'});
 assert.equal(edges.net,0);
 edges=resolveConditionEdges({...base,item:power('agl'),baseMode:1});
 assert.equal(edges.net,0);
 // Fixed TN checks are not attacks against the target's Agility defense.
 edges=resolveConditionEdges({...base,item:{...power('agl'),system:{...power('agl').system,rollTargetNumber:10}}});
 assert.equal(edges.net,0);
});
test('shared attacks retain per-target adjudication, not Trouble applied to unprotected peers',async()=>{
 const f=fixture();await f.activate();
 const item={type:'weapon',system:{attack:true,attackTarget:'agl',ability:'agl'}};
 const mix=resolveConditionEdges({actor:f.attacker,targetActors:[f.a,f.other],targetTokens:[f.token,f.third],
  ability:'agl',attack:true,targeted:true,kind:'ranged',item});
 assert.equal(mix.ambiguousTargets,true);assert.equal(mix.net,0);
});
test('movement invalidates immediately and cleans only the named marker, including elevation and forced movement',async()=>{
 for(const [key,amount] of [['x',50],['y',50],['elevation',10]]){
  const f=fixture();const e=await f.activate();
  f.a.effects.set('other-effect',{id:'other-effect',statuses:['mmrpg.stunned']});
  assert.equal(await endShootDodgeForToken(f.enemy),false);
  f.token.rotation=90;
  assert.equal(await endShootDodgeForToken(f.token),false);
  f.token[key]+=amount;
  assert.equal(f.mod(),null);assert.equal(await endShootDodgeForToken(f.token),true);
  assert.equal(f.a.effects.has(e.id),false);assert.equal(f.a.effects.has('other-effect'),true);
  f.token[key]-=amount;assert.equal(f.mod(),null);
  assert.equal(f.context({bonus:true}),null);
 }
});
test('same linked Actor on another token never borrows this protection or removes it by moving',async()=>{
 const f=fixture();const e=await f.activate();
 const twin={...f.token,id:'twin',uuid:'Scene.scene.Token.twin',x:400};f.scene.tokens.set(twin.id,twin);
 const twinCB={id:'cb-twin',tokenId:twin.id,actor:f.a,sceneId:f.scene.id};f.turns.push(twinCB);
 assert.equal(f.mod({token:twin}),null);assert.equal(f.mod({token:null}),null);
 assert.equal(f.mod().sign,-1);twin.x+=50;
 assert.equal(await endShootDodgeForToken(twin),false);
 assert.ok(f.a.effects.has(e.id));
});
test('expires at next own turn, not another character or start of new round before its initiative',async()=>{
 const f=fixture();const e=await f.activate();const m=e.flags[S][K];
 f.turnAt(3,2);assert.equal(shootDodgeExpired(m,f.combat),false);assert.equal(f.mod().sign,-1);
 f.turnAt(4,0);await sweepShootDodge(f.combat,{game:f.game});assert.equal(f.mod().sign,-1);
 f.turnAt(4,1);assert.equal(f.mod(),null);await sweepShootDodge(f.combat,{game:f.game});
 assert.equal(f.a.effects.size,0);
});
test('bonus-to-regular phase and skipped turn expiration are recognized',async()=>{
 const f=fixture();f.combat.flags[S].bonusRound={active:true};const e=await f.activate();
 delete f.combat.flags[S].bonusRound;f.turnAt(3,0);assert.equal(f.mod().sign,-1);
 f.turnAt(3,1);assert.equal(f.mod(),null);await sweepShootDodge(f.combat,{game:f.game});assert.equal(f.a.effects.size,0);
 const g=fixture();const eg=await g.activate();g.turnAt(4,2);
 assert.equal(shootDodgeExpired(eg.flags[S][K],g.combat),true);
});
test('marker can be manually removed by GM or owner only; unrelated conditions preserved',async()=>{
 const f=fixture();await f.activate();f.a.effects.set('native',{id:'native',statuses:['mmrpg.ablaze']});
 const [entry]=listShootDodgeTrayEntries(f.a,f.token,{game:f.game});assert.ok(entry.id);
 assert.equal(mayRemoveShootDodge(f.a,entry.id,f.visitor),false);
 assert.equal(await removeShootDodgeTrayEffect(f.a,entry.id,f.visitor),false);
 assert.equal(await removeShootDodgeTrayEffect(f.a,entry.id,f.owner),true);
 assert.equal(f.a.effects.has('native'),true);assert.equal(f.mod(),null);
});
test('central protection and extra attacks are independent switches; combat deletion and stale position clean up',async()=>{
 const f=fixture();f.settings.set('automationPowerOverrides',{['powerConditions::'+N]:false});
 assert.equal(f.context(),null);assert.ok(lot43Rule(f.item));
 f.settings.set('automationPowerOverrides',{['extraAttacks::'+N]:false});await f.activate();
 assert.equal(f.mod().sign,-1);
 f.settings.set('automationPowerOverrides',{['powerConditions::'+N]:false});assert.equal(f.mod(),null);
 await sweepShootDodge(f.combat,{deleted:true,game:f.game});assert.equal(f.a.effects.size,0);
});
test('hooks listen to actual token updates and delete combat, and the old free attack accounting is reused',async()=>{
 const f=fixture();const listeners=new Map();registerShootDodgeHooks({on:(k,fn)=>listeners.set(k,fn)});
 await f.activate();f.token.x+=40;listeners.get('updateToken')(f.token,{x:f.token.x},{},f.owner.id);
 await new Promise(r=>setImmediate(r));assert.equal(f.a.effects.size,0);
 assert.ok(listeners.has('updateCombat'));assert.ok(listeners.has('deleteCombat'));assert.ok(listeners.has('deleteCombatant'));
 const main=src('multiverse-d616.mjs');
 assert.match(main,/lot43Bonus\?\{force:true,requireTargets:true,maxTargets:1\}:isSlowMotionShootDodge\(this\)\?\{force:true,requireTargets:true,maxTargets:2\}/);
 assert.match(main,/shootDodgeContext\(this,speaker,systemFlags.targets\?\?\[\],\{bonus:!!lot43Bonus,spent:preFocus.spent\}\)/);
 assert.match(main,/if\(lot43Bonus\)markLot43BonusPublished\(lot43Bonus,createdRollMessage\);[\s\S]*?await applyShootDodge\(this,shootDodge,createdRollMessage\)/);
 assert.match(main,/registerShootDodgeHooks\(\)/);
 const hud=src('scripts/conditions-hud.js');assert.match(hud,/mayRemoveShootDodge\(actor,sid\)/);
 assert.match(hud,/if\(String\(condId\).startsWith\(SHOOT_DODGE_TRAY_PREFIX\)\)return removeShootDodgeTrayEffect/);
});

test('measured movement ending on its starting square still ends the mid-air protection',async()=>{
 const f=fixture();const listeners=new Map();registerShootDodgeHooks({on:(k,fn)=>listeners.set(k,fn)});
 await f.activate();
 listeners.get('moveToken')(f.token,{origin:{x:100,y:100,elevation:0},destination:{x:100,y:100,elevation:0},spaces:2},{},f.owner);
 await new Promise(r=>setImmediate(r));assert.equal(f.a.effects.size,0);
});
