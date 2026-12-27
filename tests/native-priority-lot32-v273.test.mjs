import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import './bootstrap-v234.mjs';
import {isLot32,requestLot32,resolveLot32,endLot32,refuseLot32,registerLot32Hooks,sweepLot32} from '../scripts/native-priority-lot32.mjs';
import {REQ,DONE,S,LOAN,STATE,flag,loanOriginal,prepareSwapStatus,STATUS_RULES} from '../scripts/lot32-state.mjs';
import {objectPlan,objectRange,objectSizes,snapshot,tileAllowed} from '../scripts/lot32-objects.mjs';
import {approveSwap,approveObject,chooseSwap,chooseObject} from '../scripts/lot32-dialogs.mjs';
import {choicesFor,excludedSwapStatuses,guardLoanHooks,transferPlan,swapStatusCatalog} from '../scripts/lot32-swap.mjs';
import {attachedPowerUsable} from '../scripts/item-attached-powers.mjs';
import {resolveConditionEdges} from '../scripts/condition-edge.mjs';
import {getMarvelOutcome,expirePowerConditions} from '../scripts/power-conditions.mjs';
import {getConcentrationLevel,handleConcentrationOnUse} from '../scripts/concentration.js';
import {moveTokens} from '../scripts/native-priority-lot23.mjs';
import {teleportPowerGrant,classifyItemAction} from '../scripts/combat/turn-tracker-core.mjs';
import {requestLot31,resolveLot31,endLot31,syncJinxBadges} from '../scripts/native-priority-lot31.mjs';
import {JINX,LOSS,jinxActive,jinxLossPlan} from '../scripts/lot31-magic-rules.mjs';
import {nativeRequestRules} from '../scripts/native-request-chat-rules.mjs';
import {replaceElementalEffect,getElementalFantasticRule,cleanupExpiredElementalEffects} from '../scripts/elemental-fantastic.mjs';
import {hasCondition,removeSpecificCondition} from '../scripts/condition-actions.mjs';
import {conditionTurnEntries} from '../scripts/custom-automations.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const powers=JSON.parse(read('tests/fixtures/catalog-v302/powers.json')).items;
const collection=xs=>Object.assign(xs,{get(id){return this.find(d=>d.id===id);}});
const uid=(()=>{let n=0;return ()=>('doc'+(++n)).padStart(16,'a');})();
function patch(doc,data){
  for(const [path,value] of Object.entries(data)){
    if(path==='_id')continue;
    const parts=path.split('.'),last=parts.pop();
    const dest=parts.reduce((o,k)=>o[k]??={},doc);
    if(last.startsWith('-='))delete dest[last.slice(2)];
    else dest[last]=structuredClone(value);
  }
}
function doc(data){
  return Object.assign({id:uid(),flags:{}},data,{
    async update(data){patch(this,data);return this;},
    getFlag(s,k){return this.flags?.[s]?.[k];},
    async setFlag(s,k,v){(this.flags[s]??={})[k]=structuredClone(v);return this;},
    async unsetFlag(s,k){delete this.flags[s]?.[k];},
    toObject(){const {id,type,name,img,system,flags,effects}=this;return structuredClone({_id:id,type,name,img,system,flags,effects});}
  });
}
function actor(id){
  return doc({id,name:id,uuid:'Actor.'+id,type:'character',items:collection([]),effects:collection([]),
    statuses:new Set(),system:{attributes:{rank:{value:3}},abilities:{ego:{value:3,defense:14},vig:{defense:13}},
      size:'average',reach:1,focus:{value:50,max:60},health:{value:55,max:80}},
    testUserPermission(u,level){return u?.id===id||level==='OBSERVER'&&this.readable;},
    async createEmbeddedDocuments(type,data){
      const items=type==='Item',arr=items?this.items:this.effects;
      const docs=data.map(x=>doc({...structuredClone(x),parent:this,...(items?{actor:this}:{})}));
      arr.push(...docs);return docs;
    },
    async deleteEmbeddedDocuments(type,ids){
      const key=type==='Item'?'items':'effects';
      for(const id of ids){
        const index=this[key].findIndex(x=>x.id===id);
        if(index!==-1)this[key].splice(index,1);
      }
    }
  });
}
function addPower(a,name){
  const p=structuredClone(powers.find(i=>i.name===name));
  const i=doc({...p,id:p._id,actor:a,parent:a});
  a.items.push(i);return i;
}
const equipment=(a,name,type='weapon',extra={})=>{
  const i=doc({name,type,img:'w.svg',system:{equipped:true,quantity:3},actor:a,parent:a,...extra});
  a.items.push(i);return i;
};
const condition=(a,id,flags={},data={})=>{
  const e=doc({name:id,disabled:false,statuses:[id],flags:{core:{statusId:id},[S]:flags},parent:a,...data});
  a.effects.push(e);return e;
};
const tile=(scene,id,x,y)=>{const t=doc({id,x,y,width:100,height:100,elevation:0,parent:scene,name:id});scene.tiles.push(t);return t;};
function fixture(name='Swap Items'){
  const a=actor('a'),b=actor('b'),item=addPower(a,name),scene=doc({id:'s',grid:{type:1,size:100,distance:5},
    dimensions:{sceneRect:{x:0,y:0,width:24000,height:24000}},tiles:collection([]),
    async updateEmbeddedDocuments(type,changes,opts){
      if(type==='Token'){assert.equal(opts.d616GroupForced,true);assert.equal(opts.animate,false);}
      return changes.map(x=>{const d=this[type==='Tile'?'tiles':'tokens'].get(x._id);patch(d,x);return d;});
    }});
  const token=(actor,x)=>doc({id:actor.id,parent:scene,actor,x,y:300,elevation:0,width:1,height:1});
  const source=token(a,300),target=token(b,600);scene.tokens=collection([source,target]);
  const combatant=t=>({id:'c'+t.id,tokenId:t.id,token:t,actor:t.actor});
  const combatants=collection(scene.tokens.map(combatant)),combat=doc({id:'battle',round:1,turn:0,started:true,
    combatants,combatant:combatants[0],turns:combatants});
  const bank={action:0,reaction:0},gm={id:'gm',isGM:true},player={id:'a',isGM:false},messages=collection([]);
  const tracker={
    async trackItemUse(i,r,cb){
      assert.equal(cb.id,'ca');assert.ok(classifyItemAction(i).resources.includes(r));
      assert.equal(teleportPowerGrant(i),null);
      if(bank[r])return false;bank[r]++;return true;
    },
    async refundAction(){bank.action--;},async refundReaction(){bank.reaction--;}
  };
  globalThis.game={user:player,users:{activeGM:gm},combat,scenes:collection([scene]),actors:collection([a,b]),messages,
    multiverseD616:{turnTracker:tracker}};
  globalThis.canvas={scene};globalThis.foundry={utils:{randomID:uid}};
  globalThis.ui={notifications:{warn(){}}};
  globalThis.CONFIG={statusEffects:{'mmrpg.prone':{name:'Caído'}}};
  globalThis.ChatMessage={async create(data){const m=doc({...data,author:game.user});messages.push(m);return m;}};
  async function concentrate(who,power){
    assert.equal(who,a);assert.equal(power.system.duration,'Concentration');
    await a.createEmbeddedDocuments('ActiveEffect',[{name:power.name,statuses:['mmrpg.concentration-power.'+item.id],
      flags:{[S]:{concentrationPower:{transient:true,itemId:item.id}}}}]);return true;
  }
  return {a,b,item,scene,source,target,combat,gm,player,bank,tracker,concentrate};
}
const objectChoice=(t,x=1050,y=1150)=>({tileId:t?.id??null,objectName:t?'':'Caixa',point:{x,y,elevation:0}});
const swapChoice=(give=[],take=[],extra={})=>({targetId:'b',resource:'action',give:give.map(x=>x.id),take:take.map(x=>x.id),...extra});
async function request(f,proposal){
  game.user=f.player;
  await requestLot32(f.item,{choose:async()=>proposal});
  f.m=game.messages.at(-1);f.req=flag(f.m,REQ);game.user=f.gm;return f.m;
}
const approve=(f,extra={})=>({approved:true,resist:false,give:f.req.give,take:f.req.take,size:'average',attachments:[],...extra});
const run=(f,approval={},inject={})=>resolveLot32(f.m,{confirm:async()=>approve(f,approval),
  concentrate:f.concentrate,roll:async()=>{throw Error('unexpected roll');},...inject});
