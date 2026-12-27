import {windSpeed} from './lot31-magic-rules.mjs';
/** Climate is derived from live concentration, never written to other actors. */
const S='multiverse-d616';
export const WEATHER='nativeLot29Weather';
const all=c=>Array.from(c?.contents??c?.values?.()??c??[]);
const flag=(d,k)=>d?.getFlag?.(S,k)??d?.flags?.[S]?.[k];
export function weatherLevel(item){return item?.type==='power'&&item.system?.powerSet==='Weather Control'?Number(/^Control Weather ([1-4])$/.exec(item.name)?.[1]??0):0;}
export const weatherCost=l=>[0,0,10,15,20][l];
export const weatherRank=a=>Number(a?.system?.attributes?.rank?.value??0);
export function weatherProfile(level){return {level,range:level===4?.25:level>0?.5:1,speed:level===4?.25:level>=2?.5:1,flight:level!==4};}
export function weatherDiameter(actor,diameter){const max=5*weatherRank(actor);if(!Number.isFinite(diameter)||diameter<=0||diameter>max||!Number.isFinite(max))throw Error(`Diâmetro inválido: máximo ${max} milhas.`);return diameter;}
// D616 uses 5 feet per space; map scale is in spaces, not screen pixels.
export function weatherRadiusSpaces(diameter){return diameter*528;}
export function weatherSources(scene){const result=[];for(const t of all(scene?.tokens)){for(const fx of all(t.actor?.effects)){const st=flag(fx,WEATHER),cp=flag(fx,'concentrationPower');if(!st||fx.disabled||fx.duration?.expired===true||st.sceneId!==scene.id||st.sourceId!==t.id||st.sourceActorUuid!==t.actor?.uuid||cp?.transient!==true||cp.itemId!==st.itemId||weatherLevel(t.actor.items?.get?.(st.itemId))!==st.level||!Number.isFinite(st.diameter)||st.diameter<=0)continue;result.push({token:t,state:st,effect:fx});}}return result;}
const doc=t=>t?.document??t;
function point(t,scene){t=doc(t);const g=Number(scene?.grid?.size)||100;return {x:Number(t?.x)/g+Number(t?.width??1)/2,y:Number(t?.y)/g+Number(t?.height??1)/2};}
export function weatherAt(scene,token){let level=0;if(!scene||!token)return weatherProfile(0);const p=point(token,scene);for(const {token:t,state:s} of weatherSources(scene)){const q=point(t,scene);if(Math.hypot(p.x-q.x,p.y-q.y)<=weatherRadiusSpaces(s.diameter)+1e-6)level=Math.max(level,s.level);}const profile=weatherProfile(level);return {...profile,speed:Math.min(profile.speed,windSpeed(scene,token))};}
export function weatherToken(actor,scene=globalThis.canvas?.scene){if(!actor)return null;const t=doc(actor.token);if(t?.parent?.id&&(!scene||t.parent.id===scene.id)&&t.id)return t;const candidates=all(scene?.tokens).filter(t=>t.actor?.uuid===actor.uuid&&!!actor.uuid&&!flag(t,'nativeLot24Image'));return candidates.find(t=>t.object?.controlled)??(candidates.length===1?candidates[0]:null);}
export function weatherForActor(actor,token=null){const t=doc(token)??weatherToken(actor);return weatherAt(t?.parent??globalThis.canvas?.scene,t);}
export function weatherRange(scene,source,target=null){return Math.min(weatherAt(scene,source).range,weatherAt(scene,target).range);}
export function weatherReaction(item,actor=item?.actor,token=null){if(item?.type!=='power'||item.name!=='Elemental Blast'||item.system?.powerSet!=='Elemental Control'||String(item.system?.element||actor?.system?.defaultElement||'').trim().toLowerCase()!=='electricity')return false;const t=doc(token)??weatherToken(actor,globalThis.canvas?.scene??actor?.token?.parent);return !!t&&weatherSources(t.parent).some(x=>x.token.id===t.id&&x.state.level===3);}
