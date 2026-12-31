// Presentation-only classification. Unknown/mixed updates must use the full
// document refresh; this does not change any resource or combat rule.
const RESOURCE_PATHS = new Set([
  'system.health.value','system.health.max','system.focus.value','system.focus.max',
]);
const BRANCHES = new Set(['system','system.health','system.focus']);
export function hudResourceOnlyChange(changes) {
  let resource = false;
  function visit(object, prefix = '') {
    if (!object || typeof object !== 'object' || Array.isArray(object)) return false;
    const entries = Object.entries(object);
    if (!entries.length) return false;
    for (const [key, value] of entries) {
      const path = prefix ? prefix + '.' + key : key;
      if (!prefix && (path === '_id' || path === '_stats' || path.startsWith('_stats.'))) continue;
      if (RESOURCE_PATHS.has(path)) {
        if (typeof value !== 'number' || !Number.isFinite(value)) return false;
        resource = true;
      } else if (BRANCHES.has(path)) {
        if (!visit(value, path)) return false;
      } else return false;
    }
    return true;
  }
  return visit(changes) && resource;
}

// Message content and internal ACKs cannot change shortcut availability.
// Only suppress recognized inert fields; unknown/mixed patches stay conservative.
// Speaker and repeatInitial can affect legacy restraints and held follow-ups.
export function hudChatChangeAffectsShortcuts(changes) {
  const S='flags.multiverse-d616';
  const harmless=new Set(['content','flavor','_id','_stats','timestamp']);
  const walk=(obj,prefix='')=>{
    if(!obj||typeof obj!=='object'||Array.isArray(obj)||!Object.keys(obj).length)return true;
    for(const [key,value] of Object.entries(obj)){
      const path=prefix?prefix+'.'+key:key;
      if(harmless.has(path)||path.startsWith('_stats.')||
        path===S+'.authorityResult'||path.startsWith(S+'.authorityResult.')||
        path===S+'.-=authorityResult')continue;
      if(path==='flags'||path===S){if(walk(value,path))return true;continue;}
      return true;
    }
    return false;
  };
  return walk(changes);
}
