/** Explicit two-target all-or-nothing rule for both Banging Heads power sets.
 * This only controls whether a damage card may be generated. No roll/HP edits. */
export function mayCreateBangingHeadsDamage(powerName, resolvedTargets = [], hitTargets = []) {
  if (String(powerName ?? '').trim() !== 'Banging Heads') return true;
  // Resolved targets are already deduplicated by token UUID in the GM handler.
  return resolvedTargets.length === 2 && hitTargets.length === 2;
}

/** Snap Shooting accepts a single focused shot or two distinct targets. */
export function validSnapShootingTargets(refs=[]){const ids=refs.map(r=>r?.uuid??r);return ids.length>=1&&ids.length<=2&&ids.every(id=>typeof id==='string'&&id.length>0)&&new Set(ids).size===ids.length;}

/** v0.3.3 — only identities reviewed in the audit. Match name AND power set,
 * so a renamed/homebrew power is not assigned someone else's limits.
 * Radius = caster-centred effect; explicit ranged line-of-sight rules remain
 * independent. A chosen-point area (Elemental Barrage) is not caster-centred.
 */
const targetRules=[
 ['Spider-Strike','Spider-Powers',1,2,'reach'],
 ['Fast Strikes','Martial Arts',1,2,'reach'],
 ['Fast Attacks','Melee Weapons',1,2,'reach'],
 ['Furious Attacks','Melee Weapons',1,2,'reach'],
 ['Weapons Blazing','Ranged Weapons',1,2],
 ['Flying Double Kick','Martial Arts',2,2,'reach'],
 ['Snap Shooting','Ranged Weapons',1,2],
 ['Chain Strikes','Martial Arts',1,1,'reach'],
 ['Crushing Grip','Martial Arts',1,1,'reach'],
 ['Crushing Grip','Super-Strength',1,1,'reach'],
 ['Spin & Throw','Martial Arts',1,1,'reach'],
 // Telekinetic Crush follows its live remote hold; do not impose melee reach.
 ['Telekinetic Crush','Telekinesis',1,1,null,null,false],
 ['Banging Heads','Martial Arts',2,2,'reach'],
 ['Banging Heads','Super-Strength',2,2,'reach'],
 ['Slow-Motion Shoot-Dodge','Ranged Weapons',1,2],
 ['Double Tap','Ranged Weapons',1,1,'fixed',2],
 ['Telekinetic Attack','Telekinesis',1,1,'rank',5],
 ['Penance Stare','Magic',1,1,'rank',3],
 ['Hellfire Chains','Magic',null,null,'rank',10,true],
 ['Flare','Illusion',null,null,'radius',5,false],
 ['Flare','Magic',null,null,'radius',5,false],
 ['Venom Burst','Spider-Powers',null,null,'radius',5,false],
 ['Thunder','Weather Control',null,null,'radius',10,false],
 ['Supernova','Elemental Control',null,null,'radius',10,false],
 ['Dance of Death','Ranged Weapons',null,null,'radius',5,true],
 ['Orchestra of Overkill','Ranged Weapons',null,null,'radius',10,true],
 ['Ground-Shaking Stomp','Super-Strength',null,null,'reachRank',null,false],
 ['Sniping','Ranged Weapons',1,1]
];
const reviewed=new Map(targetRules.map(([name,set,min,max,rangeType,value,sight])=>[
  set+'::'+name,Object.freeze({min,max,rangeType,value,sight})
]));
export function reviewedPowerTargetRule(item){
  return item?.type==='power'?reviewed.get(item.system?.powerSet+'::'+item.name)??null:null;
}
const uuidOf=ref=>typeof ref==='string'?ref:ref?.uuid;
export function powerTargetSelectionOptions(item,{bonus=false}={}){
  const rule=reviewedPowerTargetRule(item);
  if(!rule?.max)return {};
  const maxTargets=bonus?1:rule.max;
  return {minTargets:bonus?1:rule.min,maxTargets,requireTargets:true};
}
export function validatePowerTargets(item,refs,{bonus=false}={}){
  const {minTargets,maxTargets}=powerTargetSelectionOptions(item,{bonus});
  if(!maxTargets)return {ok:true};
  const ids=Array.isArray(refs)?refs.map(uuidOf):[];
  if(ids.length>=minTargets&&ids.length<=maxTargets&&ids.every(x=>typeof x==='string'&&x.trim())&&new Set(ids).size===ids.length)
    return {ok:true};
  const count=minTargets===maxTargets?(maxTargets===1?'exatamente um alvo':'exatamente dois alvos'):'um ou dois alvos diferentes';
  return {ok:false,reason:item.name==='Banging Heads'?'Banging Heads: marque exatamente dois alvos antes do ataque.':item.name+': selecione '+count+'.'};
}
/** Validate the complete original selection, not a partial damage receipt. */
export function validatePowerRecipients(item,originalRefs,recipients,{bonus=false}={}){
  const checked=validatePowerTargets(item,originalRefs,{bonus});
  if(!checked.ok||!reviewedPowerTargetRule(item))return checked;
  // Area powers have no numerical cap, but a prepared card must still use
  // the original marked recipients. Keep old area cards without refs compatible.
  if(!Array.isArray(originalRefs))return checked;
  const allowed=new Set(originalRefs.map(uuidOf));
  const entries=Array.isArray(recipients)?recipients:[];
  if(entries.some(e=>!allowed.has(typeof e==='string'?e:e?.targetUuid??uuidOf(e?.ref??e))))
    return {ok:false,reason:item.name+': o card contém um destinatário que não pertence ao ataque original.'};
  return {ok:true};
}
export function itemForTargetValidation(message,context=globalThis.game){
  const s=message?.speaker;
  const actor=context?.scenes?.get?.(s?.scene)?.tokens?.get?.(s?.token)?.actor??context?.actors?.get?.(s?.actor);
  return actor?.items?.get?.(message?.getFlag?.('multiverse-d616','itemId'))??null;
}
export function validatePowerDamageRecipients(source,entries,context=globalThis.game){
  if(!source)return {ok:true}; // independent legacy/manual damage cards
  if(source.getFlag?.('multiverse-d616','nativeAttributeAttack')?.version===1&&
    source.getFlag?.('multiverse-d616','powerTargetSelection')?.frozen===true){
    const original=source.getFlag?.('multiverse-d616','targets')??[];
    const ids=Array.isArray(original)?original.map(uuidOf):[];
    if(ids.length>1||ids.some(id=>!id)||!Array.isArray(entries)||
      entries.some(e=>!ids.includes(typeof e==='string'?e:e?.targetUuid??uuidOf(e?.ref??e))))
      return {ok:false,reason:'O destinatário não faz parte da seleção original do ataque de atributo.'};
    return {ok:true};
  }
  const item=itemForTargetValidation(source,context);
  return validatePowerRecipients(item,source.getFlag?.('multiverse-d616','targets'),entries,
    {bonus:!!source.getFlag?.('multiverse-d616','lot43BonusParent')});
}
