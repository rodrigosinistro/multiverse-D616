import {portraitSource,watchPortrait} from './portrait-images.mjs';
import {hudResourceOnlyChange,hudChatChangeAffectsShortcuts} from './hud-refresh-scope.mjs';
import {listNetworkResistanceShortcuts,useNetworkResistanceShortcut,observeNetworkResistanceHudMessage} from './native-priority-lot39.mjs';
import {listMemoryRecoveryShortcuts,useMemoryRecoveryShortcut} from './native-priority-lot37.mjs';
import {listEmotionResistanceShortcuts,useEmotionResistanceShortcut} from './native-priority-lot36.mjs';
import {listLinkResistanceShortcuts,useLinkResistanceShortcut,invalidateLinkResistanceHudIndex,linkResistanceDay} from './native-priority-lot35.mjs';
import {loanOriginal} from './lot32-state.mjs';
import {possessionForActor,owner as possessionOwner} from './lot30-vehicle-rules.mjs';
import {openPossessedVehicleCommand} from './native-priority-lot30.mjs';
import {isPowerSlider} from './power-control-rules.mjs';
import { openKarmaDialog } from "./karma-hud.mjs";
import {isEnergyAbsorptionPower,pendingAbsorption,activeAbsorption,absorbedFocusCredit} from './energy-absorption-custom.mjs';
import { resolveConditionReroll } from "./condition-edge.mjs";
import {prepareAttributeRoll,withAttributeAction} from "./attribute-rolls.mjs";
import { hudResourceState } from "./combat/hud-resource-state.mjs";
import { openTeamManeuverDialog } from "./team-maneuvers.mjs";
import { teamAttackSnapshot, teamOffensive3ForcesRoll } from "./team-maneuvers-effects.mjs";
import { hudVehicleContext,requestVehicleDisembark } from "./vehicles/vehicle-system.mjs";
import { hudConditionSnapshot, hudConcentrationSnapshot, hudMovementSnapshot, favoriteItemKey, hudActorFavorites, withFavoriteFirst } from './hud3-presentation.mjs';
import { hudActiveEffectSnapshot } from './hud4-active-effects.mjs';
/**
 * Multiverse-D616 — native Token Action HUD
 *
 * Replaces token-action-hud-core + token-action-hud-multiverse-d616 with a
 * small system-owned HUD containing the two actions used by this system:
 * ABILITIES and actionable POWERS, plus equipped weapons as attack shortcuts.
 * Includes manually usable Permanent powers such as Grow/Shrink and Resize.
 */

import { growPowerLevel } from "./grow-size.mjs";
import { shrinkPowerLevel } from "./shrink-size.mjs";
import { listPowerEscapes, choosePowerEscape } from "./power-escapes.mjs";
import { listConditionRecoveryActions, attemptConditionRecovery } from "./condition-actions.mjs";
import { hasFaltineFlames, extinguishFaltine, hasHealingFactor, nextHealingHealth, healOutsideCombat, hasRestoringFactor, nextRestoringFocus, restoreOutsideCombat } from "./ongoing-power-effects.mjs";
import { availableHeldPowers, useHeldFollowUp } from "./repeat-power-attacks.mjs";
import { getAttachedPowers, attachedPowerUsable, activateAttachedPower } from "./item-attached-powers.mjs";

const SYSTEM_ID = "multiverse-d616";
const LEGACY_HUD_MODULE_ID = "token-action-hud-multiverse-d616";
const LEGACY_CORE_MODULE_ID = "token-action-hud-core";
const SETTING_ENABLED = "nativeActionHudEnabled";
const SETTING_POSITION = "nativeActionHudPosition";
const SETTING_WIDTH = "nativeActionHudWidth";
// 280px power shortcuts + 5px padding on each side + the HUD borders.
const HUD_DEFAULT_WIDTH = 294;
const SETTING_COLLAPSED = "nativeActionHudCollapsed";
const SETTING_TAB = "nativeActionHudTab";
// Optional PF2e HUD-inspired presentation (original D616 implementation).
const SETTING_PERSISTENT = "nativeActionHudPersistent";
const SETTING_PINNED_ACTOR = "nativeActionHudPinnedActor";
const SETTING_FAVORITES = 'nativeActionHudFavorites';
const SETTING_PERSISTENT_SIZE = "nativeActionHudPersistentSize";
const PERSISTENT_PROFILE_WIDTH = 426;
const PERSISTENT_SLOT = 39;
const PERSISTENT_GAP = 4;
const PERSISTENT_CHROME = 10;
const PERSISTENT_MIN_HEIGHT = 225;
const PERSISTENT_DEFAULT_HEIGHT = 252;
const persistentMode = () => Boolean(setting(SETTING_PERSISTENT, false));
const HUD_ID = "mmrpg-native-action-hud";

// Rendimentos do HUD são derivados de documentos do Foundry. Use caches fracos
// ligados aos próprios nós para evitar destruir DOM quando o estado não mudou.
// Nenhum estado de jogo é armazenado aqui; nós removidos são coletados pelo GC.
const hudStatusRenderCache = new WeakMap();
const hudTurnResourceRenderCache = new WeakMap();

const ABILITY_ORDER = ["mle", "agl", "res", "vig", "ego", "log"];
const ABILITY_LABELS = {
  mle: "Melee",
  agl: "Agility",
  res: "Resilience",
  vig: "Vigilance",
  ego: "Ego",
  log: "Logic",
};

/** Keep both HUD variants consistent with the actor sheet's existing
 * Combat/Non-Combat ability fields. This is presentation/routing only: no
 * changes to how the system calculates derived ability modifiers.
 */
function abilityHudMode(combat = game.combat) {
  const active = combat && (combat.started ?? (Number(combat.round ?? 0) > 0));
  return active ? 'combat' : 'noncom';
}

function abilityHudValue(actor, key, combat = game.combat) {
  const ability = actor?.system?.abilities?.[key];
  if (!ability) return null;
  const field = abilityHudMode(combat) === 'combat' ? 'value' : 'noncom';
  const result = Number(ability[field] ?? ability.value);
  return Number.isFinite(result) ? result : null;
}

function abilityHudText(actor, key, combat = game.combat) {
  const score = abilityHudValue(actor, key, combat);
  return score == null ? '—' : `${score >= 0 ? '+' : ''}${score}`;
}


const FALLBACK_TEXT = {
  "MULTIVERSE_D616.ActionHud.Settings.EnabledName": "HUD de Ações nativo",
  "MULTIVERSE_D616.ActionHud.Settings.EnabledHint": "Exibe ABILITIES e POWERS (com armas equipadas) ao selecionar um token.",
  "MULTIVERSE_D616.ActionHud.Abilities": "ABILITIES",
  "MULTIVERSE_D616.ActionHud.Powers": "POWERS",
  "MULTIVERSE_D616.ActionHud.NoPowers": "Nenhum poder acionável ou arma equipada.",
  "MULTIVERSE_D616.ActionHud.EquippedWeapons": "ARMAS EQUIPADAS",
  "MULTIVERSE_D616.ActionHud.AttachedItemPowers": "PODERES DOS ITENS",
  "MULTIVERSE_D616.ActionHud.NoPermission": "Você não tem permissão para usar as ações deste ator.",
  "MULTIVERSE_D616.ActionHud.Collapse": "Minimizar HUD",
  "MULTIVERSE_D616.ActionHud.Expand": "Expandir HUD",
  "MULTIVERSE_D616.ActionHud.Drag": "Arraste para mover",
  "MULTIVERSE_D616.ActionHud.Resize": "Arraste para aumentar ou diminuir a largura",
};

function localize(key) {
  const translated = game.i18n?.localize?.(key);
  return translated && translated !== key
    ? translated
    : FALLBACK_TEXT[key] ?? key;
}

function setting(key, fallback) {
  try {
    const value = game.settings.get(SYSTEM_ID, key);
    return value ?? fallback;
  } catch (_error) {
    return fallback;
  }
}

/** Preserve the player's preferred width, but keep the HUD visible on small screens. */
function normalizeHudWidth(value, viewportWidth = 1024, preferredMinimum = HUD_DEFAULT_WIDTH) {
  const available = Math.max(140, Number(viewportWidth || 1024) - 16);
  const minValue = Number(preferredMinimum);
  const minimum = Math.min(available, Math.max(140,
    Number.isFinite(minValue) ? minValue : HUD_DEFAULT_WIDTH));
  const requested = Number(value);
  return Math.round(Math.max(minimum, Math.min(available,
    Number.isFinite(requested) ? requested : HUD_DEFAULT_WIDTH)));
}

/**
 * The grid adds 5px of padding per side and the HUD adds two 1px borders.
 * Avoid leaving unused space to the right of a single column: while the
 * preferred width is below what two columns need, show the exact content width.
 * Do not stretch the buttons or overwrite the saved width on actor changes.
 */
function snapHudWidthToPowerColumns(value, cellWidth, viewportWidth = 1024) {
  const cell = Number(cellWidth);
  if (!Number.isFinite(cell) || cell <= 0) return normalizeHudWidth(value, viewportWidth);
  const oneColumn = Math.ceil(cell) + 12;
  const twoColumns = Math.ceil(cell) * 2 + 16; // 2 cells + 4px grid gap + 12px chrome
  const requested = normalizeHudWidth(value, viewportWidth, oneColumn);
  return requested < twoColumns
    ? normalizeHudWidth(oneColumn, viewportWidth, oneColumn)
    : requested;
}

/**
 * Power shortcuts retain their natural width, based on the longest displayed
 * line. The common width is shared by ALL power/weapon shortcuts in this HUD.
 * Attached powers are measured by their two separate lines rather than by an
 * artificially concatenated label. Their original full names remain in tooltips.
 */
function calculateUniformPowerWidth(lines, measure = text => String(text).length * 7, viewportWidth = 1024) {
  const longest = Math.max(0, ...lines.map(line => Number(measure(String(line ?? ""))) || 0));
  const maxWidth = Math.max(100, Number(viewportWidth || 1024) - 28);
  return Math.round(Math.min(maxWidth, Math.max(185, Math.ceil(longest + 53))));
}

function updatePowerCellWidth(body) {
  const shortcuts = [...(body.querySelectorAll?.(".mmrpg-native-action-hud__action.power") ?? [])];
  let context = null;
  try { context = document.createElement("canvas")?.getContext?.("2d") ?? null; }
  catch (_error) { /* text fallback remains available when no canvas exists */ }
  if (context) {
    const label = shortcuts[0]?.querySelector?.(".name");
    const style = label && typeof getComputedStyle === "function" ? getComputedStyle(label) : null;
    context.font = style?.font || '12px "Roboto Condensed", sans-serif';
  }
  const lines = shortcuts.flatMap(shortcut => {
    const attachedLines = shortcut.querySelectorAll?.(".power-name, .equipment-name") ?? [];
    if (attachedLines.length) return [...attachedLines].map(el => el.textContent);
    return [shortcut.querySelector?.(".name")?.textContent ?? ""];
  });
  const width = calculateUniformPowerWidth(lines,
    text => context ? context.measureText(text).width : String(text).length * 7,
    window.innerWidth);
  body.style?.setProperty?.("--mmrpg-power-cell-width", `${width}px`);
  // A 1-column HUD should never crop its widest shortcut, even if the user
  // selects an actor with longer power names than the previously selected one.
  const minimumWindowWidth = Math.min(window.innerWidth - 16, width + 12);
  body.parentElement?.style?.setProperty?.("--mmrpg-action-hud-min-width", `${minimumWindowWidth}px`);
  return width;
}

function getActorItems(actor) {
  if (!actor?.items) return [];
  if (typeof actor.items.filter === "function") {
    return actor.items.filter(i=>!loanOriginal(i));
  }
  return Array.from(actor.items).filter(i=>!loanOriginal(i));
}

function normalizeText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLocaleLowerCase("pt-BR");
}

function durationValues(duration, depth = 0) {
  if (duration == null || depth > 2) return [];
  if (["string", "number", "boolean"].includes(typeof duration)) {
    return [String(duration)];
  }
  if (Array.isArray(duration)) {
    return duration.flatMap((value) => durationValues(value, depth + 1));
  }
  if (typeof duration !== "object") return [];
  const preferredKeys = ["value", "label", "name", "type", "duration"];
  const preferred = preferredKeys.flatMap((key) =>
    durationValues(duration[key], depth + 1)
  );
  if (preferred.length) return preferred;
  return Object.values(duration).flatMap((value) =>
    durationValues(value, depth + 1)
  );
}

function isPermanentPower(item) {
  return durationValues(item?.system?.duration)
    .map(normalizeText)
    .some((value) => value === "permanent" || value === "permanente");
}

/**
 * The compendium marks some usable actions as Permanent because their RESULTS
 * persist. Those powers still require a deliberate click (and often an action,
 * a target and/or a Logic roll). Keep an explicit allowlist instead of matching
 * arbitrary Standard/Reaction text: e.g. Lightning Actions, Stilt Steps and
 * passive movement/defense powers should NOT clutter the HUD.
 *
 * This list only changes shortcut visibility. item.roll() continues to own
 * rolls, Focus, turn tracking and chat cards; there is no new automation here.
 */
