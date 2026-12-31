import test from 'node:test';
import assert from 'node:assert/strict';
import {selectPowerControl} from '../scripts/native-power-control.mjs';
import {chooseEnvironmentSelection,validateEnvironmentalSelection} from '../scripts/native-priority-lot6.mjs';
import {attachPower,editAttachedPower,getAttachedPowers} from '../scripts/item-attached-powers.mjs';
import {waitD616Dialog} from '../scripts/dialog-v14.mjs';
const S='multiverse-d616';
const actor={id:'a',uuid:'Actor.a',system:{rank:3},items:new Map(),effects:[]};
const another={id:'b',uuid:'Actor.b',items:new Map(),effects:[]};
const power={id:'p',type:'power',name:'Flight 1',system:{powerSet:'Basic'}};
another.items.set(power.id,power);
const scene={id:'s',grid:{size:100},width:2000,height:2000,tokens:new Map(),regions:new Map()};
const a={id:'ta',x:0,y:0,width:1,height:1,parent:scene,actor};
const b={id:'tb',name:'Target',x:100,y:0,width:1,height:1,parent:scene,actor:another};
scene.tokens.set(a.id,a);scene.tokens.set(b.id,b);
scene.regions.set('fog1',{id:'fog1',name:'Névoa',flags:{[S]:{nativeEnvironment:{kind:'fog',center:{x:50,y:50},radius:1}}}});
globalThis.canvas={scene,tokens:{controlled:[]}};
globalThis.game={user:{isGM:true,targets:new Set([{document:b}])}};
let actions=[],calls=[],uid=0;
globalThis.foundry={utils:{randomID:()=>`p${++uid}`,deepClone:structuredClone},applications:{api:{DialogV2:{wait:async config=>{
 calls.push(config.window?.title);
 const action=actions.shift();
 assert.ok(action,'Unexpected extra dialog '+config.window?.title);
 if(action==='close')return null;
 const btn=config.buttons.find(b=>b.action===action);assert.ok(btn);
 const result=await btn.callback?.({}, {form:{querySelector:s=>({value:s.includes('target')?'tb':'p'})}});
 // Foundry's wait substitutes the action for a null callback result.
 return result??action;
}}}}};
const mk=(name,powerSet)=>({id:name,type:'power',name,actor,system:{powerSet}});
const copy=mk('Copy Power','Power Control'),fog=mk('Control Fog','Weather Control'),silence=mk('Silence Area','Illusion');
const sequence=(...a)=>{actions=a;calls=[]};
test('Q12: Power Control cancels first dialog without looking up invalid target',async()=>{
 sequence('cancel');assert.equal(await selectPowerControl(copy),null);assert.equal(calls.length,1);
 sequence('close');assert.equal(await selectPowerControl(copy),null);
});
test('Q13: Power Control cancels second selection; positive path selects correct power',async()=>{
 sequence('confirm','cancel');assert.equal(await selectPowerControl(copy),null);assert.equal(calls.length,2);
 sequence('confirm','confirm');const selected=await selectPowerControl(copy);assert.equal(selected.targetItemId,'p');assert.equal(selected.targetTokenId,'tb');
});
test('Q14: Control Fog first cancel cannot open disperse selector',async()=>{
 sequence('cancel');assert.equal(await chooseEnvironmentSelection(fog),null);assert.equal(calls.length,1);
});
test('Q15: Control Fog second cancel returns null; explicit disperse remains valid',async()=>{
 sequence('disperse','cancel');assert.equal(await chooseEnvironmentSelection(fog),null);assert.equal(calls.length,2);
 sequence('disperse','r0');const sel=await chooseEnvironmentSelection(fog);assert.equal(sel.regionId,'fog1');assert.equal(validateEnvironmentalSelection(fog,sel,scene,a).ok,true);
});
test('Q16: Silence Area cancel and close do not invoke canvas circle drawing',async()=>{
 // canvas.app intentionally absent: entering drawing would throw.
 sequence('cancel');assert.equal(await chooseEnvironmentSelection(silence),null);
 sequence('close');assert.equal(await chooseEnvironmentSelection(silence),null);
});
test('Q17: attached power cancel and close never persist or change the item, cleanup is guaranteed',async()=>{
 let writes=0;const registered=new Set();
 globalThis.document={addEventListener(_n,fn){registered.add(fn)},removeEventListener(_n,fn){registered.delete(fn)}};
 const weapon={id:'weapon',type:'weapon',actor,system:{equipped:true},isOwner:true,name:'Weapon',flags:{[S]:{}},async update(patch){writes++;this.flags[S].attachedPowers=patch[`flags.${S}.attachedPowers`];return this;}};
 const source={type:'power',name:'Elemental Blast',img:'icons/ice.svg',uuid:'Power.example',toObject(){return {type:'power',name:this.name,img:this.img,system:{isElemental:true,element:'ice',cost:'5 Focus'},effects:[]}}};
 const entry=(await attachPower(weapon,source)).entry;writes=0;const before=structuredClone(getAttachedPowers(weapon));
 sequence('cancel');assert.equal(await editAttachedPower(weapon,entry.id),null);assert.equal(writes,0);assert.equal(registered.size,0);
 sequence('close');assert.equal(await editAttachedPower(weapon,entry.id),null);assert.equal(writes,0);assert.equal(registered.size,0);
 assert.deepEqual(getAttachedPowers(weapon),before);
});
test('dialog adapter preserves explicit false, zero, async cancellation and original native config',async()=>{
 for(const value of [false,0,null,undefined,2]){
  sequence('option');const result=await waitD616Dialog({window:{title:'native'},buttons:[{action:'option',callback:async()=>value}]});
  assert.equal(result,value??null);assert.deepEqual(calls,['native']);
 }
});
