import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SLIDER,DISRUPTED,BOOST,DAMPEN,sliderState,dampenedPower,boostedPower,dampenFactor,dampenedAttackMultiplier,powerDisrupted,copiedPowerUsable} from '../scripts/power-control-rules.mjs';
import {objectChoices,objectWithinReach,resizeTilePatch,rebootWindow,simulationCost,simulationPricing,simulationCostPreview,makeSliderState,validateLot17,resolveLot17,syncLot17,simulationTurn,droppedSimulationId,processSimulationReply,requestLot17} from '../scripts/native-priority-lot17.mjs';
import {syncPowerControl} from '../scripts/native-power-control.mjs';
const S='multiverse-d616',R='nativeLot17Request',D='nativeLot17Resolved';
const catalog=JSON.parse(readFileSync(new URL('./fixtures/catalog-v302/powers.json',import.meta.url))).items;
const coll=(xs=[])=>Object.assign(xs,{get(id){return this.find(x=>x.id===id)}});let next=0;
function actor(id,rank=5){const a={id,uuid:`Actor.${id}`,name:id,items:coll(),effects:coll(),statuses:new Set(),flags:{[S]:{}},system:{attributes:{rank:{value:rank}},focus:{value:60},reach:1},testUserPermission:()=>true,
 async update(data){this.system.focus.value=data['system.focus.value'];},async setFlag(s,k,v){this.flags[s][k]=v;},async unsetFlag(s,k){delete this.flags[s][k];},async toggleStatusEffect(id,{active}){if(active)this.statuses.add(id);else this.statuses.delete(id);},
 async createEmbeddedDocuments(type,docs){const c=type==='Item'?this.items:this.effects;return docs.map(raw=>{const d={...structuredClone(raw),id:`e${++next}`,parent:this,actor:type==='Item'?this:undefined,async setFlag(s,k,v){this.flags[s][k]=v;}};c.push(d);return d;});},async deleteEmbeddedDocuments(type,ids){const c=type==='Item'?this.items:this.effects;for(const id of ids){const n=c.findIndex(x=>x.id===id);if(n>=0)c.splice(n,1);}}};return a;}
