import {chooseD616Dialog} from './dialog-v14.mjs';
import {list,flag,rankOf,costOf,resourceLabel,nameOf,escapeHtml as esc} from './lot32-state.mjs';
import {choicesFor,swapStatusCatalog,excludedSwapStatuses} from './lot32-swap.mjs';
import {objectSizes,tileAllowed,tileLabel,pickObjectDestination,reachTo,pointLabel,objectRange,snapshot} from './lot32-objects.mjs';

export function ask(title,content,read,label='Continuar'){
  return chooseD616Dialog({title,content,width:510,defaultAction:'ok',buttons:[
    {action:'ok',label,callback:b=>read(b.form.elements)},{action:'cancel',label:'Cancelar',value:null}]});
}
const opt=(id,text,selected=false)=>`<option value="${esc(id)}"${selected?' selected':''}>${esc(text)}</option>`;
const visible=t=>game.user.isGM||!t.hidden&&t.object?.visible!==false&&t.object?.isVisible!==false;
const canRead=a=>game.user.isGM||!!a?.testUserPermission?.(game.user,'OBSERVER')||a?.isOwner===true;
const ids=(f,name)=>Array.from(f[name]?.selectedOptions??[],x=>x.value);
function selectList(name,entries,defaults=[]){
  if(!entries.length)return '<p class="hint">Nenhuma opção elegível.</p>';
  return `<select name="${name}" multiple size="${Math.min(6,Math.max(2,entries.length))}" style="width:100%;height:auto">`+
    entries.map(e=>opt(e.id,e.label+(e.duration?' · '+e.duration:''),defaults.includes(e.id))).join('')+'</select>';
}
// Checkboxes represent actual selections, never an additional approval step.
function checkedIds(f,name){
  const field=f?.[name]??[];
  return (field.type==='checkbox'?[field]:Array.from(field)).filter(x=>x.checked).map(x=>x.value);
}
function statusList(name,entries,defaults=[]){
  if(!entries.length)return '<p class="hint">Nenhuma condição elegível ativa.</p>';
  return '<div style="display:grid;gap:4px;max-height:190px;overflow:auto;padding:4px 2px">'+
    entries.map(e=>`<label style="display:flex;align-items:center;gap:8px;padding:4px;cursor:pointer">
      <input type="checkbox" name="${name}" value="${esc(e.id)}"${defaults.includes(e.id)?' checked':''}>
      <span><strong>${esc(e.label)}</strong>${e.duration?`<small style="display:block;opacity:.8">${esc(e.duration)}</small>`:''}</span></label>`).join('')+'</div>';
}
const statusTip='<p class="hint">Marque as condições que deseja transferir. Você pode enviar, receber ou trocar nos dois sentidos. Só condições ativas e independentes são transferíveis.</p>';
function statusReference(){
  return `<details><summary>Quais condições são elegíveis? (19)</summary>
    <ul style="columns:2;padding-left:20px">${swapStatusCatalog().map(e=>`<li>${esc(e.label)}</li>`).join('')}</ul>
    <p class="hint">Vínculos com outros poderes, Concentração, Jinx, Agarrado e estados de Health/Focus não são transferidos automaticamente. O Mestre valida imunidades e duração.</p></details>`;
}
function statusSection(name,from,to,entries,defaults=[]){
  const excluded=excludedSwapStatuses(from.actor);
  return `<p><strong>${name==='give'?'Enviar':'Receber'} — ${esc(nameOf(from))} → ${esc(nameOf(to))} (${entries.length})</strong></p>${statusList(name,entries,defaults)}
    ${excluded.length?`<details><summary>Não transferíveis neste momento (${excluded.length})</summary>
      <ul style="max-height:125px;overflow:auto">${excluded.map(e=>`<li>${esc(e.label)} — ${esc(e.reason)}</li>`).join('')}</ul></details>`:''}`;
}
function desiredStatuses(wish){
  const raw=String(wish??'');
  if(!/^status:[0-9]+(?:,[0-9]+)*$/.test(raw))return [];
  const ids=new Set(raw.slice(7).split(','));
  return swapStatusCatalog().filter(e=>ids.has(e.id));
}
const selectTip='<p class="hint">Use Ctrl ou ⌘ para marcar ou desmarcar várias opções. Uma das listas pode ficar vazia.</p>';
const heading=(a,b)=>`<p><b>${esc(nameOf(a))} → ${esc(nameOf(b))}</b></p>`;
const hint=k=>k==='items'?'Escolha os objetos soltos. Armas e itens retornam com o fim da concentração.':
  'Escolha as condições. O Mestre confere imunidades e duração. Efeitos vinculados a outros poderes ficam com o Mestre.';