const ACTIONABLE_PERMANENT_POWERS = new Set([
  "charmed life",      // choose when to announce the once-per-round Edge
  "disguise",          // choose a disguise (Standard)
  "domination",        // Logic check against target
  "edit memory",       // Logic check against target
  "flexible fingers",  // open locks / form a tool (Standard in effect text)
  "levitation",        // deliberate movement (Standard)
  "memory blip",       // Logic check against target
  "orders",            // Logic check against target
  "resize object",     // deliberate size change and Focus cost
  "resize other",      // compendium spelling; touch target and Focus cost
  "resize others",     // alias used by some imported character sheets
  "rubberneck",        // extend head to gain line of sight
  "shape shift",       // change shape (Standard or Reaction)
  "teleport object",   // deliberate teleport and Focus cost
]);

function canonicalPowerName(name) {
  return normalizeText(name)
    .replace(/[‐‑‒–—-]/g, " ")
    .replace(/\s+/g, " ");
}

/** Weapon shortcuts are owned attacks, not independent powers. */
function isEquippedWeaponForHud(item) {
  return item?.type === "weapon" && item.system?.equipped === true;
}

/** Only explicitly actionable Permanent powers bypass the standard filter. */
function isPowerAvailableForHud(item) {
  if (item?.type !== "power") return false;
  if (!isPermanentPower(item)||isPowerSlider(item)) return true;
  return growPowerLevel(item) > 0 || shrinkPowerLevel(item) > 0 ||
    ACTIONABLE_PERMANENT_POWERS.has(canonicalPowerName(item.name));
}

/** Apply the same HUD visibility rule to owned Powers and to the independent
 * Power snapshots stored on equipment. A passive Permanent power remains active
 * through the equipment effect pipeline; it simply has no use shortcut. */
function actionableAttachedPowers(carrier) {
  return getAttachedPowers(carrier).filter(entry => isPowerAvailableForHud({
    type: "power",
    name: entry.data?.name ?? entry.name,
    system: entry.data?.system ?? {},
  }));
}

/** Five rows at natural size; when columns shrink, grow downward and scroll. */
function persistentGridShape(shortcutCount, visibleColumns) {
  const count = Math.max(0, Math.floor(Number(shortcutCount) || 0));
  const columns = Math.max(1, Math.floor(Number(visibleColumns) || 1));
  const rows = Math.max(5, Math.ceil(count / columns));
  return {columns, rows, usedColumns: Math.max(1, Math.ceil(count / rows))};
}

// The same temporary actions precede favorites in both HUD layouts.
function shortcutPriority({dataset}) {
  if (dataset.vehicleCommand==='true') return 5;
  if (dataset.action==='escape') return 4;
  if (dataset.linkResistance==='true') return 3;
  if (dataset.emotionResistance==='true') return 2;
  if (dataset.memoryRecovery==='true') return 1;
  return 0;
}

function compareNames(left, right) {
  return String(left ?? "").localeCompare(
    String(right ?? ""),
    game.i18n?.lang ?? "pt-BR",
    { sensitivity: "base", numeric: true }
  );
}

function userCanUseActor(actor) {
  if (!actor || actor.type==='rankx') return false;
  if (game.user?.isGM) return true;
  const owner = CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
  return Boolean(actor.testUserPermission?.(game.user, owner));
}

function legacyHudActive() {
  return (
    game.modules?.get?.(LEGACY_HUD_MODULE_ID)?.active === true ||
    game.modules?.get?.(LEGACY_CORE_MODULE_ID)?.active === true
  );
}

