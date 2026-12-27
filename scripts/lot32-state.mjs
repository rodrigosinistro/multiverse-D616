/** Shared with item preparation and the HUD. No Foundry writes or hook registration. */
export const S='multiverse-d616', LOAN='nativeLot32Loan', STATE='nativeLot32State';
export const REQ='nativeLot32Request', DONE='nativeLot32Resolved';
export const list=c=>Array.from(c?.contents??c?.values?.()??c??[]);
export const flag=(d,k)=>d?.flags?.[S]?.[k]??d?.getFlag?.(S,k);
export const primary=()=>!!globalThis.game?.user?.isGM&&(!game.users?.activeGM||game.users.activeGM.id===game.user.id);
export const loanOriginal=d=>d?.flags?.[S]?.[LOAN]?.role==='original';
export const kindOf=i=>i?.type==='power'&&i.system?.powerSet==='Teleportation'
  ?({'Swap Items':'items','Swap Status':'status','Teleport Object':'object'})[i.name]??null:null;
export const costOf=k=>({items:0,status:5,object:10})[k];
export const rankOf=a=>Number(a?.system?.attributes?.rank?.value);
export const resourceLabel=r=>({action:'Ação Padrão',reaction:'Reação'})[r];
export const nameOf=t=>t?.name||t?.actor?.name||t?.texture?.src?.split('/').pop()||t?.id||'—';
export const escapeHtml=t=>String(t??'').replace(/[<>&"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const combatantFor=t=>list(globalThis.game?.combat?.combatants).find(cb=>
  (cb.tokenId??cb.token?.id)===t.id&&(cb.actor??cb.token?.actor)?.uuid===t.actor.uuid);
export const STATUS_RULES=Object.freeze({
  action:'Standard or Reaction',trigger:'O personagem é atacado.',duration:'Concentration',cost:'5 Focus',
  description:'O personagem troca condições com outra pessoa.',
  effect:'Escolha uma pessoa visível a até 2 espaços por Rank. Você pode trocar todas ou parte das condições elegíveis, inclusive em um único sentido. A troca dura enquanto você mantiver a concentração. Condições removidas ou expiradas durante a troca não voltam. O Mestre valida imunidades, duração e casos especiais.'
});
// The v272 entry shares Blink's text. Correct prepared data only, including old owned items.
// Do not rewrite documents, packs or customized descriptions.
export function prepareSwapStatus(i){
  if(kindOf(i)!=='status')return;
  const sys=i.system;
  if(/se teleporta para um espa.o desobstru.do/i.test(String(sys.effect)))Object.assign(sys,STATUS_RULES);
}
export function lot32RulesItem(i){
  if(kindOf(i)!=='status')return i;
  return {id:i.id,uuid:i.uuid,type:i.type,name:i.name,img:i.img,actor:i.actor,flags:i.flags,
    system:{...i.system,...STATUS_RULES}};
}
