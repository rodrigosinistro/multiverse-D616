import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareD616Movement} from '../scripts/movement-calculator.mjs';
import {lot38MovementGrants} from '../scripts/native-priority-lot38.mjs';
import {actorMovementForAction} from '../scripts/combat/turn-tracker-core.mjs';

const S='multiverse-d616';
const catalog=JSON.parse(readFileSync(new URL('./fixtures/catalog-v302/powers.json',import.meta.url))).items;
const power=name=>structuredClone(catalog.find(p=>p.name===name));
const names=['Webgliding','Webslinging','Levitation'];
const modes=['glide','swingline','levitation'];
const actions=['glide','swing','levitate'];
const defaultMovement=()=>Object.fromEntries(['run','climb','swim','jump','flight',...modes].map((key,i)=>
 [key,{active:i<4,value:5,noncom:5,noncomFactor:1,calc:''}]));
const make=({items=[],effects=[],size='average',agl=0,rank=3,configure=()=>{}}={})=>{
 const raw={size,reach:1,abilities:{agl:{value:agl}},attributes:{rank:{value:rank}},movement:defaultMovement()};
 configure(raw);
 const a={type:'character',items:[],effects,_source:{system:structuredClone(raw)},system:structuredClone(raw)};
 a.items=items.map((i,n)=>({...i,id:i.id??i._id??String(n),actor:a}));
 const reprepare=()=>{
  a.system=structuredClone(a._source.system);
  prepareD616Movement(a.system,a);
  return a;
 };
 reprepare();
 return {a,reprepare};
};
const speeds=a=>modes.map(m=>a.system.movement[m].value);
const available=a=>modes.map(m=>a.system.movement[m].active);
const maximum=a=>actions.map(action=>actorMovementForAction(a,action).maximum);

