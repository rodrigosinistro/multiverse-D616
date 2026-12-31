import assert from 'node:assert/strict';
import test from 'node:test';
const events=new Map(),hooks=new Map(),nodes=[];
globalThis.Hooks={on(n,f){hooks.set(n,f)},once(n,f){hooks.set(n,f)}};
globalThis.foundry={utils:{deepClone:structuredClone,mergeObject:(a,b)=>({...a,...b})}};
globalThis.game={system:{id:'multiverse-d616'},settings:{get(_s,k){return k==='enable'?true:k==='systemId'?'multiverse-d616':{};}}};
globalThis.window={innerWidth:1400,innerHeight:900};
let rects=0,frames=0;
globalThis.document={createElement(){return {style:{},classList:{add(){}},getBoundingClientRect(){rects++;return {width:100,height:30}}}},addEventListener(n,f){events.set(n,f)},body:{appendChild(n){nodes.push(n)}}};
globalThis.requestAnimationFrame=f=>{frames++;f()};
await import('../scripts/hover-tooltips.js');
hooks.get('ready')();
await test('PERF-09: hidden tooltip queues no frames; visible tooltip still positions',()=>{
for(let i=0;i<100;i++)events.get('mousemove')({clientX:i,clientY:i});
assert.equal(nodes[0].style.display,'none');assert.equal(frames,0);assert.equal(rects,0);
console.log('Hidden tooltip:',{events:100,frames,layoutReads:rects});
nodes[0].style.display='block';events.get('mousemove')({clientX:100,clientY:100});
assert.equal(rects,1);assert.equal(nodes[0].style.transform,'translate(114px, 114px)');
console.log('Visible tooltip positioning validated');

});
