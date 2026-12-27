import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeRequestRules,nativeRequestRulesHtml,withNativeRequestRules,registerNativeRequestChatRules} from '../scripts/native-request-chat-rules.mjs';
const S='multiverse-d616',key='nativeRequestPowerRules';
const item={type:'power',system:{description:'<p>Duplicatas ilusórias.</p>',effect:{value:'<p>Uma imagem por Rank.</p><p>Ao ser atingida, desaparece.</p>'}}};
const request={sceneId:'s',sourceId:'t',itemId:'i'};
function setup(n=24){
 const hooks={};registerNativeRequestChatRules({on:(k,fn)=>hooks[k]=fn});
 globalThis.game={scenes:new Map([['s',{tokens:new Map([['t',{actor:{items:new Map([['i',item]])}}]])}]])};
 const m={flags:{[S]:{[`nativeLot${n}Request`]:request}},content:'<p>Solicitação.</p>',whisper:['gm','owner'],updateSource(p){this.flags[S][key]=p[`flags.${S}.${key}`];this.content=p.content;}};
 return {hooks,m};
}
test('rules include description and complete effect, handle text objects and escape markup',()=>{
 const rules=nativeRequestRules(item);assert.equal(rules.description,'Duplicatas ilusórias.');assert.match(rules.effect,/Uma imagem por Rank/);assert.match(rules.effect,/Ao ser atingida/);
 const html=nativeRequestRulesHtml(rules);assert.match(html,/Descrição/);assert.match(html,/Efeito/);assert.match(html,/data-d616-power-rules/);
 assert.match(nativeRequestRulesHtml({description:'<script>x</script>'}),/&lt;script&gt;/);
 assert.equal(withNativeRequestRules(html,rules),html);
});
test('all eight custom request routes persist rules from creator, without changing recipients',()=>{
 for(const n of [17,18,19,21,22,23,24,25]){const {hooks,m}=setup(n);hooks.preCreateChatMessage(m,m);assert.match(m.content,/Uma imagem por Rank/);assert.deepEqual(m.whisper,['gm','owner']);assert.equal(m.flags[S][key].description,'Duplicatas ilusórias.');}
});
test('approval, rejection and closure retain snapshot even after item deletion or inaccessible actor',()=>{
 const {hooks,m}=setup();hooks.preCreateChatMessage(m,m);game.scenes.clear();
 for(const state of ['Ativo','Recusado','Encerrado']){const p={content:`<p>${state}</p>`};hooks.preUpdateChatMessage(m,p);assert.match(p.content,/Uma imagem por Rank/);assert.ok(p.content.includes(state));assert.equal((p.content.match(/data-d616-power-rules/g)||[]).length,1);}
});
test('render fallback for non-owner is local, uses stored rules, and never duplicates',()=>{
 const {hooks,m}=setup();hooks.preCreateChatMessage(m,m);game.scenes.clear();m.updateSource=()=>{throw Error('unexpected write');};m.update=()=>{throw Error('unexpected write');};
 let inserted='';const parent={querySelector:()=>inserted||null,insertAdjacentHTML:(where,html)=>{assert.equal(where,'beforeend');inserted+=html;}};const html={querySelector:()=>parent};
 hooks.renderChatMessageHTML(m,html);hooks.renderChatMessageHTML(m,html);assert.match(inserted,/Ao ser atingida/);assert.equal((inserted.match(/data-d616-power-rules/g)||[]).length,1);
});
test('ordinary roll cards and unrelated flags are not modified',()=>{
 const {hooks,m}=setup();m.flags={};m.updateSource=()=>{throw Error('unexpected write');};hooks.preCreateChatMessage(m,m);const p={content:'roll'};hooks.preUpdateChatMessage(m,p);assert.equal(p.content,'roll');hooks.renderChatMessageHTML(m,{querySelector(){throw Error('unexpected render');}});
});
