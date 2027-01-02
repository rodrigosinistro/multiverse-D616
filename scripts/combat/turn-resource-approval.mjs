/** GM-local, one-use exception for the exact pending combat transaction.
 * Chat flags are display metadata, never authorization. No ledger writes or
 * Focus/rolls happen while the GM decides. */
const S='multiverse-d616',FLAG='turnResourceApproval';
export const RESOURCE_APPROVAL_TIMEOUT=120000;
const pending=new Map();
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const labels={action:'Ação Padrão',reaction:'Reação',movement:'Movimento'};
const primary=()=>!!game.user?.isGM&&(game.users?.activeGM?.id??game.users?.find?.(u=>u.active&&u.isGM)?.id)===game.user.id;
const flag=m=>m?.getFlag?.(S,FLAG)??m?.flags?.[S]?.[FLAG];
function content(entry,status){
  return `<div class="m616-turn-resource-approval"><p><strong>Controle de Turno — autorização excepcional</strong></p><p><strong>${esc(entry.name)}</strong> · ${esc(entry.use)}<br>Recurso indisponível: <strong>${entry.resources.map(r=>esc(labels[r]??r)).join(' / ')}</strong>.</p>${entry.detail?'<p>'+esc(entry.detail)+'</p>':''}<p>${status}</p></div>`;
}
export async function requestTurnResourceApproval({combatant,user,payload,resources,use,detail='',valid,onPending,onDecision,timeout=RESOURCE_APPROVAL_TIMEOUT}){
  if(!primary()||!globalThis.ChatMessage?.create||!valid()||pending.has(payload.requestId))return false;
  // Do not accept a second copy of the same transaction, or a second
  // outstanding exception for the same combatant (e.g. double-click).
  if([...pending.values()].some(e=>e.combatId===payload.combatId&&e.combatantId===payload.combatantId))return false;
  const entry={id:payload.requestId,combatId:payload.combatId,combatantId:payload.combatantId,userId:user.id,
    name:combatant.name??combatant.actor?.name??'Personagem',use,resources:[...resources],detail,valid,expires:Date.now()+timeout};
  let resolve,timer;const decision=new Promise(r=>resolve=r);entry.resolve=resolve;entry.onDecision=onDecision;
  pending.set(entry.id,entry);
  try{
    onPending?.();
    const m=await ChatMessage.create({speaker:{alias:entry.name},whisper:[...new Set([game.user.id,user.id])],
      content:content(entry,'Aguardando o Mestre. A tentativa permanece pendente.'),
      flags:{[S]:{[FLAG]:{id:entry.id,expires:entry.expires,status:'pending'}}}});
    if(!m?.id)return false;
    entry.message=m;
    timer=setTimeout(()=>{if(!primary()){entry.settled=true;entry.resolve(false);return;}void decideTurnResourceApproval(m,false,'expired');},Math.max(0,entry.expires-Date.now()));
    const ok=await decision;
    return ok&&primary()&&Date.now()<=entry.expires&&valid();
  }finally{clearTimeout(timer);pending.delete(entry.id);}
}
export async function decideTurnResourceApproval(message,approve,reason='decision'){
  const data=flag(message),entry=pending.get(data?.id);
  if(!primary()||!entry||entry.message?.id!==message.id||entry.settled||data?.status!=='pending')return false;
  entry.settled=true;
  const valid=Date.now()<=entry.expires&&entry.valid();
  const ok=approve===true&&valid;
  const status=ok?'approved':reason==='expired'||!valid?'expired':'denied';
  const note=ok?'Autorizado pelo Mestre para esta tentativa. O sistema revalidará o contexto; apenas recursos ainda disponíveis serão debitados.':
    status==='expired'?'Solicitação expirada ou contexto alterado. Nenhum recurso foi consumido pela solicitação.':
    'Recusado pelo Mestre. Nenhum recurso foi consumido pela solicitação.';
  try{
    await message.update({content:content(entry,note),[`flags.${S}.${FLAG}`]:{...data,status}});
  }catch(error){console.warn('[D616] Autorização de recurso:',error);entry.resolve(false);return false;}
  // Only an actual, successfully published decision is reported to the
  // local movement tracker; a transport failure is not a GM refusal.
  try{entry.onDecision?.(status);}finally{entry.resolve(ok);}
  return ok;
}
export function registerTurnResourceApprovalHooks(hooks=globalThis.Hooks){
  hooks.on('renderChatMessageHTML',(message,html)=>{
    const data=flag(message),entry=pending.get(data?.id);
    if(!primary()||data?.status!=='pending')return;
    const root=html?.querySelector?.('.message-content');if(!root||root.querySelector('.m616-turn-resource-buttons'))return;
    const section=document.createElement('div');section.className='m616-turn-resource-buttons';root.append(section);
    if(!entry||entry.settled||Date.now()>entry.expires){section.textContent='Solicitação não está mais ativa. Solicite novamente.';return;}
    // The message can render during ChatMessage.create, before it returns.
    // Click validation still requires the final authenticated Message ID.
    for(const [label,approve] of [['Autorizar (Mestre)',true],['Recusar (Mestre)',false]]){
      const b=document.createElement('button');b.type='button';b.className='m616-gm-confirm';b.textContent=label;section.append(b);
      b.addEventListener('click',async()=>{for(const button of section.querySelectorAll('button'))button.disabled=true;
        try{await decideTurnResourceApproval(message,approve);}finally{for(const button of section.querySelectorAll('button'))button.disabled=false;}});
    }
  });
  hooks.on('deleteChatMessage',message=>{const entry=pending.get(flag(message)?.id);if(primary()&&entry?.message?.id===message.id&&!entry.settled){entry.settled=true;entry.resolve(false);}});
  // Don't wait two minutes if the combat has already moved on.
  hooks.on('updateCombat',()=>{if(primary())for(const entry of pending.values())if(entry.message&&!entry.settled&&!entry.valid())void decideTurnResourceApproval(entry.message,false,'expired');});
}
