/** Initiative is never an attack, regardless of currently marked tokens. */
export function isInitiativeCard(message, flavor = null) {
 const flags=message?.flags?.['multiverse-d616'];
 if(message?.getFlag?.('multiverse-d616','initiative') || flags?.initiative || message?.rolls?.[0]?.options?.nativeInitiativeRoll) return true;
 const text=String(flavor?.textContent??flavor??message?.flavor??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 return /\binitiative\b|\biniciativa\b/.test(text);
}