async function end(f){
  const fx=f.a.effects.find(e=>flag(e,STATE));assert.ok(fx);
  await f.a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);await endLot32(fx);return fx;
}
test('Lote 32 routes exactly the three expected powers and corrects the v272 Blink text at runtime',()=>{
  assert.deepEqual(powers.filter(isLot32).map(x=>x.name).sort(),['Swap Items','Swap Status','Teleport Object']);
  const i=fixture('Swap Status').item;
  assert.doesNotMatch(nativeRequestRules(i).effect,/teleporta para/);
  prepareSwapStatus(i);
  for(const k of Object.keys(STATUS_RULES))assert.equal(i.system[k],STATUS_RULES[k]);
  assert.deepEqual(classifyItemAction(i).resources,['action','reaction']);
  assert.equal(isLot32({...i,system:{powerSet:'Magic'}}),false);
  assert.match(read('multiverse-d616.mjs'),/if\(isLot32\(this\)\)/);
  assert.match(read('multiverse-d616.mjs'),/registerLot32Hooks\(\)/);
});
test('Swap Items lends gear both ways, suspends original use and restores original IDs and equipment',async()=>{
  const f=fixture(),blade=equipment(f.a,'Blade'),coat=equipment(f.b,'Coat','item');
  const ref=structuredClone(blade.toObject()),other=equipment(f.b,'Other');
  await request(f,swapChoice([blade],[coat]));
  assert.equal(f.bank.action,0);assert.equal(blade.system.equipped,true);
  assert.equal(await run(f),true);
  assert.equal(f.bank.action,1);assert.equal(f.a.system.focus.value,50);
  assert.ok(loanOriginal(blade));assert.equal(blade.system.equipped,false);
  assert.equal(attachedPowerUsable(coat,f.b),false);
  const lent=f.b.items.find(i=>i.name==='Blade');
  assert.notEqual(lent.id,blade.id);assert.equal(lent.system.equipped,true);
  assert.equal(f.a.items.find(i=>i.name==='Coat').system.quantity,3);
  assert.deepEqual(choicesFor(f.b,'items').map(x=>x.id),[other.id]);
  assert.equal(await run(f),false);
  const fx=await end(f);await endLot32(fx);
  assert.deepEqual(blade.toObject(),{...ref,flags:{[S]:{}}});
  assert.equal(f.a.items.get(blade.id),blade);assert.equal(f.b.items.get(coat.id),coat);
  assert.equal(f.b.items.length,2);assert.equal(f.a.items.length,2);
  assert.equal(flag(f.m,DONE),'ended');assert.match(f.m.content,/Descrição/);assert.match(f.m.content,/Efeito/);
});
test('borrowed attached power gets a fresh ID, originals and unrelated flags remain private',async()=>{
  const f=fixture();
  const spell={id:uid(),name:'Jump',data:{type:'power',name:'Jump',system:{duration:'Permanent'}}};
  const original=equipment(f.b,'Boots','item',{flags:{[S]:{attachedPowers:[spell]},other:{secret:'ignored'}}});
  await request(f,swapChoice([],[original]));await run(f);
  const copy=f.a.items.find(i=>flag(i,LOAN));
  assert.notEqual(flag(copy,'attachedPowers')[0].id,spell.id);
  assert.equal(copy.flags.other,undefined);
  assert.equal(attachedPowerUsable(copy),true);assert.equal(attachedPowerUsable(original),false);
  await end(f);assert.equal(flag(original,'attachedPowers')[0].id,spell.id);
  assert.equal(attachedPowerUsable(original),true);
});
test('reluctant target uses Ego against Vigilance with tie to defense and spends one reaction',async()=>{
  const f=fixture(),gear=equipment(f.b,'Rifle');
  await request(f,swapChoice([],[gear],{resource:'reaction'}));
  let checks=0;
  await run(f,{resist:true},{roll:async(c,tn)=>{checks++;assert.equal(tn,14);return getMarvelOutcome({total:13},tn);}});
  assert.equal(checks,1);assert.equal(f.bank.reaction,1);assert.equal(f.bank.action,0);
  assert.equal(flag(f.m,DONE),'failed');assert.equal(f.a.effects.length,0);assert.ok(!loanOriginal(gear));
  assert.match(f.m.content,/Descrição/);
});
test('unwilling test canceled refunds action, voluntary unilateral disarm needs no attack',async()=>{
  const f=fixture(),w=equipment(f.b,'Claw');
  await request(f,swapChoice([],[w]));
  assert.equal(await run(f,{resist:true},{roll:async()=>null}),false);
  assert.equal(f.bank.action,0);assert.equal(flag(f.m,DONE),'canceled');
  await request(f,swapChoice([],[w]));await run(f);
  assert.equal(f.a.items.some(i=>i.name==='Claw'),true);
  assert.equal(f.b.items.filter(i=>i.system.equipped).length,0);
});
test('non-observer names a desired object without listing private inventory, GM resolves on the NPC',async()=>{
  const f=fixture(),w=equipment(f.b,'SECRET WEAPON');
  let prompt=0;
  const p=await chooseSwap({req:{kind:'items'},...f},[f.target],async(_,html)=>{
    assert.doesNotMatch(html,/SECRET WEAPON/);prompt++;
    return prompt===1?{resource:'action',targetId:'b'}:{give:[],take:[],wish:'a arma'};
  });
  assert.equal(p.defer,true);
  await request(f,p);assert.doesNotMatch(f.m.content,/SECRET WEAPON/);
  await run(f,{take:[w.id]});assert.equal(f.a.items.length,2);
});
test('linked equipment, active grants and duplicate selection IDs cannot be exchanged',async()=>{
  const f=fixture(),w=equipment(f.b,'Bound','weapon',{flags:{[S]:{bound:true}}});
  const venom=equipment(f.a,'Blade','weapon',{flags:{[S]:{nativeVenomSwordWeapon:{version:1}}}});
  assert.equal(choicesFor(f.b,'items').length,0);assert.equal(choicesFor(f.a,'items').length,0);
  await assert.rejects(request(f,swapChoice([venom],[w])),/transferido/);
  assert.throws(()=>transferPlan(f.source,f.target,'items',{give:[],take:['1','1']}),/duplicada/);
});
test('a blocked second write reverses both sides and refunds action',async()=>{
  const f=fixture(),x=equipment(f.a,'X'),y=equipment(f.b,'Y');
  await request(f,swapChoice([x],[y]));
  const create=f.a.createEmbeddedDocuments.bind(f.a);
  f.a.createEmbeddedDocuments=async(t,ds)=>{if(t==='Item')throw Error('denied');return create(t,ds);};
  await assert.rejects(run(f),/denied/);
  assert.equal(f.a.items.length,2);assert.equal(f.b.items.length,1);assert.equal(f.a.effects.length,0);
  assert.ok(x.system.equipped&&y.system.equipped);assert.equal(flag(y,LOAN),undefined);assert.equal(f.bank.action,0);
});
test('GM-only choice for range and immunity, refusal never charges and preserves chat description',async()=>{
  const f=fixture('Swap Status'),e=condition(f.a,'mmrpg.prone');
  f.target.x=2300;await request(f,swapChoice([e]));
  assert.doesNotMatch(f.m.content,/fora do alcance/i);
  assert.equal(await run(f,{}, {confirm:async(c,p)=>approveSwap(c,p,async(_title,html)=>{
    assert.match(html,/fora do alcance/);assert.match(html,/imunidades/);assert.match(html,/type="checkbox" name="give"/);assert.doesNotMatch(html,/checkbox[^>]*name="(?:approve|confirm)"/);return null;
  })}),false);
  assert.equal(await refuseLot32(f.m),true);assert.equal(await run(f),false);
  assert.equal(f.a.system.focus.value,50);assert.equal(f.bank.action,0);
  assert.match(f.m.content,/Descrição/);assert.doesNotMatch(f.m.content,/se teleporta/);
});
test('Swap Status exchanges ordinary effects with no internal flags and no Health change',async()=>{
  const f=fixture('Swap Status'),blind=condition(f.a,'mmrpg.blinded'),prone=condition(f.b,'mmrpg.prone');
  await request(f,swapChoice([blind],[prone]));await run(f);
  assert.equal(f.a.system.focus.value,45);assert.equal(f.b.system.focus.value,50);assert.equal(f.b.system.health.value,55);
  assert.ok(blind.disabled&&prone.disabled);
  assert.equal(resolveConditionEdges({actor:f.a,ability:'ego',visual:true}).sources.some(s=>s.source?.includes('Cego')),false);
  const loan=f.a.effects.find(e=>flag(e,LOAN)?.role==='copy');
  assert.deepEqual(loan.statuses,['mmrpg.prone']);assert.equal(loan.showIcon,2);
  assert.deepEqual(Object.keys(loan.flags[S]),[LOAN]);
  assert.match(f.m.content,/concentração/);assert.doesNotMatch(f.m.content,/desobstruído/);
  await end(f);
  assert.equal(blind.disabled,false);assert.equal(prone.disabled,false);
  assert.equal(f.a.effects.length,1);assert.equal(f.b.effects.length,1);
});
test('cured temporary condition is not resurrected, independently applied condition survives',async()=>{
  const f=fixture('Swap Status'),blind=condition(f.a,'mmrpg.blinded');
  await request(f,swapChoice([blind]));await run(f);
  const e=f.b.effects[0],independent=condition(f.b,'mmrpg.blinded');
  await f.b.deleteEmbeddedDocuments('ActiveEffect',[e.id]);await end(f);
  assert.equal(f.a.effects.length,0);assert.deepEqual(f.b.effects.map(x=>x.id),[independent.id]);
});
test('GM immunity veto and exclusion of linked, compound and system effects including Jinx',async()=>{
  const f=fixture('Swap Status');
  for(const k of ['jinx','intangible','possessed','time-out-tag','concentration.2','shield-thrown','energy-absorption-active','grabbed','incapacitated'])condition(f.a,'mmrpg.'+k);
  condition(f.a,'mmrpg.prone',{powerCondition:{concentrationEffectId:'linked'}});
  condition(f.a,'mmrpg.bleeding',{nativePrivate:true});
  condition(f.a,'mmrpg.prone',{},{changes:[{key:'system.health.max'}]});
  assert.equal(choicesFor(f.a,'status').length,0);
  const fx=condition(f.b,'mmrpg.deafened');
  await request(f,swapChoice([],[fx]));
  f.a.system.conditionImmunities=['mmrpg.deafened'];
  await assert.rejects(run(f),/imunidade/);assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,50);
});