export async function chooseSwap(c,targets,dialog=ask){
  const {item,req,source,a}=c,k=req.kind;
  const ts=targets.filter(visible),marked=new Set(list(game.user?.targets).map(t=>t.document?.id??t.id));
  if(!ts.length)throw Error('Nenhum outro personagem visível nesta cena.');
  const selected=await dialog(item.name,`<p>${costOf(k)} Focus · Concentração · ${2*rankOf(a)} espaços por padrão</p>
    <label>Recurso <select name="resource">${opt('action','Ação Padrão')}${opt('reaction','Reação ao ser atacado')}</select></label>
    <label>Alvo <select name="targetId">${ts.map(t=>opt(t.id,nameOf(t),marked.has(t.id))).join('')}</select></label>`,
    f=>({resource:f.resource.value,targetId:f.targetId.value}));
  if(!selected)return null;
  const target=ts.find(t=>t.id===selected.targetId);
  if(!target)throw Error('Selecione o alvo.');
  const defer=!canRead(target.actor),own=choicesFor(a,k);
  const other=defer?[]:choicesFor(target.actor,k);
  const status=k==='status';
  const choice=await dialog(item.name,status?
    `${statusTip}${statusSection('give',source,target,own)}
    ${defer?`<p><strong>Receber — ${esc(nameOf(target))} → ${esc(nameOf(source))}</strong></p>
      <p>Ficha privada. Marque as condições que deseja receber. Esta lista é apenas uma referência, não revela quais estão ativas. O Mestre verá as condições reais e confirmará.</p>
      ${statusList('desired',swapStatusCatalog())}`:statusSection('take',target,source,other)}
    ${statusReference()}`:
    `<p>${hint(k)}</p>${selectTip}
    ${heading(source,target)}${selectList('give',own)}
    ${heading(target,source)}${defer?`<p>O Mestre fará a seleção na ficha do alvo. Indique o que deseja receber.</p>
    <input name="wish" type="text" maxlength="160" placeholder="Ex. a arma na mão direita" style="width:100%">`:selectList('take',other)}`,
    f=>{
      if(!status)return {give:ids(f,'give'),take:ids(f,'take'),wish:f.wish?.value?.trim()??''};
      const desired=checkedIds(f,'desired');
      return {give:checkedIds(f,'give'),take:checkedIds(f,'take'),
        wish:defer&&desired.length?'status:'+desired.join(','):''};
    },'Solicitar ao Mestre');
  if(!choice)return null;
  if(!choice.give.length&&!choice.take.length&&!choice.wish)throw Error('Selecione o que será trocado.');
  return {...selected,...choice,defer};
}
export async function chooseObject(c,dialog=ask,pick=pickObjectDestination){
  const {scene,source,item}=c;
  const tiles=list(scene.tiles).filter(t=>tileAllowed(t)&&visible(t))
    .sort((a,b)=>reachTo(scene,source,a)-reachTo(scene,source,b));
  const selection=await dialog(item.name,`<p>Ação Padrão · 10 Focus · até ${objectRange(item)} espaços</p>
    <label>Objeto <select name="tileId">${tiles.map(t=>opt(t.id,tileLabel(t))).join('')}${opt('','Objeto sem Tile')}</select></label>
    <label>Nome do objeto sem Tile <input name="objectName" type="text" maxlength="120"></label>
    <label>Elevação do destino <input type="number" name="elevation" value="${Number(source.elevation??0)}" step="any"></label>
    <p>O objeto acompanha o personagem na mesma posição relativa. O Mestre pode incluir Tiles anexos.</p>`,
    f=>({tileId:f.tileId.value||null,objectName:f.objectName.value.trim(),elevation:Number(f.elevation.value)}),'Escolher destino');
  if(!selection)return null;
  const {tileId,objectName,elevation}=selection,tile=tiles.find(t=>t.id===tileId);
  if(!Number.isFinite(elevation)||!tile&&!objectName)throw Error('Indique o objeto e a elevação.');
  const point=await pick(scene,source,tile,elevation);
  return point?{resource:'action',tileId,objectName:tile?'':objectName,point}:null;
}
function warnings(w){
  return w.length?`<p role="alert"><strong>Confira o alcance.</strong> ${esc(w.join(' '))} Ao aprovar, você autoriza esta exceção.</p>`:'';
}
export async function approveSwap(c,p,dialog=ask){
  const {req:r,source,item}=c,t=p.target,k=r.kind;
  const options=p.other.filter(e=>r.defer||r.take.includes(e.id));
  const own=p.own.filter(e=>r.give.includes(e.id));
  const status=k==='status',desired=status?desiredStatuses(r.wish):[];
  const gmChoices=r.defer?`<p>Pedido do jogador — ${esc(desired.length?desired.map(e=>e.label).join(', '):r.wish||(status?'nenhuma condição do alvo':'nenhum item do alvo'))}</p>`:'';
  const defaults=status&&r.defer&&desired.length?options.filter(e=>desired.some(d=>d.status===e.status)).map(e=>e.id):r.take;
  const note=k==='items'?`<p>Valide linha de visão, posse e se os objetos estão soltos. Os poderes vinculados acompanham o equipamento.</p>
     <label>Alvo <select name="consent">${opt('resist','Relutante · Ego contra Vigilância '+(p.defense||'—'))}${opt('willing','Voluntário · sem teste')}</select></label>`:
     '<p>Valide linha de visão, imunidades e contagem restante. Desmarque condições que não possam ser recebidas.</p>';
  return dialog(item.name+' — aprovação do Mestre',`<p>${esc(resourceLabel(r.resource))} · ${costOf(k)} Focus · distância ${p.distance.toFixed(1)} de ${p.maximum} espaços.</p>
    ${r.resource==='reaction'?'<p>Confirme que o usuário está sendo atacado.</p>':''}${warnings(p.warnings)}${note}
    ${status?`${statusTip}${statusSection('give',source,t,own,r.give)}
      ${gmChoices}${statusSection('take',t,source,options,defaults)}${statusReference()}`:
      `${selectTip}${heading(source,t)}${selectList('give',own,r.give)}
      ${heading(t,source)}${gmChoices}${selectList('take',options,r.take)}`}`,
    f=>({approved:true,give:status?checkedIds(f,'give'):ids(f,'give'),
      take:status?checkedIds(f,'take'):ids(f,'take'),resist:k==='items'&&f.consent.value==='resist'}),'Aprovar');

}
export async function approveObject(c,p,dialog=ask){
  const {scene,req:r,a,item}=c;
  const extra=r.tileId?list(scene.tiles).filter(t=>t.id!==r.tileId&&tileAllowed(t)):[];
  const attachmentsAtApproval=new Map(extra.map(t=>[t.id,snapshot(t)]));
  const size=p.known?`<p>Tamanho registrado · ${esc(p.known)}</p>`:
    `<label>Tamanho do objeto <select name="size">${objectSizes(a).map(s=>opt(s,s,s==='average')).join('')}</select></label>`;
  const conflicts=p.conflicts.length?`<p>Destino ocupado por ${esc(p.conflicts.join(', '))}.</p>
    <label>Espaço <select name="overlap">${opt('block','Ocupado · cancelar')}${opt('allow','Livre · sobreposição apenas visual')}</select></label>`:'';
  const attachments=extra.length?`<p>Tiles presos ou dentro do objeto (opcional). Selecione apenas os que devem acompanhar o salto.</p>
    ${selectList('extra',extra.map(t=>({id:t.id,label:tileLabel(t)})))}`:'';
  const res=await dialog(item.name+' — aprovação do Mestre',`<p><b>${esc(r.tileId?tileLabel(p.tiles[0].t):p.objectName)}</b> · 10 Focus · Ação Padrão</p>
    <p>Destino ${esc(pointLabel(r.point))} · ${p.distance.toFixed(1)} de ${p.maximum} espaços.</p>
    <p>${r.tileId?'Distância ao objeto de '+p.gap.toFixed(1)+' espaços.':'Sem Tile. Valide que o objeto está ao alcance. Apenas o token será movido.'}
    Confira o tamanho (até +${rankOf(a)} categorias) e se o destino está livre, visível ou já visitado.</p>
    ${warnings(p.warnings)}${size}${conflicts}${attachments}`,
    f=>({approved:true,size:p.known??f.size?.value,attachments:ids(f,'extra'),allowOverlap:f.overlap?.value==='allow'}),'Aprovar');
  if(!res||p.conflicts.length&&!res.allowOverlap)return null;
  res.attachmentPositions=res.attachments.map(id=>attachmentsAtApproval.get(id));
  return res;
}
