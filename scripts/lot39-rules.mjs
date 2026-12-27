/** Exact scope for the telepathic illusion controller. */
export const LOT39=Object.freeze({
  Cloak:'cloak','Cloak Group':'cloakGroup',Fool:'fool','Grand Fool':'grandFool',
  Mirage:'mirage','Grand Mirage':'grandMirage','Telepathic Network':'network'
});
export const illusionKind=i=>i?.type==='power'&&i.system?.powerSet==='Telepathy'&&Object.hasOwn(LOT39,i.name)?LOT39[i.name]:null;
export const isLot39=i=>!!illusionKind(i);
export const isCamouflage=k=>['cloak','cloakGroup','fool','grandFool'].includes(k);
export const isGroup=k=>['cloakGroup','grandFool'].includes(k);
export const isDisguise=k=>['fool','grandFool'].includes(k);
export const lot39Cost=k=>['cloak','fool','network'].includes(k)?5:10;