test('all 3 canonical entries have Permanent duration and no own effects',()=>{
 assert.equal(catalog.length,400);
 for(const name of names){const p=power(name);assert.equal(p.effects.length,0);assert.match(p.system.duration,/^permanent(e)?$/i);}
 assert.equal(power('Levitation').system.action,'Standard');
});
test('no powers: unchanged defaults and unavailable modes',()=>{
 const {a}=make();
 assert.deepEqual(available(a),[false,false,false]);
 assert.deepEqual(maximum(a),[0,0,0]);
 assert.deepEqual(lot38MovementGrants(a),{});
});
for(const [i,name] of names.entries()){
 test(name+' grants only its own mode, in combat and out of combat',()=>{
  const {a}=make({items:[power(name)]});
  const expected=[0,0,0];expected[i]=[10,15,5][i];
  assert.deepEqual(maximum(a),expected);
  assert.equal(a.system.movement[modes[i]].noncom,expected[i]);
  assert.equal(a.system.movement.run.value,5);
  assert.equal(a.system.movement.flight.active,false);
  assert.deepEqual(modes.filter(m=>a.system.movement[m].active),[modes[i]]);
 });
}
test('all three combine independently; agility applied exactly once',()=>{
 const {a}=make({items:names.map(power),agl:5});
 assert.deepEqual(speeds(a),[12,18,6]);
 assert.deepEqual(maximum(a),[12,18,6]);
 assert.equal(a.system.movement.run.value,6);
});
test('uses normal Run, not Speed Run or its noncombat multiplier',()=>{
 const {a}=make({items:[...names.map(power),power('Speed Run 1')],agl:5,
  configure:s=>{s.movement.run.calc='rank';s.movement.run.noncomFactor=3;}});
 assert.equal(a.system.movement.run.value,18);
 assert.equal(a.system.movement.run.noncom,54);
 assert.deepEqual(speeds(a),[12,18,6]);
 assert.deepEqual(modes.map(m=>a.system.movement[m].noncom),[12,18,6]);
});
for(const [size,expected] of [['small',[8,12,4]],['big',[12,18,6]],['huge',[50,75,25]],['tiny',[0,0,0]]]){
 test('size '+size+' applies once with no placeholder speed floor',()=>{
  const {a}=make({items:names.map(power),size});assert.deepEqual(speeds(a),expected);
 });
}
test('existing saved Run bonus counted once',()=>{
 const {a}=make({items:names.map(power),agl:5,configure:s=>s.movement.run.value=6});
 assert.deepEqual(speeds(a),[12,18,6]);
});
test('duplicate powers do not stack; NPC and repeated preparation',()=>{
 const {a,reprepare}=make({items:[...names.map(power),power('Webgliding')]});
 a.type='npc';
 const before=JSON.stringify(a._source);
 reprepare();reprepare();
 assert.deepEqual(speeds(a),[10,15,5]);
 assert.equal(JSON.stringify(a._source),before);
 assert.deepEqual(a.items.map(i=>i.effects),[[],[],[],[]]);
});
test('old copies without source IDs work; names in different set or item type do not',()=>{
 const genuine=power('Webgliding');delete genuine._id;delete genuine.flags;
 const wrongSet=power('Webslinging');wrongSet.system.powerSet='Custom';
 const wrongType=power('Levitation');wrongType.type='trait';
 const {a}=make({items:[genuine,wrongSet,wrongType,power('Group Levitation')]});
 assert.deepEqual(available(a),[true,false,false]);
});
test('removing a power withdraws only its own capability and never edits stored movement',()=>{
 const {a,reprepare}=make({items:names.map(power)});
 a.items=a.items.filter(i=>i.name!=='Webslinging');reprepare();
 assert.deepEqual(maximum(a),[10,0,5]);
 assert.deepEqual(a._source.system.movement,defaultMovement());
});
test('Power Control suppression ends when the existing marker is removed',()=>{
 const p=power('Webgliding'),q=power('Webslinging');
 const {a,reprepare}=make({items:[p,q],effects:[{flags:{[S]:{nativeSuppressedPowers:{itemIds:[p._id]}}}}]});
 assert.deepEqual(maximum(a),[0,15,0]);
 a.effects=[];reprepare();assert.deepEqual(maximum(a),[10,15,0]);
});
test('disrupted electronics uses the existing combat duration',()=>{
 const p=power('Levitation');const old=globalThis.game;
 try{
  globalThis.game={combat:{started:true,id:'combat',round:1,turn:0}};
  const {a,reprepare}=make({items:[p],effects:[{flags:{[S]:{nativeDisruptedElectronics:{itemIds:[p._id],combatId:'combat',expiresRound:1,expiresTurn:0}}}}]});
  assert.deepEqual(maximum(a),[0,0,0]);
  game.combat.turn=1;reprepare();assert.deepEqual(maximum(a),[0,0,5]);
 }finally{globalThis.game=old;}
});
test('expired copied power and original loaned item are not granted',()=>{
 const p=power('Levitation'),q=power('Webslinging');
 p.flags={[S]:{nativeCopiedPower:{sourceEffectId:'gone'}}};
 q.flags={[S]:{nativeLot32Loan:{role:'original'}}};
 assert.deepEqual(available(make({items:[p,q]}).a),[false,false,false]);
});
test('Mists of Munnopor still blocks both web modes, but not Levitation',()=>{
 const {a,reprepare}=make({items:names.map(power),effects:[{flags:{[S]:{nativeMunnoporRegionId:'fog'}}}]});
 assert.deepEqual(maximum(a),[0,0,5]);
 assert.deepEqual(available(a),[false,false,true]);
 a.effects=[];reprepare();assert.deepEqual(maximum(a),[10,15,5]);
});
test('existing Body Sheet effect remains an independent source of Glide',()=>{
 const {a,reprepare}=make({items:[power('Webgliding')],configure:s=>{
  s.movement.glide.active=true;s.movement.glide.calc='run-double';
 }});
 assert.equal(a.system.movement.glide.value,10);
 a.items=[];reprepare();
 assert.equal(a.system.movement.glide.active,true);
 assert.equal(a.system.movement.glide.value,10);
});
test('preserve higher active custom movement and never override a customized power AE',()=>{
 const p=power('Webgliding');
 p.effects=[{disabled:true,transfer:true,system:{changes:[{key:'system.movement.glide.active',value:true}]}}];
 const {a,reprepare}=make({items:[p,power('Levitation')],configure:s=>{
  s.movement.levitation.active=true;s.movement.levitation.value=20;
 }});
 assert.deepEqual(maximum(a),[0,0,20]);
 p.effects=[];a.items[0].effects=[];reprepare();
 assert.deepEqual(maximum(a),[10,0,20]);
});
test('attached power snapshots grant only while eligible under existing equipment rules',()=>{
 const shield={id:'gear',type:'weapon',system:{equipped:true},flags:{[S]:{attachedPowers:names.map((name,i)=>({id:String(i),data:power(name)}))}}};
 const {a,reprepare}=make({items:[shield]});
 assert.deepEqual(maximum(a),[10,15,5]);
 a.items[0].system.equipped=false;reprepare();assert.deepEqual(maximum(a),[0,0,0]);
 a.items[0].system.equipped=true;reprepare();assert.deepEqual(maximum(a),[10,15,5]);
 a.items[0].flags[S].nativeLot32Loan={role:'original'};reprepare();assert.deepEqual(maximum(a),[0,0,0]);
});
test('only source with Permanent duration grants automatic availability',()=>{
 const p=power('Webgliding');p.system.duration='Concentration';
 assert.equal(make({items:[p]}).a.system.movement.glide.active,false);
});
