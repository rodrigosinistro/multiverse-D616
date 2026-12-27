/** Lote 40: persistent form, legacy Partial Phase cleanup and stored minds. */
const S='multiverse-d616';
export const SHAPE40='nativeLot40Shape',PARTIAL40='nativeLot40Partial',MINDS40='nativeLot40Minds';
const list=c=>Array.from(c?.contents??c?.values?.()??c??[]);
const flag=(d,k)=>d?.flags?.[S]?.[k]??d?.getFlag?.(S,k);
const live=e=>!!e&&!e.disabled&&!e.isSuppressed&&e.duration?.expired!==true;
export function shapeMovement40(a){
 const e=list(a?.effects).find(e=>live(e)&&flag(e,SHAPE40)?.version===1);
 const d=flag(e,SHAPE40);return d?{flight:Number(d.flight)||0,swim:Number(d.swim)||0}:{};
}
export function storedMinds40(a){
 const rows=flag(a,MINDS40);
 return Array.isArray(rows)?rows.filter(r=>r?.id&&r?.origin?.uuid&&typeof r.name==='string'&&Number.isFinite(r.logic)&&Number.isFinite(r.defense)):[]; 
}
