import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {markShieldThrown,cancelShieldThrow,shieldUnavailable,canUseShieldBearerPower,
  shieldSuppressedEffectData,shieldReturnsNow,sweepThrownShields,recoverThrownShields}
  from '../scripts/secret-wars-rules.mjs';
import {concentrationPowerEffectData} from '../scripts/concentration.js';
import {shieldWallTargetModifier} from '../scripts/native-power-guarded-passives.mjs';
import {isHurledShieldExpired} from '../scripts/native-power-hurled-shield.mjs';
const S='multiverse-d616',STATUS='mmrpg.shield-thrown';
const list=x=>Object.assign(x,{get(id){return this.find(d=>d.id===id);}});
const powers=JSON.parse(readFileSync(new URL('./fixtures/catalog-v302/powers.json',import.meta.url),'utf8')).items;
function fixture(){
  let seq=0;
  const a={id:'a',uuid:'Actor.a',name:'Zima',effects:list([]),items:list([]),
    async createEmbeddedDocuments(type,data){
      assert.equal(type,'ActiveEffect');
      const made=data.map(d=>effect(d,this));this.effects.push(...made);return made;
    },
    async deleteEmbeddedDocuments(type,ids){assert.equal(type,'ActiveEffect');for(const id of ids){
      const i=this.effects.findIndex(e=>e.id===id);if(i!==-1)this.effects.splice(i,1);
    }}
  };
  const effect=(data,parent)=>({...structuredClone(data),id:'eff'+(++seq),parent,
    toObject(){const {parent,toObject,...rest}=this;return structuredClone(rest);}});
  function add(name,set='Shield Bearer'){
    const data=powers.find(p=>p.name===name&&p.system.powerSet===set);
    const item={...structuredClone(data),id:data._id,uuid:'Actor.a.Item.'+data._id,actor:a};
    a.items.push(item);return item;
  }
  function concentration(item){
    const e=effect(concentrationPowerEffectData(item,true),a);a.effects.push(e);return e;
  }
  const owner={id:'gm',isGM:true},player={id:'p',isGM:false};
  const ca={id:'ca',tokenId:'ta',actor:a},b={id:'b',uuid:'Actor.b',effects:[]},cb={id:'cb',tokenId:'tb',actor:b};
  const combat={id:'combat',started:true,round:1,turn:0,combatant:ca,combatants:list([ca,cb]),
    flags:{[S]:{}},getFlag(ns,key){return this.flags[ns]?.[key];}};
  const scene={id:'scene',tokens:list([{id:'ta',actor:a},{id:'tb',actor:b}])};
  globalThis.game={user:owner,users:{activeGM:owner},actors:list([a,b]),combat,combats:list([combat]),scenes:list([scene])};
  globalThis.CONFIG={statusEffects:[{id:STATUS,name:'Escudo Arremessado',img:'shield.svg'}]};
  globalThis.ui={notifications:{info(){},warn(){}}};
  function position(round,turn){combat.round=round;combat.turn=turn;combat.combatant=combat.combatants[turn];}
  return {a,b,ca,cb,combat,owner,player,scene,add,concentration,effect,position};
}

