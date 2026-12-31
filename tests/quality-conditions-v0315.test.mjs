import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const hooks=new Map(),S='multiverse-d616',data=JSON.parse(await readFile(new URL('../data/conditions.json',import.meta.url),'utf8'));
globalThis.Hooks={on(n,f){hooks.set(n,[...(hooks.get(n)??[]),f])},once(n,f){this.on(n,f)}};
class ApplicationV2{async close(){this.closed=true}}
globalThis.foundry={applications:{api:{ApplicationV2,HandlebarsApplicationMixin:base=>class extends base {}}},utils:{getProperty:(o,p)=>p.split('.').reduce((a,k)=>a?.[k],o)}};
globalThis.window={addEventListener(){}};
globalThis.document={getElementById(){return null},querySelector(){return {}},addEventListener(){}};
globalThis.CONFIG={statusEffects:{}};
globalThis.canvas={tokens:{controlled:[]}};globalThis.requestAnimationFrame=()=>{};
let raw='[]',Manager,registration,fetches=0,errors=0,writes=0;
globalThis.game={system:{id:S,version:'0.3.15'},user:{isGM:true,id:'gm'},actors:[],settings:{register(){},registerMenu(_s,k,c){if(k==='conditionsManager'){Manager=c.type;registration=c}},get(_s,k){return k==='customConditions'?raw:false},async set(_s,k,v){writes++;raw=v;for(const cb of hooks.get('updateSetting')??[])cb({key:S+'.'+k});}}};
globalThis.ui={notifications:{error(){errors++},info(){}}};
globalThis.fetch=async()=>{fetches++;return {json:async()=>structuredClone(data)}};
await import('../scripts/conditions-hud.js');
for(const h of hooks.get('init'))if(h.toString().includes('__mmrpg_refreshConditions'))h();
const tick=()=>new Promise(r=>setImmediate(r));
test('Q20: registered manager is native V2, restricted, has one form and preserved template',async()=>{
 assert.ok(Manager.prototype instanceof ApplicationV2);assert.equal(registration.restricted,true);
 assert.equal(Manager.DEFAULT_OPTIONS.tag,'form');assert.equal(Manager.DEFAULT_OPTIONS.window.resizable,true);
 const tmpl=await readFile(new URL('../templates/apps/conditions-manager.hbs',import.meta.url),'utf8');assert.doesNotMatch(tmpl,/<form\b/);assert.match(tmpl,/name="customJson"/);assert.match(tmpl,/type="submit"/);
 const manager=new Manager();assert.equal((await manager._prepareContext({})).baseCount,data.conditions.length);
});
test('Q09: insert example merges arrays and wrappers, preserves content, prevents duplicate example ID',async()=>{
 const manager=new Manager();await manager._prepareContext({});
 const original={id:'mmrpg.custom',name:'Existing'},field={value:JSON.stringify([original])};
 manager.element={querySelector(){return field}};
 const insert=()=>Manager.DEFAULT_OPTIONS.actions['insert-example'].call(manager);
 insert();const list=JSON.parse(field.value);assert.deepEqual(list[0],original);assert.equal(list.length,2);
 insert();assert.equal(JSON.parse(field.value).length,2);
 field.value=JSON.stringify({conditions:[original],other:true});insert();assert.equal(JSON.parse(field.value).other,true);assert.equal(JSON.parse(field.value).conditions.length,2);
 field.value='invalid';const n=errors;insert();assert.equal(errors,n+1);assert.equal(field.value,'invalid');
 Manager.DEFAULT_OPTIONS.actions.reset.call(manager);assert.equal(field.value,'[]');
});
test('Q10: native save closes only after valid authorized update; one settings event causes one reload',async()=>{
 const manager=new Manager(),handler=Manager.DEFAULT_OPTIONS.form.handler;
 const before=fetches,w0=writes;
 await handler.call(manager,null,null,{object:{customJson:'[{"id":"mmrpg.custom","name":"Custom"}]'}});await tick();
 assert.equal(fetches,before+1);assert.equal(writes,w0+1);assert.equal(manager.closed,true);assert.equal(CONFIG.statusEffects['mmrpg.custom'].name,'Custom');
 const invalid=new Manager();await handler.call(invalid,null,null,{object:{customJson:'broken'}});assert.equal(invalid.closed,undefined);assert.equal(writes,w0+1);
 game.user.isGM=false;await handler.call(invalid,null,null,{object:{customJson:'[]'}});assert.equal(writes,w0+1);assert.equal(invalid.closed,undefined);
});
