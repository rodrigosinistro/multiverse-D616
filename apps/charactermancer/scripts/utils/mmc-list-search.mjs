/** View-local search: lower-case text once, lazy-create reusable rows, and
 * replace list children only if the visible item sequence actually changes.
 * A new application render gets a new view; no persistent DOM or timer cache.
 */
export function createMmcLookup(items=[], {description=false,trimNames=false}={}) {
  const byId=new Map(), byName=new Map();
  const entries=items.map(item=>{
    const name=String(item?.name||'').toLowerCase();
    const key=trimNames?name.trim():name;
    if(!byId.has(item?._id))byId.set(item?._id,item);
    if(!byName.has(key))byName.set(key,item);
    return {item,key,desc:description?String(item?.system?.description||'').toLowerCase():''};
  });
  return {
    byId,byName,
    search(query=''){
      const q=String(query||'').toLowerCase();
      return entries.filter(e=>e.key.includes(q)||(description&&e.desc.includes(q))).map(e=>e.item);
    }
  };
}

export function createMmcListView(list,lookup,buildRow,{accept=()=>true}={}){
  const cache=new Map();
  let previous=null;
  return query=>{
    const visible=lookup.search(query).filter(accept);
    if(previous&&visible.length===previous.length&&visible.every((item,i)=>item===previous[i]))return false;
    const scroll=list.scrollTop;
    const nodes=visible.map(item=>{
      if(!cache.has(item))cache.set(item,buildRow(item));
      return cache.get(item);
    });
    list.replaceChildren(...nodes);
    list.scrollTop=scroll;
    previous=visible;
    return true;
  };
}

/** One listener per action instead of one per generated button. */
export function bindMmcListAction(root,attribute,handler){
  root.addEventListener('click',event=>{
    const button=event.target?.closest?.('['+attribute+']');
    if(!button||!root.contains(button)||button.disabled)return;
    handler(event,button);
  });
}
