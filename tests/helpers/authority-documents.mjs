// Simulated Foundry document broker: userId is supplied separately from data,
// exactly as createChatMessage/updateChatMessage hooks in v14. No socket mocks
// can turn a claimed requester into an authenticated document author.
export function authorityHarness(hooks=globalThis.Hooks){
  const listeners=new Map(),docs=[],results=[];
  const original=hooks?.on;
  globalThis.Hooks={...hooks,on(name,fn){
    listeners.set(name,[...(listeners.get(name)??[]),fn]);original?.call(hooks,name,fn);
  }};
  const emit=(name,...args)=>{for(const fn of listeners.get(name)??[])fn(...args);};
  let counter=0;
  function document(data){
    let done;const completion=new Promise(r=>done=r);
    const doc={...data,id:'internal'+(++counter),author:{id:data.flags['multiverse-d616'].authorityRequest.requesterId},
      completion,getFlag(s,k){return this.flags?.[s]?.[k]},async setFlag(s,k,value){
        this.flags[s][k]=value;results.push({doc,value});done(value);
      },async delete(){this.deleted=true;}};
    docs.push(doc);return doc;
  }
  function incoming(kind,payload,senderId,{requesterId=senderId,recipientId=game.user.id}={}){
    const doc=document({flags:{'multiverse-d616':{authorityRequest:{version:1,id:'req'+counter,kind,payload,
      requesterId,recipientId,expiresAt:Date.now()+120000}}}});
    emit('createChatMessage',doc,{},senderId);return doc;
  }
  function create(data){return Promise.resolve(document(data));}
  function deliver(doc,sender){emit('createChatMessage',doc,{},sender);}
  function reply(doc,sender,value=doc.getFlag('multiverse-d616','authorityResult')){
    emit('updateChatMessage',doc,{flags:{'multiverse-d616':{authorityResult:value}}},{},sender);
  }
  return {docs,results,incoming,create,deliver,reply,emit,listeners};
}
export const tick=()=>new Promise(r=>setImmediate(r));