test('Swap Status works through the existing concentration creator despite the legacy Instant text',async()=>{
  const f=fixture('Swap Status'),e=condition(f.b,'mmrpg.prone');
  await request(f,swapChoice([],[e]));
  await run(f,{}, {concentrate:handleConcentrationOnUse});
  assert.equal(getConcentrationLevel(f.a),1);
  const fx=f.a.effects.find(v=>flag(v,STATE));
  assert.equal(flag(fx,'concentrationPower').itemId,f.item.id);
  assert.match(flag(fx,'concentrationPower').description,/condições/);
});
test('power condition clocks follow the recipient only, without bringing source flags',async()=>{
  const f=fixture('Swap Status'),e=condition(f.a,'mmrpg.bleeding',{powerCondition:{
    sourceActorUuid:'Actor.secret',sourceItemId:'secret',messageId:'secret',status:'bleeding',
    combatId:'battle',anchorId:'ca',expires:'turn',initialPosition:'0:1:other',witnessedTargetTurn:''}});
  await request(f,swapChoice([e]));await run(f);
  const copy=f.b.effects[0],clock=flag(copy,'powerCondition');
  assert.equal(clock.anchorId,'cb');assert.equal(clock.messageId,undefined);
  assert.equal(clock.sourceActorUuid,undefined);assert.equal(flag(e,'powerCondition').expires,null);
  f.combat.turn=1;f.combat.combatant=f.combat.combatants[1];await expirePowerConditions(f.combat);
  assert.equal(clock.witnessedTargetTurn,'1:1:cb');
  f.combat.round=2;await expirePowerConditions(f.combat);assert.equal(f.b.effects.length,0);
  await end(f);assert.ok(!f.a.effects.get(e.id));
});
test('central turn duration keeps remaining turns after a return, no fresh activation',async()=>{
  const f=fixture('Swap Status'),e=condition(f.a,'mmrpg.exhausted',{customAutomationCondition:{
    mode:'turns',count:4,turnStarts:1,anchorId:'ca',combatId:'battle',appliedRound:1,ruleId:'private'}});
  await request(f,swapChoice([e]));await run(f);
  const clock=flag(f.b.effects[0],'customAutomationCondition');
  assert.equal(clock.turnStarts,1);assert.equal(clock.ruleId,undefined);assert.equal(clock.anchorId,'cb');
  clock.turnStarts=2;clock.lastTurnKey='battle:1:1:cb';await end(f);
  const result=flag(e,'customAutomationCondition');
  assert.equal(result.turnStarts,2);assert.equal(result.mode,'turns');assert.equal(result.anchorId,'ca');
  assert.equal(result.ruleId,'private');
});
test('interrupted condition transfer releases original and refunds Focus and action',async()=>{
  const f=fixture('Swap Status'),e=condition(f.a,'mmrpg.deafened');
  await request(f,swapChoice([e]));
  f.b.createEmbeddedDocuments=async()=>{throw Error('denied');};
  await assert.rejects(run(f),/denied/);assert.equal(e.disabled,false);assert.equal(f.a.effects.length,1);
  assert.equal(flag(e,LOAN),undefined);assert.equal(f.a.system.focus.value,50);assert.equal(f.bank.action,0);
});
test('no orphaned loan after a disconnected GM or a deleted source token',async()=>{
  const f=fixture(),item=equipment(f.b,'Shield');
  await request(f,swapChoice([],[item]));await run(f);
  f.scene.tokens.splice(0,1);game.user=f.player;await sweepLot32();assert.ok(loanOriginal(item));
  game.user=f.gm;await sweepLot32();assert.equal(item.system.equipped,true);assert.ok(!loanOriginal(item));
  assert.equal(f.a.items.length,1);assert.equal(f.a.effects.length,0);assert.equal(flag(f.m,DONE),'ended');
});
test('guards prevent deleting, editing and duplicating exchanged originals in the current session',async()=>{
  const f=fixture(),item=equipment(f.a,'Cape','item'),h={};
  guardLoanHooks({on(k,cb){h[k]=cb;}});
  await request(f,swapChoice([item]));await run(f);
  assert.equal(h.preDeleteItem(item,{}),false);
  assert.equal(h.preUpdateItem(item,{name:'Z'},{}),false);
  assert.equal(h.preCreateItem(item,{},{}),false);
  assert.equal(h.preUpdateItem(item,{name:'Z'},{d616Swap:true}),undefined);
  await end(f);assert.equal(h.preDeleteItem(item,{}),undefined);
});
test('Teleport Object moves caster and explicitly chosen tiles keeping offset and altitude',async()=>{
  const f=fixture('Teleport Object'),crate=tile(f.scene,'crate',400,300),lid=tile(f.scene,'lid',420,300),other=tile(f.scene,'other',700,100);
  lid.elevation=5;
  const proposal=objectChoice(crate);proposal.point.elevation=10;
  await request(f,proposal);
  assert.equal(await run(f,{attachments:[lid.id],attachmentPositions:[snapshot(lid)]}),true);
  assert.deepEqual([f.source.x,f.source.y,f.source.elevation],[1000,1100,10]);
  assert.deepEqual([crate.x,crate.y,crate.elevation],[1100,1100,10]);
  assert.deepEqual([lid.x,lid.y,lid.elevation],[1120,1100,15]);
  assert.equal(other.x,700);assert.equal(f.a.system.focus.value,40);assert.equal(f.bank.action,1);
  assert.equal(f.a.effects.length,0);assert.equal(flag(f.m,DONE),'completed');
  assert.equal(await run(f),false);
});
test('no Tile required for narrative object and no range warning shown to the player',async()=>{
  const f=fixture('Teleport Object');
  await request(f,objectChoice(null,4350,350));assert.doesNotMatch(f.m.content,/fora do alcance/);
  let gmWarning=false;
  await run(f,{}, {confirm:async(c,p)=>approveObject(c,p,async(_title,html)=>{
    gmWarning=html.includes('Destino fora do alcance');
    assert.match(html,/Sem Tile/);assert.doesNotMatch(html,/checkbox/);
    return approve(f);
  })});
  assert.equal(gmWarning,true);assert.equal(f.bank.action,1);assert.equal(f.source.x,4300);
  assert.match(f.m.content,/narrativo/);assert.match(f.m.content,/Efeito/);
});
test('Teleport Object reach and size use Rank, active resize and Teleport 2 outside combat',async()=>{
  const f=fixture('Teleport Object'),obj=tile(f.scene,'tile',400,400);
  assert.equal(objectRange(f.item),30);assert.equal(objectSizes(f.a).at(-1),'gigantic');
  assert.equal(objectRange(f.item,null),300);addPower(f.a,'Teleport 2');assert.equal(objectRange(f.item,null),3000);
  assert.equal(objectRange(f.item),30);
  await obj.setFlag(S,'nativeResizeObjectSize','titanic');
  await assert.rejects(request(f,objectChoice(obj)),/tamanho/);
  f.a.system.size='big';await request(f,objectChoice(obj));await run(f,{size:'titanic'});assert.equal(f.source.x,1000);
});
test('no map-external destinations, protected objects or malformed coordinates',async()=>{
  const f=fixture('Teleport Object'),obj=tile(f.scene,'tile',400,400);
  await assert.rejects(request(f,objectChoice(obj,23950,23950)),/fora da cena/);
  await assert.rejects(request(f,objectChoice(obj,NaN,50)),/inválido/);
  obj.locked=true;assert.equal(tileAllowed(obj),false);
  obj.locked=false;await obj.setFlag(S,'nativeLot23Portal',{side:'exit'});
  await assert.rejects(request(f,objectChoice(obj)),/protegido/);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,50);
});
test('occupied space blocked until explicit adjudication, and changed attachments rejected',async()=>{
  const f=fixture('Teleport Object'),obj=tile(f.scene,'tile',400,300),part=tile(f.scene,'part',400,350);
  await request(f,objectChoice(obj,650,350));await assert.rejects(run(f),/ocupado/);
  const snap=snapshot(part);part.x+=100;
  await assert.rejects(run(f,{allowOverlap:true,attachments:[part.id],attachmentPositions:[snap]}),/anexo/);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,50);
  assert.equal(await run(f,{allowOverlap:true}),true);
});
test('rejected token update compensates already moved Tiles, restores resource and Focus',async()=>{
  const f=fixture('Teleport Object'),obj=tile(f.scene,'tile',400,300);
  await request(f,objectChoice(obj));
  await assert.rejects(run(f,{}, {move:async()=>{throw Error('denied');}}),/denied/);
  assert.equal(obj.x,400);assert.equal(obj.y,300);assert.equal(f.source.x,300);assert.equal(f.a.system.focus.value,50);
  assert.equal(f.bank.action,0);assert.equal(flag(f.m,DONE),'error');
});
test('partial Tile writes compensated before moving the character',async()=>{
  const f=fixture('Teleport Object'),obj=tile(f.scene,'tile',400,300),part=tile(f.scene,'part',400,350);
  await request(f,objectChoice(obj));
  const update=f.scene.updateEmbeddedDocuments.bind(f.scene);
  f.scene.updateEmbeddedDocuments=(type,changes,opts)=>update(type,changes.slice(0,1),opts);
  await assert.rejects(run(f,{attachments:[part.id],attachmentPositions:[snapshot(part)]}),/deslocamento/);
  assert.equal(obj.x,400);assert.equal(obj.y,300);assert.equal(part.y,350);
  assert.equal(f.source.x,300);assert.equal(f.a.system.focus.value,50);assert.equal(f.bank.action,0);
});
test('cancel selecting the destination does not post a card',async()=>{
  const f=fixture('Teleport Object');
  const choice=c=>chooseObject(c,async()=>({tileId:null,objectName:'Caixa',elevation:0}),async()=>null);
  assert.equal(await requestLot32(f.item,{choose:choice}),false);assert.equal(game.messages.length,0);
  assert.equal(f.a.system.focus.value,50);assert.equal(f.bank.action,0);
});
test('tampered request, wrong speaker, player and non-active GM cannot authorize',async()=>{
  const f=fixture('Teleport Object');await request(f,objectChoice(null));
  for(const user of [f.player,{id:'gm2',isGM:true}]){
    game.user=user;assert.equal(await run(f),false);assert.equal(await refuseLot32(f.m),false);
  }
  game.user=f.gm;f.m.author={id:'wrong'};await assert.rejects(run(f),/autorizada/);
  f.m.author=f.player;f.m.speaker.token='other';await assert.rejects(run(f),/autorizada/);
  f.m.speaker.token='a';f.req.resource='reaction';await assert.rejects(run(f),/Recurso/);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,50);
});
test('stale proposal blocked before and during GM confirmation',async()=>{
  const f=fixture('Teleport Object'),obj=tile(f.scene,'tile',400,300);
  await request(f,objectChoice(obj));obj.y+=10;await assert.rejects(run(f),/posição/);
  await request(f,objectChoice(obj));await assert.rejects(run(f,{}, {confirm:async()=>{
    f.combat.turn=2;return approve(f);
  }}),/turno/);assert.equal(f.bank.action,0);
});
test('concurrent GM double click and refusal are ignored during approval',async()=>{
  const f=fixture('Teleport Object');await request(f,objectChoice(null));
  const result=await run(f,{}, {confirm:async()=>{
    assert.equal(await run(f),false);assert.equal(await refuseLot32(f.m),false);return approve(f);
  }});
  assert.equal(result,true);assert.equal(f.bank.action,1);assert.equal(f.a.system.focus.value,40);
});
test('only active GM gets blue chat buttons, chat rerenders do not duplicate buttons',async()=>{
  const f=fixture(),w=equipment(f.b,'W');
  await request(f,swapChoice([],[w]));
  const callbacks={},nodes=[];
  registerLot32Hooks({on(k,cb){callbacks[k]=cb;}});
  const root={querySelector(){return nodes[0]??null;},append(b){nodes.push(b);}};
  globalThis.document={createElement(){return {addEventListener(){}};}};
  const render=()=>callbacks.renderChatMessageHTML(f.m,{querySelector(){return root;}});
  game.user=f.player;render();assert.equal(nodes.length,0);
  game.user=f.gm;render();render();assert.equal(nodes.length,2);
  assert.ok(nodes.every(b=>b.className.includes('m616-gm-confirm')));
  delete globalThis.document;
});
test('Tile selected in the approval popup uses the position shown when the popup opened',async()=>{
  const f=fixture('Teleport Object'),obj=tile(f.scene,'tile',400,300),part=tile(f.scene,'part',400,350);
  await request(f,objectChoice(obj));
  await assert.rejects(run(f,{}, {confirm:async(c,p)=>approveObject(c,p,async()=>{
    part.y+=10;return approve(f,{attachments:[part.id]});
  })}),/anexo/);
  assert.equal(f.bank.action,0);assert.equal(f.a.system.focus.value,50);
});


