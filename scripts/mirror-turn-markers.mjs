/** Mirror Images: replicate the native turn marker locally, never create Combatants or write documents. */
import {LOT24_IMAGE,lot24Flag,lot24All} from './lot24-state.mjs';

export function mirrorMarkerGroups(scene){
 const groups=new Map();
 for(const doc of lot24All(scene?.tokens)){
  const link=lot24Flag(doc,LOT24_IMAGE);
  if(link?.selfImages===false||link?.kind!=='mirror'||link.sceneId!==scene.id||doc.id===link.sourceId)continue;
  const source=scene.tokens.get?.(link.sourceId);
  if(!source||lot24Flag(source,LOT24_IMAGE))continue;
  if(!groups.has(source.id))groups.set(source.id,{source,images:[]});
  groups.get(source.id).images.push(doc);
 }
 return groups;
}
const visible=t=>!!t&&!t.destroyed&&t.visible!==false&&t.isVisible!==false;
const copyPoint=(dst,src)=>{if(dst&&src)dst.set(src.x,src.y);};
function discard(sprite){if(!sprite||sprite.destroyed)return;sprite.parent?.removeChild(sprite);sprite.destroy({children:true,texture:false,baseTexture:false,textureSource:false});}

/** Copies share the native texture and inherit its parent's transforms. Relative offsets
 * are converted into the marker parent's space, including animated rotation/scale. */
export function mirrorMarkerOffset(stage,parent,source,image){
 const a=parent.toLocal(stage.toGlobal(source.center)),b=parent.toLocal(stage.toGlobal(image.center));
 return {x:b.x-a.x,y:b.y-a.y};
}
export function createMirrorMarkerRenderer({makeSprite=texture=>new globalThis.PIXI.Sprite(texture)}={}){
 const active=new Map();
 function restore(entry){if(entry?.suppressed&&!entry.mesh.destroyed)entry.mesh.renderable=entry.originalRenderable;if(entry)entry.suppressed=false;}
 function clear(id){const entry=active.get(id);if(!entry)return;restore(entry);for(const sprite of entry.sprites.values())discard(sprite);active.delete(id);}
 function reset(){for(const id of [...active.keys()])clear(id);}
 function render(groups,stage,turnMarkers){
  for(const id of [...active.keys()])if(!groups.has(id))clear(id);
  for(const [id,{source,images}] of groups){
   const real=source.object,marker=real?.turnMarker,mesh=marker?.mesh;
   // Native layer decides whose turn it is, including any special combat phases.
   if(!marker||!mesh||mesh.destroyed||marker.destroyed||marker.visible===false||mesh.visible===false||!visible(real)||(turnMarkers?.has&&!turnMarkers.has(real))){clear(id);continue;}
   let entry=active.get(id);
   if(entry?.mesh!==mesh){clear(id);entry={mesh,sprites:new Map(),suppressed:false,originalRenderable:mesh.renderable};active.set(id,entry);}
   if(!entry.suppressed&&mesh.renderable===false){clear(id);continue;}
   const targets=images.filter(d=>visible(d.object));
   const wanted=new Set(targets.map(d=>d.id));
   for(const [key,sprite] of entry.sprites)if(!wanted.has(key)){discard(sprite);entry.sprites.delete(key);}
   try{
    if(!mesh.texture||!mesh.parent||!stage?.toGlobal||!mesh.parent.toLocal)throw Error('Native marker unavailable');
    for(const doc of targets){
     let sprite=entry.sprites.get(doc.id);
     if(!sprite||sprite.destroyed||sprite.parent!==mesh.parent){discard(sprite);sprite=makeSprite(mesh.texture);sprite.eventMode='none';sprite.interactiveChildren=false;mesh.parent.addChild(sprite);entry.sprites.set(doc.id,sprite);}
     const offset=mirrorMarkerOffset(stage,mesh.parent,real,doc.object);
     if(!Number.isFinite(offset.x)||!Number.isFinite(offset.y))throw Error('Invalid marker position');
     if(sprite.texture!==mesh.texture)sprite.texture=mesh.texture;
     copyPoint(sprite.anchor,mesh.anchor);copyPoint(sprite.scale,mesh.scale);copyPoint(sprite.skew,mesh.skew);copyPoint(sprite.pivot,mesh.pivot);
     sprite.position.set(mesh.position.x+offset.x,mesh.position.y+offset.y);
     sprite.rotation=mesh.rotation;sprite.alpha=mesh.alpha;sprite.tint=mesh.tint;sprite.blendMode=mesh.blendMode;sprite.zIndex=mesh.zIndex;
     sprite.visible=true;sprite.renderable=true;
    }
    restore(entry);
   }catch(_error){
    // Fail closed: never leave only the real token marked if replicas cannot draw.
    for(const sprite of entry.sprites.values())discard(sprite);entry.sprites.clear();
    if(!entry.suppressed){entry.originalRenderable=mesh.renderable;entry.suppressed=true;}mesh.renderable=false;
   }
  }
 }
 return {render,reset};
}

export function registerMirrorTurnMarkers(hooks=globalThis.Hooks){
 const renderer=createMirrorMarkerRenderer();let groups=new Map(),ticker=null;
 const tick=()=>{const c=globalThis.canvas;renderer.render(groups,c?.stage,c?.tokens?.turnMarkers);};
 const stop=()=>{ticker?.remove(tick);ticker=null;renderer.reset();groups=new Map();};
 const rebuild=()=>{
  const c=globalThis.canvas;if(!c?.ready){stop();return;}
  groups=mirrorMarkerGroups(c.scene);
  if(!groups.size){stop();return;}
  const next=c.app?.ticker;if(ticker!==next){ticker?.remove(tick);ticker=next??null;ticker?.add(tick,undefined,-10);}
  tick();
 };
 for(const event of ['canvasReady','createToken','deleteToken','drawToken','updateCombat','deleteCombat'])hooks.on(event,rebuild);
 hooks.on('canvasTearDown',stop);
 rebuild();
}