function p(name,a){const data=structuredClone(catalog.find(i=>i.name===name));const i={...data,id:data._id,actor:a};if(a)a.items.push(i);return i;}
function setup(name){const a=actor('a'),b=actor('b'),item=p(name,a),targetPower=p('Elemental Blast',b),other=p('Mighty 1',b),scene={id:'s',grid:{size:100}};const source={id:'a',actor:a,x:0,y:0,width:1,height:1},target={id:'b',actor:b,x:100,y:0,width:1,height:1,name:'target'};const tile={id:'tile',x:150,y:0,width:100,height:50,flags:{[S]:{}},async update(patch){Object.assign(this,patch);this.flags[S].nativeResizeObjectSize=patch[`flags.${S}.nativeResizeObjectSize`];}};scene.tokens=coll([source,target]);scene.tiles=coll([tile]);const user={id:'gm',isGM:true};let actions=0;const combat={id:'c',started:true,round:2,turn:0,turns:[{tokenId:'a'},{tokenId:'b'}],combatants:coll([{id:'ca',actor:a},{id:'cb',actor:b}])};globalThis.game={user,users:{activeGM:user},actors:coll([a,b]),scenes:coll([scene]),combat,time:{worldTime:1000},packs:{get:()=>({getDocuments:async()=>catalog.map(x=>({...x,id:x._id}))})},multiverseD616:{automationEnabled:()=>true,turnTracker:{async trackItemUse(i,r){assert.equal(r,'action');actions++;return true;},async refundAction(){actions--;}}}};
const sel={sceneId:'s',sourceId:'a',itemId:item.id};const msg={id:`m${++next}`,author:user,speaker:{scene:'s',token:'a',actor:'a'},flags:{[S]:{[R]:sel}},getFlag(s,k){return this.flags[s][k]},async setFlag(s,k,v){this.flags[s][k]=v;}};return {a,b,item,targetPower,other,scene,source,target,tile,combat,sel,msg,actions:()=>actions};}
const silent={post:async()=>{}};
test('Slider scales other powers, opposite external state neutralizes, same direction does not stack',()=>{const e=setup('Power Slider'),blast=p('Elemental Blast',e.a);e.a.flags[S][SLIDER]=makeSliderState(e.item,1);assert.equal(sliderState(e.a),1);assert.equal(boostedPower(blast),true);assert.equal(dampenFactor(blast),2);assert.equal(dampenedAttackMultiplier(blast,3),4);assert.equal(boostedPower(e.item),false);e.a.effects.push({flags:{[S]:{[BOOST]:{allPowers:true}}}});assert.equal(dampenFactor(blast),2);e.a.effects.pop();e.a.effects.push({flags:{[S]:{[DAMPEN]:{targetItemId:blast.id}}}});assert.equal(dampenFactor(blast),1);assert.equal(dampenedAttackMultiplier(blast,3),3);e.a.effects.pop();e.a.flags[S][SLIDER]=makeSliderState(e.item,-1);assert.equal(dampenedPower(blast),true);assert.equal(dampenedAttackMultiplier(blast,3),2);});
test('Slider GM request is free, cancels cleanly and expires after combat or a day',async()=>{const e=setup('Power Slider');Object.assign(e.sel,{kind:'slider',state:1});assert.equal(await resolveLot17(e.msg,{...silent,confirm:async()=>false}),false);assert.equal(sliderState(e.a),0);assert.equal(await resolveLot17(e.msg,silent),true);assert.equal(await resolveLot17(e.msg,silent),false);assert.equal(e.actions(),0);assert.equal(e.a.system.focus.value,60);e.combat.started=false;await syncLot17();assert.equal(sliderState(e.a),0);e.a.flags[S][SLIDER]=makeSliderState(e.item,-1,null,1000);assert.equal(sliderState(e.a,null,87399),-1);assert.equal(sliderState(e.a,null,87400),0);});
test('Resize Object respects Rank, Grow/Shrink level, Reach and keeps center/aspect',()=>{const e=setup('Resize Object');p('Grow 2',e.a);p('Shrink 2',e.a);assert.deepEqual(objectChoices(e.a,'average'),['big','huge','gigantic','little','tiny']);assert.equal(objectWithinReach(e.source,e.tile,e.scene),true);e.tile.x=201;assert.equal(objectWithinReach(e.source,e.tile,e.scene),false);e.tile.x=150;assert.deepEqual(resizeTilePatch(e.tile,'average','big'),{width:200,height:100,x:100,y:-25,[`flags.${S}.nativeResizeObjectSize`]:'big'});e.a.system.attributes.rank.value=2;assert.deepEqual(objectChoices(e.a,'average'),[]);});
test('Resize GM confirms once, charges Action/Focus, rejects stale categories, cancellation is free',async()=>{const e=setup('Resize Object');p('Grow 2',e.a);Object.assign(e.sel,{kind:'resize',tileId:'tile',from:'average',to:'huge'});assert.equal(await resolveLot17(e.msg,{...silent,confirm:async()=>false}),false);assert.equal(e.actions(),0);assert.equal(e.a.system.focus.value,60);assert.equal(await resolveLot17(e.msg,silent),true);assert.equal(e.tile.width,300);assert.equal(e.tile.height,150);assert.equal(e.a.system.focus.value,50);assert.equal(e.actions(),1);assert.equal(await resolveLot17(e.msg,silent),false);assert.throws(()=>validateLot17(e.item,e.sel,e.scene,e.source,e.combat),/inválido/);});
test('Disrupt Electronics blocks only the selected power, expires after target turn, costs once',async()=>{const e=setup('Disrupt Electronics');Object.assign(e.sel,{kind:'disrupt',targetId:'b',powerIds:[e.targetPower.id],combatId:'c',round:2,turn:0});assert.equal(await resolveLot17(e.msg,silent),true);assert.equal(e.a.system.focus.value,55);assert.equal(e.actions(),1);assert.equal(powerDisrupted(e.targetPower),true);assert.equal(powerDisrupted(e.other),false);e.combat.turn=1;assert.equal(powerDisrupted(e.targetPower),true);e.combat.round=3;e.combat.turn=0;assert.equal(powerDisrupted(e.targetPower),false);await syncLot17();assert.equal(e.b.effects.length,0);assert.deepEqual(rebootWindow({...e.combat,turn:1},e.source),{combatId:'c',expiresRound:4,expiresTurn:0});});
test('Power Cosmic/Powerful Hex passive selection checks Rank, excludes duplicates and uses numbered cost including missing numbered data',()=>{const a=actor('x',3);assert.equal(simulationCost(a,p('Mighty 3')),15);assert.equal(simulationCost(a,p('Brilliance 3')),15);assert.equal(simulationCost(a,p('Mighty 4')),null);assert.equal(simulationCost(a,p('Elemental Blast')),5);p('Mighty 3',a);assert.equal(simulationCost(a,p('Mighty 3')),null);});
test('Power Cosmic creates one temporary passive copy with correct cost and clears it on concentration end',async()=>{const e=setup('Power Cosmic');const power=p('Mighty 3');Object.assign(e.sel,{kind:'simulate',powerId:power.id});assert.equal(await resolveLot17(e.msg,silent),true);assert.equal(e.actions(),1);assert.equal(e.a.system.focus.value,45);const copied=e.a.items.find(x=>x.name==='Mighty 3');assert.ok(copied);assert.equal(copiedPowerUsable(copied),true);assert.equal(e.a.items.length,2);const conc=e.a.effects.find(x=>x.flags?.[S]?.concentrationPower);assert.ok(conc);await e.a.deleteEmbeddedDocuments('ActiveEffect',[conc.id]);await syncPowerControl();assert.equal(e.a.items.some(x=>x.name==='Mighty 3'),false);});
test('Powerful Hex same passive simulation cost, no charge when unavailable',async()=>{const e=setup('Powerful Hex');Object.assign(e.sel,{kind:'simulate',powerId:p('Brilliance 3').id});e.a.system.focus.value=10;await assert.rejects(()=>resolveLot17(e.msg,silent),/Focus insuficiente/);assert.equal(e.actions(),0);assert.equal(e.a.items.length,1);e.a.system.focus.value=30;assert.equal(await resolveLot17(e.msg,silent),true);assert.equal(e.a.system.focus.value,15);assert.ok(e.a.items.some(x=>x.name==='Brilliance 3'));});

