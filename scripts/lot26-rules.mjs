/** Lot 26: eligibility and reversible ability-score substitution. */
import {CONTROL,collectionValues} from './power-control-rules.mjs';
const S='multiverse-d616';
export const COPY_ABILITIES=Object.freeze({mle:'Melee',agl:'Agility',res:'Resilience',vig:'Vigilance',ego:'Ego',log:'Logic'});
const TRAINING_SETS=new Set(['Martial Arts','Melee Weapons','Ranged Weapons','Shield Bearer','Tactics']);
// Core Basic list (Special Training, numbered powers only through level 2).
const TRAINING_BASIC=new Set(['Accuracy 1','Accuracy 2','Brilliance 1','Brilliance 2','Discipline 1','Discipline 2','Mighty 1','Mighty 2','Sturdy 1','Sturdy 2','Uncanny 1','Uncanny 2','Brawling','Combat Trickery','Disguise','Evasion','Iconic Weapon','Inspiration','Integrity','Slow-Motion Dodge','Wisdom','Wisecracker']);
export const cloneMovesEligible=i=>i?.type==='power'&&(TRAINING_SETS.has(i.system?.powerSet)||(i.system?.powerSet==='Basic'&&TRAINING_BASIC.has(i.name)));
export const lot26Kind=i=>i?.type==='power'&&i.system?.powerSet==='Power Control'?({'Clone Moves':'moves','Copy Ability':'ability'})[i.name]??null:null;
export const isLot26=i=>!!lot26Kind(i);
export function abilitySnapshot(actor,key){if(!Object.hasOwn(COPY_ABILITIES,key))throw Error('Habilidade inválida.');const value=actor?.system?.abilities?.[key]?.value;if(!Number.isSafeInteger(value))throw Error('Valor de habilidade indisponível.');return value;}
/** Called after native AE application and before all derived defense, initiative,
 * movement and resource calculations. Never writes to the actor source. */
export function applyCopiedAbilities(model,actor){
 for(const fx of collectionValues(actor?.effects)){
  const state=fx.flags?.[S]?.[CONTROL],cp=fx.flags?.[S]?.concentrationPower;
  if(fx.disabled||fx.duration?.expired===true||state?.kind!=='copy-ability'||cp?.transient!==true||cp.itemId!==state.sourceItemId||state.sourceEffectId!==fx.id||state.sourceActorUuid!==actor?.uuid||lot26Kind(actor.items?.get?.(cp.itemId))!=='ability')continue;
  const {abilityKey,abilityValue}=state;if(Object.hasOwn(COPY_ABILITIES,abilityKey)&&Number.isSafeInteger(abilityValue)&&model.abilities?.[abilityKey])model.abilities[abilityKey].value=abilityValue;
 }
}
