import {createChatKeyIndex} from './chat-key-index.mjs';
// Foundry v14 supplies the actual initiating user to create/updateDocument
// hooks. A generic system socket payload is not proof of that identity.
// Private, transient ChatMessages provide a server-permission-checked request
// channel without relying on socketlib or changing the existing chat UI.
const S='multiverse-d616', KEY='authorityRequest', RESULT='authorityResult';
const INTERNAL_CONTENT='Solicitação interna Multiverse-D616';
const CLEANUP_GRACE=600000, CLEANUP_INTERVAL=60000;
const handlers=new Map(), waiting=new Map(), processing=new Set(), seen=new WeakSet();
const flag=(doc,k)=>doc?.getFlag?.(S,k)??doc?.flags?.[S]?.[k];
const author=doc=>doc?.author?.id??doc?.user?.id??doc?._source?.author;
const user=id=>game.users?.get?.(id);
export const authorityGM=()=>globalThis.game?.users?.activeGM??globalThis.game?.users?.find?.(u=>u.active&&u.isGM)??null;
export const isAuthorityRequest=doc=>flag(doc,KEY)?.version===1;
const authorityDocuments=createChatKeyIndex(doc=>isAuthorityRequest(doc)?KEY:null);
// Cleanup is presentation/storage maintenance only. Never replay an expired
// operation, touch regular chat, or remove a locally in-flight request.
export async function sweepExpiredAuthorityMessages(now=Date.now()){
  if(!game?.user?.isGM||game.user.id!==authorityGM()?.id||!game.messages)return 0;
  const ns=game.multiverseD616??={};
  if(ns._authorityCleanupRunning)return 0;
  ns._authorityCleanupRunning=true;
  let removed=0;
  try{
    for(const doc of authorityDocuments.documents(game.messages,KEY)){
      if(game.user.id!==authorityGM()?.id)break;
      const q=flag(doc,KEY);
      const whisper=Array.from(doc.whisper??doc._source?.whisper??[],id=>id?.id??id);
      if(q?.version!==1||typeof q.id!=='string'||!q.id||typeof q.kind!=='string'||
        !Number.isFinite(q.expiresAt)||q.expiresAt>=now-CLEANUP_GRACE||
        !q.requesterId||!q.recipientId||author(doc)!==q.requesterId||
        (doc._source?.content??doc.content)!==INTERNAL_CONTENT||
        !whisper.includes(q.requesterId)||!whisper.includes(q.recipientId)||
        whisper.some(id=>id!==q.requesterId&&id!==q.recipientId)||
        processing.has(doc.id)||waiting.has(q.id)||typeof doc.delete!=='function')continue;
      // For a remote recipient, an unacknowledged request could still be
      // executing even past its timeout. Do not delete until that client
      // disconnects or publishes a final result. Local processing is tracked.
      if(q.recipientId!==game.user.id&&user(q.recipientId)?.active&&!flag(doc,RESULT))continue;
      try{await doc.delete();removed++;}
      catch(error){console.debug('[D616] Não foi possível limpar uma solicitação interna expirada.',error);}
    }
    return removed;
  }finally{ns._authorityCleanupRunning=false;}
}
function startAuthorityCleanup(ns){
  if(ns._authorityCleanupTimer!=null)return;
  const sweep=()=>{if(game.multiverseD616!==ns){clearInterval(ns._authorityCleanupTimer);ns._authorityCleanupTimer=null;return;}
    void sweepExpiredAuthorityMessages().catch(error=>console.warn('[D616] Limpeza de solicitações internas',error));};
  // At ready, the database collection is populated. The periodic check also
  // handles clients which become the primary GM after another GM disconnects.
  sweep();
  ns._authorityCleanupTimer=setInterval(sweep,CLEANUP_INTERVAL);
  ns._authorityCleanupTimer?.unref?.(); // Node regression harness, no-op in browser
}
export function registerAuthorityHandler(kind,handler){
  handlers.set(kind,handler);
  const ns=game.multiverseD616??={};
  if(ns._authorityDocumentsRegistered)return;
  ns._authorityDocumentsRegistered=true;
  Hooks.on('createChatMessage',(doc,_options,userId)=>{
    authorityDocuments.observe(game.messages,doc);
    const q=flag(doc,KEY),sender=user(userId);
    if(q?.version!==1||q.recipientId!==game.user?.id||q.requesterId!==userId||
      author(doc)!==userId||!sender?.active||!handlers.has(q.kind)||
      typeof q.id!=='string'||!q.id||q.id.length>128||
      !Number.isFinite(q.expiresAt)||q.expiresAt<Date.now()||q.expiresAt>Date.now()+300000||
      processing.has(doc.id)||seen.has(doc)||flag(doc,RESULT))return;
    processing.add(doc.id);seen.add(doc);
    void (async()=>{
      let response;
      try{response={ok:true,value:(await handlers.get(q.kind)(q.payload,sender))??null};}
      catch(e){response={ok:false,error:String(e?.message??e)};}
      try{await doc.setFlag(S,RESULT,{id:q.id,recipientId:sender.id,...response});}
      catch(e){console.warn('[D616] Solicitação concluída sem confirmação; confira a operação.',e);}
      finally{processing.delete(doc.id);}
    })();
  });
  Hooks.on('updateChatMessage',(doc,changes,_options,userId)=>{
    authorityDocuments.observe(game.messages,doc);
    // Require the actual update to carry the response, not merely an old flag
    // on the document. Only the originally addressed client may acknowledge.
    const result=changes?.flags?.[S]?.[RESULT]??changes?.[`flags.${S}.${RESULT}`];
    const q=flag(doc,KEY),entry=waiting.get(q?.id);
    if(!entry||!result||entry.target!==userId||result.id!==q.id||
      result.recipientId!==game.user?.id||!user(userId)?.active||
      (entry.documentId&&entry.documentId!==doc.id))return;
    waiting.delete(q.id);clearTimeout(entry.timer);
    if(result.ok)entry.resolve(result.value);
    else entry.reject(Error(result.error||'Solicitação recusada.'));
    // Deletion is cosmetic and never controls the result.
    void doc.delete?.().catch?.(()=>{});
  });
  Hooks.on('deleteChatMessage',doc=>authorityDocuments.observe(game.messages,doc,{deleted:true}));
  if(game.ready)startAuthorityCleanup(ns);
  else Hooks.once?.('ready',()=>startAuthorityCleanup(ns));
}
export async function requestAuthority(kind,payload,target=authorityGM(),{timeout=25000}={}){
  if(!target?.id||!target.active)throw Error('É necessário um cliente autorizado conectado.');
  if(target.id===game.user?.id){
    const handler=handlers.get(kind);
    if(!handler)throw Error('Operação indisponível.');
    return handler(payload,game.user);
  }
  const id=globalThis.foundry?.utils?.randomID?.(24)??globalThis.crypto?.randomUUID?.();
  if(!id)throw Error('Não foi possível identificar a solicitação.');
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{waiting.delete(id);reject(Error('Sem confirmação do cliente autorizado. Confira o estado antes de tentar novamente.'));},timeout);
    // A response can arrive before the local create promise resolves.
    const entry={target:target.id,timer,resolve,reject};waiting.set(id,entry);
    void (async()=>{
      try{
        const doc=await ChatMessage.create({
          content:INTERNAL_CONTENT,
          whisper:[...new Set([game.user.id,target.id])],
          flags:{[S]:{[KEY]:{version:1,id,kind,recipientId:target.id,requesterId:game.user.id,
            expiresAt:Date.now()+timeout,payload}}},
        });
        entry.documentId=doc?.id;
      }catch(e){if(waiting.delete(id)){clearTimeout(timer);reject(e);}}
    })();
  });
}
export function keyedQueue(){
  const jobs=new Map();
  return (key,operation)=>{
    const task=(jobs.get(key)??Promise.resolve()).catch(()=>{}).then(operation);
    jobs.set(key,task);
    const cleanup=()=>{if(jobs.get(key)===task)jobs.delete(key);};
    void task.then(cleanup,cleanup);
    return task;
  };
}
