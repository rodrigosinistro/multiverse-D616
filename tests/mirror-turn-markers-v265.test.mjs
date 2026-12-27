import test from 'node:test';
import assert from 'node:assert/strict';
import {mirrorMarkerGroups,createMirrorMarkerRenderer,registerMirrorTurnMarkers} from '../scripts/mirror-turn-markers.mjs';
const point=(x=0,y=0)=>({x,y,set(x,y){this.x=x;this.y=y;}});
const stage={toGlobal:p=>({x:p.x*2+20,y:p.y*2+30})};
function setup(){
 const parent={children:[],toLocal:p=>({x:p.x/2,y:p.y/2}),addChild(s){this.children.push(s);s.parent=this;},removeChild(s){this.children=this.children.filter(x=>x!==s);s.parent=null;}};
 function sprite(texture){return {texture,position:point(),anchor:point(),scale:point(1,1),skew:point(),pivot:point(),visible:true,renderable:true,destroy(opts){assert.equal(opts.texture,false);this.destroyed=true;}};}
 const mesh=sprite({id:'marvel'});mesh.position.set(4,7);mesh.anchor.set(.5,.5);mesh.scale.set(1.5,2);mesh.alpha=.7;mesh.rotation=.2;mesh.tint=0xffffff;parent.addChild(mesh);
 const scene={id:'s',tokens:new Map()};
 const doc=(id,x,y,link)=>({id,flags:link?{'multiverse-d616':{nativeLot24Image:link}}:{},object:{center:{x,y},visible:true,isVisible:true},update(){throw Error('Document write');},setFlag(){throw Error('Document write');}});
 const source=doc('real',100,200);source.object.turnMarker={mesh,visible:true};
 const link={kind:'mirror',sceneId:'s',sourceId:'real'};
 const a=doc('a',200,300,link),b=doc('b',0,400,link),other=doc('other',10,20);
 for(const d of [source,a,b,other])scene.tokens.set(d.id,d);
 const markers=new Set([source.object,other.object]);
 return {scene,parent,mesh,source,a,b,other,markers,sprite};
}
test('grouping uses token links without relying on access to the source actor',()=>{const f=setup();const groups=mirrorMarkerGroups(f.scene);assert.equal(groups.size,1);assert.deepEqual(groups.get('real').images,[f.a,f.b]);});
test('all visible images reproduce the native marker position, texture, animation and scaling locally',()=>{const f=setup(),r=createMirrorMarkerRenderer({makeSprite:f.sprite});r.render(mirrorMarkerGroups(f.scene),stage,f.markers);assert.equal(f.parent.children.length,3);const [_,a,b]=f.parent.children;assert.equal(a.texture,f.mesh.texture);assert.equal(a.position.x,104);assert.equal(a.position.y,107);assert.equal(b.position.x,-96);assert.equal(b.position.y,207);assert.equal(a.alpha,.7);assert.equal(a.rotation,.2);assert.equal(a.scale.y,2);assert.equal(a.eventMode,'none');f.a.object.center.x=300;f.mesh.alpha=.4;f.mesh.rotation=.9;r.render(mirrorMarkerGroups(f.scene),stage,f.markers);assert.equal(f.parent.children.length,3);assert.equal(a.position.x,204);assert.equal(a.rotation,.9);assert.equal(a.alpha,.4);assert.equal(f.markers.size,2);});
test('visibility, turn changes, image deletion and reset clean up only replicas',()=>{const f=setup(),r=createMirrorMarkerRenderer({makeSprite:f.sprite});const render=()=>r.render(mirrorMarkerGroups(f.scene),stage,f.markers);render();f.a.object.isVisible=false;render();assert.equal(f.parent.children.length,2);f.markers.delete(f.source.object);render();assert.deepEqual(f.parent.children,[f.mesh]);f.markers.add(f.source.object);render();assert.equal(f.parent.children.length,2);f.scene.tokens.delete('b');f.scene.tokens.delete('a');render();assert.deepEqual(f.parent.children,[f.mesh]);assert.equal(f.mesh.renderable,true);r.reset();assert.equal(f.mesh.destroyed,undefined);});
test('failed replication hides real marker without changing documents and restores it when effect ends',()=>{const f=setup();let fail=true;const r=createMirrorMarkerRenderer({makeSprite:t=>{if(fail)throw Error('unsupported');return f.sprite(t);}});const render=()=>r.render(mirrorMarkerGroups(f.scene),stage,f.markers);render();assert.equal(f.mesh.renderable,false);assert.equal(f.parent.children.length,1);fail=false;render();assert.equal(f.mesh.renderable,true);assert.equal(f.parent.children.length,3);r.reset();assert.equal(f.parent.children.length,1);});
test('observers get same replicas, without a ticker after scene teardown',()=>{const f=setup(),handlers={},callbacks=new Set();globalThis.PIXI={Sprite:function(t){return f.sprite(t);}};globalThis.canvas={ready:true,scene:f.scene,stage,tokens:{turnMarkers:f.markers},app:{ticker:{add(fn){callbacks.add(fn);},remove(fn){callbacks.delete(fn);}}}};globalThis.game={user:{isGM:false}};try{registerMirrorTurnMarkers({on(n,fn){handlers[n]=fn;}});assert.equal(callbacks.size,1);assert.equal(f.parent.children.length,3);handlers.canvasTearDown();assert.equal(callbacks.size,0);assert.equal(f.parent.children.length,1);}finally{delete globalThis.canvas;delete globalThis.PIXI;delete globalThis.game;}});
