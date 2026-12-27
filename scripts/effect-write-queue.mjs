/** Serialize cooperating GM condition writers for each exact Actor document. */
const pending=new Map();
export function withActorEffectWrite(actor,write){
  const key=actor?.uuid??actor;
  const task=(pending.get(key)??Promise.resolve()).catch(()=>{}).then(write);
  pending.set(key,task);
  const clear=()=>{if(pending.get(key)===task)pending.delete(key);};
  task.then(clear,clear);
  return task;
}
export function deleteLiveEffects(actor,ids){
  return withActorEffectWrite(actor,async()=>{
    const live=[...new Set(ids)].filter(id=>Array.from(actor.effects?.contents??actor.effects?.values?.()??actor.effects??[]).some(e=>e.id===id));
    if(live.length)await actor.deleteEmbeddedDocuments('ActiveEffect',live);
    return live.length;
  });
}
