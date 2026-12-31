/** Presentation index for exact ChatMessage relationships. Only matching IDs
 * are retained in Foundry; live document state/permissions remain authoritative.
 * Rebuild lazily when the world collection changes, update on document hooks. */
export function createChatKeyIndex(keyOf) {
  let collection, size, ready=false;
  const keys=new Map(), buckets=new Map(), fallback=new Map();
  const length=c=>c?.size??c?.length;
  function remove(id) {
    const key=keys.get(id);
    if(key===undefined)return false;
    const bucket=buckets.get(key);
    bucket.delete(id);
    if(!bucket.size)buckets.delete(key);
    keys.delete(id);fallback.delete(id);
    return true;
  }
  function put(doc,key) {
    if(!doc?.id||key==null)return false;
    let bucket=buckets.get(key);
    if(!bucket)buckets.set(key,bucket=new Set());
    bucket.add(doc.id);keys.set(doc.id,key);
    // Non-Foundry test/compatibility collections may lack get().
    if(typeof collection?.get!=='function')fallback.set(doc.id,doc);
    return true;
  }
  function ensure(c) {
    if(ready&&c===collection&&size===length(c))return;
    collection=c;size=length(c);ready=true;
    keys.clear();buckets.clear();fallback.clear();
    for(const doc of c?.contents??c?.values?.()??c??[])put(doc,keyOf(doc));
  }
  return {
    observe(c,doc,{deleted=false}={}) {
      const next=deleted?null:keyOf(doc);
      if(!ready||collection!==c)return next!=null;
      const previous=remove(doc?.id);
      const current=put(doc,next);
      size=length(c);
      return previous||current;
    },
    documents(c,key) {
      ensure(c);
      const docs=[];
      for(const id of buckets.get(key)??[]){
        const doc=typeof c?.get==='function'?c.get(id):fallback.get(id);
        if(doc&&keyOf(doc)===key)docs.push(doc);
      }
      return docs;
    }
  };
}