for(const name of ['Hurled Shield Bash','Hurled Shield Block','Hurled Shield Deflection','Rico-Shield']){
  test('v277: '+name+' creates one indefinite token status even without an attack hit',async()=>{
    const f=fixture(),i=f.add(name);
    const e=await markShieldThrown(f.a,i);
    assert.deepEqual(e.statuses,[STATUS]);assert.equal(e.showIcon,2);assert.equal(e.duration.value,null);
    assert.equal(e.flags[S].shieldThrown.combatantId,'ca');
    assert.equal(shieldUnavailable(f.a),true);
    assert.equal(canUseShieldBearerPower(f.a,f.add('Shield 1'),{notify:false}),false);
    await assert.rejects(markShieldThrown(f.a,i),/sem o escudo/);
    assert.equal(f.a.effects.length,1);
  });
}
test('v277: shield-specific Health DR is absent in preparation but concentration, other RD and templates survive',async()=>{
  const f=fixture(),item=f.add('Shield 3'),fx=f.concentration(item),wall=f.concentration(f.add('Shield Wall'));
  const independent=f.effect({statuses:[],system:{changes:[{key:'system.healthDamageReduction',value:2,type:'upgrade'}]}},f.a);
  f.a.effects.push(independent);
  const before=fx.toObject(),originalItem=structuredClone(item.effects);
  assert.equal(before.system.changes[0].value,3);
  assert.equal(shieldWallTargetModifier(f.a,{attack:true,targeted:true})?.sign,-1);
  await markShieldThrown(f.a,f.add('Hurled Shield Bash'));
  const stripped=shieldSuppressedEffectData(f.a,fx);
  assert.deepEqual(stripped.system.changes,[]);assert.deepEqual(stripped.statuses,before.statuses);
  assert.deepEqual(stripped.flags,before.flags);assert.deepEqual(fx.toObject(),before);
  assert.deepEqual(item.effects,originalItem);
  assert.equal(shieldSuppressedEffectData(f.a,independent),null);
  assert.equal(shieldWallTargetModifier(f.a,{attack:true,targeted:true}),null);
  assert.ok(f.a.effects.includes(wall));assert.ok(f.a.effects.includes(fx));
  f.position(1,1);await sweepThrownShields(f.combat);assert.equal(shieldUnavailable(f.a),true);
  f.position(2,0);await sweepThrownShields(f.combat);
  assert.equal(shieldUnavailable(f.a),false);
  assert.equal(shieldSuppressedEffectData(f.a,fx),null);
  assert.equal(shieldWallTargetModifier(f.a,{attack:true,targeted:true})?.sign,-1);
});
test('v277: manually ending concentration while shield is out does not resurrect it',async()=>{
  const f=fixture(),fx=f.concentration(f.add('Shield 2'));
  await markShieldThrown(f.a,f.add('Hurled Shield Bash'));
  await f.a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);
  f.position(2,0);await sweepThrownShields(f.combat);
  assert.equal(f.a.effects.length,0);
});
test('v277: a thrown shield from a reaction returns on its own next turn, not the attacking turn',async()=>{
  const f=fixture();f.position(1,1);
  const i=f.add('Hurled Shield Block');
  const e=await markShieldThrown(f.a,i,{sourceTokenId:'ta'});
  assert.equal(shieldReturnsNow(e.flags[S].shieldThrown,f.combat),false);
  await sweepThrownShields(f.combat);assert.equal(shieldUnavailable(f.a),true);
  f.position(2,0);game.user=f.player;await sweepThrownShields(f.combat);assert.equal(shieldUnavailable(f.a),true);
  game.user=f.owner;await sweepThrownShields(f.combat);assert.equal(shieldUnavailable(f.a),false);
  await sweepThrownShields(f.combat);assert.equal(f.a.effects.length,0);
});
test('v277: bonus-round transition with the same numeric round and turn returns the shield and expires pending block',async()=>{
  const f=fixture();f.combat.flags[S].bonusRound={active:true};
  const e=await markShieldThrown(f.a,f.add('Hurled Shield Block'));
  const block={combatId:'combat',sourceCombatantId:'ca',round:1,turn:0,thrownInBonusRound:true};
  await sweepThrownShields(f.combat);assert.equal(shieldUnavailable(f.a),true);
  assert.equal(isHurledShieldExpired(block,f.combat),false);
  delete f.combat.flags[S].bonusRound;
  assert.equal(shieldReturnsNow(e.flags[S].shieldThrown,f.combat),true);
  assert.equal(isHurledShieldExpired(block,f.combat),true);
  await sweepThrownShields(f.combat);assert.equal(shieldUnavailable(f.a),false);
});
test('v277: combat end and removing caster from initiative release the marker; missing combat recovered at ready',async()=>{
  const f=fixture(),p=f.add('Rico-Shield');
  await markShieldThrown(f.a,p);await sweepThrownShields(f.combat,{removedCombatant:f.ca});
  assert.equal(shieldUnavailable(f.a),false);
  await markShieldThrown(f.a,p);await sweepThrownShields(f.combat,{ended:true});
  assert.equal(shieldUnavailable(f.a),false);
  await markShieldThrown(f.a,p);game.combats=list([]);game.combat=null;
  await recoverThrownShields();assert.equal(shieldUnavailable(f.a),false);
});
test('v277: older marker with recorded disabled template restores only the recorded Shield effects',async()=>{
  const f=fixture(),shield=f.add('Shield 1'),other=f.add('Shield 2');
  const recorded=shield.effects[0],untouched=other.effects[0];recorded.id=recorded._id;untouched.id=untouched._id;
  recorded.disabled=true;untouched.disabled=true;
  shield.updateEmbeddedDocuments=async(type,updates)=>{for(const patch of updates)if(patch._id===recorded.id)recorded.disabled=patch.disabled;};
  const e=await markShieldThrown(f.a,f.add('Hurled Shield Bash'));
  e.flags[S].shieldThrown.disabledEffects=[{itemId:shield.id,effectId:recorded.id}];
  f.position(2,0);await sweepThrownShields(f.combat);
  assert.equal(recorded.disabled,false);assert.equal(untouched.disabled,true);
});
test('v277: out of combat or same name in another set never locks Shield Bearer',async()=>{
  const f=fixture(),i=f.add('Hurled Shield Bash');
  assert.equal(await markShieldThrown(f.a,{...i,system:{...i.system,powerSet:'Magic'}}),null);
  f.combat.started=false;assert.equal(await markShieldThrown(f.a,i),null);
  assert.equal(f.a.effects.length,0);
});
test('v277: rollback removes only its own marker, not an active concentration or another effect',async()=>{
  const f=fixture(),fx=f.concentration(f.add('Shield 1'));
  const e=await markShieldThrown(f.a,f.add('Hurled Shield Bash'));await cancelShieldThrow(f.a,e);
  assert.deepEqual(f.a.effects.map(x=>x.id),[fx.id]);
});
test('v277: engine routes the shared availability check before special dispatch and suppresses effects in preparation',()=>{
  const source=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
  assert.ok(source.indexOf('if (!canUseShieldBearerPower(this.actor, this)) return false;')<source.indexOf('if(nativeGuardReactionRule(this)'));
  assert.ok(source.indexOf('if (!canUseShieldBearerPower(this.actor, this)) return false;')<source.indexOf('if(nativeSupportRule(this))'));
  assert.match(source,/shieldSuppressedEffectData\(this,effect\)\?\?dampenedTransferData/);
  assert.match(source,/prepareShieldThrowText\(this\)/);
});
