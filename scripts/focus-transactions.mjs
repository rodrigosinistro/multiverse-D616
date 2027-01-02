import {focusAvailable,validateFocusSpend} from './focus-cost.mjs';

// Independent Actor-keyed queues for the two resources. Every participant in
// a transaction must read the live value only after acquiring its lock.
// Never hold a resource lock while requesting another client's authorization.
const queues=new Map();
export function withResourceLock(actor,resource,callback){
  const identity=actor?.uuid??actor?.id;
  if(!identity||!['health','focus'].includes(resource))return Promise.reject(Error('Actor ou recurso sem identidade.'));
  const key=JSON.stringify([identity,resource]);
  const prev=queues.get(key)??Promise.resolve();
  const job=prev.catch(()=>{}).then(callback);
  queues.set(key,job);
  const finish=()=>{if(queues.get(key)===job)queues.delete(key);};
  void job.then(finish,finish);
  return job;
}
export const withFocusLock=(actor,callback)=>withResourceLock(actor,'focus',callback);
export const withHealthLock=(actor,callback)=>withResourceLock(actor,'health',callback);

const SYSTEM='multiverse-d616', RECEIPT_FLAG='focusTransactionReceipts';
const RECEIPT_PATH=`flags.${SYSTEM}.${RECEIPT_FLAG}`;
const MAX_RECEIPTS=2048;
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=128;
function receiptList(actor){
  const stored=actor.getFlag?.(SYSTEM,RECEIPT_FLAG)??actor.flags?.[SYSTEM]?.[RECEIPT_FLAG];
  return Array.isArray(stored)?stored:[];
}
export async function applyFocusTransaction(actor,request,user){
  if(actor?.type==='rankx')return false;
  if(!actor||!user?.id||(!user.isGM&&!actor.testUserPermission?.(user,3)&&!(user.id===globalThis.game?.user?.id&&actor.isOwner)))return false;
  if(!validId(request?.id))return false;
  const writer=globalThis.game?.user?.id;
  return withFocusLock(actor,async()=>{
    const active=globalThis.game?.users?.activeGM;
    if(writer&&(globalThis.game?.user?.id!==writer||(active&&active.id!==writer)))return false;
    const receipts=receiptList(actor);
    if(request.operation==='debit'){
      if(receipts.some(entry=>entry?.id===request.id))return false;
      const amount=Number(request.amount);
      if(!validateFocusSpend(actor,amount).ok)return false;
      // Persist the receipt and the debit in ONE document update. A different
      // primary GM (or a reloaded client) reads the same Actor ledger.
      const next=[...receipts,{id:request.id,amount,userId:user.id,refunded:false}].slice(-MAX_RECEIPTS);
      const changes={[RECEIPT_PATH]:next};
      if(amount)changes['system.focus.value']=focusAvailable(actor)-amount;
      await actor.update(changes);
      return true;
    }
    if(request.operation==='refund'){
      if(!validId(request.spendId))return false;
      const index=receipts.findIndex(entry=>entry?.id===request.spendId);
      const entry=receipts[index];
      if(!entry||entry.refunded!==false||!Number.isSafeInteger(entry.amount)||entry.amount<0||
         (!user.isGM&&entry.userId!==user.id))return false;
      // Keep the refunded receipt as a replay tombstone; do not mutate the
      // stored object before the update succeeds.
      const next=receipts.map((record,i)=>i===index?{...record,refunded:true}:record);
      const changes={[RECEIPT_PATH]:next};
      if(entry.amount)changes['system.focus.value']=Number(actor.system.focus.value)+entry.amount;
      await actor.update(changes);
      return true;
    }
    return false;
  });
}
const newId=()=>globalThis.foundry?.utils?.randomID?.()??globalThis.crypto?.randomUUID?.();
export async function debitFocus(actor,amount){
  if(!Number(amount))return Number(amount)===0?{amount:0}:null;
  const id=newId();
  if(!id)return null;
  const request={id,operation:'debit',amount:Number(amount)};
  const gateway=globalThis.game?.multiverseD616?.turnTracker?.requestFocusTransaction;
  const user=globalThis.game?.user;
  const ok=gateway?await gateway(actor,request):await applyFocusTransaction(actor,request,user);
  return ok?{id,amount:Number(amount),actorUuid:actor.uuid??actor.id}:null;
}
export async function refundFocus(actor,receipt){
  if(!receipt)return false;
  if(receipt.amount===0)return true;
  if(receipt.actorUuid!==(actor.uuid??actor.id)||!receipt.id)return false;
  const request={id:newId(),operation:'refund',spendId:receipt.id};
  const gateway=globalThis.game?.multiverseD616?.turnTracker?.requestFocusTransaction;
  return gateway?gateway(actor,request):applyFocusTransaction(actor,request,globalThis.game?.user);
}
