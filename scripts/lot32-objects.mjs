/** Teleport Object. Translate the wearer and selected scenery without a movement allowance. */
import {flag,list,rankOf,nameOf} from './lot32-state.mjs';
import {powerDisrupted,copiedPowerUsable,dampenFactor} from './power-control-rules.mjs';
import {sizeEligible} from './native-priority-lot7.mjs';
import {effectiveActorTokenSize,TOKEN_SIZE_DIMENSIONS} from './token-size.mjs';
import {entityGap} from './native-priority-lot18.mjs';
import {destinationConflicts,moveTokens,teleportPickPoint} from './native-priority-lot23.mjs';
import {tagActive,TAG_FLAG} from './temporal-powers.mjs';
import {captureCanvasCircle,canvasPointerPosition} from './elemental-draw-pointer.mjs';

const grid=s=>Number(s.grid?.size)||100;
const pos=t=>({x:Number(t.x),y:Number(t.y),elevation:Number(t.elevation??0)});
const valid=p=>!!p&&[p.x,p.y,p.elevation].every(Number.isFinite);
export const pointLabel=p=>`(${Math.round(p.x)}, ${Math.round(p.y)}) · elevação ${p.elevation}`;
const sizeKeys=Object.keys(TOKEN_SIZE_DIMENSIONS);
export const objectSizes=a=>sizeKeys.filter(k=>sizeEligible(effectiveActorTokenSize(a),k,rankOf(a)));
export const centerOf=(scene,t)=>({x:Number(t.x)+t.width*grid(scene)/2,y:Number(t.y)+t.height*grid(scene)/2,elevation:Number(t.elevation??0)});
export function spaces(s,a,b){
  const n=Math.hypot((a.x-b.x)/grid(s),(a.y-b.y)/grid(s),(a.elevation-b.elevation)/(Number(s.grid?.distance)||5));
  if(!Number.isFinite(n))throw Error('Posição inválida.');
  return n;
}
export const snapshot=t=>[t.id,t.actor?.uuid??null,t.x,t.y,t.width,t.height,t.elevation??0,t.rotation??0,t.hidden===true,t.locked===true];
export const tileAllowed=t=>!!t&&!t.locked&&!flag(t,'nativeLot23Portal')&&!flag(t,'nativeLot24Object')&&
  !tagActive(flag(t,TAG_FLAG),globalThis.game?.combat)&&valid(pos(t))&&Number(t.width)>0&&Number(t.height)>0;
