import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import './bootstrap-v234.mjs';
import {magicKind,MAGIC,JINX,LOSS,jinxActive,jinxLossPlan,jinxTurnState,windSpeed,windsRadius} from '../scripts/lot31-magic-rules.mjs';
import {requestLot31,resolveLot31,endLot31,syncJinxBadges} from '../scripts/native-priority-lot31.mjs';
import {weatherAt,WEATHER} from '../scripts/lot29-weather-rules.mjs';
import {actorMovementForAction} from '../scripts/combat/turn-tracker-core.mjs';
import {resolveConditionEdges} from '../scripts/condition-edge.mjs';
const S='multiverse-d616',REQ='nativeLot31Request',DONE='nativeLot31Resolved';let serial=0;
const coll=xs=>Object.assign(xs,{get(id){return this.find(x=>x.id===id)}});
function doc(o){return Object.assign(o,{flags:o.flags??{},getFlag(s,k){return this.flags[s]?.[k]},async setFlag(s,k,v){(this.flags[s]??={})[k]=structuredClone(v)},async unsetFlag(s,k){delete this.flags[s]?.[k]},async update(p){Object.assign(this,p)}})}
function actor(id){return {id,uuid:`Actor.${id}`,name:id,items:coll([]),effects:coll([]),statuses:new Set(),system:{attributes:{rank:{value:3}},abilities:{ego:{defense:13}},focus:{value:60,max:60},movement:{run:{value:8,active:true},flight:{value:20,active:true}},reach:1},testUserPermission:u=>u.id===id,async update(p){this.system.focus.value=p['system.focus.value']},async createEmbeddedDocuments(type,ds){assert.equal(type,'ActiveEffect');const out=ds.map(d=>doc({...structuredClone(d),id:`fx${++serial}`,parent:this}));this.effects.push(...out);return out},async deleteEmbeddedDocuments(type,ids){assert.equal(type,'ActiveEffect');this.effects=coll(this.effects.filter(e=>!ids.includes(e.id)))},async toggleStatusEffect(id,{active}){if(active)this.statuses.add(id);else this.statuses.delete(id)}}}
function add(a,name,set='Magic'){const i=doc({id:`i${++serial}`,name,type:'power',actor:a,img:'magic.svg',system:{powerSet:set,duration:'Concentration',action:'Standard',description:'Descrição',effect:'Efeito'}});a.items.push(i);return i;}
function setup(name='Jinx',extra={targetId:'b'}){const a=actor('a'),b=actor('b'),h=actor('h'),item=add(a,name),scene={id:'s',grid:{size:100,distance:5},regions:coll([]),async deleteEmbeddedDocuments(type,ids){assert.equal(type,'Region');this.regions=coll(this.regions.filter(x=>!ids.includes(x.id)))}};const token=(actor,x)=>doc({id:actor.id,actor,parent:scene,x,y:0,width:1,height:1}),source=token(a,0),target=token(b,300),ally=token(h,400);scene.tokens=coll([source,target,ally]);const cb={id:'ca',tokenId:'a',actor:a,token:source},combat=doc({id:'c',started:true,round:1,turn:0,combatant:cb,combatants:coll([cb])}),bank={action:0,reaction:0};const m=doc({id:`m${++serial}`,speaker:{scene:'s',token:'a',actor:'a'},author:{id:'a'},flags:{[S]:{[REQ]:{sceneId:'s',sourceId:'a',itemId:item.id,kind:magicKind(item),resource:'action',turn:'c:1:0:',...extra}}}});globalThis.game={user:{id:'gm',isGM:true},users:{activeGM:{id:'gm'}},scenes:coll([scene]),actors:coll([a,b,h]),combat,messages:coll([m]),multiverseD616:{turnTracker:{async trackItemUse(i,r,c){assert.equal(c.id,'ca');bank[r]++;return true},async refundAction(){bank.action--},async refundReaction(){bank.reaction--}}}};globalThis.canvas={scene};globalThis.ui={notifications:{warn(){}}};const concentrate=async()=>{await a.createEmbeddedDocuments('ActiveEffect',[{name:item.name,flags:{[S]:{concentrationPower:{transient:true,itemId:item.id}}}}]);return true};return {a,b,h,item,scene,source,target,ally,combat,bank,m,concentrate};}
const run=(f,o={})=>resolveLot31(f.m,{confirm:async()=>true,roll:async()=>({success:true,fantastic:false}),concentrate:f.concentrate,...o});
test('exact Magic power routing',()=>{const items=JSON.parse(readFileSync(new URL('./fixtures/catalog-v302/powers.json',import.meta.url))).items;assert.deepEqual(items.filter(magicKind).map(i=>i.name).sort(),['Images of Ikonn','Jinx','Winds of Watoomb']);});
test('Jinx marks target Trouble only while live source concentration and costs 5',async()=>{const f=setup();assert.equal(await run(f),true);assert.equal(f.a.system.focus.value,55);assert.equal(f.bank.action,1);assert.equal(jinxActive(f.b),true);assert.equal(jinxActive(f.h),false);assert.equal(f.b.effects[0].getFlag(S,JINX).targetActorUuid,f.b.uuid);assert.equal(resolveConditionEdges({actor:f.b,ability:'ego'}).sources.some(x=>x.source==='Jinx'),true);const fx=f.a.effects[0];await f.a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);assert.equal(jinxActive(f.b),false);await endLot31(fx);assert.equal(f.b.effects.length,0);});
test('Fantastic Jinx consumes exactly one Standard Action at next reset; loss survives curse ending',async()=>{const f=setup();await run(f,{roll:async()=>({success:true,fantastic:true})});const fx=f.a.effects[0];await f.a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);await endLot31(fx);const key='c:regular:1:1:b',loss=jinxLossPlan(f.b,key);assert.equal(loss.pending.length,1);assert.deepEqual(jinxTurnState({actionMax:2,actionUsed:0,reactionUsed:0,movementUsed:0},loss),{actionMax:2,actionUsed:1,reactionUsed:0,movementUsed:0});await loss.pending[0].setFlag(S,LOSS,{spentKey:key});assert.equal(jinxTurnState({actionMax:2,actionUsed:0},jinxLossPlan(f.b,key)).actionUsed,1);assert.equal(jinxTurnState({actionMax:2,actionUsed:0},jinxLossPlan(f.b,'next')).actionUsed,0);});
test('failure consumes action not Focus; refusal and wrong author consume nothing',async()=>{const f=setup();assert.equal(await run(f,{confirm:async()=>false}),false);assert.equal(f.bank.action,0);f.m.author={id:'intruder'};await assert.rejects(run(f),/autorizada/);f.m.author={id:'a'};await run(f,{roll:async()=>({success:false})});assert.equal(f.bank.action,1);assert.equal(f.a.system.focus.value,60);assert.equal(f.b.effects.length,0);});
test('Winds affects only approved enemies inside moving 10×Rank radius, without range or flight penalty',async()=>{const f=setup('Winds of Watoomb',{mode:'area',enemies:['b']});await run(f);assert.equal(f.a.system.focus.value,50);assert.equal(windsRadius(f.a),30);assert.equal(windSpeed(f.scene,f.target),.5);assert.equal(windSpeed(f.scene,f.ally),1);assert.equal(windSpeed(f.scene,f.source),1);assert.equal(weatherAt(f.scene,f.target).range,1);assert.equal(actorMovementForAction(f.b,'fly',f.target).maximum,10);f.target.x=3100;assert.equal(windSpeed(f.scene,f.target),1);f.source.x=200;assert.equal(windSpeed(f.scene,f.target),.5);f.a.effects[0].disabled=true;assert.equal(windSpeed(f.scene,f.target),1);});
test('Winds does not multiply overlapping climate penalties',async()=>{const f=setup('Winds of Watoomb',{mode:'area',enemies:['b']});await run(f);const i=add(f.h,'Control Weather 4','Weather Control');await f.h.createEmbeddedDocuments('ActiveEffect',[{flags:{[S]:{concentrationPower:{transient:true,itemId:i.id},[WEATHER]:{sceneId:'s',sourceId:'h',sourceActorUuid:f.h.uuid,itemId:i.id,diameter:25,level:4}}}}]);assert.equal(weatherAt(f.scene,f.target).speed,.25);});
test('Winds disperses exact enemy fog concentration on success and knocks caster prone on Fantastic',async()=>{const f=setup('Winds of Watoomb',{mode:'fog',regionId:'r'});const i=add(f.b,'Control Fog','Weather Control');await f.b.createEmbeddedDocuments('ActiveEffect',[{flags:{[S]:{concentrationPower:{transient:true,itemId:i.id}}}}]);f.scene.regions.push(doc({id:'r',name:'Fog',flags:{[S]:{nativeEnvironment:{kind:'fog',sourceTokenId:'b',sourceActorUuid:f.b.uuid,sourceItemId:i.id}}}}));await run(f,{roll:async()=>({success:true,fantastic:true})});assert.equal(f.b.effects.length,0);assert.equal(f.scene.regions.length,0);assert.equal(f.b.statuses.has('mmrpg.prone'),true);assert.equal(f.a.effects.length,0);});
test('Winds shield reaction requires live shield and leaves damage transfer manual',async()=>{const f=setup('Winds of Watoomb',{mode:'shield',resource:'reaction',enemies:['b']});await assert.rejects(run(f),/Shield/);const i=add(f.a,'Shield of the Seraphim');await f.a.createEmbeddedDocuments('ActiveEffect',[{flags:{[S]:{concentrationPower:{transient:true,itemId:i.id}}}}]);await run(f);assert.equal(f.bank.reaction,1);assert.equal(f.a.system.focus.value,50);assert.equal(f.a.effects.length,2);assert.match(f.m.content,/transfira apenas/);});
test('Ikonn detection uses a single approved Ego check without extra concentration',async()=>{const f=setup('Images of Ikonn',{});let checks=0;await run(f,{confirm:async()=>({tn:15}),roll:async(c,p,approval)=>{checks++;assert.equal(approval.tn,15);return {success:true}}});assert.equal(checks,1);assert.equal(f.a.system.focus.value,55);assert.equal(f.a.effects.length,0);});
test('player sends immutable selection and rules, no spend before approval',async()=>{const f=setup();game.user={id:'a',isGM:false};let m;globalThis.ChatMessage={create:async d=>{m=d}};assert.equal(await requestLot31(f.item,{select:async()=>({resource:'action',targetId:'b'})}),true);assert.equal(m.flags[S][REQ].targetId,'b');assert.match(m.content,/Descrição/);assert.match(m.content,/Efeito/);assert.equal(f.a.system.focus.value,60);});

