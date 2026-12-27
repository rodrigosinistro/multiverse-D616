/** On forward turn transitions, publish ONLY a presentation receipt for
 * attacks whose existing GM adjudication confirms every target missed.
 * No damage confirmation, actor mutations, conditions or automatic hit/miss decisions.
 */
import {isD616Roll, canSeeFantasticResult, FANTASTIC_LABELS} from './fantastic-animations.mjs';
import {isInitiativeCard} from './initiative-message.mjs';
import {rollSignature} from './multi-target-combat.mjs';
import {getMarvelOutcome} from './power-conditions.mjs';

const S='multiverse-d616';
const POSITION='fantasticAttackPosition';
const MISS='fantasticTurnMiss';
const flag=(message,key)=>message?.getFlag?.(S,key)??message?.flags?.[S]?.[key];
const list=collection=>Array.from(collection?.contents??collection?.values?.()??collection??[]);
const sceneId=combat=>combat?.scene?.id??(typeof combat?.scene==='string'?combat.scene:null)??combat?.combatant?.sceneId??null;

export function fantasticTurnPosition(combat) {
  if(!combat?.started || !combat?.id || combat.turn==null || combat.round==null) return null;
  const round=Number(combat.round), turn=Number(combat.turn);
  if(!Number.isInteger(round)||!Number.isInteger(turn)||turn<0||round<0) return null;
  return {id:combat.id,round,turn,bonus:flag(combat,'bonusRound')?.active===true,
    suspended:!!flag(combat,'timeOutPhase'),scene:sceneId(combat)};
}
const key=p=>p?JSON.stringify([p.id,p.round,p.turn,p.bonus]):null;
const hasTargets=m=>Array.isArray(flag(m,'targets')) && flag(m,'targets').some(t=>typeof t==='string'?t:!!t?.uuid);
const excludedFlags=['nativeKarmaRecovery','nativeLot21Check','nativeLot22Check','nativeLot23Check',
  'nativeLot27Check','nativeCatchBulletsCanceled','nativeLot13Intercepted','nativeLot13ReverseUsed',
  'nativeLot13Resolved','nativeLot14Brace','nativeDispelSpellResolved','nativePowerControlResolved'];
export function isFantasticAttackCandidate(message,roll=message?.rolls?.[0]) {
  if(!isD616Roll(roll)||isInitiativeCard(message)||flag(message,'powerCheck')===true||
    !hasTargets(message)||excludedFlags.some(k=>flag(message,k))) return false;
  if(/non.?combat|não.?combate|nao.?combate|\.noncom\b/i.test(
    [message?.title,message?.flavor,roll?.formula,roll?._formula].join(' '))) return false;
  // Same structured ability or visible ability marker used by the native attack card.
  return !!(flag(message,'ability')||flag(message,'attackTarget')||
    flag(message,'nativeLot13BasicAttack')||/\[ability\]|ability\s*:/i.test(message?.flavor??''));
}

/** Stored at roll time, rather than relying on what the GM has selected. */
export function stampFantasticAttackPosition(data,roll,combat) {
  const pos=fantasticTurnPosition(combat);
  if(!pos||pos.suspended||!isFantasticAttackCandidate(data,roll)||
    (pos.scene&&data.speaker?.scene&&pos.scene!==data.speaker.scene)) return;
  data.flags??={};data.flags[S]??={};
  data.flags[S][POSITION]=key(pos);
}

export function isForwardFantasticTurn(before,after,options={}) {
  if(!before||!after||before.id!==after.id||before.suspended||after.suspended||
    options.m616TimeOutTransition||options.m616BubbleTransition) return false;
  if(before.bonus&&!after.bonus)return true;
  if(before.bonus!==after.bonus)return false;
  return after.round>before.round||(after.round===before.round&&after.turn>before.turn);
}

function primaryGM(game) {
  if(!game?.user?.isGM)return false;
  const gm=game.users?.activeGM??game.users?.find?.(u=>u.active&&u.isGM);
  return !gm||gm.id===game.user.id;
}