export const tileLabel=t=>`${nameOf(t)} · ${Math.round(t.x)}, ${Math.round(t.y)}`;
export const reachTo=(scene,source,t)=>entityGap(scene,{kind:'token',id:source.id},{kind:'tile',id:t.id});
export function objectRange(item,combat=globalThis.game?.combat){
  const a=item.actor,far=list(a.items).some(i=>i.type==='power'&&i.system?.powerSet==='Teleportation'&&
    i.name==='Teleport 2'&&!powerDisrupted(i)&&copiedPowerUsable(i));
  return rankOf(a)*(combat?.started?10:far?1000:100)*dampenFactor(item);
}
function translate(p,delta){return {x:p.x+delta.x,y:p.y+delta.y,elevation:p.elevation+delta.elevation};}
export function objectPlan(c,{attachments=[],size=null}={}){
  const {req:r,scene,source,item,a}=c,p=r.point,origin=centerOf(scene,source);
  if(!valid(p)||!Array.isArray(attachments)||attachments.some(id=>typeof id!=='string'))throw Error('Destino ou anexos inválidos.');
  const distance=spaces(scene,origin,p);
  if(distance<1e-6)throw Error('Escolha um destino diferente da origem.');
  const delta={x:p.x-origin.x,y:p.y-origin.y,elevation:p.elevation-origin.elevation};
  const move={t:source,p:translate(pos(source),delta),before:pos(source)};
  const conflicts=new Set(destinationConflicts(scene,[move]));
  const ids=r.tileId===null?[]:[r.tileId,...attachments];
  if(!ids.length&&(attachments.length||typeof r.objectName!=='string'||!r.objectName.trim()||r.objectName.length>120)||
     ids.length!==new Set(ids).size)throw Error('Identifique o objeto e seus anexos sem repetições.');
  const tiles=ids.map(id=>{
    const t=scene.tiles?.get(id);
    if(!tileAllowed(t))throw Error('Objeto inexistente, protegido ou indisponível.');
    const next=translate(pos(t),delta);
    // Bounding box of a rotated Tile. Decorations on the same object may overlap.
    const theta=(Number(t.rotation)||0)*Math.PI/180,co=Math.abs(Math.cos(theta)),si=Math.abs(Math.sin(theta));
    const w=t.width*co+t.height*si,h=t.width*si+t.height*co;
    const box={id:'tile-'+id,width:w/grid(scene),height:h/grid(scene)};
    const top={...next,x:next.x+(t.width-w)/2,y:next.y+(t.height-h)/2};
    const view={grid:scene.grid,dimensions:scene.dimensions,tokens:list(scene.tokens).filter(x=>x.id!==source.id)};
    for(const n of destinationConflicts(view,[{t:box,p:top}]))conflicts.add(n);
    return {t,before:pos(t),p:next};
  });
  const main=tiles[0]?.t,known=flag(main,'nativeResizeObjectSize'),category=known??size??null;
  if(category&&!objectSizes(a).includes(category))throw Error('O objeto excede o tamanho permitido pelo Rank.');
  const gap=main?reachTo(scene,source,main):null,reach=Number(a.system?.reach??1),maximum=objectRange(item);
  if(!Number.isFinite(reach)||main&&!Number.isFinite(gap))throw Error('Não foi possível medir o alcance.');
  const warnings=[];
  if(gap>reach+1e-6)warnings.push(`Objeto fora do Reach (${gap.toFixed(1)} de ${reach} espaços).`);
  if(distance>maximum+1e-6)warnings.push(`Destino fora do alcance (${distance.toFixed(1)} de ${maximum} espaços).`);
  return {move,tiles,conflicts:[...conflicts],warnings,known,category,maximum,distance,gap,reach,
    objectName:main?nameOf(main):r.objectName.trim()};
}
const samePos=(d,p)=>!!d&&['x','y','elevation'].every(k=>Math.abs(Number(d[k]??0)-p[k])<1e-5);
async function writeTiles(scene,tiles){
  if(!tiles.length)return;
  const result=await scene.updateEmbeddedDocuments('Tile',tiles.map(({t,p})=>({_id:t.id,...p})),{animate:false});
  if(result?.length!==tiles.length||tiles.some(({t,p})=>!samePos(scene.tiles.get(t.id),p)))
    throw Error('O Foundry não confirmou o deslocamento de todos os objetos.');
}
export async function teleportObject(scene,plan,{allowOverlap=false,move=moveTokens,verify=()=>{}}={}){
  if(plan.conflicts.length&&!allowOverlap)throw Error('Destino ocupado. Confira a sobreposição.');
  const m=plan.move,sameToken=p=>samePos(scene.tokens.get(m.t.id),p);
  if(!sameToken(m.before)||plan.tiles.some(x=>!samePos(scene.tiles.get(x.t.id),x.before)))throw Error('Origem alterada.');
  try{
    await writeTiles(scene,plan.tiles);
    verify();
    if(!sameToken(m.before))throw Error('O personagem mudou de posição.');
    await move(scene,[m],{allowOverlap});
    if(!sameToken(m.p))throw Error('O deslocamento do personagem foi recusado.');
  }catch(error){
    const failures=[];
    if(sameToken(m.p))try{await move(scene,[{t:m.t,p:m.before}],{allowOverlap:true});}catch(e){failures.push(e);}
    const changed=plan.tiles.filter(x=>samePos(scene.tiles.get(x.t.id),x.p));
    try{await writeTiles(scene,changed.map(x=>({...x,p:x.before})));}catch(e){failures.push(e);}
    if(failures.length)throw Error('Movimento interrompido. O Mestre precisa verificar as posições de origem.');
    throw error;
  }
}

// Local preview follows the cursor. It never creates documents or discloses hidden blockers.
export async function pickObjectDestination(scene,source,tile,elevation){
  const app=globalThis.canvas?.app,view=app?.canvas??app?.view,stage=globalThis.canvas?.stage;
  if(!view||!stage||canvas.scene?.id!==scene.id)throw Error('Abra a cena do personagem.');
  const g=grid(scene),origin=centerOf(scene,source);
  const draw=globalThis.PIXI?.Graphics?new PIXI.Graphics():null;
  if(draw){draw.eventMode='none';stage.addChild(draw);}
  const preview=pt=>{
    const p=teleportPickPoint(scene,pt,elevation);
    if(!draw||!p)return;
    draw.clear();
    const r=Math.max(source.width,source.height)*g/2;
    const x=Number(tile?.x)+p.x-origin.x,y=Number(tile?.y)+p.y-origin.y;
    if(typeof draw.circle==='function'){
      draw.circle(p.x,p.y,r).fill({color:0x2484ed,alpha:.23}).stroke({color:0xb5e6ff,width:2});
      if(tile)draw.rect(x,y,tile.width,tile.height).fill({color:0xffb543,alpha:.18}).stroke({color:0xffc65d,width:2});
    }else{
      draw.lineStyle(2,0xb5e6ff).beginFill(0x2484ed,.23).drawCircle(p.x,p.y,r).endFill();
      if(tile)draw.lineStyle(2,0xffc65d).beginFill(0xffb543,.18).drawRect(x,y,tile.width,tile.height).endFill();
    }
  };
  const follow=e=>preview(canvasPointerPosition(e,{view,renderer:app.renderer,stage}));
  ui.notifications?.info?.('Clique no destino do personagem. Esc cancela.');
  try{
    document.addEventListener('pointermove',follow,true);
    const p=await new Promise(resolve=>captureCanvasCircle({view,renderer:app.renderer,stage,doc:document,win:window,
      hooks:Hooks,onFinish:resolve,onCancel:()=>resolve(null)}));
    return teleportPickPoint(scene,p,elevation);
  }finally{document.removeEventListener('pointermove',follow,true);draw?.destroy?.();}
}
