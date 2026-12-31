import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fantasticKinds, fantasticResultChanged, installFantasticAnimations,
  createFantasticPresenter, FANTASTIC_LABELS} from '../scripts/fantastic-animations.mjs';
import {combatChatPublicResolution} from '../scripts/combat-chat-v164.mjs';
import {rollSignature} from '../scripts/multi-target-combat.mjs';

const S = 'multiverse-d616';
class MarvelDie { constructor(n) {this.results = [{result:n,active:true}];} }
function makeRoll(a=3,b=1,c=5,total=14,options={}) {
  const term = die => ({dice:[die],terms:[die]});
  return {total,options,formula:'{1d6,1dm,1d6}',terms:[{rolls:[
    term({results:[{result:a,active:true}]}),term(new MarvelDie(b)),term({results:[{result:c,active:true}]})]}]};
}
function msg(flags={},roll=makeRoll(),extra={}) {
  return {id:'m1',isContentVisible:true,visible:true,speaker:{actor:'a'},rolls:[roll],
    flags:{[S]:flags},getFlag(s,k){return this.flags[s]?.[k];},...extra};
}
function publish(message,kinds,action='full') {
  message.flags[S].combatChatResolution = combatChatPublicResolution(
    kinds.map((kind,i)=>({targetUuid:'target'+i,label:FANTASTIC_LABELS[kind]??kind})),[],
    {action,signature:rollSignature(message.rolls[0])});
  return message;
}