test('Resize Object places solid Tile without existing object; validates point, Reach and size before charging',async()=>{
 const e=setup('Resize Object');p('Grow 2',e.a);e.scene.tiles=coll();e.msg.author.color='#123abc';
 e.scene.dimensions={sceneRect:{contains:(x,y)=>x>=0&&x<1000&&y>=0&&y<1000}};
 e.scene.createEmbeddedDocuments=async(type,docs)=>{assert.equal(type,'Tile');e.scene.tiles.push(...docs);return docs;};
 Object.assign(e.sel,{kind:'resize',point:{x:500,y:50},from:'average',to:'huge'});
 await assert.rejects(()=>resolveLot17(e.msg,silent),/Reach/);assert.equal(e.a.system.focus.value,60);assert.equal(e.actions(),0);
 e.sel.point={x:150,y:50};e.sel.to='gargantuan';await assert.rejects(()=>resolveLot17(e.msg,silent),/Tamanho inválido/);e.sel.to='huge';
 assert.equal(await resolveLot17(e.msg,{...silent,confirm:async()=>false}),false);assert.equal(e.scene.tiles.length,0);
 assert.equal(await resolveLot17(e.msg,silent),true);assert.equal(e.scene.tiles.length,1);const t=e.scene.tiles[0];
 assert.deepEqual([t.x,t.y,t.width,t.height],[0,-100,300,300]);assert.equal(t.texture.tint,'#123abc');assert.equal(t.alpha,1);assert.equal(t.texture.src,'systems/multiverse-d616/ui/resize-object-solid.png');assert.equal(e.a.system.focus.value,50);assert.equal(e.actions(),1);assert.equal(await resolveLot17(e.msg,silent),false);
});
test('Power Cosmic at Rank 3 requires explicit GM exception, still validates Rank of simulated power',async()=>{
 const e=setup('Power Cosmic');e.a.system.attributes.rank.value=3;Object.assign(e.sel,{kind:'simulate',powerId:p('Mighty 4').id});
 await assert.rejects(()=>resolveLot17(e.msg,silent),/Poder simulado indisponível/);e.sel.powerId=p('Mighty 3').id;
 await assert.rejects(()=>resolveLot17(e.msg,silent),/exceção requer confirmação/);
 assert.equal(await resolveLot17(e.msg,{...silent,confirm:async({ctx})=>{assert.equal(ctx.rankOverride,true);assert.equal(ctx.requiredRank,5);return false;}}),false);assert.equal(e.actions(),0);assert.equal(e.a.system.focus.value,60);
 assert.equal(await resolveLot17(e.msg,{...silent,confirm:async({ctx})=>ctx.rankOverride}),true);assert.equal(e.a.system.focus.value,45);assert.ok(e.a.items.find(i=>i.name==='Mighty 3'));
});


