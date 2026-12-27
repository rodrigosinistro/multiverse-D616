import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {startTimeOut,advanceTimeOut} from '../scripts/combat/turn-tracker.mjs';
import {createAstralAvatar,timeOutOptions,lot19Cost} from '../scripts/native-priority-lot19.mjs';
const S='multiverse-d616';
const flags=(obj={})=>Object.assign(obj,{flags:{},getFlag(s,k){return this.flags[s]?.[k]},async setFlag(s,k,v){(this.flags[s]??={})[k]=structuredClone(v);return this;},async unsetFlag(s,k){delete this.flags[s]?.[k];return this;}});
const actor=(id)=>({id,uuid:`Actor.${id}`,system:{attributes:{rank:{value:3}},movement:{run:{value:5}},focus:{value:90}},items:[],effects:new Map()});
test('Time-Out dropdown spans rank, total is per-round rather than per-use',()=>{const a=actor('a');assert.match(timeOutOptions(a),/value="3"/);assert.doesNotMatch(timeOutOptions(a),/value="4"/);assert.equal(lot19Cost('time',3,a),45);});
test('Time-Out reaction switches to caster, replenishes only caster, restores original turn and spent bank',async()=>{
 const a=actor('a'),b=actor('b');const ca=flags({id:'a',actor:a}),cb=flags({id:'b',actor:b});const gm={id:'gm',isGM:true,active:true};
 const combat=flags({id:'c',started:true,round:2,turn:1,turns:[ca,cb],combatants:new Map([['a',ca],['b',cb]]),get combatant(){return this.turns[this.turn]},async update(changed){Object.assign(this,changed);return this;}});ca.combat=cb.combat=combat;
 const effect=flags({id:'fx',async delete(){a.effects.delete(this.id)}});await effect.setFlag(S,'nativeLot19State',{remaining:2});a.effects.set(effect.id,effect);
 const m={async update(d){this.content=d.content}};
 globalThis.game={user:gm,users:[gm],combat,messages:new Map([['msg',m]]),multiverseD616:{}};
 await ca.setFlag(S,'turnTracker',{actionUsed:1,reactionUsed:1,movementUsed:3,movementMax:5,resetKey:'old'});await cb.setFlag(S,'turnTracker',{actionUsed:1,movementUsed:2,movementMax:5,resetKey:'other'});
 const before=structuredClone(cb.getFlag(S,'turnTracker'));
 await startTimeOut(combat,ca,2,'msg','fx');assert.equal(combat.turn,0);assert.equal(combat.round,2);assert.equal(ca.getFlag(S,'turnTracker').actionUsed,0);assert.equal(ca.getFlag(S,'turnTracker').reactionUsed,0);assert.equal(ca.getFlag(S,'turnTracker').movementUsed,0);
 await ca.setFlag(S,'turnTracker',{...ca.getFlag(S,'turnTracker'),actionUsed:1,reactionUsed:1,movementUsed:4});await advanceTimeOut(combat);assert.equal(combat.turn,0);assert.equal(combat.getFlag(S,'timeOutPhase').remaining,1);assert.equal(ca.getFlag(S,'turnTracker').actionUsed,0);assert.equal(ca.getFlag(S,'turnTracker').reactionUsed,0);assert.equal(ca.getFlag(S,'turnTracker').movementUsed,0);
 await advanceTimeOut(combat);assert.equal(combat.turn,1);assert.equal(combat.round,2);assert.equal(combat.getFlag(S,'timeOutPhase'),undefined);assert.equal(ca.getFlag(S,'turnTracker').actionUsed,1);assert.equal(ca.getFlag(S,'turnTracker').reactionUsed,1);assert.equal(ca.getFlag(S,'turnTracker').movementUsed,3);assert.deepEqual(cb.getFlag(S,'turnTracker'),before);assert.equal(a.effects.size,0);
});
test('Astral token is independent, created hidden before invisibility status, then revealed only via native visibility',async()=>{
 let raw,shown=false,applied;const a=actor('a');const av={id:'avatar',actor:{async createEmbeddedDocuments(type,docs){assert.equal(type,'ActiveEffect');applied=docs[0];}},async update(ch){assert.ok(applied);shown=ch.hidden===false;}};
 const scene={async createEmbeddedDocuments(type,docs){assert.equal(type,'Token');raw=docs[0];return [av];},async deleteEmbeddedDocuments(){throw Error('unexpected cleanup');}};
 const source={id:'body',name:'Zima',toObject(){return {_id:'body',actorId:'a',actorLink:true,hidden:false,texture:{src:'token.webp'},flags:{[S]:{embarked:true}}}}};
 assert.equal(await createAstralAvatar(scene,source,a,{id:'fx'}),av);assert.equal(raw._id,undefined);assert.equal(raw.actorLink,false);assert.equal(raw.hidden,true);assert.equal(raw.flags[S].astralAvatar.sourceId,'body');assert.equal(raw.flags[S].embarked,undefined);assert.deepEqual(applied.statuses,['invisible']);assert.equal(shown,true);
});
test('HUD fallback and confirmation style are wired; possession uses canonical top-level ability',()=>{const read=p=>readFileSync(new URL(`../${p}`,import.meta.url),'utf8');const hud=read('scripts/native-action-hud.mjs');assert.match(hud,/participants\.find\(t=>t\.id===combat\?\.combatant\?\.tokenId\)/);assert.match(hud,/this\.hudActionToken\?\.actor\?\?game\.user\.character/);for(const n of [18,19])assert.match(read(`scripts/native-priority-lot${n}.mjs`),/m616-gm-confirm-two-lines/);assert.match(read('scripts/native-priority-lot19.mjs'),/@\$\{key\}\.value/);});
