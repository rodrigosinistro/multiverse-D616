import {lightningItemPatch} from '../combat/lightning-actions.mjs';
const values=c=>Array.from(c?.contents??c?.values?.()??c??[]);
export async function migrateLightningItems(game=globalThis.game){
  if(!game?.user?.isGM||game.users?.find?.(u=>u.active&&u.isGM)?.id!==game.user.id)return 0;
  const items=[...values(game.items),...values(game.actors).flatMap(a=>values(a.items))];
  for(const scene of values(game.scenes))for(const token of values(scene.tokens))if(token.actorLink===false&&token.actor)items.push(...values(token.actor.items));
  let count=0;
  for(const item of new Set(items)){
    const patch=lightningItemPatch(item);
    if(!patch)continue;
    try{await item.update(patch);count++;}catch(error){console.warn('[D616] Lightning Actions: não foi possível atualizar a descrição de um item:',error);}
  }
  return count;
}
Hooks.once('ready',()=>void migrateLightningItems().catch(console.warn));
Hooks.on('preCreateItem',item=>{const patch=lightningItemPatch(item);if(patch)item.updateSource(patch);});
