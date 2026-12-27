/** Live Magic state: no mutation during roll or movement preparation. */
export const MAGIC='nativeLot31Magic',JINX='nativeLot31Jinx',LOSS='nativeLot31Loss';
export const S='multiverse-d616';
export const all=c=>Array.from(c?.contents??c?.values?.()??c??[]);
export const flag=(d,k)=>d?.getFlag?.(S,k)??d?.flags?.[S]?.[k];
export const live=e=>!!e&&!e.disabled&&e.duration?.expired!==true;
export const magicKind=i=>i?.type==='power'&&i.system?.powerSet==='Magic'?({'Jinx':'jinx','Winds of Watoomb':'winds','Images of Ikonn':'see'})[i.name]??null:null;
export function magicSources(scene){const out=[];for(const t of all(scene?.tokens)){for(const fx of all(t.actor?.effects)){const st=flag(fx,MAGIC),cp=flag(fx,'concentrationPower');if(!live(fx)||!st||st.sceneId!==scene.id||st.sourceId!==t.id||st.sourceActorUuid!==t.actor?.uuid||cp?.transient!==true||cp.itemId!==st.itemId||magicKind(t.actor.items?.get?.(st.itemId))!==st.kind)continue;out.push({token:t,state:st,effect:fx});}}return out;}
export function magicLink(st){const scene=globalThis.game?.scenes?.get?.(st?.sceneId);return magicSources(scene).find(x=>x.state.messageId===st?.messageId&&x.effect.id===st.effectId&&x.state.sourceId===st.sourceId);}
export function jinxActive(actor){return all(actor?.effects).some(e=>{const st=flag(e,JINX),src=st&&magicLink(st);return live(e)&&!!src&&src.state.kind==='jinx'&&src.state.targetActorUuid===actor?.uuid&&st.targetActorUuid===actor?.uuid;});}
export function windsRadius(actor){return 10*Number(actor?.system?.attributes?.rank?.value??0);}
export function windSpeed(scene,token){if(!scene||!token)return 1;const t=token.document??token,g=Number(scene.grid?.size)||100;for(const {token:s,state:st} of magicSources(scene)){if(st.kind!=='winds'||!st.enemies?.includes(t.id)||s.id===t.id)continue;const dx=(Number(t.x)-Number(s.x))/g+(Number(t.width??1)-Number(s.width??1))/2,dy=(Number(t.y)-Number(s.y))/g+(Number(t.height??1)-Number(s.height??1))/2;if(Math.hypot(dx,dy)<=windsRadius(s.actor)+1e-6)return .5;}return 1;}
// The Fantastic loss is independent from maintenance of the curse. Preserve one
// lost Standard Action on repeated forced resets of the same turn.
export function jinxLossPlan(actor,key){const effects=all(actor?.effects).filter(e=>live(e)&&flag(e,LOSS));return {pending:effects.filter(e=>!flag(e,LOSS).spentKey),same:effects.filter(e=>flag(e,LOSS).spentKey===key),expired:effects.filter(e=>flag(e,LOSS).spentKey&&flag(e,LOSS).spentKey!==key)};}
export function jinxTurnState(state,plan){return plan.pending.length||plan.same.length?{...state,actionUsed:Math.min(state.actionMax??1,Math.max(1,state.actionUsed??0))}:state;}