const OFFER='nativeLot17SimulationOffer', REPLY='nativeLot17SimulationReply', OFFER_ID='nativeLot17SimulationOfferId';
function setupProposal(name='Powerful Hex',chosen='Mighty 3'){
 const e=setup(name),player={id:'player',isGM:false},other={id:'other',isGM:false},master=game.user;
 const power=p(chosen);const pack=game.packs.get();pack.getDocument=async id=>id===power.id?power:null;game.packs.get=()=>pack;
 game.users=Object.assign(coll([player,other,master]),{activeGM:master});
 Object.assign(e.sel,{kind:'simulate',workflow:'gm-drop-v1',turn:simulationTurn(game.combat)});e.msg.author=player;
 const mk=(id,author,flag,value)=>({id,author,speaker:e.msg.speaker,flags:{[S]:{[flag]:value}},getFlag(s,k){return this.flags[s][k]},async setFlag(s,k,v){this.flags[s][k]=v;},async update(data){Object.assign(this,data);}});
 e.msg.update=async function(data){Object.assign(this,data);};
 const offer={requestId:e.msg.id,requesterId:player.id,powerId:power.id,powerName:power.name,sourceName:name,cost:simulationCost(e.a,power),rankOverride:false,turn:e.sel.turn,sceneId:e.sel.sceneId,sourceId:e.sel.sourceId,itemId:e.sel.itemId};
 const proposal=mk('offer',master,OFFER,offer);e.msg.flags[S][OFFER_ID]=proposal.id;
 const reply=mk('reply',player,REPLY,{offerId:proposal.id,approved:true});game.messages=coll([e.msg,proposal,reply]);
 return {...e,player,other,master,offer,proposal,reply,power};
}
test('drag identifies only Items from the canonical Powers compendium',()=>{
 assert.equal(droppedSimulationId({type:'Item',uuid:'Compendium.multiverse-d616.powers.Item.Xyz123'}),'Xyz123');
 for(const data of [{type:'Actor',uuid:'Compendium.multiverse-d616.powers.Item.Xyz123'},{type:'Item',uuid:'Item.Xyz123'},{type:'Item',uuid:'Compendium.other.powers.Item.Xyz123'},{}])assert.equal(droppedSimulationId(data),null);
});
test('player activation sends a private request with no power selected or cost charged',async()=>{
 const e=setupProposal();game.user=e.player;globalThis.canvas={scene:e.scene,tokens:{controlled:[]}};let created;
 globalThis.ChatMessage={create:async data=>{created=data;return data;}};
 assert.equal(await requestLot17(e.item),true);assert.deepEqual(created.whisper,['player','gm']);
 assert.equal(created.flags[S][R].workflow,'gm-drop-v1');assert.equal(created.flags[S][R].powerId,undefined);assert.equal(e.actions(),0);assert.equal(e.a.system.focus.value,60);
});
test('only the requesting player can approve; GM cannot bypass approval on new requests; payment occurs exactly once',async()=>{
 const e=setupProposal('Power Cosmic');await assert.rejects(()=>resolveLot17(e.msg,silent),/aprovação do jogador/);
 assert.equal(await processSimulationReply(e.reply,e.other,silent),false);assert.equal(e.actions(),0);assert.equal(e.a.system.focus.value,60);
 assert.equal(await processSimulationReply(e.reply,e.player,silent),true);assert.equal(e.actions(),1);assert.equal(e.a.system.focus.value,45);assert.ok(e.a.items.find(i=>i.name==='Mighty 3'));
 assert.equal(await processSimulationReply(e.reply,e.player,silent),false);assert.equal(e.actions(),1);assert.equal(e.a.system.focus.value,45);
});
test('rejection, stale turn, forged proposal and changed price never charge',async()=>{
 for(const scenario of ['reject','stale','forged','price','rank','focus']){
  const e=setupProposal();if(scenario==='reject')e.reply.flags[S][REPLY].approved=false;
  if(scenario==='stale')e.combat.turn=1;if(scenario==='forged')e.proposal.author=e.other;if(scenario==='price')e.offer.cost=1;
  if(scenario==='rank')e.a.system.attributes.rank.value=2;if(scenario==='focus')e.a.system.focus.value=10;
  const focus=e.a.system.focus.value;assert.equal(await processSimulationReply(e.reply,e.player,silent),false,scenario);assert.equal(e.actions(),0,scenario);assert.equal(e.a.system.focus.value,focus,scenario);assert.equal(e.a.items.length,1,scenario);
 }
});

