import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { normalizeVehicleVisibility,normalizeVehicleRole,normalizeVehicleCrew,boardingPosition,getBoardedCrewPatch } from '../scripts/vehicles/vehicle-core.mjs';
import { boardPassenger,disembarkPassenger,setVehicleVisibility,setCrewRole,syncVehiclePassengers,releaseDeletedVehicleToken,guardBoardedTokenMovement } from '../scripts/vehicles/vehicle-system.mjs';
const read=p=>fs.readFileSync(new URL(p,import.meta.url),'utf8');

function rig() {
 const scope='multiverse-d616', shipFlags={}, tokenFlags={}, calls=[];
 const actor={id:'v1',type:'vehicle',name:'Blackbird',getFlag(_s,k){return shipFlags[k];},async setFlag(_s,k,v){shipFlags[k]=v;}};
 const passengerActor={id:'p1',name:'Ciclope',type:'character'};
 const token={id:'t1',actorId:'p1',actor:passengerActor,x:900,y:800,hidden:false,parent:null,
   getFlag(_s,k){return tokenFlags[k]},async unsetFlag(_s,k){delete tokenFlags[k]},
   async update(data,options){calls.push({data,options});Object.assign(this,data);if(data[`flags.${scope}.embarked`])tokenFlags.embarked=data[`flags.${scope}.embarked`];}};
 const scene={id:'scene1',grid:{size:100},tokens:{contents:[],get(id){return this.contents.find(t=>t.id===id)}},
   async updateEmbeddedDocuments(name,patches,options){calls.push({name,patches,options});for(const patch of patches){const target=this.tokens.get(patch._id);Object.assign(target,patch)}}};
 token.parent=scene;
 const ship={id:'vToken',actorId:'v1',actor,x:100,y:100,width:6,height:6,elevation:0,parent:scene,
   getFlag(_s,k){return shipFlags[k]},async setFlag(_s,k,v){shipFlags[k]=v;}};
 scene.tokens.contents.push(ship,token);
 globalThis.game={user:{id:'gm',isGM:true},users:{activeGM:{id:'gm'}},actors:{get:id=>id==='p1'?passengerActor:actor}};
 globalThis.canvas={scene,tokens:{controlled:[{document:ship}],grid:{size:100}}};
 globalThis.ui={notifications:{warn(){},error(){}}};
 return {actor,passengerActor,token,ship,scene,calls,shipFlags,tokenFlags};
}

function another(f){
 const actor={id:'p2',name:'Segundo',type:'character'},flags={};
 const token={id:'t2',actorId:actor.id,actor,x:500,y:500,hidden:false,parent:f.scene,
 getFlag(_s,k){return flags[k]},async unsetFlag(_s,k){delete flags[k]},
 async update(data){Object.assign(this,data);if(data['flags.multiverse-d616.embarked'])flags.embarked=data['flags.multiverse-d616.embarked'];}};
 f.scene.tokens.contents.push(token);return {actor,token,flags};
}
test('MP19: simultaneous board requests preserve both vehicle crew memberships',async()=>{
 const f=rig(),g=another(f);
 const set=f.ship.setFlag;let n=0;let release,notify;
 const barrier=new Promise(r=>release=r),both=new Promise(r=>notify=r);
 f.ship.setFlag=async function(...args){if(++n===1)notify();await barrier;return set.apply(this,args);};
 const one=boardPassenger(f.actor,f.passengerActor,f.token),two=boardPassenger(f.actor,g.actor,g.token);
 await both;await new Promise(r=>setImmediate(r));assert.equal(n,1);release();assert.deepEqual(await Promise.all([one,two]),[true,true]);
 assert.equal(f.shipFlags.vehicleCrew.length,2);
 assert.ok(f.tokenFlags.embarked);assert.ok(g.flags.embarked);
 
});
test('MP20: simultaneous disembark requests remove both crew members',async()=>{
 const f=rig(),g=another(f);
 await boardPassenger(f.actor,f.passengerActor,f.token);
 await boardPassenger(f.actor,g.actor,g.token);
 assert.equal(f.shipFlags.vehicleCrew.length,2);
 const result=await Promise.all([disembarkPassenger(f.actor,f.token.id),disembarkPassenger(f.actor,g.token.id)]);
 assert.deepEqual(result,[true,true]);assert.equal(f.shipFlags.vehicleCrew.length,0);
 assert.equal(f.tokenFlags.embarked,undefined);assert.equal(g.flags.embarked,undefined);
 
});