function applyPowerTooltip(button, item) {
  const system = item?.system ?? {};
  const type = String(item?.type || "Item");
  button.dataset.mmhtType = type
    ? type.charAt(0).toUpperCase() + type.slice(1)
    : "Item";
  button.dataset.mmhtTitle = item?.name ?? "";

  const fields = {
    Cost: system?.cost?.value ?? system?.cost ?? "",
    Range: system?.range ?? system?.distance ?? "",
    Action: system?.action ?? system?.activation ?? "",
    Trigger: system?.trigger ?? "",
    Duration: system?.duration ?? "",
    Desc: system?.description ?? system?.desc ?? system?.details ?? "",
    Effect: system?.effect ?? system?.effects ?? "",
  };
  for (const [suffix, value] of Object.entries(fields)) {
    if (value === "" || value == null) continue;
    const key = `mmht${suffix}`;
    button.dataset[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  button.removeAttribute("data-tooltip");
  button.removeAttribute("title");
}

async function rollAbility(actor, abilityKey) {
  if (!userCanUseActor(actor)) {
    ui.notifications.warn(localize("MULTIVERSE_D616.ActionHud.NoPermission"));
    return null;
  }
  const key = String(abilityKey ?? "").toLowerCase();
  if (!ABILITY_LABELS[key]) return null;
  const ability = actor.system?.abilities?.[key];
  const label = ability?.label ?? ABILITY_LABELS[key];
  // Use the same modifier displayed by the HUD: noncom outside combat,
  // value during combat. Non-combat Melee checks are not attacks.
  const mode = abilityHudMode();
  const field = mode === 'combat' ? 'value' : 'noncom';
  const formula = `{1d6,1dm,1d6}+@abilities.${key}.${field}`;
  const speaker = ChatMessage.getSpeaker({ actor });
  const messageMode = game.settings.get("core", "messageMode");
  const RollClass = CONFIG.Dice?.MarvelMultiverseRoll ?? Roll;
  const prepared=await prepareAttributeRoll(actor,key,field,{label});
  if(!prepared)return null;
  const {meleeAttack,conditionEdges,targetActors}=prepared;
  const options=conditionEdges.edgeMode?{edgeMode:conditionEdges.edgeMode}:{};
  if(meleeAttack && teamOffensive3ForcesRoll(actor,targetActors)){
    options.forceMarvelM=true;
    options.teamOffensive3Forced=true;
  }
  const roll=new RollClass(formula,actor.getRollData(),options);
  const message=await withAttributeAction(actor,prepared,speaker,()=>roll.toMessage(
    {
      author: game.user?.id,
      speaker,
      flavor: `ability: ${label}${prepared.flags.damageType?`<br/>damagetype: ${prepared.flags.damageType}`:""}`,
      title: mode === 'noncom' ? `${label} (Non-Combat)` : label,
      flags:{'multiverse-d616':{...prepared.flags,
        ...(meleeAttack && teamAttackSnapshot(actor) ? {teamAttackBenefits:teamAttackSnapshot(actor)} : {})}},
    },
    { messageMode }
  ));
  if(!message)return null;
  if(conditionEdges.sources.length&&conditionEdges.autoCount)
    await resolveConditionReroll(message,conditionEdges);
  return roll;
}

class NativeActionHud {
  constructor() {
    this.root = null;
    this._renderQueued = false;
    this._forceRender = false;
    this._lastSignature = "";
    this._activeTab = null;
    this._drag = null;
    this._resize = null;
    this._persistentResize = null;
    this._currentTab = null;
    this._powerCellWidth = null;
    this._mode = null;
    this._favoriteSavePending = false;
    this._vehicleView = "character";
    this._lastVehicleMemberTokenId = null;

    Hooks.on("controlToken", (_token, controlled) => {
      if(controlled)this._vehicleView="character";
      this.scheduleRender(true);
    });
    Hooks.on("canvasReady", () => this.scheduleRender(true));
    // v0.2.136: changes to combat and chat frequently affect only the HUD's
    // counters/statuses. An unforced render still refreshes those snapshots,
    // and rebuilds shortcuts automatically if their signature changed.
    // Forced renders are reserved for document changes that can alter the
    // set of available commands (e.g. a condition on the selected actor).
    Hooks.on("updateCombat", () => this.scheduleRender(false));
    Hooks.on("updateCombatant", () => this.scheduleRender(false));
    Hooks.on("createCombatant", () => this.scheduleRender(false));
    Hooks.on("deleteCombatant", () => this.scheduleRender(false));
    Hooks.on("createCombat", () => this.scheduleRender(false));
    Hooks.on("deleteCombat", () => this.scheduleRender(false));
    Hooks.on("combatStart", () => this.scheduleRender(false));
    // Only one listener per Active Effect event. The previous code had a
    // global listener AND a second selected-actor listener, which each
    // scheduled a forced rebuild of the entire shortcut grid.
    for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
      Hooks.on(hook, (effect) => {
        const parent = effect?.parent;
        // Actor and Item-embedded effects may change usable commands.
        // An effect on another target can change concentration/held targets;
        // the HUD signature detects that without rebuilding unrelated icons.
        this.scheduleRender(this.isSelectedActor(parent?.actor ?? parent));
      });
    }
    const refreshChat=(m,changes,deleted=false)=>{
      // Do not short-circuit: both independent indices must observe the event.
      const link=m&&invalidateLinkResistanceHudIndex(m);
      const network=m&&observeNetworkResistanceHudMessage(m,{deleted});
      if(link||network||changes!==undefined&&hudChatChangeAffectsShortcuts(changes))this.scheduleRender(false);
    };
    Hooks.on('updateChatMessage', (m,changes) => refreshChat(m,changes??null));
    Hooks.on('createChatMessage', m=>refreshChat(m));
    Hooks.on('deleteChatMessage', m=>refreshChat(m,undefined,true));
    let lastLinkDay=globalThis.game?linkResistanceDay():null;
    Hooks.on('updateWorldTime',()=>{
      const current=linkResistanceDay();if(current===lastLinkDay)return;
      lastLinkDay=current;this.scheduleRender(false);
    });
    Hooks.on("canvasTearDown", () => this.remove());
    Hooks.on("updateActor", (actor, changes) => {
      if (this.isSelectedActor(actor)) this.scheduleRender(!hudResourceOnlyChange(changes));
    });
    Hooks.on("createItem", (item) => this.onItemChange(item));
    Hooks.on("updateItem", (item) => this.onItemChange(item));
    Hooks.on("deleteItem", (item) => this.onItemChange(item));
    Hooks.on("updateToken", (token, changes) => {
      const flags=changes?.flags?.[SYSTEM_ID] ?? {};
      const crewChanged='embarked' in flags || 'vehicleCrew' in flags ||
        Object.keys(changes??{}).some(k=>k.includes('embarked') || k.includes('vehicleCrew'));
      if(crewChanged && token?.id===this._lastVehicleMemberTokenId &&
        !token.getFlag?.(SYSTEM_ID,'embarked')) {
        // Disembark returns HUD control to the character, including when
        // the GM completed a player-requested exit over the system socket.
        this._vehicleView='character';
        const ownCharacter=game.user?.isGM || token.actor?.isOwner;
        if(ownCharacter && !token.hidden && token.object?.control) {
          token.object.control({releaseOthers:true});
        }
        this._lastVehicleMemberTokenId=null;
      }
      if (crewChanged) this.scheduleRender(true);
      else if (this.isSelectedToken(token)) {
        // Position-only updates still refresh movement/status counters, but
        // do not force replacement of the shortcut grid on every step.
        const keys = Object.keys(changes ?? {});
        const positionOnly = keys.length > 0 && keys.every(key => key === 'x' || key === 'y');
        this.scheduleRender(!positionOnly);
      }
    });
    Hooks.on("updateSetting", (changed) => {
      if (String(changed?.key ?? "").startsWith(`${SYSTEM_ID}.nativeActionHud`)) {
        this.scheduleRender(true);
      }
    });
    window.addEventListener("resize", () => this.scheduleRender(true));
  }

  get selectedToken() {
    const selected=canvas?.tokens?.controlled?.[0]??null;
    const avatar=selected?.document?.getFlag?.(SYSTEM_ID,'astralAvatar');
    // The avatar is a representation, not an extra resource bank or character.
    return avatar?(canvas?.tokens?.get?.(avatar.sourceId)??selected):selected;
  }

  get vehicleHudContext() {
    if(typeof globalThis.canvas==='undefined' || typeof globalThis.game==='undefined')return null;
    return hudVehicleContext(this.selectedToken,game.user);
  }

  get hudActionToken() {
    if(this.selectedToken?.actor?.type==='rankx')return null;
    const context=this.vehicleHudContext;
    if(context && this._vehicleView!=='vehicle') {
      return context.memberToken.object ?? {
        id:context.memberToken.id,document:context.memberToken,
        actor:context.characterActor,
        isOwner:Boolean(context.characterActor?.isOwner || game.user?.isGM),
      };
    }
    if (this.selectedToken) return this.selectedToken;
    // Persistent player HUD uses the assigned character even with no selection.
    // Resolve its own combat token (never another player's token or hover target).
    if (!persistentMode() || game.user?.isGM) return null;
    const actor=game.user?.character;
    if (!userCanUseActor(actor)) return null;
    const tokens=Array.from(canvas?.tokens?.placeables??[]).filter(t=>
      t.actor?.id===actor.id && (t.isOwner||t.actor?.isOwner) && !t.document?.getFlag?.(SYSTEM_ID,'astralAvatar'));
    const combat=game.combat;
    if(!tokens.length)return null;
    const participantIds=new Set(Array.from(combat?.combatants?.values?.()??[],c=>c.tokenId));
    const participants=tokens.filter(t=>participantIds.has(t.id));
    return participants.find(t=>t.id===combat?.combatant?.tokenId)??participants[0]??tokens[0]??null;
  }

  get selectedActor() {
    if(this.selectedToken?.actor?.type==='rankx')return null;
    const vehicle=this.vehicleHudContext;
    if (vehicle) return this._vehicleView === 'vehicle' ? vehicle.shipActor : vehicle.characterActor;
    if (persistentMode()) {
      // The GM's persistent HUD only exists while a token is explicitly selected.
      // This allows native Foundry hotbar macros when no token is controlled.
      // Players retain their assigned-character fallback as before.
      if (game.user?.isGM) return this.selectedToken?.actor ?? null;
      return this.selectedToken?.actor ?? (userCanUseActor(game.user?.character) ? (this.hudActionToken?.actor??game.user.character) : null);
    }
    return this.selectedToken?.actor ?? null;
  }

  isSelectedActor(actor) {
    const selected = this.selectedActor;
    return Boolean(
      actor && selected &&
      (actor === selected || actor.uuid === selected.uuid || actor.id === selected.id)
    );
  }

  isSelectedToken(tokenDocument) {
    const selected = this.hudActionToken?.document;
    return Boolean(
      tokenDocument && selected &&
      (tokenDocument === selected ||
        tokenDocument.uuid === selected.uuid ||
        tokenDocument.id === selected.id)
    );
  }

  onItemChange(item) {
    if (this.isSelectedActor(item?.parent)) this.scheduleRender(true);
  }

  scheduleRender(force = false) {
    this._forceRender ||= force;
    if (this._renderQueued) return;
    this._renderQueued = true;
    requestAnimationFrame(() => {
      this._renderQueued = false;
      const shouldForce = this._forceRender;
      this._forceRender = false;
      this.render({ force: shouldForce }).catch((error) =>
        console.error(`[${SYSTEM_ID}] Native Action HUD render failed`, error)
      );
    });
  }

  remove() {
    // A removed HUD must not retain document listeners or save a replacement root.
    for (const key of ["_drag", "_resize", "_persistentResize"]) this._cancelGesture(key);
    this.root?.remove?.();
    document.body?.style?.removeProperty?.('--mmrpg-d616-player-offset');
    this.root = null;
    this._persistentFlow = null;
    this._persistentSizeCache = null;
    this._lastSignature = "";
  }

  createRoot() {
    const root = document.createElement("section");
    root.id = HUD_ID;
    root.className = "mmrpg-native-action-hud";
    root.setAttribute("aria-label", "Multiverse-D616 Action HUD");

    const header = document.createElement("header");
    header.className = "mmrpg-native-action-hud__header";

    const dragHandle = document.createElement("div");
    dragHandle.className = "mmrpg-native-action-hud__drag";
    dragHandle.title = localize("MULTIVERSE_D616.ActionHud.Drag");
    const logo = document.createElement("img");
    logo.src = `systems/${SYSTEM_ID}/icons/m.svg`;
    logo.alt = "M";
    dragHandle.appendChild(logo);

    const actorName = document.createElement("span");
    actorName.className = "mmrpg-native-action-hud__actor";

    const collapse = document.createElement("button");
    collapse.type = "button";
    collapse.className = "mmrpg-native-action-hud__collapse";
    collapse.dataset.action = "collapse";
    // In the persistent dock this same header control becomes a diagonal resize grip.
    collapse.addEventListener("pointerdown", event => {
      if (persistentMode()) this.startPersistentResize(event);
    });

    header.append(dragHandle, actorName, collapse);

    const tabs = document.createElement("nav");
    tabs.className = "mmrpg-native-action-hud__tabs";
    for (const tabId of ["abilities", "powers"]) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mmrpg-native-action-hud__tab";
      button.dataset.tab = tabId;
      button.textContent = localize(
        tabId === "abilities"
          ? "MULTIVERSE_D616.ActionHud.Abilities"
          : "MULTIVERSE_D616.ActionHud.Powers"
      );
      tabs.appendChild(button);
    }

    const profile = document.createElement("section");
    profile.className = "mmrpg-native-action-hud__profile";
    // Text values are populated using textContent, not dynamic HTML.
    profile.innerHTML = `<div class="mmrpg-native-action-hud__portrait-frame">
        <button type="button" class="mmrpg-native-action-hud__portrait" data-action="portrait" title="Abrir ficha"><img alt="Retrato"></button>
        <div class="mmrpg-native-action-hud__combat-icons is-hidden" aria-label="Recursos do personagem selecionado">
          <div class="mmrpg-native-action-hud__turn-resources" title="Ações e reações disponíveis"></div>
          <div class="mmrpg-native-action-hud__turn-movement" title="Movimento restante"></div>
        </div>
      </div>
      <div class="mmrpg-native-action-hud__identity"><strong class="mmrpg-native-action-hud__profile-name"></strong>
      <span class="mmrpg-native-action-hud__profile-rank"></span>
      <div class="mmrpg-native-action-hud__resource health"><span>HEALTH</span><b></b><div class="track"><div class="fill"></div></div></div>
      <div class="mmrpg-native-action-hud__resource focus"><span>FOCUS</span><b></b><div class="track"><div class="fill"></div></div></div>
      <div class="mmrpg-native-action-hud__profile-karma"></div>
      <div class="mmrpg-native-action-hud__hud3-status is-persistent-status" aria-label="Condições e Concentração"></div>
      <div class="mmrpg-native-action-hud__quick-abilities" aria-label="Testes de atributos do personagem"></div></div>`;

    watchPortrait(profile.querySelector(".mmrpg-native-action-hud__portrait img"));
    // HUD clássico: barra privada dos recursos do próprio combatente, abaixo
    // de ABILITIES/POWERS. Reutiliza o renderizador do retrato persistente.
    const classicTurnStrip = document.createElement("div");
    classicTurnStrip.className = "mmrpg-native-action-hud__classic-turn-strip is-hidden";
    classicTurnStrip.setAttribute("aria-label", "Ação, Reação e Movimento restantes do personagem selecionado");
    classicTurnStrip.innerHTML = `<div class="mmrpg-native-action-hud__turn-resources" aria-label="Ações e reações disponíveis"></div>
      <div class="mmrpg-native-action-hud__turn-movement" aria-label="Movimento restante"></div>`;

    const body = document.createElement("div");
    body.className = "mmrpg-native-action-hud__body";
    body.setAttribute("aria-label", "Hotbar de ações do personagem");

    // Separate grip, so resizing cannot trigger a power or drag the window.
    const resizeHandle = document.createElement("div");
    resizeHandle.className = "mmrpg-native-action-hud__resize";
    resizeHandle.title = localize("MULTIVERSE_D616.ActionHud.Resize");
    resizeHandle.setAttribute("aria-label", localize("MULTIVERSE_D616.ActionHud.Resize"));
    resizeHandle.textContent = "↔ Largura";

    root.append(header, profile, tabs, classicTurnStrip, body, resizeHandle);
    const classicStatus = document.createElement('div');
    classicStatus.className = 'mmrpg-native-action-hud__hud3-status is-classic-status';
    classicStatus.setAttribute('aria-label', 'Condições e Concentração');
    root.insertBefore(classicStatus, body);
    root.classList.add('is-hud3');
    resizeHandle.addEventListener("pointerdown", (event) => this.startResize(event));
    root.addEventListener("click", (event) => this.onClick(event));
    // Only right-click changes favorites. Left-click, including on the decorative
    // star, keeps using the normal item.roll() action handler.
    root.addEventListener("contextmenu", (event) => this.onShortcutContextMenu(event));
    dragHandle.addEventListener("pointerdown", (event) => this.startDrag(event));
    document.body.appendChild(root);
    this.root = root;
    return root;
  }

  // A single, short-lived snapshot per render. Never retain Foundry documents
  // or permissions across renders: resistance/escape entries stay current.
  readShortcutSnapshot(actor) {
    const items = getActorItems(actor);
    const hasEnergyPower = items.some(isEnergyAbsorptionPower);
    const energyPending = hasEnergyPower && !!pendingAbsorption(actor);
    const energyCredit = hasEnergyPower && !energyPending ? absorbedFocusCredit(actor) : 0;
    const energyActive = energyCredit > 0;
    return {
      items, possession: possessionForActor(actor),
      escapes: listPowerEscapes(actor), recoveries: listConditionRecoveryActions(actor),
      linkResistances: listLinkResistanceShortcuts(actor),
      networkResistances: listNetworkResistanceShortcuts(actor),
      emotionResistances: listEmotionResistanceShortcuts(actor),
      memoryRecoveries: listMemoryRecoveryShortcuts(actor),
      heldPowers: availableHeldPowers(actor),
      naturalHealing: !game.combat?.started &&
        nextHealingHealth(actor) > Number(actor.system?.health?.value ?? 0) && hasHealingFactor(actor),
      restoring: !game.combat?.started &&
        nextRestoringFocus(actor) > Number(actor.system?.focus?.value ?? 0) && hasRestoringFactor(actor),
      burning: hasFaltineFlames(actor),
      energyPending, energyActive, energyCredit,
    };
  }

  signature(actor, tab, collapsed, snapshot = this.readShortcutSnapshot(actor), vehicle = this.vehicleHudContext) {
    const abilities = ABILITY_ORDER.map((key) => {
      const ability = actor.system?.abilities?.[key];
      return [key, ability?.label ?? "", ability?.value ?? null, ability?.noncom ?? null];
    });
    const powers = snapshot.items
      .filter((item) => item?.type === "power")
      .map((item) => [
        item.id ?? item._id,
        item.name,
        item.img,
        item.system?.duration,
      ]);
    return JSON.stringify([
      persistentMode(),
      actor.uuid ?? actor.id,
      actor.name,
      tab,
      collapsed,
      userCanUseActor(actor),
      abilityHudMode(),
      vehicle ? [vehicle.ship.id,vehicle.member.tokenId,this._vehicleView] : null,
      snapshot.possession.map(c=>[c.st.messageId,c.ship.id]),
      abilities,
      powers,
      snapshot.items
        .filter((item) => item?.type === "weapon")
        .map((item) => [item.id ?? item._id, item.name, item.img, item.system?.equipped === true,
          getAttachedPowers(item).map(p=>[p.id,p.name,p.img,p.data?.name,p.data?.system?.duration])]),
      snapshot.items.filter(item=>item?.type==='item' && getAttachedPowers(item).length)
        .map(item=>[item.id??item._id,item.name,getAttachedPowers(item).map(p=>[p.id,p.name,p.img,p.data?.name,p.data?.system?.duration])]),
      snapshot.escapes.map(e=>[e.id,e.power,e.tn]),
      snapshot.recoveries,
      snapshot.linkResistances,
      snapshot.networkResistances,
      snapshot.emotionResistances,
      snapshot.memoryRecoveries,
      snapshot.heldPowers,
      snapshot.naturalHealing, snapshot.restoring, snapshot.burning,
      snapshot.energyPending, snapshot.energyActive, snapshot.energyCredit,
    ]);
  }

  async render({ force = false } = {}) {
    if (!setting(SETTING_ENABLED, true) || legacyHudActive()) {
      this.remove();
      return;
    }
    const persistent = persistentMode();
    const currentVehicle = this.vehicleHudContext;
    if(currentVehicle) this._lastVehicleMemberTokenId=currentVehicle.member.tokenId;
    const actor = this.selectedActor;
    // In persistent mode, keep the dock visible even before choosing an actor.
    if (!actor && (!persistent || game.user?.isGM)) {
      // Removing this node restores Foundry's #hotbar through the CSS :has() rule.
      this.remove();
      return;
    }
    if (!actor) {
      const root = this.root?.isConnected ? this.root : this.createRoot();
      root.classList.add("is-persistent");
      this._mode = "persistent";
      root.querySelector(".mmrpg-native-action-hud__actor").textContent = "MULTIVERSE D616";
      root.querySelector(".mmrpg-native-action-hud__body").textContent = "Selecione um token do seu personagem ou atribua um personagem ao usuário para começar.";
      this.updatePersistentProfile(root, null);
      this.updateHud3Status(root, null);
      this.decoratePersistentHotbar(root.querySelector(".mmrpg-native-action-hud__body"));
      this.applyPersistentSize();
      this.reflowPersistentHotbar(root.querySelector(".mmrpg-native-action-hud__body"));
      this.applyPersistentPosition();
      this._lastSignature = "";
      return;
    }

    const tabSetting = String(setting(SETTING_TAB, "abilities"));
    // Persistent layout offers only power slots; attributes are clickable on the left.
    // The classic HUD still uses the saved tab, unchanged.
    const tab = persistent ? "powers" : (this._activeTab ?? (tabSetting === "powers" ? "powers" : "abilities"));
    const collapsed = Boolean(setting(SETTING_COLLAPSED, false));
    const snapshot = this.readShortcutSnapshot(actor);
    const signature = this.signature(actor, tab, collapsed, snapshot, currentVehicle);
    if (!force && signature === this._lastSignature && this.root?.isConnected) {
      if (persistent) {
        this.updatePersistentProfile(this.root, actor);
        this.updateHud3Status(this.root, actor);
        // Full renders, resize, and size settings already repack the grid.
        // Detect any external width change without touching every shortcut.
        const body = this.root.querySelector(".mmrpg-native-action-hud__body");
        const resized = this.applyPersistentSize(body);
        const width = body?.clientWidth;
        if (body && (resized || this._persistentFlow?.body !== body || this._persistentFlow.width !== width || !width)) {
          this.reflowPersistentHotbar(body);
        }
      } else {
        this.updatePortraitTurnResources(this.root, actor, true);
        this.updateHud3Status(this.root, actor);
        this.positionWithinViewport();
      }
      return;
    }
    this._lastSignature = signature;

    const root = this.root?.isConnected ? this.root : this.createRoot();
    root.classList.toggle("is-persistent", persistent);
    this._mode = persistent ? "persistent" : "normal";
    if (persistent) {
      this.updatePersistentProfile(root, actor);
      this.applyPersistentPosition();
    } else {
      this.applyStoredWidth();
      root.style.removeProperty("bottom");
      root.style.removeProperty("right");
      root.style.removeProperty("transform");
    }
    // The persistent HUD can be resized but no longer minimized. Classic mode
    // preserves the original collapsed setting and button behavior.
    root.classList.toggle("is-collapsed", !persistent && collapsed);
    root.querySelector(".mmrpg-native-action-hud__actor").textContent = actor.name ?? "";
    const collapseButton = root.querySelector("[data-action='collapse']");
    collapseButton.innerHTML = persistent
      ? '<span aria-hidden="true">⤢</span>'
      : collapsed
        ? '<i class="fas fa-chevron-down" aria-hidden="true"></i>'
        : '<i class="fas fa-chevron-up" aria-hidden="true"></i>';
    collapseButton.title = persistent
      ? "Arraste para aumentar ou diminuir o HUD (largura e altura)"
      : localize(collapsed
        ? "MULTIVERSE_D616.ActionHud.Expand"
        : "MULTIVERSE_D616.ActionHud.Collapse");
    collapseButton.setAttribute("aria-label", collapseButton.title);

    for (const button of root.querySelectorAll("[data-tab]")) {
      const active = button.dataset.tab === tab;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
    }

    this.updateHud3Status(root, actor);
    const body = root.querySelector(".mmrpg-native-action-hud__body");
    // Preserve scroll when another client updates the selected Actor, or a
    // combat status changes mid-turn. Do not throw the player's list to top.
    const previousScroll = body.scrollTop;
    const previousTab = body.dataset.currentTab;
    body.replaceChildren();
    body.dataset.currentTab = tab;
    this._currentTab = tab;
    if (tab === "powers") {
      this.renderPowers(body, actor, snapshot);
      this.decorateFavoriteShortcuts(body, actor);
      this._powerCellWidth = updatePowerCellWidth(body);
      // Even if a saved width is wider, a one-column list fits tightly around
      // its longest shortcut. Preserve the saved preference for other actors.
      if (!persistent) this.fitPowerWidthToContent();
    } else {
      this._powerCellWidth = null;
      this.renderAbilities(body, actor);
      root.style.removeProperty?.("--mmrpg-action-hud-min-width");
    }
    if (persistent) {
      this.decoratePersistentHotbar(body);
      this.applyPersistentSize();
      this.reflowPersistentHotbar(body);
    }
    if (previousTab === tab) body.scrollTop = previousScroll;
    if (!persistent) {
      // Lê sempre o mesmo Turn Tracker do HUD persistente. Nenhum estado duplicado.
      this.updatePortraitTurnResources(root, actor, true);
      this.applyStoredPosition();
      requestAnimationFrame(() => this.positionWithinViewport());
    }
  }

  /** Read-only HUD 3.0 indicators. No ActiveEffect changes or turn mutations. */
  updateHud3Status(root, actor) {
    const combat = game.combat?.started ? game.combat : null;
    const controlled=canvas?.tokens?.controlled?.[0];
    const projection=controlled?.document?.getFlag?.(SYSTEM_ID,'astralAvatar')?controlled:null;
    const statusActor=projection?.actor??actor;
    const conditions = projection ? hudConditionSnapshot(statusActor, combat) : hudConditionSnapshot(actor, combat);
    const activeEffects = projection ? hudActiveEffectSnapshot(statusActor, combat, {displayedConditions:conditions}) : hudActiveEffectSnapshot(actor, combat, {displayedConditions:conditions});
    const concentration = hudConcentrationSnapshot(actor);
    const movement = hudMovementSnapshot(statusActor, projection??this.hudActionToken, game.combat);
    const canPrepareTeamManeuver = actor?.type === 'character' && userCanUseActor(actor);
    const registry = Array.from(root.querySelectorAll?.('.mmrpg-native-action-hud__hud3-status') ?? []);
    const renderSignature = JSON.stringify([
      actor?.uuid ?? actor?.id ?? null,
      canPrepareTeamManeuver,
      actor?.system?.karma?.value,
      userCanUseActor(actor),
      [concentration.used, concentration.maximum, concentration.names],
      movement ? [movement.label, movement.icon, movement.img ?? null] : null,
      conditions.map(status => [status.id, status.label, status.icon, status.duration, status.removal]),
      activeEffects.map(effect => [effect.id, effect.name, effect.icon, effect.iconClass,
        effect.value, effect.origin, effect.duration, effect.description, effect.kind]),
    ]);
    for (const panel of registry) {
      // Turn/chat hooks are frequent. Keep tooltip, focus and icons in place
      // unless the displayed information has actually changed.
      if (hudStatusRenderCache.get(panel) === renderSignature) continue;
      panel.replaceChildren();
      panel.classList.toggle('is-empty', !actor);
      if (!actor) continue;
      // Maneuver is a utility control, not a Power shortcut. Keep it first,
      // immediately before Concentration, in classic and persistent HUDs.
      if (canPrepareTeamManeuver) {
        const team = document.createElement('button');
        team.type = 'button';
        team.className = 'mmrpg-native-action-hud__team-maneuver';
        team.dataset.action = 'team-maneuver';
        team.title = 'Manobra de Equipe — preparar manobra com combatentes da iniciativa';
        team.setAttribute('aria-label', team.title);
        const icon = document.createElement('i');
        icon.className = 'fa-solid fa-people-group';
        icon.setAttribute('aria-hidden', 'true');
        const name = document.createElement('span');
        name.textContent = 'Equipe';
        team.append(icon, name);
        panel.appendChild(team);
      }
      if (actor?.type !== 'vehicle' && userCanUseActor(actor)) {
        const karma = document.createElement('button');
        karma.type='button'; karma.className='mmrpg-native-action-hud__karma';
        karma.dataset.action='karma'; karma.textContent='Karma';
        karma.title=`Gastar Karma — ${actor.system?.karma?.value ?? 0} disponível`;
        karma.setAttribute('aria-label',karma.title);
        panel.appendChild(karma);
      }
      // Fixed order: team maneuver → concentration → selected movement → conditions.
      if (concentration.maximum) {
        const gauge = document.createElement('span');
        gauge.className = 'mmrpg-native-action-hud__concentration';
        gauge.classList.toggle('is-full', concentration.used >= concentration.maximum);
        gauge.title = `Concentração ${concentration.used}/${concentration.maximum}` +
          (concentration.names.length ? `\n${concentration.names.join('\n')}` : '');
        gauge.setAttribute('aria-label', gauge.title);
        const symbol = document.createElement('span'); symbol.textContent = '◈';
        symbol.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span'); label.textContent = `${concentration.used}/${concentration.maximum}`;
        gauge.append(symbol, label);
        panel.appendChild(gauge);
      }
      if (movement) {
        const mode = document.createElement('span');
        mode.className = 'mmrpg-native-action-hud__movement-mode';
        mode.title = `Movimento atual: ${movement.label}`;
        mode.setAttribute('aria-label', mode.title);
        if (movement.img) {
          const img = document.createElement('img');
          img.src = movement.img;
          img.alt = '';
          img.setAttribute('aria-hidden', 'true');
          mode.appendChild(img);
        } else {
          const icon = document.createElement('i');
          // Foundry icon values can contain the full "fa-solid fa-..." set.
          icon.className = movement.icon.includes('fa-') && /\bfa-(solid|regular|brands|light|duotone)\b/.test(movement.icon)
            ? movement.icon : `fa-solid ${movement.icon}`;
          icon.setAttribute('aria-hidden', 'true');
          mode.appendChild(icon);
        }
        panel.appendChild(mode);
      }
      // HUD 4.0: a single horizontally scrollable tray for conditions
      // and Team Maneuvers only. Do not display generic ActiveEffects from
      // Traits/Powers/Items here. Nothing writes an ActiveEffect or combat flag.
      // Team button / Concentration / Movement stay outside the scroll area.
      if (conditions.length || activeEffects.length) {
        const tray = document.createElement('div');
        tray.className = 'mmrpg-native-action-hud__hud4-effects';
        tray.setAttribute('role', 'group');
        tray.setAttribute('aria-label', `${conditions.length} condições e ${activeEffects.length} manobras de equipe ativas`);
        tray.setAttribute('tabindex', '0');
        tray.title = 'Condições e manobras — role horizontalmente para visualizar todos';
        if (conditions.length) {
          const block = document.createElement('div');
          block.className = 'mmrpg-native-action-hud__status-conditions';
          block.setAttribute('aria-label', `${conditions.length} condições ativas`);
          for (const status of conditions) {
            const chip = document.createElement('span');
            chip.className = 'mmrpg-native-action-hud__status-chip';
            const details = [status.label,
              status.duration ? `Duração: ${status.duration}` : '',
              status.removal ? `Remoção: ${status.removal}` : ''].filter(Boolean).join('\n');
            chip.title = details;
            chip.setAttribute('aria-label', details);
            if (status.icon) {
              const img = document.createElement('img'); img.src = status.icon; img.alt = '';
              chip.appendChild(img);
            } else { chip.textContent = '◆'; }
            block.appendChild(chip);
          }
          tray.appendChild(block);
        }
        for (const effect of activeEffects) {
          const chip = document.createElement('span');
          chip.className = `mmrpg-native-action-hud__hud4-chip is-${effect.kind}`;
          const details = [effect.name, `Origem: ${effect.origin}`,
            `Duração: ${effect.duration}`, effect.description || ''].filter(Boolean).join('\n');
          chip.title = details;
          chip.setAttribute('aria-label', details);
          if (effect.icon) {
            const image = document.createElement('img');
            image.src = effect.icon; image.alt = '';
            chip.appendChild(image);
          } else {
            const icon = document.createElement('i');
            icon.className = effect.iconClass || 'fa-solid fa-wand-magic-sparkles';
            icon.setAttribute('aria-hidden', 'true');
            chip.appendChild(icon);
          }
          if (effect.value) {
            const value = document.createElement('span');
            value.className = 'mmrpg-native-action-hud__hud4-value';
            value.textContent = effect.value;
            chip.appendChild(value);
          }
          tray.appendChild(chip);
        }
        panel.appendChild(tray);
      }
      hudStatusRenderCache.set(panel, renderSignature);
    }
  }

  getFavoriteKeys(actor) {
    return hudActorFavorites(setting(SETTING_FAVORITES, {}), actor);
  }

  decorateFavoriteShortcuts(body, actor) {
    const favorites = new Set(this.getFavoriteKeys(actor));
    for (const button of body.querySelectorAll('.mmrpg-native-action-hud__action')) {
      const key = favoriteItemKey(button.dataset.action, button.dataset.itemId, button.dataset.powerId);
      if (!key) continue;
      button.dataset.favoriteKey = key;
      button.classList.toggle('is-favorite', favorites.has(key));
      const star = document.createElement('span');
      star.className = 'mmrpg-native-action-hud__star';
      star.setAttribute('aria-hidden', 'true');
      star.textContent = favorites.has(key) ? '★' : '☆';
      button.dataset.favoriteHint = favorites.has(key) ? 'Clique direito: remover favorito' : 'Clique direito: adicionar favorito';
      button.appendChild(star);
    }
    // Sort the entire shortcuts collection, not just powers separately from
    // weapons or attached powers. Favorites A-Z, then other shortcuts A-Z.
    // The persistent grid places the resulting DOM order top-to-bottom.
    const buttons = [...body.querySelectorAll('.mmrpg-native-action-hud__action')];
    const getLabel = button => {
      const name = button.querySelector('.name');
      const power = name?.querySelector?.('.power-name')?.textContent?.trim?.();
      return power || name?.textContent?.trim?.() || button.dataset.powerName || '';
    };
    buttons.sort((left, right) =>
      shortcutPriority(right) - shortcutPriority(left) ||
      Number(right.classList.contains('is-favorite')) - Number(left.classList.contains('is-favorite')) ||
      compareNames(getLabel(left), getLabel(right)));
    // Category headings cannot remain attached to a reordered list. The HUD
    // already identifies Powers and the shortcut type remains in its tooltip.
    for (const heading of body.querySelectorAll('.mmrpg-native-action-hud__group-title')) heading.remove();
    for (const button of buttons) body.appendChild(button);
  }

  async toggleFavorite(actor, key) {
    if (!favoriteItemKey(...String(key ?? '').split(':'))) return;
    const raw = setting(SETTING_FAVORITES, {});
    const actorKey = String(actor?.uuid ?? actor?.id ?? '');
    if (!actorKey) return;
    const current = new Set(this.getFavoriteKeys(actor));
    if (current.has(key)) current.delete(key);
    else current.add(key);
    await game.settings.set(SYSTEM_ID, SETTING_FAVORITES, {
      ...(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}),
      [actorKey]: [...current].slice(0, 150),
    });
    this.scheduleRender(true);
  }

  /** Renderiza recursos exclusivamente do token selecionado, nunca de alvos sob hover.
   * classic=true reutiliza os mesmos ícones/cálculos na faixa do HUD antigo. */
  updatePortraitTurnResources(profile, actor, classic=false) {
    const wrapper = profile.querySelector(classic
      ? ".mmrpg-native-action-hud__classic-turn-strip"
      : ".mmrpg-native-action-hud__combat-icons");
    if (!wrapper) return;
    const resources = wrapper.querySelector(".mmrpg-native-action-hud__turn-resources");
    const movement = wrapper.querySelector(".mmrpg-native-action-hud__turn-movement");
    const data = hudResourceState({
      actor, token:this.hudActionToken, combat:game.combat,
      tracker:game.multiverseD616?.turnTracker, isGM:!!game.user?.isGM,
    });
    wrapper.classList.toggle("is-hidden",!data);
    const resourceSignature = JSON.stringify(data ? [
      data.actions, data.reactions, data.movement, data.remaining, data.maximum, data.mode, data.spiderHint,
    ] : null);
    if (hudTurnResourceRenderCache.get(wrapper) === resourceSignature) return;
    resources.replaceChildren();
    movement.replaceChildren();
    if (!data) { hudTurnResourceRenderCache.set(wrapper, resourceSignature); return; }
    const iconRoot = `systems/${SYSTEM_ID}/ui/compact-combat-icons/`;
    for (const [kind,count,icon,label] of [
      ["action",data.actions,"hand-fist.svg","Ação Padrão disponível"],
      ["reaction",data.reactions,"shield-halved.svg","Reação disponível"],
    ]) {
      for (let i=0; i<count; i++) {
        const chip=document.createElement("span");
        chip.className=`mmrpg-native-action-hud__turn-icon is-${kind}`;
        chip.title=label;
        const image=document.createElement("img");
        image.src=iconRoot+icon; image.alt="";
        chip.appendChild(image); resources.appendChild(chip);
      }
    }
    const remaining=Number(data.remaining.toFixed(2)).toLocaleString("pt-BR");
    const maximum=Number(data.maximum.toFixed(2)).toLocaleString("pt-BR");
    const modes={walk:"Caminhada",run:"Caminhada",flight:"Voo",swim:"Natação",
      climb:"Escalada",jump:"Salto",glide:"Planar",swingline:"Balanço",
      levitation:"Levitação",teleport:"Teleporte"};
    const mode=modes[data.mode]||data.mode;
    movement.title=`${mode}: ${remaining} de ${maximum} espaços restantes${data.spiderHint?" · "+data.spiderHint:""}`;
    data.movement.forEach((value,i)=>{
      const step=document.createElement("span");
      step.className="mmrpg-native-action-hud__movement-step";
      step.title=`Movimento ${i+1}/4: ${Math.round(value*100)}% disponível${data.spiderHint?" · "+data.spiderHint:""}`;
      const base=document.createElement("img");
      base.className="mmrpg-native-action-hud__movement-base";
      base.src=iconRoot+"chevron-right.svg"; base.alt="";
      const fill=document.createElement("span");
      fill.className="mmrpg-native-action-hud__movement-fill";
      fill.style.width=`${Math.round(value*100)}%`;
      const colored=document.createElement("img");
      colored.src=iconRoot+"chevron-right.svg"; colored.alt="";
      fill.appendChild(colored); step.append(base,fill);movement.appendChild(step);
    });
    hudTurnResourceRenderCache.set(wrapper, resourceSignature);
  }

  updatePersistentProfile(root, actor) {
    const profile = root.querySelector(".mmrpg-native-action-hud__profile");
    if (!profile) return;
    this.updatePortraitTurnResources(profile,actor);
    const portrait = profile.querySelector(".mmrpg-native-action-hud__portrait img");
    const src = portraitSource(actor?.img || `systems/${SYSTEM_ID}/icons/m.svg`);
    const alt = actor?.name ?? "Sem personagem";
    if ((portrait.getAttribute?.('src') ?? portrait.src) !== src) portrait.src = src;
    if (portrait.alt !== alt) portrait.alt = alt;
    const setText = (element, value) => { if (element.textContent !== value) element.textContent = value; };
    setText(profile.querySelector(".mmrpg-native-action-hud__profile-name"), actor?.name ?? "Nenhum personagem");
    setText(profile.querySelector(".mmrpg-native-action-hud__profile-rank"), actor
      ? `RANK ${actor.system?.attributes?.rank?.value ?? "—"}` : "Selecione um token");
    for (const resource of ["health", "focus"]) {
      const current = Math.max(0, Number(actor?.system?.[resource]?.value ?? 0) || 0);
      const maximum = Math.max(0, Number(actor?.system?.[resource]?.max ?? 0) || 0);
      const element = profile.querySelector(`.mmrpg-native-action-hud__resource.${resource}`);
      setText(element.querySelector("b"), `${current} / ${maximum}`);
      const fill = element.querySelector(".fill");
      const width = `${maximum ? Math.max(0, Math.min(100, 100 * current / maximum)) : 0}%`;
      if (fill.style.width !== width) fill.style.width = width;
    }
    setText(profile.querySelector(".mmrpg-native-action-hud__profile-karma"),
      `Karma ${actor?.system?.karma?.value ?? "—"}`);
    const quick = profile.querySelector(".mmrpg-native-action-hud__quick-abilities");
    if (quick) {
      const existing = Array.from(quick.children ?? []);
      const reusable = existing.length === ABILITY_ORDER.length &&
        existing.every((chip, index) => chip?.dataset?.action === 'ability' &&
          chip.dataset.ability === ABILITY_ORDER[index] && chip.children?.length === 2 &&
          chip.children[0]?.className === 'ability-label' &&
          chip.children[1]?.className === 'ability-value');
      if (!reusable) quick.replaceChildren();
      // No repeated teardown of all six buttons on chat/turn updates.
      // Only change text/permission when the character or combat state changes.
      const canUse = userCanUseActor(actor);
      const modeLabel = abilityHudMode() === 'combat' ? 'Combate' : 'Non-Combat Check';
      for (const [index, key] of ABILITY_ORDER.entries()) {
        let chip = reusable ? existing[index] : null;
        if (!reusable) {
          chip = document.createElement("button");
          chip.type = 'button';
          chip.className = 'mmrpg-native-action-hud__quick-ability';
          chip.dataset.action = 'ability';
          chip.dataset.ability = key;
          const label = document.createElement('span');
          label.className = 'ability-label';
          const value = document.createElement('strong');
          value.className = 'ability-value';
          chip.append(label, value);
          quick.appendChild(chip);
        }
        const label = chip.children[0];
        const value = chip.children[1];
        const text = abilityHudText(actor, key);
        if (label.textContent !== ABILITY_LABELS[key]) label.textContent = ABILITY_LABELS[key];
        if (value.textContent !== text) value.textContent = text;
        if (chip.disabled !== !canUse) chip.disabled = !canUse;
        const title = `Rolar ${ABILITY_LABELS[key]} (${modeLabel}: ${text})`;
        if (chip.title !== title) {
          chip.title = title;
          chip.setAttribute('aria-label', title);
        }
      }
    }
  }

  /** Present existing, fully automated shortcuts as a two-row, ten-slot hotbar.
   * The extra shortcuts remain available by scrolling; no actions are discarded.
   * All clicks still use the normal native HUD onClick and Item.roll pipeline.
   */
  decoratePersistentHotbar(body) {
    if (!body) return;
    const buttons = [...body.querySelectorAll(".mmrpg-native-action-hud__action")];
    const rows = 5;
    const getLabel = button => {
      const name = button.querySelector(".name");
      const powerName = name?.querySelector?.(".power-name")?.textContent?.trim?.();
      const equipmentName = name?.querySelector?.(".equipment-name")?.textContent?.trim?.();
      return powerName
        ? `${powerName} ${equipmentName ?? ""}`.trim()
        : (name?.textContent?.trim() || button.dataset.ability || "Ação");
    };
    const favorites = new Set(this.getFavoriteKeys(this.selectedActor));
    buttons.sort((left, right) =>
      shortcutPriority(right) - shortcutPriority(left) ||
      Number(favorites.has(right.dataset.favoriteKey)) - Number(favorites.has(left.dataset.favoriteKey)) ||
      compareNames(getLabel(left), getLabel(right)));
    for (const button of buttons) {
      button.classList.add("is-hotbar-slot");
      const label = getLabel(button);
      button.setAttribute("aria-label", label);
      // Attached/borrowed powers stay visually distinct from native powers.
      if (button.classList.contains("attached-power") || button.classList.contains("weapon")) {
        button.classList.add("is-item-shortcut");
      }
      // Ensure the item name remains easy to identify on hover for equipment- and weapon-based shortcuts.
      if (button.classList.contains("attached-power")) {
        const sourceName = button.dataset.itemId ? (button.querySelector('.equipment-name')?.textContent?.replace(/[()]/g,'').trim() || "") : "";
        if (sourceName) {
          button.dataset.mmhtTitle = `${label} — ${sourceName}`;
          button.setAttribute("title", `${label} — ${sourceName}`);
        }
      } else if (button.classList.contains("weapon")) {
        const weaponName = button.querySelector(".name")?.textContent?.trim?.();
        if (weaponName) {
          button.dataset.mmhtTitle = weaponName;
          button.setAttribute("title", weaponName);
        }
      }
      // Keep existing D616 rich tooltip metadata and show a native fallback for synthetic shortcuts.
      if (!button.dataset.mmhtTitle) button.title = label;
      if (!button.querySelector("img")) {
        const symbol = document.createElement("span");
        symbol.className = "mmrpg-native-action-hud__slot-symbol";
        symbol.setAttribute("aria-hidden", "true");
        symbol.textContent = label.slice(0,2).toUpperCase();
        button.insertBefore(symbol, button.firstChild);
      }
      body.appendChild(button);
    }
    const columns = Math.max(1, Math.ceil(buttons.length / rows));
    // No fake empty slots: the responsive grid fills sequentially from top-left.
    body.querySelectorAll('.mmrpg-native-action-hud__slot-empty').forEach(node => node.remove());
    body.dataset.shortcuts = String(buttons.length);
    body.style.setProperty("--mmrpg-persistent-body-columns", String(columns));
    body.style.setProperty("--mmrpg-persistent-body-rows", String(rows));
    this.root?.style?.setProperty?.("--mmrpg-persistent-body-columns", String(columns));
    this.root?.style?.setProperty?.("--mmrpg-persistent-body-rows", String(rows));
  }

  /** Client-side size is independent of the classic draggable action HUD. */
  persistentSizeLimit() {
    const viewportWidth = Math.max(500, Number(window.innerWidth) || 1280);
    const viewportHeight = Math.max(400, Number(window.innerHeight) || 800);
    const profile = viewportWidth <= 860 ? Math.max(295, viewportWidth * .49) : PERSISTENT_PROFILE_WIDTH;
    return {
      minWidth: Math.min(viewportWidth - 6, Math.ceil(profile) + PERSISTENT_SLOT + PERSISTENT_CHROME + 2),
      maxWidth: viewportWidth - 6,
      minHeight: Math.min(PERSISTENT_MIN_HEIGHT, viewportHeight - 36),
      maxHeight: Math.max(PERSISTENT_MIN_HEIGHT, viewportHeight - 36),
    };
  }

  applyPersistentSize(body = this.root?.querySelector('.mmrpg-native-action-hud__body')) {
    if (!this.root || !persistentMode() || this._persistentResize) return false;
    const count = Number(body?.dataset.shortcuts ?? 0);
    const saved = setting(SETTING_PERSISTENT_SIZE, {});
    // Read settings even on a lightweight refresh: a client-side size change
    // may not emit a world Document hook. Only write CSS if inputs differ.
    const key = JSON.stringify([count, saved?.width, saved?.height, window.innerWidth, window.innerHeight]);
    if (this._persistentSizeCache?.root === this.root && this._persistentSizeCache.key === key) return false;
    const naturalCols = Math.max(1, Math.ceil(count / 5));
    const constraints = this.persistentSizeLimit();
    const defaultWidth = PERSISTENT_PROFILE_WIDTH +
      naturalCols * PERSISTENT_SLOT + (naturalCols - 1) * PERSISTENT_GAP + PERSISTENT_CHROME;
    const rawWidth = Number(saved?.width) > 0 ? Number(saved.width) : defaultWidth;
    const rawHeight = Number(saved?.height) > 0 ? Number(saved.height) : PERSISTENT_DEFAULT_HEIGHT;
    const width = Math.max(constraints.minWidth, Math.min(constraints.maxWidth, Math.round(rawWidth)));
    const height = Math.max(constraints.minHeight, Math.min(constraints.maxHeight, Math.round(rawHeight)));
    this.setPersistentSize(width, height);
    this._persistentSizeCache = {root: this.root, key};
    return true;
  }

  setPersistentSize(width, height) {
    if (!this.root) return;
    this._persistentSizeCache = null;
    this.root.style.setProperty('--mmrpg-persistent-user-width', `${width}px`);
    this.root.style.setProperty('--mmrpg-persistent-user-height', `${height}px`);
    document.body?.style?.setProperty?.('--mmrpg-d616-player-offset', `${height + 23}px`);
  }

  /** Reflow only DOM cells (never activate or copy a power). More columns fit
   * at larger widths; a smaller width grows the vertical list and adds a
   * scrollbar. The source order remains alphabetical, top-to-bottom first. */
  reflowPersistentHotbar(body) {
    if (!body || !this.root) return;
    const buttons = [...body.querySelectorAll('.mmrpg-native-action-hud__action')];
    const measuredWidth = body.clientWidth;
    let bodyWidth = measuredWidth;
    if (!bodyWidth) {
      const rootWidth = this.root.getBoundingClientRect?.().width ?? 0;
      const profileWidth = this.root.querySelector('.mmrpg-native-action-hud__profile')?.getBoundingClientRect?.().width ?? PERSISTENT_PROFILE_WIDTH;
      bodyWidth = Math.max(0, rootWidth - profileWidth);
    }
    const cols = Math.max(1, Math.floor((bodyWidth - PERSISTENT_CHROME + PERSISTENT_GAP) / (PERSISTENT_SLOT + PERSISTENT_GAP)));
    // Column-major alphabetic order: top-to-bottom, then next column.
    // Available width controls the number of columns; extra rows scroll.
    // No placeholder cells or unused gaps before the final slot.
    for (const node of body.querySelectorAll('.mmrpg-native-action-hud__slot-empty')) node.remove();
    for (const button of buttons) {
      button.style.removeProperty('grid-column');
      button.style.removeProperty('grid-row');
    }
    const rows = Math.max(1, Math.ceil(buttons.length / cols));
    body.style.setProperty('--mmrpg-persistent-body-columns', String(cols));
    body.style.setProperty('--mmrpg-persistent-body-rows', String(rows));
    body.dataset.visibleColumns = String(cols);
    body.dataset.visibleRows = String(rows);
    this._persistentFlow = {body, width: measuredWidth};
  }

  _cancelGesture(key) {
    const state = this[key];
    if (!state) return;
    this[key] = null;
    state.cleanup?.();
    state.root?.classList.remove('is-dragging', 'is-resizing');
  }

  _bindGesture(key, move, finish) {
    const state = this[key];
    state.root = this.root;
    const onMove = event => {
      if (this[key] === state && this.root === state.root && event.pointerId === state.pointerId)
        move(event);
    };
    const onEnd = event => {
      if (this[key] !== state || event.pointerId !== state.pointerId) return;
      if (this.root !== state.root) return this._cancelGesture(key);
      state.cleanup();
      Promise.resolve(finish()).catch(error =>
        console.error(`[${SYSTEM_ID}] Native Action HUD gesture save failed`, error));
    };
    state.cleanup = () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onEnd);
      document.removeEventListener('pointercancel', onEnd);
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onEnd);
    document.addEventListener('pointercancel', onEnd);
  }

  /** Resize from the header's top-right corner; bottom-left stays anchored. */
  startPersistentResize(event) {
    if (event.button !== 0 || !this.root || !persistentMode() || this._persistentResize || this._drag || this._resize) return;
    event.preventDefault();
    event.stopPropagation?.();
    const rect = this.root.getBoundingClientRect();
    this._persistentResize = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      width: rect.width,
      height: rect.height,
    };
    this.root.classList.add('is-resizing');
    this._bindGesture('_persistentResize', e => this.resizePersistent(e), () => this.endPersistentResize());
  }

  resizePersistent(event) {
    const state = this._persistentResize;
    if (!state || !this.root || event.pointerId !== state.pointerId) return;
    const limit = this.persistentSizeLimit();
    const width = Math.round(Math.max(limit.minWidth, Math.min(limit.maxWidth, state.width + event.clientX - state.startX)));
    const height = Math.round(Math.max(limit.minHeight, Math.min(limit.maxHeight, state.height + state.startY - event.clientY)));
    this.setPersistentSize(width, height);
    this.reflowPersistentHotbar(this.root.querySelector('.mmrpg-native-action-hud__body'));
  }

  async endPersistentResize() {
    const state = this._persistentResize;
    this._cancelGesture("_persistentResize");
    this.root?.classList.remove('is-resizing');
    if (!state || !this.root || (state.root && this.root !== state.root)) return;
    const rect = this.root.getBoundingClientRect();
    await game.settings.set(SYSTEM_ID, SETTING_PERSISTENT_SIZE, {
      width: Math.round(rect.width), height: Math.round(rect.height),
    });
  }

  applyPersistentPosition() {
    if (!this.root) return;
    // Absolute corner anchor: no user-selectable positions or empty gutters.
    this.root.style.top = "auto";
    this.root.style.bottom = "0px";
    this.root.style.right = "auto";
    this.root.style.left = "0px";
    this.root.style.transform = "none";
    this.root.style.width = "";
  }

  renderAbilities(body, actor) {
    body.classList.remove("is-powers");
    body.classList.add("is-abilities");
    const canUse = userCanUseActor(actor);
    for (const key of ABILITY_ORDER) {
      const ability = actor.system?.abilities?.[key];
      if (!ability) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mmrpg-native-action-hud__action ability";
      button.dataset.action = "ability";
      button.dataset.ability = key;
      button.disabled = !canUse;
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = ability.label ?? ABILITY_LABELS[key];
      const value = document.createElement("span");
      value.className = "value";
      value.textContent = abilityHudText(actor, key);
      button.title = `${ability.label ?? ABILITY_LABELS[key]} — ${abilityHudMode() === 'combat' ? 'Combate' : 'Non-Combat Check'} (${value.textContent})`;
      button.append(name, value);
      body.appendChild(button);
    }
  }

  renderVehicleCommands(body) {
    const context=this.vehicleHudContext;
    if(!context)return;
    const target=this._vehicleView==='vehicle' ? context.characterActor : context.shipActor;
    for(const [action,label,title,icon] of [
      ['vehicle-switch',this._vehicleView==='vehicle'
        ? `Personagem: ${target.name}` : `Veículo: ${target.name}`,
        'Alternar entre os poderes do personagem e os poderes do veículo','fa-solid fa-repeat'],
      ['vehicle-disembark','Desembarcar (grátis)',
        'Desembarque gratuito: não consome deslocamento nem Ação de Movimento','fa-solid fa-person-walking-arrow-right'],
    ]) {
      const button=document.createElement('button');
      button.type='button';
      button.className='mmrpg-native-action-hud__action power is-vehicle-command';
      button.dataset.action=action;
      button.dataset.vehicleCommand='true';
      button.title=title;
      const img=document.createElement('i');img.className=icon;img.setAttribute('aria-hidden','true');
      const name=document.createElement('span');name.className='name';name.textContent=label;
      button.append(img,name);body.appendChild(button);
    }
  }

  renderPowers(body, actor, snapshot = this.readShortcutSnapshot(actor)) {
    body.classList.remove("is-abilities");
    body.classList.add("is-powers");
    this.renderVehicleCommands(body);
    if(possessionOwner(actor,game.user)&&snapshot.possession.length){
      const b=document.createElement("button");b.type="button";b.className="mmrpg-native-action-hud__action power is-vehicle-command";b.dataset.action="possessed-vehicle";b.dataset.vehicleCommand="true";b.title="Possess Vehicle — ordens de movimento e testes de operação";const icon=document.createElement("i");icon.className="fa-solid fa-fire";const name=document.createElement("span");name.className="name";name.textContent="Veículo possuído";b.append(icon,name);body.appendChild(b);
    }
    const canUse = userCanUseActor(actor);
    const favorites = this.getFavoriteKeys(actor);
    const powers = withFavoriteFirst(snapshot.items
      .filter(isPowerAvailableForHud), item => favoriteItemKey('power', item.id ?? item._id),
      favorites, (left, right) => compareNames(left.name, right.name));
    const weapons = withFavoriteFirst(snapshot.items
      .filter(isEquippedWeaponForHud), item => favoriteItemKey('weapon', item.id ?? item._id),
      favorites, (left, right) => compareNames(left.name, right.name));
    const itemPowers = snapshot.items
      .filter(item=>item?.type==='item' && actionableAttachedPowers(item).length)
      .sort((a,b)=>compareNames(a.name,b.name));
    const escapes=snapshot.escapes;
    const recoveries=snapshot.recoveries;
    const linkResistances=snapshot.linkResistances;
    for(const entry of linkResistances){
      const button=document.createElement('button');button.type='button';
      button.className='mmrpg-native-action-hud__action power';
      button.dataset.action='link-resistance';button.dataset.messageId=entry.id;
      button.dataset.linkResistance='true';
      button.disabled=!canUse||!!entry.reason;
      const img=document.createElement('img');img.src=`systems/${SYSTEM_ID}/icons/m.svg`;img.alt='';
      const label=document.createElement('span');label.className='name';label.textContent='Resistir: Telepathic Link';
      if(linkResistances.length>1)label.textContent+=` (${entry.sourceName})`;
      const description=`Vínculo de ${entry.sourceName} · Logic TN ${entry.tn} · Ação Padrão · 0 Focus.`;
      button.title=`${label.textContent} — ${description}${entry.reason?' '+entry.reason:''}`;
      button.dataset.mmhtType='Power';button.dataset.mmhtTitle=label.textContent;
      button.dataset.mmhtDesc=description;button.dataset.mmhtEffect=entry.reason??'Solicitar resistência ao Mestre. Sucesso rompe o vínculo; falha mantém o vínculo.';
      button.append(img,label);body.appendChild(button);
    }
    const networkResistances=snapshot.networkResistances;
    for(const entry of networkResistances){
      const button=document.createElement('button');button.type='button';
      button.className='mmrpg-native-action-hud__action power';
      button.dataset.action='network-resistance';button.dataset.effectId=entry.id;
      button.dataset.linkResistance='true';
      button.disabled=!canUse||!!entry.reason;
      const img=document.createElement('img');img.src=`systems/${SYSTEM_ID}/icons/m.svg`;img.alt='';
      const label=document.createElement('span');label.className='name';label.textContent='Resistir: Telepathic Network';
      if(networkResistances.length>1)label.textContent+=` (${entry.sourceName})`;
      const description=`Rede de ${entry.sourceName} · Logic TN ${entry.tn} · Ação Padrão · 0 Focus.`;
      button.title=`${label.textContent} — ${description}${entry.reason?' '+entry.reason:''}`;
      button.dataset.mmhtType='Power';button.dataset.mmhtTitle=label.textContent;
      button.dataset.mmhtDesc=description;button.dataset.mmhtEffect=entry.reason??'Solicitar resistência ao Mestre. Sucesso desliga apenas este participante da rede.';
      button.append(img,label);body.appendChild(button);
    }
    const emotionResistances=snapshot.emotionResistances;
    for(const entry of emotionResistances){
      const button=document.createElement('button');button.type='button';
      button.className='mmrpg-native-action-hud__action power';
      button.dataset.action='emotion-resistance';button.dataset.effectId=entry.id;
      button.dataset.emotionResistance='true';
      button.disabled=!canUse||!!entry.reason;
      const img=document.createElement('img');img.src=`systems/${SYSTEM_ID}/icons/m.svg`;img.alt='';
      const label=document.createElement('span');label.className='name';label.textContent='Resistir: '+entry.name;
      const description='Ego vs defesa de Ego do telepata · sem gasto de ação ou Focus.';
      button.title=`${label.textContent} — ${description}${entry.reason?' '+entry.reason:''}`;
      button.dataset.mmhtType='Power';button.dataset.mmhtTitle=label.textContent;
      button.dataset.mmhtDesc=description;button.dataset.mmhtEffect=entry.reason??'O Mestre confirma se a emoção pode induzir uma ação normalmente repreensível. Sucesso encerra a influência; Fantástico concede imunidade emocional por 24h.';
      button.append(img,label);body.appendChild(button);
    }
    const memoryRecoveries=snapshot.memoryRecoveries;
    for(const entry of memoryRecoveries){
      const button=document.createElement('button');button.type='button';
      button.className='mmrpg-native-action-hud__action power';
      button.dataset.action='memory-recovery';button.dataset.effectId=entry.id;
      button.dataset.memoryRecovery='true';button.disabled=!canUse||!!entry.reason;
      const img=document.createElement('img');img.src=`systems/${SYSTEM_ID}/icons/m.svg`;img.alt='';
      const label=document.createElement('span');label.className='name';
      label.textContent=game.user?.isGM?'Questionar: '+entry.name:entry.name;
      const description='Logic · TN definido pelo Mestre · sem gasto de ação ou Focus.'+(entry.detail?' '+entry.detail:'');
      button.title=`${label.textContent} — ${description}${entry.reason?' '+entry.reason:''}`;
      button.dataset.mmhtType='Power';button.dataset.mmhtTitle=label.textContent;
      button.dataset.mmhtDesc=description;button.dataset.mmhtEffect=entry.reason??'Quando houver uma boa razão narrativa, o Mestre autoriza a tentativa de recuperar a memória.';
      button.append(img,label);body.appendChild(button);
    }
    const naturalHealing=snapshot.naturalHealing;
    if(naturalHealing){
      const button=document.createElement('button');button.type='button';
      button.className='mmrpg-native-action-hud__action power';
      button.dataset.action='healing-factor-outside';button.disabled=!canUse;
      const img=document.createElement('img');img.src=`systems/${SYSTEM_ID}/icons/m.svg`;img.alt='';
      const label=document.createElement('span');label.className='name';
      label.textContent='Healing Factor: recuperar';
      button.title='Fora de combate: recuperar Health igual a Resilience por turno narrativo, sob controle do Mestre.';
      button.append(img,label);body.appendChild(button);
    }
    if(snapshot.restoring){
      const button=document.createElement('button');button.type='button';
      button.className='mmrpg-native-action-hud__action power';
      button.dataset.action='restoring-factor-outside';button.disabled=!canUse;
      const img=document.createElement('img');img.src=`systems/${SYSTEM_ID}/icons/m.svg`;img.alt='';
      const label=document.createElement('span');label.className='name';
      label.textContent='Restoring Factor: recuperar';
      button.title='Fora de combate: recuperar Focus igual a Vigilance por turno narrativo, sob controle do Mestre.';
      button.append(img,label);body.appendChild(button);
    }
    const burning=snapshot.burning;
    if(burning){
      const button=document.createElement('button');button.type='button';
      button.className='mmrpg-native-action-hud__action power';
      button.dataset.action='extinguish-faltine';button.disabled=!canUse;
      const img=document.createElement('img');img.src=`systems/${SYSTEM_ID}/icons/four-elements.svg`;img.alt='';
      const label=document.createElement('span');label.className='name';label.textContent='Apagar: Chamas de Faltine';
      button.title='Ação Padrão para apagar as chamas. Fora de combate, o Mestre define o tempo necessário.';
      button.append(img,label);body.appendChild(button);
    }
    for(const name of snapshot.heldPowers){
      const button=document.createElement('button');button.type='button';
      button.className='mmrpg-native-action-hud__action power';
      button.dataset.action='held-follow-up';button.dataset.powerName=name;button.disabled=!canUse;
      const img=document.createElement('img');img.src=`systems/${SYSTEM_ID}/icons/m.svg`;img.alt='';
      const label=document.createElement('span');label.className='name';
      label.textContent=name==='Hellfire Chains'?'Atacar: Correntes Infernais':'Esmagar: Coiling Crush';
      button.title=name==='Hellfire Chains'
        ?'Rodadas seguintes: escolha alvo agarrado, teste Ego vs Resilience; Health e Focus no mesmo ataque.'
        :'Turnos seguintes: gasta Movimento, teste Melee vs Resilience, dano Health.';
      button.append(img,label);body.appendChild(button);
    }
    for(const escape of escapes){
      const button=document.createElement('button');button.type='button';
      button.className='mmrpg-native-action-hud__action power';
      button.dataset.action='escape';button.dataset.escapeId=escape.id;
      button.disabled=!canUse;
      const img=document.createElement('img');img.src=`systems/${SYSTEM_ID}/icons/m.svg`;img.alt='';
      const label=document.createElement('span');label.className='name';
      label.textContent=`Escapar: ${escape.power}`;
      const check=`Melee contra ${escape.tn ? 'TN '+escape.tn : 'a defesa de Melee do controlador'}`;
      button.title=`${label.textContent} — ${check} · Ação Padrão ou Reação`;
      button.dataset.mmhtType='Power';
      button.dataset.mmhtTitle=label.textContent;
      button.dataset.mmhtDesc=check;
      button.dataset.mmhtAction='Ação Padrão no seu turno ou Reação disponível';
      button.dataset.mmhtEffect='Em caso de sucesso, você se liberta desta restrição. Em caso de falha, ela permanece.';
      button.append(img,label);body.appendChild(button);
    }
    for(const recovery of recoveries){
      const button=document.createElement('button');button.type='button';
      button.className='mmrpg-native-action-hud__action power';
      button.dataset.action='condition-recovery';button.dataset.conditionId=recovery.id;
      button.disabled=!canUse;
      const img=document.createElement('img');img.src=`systems/${SYSTEM_ID}/icons/m.svg`;img.alt='';
      const label=document.createElement('span');label.className='name';
      label.textContent=`Remover: ${recovery.label}`;
      button.title=`Ação Padrão — ${recovery.abilityLabel} TN ${recovery.tn}`;
      button.append(img,label);body.appendChild(button);
    }
    if (!powers.length && !weapons.length && !itemPowers.length && !escapes.length && !recoveries.length && !linkResistances.length && !networkResistances.length && !emotionResistances.length && !memoryRecoveries.length && !burning && !naturalHealing && !snapshot.heldPowers.length) {
      const empty = document.createElement("p");
      empty.className = "mmrpg-native-action-hud__empty";
      empty.textContent = localize("MULTIVERSE_D616.ActionHud.NoPowers");
      body.appendChild(empty);
    }
    for (const item of powers) {
      const itemId = item.id ?? item._id;
      if (!itemId) continue;
      const button = document.createElement("button");
      button.type = "button";
      button.className = "mmrpg-native-action-hud__action power";
      button.dataset.action = "power";
      button.dataset.itemId = itemId;
      const energyBlocked=isEnergyAbsorptionPower(item)&&(snapshot.energyPending||snapshot.energyActive);
      button.disabled = !canUse || energyBlocked;
      const image = document.createElement("img");
      image.src = item.img || `systems/${SYSTEM_ID}/icons/super-powers.svg`;
      image.alt = "";
      const name = document.createElement("span");
      name.className = "name";
      name.textContent = item.name ?? "(Power)";
      button.append(image, name);
      applyPowerTooltip(button, item);
      if(energyBlocked){
        const reason=snapshot.energyPending?'Reação já preparada; aguardando dano Health confirmado.'
          :`Energy Absorption ativo: gaste ${snapshot.energyCredit} Focus absorvido antes de usar novamente.`;
        button.title=reason;button.dataset.mmhtTitle=reason;
      }
      body.appendChild(button);
    }
    if (weapons.length) {
      const heading = document.createElement("div");
      heading.className = "mmrpg-native-action-hud__group-title";
      heading.textContent = localize("MULTIVERSE_D616.ActionHud.EquippedWeapons");
      body.appendChild(heading);
      for (const item of weapons) {
        const itemId = item.id ?? item._id;
        if (!itemId) continue;
        const button = document.createElement("button");
        button.type = "button";
        button.className = "mmrpg-native-action-hud__action power weapon";
        button.dataset.action = "weapon";
        button.dataset.itemId = itemId;
        button.disabled = !canUse;
        const image = document.createElement("img");
        image.src = item.img || `systems/${SYSTEM_ID}/icons/weapons.svg`;
        image.alt = "";
        const name = document.createElement("span");
        name.className = "name";
        name.textContent = item.name ?? "(Weapon)";
        button.append(image, name);
        applyPowerTooltip(button, item);
        body.appendChild(button);
        this.renderAttachedPowerButtons(body,item,canUse);
      }
    }
    if(itemPowers.length) {
      const heading=document.createElement('div');
      heading.className='mmrpg-native-action-hud__group-title';
      heading.textContent=localize('MULTIVERSE_D616.ActionHud.AttachedItemPowers');
      body.appendChild(heading);
      for(const item of itemPowers) this.renderAttachedPowerButtons(body,item,canUse);
    }
  }

  renderAttachedPowerButtons(body,carrier,canUse) {
    for(const entry of actionableAttachedPowers(carrier)) {
      const button=document.createElement('button');
      button.type='button';
      button.className='mmrpg-native-action-hud__action power attached-power';
      button.dataset.action='attached-power';
      button.dataset.itemId=carrier.id??carrier._id;
      button.dataset.powerId=entry.id;
      button.disabled=!canUse || !attachedPowerUsable(carrier);
      const img=document.createElement('img');
      img.src=entry.img || `systems/${SYSTEM_ID}/icons/super-powers.svg`;
      img.alt='';
      const label=document.createElement('span');label.className='name';
      const powerName=document.createElement('span');powerName.className='power-name';
      powerName.textContent=entry.name || '(Power)';
      const equipmentName=document.createElement('span');equipmentName.className='equipment-name';
      equipmentName.textContent=`(${carrier.name})`;
      label.append(powerName,equipmentName);
      button.title=`${entry.name} (${carrier.name})`;
      button.append(img,label);
      applyPowerTooltip(button,{type:'power',name:entry.name,system:entry.data?.system??{}});
      body.appendChild(button);
    }
  }

  async onShortcutContextMenu(event) {
    const shortcut = event.target.closest?.('.mmrpg-native-action-hud__action[data-favorite-key]');
    if (!shortcut || !this.root?.contains?.(shortcut)) return;
    // Avoid Foundry's item menu on these shortcuts, and leave all other right-clicks alone.
    event.preventDefault();
    event.stopPropagation();
    const actor = this.selectedActor;
    if (!actor || !userCanUseActor(actor) || this._favoriteSavePending) return;
    const key = shortcut.dataset.favoriteKey;
    if (!key) return;
    this._favoriteSavePending = true;
    try {
      await this.toggleFavorite(actor, key);
    } catch (error) {
      console.error(`[${SYSTEM_ID}] Não foi possível salvar o favorito`, error);
      ui.notifications?.error?.('Não foi possível alterar o favorito.');
    } finally {
      this._favoriteSavePending = false;
    }
  }

  async onClick(event) {
    if (event.target.closest?.("[data-action='portrait']")) {
      const actor = this.selectedActor;
      actor?.sheet?.render?.(true);
      return;
    }
    const collapseButton = event.target.closest?.("[data-action='collapse']");
    if (collapseButton) {
      if (persistentMode()) return; // resized by pointer drag, not minimized
      const collapsed = !Boolean(setting(SETTING_COLLAPSED, false));
      await game.settings.set(SYSTEM_ID, SETTING_COLLAPSED, collapsed);
      this.scheduleRender(true);
      return;
    }

    const tabButton = event.target.closest?.("[data-tab]");
    if (tabButton) {
      const tab = tabButton.dataset.tab === "powers" ? "powers" : "abilities";
      this._activeTab = tab;
      await game.settings.set(SYSTEM_ID, SETTING_TAB, tab);
      this.scheduleRender(true);
      return;
    }

    const karmaButton=event.target.closest?.('[data-action="karma"]');
    if(karmaButton && !karmaButton.disabled){
      karmaButton.disabled=true;
      try{await openKarmaDialog(this.selectedActor,this.hudActionToken);}catch(e){ui.notifications?.warn?.(e.message??String(e));}
      finally{karmaButton.disabled=false;}
      return;
    }
    const maneuverButton=event.target.closest?.('[data-action="team-maneuver"]');
    if(maneuverButton && !maneuverButton.disabled) {
      const actor=this.selectedActor;
      if(actor?.type==='character' && userCanUseActor(actor)) await openTeamManeuverDialog(actor);
      return;
    }
    const possessionButton=event.target.closest?.('[data-action="possessed-vehicle"]');
    if(possessionButton&&!possessionButton.disabled){possessionButton.disabled=true;try{await openPossessedVehicleCommand(this.selectedActor);}catch(e){ui.notifications?.warn?.(e.message);}finally{possessionButton.disabled=false;}return;}
    const vehicleButton=event.target.closest?.('[data-action="vehicle-switch"], [data-action="vehicle-disembark"]');
    if(vehicleButton && !vehicleButton.disabled) {
      const context=this.vehicleHudContext;
      if(!context)return;
      if(vehicleButton.dataset.action==='vehicle-switch') {
        this._vehicleView=this._vehicleView==='vehicle'?'character':'vehicle';
        this._lastSignature='';
        this.scheduleRender(true);
      } else {
        vehicleButton.disabled=true;
        try {
          const requested=await requestVehicleDisembark(context);
          if(requested && !game.user?.isGM)ui.notifications?.info?.('Desembarque solicitado ao Mestre.');
          if(requested && game.user?.isGM){this._vehicleView='character';this.scheduleRender(true);}
        } catch(error){ui.notifications?.error?.(error?.message??'Não foi possível desembarcar.');}
        finally{vehicleButton.disabled=false;}
      }
      return;
    }
    const actionButton = event.target.closest?.("[data-action='ability'], [data-action='power'], [data-action='weapon'], [data-action='attached-power'], [data-action='escape'], [data-action='link-resistance'], [data-action='network-resistance'], [data-action='emotion-resistance'], [data-action='memory-recovery'], [data-action='condition-recovery'], [data-action='extinguish-faltine'], [data-action='healing-factor-outside'], [data-action='restoring-factor-outside'], [data-action='held-follow-up']");
    if (!actionButton || actionButton.disabled) return;
    const actor = this.selectedActor;
    if (!actor) return;
    if(game.multiverseD616?.turnTracker?.canActDuringTimeOut?.(actor)===false){ui.notifications?.warn?.('Time-Out: personagem congelado.');return;}
    // Keep D616's existing item.roll() and automated combat engine. Resolve the
    // pinned actor to its real token when one is present on the current scene.
    if (persistentMode() && actor !== this.selectedToken?.actor) {
      const token = canvas?.tokens?.placeables?.find?.(t =>
        (t?.actor?.uuid === actor.uuid || (!actor.uuid && t?.actor?.id === actor.id)) &&
        (game.user?.isGM || t.isOwner));
      token?.control?.({ releaseOthers: true });
    }
    actionButton.disabled = true;
    actionButton.classList.add("is-busy");
    try {
      if (actionButton.dataset.action === "ability") {
        await rollAbility(actor, actionButton.dataset.ability);
      } else if(actionButton.dataset.action === 'escape') {
        await choosePowerEscape(actor,actionButton.dataset.escapeId);
      } else if(actionButton.dataset.action === 'link-resistance') {
        await useLinkResistanceShortcut(actor,actionButton.dataset.messageId);
      } else if(actionButton.dataset.action === 'network-resistance') {
        await useNetworkResistanceShortcut(actor,actionButton.dataset.effectId);
      } else if(actionButton.dataset.action === 'emotion-resistance') {
        await useEmotionResistanceShortcut(actor,actionButton.dataset.effectId);
      } else if(actionButton.dataset.action === 'memory-recovery') {
        await useMemoryRecoveryShortcut(actor,actionButton.dataset.effectId);
      } else if(actionButton.dataset.action === 'condition-recovery') {
        await attemptConditionRecovery(actor,actionButton.dataset.conditionId);
      } else if(actionButton.dataset.action === 'extinguish-faltine') {
        await extinguishFaltine(actor);
      } else if(actionButton.dataset.action === 'healing-factor-outside') {
        await healOutsideCombat(actor);
      } else if(actionButton.dataset.action === 'restoring-factor-outside') {
        await restoreOutsideCombat(actor);
      } else if(actionButton.dataset.action === 'held-follow-up') {
        await useHeldFollowUp(actor,actionButton.dataset.powerName);
      } else if(actionButton.dataset.action === 'attached-power') {
        const carrier=actor.items?.get?.(actionButton.dataset.itemId);
        if (carrier && attachedPowerUsable(carrier,actor) &&
            actionableAttachedPowers(carrier).some(entry=>entry.id===actionButton.dataset.powerId)) {
          await activateAttachedPower(carrier,actionButton.dataset.powerId,actor);
        }
      } else {
        const item = actor.items?.get?.(actionButton.dataset.itemId);
        if (item?.type === "power" || isEquippedWeaponForHud(item)) await item.roll();
      }
    } catch (error) {
      console.error(`[${SYSTEM_ID}] Native Action HUD action failed`, error);
      ui.notifications.error(error?.message ?? "Falha ao executar a ação.");
    } finally {
      actionButton.classList.remove("is-busy");
      if(actionButton.dataset.action==='link-resistance') {
        const entry=listLinkResistanceShortcuts(actor).find(x=>x.id===actionButton.dataset.messageId);
        actionButton.disabled=!userCanUseActor(actor)||!entry||!!entry.reason;
        this.scheduleRender(false);
      } else if(actionButton.dataset.action==='network-resistance') {
        const entry=listNetworkResistanceShortcuts(actor).find(x=>x.id===actionButton.dataset.effectId);
        actionButton.disabled=!userCanUseActor(actor)||!entry||!!entry.reason;
        this.scheduleRender(false);
      } else if(actionButton.dataset.action==='emotion-resistance') {
        const entry=listEmotionResistanceShortcuts(actor).find(x=>x.id===actionButton.dataset.effectId);
        actionButton.disabled=!userCanUseActor(actor)||!entry||!!entry.reason;
        this.scheduleRender(false);
      } else if(actionButton.dataset.action==='memory-recovery') {
        const entry=listMemoryRecoveryShortcuts(actor).find(x=>x.id===actionButton.dataset.effectId);
        actionButton.disabled=!userCanUseActor(actor)||!entry||!!entry.reason;
        this.scheduleRender(false);
      } else if(actionButton.dataset.action==='attached-power') {
        const carrier=actor.items?.get?.(actionButton.dataset.itemId);
        actionButton.disabled=!userCanUseActor(actor)||!attachedPowerUsable(carrier,actor)||
          !actionableAttachedPowers(carrier).some(entry=>entry.id===actionButton.dataset.powerId);
      } else {
        const used=actor.items?.get?.(actionButton.dataset.itemId);
        actionButton.disabled = !userCanUseActor(actor) || (isEnergyAbsorptionPower(used)&&
          (!!pendingAbsorption(actor)||activeAbsorption(actor)));
      }
    }
  }

  applyStoredWidth() {
    if (persistentMode() || !this.root || this._resize) return;
    const saved = setting(SETTING_WIDTH, HUD_DEFAULT_WIDTH);
    this.root.style.width = `${normalizeHudWidth(saved, window.innerWidth)}px`;
  }

  fitPowerWidthToContent() {
    if (!this.root || this._resize || this._currentTab !== "powers" || !this._powerCellWidth) return;
    const saved = setting(SETTING_WIDTH, HUD_DEFAULT_WIDTH);
    const fitted = snapHudWidthToPowerColumns(saved, this._powerCellWidth, window.innerWidth);
    this.root.style.width = `${fitted}px`;
  }

  startResize(event) {
    if (persistentMode()) return;
    if (event.button !== 0 || !this.root || this._drag || this._resize || this._persistentResize) return;
    event.preventDefault();
    event.stopPropagation?.();
    this._resize = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: this.root.getBoundingClientRect().width,
    };
    this.root.classList.add("is-resizing");
    this._bindGesture('_resize', e => this.resize(e), () => this.endResize());
  }

  resize(event) {
    if (!this._resize || event.pointerId !== this._resize.pointerId || !this.root) return;
    const minimum = this._currentTab === "powers" && this._powerCellWidth
      ? this._powerCellWidth + 12 : HUD_DEFAULT_WIDTH;
    const width = normalizeHudWidth(
      this._resize.startWidth + event.clientX - this._resize.startX, window.innerWidth, minimum
    );
    this.root.style.width = `${width}px`;
    this.positionWithinViewport();
  }

  async endResize() {
    const root = this.root;
    const state = this._resize;
    this._cancelGesture("_resize");
    root?.classList.remove("is-resizing");
    if (!state || !root || (state.root && root !== state.root)) return;
    const requested = root.getBoundingClientRect().width;
    const width = this._currentTab === "powers" && this._powerCellWidth
      ? snapHudWidthToPowerColumns(requested, this._powerCellWidth, window.innerWidth)
      : normalizeHudWidth(requested, window.innerWidth);
    root.style.width = `${width}px`;
    this.positionWithinViewport();
    // Width is per-user, like the existing draggable position of the HUD.
    await game.settings.set(SYSTEM_ID, SETTING_WIDTH, width);
  }

  applyStoredPosition() {
    if (!this.root) return;
    const position = setting(SETTING_POSITION, { left: 78, top: 82 });
    const left = Number(position?.left);
    const top = Number(position?.top);
    this.root.style.left = `${Number.isFinite(left) ? left : 78}px`;
    this.root.style.top = `${Number.isFinite(top) ? top : 82}px`;
  }

  positionWithinViewport() {
    if (persistentMode()) return;
    const root = this.root;
    if (!root?.isConnected) return;
    const rectangle = root.getBoundingClientRect();
    const left = Math.min(
      Math.max(8, rectangle.left),
      Math.max(8, window.innerWidth - rectangle.width - 8)
    );
    const top = Math.min(
      Math.max(8, rectangle.top),
      Math.max(8, window.innerHeight - Math.min(rectangle.height, 48) - 8)
    );
    root.style.left = `${Math.round(left)}px`;
    root.style.top = `${Math.round(top)}px`;
  }

  startDrag(event) {
    if (persistentMode()) return;
    if (event.button !== 0 || !this.root || this._drag || this._resize || this._persistentResize) return;
    event.preventDefault();
    const rectangle = this.root.getBoundingClientRect();
    this._drag = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rectangle.left,
      offsetY: event.clientY - rectangle.top,
    };
    this.root.classList.add("is-dragging");
    this._bindGesture('_drag', e => this.drag(e), () => this.endDrag());
  }

  drag(event) {
    if (!this._drag || event.pointerId !== this._drag.pointerId || !this.root) return;
    const left = event.clientX - this._drag.offsetX;
    const top = event.clientY - this._drag.offsetY;
    this.root.style.left = `${Math.round(left)}px`;
    this.root.style.top = `${Math.round(top)}px`;
    this.positionWithinViewport();
  }

  async endDrag() {
    const root = this.root;
    const state = this._drag;
    this._cancelGesture("_drag");
    root?.classList.remove("is-dragging");
    if (!state || !root || (state.root && root !== state.root)) return;
    const rectangle = root.getBoundingClientRect();
    await game.settings.set(SYSTEM_ID, SETTING_POSITION, {
      left: Math.round(rectangle.left),
      top: Math.round(rectangle.top),
    });
  }
}

