// Frozen reference from the pre-stage-2 Charactermancer. For parity tests only.
import {powerIdentity,powerNameKey,powerSetKey,applyVerifiedPowerPrerequisites} from '../../../apps/charactermancer/scripts/utils/mmc-power-catalog.mjs';
const canon = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[–—]/g,'-').replace(/\s+/g,' ').trim().toLowerCase();
const descriptionKey = power => canon(power?.system?.effect || power?.system?.description);
const idKey = power => String(power?._id || '').trim();

export function legacyPrereqs(preText,state,ctx={}){
    try {
      const source = String(preText || '').replace(/^(?:pré|pre)\s*:\s*/i, '').trim();
      if (!source || /^none$/i.test(source)) return {ok:true, missing:[]};
      const normalize = value => String(value || '').normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
      const missing = [];
      const powers = [...(state.data?.powers || []), ...(ctx.allP || [])];
      const powerNames = new Map(powers.filter(p=>p?.name).map(p=>[normalize(p.name), p.name]));
      const tags = (state.data?.tags || []).map(t=>normalize(t?.name));
      const traits = (state.data?.traits || []).map(t=>normalize(t?.name));
      const tagCatalog = new Set(tags);
      const traitCatalog = new Set(traits);
      const granted = new Set(Array.from(ctx.grantedNameSet || []).map(normalize));
      const chosen = state.chosenPowers || ctx.chosen || [];
      const chosenNames = new Set(chosen.map(p=>normalize(p?.name)));
      const grantedIds = ctx.grantedIdSet || new Set();
      for (const p of chosen) {
        if (p?._id) {
          const canonical = powers.find(x=>x?._id === p._id);
          if (canonical) chosenNames.add(normalize(canonical.name));
        }
      }
      for (const p of powers) {
        if (p?._id && grantedIds.has(p._id)) granted.add(normalize(p.name));
      }
      const hasPower = name=>chosenNames.has(normalize(name)) || granted.has(normalize(name));
      const traitNames = new Set([...(state.selectedTraits || []),
        ...(state.occupation?.system?.traits || []), ...(state.origin?.system?.traits || [])]
        .map(t=>normalize(t?.name)));
      const tagNames = new Set([...(state.selectedTags || []),
        ...(state.occupation?.system?.tags || []), ...(state.origin?.system?.tags || [])]
        .map(t=>normalize(t?.name)));
      const abilities = {melee:'mle',mle:'mle',agility:'agl',agl:'agl',
        resilience:'res',res:'res',vigilance:'vig',vig:'vig',ego:'ego',logic:'log',log:'log'};
  
      // "Grow 2 or Shrink 2" é alternativa: basta um dos dois poderes.
      const parts = source.replace(/\.\s+(?=[A-Za-z])/g, ', ').split(/[,;]/)
        .map(part=>part.trim()).filter(Boolean);
      for (const original of parts) {
        const part = original.replace(/^(?:power|poder)\s*:\s*/i, '').trim();
        if (/^(?:none|nenhum)$/i.test(part)) continue;
        const rank = part.match(/^rank\s*(\d+)$/i);
        if (rank) {
          if (Number(state.rank || 1) < Number(rank[1])) missing.push('Rank ' + rank[1]);
          continue;
        }
        const ability = part.match(/^(melee|mle|agility|agl|resilience|res|vigilance|vig|ego|logic|log)\s*(\d+)\+?$/i);
        if (ability) {
          const key = abilities[ability[1].toLowerCase()];
          const value = state.abilities?.[key];
          const current = Number(value?.value ?? value ?? 0);
          if (current < Number(ability[2])) missing.push(ability[1] + ' ' + ability[2]);
          continue;
        }
        const trait = part.match(/^(?:trait|traits|traco|tracos|traço|traços)\s*:\s*(.+)$/i);
        if (trait) {
          if (!traitNames.has(normalize(trait[1]))) missing.push('Traço: ' + trait[1]);
          continue;
        }
        const tag = part.match(/^tags?\s*:\s*(.+)$/i);
        if (tag) {
          if (!tagNames.has(normalize(tag[1]))) missing.push('Tag: ' + tag[1]);
          continue;
        }
        const origin = part.match(/^(.+?)\s+origin$/i);
        if (origin) {
          if (normalize(state.origin?.name) !== normalize(origin[1])) missing.push('Origem: ' + origin[1]);
          continue;
        }
        const alternatives = part.split(/\s+(?:or|ou)\s+/i).map(s=>s.trim()).filter(Boolean);
        if (alternatives.length > 1) {
          const unknown = alternatives.filter(name=>!powerNames.has(normalize(name)));
          if (unknown.length) missing.push('Pré-requisito não reconhecido: ' + unknown.join(' / '));
          else if (!alternatives.some(hasPower)) missing.push('Um de: ' + alternatives.join(' ou '));
          continue;
        }
        if (powerNames.has(normalize(part))) {
          if (!hasPower(part)) missing.push('Poder: ' + powerNames.get(normalize(part)));
        } else if (tagCatalog.has(normalize(part))) {
          if (!tagNames.has(normalize(part))) missing.push('Tag: ' + part);
        } else if (traitCatalog.has(normalize(part))) {
          if (!traitNames.has(normalize(part))) missing.push('Traço: ' + part);
        } else {
          // Desconhecido deve bloquear, nunca ignorar um pré-requisito digitado errado.
          missing.push('Pré-requisito não reconhecido: ' + part);
        }
      }
      return {ok:missing.length === 0, missing:[...new Set(missing)]};
    } catch(error) {
      console.warn('MMC | Erro ao validar pré-requisitos', error);
      return {ok:false, missing:['Falha na validação dos pré-requisitos']};
    }
  }