// v275: reproduce the real Elemental Fantastic producer, including its
// metadata and native toggleStatusEffect path, rather than an untagged mock.
// v276: v14 stores null but prepares Infinity for an unbounded duration.
// Include this in native HUD creation AND subsequent embedded-effect writes.
function v14Duration(effect){
  const defaults={value:null,units:'seconds',expiry:null,expired:false};
  effect._source={...effect._source,duration:{...defaults,...effect.duration}};
  Object.defineProperty(effect,'duration',{configurable:true,enumerable:true,
    get(){
      const d=this._source.duration,value=d.value??Infinity;
      return {...d,value,remaining:value,label:d.value==null?'None':String(value)};
    },
    set(data){this._source.duration={...defaults,...data};}
  });
  return effect;
}
function nativeConditions(a){
  const create=a.createEmbeddedDocuments;
  a.createEmbeddedDocuments=async function(type,data,options){
    const documents=await create.call(this,type,data,options);
    return type==='ActiveEffect'?documents.map(v14Duration):documents;
  };
  Object.defineProperty(a,'statuses',{configurable:true,get(){
    return new Set(a.effects.filter(e=>!e.disabled&&e.duration?.expired!==true).flatMap(e=>Array.from(e.statuses??[])));
  }});
  a.toggleStatusEffect=async(id,{active})=>{
    // A simplistic native toggle that would re-use a parked document if called.
    const found=a.effects.find(e=>e.statuses?.includes(id));
    if(active){if(found)await found.update({disabled:false});else v14Duration(condition(a,id));}
    else if(found)await a.deleteEmbeddedDocuments('ActiveEffect',[found.id]);
  };
}
async function elementalAttack(f,element,defender=f.source,attacker=f.target){
  return replaceElementalEffect(defender.actor,getElementalFantasticRule(element),{
    key:element,sourceMessageId:'fantastic-'+uid(),sourceActorUuid:attacker.actor.uuid,
    sourceSpeaker:{scene:f.scene.id,token:attacker.id,actor:attacker.actor.id},
    targetTokenUuid:'Scene.'+f.scene.id+'.Token.'+defender.id});
}
function setPosition(f,round,turn){f.combat.round=round;f.combat.turn=turn;f.combat.combatant=f.combat.combatants[turn];}