function registerSettings() {
  game.settings.register(SYSTEM_ID, SETTING_FAVORITES, {
    scope: 'client', config: false, type: Object, default: {},
  });
  game.settings.register(SYSTEM_ID, SETTING_PERSISTENT_SIZE, {
    scope: "client", config: false, type: Object, default: {},
  });
  game.settings.register(SYSTEM_ID, SETTING_PERSISTENT, {
    name: "D616 — HUD persistente experimental",
    hint: "Mostra um painel fixo com retrato, Health, Focus, Karma e os mesmos atalhos do HUD nativo. Desative para voltar imediatamente ao HUD tradicional.",
    scope: "client", config: true, type: Boolean, default: false,
  });
  // Legacy preference registration: not displayed or consulted by the compact dock.
  game.settings.register(SYSTEM_ID, SETTING_PINNED_ACTOR, {
    scope: "client", config: false, type: String, default: "",
  });
  game.settings.register(SYSTEM_ID, SETTING_ENABLED, {
    name: "MULTIVERSE_D616.ActionHud.Settings.EnabledName",
    hint: "MULTIVERSE_D616.ActionHud.Settings.EnabledHint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true,
  });
  game.settings.register(SYSTEM_ID, SETTING_WIDTH, {
    scope: "client",
    config: false,
    type: Number,
    default: HUD_DEFAULT_WIDTH,
  });
  game.settings.register(SYSTEM_ID, SETTING_POSITION, {
    scope: "client",
    config: false,
    type: Object,
    default: { left: 78, top: 82 },
  });
  game.settings.register(SYSTEM_ID, SETTING_COLLAPSED, {
    scope: "client",
    config: false,
    type: Boolean,
    default: false,
  });
  game.settings.register(SYSTEM_ID, SETTING_TAB, {
    scope: "client",
    config: false,
    type: String,
    default: "abilities",
  });
}

const nativeActionHud = new NativeActionHud();

Hooks.once("init", registerSettings);
Hooks.once("ready", () => {
  if (legacyHudActive() && game.user?.isGM) {
    ui.notifications.warn(
      "O Token Action HUD agora é nativo. Desative Token Action HUD Multiverse-D616 e Token Action HUD Core, depois recarregue o mundo."
    );
  }
  nativeActionHud.scheduleRender(true);
});

export {
  ABILITY_ORDER,
  abilityHudMode,
  abilityHudValue,
  abilityHudText,
  NativeActionHud,
  normalizeHudWidth,
  snapHudWidthToPowerColumns,
  calculateUniformPowerWidth,
  persistentGridShape,
  isPermanentPower,
  isPowerAvailableForHud,
  isEquippedWeaponForHud,
  nativeActionHud,
  rollAbility,
};
