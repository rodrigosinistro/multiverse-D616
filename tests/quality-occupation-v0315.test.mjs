import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {waitD616Dialog} from '../scripts/dialog-v14.mjs';
// Execute the actual sheet methods in isolation, without loading the Foundry core.
const src=readFileSync(new URL('../multiverse-d616.mjs',import.meta.url),'utf8');
const docs=['Alpha','Beta'].map((name,i)=>({name,uuid:'Item.'+i,documentName:'Item',type:'trait',system:{multiple:false},toObject(){return {name,type:'trait',system:{multiple:false}}}}));
const notifications=[],game={items:docs,packs:[]};
const foundry={utils:{escapeHTML:String,duplicate:structuredClone}};
const ui={notifications:{warn:m=>notifications.push(m),info:m=>notifications.push(m)}};
const make=(start,end,name)=>new Function('game','foundry','ui','waitD616Dialog','fromUuid','return ({'+src.slice(src.indexOf(start),src.indexOf(end,src.indexOf(start)))+'}).'+name)(game,foundry,ui,waitD616Dialog,async uuid=>docs.find(d=>d.uuid===uuid));
const add=make('  async _onOccupationAdd(ev) {','\n  async _onOccupationRemove(ev) {','_onOccupationAdd');
const view=make('  _onOccupationView(ev) {','\n}\n\n\n/*','_onOccupationView');
let updates=0;
const self={isEditable:true,item:{system:{traits:[{name:'Alpha',uuid:'Item.0',system:{description:'Alpha description'}}]},async update(p){updates++;this.system.traits=p['system.traits']}}};
const event={preventDefault(){},stopPropagation(){},currentTarget:{dataset:{kind:'traits',index:'0'}}};
const eventHandlers=[];
const input={dataset:{},value:'',addEventListener(_n,fn){eventHandlers.push(fn)}};
const rows=[{textContent:'Alpha',style:{}},{textContent:'Beta',style:{}}];
const root={querySelector(){return input},querySelectorAll(){return rows}};
let config,mode='cancel';
globalThis.foundry={applications:{api:{DialogV2:{wait:async c=>{
 config=c;
 await new Promise(r=>setImmediate(r));
 c.render?.({}, {element:root});c.render?.({}, {element:root});
 if(mode==='close')return null;
 const button=c.buttons.find(b=>b.action===mode);assert.ok(button);
 return (await button.callback?.({}, {form:{querySelectorAll(){return docs.map(d=>({getAttribute(){return d.uuid}}))}}}))??mode;
}}}}};
test('Q11: delayed V2 picker render registers exactly one functioning search listener',async()=>{
 mode='cancel';await add.call(self,event);
 assert.equal(eventHandlers.length,1);input.value='bet';eventHandlers[0]();assert.equal(rows[0].style.display,'none');assert.equal(rows[1].style.display,'flex');assert.equal(updates,0);
});
test('Q21: Occupation add uses V2, retains multi-select, duplicate checks, permissions and cancel safety',async()=>{
 mode='add';await add.call(self,event);assert.equal(config.window.title,'Add Trait(s)');assert.equal(config.position.width,520);
 assert.equal(updates,1);assert.deepEqual(self.item.system.traits.map(x=>x.name),['Alpha','Beta']);
 mode='cancel';await add.call(self,event);assert.equal(updates,1);
 mode='close';await add.call(self,event);assert.equal(updates,1);
 self.isEditable=false;config=null;await add.call(self,event);assert.equal(config,null);assert.equal(updates,1);
});
test('Q22: Occupation view uses DialogV2 and remains available read-only',async()=>{
 mode='ok';await view.call(self,event);assert.equal(config.window.title,'Alpha');assert.match(config.content,/Alpha description/);assert.equal(updates,1);
});