test('v275: real Fire Fantastic on Darkstep is selectable and transfers Ablaze to Thermal Prime',async()=>{
  const f=fixture('Swap Status');
  f.a.name='Darkstep';f.b.name='Thermal Prime';nativeConditions(f.a);nativeConditions(f.b);
  globalThis.CONFIG.statusEffects=[{id:'mmrpg.ablaze',name:'Em Chamas (Ablaze)'}];
  game.user=f.gm;setPosition(f,1,1);
  const fire=await elementalAttack(f,'fire'),original=structuredClone(flag(fire,'elementalFantastic'));
  assert.equal(fire._source.duration.value,null);assert.equal(fire.duration.value,Infinity);
  assert.equal(original.source,'fantastic');assert.equal(original.element,'fire');assert.equal(original.managedTargetExpiry,false);
  setPosition(f,2,0);
  assert.equal(choicesFor(f.a,'status')[0].id,fire.id);assert.deepEqual(excludedSwapStatuses(f.a),[]);
  assert.equal(hasCondition(f.a,'mmrpg.ablaze'),true);
  await request(f,swapChoice([fire]));await run(f);
  const copy=f.b.effects.find(e=>flag(e,LOAN)?.role==='copy');
  assert.ok(copy);assert.deepEqual(copy.statuses,['mmrpg.ablaze']);
  assert.equal(copy._source.duration.value,null);assert.equal(copy.duration.value,Infinity);
  assert.equal(hasCondition(f.a,'mmrpg.ablaze'),false);assert.equal(hasCondition(f.b,'mmrpg.ablaze'),true);
  assert.deepEqual(Object.keys(copy.flags[S]),[LOAN]);
  assert.deepEqual(flag(fire,'elementalFantastic'),original);
  assert.equal(conditionTurnEntries(f.a,f.combat).some(e=>e.id==='mmrpg.ablaze'),false);
  assert.equal(conditionTurnEntries(f.b,f.combat).some(e=>e.id==='mmrpg.ablaze'),true);
  assert.equal(f.a.system.focus.value,45);assert.equal(f.a.system.health.value,55);assert.equal(f.b.system.health.value,55);
  assert.match(f.m.content,/Descrição/);
  await end(f);
  assert.equal(hasCondition(f.a,'mmrpg.ablaze'),true);assert.equal(hasCondition(f.b,'mmrpg.ablaze'),false);
  assert.deepEqual(flag(fire,'elementalFantastic'),original);
});
test('v275: extinguished elemental loan never resurrects when concentration ends',async()=>{
  const f=fixture('Swap Status');nativeConditions(f.a);nativeConditions(f.b);game.user=f.gm;
  const fire=await elementalAttack(f,'fire');await request(f,swapChoice([fire]));await run(f);
  await removeSpecificCondition(f.b,'mmrpg.ablaze');assert.equal(hasCondition(f.b,'mmrpg.ablaze'),false);
  await end(f);assert.equal(f.a.effects.length,0);assert.equal(f.b.effects.length,0);
});
test('v275: new Fantastic Fire attacks do not reuse or delete parked originals or borrowed copies',async()=>{
  const f=fixture('Swap Status');nativeConditions(f.a);nativeConditions(f.b);game.user=f.gm;
  const fire=await elementalAttack(f,'fire');await request(f,swapChoice([fire]));await run(f);
  const copy=f.b.effects.find(e=>flag(e,LOAN)?.role==='copy');
  const anotherA=await elementalAttack(f,'fire'),anotherB=await elementalAttack(f,'fire',f.target,f.source);
  assert.notEqual(anotherA.id,fire.id);assert.notEqual(anotherB.id,copy.id);
  assert.ok(fire.disabled&&loanOriginal(fire));assert.ok(f.b.effects.get(copy.id));assert.equal(hasCondition(f.a,'mmrpg.ablaze'),true);
  assert.equal(flag(anotherA,'elementalFantastic').element,'fire');assert.equal(flag(anotherB,'elementalFantastic').element,'fire');
  await end(f);
  assert.ok(f.a.effects.get(anotherA.id));assert.ok(f.b.effects.get(anotherB.id));assert.ok(f.a.effects.get(fire.id));
  assert.ok(!f.b.effects.get(copy.id));
});
test('v275: extinguishing newly inflicted fire on the original owner does not delete reserved fire',async()=>{
  const f=fixture('Swap Status');nativeConditions(f.a);nativeConditions(f.b);game.user=f.gm;
  const fire=await elementalAttack(f,'fire');await request(f,swapChoice([fire]));await run(f);
  const newFire=await elementalAttack(f,'fire');
  await removeSpecificCondition(f.a,'mmrpg.ablaze');
  assert.ok(!f.a.effects.get(newFire.id));assert.ok(f.a.effects.get(fire.id));assert.ok(fire.disabled);
  await end(f);assert.equal(hasCondition(f.a,'mmrpg.ablaze'),true);
});
test('v275: canonical persistent elemental status families eligible; custom, malformed, bound and unknown flags rejected',async()=>{
  const f=fixture('Swap Status');game.user=f.gm;
  for(const [element,id] of [['fire','ablaze'],['chemical','corroding'],['toxin','poisoned'],['swarm','frightened']]){
    const fx=await elementalAttack(f,element);
    assert.ok(choicesFor(f.a,'status').some(e=>e.id===fx.id&&e.status==='mmrpg.'+id));
  }
  const flags={source:'fantastic',element:'fire',rounds:0};
  const blockers=[
    condition(f.b,'mmrpg.ablaze',{elementalFantastic:{...flags,custom:'forceTrouble'}}),
    condition(f.b,'mmrpg.ablaze',{elementalFantastic:{...flags,element:'earth'}}),
    condition(f.b,'mmrpg.ablaze',{elementalFantastic:flags,nativePrivate:true}),
    condition(f.b,'mmrpg.ablaze',{elementalFantastic:{...flags,source:'condition-roll'},
      powerCondition:{status:'ablaze',element:'fire',concentrationEffectId:'c'}}),
    condition(f.b,'mmrpg.power-grabbed',{elementalFantastic:{source:'fantastic',element:'plants',rounds:0}}),
    condition(f.b,'mmrpg.ablaze',{elementalFantastic:flags},{transfer:true})
  ];
  const eligible=new Set(choicesFor(f.b,'status').map(x=>x.id));
  blockers.forEach(e=>assert.ok(!eligible.has(e.id)));
});
test('v275: instantaneous native condition-roll elemental provenance is also transferable without source metadata',async()=>{
  const f=fixture('Swap Status'),fx=condition(f.a,'mmrpg.ablaze',{
    elementalFantastic:{source:'condition-roll',element:'fire',custom:null,sourceMessageId:'attack'},
    powerCondition:{powerName:'Elemental Push',status:'ablaze',element:'fire',messageId:'attack',sourceActorUuid:f.b.uuid}});
  assert.equal(choicesFor(f.a,'status').length,1);
  await request(f,swapChoice([fx]));await run(f);
  assert.deepEqual(Object.keys(f.b.effects[0].flags[S]),[LOAN]);
  await end(f);assert.equal(fx.disabled,false);
});
test('v275: finite elemental conditions keep future affected turns, expire on borrower and do not come back',async()=>{
  const f=fixture('Swap Status');nativeConditions(f.a);nativeConditions(f.b);game.user=f.gm;setPosition(f,1,1);
  const deaf=await elementalAttack(f,'sound');assert.equal(flag(deaf,'elementalFantastic').expireAtRound,3);
  assert.match(choicesFor(f.a,'status')[0].duration,/1 turno/);
  await request(f,swapChoice([deaf],[],{resource:'reaction'}));await run(f);
  const copy=f.b.effects.find(e=>flag(e,LOAN)?.role==='copy'),timer=flag(copy,'elementalFantastic');
  assert.equal(timer.targetCombatantId,'cb');assert.equal(timer.expireAtRound,3);
  assert.equal(timer.sourceActorUuid,undefined);assert.equal(timer.sourceMessageId,undefined);assert.equal(timer.element,undefined);
  assert.ok(deaf.disabled);
  setPosition(f,2,1);await cleanupExpiredElementalEffects(f.combat);assert.ok(f.b.effects.get(copy.id));
  setPosition(f,3,1);await cleanupExpiredElementalEffects(f.combat);assert.ok(!f.b.effects.get(copy.id));
  await end(f);assert.ok(!f.a.effects.get(deaf.id));
});
test('v275: timed elemental return does not reset a duration whose affected turn has already elapsed',async()=>{
  const f=fixture('Swap Status');nativeConditions(f.a);nativeConditions(f.b);game.user=f.gm;setPosition(f,1,1);
  const deaf=await elementalAttack(f,'sound');
  await request(f,swapChoice([deaf],[],{resource:'reaction'}));await run(f);
  setPosition(f,2,1);await cleanupExpiredElementalEffects(f.combat);
  await end(f);
  const clock=flag(deaf,'elementalFantastic');assert.equal(clock.targetCombatantId,'ca');assert.equal(clock.expireAtRound,3);
  assert.equal(clock.sourceActorUuid,f.b.uuid);assert.equal(deaf.disabled,false);
  setPosition(f,3,0);await cleanupExpiredElementalEffects(f.combat);assert.ok(!f.a.effects.get(deaf.id));
});
test('v275: elemental conditions without a safe initiative clock or with native duration remain manual',async()=>{
  const f=fixture('Swap Status');game.user=f.gm;
  const e=condition(f.a,'mmrpg.paralyzed',{elementalFantastic:{source:'fantastic',element:'ice',rounds:1,managedTargetExpiry:false}},{duration:{value:1}});
  const e2=condition(f.a,'mmrpg.deafened',{elementalFantastic:{source:'fantastic',element:'sound',rounds:1,managedTargetExpiry:true,combatId:'old',targetCombatantId:'ca',expireAtRound:3}});
  assert.ok(!choicesFor(f.a,'status').some(x=>[e.id,e2.id].includes(x.id)));
});
test('v275: rollback of unsuccessful elemental transfer keeps original metadata and Focus',async()=>{
  const f=fixture('Swap Status');game.user=f.gm;const fire=await elementalAttack(f,'fire'),data=structuredClone(flag(fire,'elementalFantastic'));
  await request(f,swapChoice([fire]));f.b.createEmbeddedDocuments=async()=>{throw Error('denied');};
  await assert.rejects(run(f),/denied/);assert.equal(fire.disabled,false);assert.equal(loanOriginal(fire),false);
  assert.deepEqual(flag(fire,'elementalFantastic'),data);assert.equal(f.a.system.focus.value,50);assert.equal(f.bank.action,0);
});