// v247: all compendium families, including missing transfer effects and
// active powers with fixed, variable and maintenance Focus costs.
test('all 400 catalog powers can be selected at sufficient Rank without other prerequisites',()=>{
 const a=actor('all',6);assert.equal(catalog.length,400);
 for(const raw of catalog){assert.equal(raw.type,'power');assert.ok(Number.isSafeInteger(simulationCost(a,raw)),`${raw.name} (${raw.system.powerSet})`);}
 assert.equal(simulationCost(a,{type:'trait',name:'Fake'}),null);
 assert.equal(simulationCost(actor('low',1),p('Elemental Blast')),null);
});
test('simulation prices permanent numbered powers across sets, preserves active and variable use costs',()=>{
 const a=actor('pricing',6);
 for(const [name,cost] of [['Grow 3',15],['Heightened Senses 2',10],['Brilliance 4',20],['Healing Factor',5],['Teleport 1',5],['Shield 3',5],['Elemental Blast',5],['Memory Blip',5]])assert.equal(simulationCost(a,p(name)),cost,name);
 const blast=simulationPricing(p('Elemental Blast'));assert.equal(blast.normal,'5 or more Focus');assert.equal(blast.minimumUse,5);assert.equal(blast.variableUse,true);assert.match(simulationCostPreview(p('Elemental Blast')), /10 Focus/);
 assert.equal(simulationPricing(p('Dampen Power')).variableUse,true);
 assert.match(simulationCostPreview(p('Mighty 3')), /5 × 3/);
});
test('both simulation powers grant active Item with its original cost, action, duration and attack configuration, then remove it',async()=>{
 for(const name of ['Power Cosmic','Powerful Hex']){
  const e=setupProposal(name,'Elemental Blast');assert.equal(await processSimulationReply(e.reply,e.player,silent),true);
  assert.equal(e.a.system.focus.value,55);assert.equal(e.actions(),1);
  const copy=e.a.items.find(x=>x.name==='Elemental Blast');assert.ok(copy);assert.deepEqual(copy.system,e.power.system);assert.equal(copiedPowerUsable(copy),true);
  const conc=e.a.effects.find(x=>x.flags?.[S]?.concentrationPower);assert.ok(conc);await e.a.deleteEmbeddedDocuments('ActiveEffect',[conc.id]);assert.equal(copiedPowerUsable(copy),false);await syncPowerControl();assert.equal(e.a.items.some(x=>x.name==='Elemental Blast'),false);
 }
});
test('passives without transferable effects and active concentration powers remain eligible',async()=>{
 for(const name of ['Healing Factor','Teleport 1','Elemental Protection 1','Memory Blip']){
  const e=setupProposal('Powerful Hex',name);assert.equal(await processSimulationReply(e.reply,e.player,silent),true,name);assert.equal(e.a.system.focus.value,55,name);assert.deepEqual(e.a.items.find(x=>x.name===name).system,e.power.system);
 }
});