export function legacyReconcile(base=[], packs=[], world=[], corrections=new Map()) {
  const rows = [];
  const sources = [];
  const add = (original, source) => {
    if (!powerNameKey(original)) return;
    let power = original;
    const correction = source !== 'world' ? corrections.get(idKey(original)) : null;
    if (correction) power = {
      ...original,
      name: correction.name,
      system: {...(original.system || {}), prerequisites: correction.prerequisites}
    };
    const id = idKey(power);
    // Exact ID wins. If the ID changed on world import, require the same
    // set, name AND meaningful description to consider it a duplicate.
    const at = rows.findIndex(p =>
      (id && idKey(p) === id) ||
      (powerIdentity(p) === powerIdentity(power) &&
       descriptionKey(p) && descriptionKey(p) === descriptionKey(power)));
    if (at < 0) { rows.push(power); sources.push(source); return; }
    const current = rows[at];
    const oldSource = sources[at];
    const weights = {base:0, pack:1, world:2};
    if (weights[source] < weights[oldSource]) return;
    const merged = {...current, ...power,
      system: {...(current.system || {}), ...(power.system || {})}};
    // Keep canonical spelling and corrected prerequisites on pack refresh;
    // explicitly edited World powers are still authoritative for their ID.
    if (source === 'pack' && correction) {
      merged.name = correction.name;
      merged.system.prerequisites = correction.prerequisites;
    }
    // Imported pack stubs do not erase full effects of a previous document.
    if (source === 'pack' && Array.isArray(current.effects) && current.effects.length &&
        (!Array.isArray(power.effects) || !power.effects.length)) merged.effects = current.effects;
    else if (!Array.isArray(power.effects) && Array.isArray(current.effects)) merged.effects = current.effects;
    rows[at] = merged; sources[at] = source;
  };
  for (const p of base || []) add(p,'base');
  for (const p of packs || []) add(p,'pack');
  for (const p of world || []) add(p,'world');
  return rows.map(applyVerifiedPowerPrerequisites).sort((a,b)=>String(a.name).localeCompare(String(b.name)) ||
    powerSetKey(a).localeCompare(powerSetKey(b)));
}