// v276: the v275 screenshots show a false positive in the native duration
// guard. Reproduce both windows using the documented prepared Infinity value.
test('v276: indefinite Fire Fantastic appears as a selectable checkbox for GM and player, and passes approval',async()=>{
  const f=fixture('Swap Status');f.a.name='Darkstep';f.b.name='Thermal Prime';
  nativeConditions(f.a);nativeConditions(f.b);game.user=f.gm;
  setPosition(f,1,1);
  const fire=await elementalAttack(f,'fire');
  assert.equal(fire.duration.value,Infinity);assert.equal(fire.duration.expiry,null);
  setPosition(f,2,0);
  const context={req:{kind:'status'},...f};
  for(const user of [f.gm,f.player]){
    game.user=user;let step=0;
    const res=await chooseSwap(context,[f.target],async(_title,html,read)=>{
      if(step++===0)return read({targetId:{value:f.target.id},resource:{value:'action'}});
      assert.ok(html.includes('name="give" value="'+fire.id+'"'));
      assert.match(html,/Em Chamas \(Ablaze\)/);
      assert.match(html,/até remoção pela regra/);
      assert.doesNotMatch(html,/Não transferíveis neste momento|Duração nativa não transferível/);
      return read({give:{type:'checkbox',value:fire.id,checked:true}});
    });
    assert.deepEqual(res.give,[fire.id]);assert.deepEqual(res.take,[]);
  }
  await request(f,swapChoice([fire]));
  assert.equal(await run(f,{}, {confirm:async(c,p)=>approveSwap(c,p,async(_title,html,read)=>{
    assert.ok(html.includes('name="give" value="'+fire.id+'" checked'));
    assert.doesNotMatch(html,/Não transferíveis neste momento/);
    return read({give:{type:'checkbox',checked:true,value:fire.id}});
  })}),true);
  assert.equal(hasCondition(f.a,'mmrpg.ablaze'),false);
  assert.equal(hasCondition(f.b,'mmrpg.ablaze'),true);
  assert.equal(f.a.system.focus.value,45);
  await end(f);
  assert.equal(hasCondition(f.a,'mmrpg.ablaze'),true);assert.equal(hasCondition(f.b,'mmrpg.ablaze'),false);
});