test('v273: Jinx has a named, always-visible status on the cursed target only',async()=>{
 const f=setup();
 const entry=JSON.parse(readFileSync(new URL('../data/conditions.json',import.meta.url))).conditions.find(c=>c.id==='mmrpg.jinx');
 assert.equal(entry.name,'Jinx');
 assert.match(readFileSync(new URL('../'+entry.icon,import.meta.url),'utf8'),/<svg/);
 await run(f,{roll:async()=>({success:true,fantastic:true})});
 const marker=f.b.effects.find(e=>e.getFlag(S,JINX));
 const loss=f.b.effects.find(e=>e.getFlag(S,LOSS));
 assert.equal(marker.name,'Jinx');assert.deepEqual(marker.statuses,['mmrpg.jinx']);
 assert.equal(marker.showIcon,2);assert.equal(marker.img,'systems/multiverse-d616/'+entry.icon);
 assert.equal(marker.flags.core.statusId,'mmrpg.jinx');
 assert.equal(loss.statuses.length,0);assert.equal(loss.showIcon,0);
 assert.ok(!f.a.effects.some(e=>e.statuses?.includes('mmrpg.jinx')));
 const independent={id:'manual',statuses:['mmrpg.prone']};f.b.effects.push(independent);
 const fx=f.a.effects[0];await f.a.deleteEmbeddedDocuments('ActiveEffect',[fx.id]);await endLot31(fx);
 assert.equal(f.b.effects.find(e=>e.id===marker.id),undefined);
 assert.ok(f.b.effects.includes(independent));
 assert.ok(f.b.effects.includes(loss));
});
test('v273: active pre-upgrade Jinx gains a badge in place exactly once, only from active GM',async()=>{
 const f=setup();await run(f);
 const marker=f.b.effects.find(e=>e.getFlag(S,JINX));
 delete marker.statuses;marker.name='Jinx — Trouble';let writes=0;
 const update=marker.update.bind(marker);marker.update=async p=>{writes++;return update(p);};
 game.user={id:'other',isGM:true};await syncJinxBadges();assert.equal(writes,0);
 game.user={id:'gm',isGM:true};await syncJinxBadges();await syncJinxBadges();
 assert.equal(writes,1);assert.equal(marker.name,'Jinx');assert.deepEqual(marker.statuses,['mmrpg.jinx']);
 assert.equal(jinxActive(f.b),true);
 assert.equal(f.b.effects.length,1);
});
