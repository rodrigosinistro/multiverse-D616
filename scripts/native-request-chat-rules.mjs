import {isTelepathicLink,correctedTelepathicLinkEffect} from './telepathic-link-text.mjs';
import {lot32RulesItem} from './lot32-state.mjs';
/** Self-contained power rules for the GM-authoritative request cards.
 * Snapshot at creation; preserve on content replacement. No render-time writes.
 */
const S='multiverse-d616', KEY='nativeRequestPowerRules';
const REQUESTS=[17,18,19,21,22,23,24,25,29,30,31,32,33,35,36,37,39,40].map(n=>`nativeLot${n}Request`);
const marker='data-d616-power-rules';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function plain(raw){
 const value=raw?.value??raw;
 if(typeof value!=='string')return '';
 const text=value.replace(/<\/(?:p|div|li)>|<br\s*\/?\s*>/gi,'\n');
 if(typeof DOMParser==='function')return new DOMParser().parseFromString(text,'text/html').body.textContent.trim();
 return text.replace(/<[^>]*>/g,'').trim();
}
export function nativeRequestRules(item){if(item?.type!=='power')return null;item=lot32RulesItem(item);const description=plain(item.system?.description),effect=isTelepathicLink(item)?correctedTelepathicLinkEffect(plain(item.system?.effect)):plain(item.system?.effect);return description||effect?{description,effect}:null;}
export function nativeRequestRulesHtml(rules){if(!rules)return '';const rows=[['Descrição',rules.description],['Efeito',rules.effect]].filter(([,v])=>typeof v==='string'&&v.trim()).map(([label,v])=>`<p><strong>${label}:</strong> ${esc(v).replace(/\n/g,'<br>')}</p>`);return rows.length?`<div class="m616-native-request-rules" ${marker}="1">${rows.join('')}</div>`:'';}
export function withNativeRequestRules(content,rules){const html=String(content??'');return html.includes(`${marker}="1"`)?html:html+nativeRequestRulesHtml(rules);}
function dataFlags(m){return m?.flags?.[S]??{};}
function requestOf(m){const flags=dataFlags(m);return REQUESTS.map(k=>flags[k]).find(r=>r?.sceneId&&r?.sourceId&&r?.itemId);}
function resolveRules(m){const req=requestOf(m);if(!req)return null;return nativeRequestRules(globalThis.game?.scenes?.get?.(req.sceneId)?.tokens?.get?.(req.sourceId)?.actor?.items?.get?.(req.itemId));}
function savedRules(m){return dataFlags(m)[KEY]??resolveRules(m);}
export function registerNativeRequestChatRules(hooks=globalThis.Hooks){
 hooks.on('preCreateChatMessage',(m,data)=>{
  if(!requestOf(data)&&!requestOf(m))return;
  const rules=resolveRules(data)??resolveRules(m);if(!rules)return;
  m.updateSource({[`flags.${S}.${KEY}`]:rules,content:withNativeRequestRules(data?.content??m.content,rules)});
 });
 hooks.on('preUpdateChatMessage',(m,changes)=>{
  if(!requestOf(m)||typeof changes?.content!=='string')return;
  changes.content=withNativeRequestRules(changes.content,savedRules(m));
 });
 hooks.on('renderChatMessageHTML',(m,html)=>{
  if(!requestOf(m))return;
  const parent=html?.querySelector?.('.message-content');if(!parent||parent.querySelector(`[${marker}]`))return;
  const rules=nativeRequestRulesHtml(savedRules(m));if(rules)parent.insertAdjacentHTML('beforeend',rules);
 });
}