test('v276: all 19 ordinary HUD statuses with stored null and prepared Infinity are eligible',()=>{
  const {a}=fixture('Swap Status');
  const expected=swapStatusCatalog().map(x=>x.status);
  for(const id of expected)v14Duration(condition(a,id));
  assert.deepEqual(choicesFor(a,'status').map(x=>x.status),expected);
  assert.deepEqual(excludedSwapStatuses(a),[]);
});

test('v276: prepared Infinity without persisted data does not imply a native timer',()=>{
  const {a}=fixture('Swap Status');
  const e=condition(a,'mmrpg.ablaze',{}, {duration:{value:Infinity,remaining:Infinity,expiry:null,expired:false}});
  const e2=condition(a,'mmrpg.poisoned',{}, {duration:{value:null,expiry:null}});
  assert.deepEqual(choicesFor(a,'status').map(x=>x.id),[e.id,e2.id]);
});

test('v276: native finite time or an expiry event remains blocked, including raw-source timing',()=>{
  const {a}=fixture('Swap Status');
  const blocked=[
    v14Duration(condition(a,'mmrpg.ablaze',{}, {duration:{value:2,units:'rounds'}})),
    v14Duration(condition(a,'mmrpg.bleeding',{}, {duration:{value:60,units:'seconds'}})),
    v14Duration(condition(a,'mmrpg.deafened',{}, {duration:{value:null,expiry:'endOfTurn'}})),
    v14Duration(condition(a,'mmrpg.prone',{}, {duration:{value:0,expiry:'endOfTurn'}})),
    condition(a,'mmrpg.poisoned',{}, {duration:{value:Infinity},_source:{duration:{value:1,units:'turns'}}})
  ];
  assert.deepEqual(choicesFor(a,'status'),[]);
  const excluded=excludedSwapStatuses(a);
  assert.equal(excluded.length,blocked.length);
  assert.ok(excluded.every(x=>x.reason==='Duração ou evento de expiração nativo não transferível'));
});