/** A confirmed receipt takes precedence. Check again after awaits to avoid
 * racing explicit damage/half damage/healing or a retroactive roll change. */
export async function publishFantasticTurnMiss(message,{game=globalThis.game,isApplying=()=>false}={}) {
  const current=()=>game?.messages?.get?.(message?.id)??message;
  const eligible=m=>primaryGM(game)&&canSeeFantasticResult(m)&&isFantasticAttackCandidate(m)&&
    !flag(m,'combatChatResolution')&&!flag(m,MISS)&&!isApplying(m)&&
    (getMarvelOutcome(m.rolls[0],1,{message:m})?.fantastic||flag(m,'teamAttackBenefits'));
  let source=current();
  if(!eligible(source)||typeof source._handleDamageChatButton!=='function')return false;
  const signature=rollSignature(source.rolls[0]);
  const result=await source._handleDamageChatButton(source.id,source.flavor,{previewMissesOnly:true});
  source=current();
  if(!result?.noHit||!result.targets?.some(t=>t.label===FANTASTIC_LABELS.failure)||
    !eligible(source)||signature!==rollSignature(source.rolls[0]))return false;
  // Deliberately separate from combatChatResolution: the original card
  // remains actionable and the ordinary combat/damage machinery is unchanged.
  await source.setFlag(S,MISS,{version:1,signature,label:FANTASTIC_LABELS.failure});
  return true;
}

export function installFantasticTurnMisses({hooks=globalThis.Hooks,game=globalThis.game,
  isApplying=()=>false,reportError=error=>console.warn('[D616] Aviso de Falha Fantástica:',error)}={}) {
  if(typeof hooks?.on!=='function')return false;
  const snapshots=new Map(), candidates=new Map(), busy=new Set();
  const rememberCombat=combat=>{const pos=fantasticTurnPosition(combat);if(pos)snapshots.set(pos.id,pos);};
  const remember=message=>{
    if(!game?.user?.isGM||!message?.id||!isFantasticAttackCandidate(message))return;
    const stamp=flag(message,POSITION);
    if(!stamp)return;
    if(!candidates.has(stamp))candidates.set(stamp,new Set());
    candidates.get(stamp).add(message.id);
    if(candidates.size>24)candidates.delete(candidates.keys().next().value);
  };
  for(const combat of list(game?.combats))rememberCombat(combat);
  rememberCombat(game?.combat);
  // On a GM reconnect, index only unconfirmed attacks stamped in a CURRENT
  // combat turn. Never animate an older chat simply because it was loaded.
  const activeKeys=new Set([...snapshots.values()].map(key));
  if(game?.user?.isGM)for(const message of list(game?.messages)){
    if(activeKeys.has(flag(message,POSITION)))remember(message);
  }
  hooks.on('createCombat',rememberCombat);
  hooks.on('combatStart',rememberCombat);
  hooks.on('createChatMessage',remember);
  hooks.on('deleteCombat',combat=>snapshots.delete(combat?.id));
  hooks.on('updateCombat',(combat,changed,options={})=>{
    const before=snapshots.get(combat?.id);
    const after=fantasticTurnPosition(combat);
    if(after)snapshots.set(after.id,after);else snapshots.delete(combat?.id);
    if(!isForwardFantasticTurn(before,after,options)){
      if(before&&!before.suspended&&!after?.suspended&&!options.m616TimeOutTransition&&!options.m616BubbleTransition&&
        key(before)!==key(after))candidates.delete(key(before));
      return;
    }
    if(!primaryGM(game))return;
    const stamp=key(before), ids=candidates.get(stamp);
    candidates.delete(stamp);
    if(!ids?.size)return;
    // Each just-ended turn's attacks are inspected once, without scanning the
    // complete chat history for every turn or blocking Foundry's turn update.
    return (async()=>{
      for(const id of ids){
        if(busy.has(id))continue;
        const message=game.messages?.get?.(id);
        if(!message)continue;
        busy.add(id);
        try{await publishFantasticTurnMiss(message,{game,isApplying});}
        catch(error){reportError(error);}
        finally{busy.delete(id);}
      }
    })();
  });
  return true;
}
