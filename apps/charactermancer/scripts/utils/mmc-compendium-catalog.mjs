/** Read-only catalog repository for one Charactermancer window.
 * System packs are authoritative; custom visible packs then world items retain
 * their established precedence. No bundled rules JSON or Document writes.
 */
import {CATALOG_IDENTITIES} from '../../../../scripts/catalog-integrity.mjs';
import {reconcilePowerCatalog} from './mmc-power-catalog.mjs';

const SYSTEM='multiverse-d616';
const TYPES={power:'powers',occupation:'occupations',origin:'origins',trait:'traits',tag:'tags'};
const REQUIRED=Object.values(TYPES);
const rows=collection=>Array.isArray(collection)?collection:Array.from(collection?.contents??collection?.values?.()??collection??[]);
const packId=p=>p?.collection??p?.metadata?.id;
const kindOf=t=>{
  const type=String(t??'').toLowerCase();
  return type.includes('trait')?'trait':type.includes('tag')?'tag':type;
};
export const isMmcCatalogItem=item=>Object.hasOwn(TYPES,kindOf(item?.type));
const isVisible=doc=>doc?.visible!==false;
const sameRefs=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
const normalizeSet=s=>String(s??'').replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();
const nameKey=d=>String(d?.name??'').toLowerCase().trim();

// The existing official-name/prerequisite corrections were derived from the
// old JSON. Derive the same fields from the official Powers pack instead.
export const CORRECTED_POWER_IDS=Object.freeze([
  "RF4L6FVzbxDyPJRY","9M3g5S4KjZZ7X5dO","MCGRVGvWxnwQYHgB","Ppt16p6K3tw1hz9e","aJk0RuuAOQjkSWW7","uXEh42PCsVE2X8Po","8MaB6fHzANxJzpbq","zFthXeiXzdI646hT","V29Yrxdf0uiGQgMF","nnmvCBn8OGU03QvH","UbhhYpzKg4XTis2V","491xrGpqoQAbGdGo","JowNvBE3za7LGiV4","fIYIWtQcvFzwnjNg","fd3AyzufIQFe4TqS","KQxISBVt5QDnkh6C","IBkz80gRi2Kq3Tgt","2bWg8lf2ZwkyiKiB","6PApDX5qMnMqgRa3","KOGbtsAQoEHQm7gg","KdVAEjrKMnvmyfIV","UQG3sZnzI8JvK34o","VLbgw5shFgAQcYDI","WUKnnYcEInYLJBfp","YknqhTMOfiRP7aZX","ZughvwBl1xGSpx6Q","ZzRySxUQjMJ6rZ7S","iEWHhcouN1guY3TE","n7LkZDiJaeOk3ChY","v4wnQsxkb32CNQay","vvAff82Tqkg2SS1q"
]);
const corrected=new Set(CORRECTED_POWER_IDS);
function normalizeDocument(d){
  const item=d.toObject();
  const kind=kindOf(item.type);
  if(!Object.hasOwn(TYPES,kind)||!item._id||!item.name)return null;
  if(kind==='power'&&item.system)item.system.powerSet=normalizeSet(item.system.powerSet);
  if(kind==='trait'||kind==='tag') item.mmcKind=kind;
  return item;
}
const uniqueNames=items=>{
  const byName=new Map();
  for(const d of items)if(nameKey(d))byName.set(nameKey(d),d);
  return [...byName.values()].sort((a,b)=>a.name.localeCompare(b.name));
};