test('v276: native Infinity does not bypass expired, suppressed, linked or already-swapped status guards',()=>{
  const {a}=fixture('Swap Status');
  v14Duration(condition(a,'mmrpg.ablaze',{}, {duration:{expired:true}}));
  v14Duration(condition(a,'mmrpg.blinded',{}, {isSuppressed:true}));
  v14Duration(condition(a,'mmrpg.confused',{powerCondition:{concentrationEffectId:'linked'}}));
  v14Duration(condition(a,'mmrpg.ablaze',{[LOAN]:{kind:'status',role:'copy'}}));
  v14Duration(condition(a,'mmrpg.deafened',{}, {disabled:true}));
  v14Duration(condition(a,'mmrpg.jinx'));
  assert.deepEqual(choicesFor(a,'status'),[]);
});

test('v276: can swap indefinite Ablaze with a Reaction during the attacking combatant turn',async()=>{
  const f=fixture('Swap Status');nativeConditions(f.a);nativeConditions(f.b);game.user=f.gm;
  setPosition(f,1,1);
  const fire=await elementalAttack(f,'fire');
  assert.equal(choicesFor(f.a,'status')[0].id,fire.id);
  await request(f,swapChoice([fire],[],{resource:'reaction'}));await run(f);
  assert.equal(f.bank.reaction,1);assert.equal(f.bank.action,0);
  assert.equal(hasCondition(f.a,'mmrpg.ablaze'),false);assert.equal(hasCondition(f.b,'mmrpg.ablaze'),true);
  await removeSpecificCondition(f.b,'mmrpg.ablaze');await end(f);
  assert.equal(hasCondition(f.a,'mmrpg.ablaze'),false);assert.equal(hasCondition(f.b,'mmrpg.ablaze'),false);
});
