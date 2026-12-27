/** Feedback exclusively for already determined D616 chat results.
 * No sockets, dice rolls, damage calculations or actor changes here.
 */
import {combatChatPool, naturalSixM6, COMBAT_CHAT_VERSION} from './combat-chat-v164.mjs';
import {combatResolutionWasPublished} from './combat-chat-player-scroll.mjs';
import {rollSignature} from './multi-target-combat.mjs';
import {getMarvelOutcome} from './power-conditions.mjs';
import {suppressFantastic} from './power-control-rules.mjs';
import {isInitiativeCard} from './initiative-message.mjs';

const SYSTEM = 'multiverse-d616';
export const FANTASTIC_LABELS = Object.freeze({
  success: 'SUCESSO FANTÁSTICO', hit: 'ACERTO FANTÁSTICO', failure: 'FALHA FANTÁSTICA'
});
const orderedKinds = Object.keys(FANTASTIC_LABELS);
const DURATION = 2500;
const flag = (message, key) => message?.getFlag?.(SYSTEM, key) ?? message?.flags?.[SYSTEM]?.[key];

// Native content permission also covers blind rolls and private whispers.
export function canSeeFantasticResult(message) {
  return message?.visible !== false && message?.isContentVisible === true;
}

export function isD616Roll(roll) {
  if (!roll || !Number.isFinite(roll.total) || combatChatPool(roll)?.rolls?.length !== 3) return false;
  const middle = combatChatPool(roll).rolls[1];
  return [...(middle?.dice ?? []), ...(middle?.terms ?? [])].some(d =>
    /marvel/i.test(d?.constructor?.name ?? '') || d?.denomination === 'm' || d?.constructor?.DENOMINATION === 'm'
  ) || /\d+dm(?:\b|[khlo])/i.test(roll.formula ?? '') || typeof roll.isFantastic === 'boolean';
}

/** Existing public attack receipt or a check with a known TN. A natural
 * 6-M-6 on an untargeted roll is also conclusive; a bare M isn't. */
export function fantasticKinds(message) {
  if (!canSeeFantasticResult(message) || isInitiativeCard(message)) return [];
  const roll = message.rolls?.[0];
  if (!isD616Roll(roll)) return [];
  const receipt = flag(message, 'combatChatResolution');
  if (receipt?.version === COMBAT_CHAT_VERSION && receipt.signature === rollSignature(roll) &&
      receipt.targets?.length) {
    if (receipt.action === 'heal') return [];
    const labels = new Set(receipt.targets.map(t => t.label));
    return orderedKinds.filter(kind => labels.has(FANTASTIC_LABELS[kind]));
  }
  // Turn-end notice is a presentation-only receipt. It never resolves the
  // damage card and is ignored after a roll change or explicit confirmation.
  const turnMiss = flag(message, 'fantasticTurnMiss');
  if (!receipt && turnMiss?.version === 1 && turnMiss.signature === rollSignature(roll) &&
      turnMiss.label === FANTASTIC_LABELS.failure) return ['failure'];
  const checkOnly = flag(message, 'powerCheck') === true;
  const tn = Number(flag(message, 'powerTargetNumber'));
  if (checkOnly && Number.isFinite(tn) && tn > 0) {
    const label = getMarvelOutcome(roll, tn, {message})?.label;
    return orderedKinds.filter(kind => FANTASTIC_LABELS[kind] === label);
  }
  // A targeted attack's result belongs to the GM's confirmed receipt, not
  // the preview or the target's privately stored defense.
  const targeted = !!flag(message, 'targets')?.length;
  const attack = !!flag(message, 'attackTarget') || !!flag(message, 'nativeLot13BasicAttack') ||
    (!checkOnly && !!flag(message, 'itemId'));
  if (!attack && (!targeted || checkOnly) && naturalSixM6(roll) && !suppressFantastic(roll, message)) {
    return ['success'];
  }
  return [];
}

export function fantasticResultChanged(changed) {
  if (!changed || typeof changed !== 'object') return false;
  if (combatResolutionWasPublished(changed)) return true;
  const keys = ['combatChatResolution', 'fantasticTurnMiss', 'powerCheck', 'powerTargetNumber', 'nativeDampenedPower',
    'nativeBoostedPower', 'attackTarget', 'targets', 'itemId', 'nativeLot13BasicAttack', 'initiative'];
  return Object.keys(changed).some(k => k === 'rolls' || k.startsWith('rolls.') ||
      k === 'blind' || k === 'whisper') ||
    keys.some(k => Object.hasOwn(changed.flags?.[SYSTEM] ?? {}, k) ||
      Object.keys(changed).some(p => p === 'flags.' + SYSTEM + '.' + k ||
        p.startsWith('flags.' + SYSTEM + '.' + k + '.')));
}

/** Lightweight DOM overlay, one at a time; no input interception. */
export function createFantasticPresenter({document = globalThis.document, setTimer = globalThis.setTimeout,
  clearTimer = globalThis.clearTimeout} = {}) {
  let active = null;
  let timer = null;
  const queue = [];
  function next() {
    if (active || !document?.body) return;
    while (queue.length) {
      const {kind, message} = queue.shift();
      if (!fantasticKinds(message).includes(kind)) continue;
      const overlay = document.createElement('div');
      overlay.className = 'm616-fantastic-overlay m616-fantastic-' + kind;
      overlay.setAttribute('role', 'status');
      const stage = document.createElement('div');
      stage.className = 'm616-fantastic-stage';
      const caption = document.createElement('div');
      caption.className = 'm616-fantastic-caption';
      const title = document.createElement('span');
      title.className = 'm616-fantastic-title';
      title.textContent = FANTASTIC_LABELS[kind];
      caption.append(title);
      stage.append(caption);
      overlay.append(stage);
      document.body.append(overlay);
      active = overlay;
      timer = setTimer(() => {
        overlay.remove();
        active = null;
        timer = null;
        next();
      }, DURATION);
      return;
    }
  }
  return {
    show(kind, message) {
      if (!Object.hasOwn(FANTASTIC_LABELS, kind)) return;
      // No growing backlog when many attacks resolve together.
      if (queue.length >= 6) queue.shift();
      queue.push({kind, message});
      next();
    },
    clear() {
      queue.length = 0;
      if (timer !== null) clearTimer(timer);
      active?.remove();
      active = null;
      timer = null;
    }
  };
}

export function installFantasticAnimations({hooks = globalThis.Hooks,
  presenter = createFantasticPresenter()} = {}) {
  if (typeof hooks?.on !== 'function') return false;
  const seen = new Map();
  function observe(message) {
    const id = message?.id;
    if (!id) return;
    const kinds = fantasticKinds(message);
    const previous = seen.get(id) ?? [];
    seen.delete(id);
    seen.set(id, kinds);
    if (seen.size > 512) seen.delete(seen.keys().next().value);
    for (const kind of kinds) {
      if (!previous.includes(kind)) presenter.show(kind, message);
    }
  }
  hooks.on('createChatMessage', observe);
  hooks.on('updateChatMessage', (message, changed) => {
    if (fantasticResultChanged(changed)) observe(message);
  });
  hooks.on('deleteChatMessage', message => seen.delete(message?.id));
  return true;
}

globalThis.Hooks?.once?.('ready', () => installFantasticAnimations());
