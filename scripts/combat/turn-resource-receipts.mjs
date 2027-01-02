/** v0.3.11: authenticated, bank-local spend records. No extra Document write
 * on a normal debit: the receipt travels with the resource balances.
 * Retain recent revoked IDs across resets to reject replay after a rewind. */
export const RECEIPT_LIMIT=256;
export const spendRecords=state=>Array.isArray(state?.spendReceipts)?state.spendReceipts:[];
export function findSpendRecord(state,id){
  return typeof id==='string'&&id?spendRecords(state).find(r=>r.id===id):null;
}
export function recordSpend(state,before,payload,user,scope){
  const debits=Object.fromEntries(payload.resources.map(r=>[r,state[r+'Used']-before[r+'Used']]));
  const records=spendRecords(before);
  // Only evict old revoked records; never discard an active refundable debit.
  const kept=records.length>=RECEIPT_LIMIT?records.filter((r,i)=>!r.revoked||i>=records.length-RECEIPT_LIMIT+1):records;
  return {...state,spendReceipts:[...kept,{id:payload.requestId,userId:user.id,itemId:payload.itemId??null,
    position:payload.resourcePosition,movementPending:payload.deferMovementConcentration===true&&payload.resources.includes('movement'),sourceId:payload.spiderDodgeSourceId??null,debits,scope:scope??null,refunded:[],granted:false,revoked:false}]};
}
export function canRecordSpend(state,id){
  const records=spendRecords(state);
  return !findSpendRecord(state,id)&&(records.length<RECEIPT_LIMIT||records[0]?.revoked===true);
}
export function validRefundRecord(state,id,resource,user){
  const record=findSpendRecord(state,id);
  if(!record||record.revoked||(!user.isGM&&record.userId!==user.id)||record.refunded.includes(resource)||
    !Object.hasOwn(record.debits,resource)||!(record.debits[resource]>=0)||state[resource+'Used']<record.debits[resource])return null;
  return record;
}
export function markRefund(state,record,resource){
  return {...state,spendReceipts:spendRecords(state).map(r=>r.id===record.id?{...r,refunded:[...r.refunded,resource]}:r)};
}
export function markGrant(state,record){
  return {...state,spendReceipts:spendRecords(state).map(r=>r.id===record.id?{...r,granted:true,movementPending:false}:r)};
}
/** A manual GM decrement may remove a debit that had an automatic receipt.
 * Invalidate only receipts for the resource manually adjusted, conservatively. */
export function invalidateResourceReceipts(state,resource){
  return {...state,spendReceipts:spendRecords(state).map(r=>r.debits[resource]>0&&!r.refunded.includes(resource)?{...r,refunded:[...r.refunded,resource]}:r)};
}

export function markMovementFinalized(state,record){
  return {...state,spendReceipts:spendRecords(state).map(r=>r.id===record.id?{...r,movementPending:false}:r)};
}
