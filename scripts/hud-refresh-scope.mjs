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