test('confirmed combat receipts use exactly their native fantastic labels, once per distinct result',()=>{
  const m=msg({targets:[{}],attackTarget:'mle'});
  assert.deepEqual(fantasticKinds(m),[]);
  for (const kind of Object.keys(FANTASTIC_LABELS))
    assert.deepEqual(fantasticKinds(publish(m,[kind])),[kind]);
  assert.deepEqual(fantasticKinds(publish(m,['failure','hit','hit','success','ACERTOU','ERROU'])),
    ['success','hit','failure']);
  assert.deepEqual(fantasticKinds(publish(m,['ACERTOU','ERROU'])),[]);
});
test('stale receipt, healing, unconfirmed natural ultimate attack never show misleading result',()=>{
  const m=publish(msg({targets:[{}],attackTarget:'mle'}),['hit']);
  m.rolls[0]=makeRoll(6,1,6,18);
  assert.deepEqual(fantasticKinds(m),[]);
  assert.deepEqual(fantasticKinds(publish(m,['success'],'heal')),[]);
  assert.deepEqual(fantasticKinds(publish(m,['success'])),['success']);
});
test('fixed TN checks reuse native outcomes, including power suppression and boost',()=>{
  assert.deepEqual(fantasticKinds(msg({powerCheck:true,powerTargetNumber:14})),['success']);
  assert.deepEqual(fantasticKinds(msg({powerCheck:true,powerTargetNumber:15})),['failure']);
  assert.deepEqual(fantasticKinds(msg({powerCheck:true,powerTargetNumber:14},makeRoll(2,5,5))),[]);
  assert.deepEqual(fantasticKinds(msg({powerCheck:true,powerTargetNumber:14,nativeDampenedPower:true})),[]);
  assert.deepEqual(fantasticKinds(msg({powerCheck:true,powerTargetNumber:14,nativeBoostedPower:true},makeRoll(3,4,5))),['success']);
  assert.deepEqual(fantasticKinds(msg({powerCheck:true,powerTargetNumber:100},makeRoll(6,1,6,18))),['success']);
  assert.deepEqual(fantasticKinds(msg({powerCheck:false,powerTargetNumber:15})),[]);
});
test('without TN only true natural 6-M-6 is conclusive, never initiative or forced M',()=>{
  assert.deepEqual(fantasticKinds(msg()),[]);
  assert.deepEqual(fantasticKinds(msg({},makeRoll(6,1,6,18))),['success']);
  assert.deepEqual(fantasticKinds(msg({initiative:{}},makeRoll(6,1,6,18))),[]);
  assert.deepEqual(fantasticKinds(msg({},makeRoll(6,1,6,18,{forceMarvelM:true}))),[]);
  assert.deepEqual(fantasticKinds(msg({nativeDampenedPower:true},makeRoll(6,1,6,18))),[]);
  assert.deepEqual(fantasticKinds(msg({},makeRoll(6,1,6,18),{flavor:'Iniciativa'})),[]);
  assert.deepEqual(fantasticKinds(msg({}, {total:18,terms:[]})),[]);
});
test('content visibility is mandatory for attack receipts and checks',()=>{
  for(const extra of [{isContentVisible:false},{visible:false},{isContentVisible:undefined}]){
    assert.deepEqual(fantasticKinds(publish(msg({},makeRoll(),extra),['hit'])),[]);
    assert.deepEqual(fantasticKinds(msg({powerCheck:true,powerTargetNumber:14},makeRoll(),extra)),[]);
  }
});
test('only relevant document events, no historical render, no repeats on same result',()=>{
  const handlers={}, shown=[];
  installFantasticAnimations({hooks:{on(k,fn){handlers[k]=fn;}},presenter:{show(k){shown.push(k);}}});
  assert.equal(handlers.renderChatMessage,undefined);
  const m=msg({powerCheck:true,powerTargetNumber:14},makeRoll(3,4,5,14));
  handlers.createChatMessage(m);
  assert.deepEqual(shown,[]);
  m.rolls[0]=makeRoll();
  handlers.updateChatMessage(m,{rolls:['rerolled']});
  handlers.updateChatMessage(m,{content:'unrelated'});
  handlers.updateChatMessage(m,{rolls:['same']});
  assert.deepEqual(shown,['success']);
  m.rolls[0]=makeRoll(3,4,5,14);
  handlers.updateChatMessage(m,{rolls:['rerolled']});
  m.rolls[0]=makeRoll();
  handlers.updateChatMessage(m,{rolls:['new fantastic']});
  assert.deepEqual(shown,['success','success']);
  const atk=msg({targets:[{}],attackTarget:'mle'},makeRoll(),{id:'m2'});
  handlers.createChatMessage(atk);
  publish(atk,['hit','hit']);
  handlers.updateChatMessage(atk,{'flags.multiverse-d616.combatChatResolution':atk.flags[S].combatChatResolution});
  handlers.updateChatMessage(atk,{flags:{[S]:{combatChatResolution:atk.flags[S].combatChatResolution}}});
  assert.deepEqual(shown,['success','success','hit']);
  assert.equal(fantasticResultChanged({content:'x'}),false);
});
test('presentation queues results, shows text only on success, clears after 2.5 seconds, skips newly private results',()=>{
  const doc={
    createElement(tag){return {tag,children:[],append(...x){this.children.push(...x);},setAttribute(){},addEventListener(){},
      remove(){doc.body.children=doc.body.children.filter(e=>e!==this);}};},
    body:{children:[],append(...x){this.children.push(...x);}}
  };
  let callback;
  const p=createFantasticPresenter({document:doc,setTimer(fn,ms){assert.equal(ms,2500);callback=fn;return 1;},
    clearTimer(){}});
  const m=publish(msg(),['success','hit','failure']);
  p.show('success',m);p.show('hit',m);p.show('failure',m);
  assert.equal(doc.body.children.length,1);
  const stage=doc.body.children[0].children[0];
  assert.equal(stage.children.length,1);
  assert.equal(stage.children[0].children[0].textContent,FANTASTIC_LABELS.success);
  callback();
  assert.equal(doc.body.children[0].children[0].children.length,1);
  assert.match(doc.body.children[0].className,/fantastic-hit/);
  m.isContentVisible=false;
  callback();
  assert.equal(doc.body.children.length,0);
  p.clear();
});
test('manifest and stylesheet register only original local feedback assets, thin outline and reduced motion',()=>{
  const manifest=JSON.parse(readFileSync(new URL('../system.json',import.meta.url)));
  assert.equal(manifest.version,'0.3.17');
  assert.ok(manifest.esmodules.includes('scripts/fantastic-animations.mjs'));
  assert.ok(manifest.styles.includes('styles/fantastic-animations.css'));
  const css=readFileSync(new URL('../styles/fantastic-animations.css',import.meta.url),'utf8');
  assert.match(css,/-webkit-text-stroke:\s*1px #bd2026/);
  assert.match(css,/pointer-events:\s*none/);
  assert.match(css,/prefers-reduced-motion/);
  assert.match(css,/fantastic-burst\.svg/);
  assert.match(css,/#ff9b36/);
  assert.doesNotMatch(css,/m616-fantastic-portrait/);
});
