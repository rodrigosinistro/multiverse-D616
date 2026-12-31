import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.Hooks={on(){},once(){}};
globalThis.window={innerWidth:1500,innerHeight:1000,addEventListener(){}};
let persistent=false,saves=[];
globalThis.game={system:{id:'multiverse-d616'},user:{id:'gm',isGM:true},settings:{get(_s,k){return k==='nativeActionHudPersistent'?persistent:true},async set(...args){saves.push(args)}},i18n:{localize:String}};
globalThis.canvas={tokens:{controlled:[]},scene:{}};
const listeners=new Map();
globalThis.document={body:{style:{removeProperty(){}}},addEventListener(n,f){if(!listeners.has(n))listeners.set(n,new Set);listeners.get(n).add(f)},removeEventListener(n,f){listeners.get(n)?.delete(f)}};
const fire=(n,e)=>{for(const f of [...listeners.get(n)??[]])f(e)};
const count=()=>[...listeners.values()].reduce((n,s)=>n+s.size,0);
const {NativeActionHud}=await import('../scripts/native-action-hud.mjs');
const root=(w=400,h=250)=>({style:{},classList:{add(){},remove(){}},getBoundingClientRect(){return {width:w,height:h,left:20,top:30}},remove(){}});
const event=id=>({pointerId:id,clientX:20,clientY:30,button:0,preventDefault(){},stopPropagation(){}});
const fixture=()=>{persistent=false;saves=[];listeners.clear();const hud=new NativeActionHud();hud.root=root();return hud};
test('Q01: classic drag pointercancel releases all listeners and permits a new gesture',()=>{
 const hud=fixture();
 hud.startDrag(event(1));assert.equal(count(),3);
 fire('pointercancel',event(2));assert.ok(hud._drag);
 fire('pointercancel',event(1));assert.equal(hud._drag,null);assert.equal(count(),0);
 hud.startDrag(event(2));assert.ok(hud._drag);fire('pointerup',event(2));
 assert.equal(count(),0);assert.equal(saves.length,2);
});
test('Q02: concurrent resize or drag is ignored until owning pointer ends',()=>{
 const hud=fixture();
 hud.startResize(event(1));hud.startResize(event(2));hud.startDrag(event(2));
 assert.equal(count(),3);assert.equal(hud._resize.pointerId,1);assert.equal(hud._drag,null);
 fire('pointerup',event(2));assert.equal(count(),3);assert.equal(saves.length,0);
 fire('pointerup',event(1));assert.equal(count(),0);assert.equal(hud._resize,null);assert.equal(saves.length,1);
});
test('Q03: removing HUD clears every type of gesture and stale release cannot save replacement geometry',()=>{
 for(const [start,key] of [['startDrag','_drag'],['startResize','_resize'],['startPersistentResize','_persistentResize']]){
  const hud=fixture();persistent=key==='_persistentResize';
  hud[start](event(3));assert.equal(count(),3);
  const stale=[...listeners.get('pointerup')][0];
  hud.remove();assert.equal(hud.root,null);assert.equal(hud[key],null);assert.equal(count(),0);
  hud.root=root(517,293);saves=[];
  stale(event(3));fire('pointerup',event(3));assert.equal(saves.length,0);
 }
});