export function createMmcCatalogRepository(g,{expected=CATALOG_IDENTITIES,onOptionalError=()=>{}}={}){
  const officialId=name=>SYSTEM+'.'+name;
  const cache=new Map();
  let packRefs=[],worldRefs=[],revision=0,snapshot=null,closed=false,userId=null;
  let worldRows=null;
  function invalidate(){revision++;snapshot=null;}
  function currentInputs(){
    const packs=rows(g?.packs).filter(p=>p?.documentName==='Item'&&isVisible(p));
    const official=REQUIRED.map(name=>packs.find(p=>packId(p)===officialId(name)));
    const missing=REQUIRED.filter((_,i)=>!official[i]);
    if(missing.length)throw Error('Compêndios obrigatórios indisponíveis: '+missing.join(', ')+'. Confira a instalação e as permissões.');
    const custom=packs.filter(p=>!REQUIRED.some(n=>officialId(n)===packId(p))&&packId(p)!==officialId('items'));
    const nextPacks=[...official,...custom];
    const nextWorld=rows(g?.items).filter(d=>isMmcCatalogItem(d)&&isVisible(d));
    if(userId!==(g?.user?.id??null)){
      userId=g?.user?.id??null;cache.clear();worldRows=null;invalidate();
    }
    if(!sameRefs(packRefs,nextPacks)){
      for(const p of cache.keys())if(!nextPacks.includes(p))cache.delete(p);
      packRefs=nextPacks;invalidate();
    }
    if(!sameRefs(worldRefs,nextWorld)){worldRefs=nextWorld;worldRows=null;invalidate();}
    return {official,custom};
  }
  function loadPack(pack,requiredName=null){
    const existing=cache.get(pack);if(existing)return existing;
    const promise=(async()=>{
      try {
        let docs;
        if(requiredName){
          // These five packs only contain relevant official Items; fetch once.
          docs=await pack.getDocuments();
        }else{
          // A module/world pack can contain thousands of unrelated items.
          // Use its index first and request the relevant IDs in one query.
          let ids;
          try {
            const index=await pack.getIndex({fields:['name','type']});
            ids=rows(index??pack.index).filter(isMmcCatalogItem).map(d=>d._id??d.id).filter(Boolean);
          }catch(_){ /* Visible pack only: full-document fallback as before. */ }
          docs=ids?(ids.length?await pack.getDocuments({_id__in:[...new Set(ids)]}):[]):await pack.getDocuments();
        }
        const items=rows(docs).filter(isMmcCatalogItem).map(normalizeDocument).filter(Boolean);
        if(requiredName){
          const byId=new Map(items.map(d=>[d._id,d]));
          const absent=(expected[requiredName]??[]).filter(([id,name,type])=>{
            const item=byId.get(id);return !item||item.type!==type;
          });
          if(!items.length||absent.length)throw Error('Compêndio incompleto ou divergente: '+requiredName+' ('+absent.length+' registros esperados ausentes/divergentes).');
        }
        return items;
      }catch(error){
        if(requiredName)throw error;
        onOptionalError(pack,error);
        return [];
      }
    })();
    cache.set(pack,promise);
    // A failed mandatory load is never permanently cached.
    promise.catch(()=>{if(cache.get(pack)===promise)cache.delete(pack);});
    return promise;
  }
  function build(official,custom){
    return (async()=>{
      const base=(await Promise.all(official.map((p,i)=>loadPack(p,REQUIRED[i])))).flat();
      const extras=(await Promise.all(custom.map(p=>loadPack(p)))).flat();
      if(!worldRows)worldRows=worldRefs.map(normalizeDocument).filter(Boolean);
      const world=worldRows;
      const group=(items,kind)=>items.filter(d=>kindOf(d.type)===kind);
      const canonicalPowers=group(base,'power');
      const corrections=new Map(canonicalPowers.filter(p=>corrected.has(p._id)).map(p=>[p._id,{name:p.name,prerequisites:p.system?.prerequisites??''}]));
      const data={items:[]}; // equipment is not used in the six-step wizard
      data.powers=reconcilePowerCatalog(canonicalPowers,group(extras,'power'),group(world,'power'),corrections);
      for(const kind of ['occupation','origin','trait','tag']){
        data[TYPES[kind]]=uniqueNames([...group(base,kind),...group(extras,kind),...group(world,kind)]);
      }
      return data;
    })();
  }
  return {
    async read(){
      // A pack update or a visibility change during I/O must not publish stale
      // data. Re-read changed packs only, with a bound for continuous changes.
      for(let attempt=0;attempt<5;attempt++){
        if(closed)throw Error('Catálogo fechado.');
        const {official,custom}=currentInputs();
        const version=revision;
        if(!snapshot){
          const pending=build(official,custom);
          snapshot=pending;
          pending.catch(()=>{if(snapshot===pending)snapshot=null;});
        }
        let result;
        try { result=await snapshot; }
        catch(error){
          if(closed)throw Error("Catálogo fechado.");
          if(revision!==version)continue;
          throw error;
        }
        currentInputs();
        if(!closed&&revision===version)return result;
      }
      throw Error('Os compêndios estão sendo atualizados. Tente novamente.');
    },
    invalidatePack(pack){cache.delete(pack);invalidate();},
    invalidateWorld(){worldRows=null;invalidate();},
    close(){closed=true;cache.clear();packRefs=[];worldRefs=[];worldRows=null;invalidate();}
  };
}
