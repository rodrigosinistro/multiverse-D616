import {SHOOT_DODGE_TRAY_PREFIX,listShootDodgeTrayEntries,mayRemoveShootDodge,removeShootDodgeTrayEffect} from './slow-motion-shoot-dodge.mjs';
import {LOT40_TRAY_PREFIX,listLot40TrayEntries,mayRemoveLot40TrayEffect,removeLot40TrayEffect} from './lot40-tray.mjs';
import {EMOTION_TRAY_PREFIX,listEmotionTrayEntries,gmRemoveEmotionTrayEffect} from './native-priority-lot36.mjs';
import {LOAN,flag as d616Flag} from './lot32-state.mjs';
import {removeSpecificCondition} from './condition-actions.mjs';
import {withActorEffectWrite} from "./effect-write-queue.mjs";
import {submitKarma} from "./karma-hud.mjs";
import { isRemovableConcentrationStatusId, requestRemoveConcentrationStatus } from "./concentration.js";
import {activeZeroRescue} from "./native-priority-lot11.mjs";
import { publishConditionReferences } from "./condition-reference.mjs";
import { ELEMENTAL_TRAY_PREFIX, getElementalFantasticTrayEntries, findElementalFantasticTrayEffect } from "./condition-visuals.mjs";
import { retireElementalFantasticEffect } from "./elemental-fantastic.mjs";
import { FLAME_TRAY_PREFIX, getOngoingPowerTrayEntries, findOngoingPowerTrayEffect, gmRemoveFlames } from "./ongoing-power-effects.mjs";


const MODULE_ID = "multiverse-d616";
const SYS_ID = (game?.system?.id) || "multiverse-d616";
const SYS_PATH = `systems/${SYS_ID}`;
let CONDITION_DATA = null;
let CONDITION_LOAD = null;
let CONDITION_GENERATION = 0;
let LAST_STATUS_SIGNATURE = "";
let CONDITIONS_INSTALLED = false;

// ---- Custom Conditions Support (world setting) ----
const CUSTOM_COND_SETTING = "customConditions";
const EXTEMPORE_COND_PREFIX = "d616ee.";
const EXTEMPORE_MODULE_ID = "d616-extempore-effects";
const CONCENTRATION_POWER_COND_PREFIX = "mmrpg.concentration-power.";

function __mmrpg_conditionsUrl() {
  const version = String(game?.system?.version ?? "").trim();
  const suffix = version ? `?v=${encodeURIComponent(version)}` : "";
  return `${SYS_PATH}/data/conditions.json${suffix}`;
}

function __mmrpg_iconPath(icon) {
  const fallback = `${SYS_PATH}/icons/m.svg`;
  if (!icon || typeof icon !== "string") return fallback;
  const v = icon.trim();
  if (!v) return fallback;
  if (v.startsWith("systems/marvel-multiverse/")) {
    return v.replace("systems/marvel-multiverse/", `${SYS_PATH}/`);
  }
  // Allow absolute/known prefixes
  if (
    v.startsWith("systems/") ||
    v.startsWith("modules/") ||
    v.startsWith("http://") ||
    v.startsWith("https://") ||
    v.startsWith("/")
  ) {
    return v;
  }
  // Otherwise treat as relative to the system folder
  return `${SYS_PATH}/${v}`;
}

function __mmrpg_parseStoredConditionObjects(raw) {
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(String(raw));
  } catch (_e) {
    return [];
  }
  const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.conditions) ? parsed.conditions : [];
  return arr.filter((condition) => condition && typeof condition === "object");
}

function __mmrpg_isExtemporeCondition(conditionOrId) {
  const id = typeof conditionOrId === "object"
    ? conditionOrId?.id
    : conditionOrId;
  return String(id ?? "").trim().startsWith(EXTEMPORE_COND_PREFIX);
}

function __mmrpg_isConcentrationPowerCondition(conditionOrId) {
  const id = typeof conditionOrId === "object"
    ? conditionOrId?.id
    : conditionOrId;
  return String(id ?? "").trim().startsWith(CONCENTRATION_POWER_COND_PREFIX);
}

function __mmrpg_isTransientCondition(conditionOrId) {
  return (
    __mmrpg_isExtemporeCondition(conditionOrId) ||
    __mmrpg_isConcentrationPowerCondition(conditionOrId)
  );
}

function __mmrpg_parseCustomConditions(raw) {
  const arr = __mmrpg_parseStoredConditionObjects(raw);
  const cleaned = [];
  for (const c of arr) {
    if (!c || typeof c !== "object") continue;
    const id = String(c.id ?? "").trim();
    const name = String(c.name ?? "").trim();
    if (!id || !name) continue;
    cleaned.push({
      id,
      name,
      icon: String(c.icon ?? "icons/m.svg").trim() || "icons/m.svg",
      description: c.description ?? "",
      remove: c.remove ?? "",
    });
  }
  return cleaned;
}

function __mmrpg_getStoredConditionObjects() {
  try {
    const raw = game?.settings?.get?.(MODULE_ID, CUSTOM_COND_SETTING);
    return __mmrpg_parseStoredConditionObjects(raw);
  } catch (_e) {
    return [];
  }
}

function __mmrpg_getCustomConditions() {
  // Setting may not exist if script loaded before init in some edge cases
  try {
    const raw = game?.settings?.get?.(MODULE_ID, CUSTOM_COND_SETTING);
    return __mmrpg_parseCustomConditions(raw)
      .filter((condition) => !__mmrpg_isTransientCondition(condition));
  } catch (_e) {
    return [];
  }
}

async function __mmrpg_cleanupLegacyExtemporeConditions() {
  if (!game.user?.isGM) return 0;
  const stored = __mmrpg_getStoredConditionObjects();
  const filtered = stored.filter((condition) => !__mmrpg_isTransientCondition(condition));
  const removed = stored.length - filtered.length;
  if (!removed) return 0;
  await game.settings.set(MODULE_ID, CUSTOM_COND_SETTING, JSON.stringify(filtered, null, 2));
  return removed;
}

function __mmrpg_effectStatusIds(effect) {
  const statuses = effect?.statuses;
  if (statuses instanceof Set) return Array.from(statuses, String);
  if (Array.isArray(statuses)) return statuses.map(String);
  return [];
}

function __mmrpg_extemporeFlags(effect) {
  return (
    effect?.flags?.[MODULE_ID]?.extempore ??
    effect?.flags?.[EXTEMPORE_MODULE_ID] ??
    {}
  );
}

function __mmrpg_actorStatusIds(actor) {
  const ids = new Set(Array.from(actor?.statuses ?? [], String));
  for (const effect of Array.from(actor?.effects ?? [])) {
    if (effect?.disabled) continue;
    for (const id of __mmrpg_effectStatusIds(effect)) {
      if (__mmrpg_isTransientCondition(id)) ids.add(id);
    }
  }
  return Array.from(ids).sort();
}

function __mmrpg_transientCondition(actor, statusId) {
  if (!__mmrpg_isTransientCondition(statusId)) return null;
  const effect = Array.from(actor?.effects ?? []).find((candidate) =>
    !candidate?.disabled && __mmrpg_effectStatusIds(candidate).includes(statusId)
  );
  if (!effect) return null;
  const extemporeFlags = __mmrpg_extemporeFlags(effect);
  const concentrationPowerFlags = effect?.flags?.[MODULE_ID]?.concentrationPower ?? {};
  const isConcentrationPower = __mmrpg_isConcentrationPowerCondition(statusId);
  return {
    id: statusId,
    name: effect.name ?? statusId,
    icon: effect.img ?? effect.icon ?? "icons/m.svg",
    description: isConcentrationPower
      ? concentrationPowerFlags.description ?? "Power mantido por Concentração."
      : extemporeFlags.description ?? "Efeito Extempore temporário.",
    // For Concentration Powers the hover content is intentionally just the
    // Power name plus its Description, as shown on the Item itself.
    remove: isConcentrationPower ? "" : "Remova esta condição do token.",
  };
}

async function __mmrpg_refreshConditions() {
  // Results from a fetch started before a world override changed are stale.
  CONDITION_GENERATION++;
  CONDITION_LOAD = null;
  CONDITION_DATA = null;
  LAST_STATUS_SIGNATURE = "";
  CONDITIONS_INSTALLED = false;
  await installConditions({ force: true });
  try { tray?.scheduleRender?.(true); } catch (_e) {}
  await __mmrpg_rerenderTokenHud();
}

function __mmrpg_allowedStatusIds() {
  return new Set(
    (CONDITION_DATA?.conditions || [])
      .filter((condition) => !__mmrpg_isTransientCondition(condition))
      .map((condition) => String(condition?.id ?? "").trim())
      .filter(Boolean)
  );
}

function __mmrpg_filterRenderedTokenHud(html) {
  const root = html?.[0] ?? html;
  if (!root?.querySelectorAll) return 0;

  const allowed = __mmrpg_allowedStatusIds();
  let removed = 0;
  for (const control of root.querySelectorAll("[data-status-id]")) {
    const id = String(control?.dataset?.statusId ?? control?.getAttribute?.("data-status-id") ?? "").trim();
    if (!id || allowed.has(id)) continue;
    control.remove();
    removed += 1;
  }
  return removed;
}

async function __mmrpg_rerenderTokenHud() {
  const tokenHud = globalThis.canvas?.tokens?.hud ?? globalThis.canvas?.hud?.token;
  if (!tokenHud?.rendered || typeof tokenHud.render !== "function") return;

  try {
    await tokenHud.render(true);
    __mmrpg_filterRenderedTokenHud(tokenHud.element);
  } catch (error) {
    console.error(`[${MODULE_ID}] Failed to rerender Token HUD conditions`, error);
  }
}

function __mmrpg_applyExclusiveStatusEffects() {
  const sorted = [...(CONDITION_DATA?.conditions || [])]
    .filter((condition) => !__mmrpg_isTransientCondition(condition))
    .sort((a,b)=>
      (a.name||"").localeCompare(b.name||"", navigator.language||"pt-BR", {sensitivity:"base"})
    );

  // The reusable Token HUD palette contains only native and user-managed
  // system conditions. Power/legacy transient effects are standalone
  // ActiveEffect documents and never enter CONFIG.statusEffects.
  const keyed = {};

  sorted.forEach((condition, index) => {
    const id = String(condition.id);
    const img = __mmrpg_iconPath(condition.icon);
    keyed[id] = {
      id,
      name: condition.name,
      label: condition.name,
      img,
      icon: img,
      order: index,
    };
  });

  CONFIG.statusEffects = keyed;
  return Object.keys(keyed).length;
}

async function installConditions({ force = false } = {}) {
  while (!CONDITION_DATA) {
    const generation = CONDITION_GENERATION;
    if (!CONDITION_LOAD) {
      const url = __mmrpg_conditionsUrl();
      const job = (async () => {
        const baseData = await fetch(url).then(r=>r.json());
        if (generation !== CONDITION_GENERATION) return;
        const base = [...(baseData.conditions || [])];
        const custom = __mmrpg_getCustomConditions();
        // Custom conditions continue to override by exact id.
        const map = new Map();
        for (const c of base) map.set(c.id, c);
        for (const c of custom) map.set(c.id, c);
        CONDITION_DATA = { conditions: Array.from(map.values()) };
        // Publish once per catalogue generation, not per health/focus update.
        publishConditionReferences(CONDITION_DATA.conditions);
      })();
      CONDITION_LOAD = job;
    }
    const job = CONDITION_LOAD;
    try { await job; }
    catch (error) { if (generation === CONDITION_GENERATION) throw error; }
    finally { if (CONDITION_LOAD === job) CONDITION_LOAD = null; }
  }

  if (!force && CONDITIONS_INSTALLED) return CONDITION_DATA;

  const count = __mmrpg_applyExclusiveStatusEffects();
  CONDITIONS_INSTALLED = true;
  const signature = Object.keys(CONFIG.statusEffects ?? {}).sort().join("|");
  if (signature !== LAST_STATUS_SIGNATURE) {
    LAST_STATUS_SIGNATURE = signature;
    console.log(`[${MODULE_ID}] Installed ${count} configured D616 conditions into CONFIG.statusEffects.`);
  }
  return CONDITION_DATA;
}

class ConditionTray {
  constructor() {
    this._renderQueued = false;
    this._forceRender = false;
    this._positionQueued = false;
    this._lastSignature = "";

    Hooks.on("controlToken", () => this.scheduleRender(true));
    Hooks.on("createActiveEffect", (effect) => this._onEffectChange(effect));
    Hooks.on("updateActiveEffect", (effect) => this._onEffectChange(effect));
    Hooks.on("deleteActiveEffect", (effect) => this._onEffectChange(effect));
    Hooks.on("updateActor", (actor, changes) => {
      if (!this._isSelectedActor(actor)) return;
      if (this._changesContainEffects(changes)) this.scheduleRender();
    });
    Hooks.on("updateToken", (token, changes) => {
      if (!this._isSelectedToken(token)) return;
      if (this._changesContainEffects(changes)) this.scheduleRender();
    });
    Hooks.on("canvasReady", () => {
      this.observeSidebarTabs();
      this.observeSidebarWidth();
      this.scheduleRender(true);
    });
    Hooks.on("renderSidebar", () => {
      this.observeSidebarTabs();
      this.observeSidebarWidth();
      this.schedulePosition();
    });
    window.addEventListener("resize", () => this.schedulePosition());
  }

  get selectedToken() { return canvas?.tokens?.controlled?.[0] ?? null; }
  get selectedActor() { const actor=this.selectedToken?.actor; return actor?.type==='rankx'?null:actor??null; }

  _isSelectedActor(actor) {
    const selected = this.selectedActor;
    if (!actor || !selected) return false;
    return actor === selected || actor.uuid === selected.uuid || actor.id === selected.id;
  }

  _isSelectedToken(tokenDocument) {
    const selected = this.selectedToken?.document;
    if (!tokenDocument || !selected) return false;
    return tokenDocument === selected || tokenDocument.uuid === selected.uuid || tokenDocument.id === selected.id;
  }

  _onEffectChange(effect) {
    if (this._isSelectedActor(effect?.parent)) this.scheduleRender(true);
  }

  _changesContainEffects(changes) {
    if (!changes || typeof changes !== "object") return false;
    const keys = Object.keys(changes);
    if (keys.some((key) => key === "effects" || key === "statuses" || key.startsWith("effects.") || key.startsWith("statuses."))) return true;
    return (
      foundry.utils.hasProperty(changes, "effects") ||
      foundry.utils.hasProperty(changes, "statuses") ||
      foundry.utils.hasProperty(changes, "delta.effects") ||
      foundry.utils.hasProperty(changes, "actorData.effects")
    );
  }

  scheduleRender(force = false) {
    this._forceRender ||= force;
    if (this._renderQueued) return;
    this._renderQueued = true;
    requestAnimationFrame(() => {
      this._renderQueued = false;
      const forceRender = this._forceRender;
      this._forceRender = false;
      this.render({ force: forceRender }).catch((error) =>
        console.error(`[${MODULE_ID}] Condition tray render failed`, error)
      );
    });
  }

  schedulePosition() {
    if (this._positionQueued) return;
    this._positionQueued = true;
    requestAnimationFrame(() => {
      this._positionQueued = false;
      this.positionTrayNearChat();
    });
  }

  observeSidebarTabs() {
    const tabs = document.getElementById("sidebar-tabs");
    if (tabs === this._obsTabsTarget && this._obsTabs) return;
    this._obsTabs?.disconnect();
    this._obsTabs = null;
    this._obsTabsTarget = tabs;
    if (!tabs) return;
    this._obsTabs = new MutationObserver(() => this.schedulePosition());
    this._obsTabs.observe(tabs, { attributes: true, childList: true, subtree: false });
  }

  observeSidebarWidth() {
    const sb = document.getElementById("sidebar");
    if (sb === this._obsWidthTarget && this._obsWidth) return;
    this._obsWidth?.disconnect();
    this._obsWidth = null;
    this._obsWidthTarget = sb;
    if (!sb) return;
    this._obsWidth = new ResizeObserver(() => this.schedulePosition());
    this._obsWidth.observe(sb);
  }

  positionTrayNearChat() {
    this.observeSidebarTabs();
    this.observeSidebarWidth();
    const el = document.getElementById("mmrpg-condition-tray");
    if (!el) return;
    const offX = Number(game.settings.get(MODULE_ID, "offsetX") ?? 12);
    const offY = Number(game.settings.get(MODULE_ID, "offsetY") ?? 6);
    const sb = document.getElementById("sidebar");
    const tabs = document.getElementById("sidebar-tabs");
    let top = 10;
    if (tabs) {
      const r = tabs.getBoundingClientRect();
      top = Math.max(8, r.top + offY);
    }
    el.style.top = `${top}px`;
    el.style.left = "";
    el.style.bottom = "";
    const width = sb ? sb.getBoundingClientRect().width : 0;
    el.style.right = `${Math.max(8, width + offX)}px`;
  }

  async render({ force = false } = {}) {
    await installConditions();
    this.observeSidebarTabs();
    this.observeSidebarWidth();
    let tray = document.getElementById("mmrpg-condition-tray");
    if (!tray) {
      tray = document.createElement("div");
      tray.id = "mmrpg-condition-tray";
      document.body.appendChild(tray);
    }

    const actor = this.selectedActor;
    // Earth and Force Fantastic effects have visible token icons but are not
    // core status IDs. Include their named entries in this tray without adding
    // fictitious conditions to CONFIG.statusEffects or changing their mechanics.
    const elementalEntries = actor ? getElementalFantasticTrayEntries(actor) : [];
    const elementalById = new Map(elementalEntries.map((entry) => [entry.id, entry]));
    const ongoingEntries = actor ? getOngoingPowerTrayEntries(actor) : [];
    const ongoingById = new Map(ongoingEntries.map(entry=>[entry.id,entry]));
    const emotionById = new Map((actor ? listEmotionTrayEntries(actor) : []).map(entry=>[entry.id,entry]));
    const lot40ById = new Map((actor ? listLot40TrayEntries(actor) : []).map(entry=>[entry.id,entry]));
    const shootDodgeById = new Map((actor ? listShootDodgeTrayEntries(actor,this.selectedToken) : []).map(entry=>[entry.id,entry]));
    const statuses = actor ? [...new Set([...__mmrpg_actorStatusIds(actor), ...elementalById.keys(), ...ongoingById.keys(), ...emotionById.keys(), ...lot40ById.keys(), ...shootDodgeById.keys()])].sort() : [];
    const actorOwnedByUser = !!actor && (game.user?.isGM ||
      !!actor.testUserPermission?.(game.user, CONST.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3));
    const signature = `${actor?.uuid ?? "none"}|${game.user?.isGM ? "gm" : "player"}|${actorOwnedByUser}|${statuses.join("|")}`;
    if (!force && signature === this._lastSignature) {
      this.schedulePosition();
      return;
    }
    this._lastSignature = signature;
    tray.innerHTML = "";

    if (!actor) {
      this.schedulePosition();
      return;
    }

    const byId = Object.fromEntries((CONDITION_DATA.conditions || []).map((c) => [c.id, c]));
    for (const sid of statuses) {
      const c = byId[sid] ?? elementalById.get(sid) ?? ongoingById.get(sid) ?? emotionById.get(sid) ?? lot40ById.get(sid) ?? shootDodgeById.get(sid) ?? __mmrpg_transientCondition(actor, sid);
      if (!c) continue;
      const pill = document.createElement("div");
      pill.className = "mmrpg-cond-pill";
      const mayRemove = game.user?.isGM ||
        (actorOwnedByUser && (isRemovableConcentrationStatusId(sid) || mayRemoveLot40TrayEffect(actor,sid) || mayRemoveShootDodge(actor,sid)));
      const playerRemoveTitle = (lot40ById.has(sid)||shootDodgeById.has(sid)) ? "Remover efeito" : String(sid).startsWith("mmrpg.concentration-power.")
        ? "Encerrar a Concentração neste Power" : "Encerrar todas as Concentrações";
      pill.innerHTML = `
        <img src="${__mmrpg_iconPath(c.icon)}" loading="lazy" decoding="async" />
        <span class="name">${c.name}</span>
        ${mayRemove ? `<button type="button" class="mmrpg-cond-remove" title="${game.user?.isGM ? "Remover condição" : playerRemoveTitle}" aria-label="${game.user?.isGM ? "Remover condição" : playerRemoveTitle}">×</button>` : ``}
        <div class="mmrpg-cond-tooltip">
          <div style="font-weight:700;margin-bottom:6px;">${c.name}</div>
          <div>${c.description ?? ""}</div>
          ${c.remove ? `<hr style="opacity:.2;margin:8px 0;"><div><b>Como remover:</b> ${c.remove}</div>` : ""}
        </div>`;
      tray.appendChild(pill);
      if (mayRemove) {
        pill.querySelector(".mmrpg-cond-remove")?.addEventListener("click", async (ev) => {
          ev.stopPropagation();
          const button = ev.currentTarget;
          if (button.disabled) return;
          button.disabled = true;
          try {
            await this.removeCondition(sid);
          } catch (error) {
            console.error(`[${MODULE_ID}] Falha ao remover Concentração`, error);
            ui.notifications?.error?.(error?.message ?? "Não foi possível remover a Concentração.");
          } finally {
            button.disabled = false;
            this.scheduleRender(true);
          }
        });
      }
    }
    this.schedulePosition();
  }

  async removeCondition(condId) {
    const token = this.selectedToken;
    const actor = token?.actor;
    if (!actor) return;
    // The same path is used for GM and owner removals, ensuring that removing
    // an individual Power keeps the generic Concentração counter in sync.
    if (isRemovableConcentrationStatusId(condId)) {
      return requestRemoveConcentrationStatus(actor, condId);
    }
    // Shape-Shift and any remaining legacy Partial Phase marker are removable
    // by the selected Actor owner, as well as the GM.
    if(String(condId).startsWith(SHOOT_DODGE_TRAY_PREFIX))return removeShootDodgeTrayEffect(actor,condId);
    if(String(condId).startsWith(LOT40_TRAY_PREFIX))return removeLot40TrayEffect(actor,condId);
    if (!game.user?.isGM) return;
    if (String(condId).startsWith(EMOTION_TRAY_PREFIX)) return gmRemoveEmotionTrayEffect(actor,condId);
    if (String(condId).startsWith(ELEMENTAL_TRAY_PREFIX)) {
      // Only the corresponding temporary Elemental Fantastic effect is removed.
      // This preserves manually added conditions and effects from other powers.
      const effect = findElementalFantasticTrayEffect(actor, condId);
      if (effect) await retireElementalFantasticEffect(actor, effect);
      return;
    }
    if(String(condId).startsWith(FLAME_TRAY_PREFIX)){
      const effect=findOngoingPowerTrayEffect(actor,condId);
      if(effect)await gmRemoveFlames(actor,effect);
      return;
    }
    if (__mmrpg_isTransientCondition(condId)) {
      try {
        const ids = Array.from(actor.effects ?? [])
          .filter((effect) => __mmrpg_effectStatusIds(effect).includes(condId))
          .map((effect) => effect.id)
          .filter(Boolean);
        if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
      } catch (error) {
        console.error(`[${MODULE_ID}] Falha ao remover Active Effect transitório`, error);
      }
      return;
    }
    if(Array.from(actor.effects??[]).some(effect=>d616Flag(effect,LOAN)?.kind==='status'&&__mmrpg_effectStatusIds(effect).includes(condId))){
      // The swap keeps disabled originals for later return. Avoid native
      // status toggling selecting one of those or deleting the wrong record.
      return removeSpecificCondition(actor,condId);
    }
    try {
      if (actor?.toggleStatusEffect) return await actor.toggleStatusEffect(condId, { active: false });
    } catch (_e) {}
    try {
      const ids = actor.effects.filter((e) => e.statuses?.has?.(condId)).map((e) => e.id);
      if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    } catch (e) {
      console.error(`[${MODULE_ID}] Falha ao remover status`, e);
    }
  }
}
const tray = new ConditionTray();

// The empty test base keeps isolated Node rules tests independent of Foundry.
// The v14 client always supplies the native ApplicationV2 mixin.
const ConditionsManagerApi = globalThis.foundry?.applications?.api;
const ConditionsManagerBase = ConditionsManagerApi?.HandlebarsApplicationMixin
  ? ConditionsManagerApi.HandlebarsApplicationMixin(ConditionsManagerApi.ApplicationV2)
  : class {};

class MMRPGConditionsManager extends ConditionsManagerBase {
  static DEFAULT_OPTIONS = {
    id: "mmrpg-conditions-manager",
    tag: "form",
    window: {title: "Condições (D616) — Gerenciar", resizable: true},
    position: {width: 720, height: "auto"},
    form: {closeOnSubmit: false, submitOnChange: false, handler: async function(_event, _form, formData) {
      if (await this._saveConditions(formData.object)) await this.close();
    }},
    actions: {
      reset: function() {
        const ta = this.element.querySelector("textarea[name='customJson']");
        if (ta) ta.value = "[]";
      },
      "insert-example": function() { this._insertExample(); },
    },
  };

  static PARTS = {
    body: {template: `${SYS_PATH}/templates/apps/conditions-manager.hbs`},
  };

  async _prepareContext(options) {
    const baseUrl = __mmrpg_conditionsUrl();
    let base = [];
    try {
      const baseData = await fetch(baseUrl).then(r=>r.json());
      base = baseData?.conditions ?? [];
    } catch (_e) {}
    const userConditions = __mmrpg_getCustomConditions();
    // Keep a cached example for the UI buttons
    this._exampleJson = JSON.stringify([
      {
        id: "mmrpg.nova-condicao",
        name: "Nova Condição",
        icon: "icons/m.svg",
        description: "Descreva o efeito.",
        remove: "Como remover.",
      }
    ], null, 2);
    return {
      baseCount: base.length,
      customJson: JSON.stringify(userConditions, null, 2),
      exampleJson: this._exampleJson,
    };
  }

  _insertExample() {
    const ta = this.element?.querySelector("textarea[name='customJson']");
    if (!ta) return;
    try {
      const current = JSON.parse(String(ta.value ?? "").trim() || "[]");
      const list = Array.isArray(current) ? current : current?.conditions;
      if (!Array.isArray(list)) throw new Error("Invalid condition array");
      const ids = new Set(list.map(condition => String(condition?.id ?? "").trim()));
      for (const example of JSON.parse(this._exampleJson ?? "[]")) {
        const id = String(example?.id ?? "").trim();
        if (ids.has(id)) continue;
        list.push(example);
        ids.add(id);
      }
      ta.value = JSON.stringify(current, null, 2);
    } catch (_error) {
      ui.notifications.error("JSON inválido. Corrija o conteúdo antes de inserir o exemplo.");
    }
  }

  async _saveConditions(formData) {
    if (!game.user?.isGM) return false;
    const raw = formData.customJson ?? "[]";
    // Validate & normalize
    let parsed;
    try {
      parsed = JSON.parse(String(raw));
    } catch (e) {
      ui.notifications.error("JSON inválido. Verifique vírgulas, aspas e chaves.");
      return false;
    }
    const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.conditions) ? parsed.conditions : null;
    if (!arr) {
      ui.notifications.error("O JSON deve ser um Array de condições ([]) ou um objeto com {conditions: [...]}.");
      return false;
    }
    const cleaned = __mmrpg_parseCustomConditions(JSON.stringify(arr));
    const userConditions = cleaned.filter((condition) => !__mmrpg_isTransientCondition(condition));
    const normalized = JSON.stringify(userConditions, null, 2);
    await game.settings.set(MODULE_ID, CUSTOM_COND_SETTING, normalized);
    ui.notifications.info(`Condições custom salvas: ${userConditions.length}. Recarregando...`);
    // updateSetting owns catalogue invalidation on every client; do not
    // invalidate twice on the GM who saved it.
    return true;
  }
}

function registerSettings() {
  game.settings.register(MODULE_ID,"autoTurnDamage",{name:"Aplicar dano de condições automaticamente no fim do turno",scope:"world",config:true,type:Boolean,default:true});
  game.settings.register(MODULE_ID,"offsetX",{name:"Offset X do painel",scope:"client",config:true,type:Number,default:12});
  game.settings.register(MODULE_ID,"offsetY",{name:"Offset Y do painel",scope:"client",config:true,type:Number,default:6});

  // Custom Conditions
  game.settings.register(MODULE_ID, CUSTOM_COND_SETTING, {
    name: "Condições custom (JSON)",
    hint: "Armazenamento interno das condições custom. Use o botão 'Gerenciar Condições' para editar.",
    scope: "world",
    config: false,
    type: String,
    default: "[]",
  });

  game.settings.registerMenu(MODULE_ID, "conditionsManager", {
    name: "Condições (D616)",
    label: "Gerenciar Condições",
    hint: "Crie/edite condições adicionais (além das nativas) e atualize os Status Effects.",
    type: MMRPGConditionsManager,
    restricted: true,
  });
}

function hasStatus(target,id){
  if(!target) return false;
  try{
    const actor = target.actor ?? target;
    if(actor?.statuses?.has?.(id)) return true;
    if(actor?.hasStatusEffect?.(id)) return true;
    if(target?.hasStatusEffect?.(id)) return true;
    if(target?.document?.hasStatusEffect?.(id)) return true;
    for(const ef of (actor?.effects ?? [])){ if(ef?.statuses?.has?.(id)) return true; const sid = ef?.getFlag?.("core","statusId"); if(sid&&sid===id) return true; }
  }catch(e){}
  return false;
}

async function applyEndTurnDamageFromCombat(combat, reason="updateCombat"){
  if (!__mmrpg_isPrimaryGM()) return;
  if (game.multiverseD616?.automationEnabled?.('ongoingConditions') === false) return;
  if(!game.settings.get(MODULE_ID,"autoTurnDamage")) return;
  const prevIndex = combat?.previous?.turn;
  if(prevIndex == null) return;
  const ended = combat.turns?.[prevIndex];
  if(!ended) return;
  const token = canvas.tokens.get(ended.tokenId);
  const actor = token?.actor; if(!actor) return;

  await installConditions();
  const ongoing = ["mmrpg.ablaze","mmrpg.bleeding","mmrpg.corroding"];
  const active = ongoing.filter(s=>hasStatus(token ?? actor, s) &&
    game.multiverseD616?.automationEnabled?.('ongoingConditions',undefined,s)!==false);
  if(active.length===0) return;

  const perTurn = 5 * active.length;
  const getProperty = foundry.utils.getProperty;
  const drLevels = Number(getProperty(actor, "system.healthDamageReduction")) || 0;
  const reduced = Math.max(0, perTurn - (drLevels * 5));
  if(reduced<=0) return;

  const current = Number(getProperty(actor, "system.health.value")) || 0;
  const newValue = Math.max(0, current - reduced);
  await actor.update({"system.health.value": newValue});

  const list = active.map(a=>a.split(".")[1]).join(", ");
  const content = `<p><b>${actor.name}</b> sofre <b>${reduced}</b> de dano de condição (${list}).</p>`;
  ChatMessage.create({ author: game.user.id, speaker: ChatMessage.getSpeaker({ actor }), content });
}

Hooks.once("init", ()=>{
  registerSettings();
  // Hot reload conditions when GM changes the custom list
  Hooks.on("updateSetting", (setting, value) => {
    try {
      if (setting?.key === `${MODULE_ID}.${CUSTOM_COND_SETTING}`) {
        void __mmrpg_refreshConditions().catch(error=>console.error(`[${MODULE_ID}] Falha ao recarregar condições`,error));
      }
    } catch (_e) {}
  });
  const existing = document.querySelector("link[data-mmchud]");
if(!existing){ const link = document.createElement("link"); link.rel="stylesheet"; link.href=`${SYS_PATH}/styles/conditions-hud.css`; link.dataset.mmchud="1"; document.head.appendChild(link);}
});

Hooks.once("ready", async()=>{
  await __mmrpg_cleanupLegacyExtemporeConditions();
  await installConditions({ force: true });
  tray.scheduleRender(true);
  tray.observeSidebarTabs();
  tray.observeSidebarWidth();
});

// Reassert the exclusive D616 palette after canvas/token HUD initialization.
// This keeps Foundry and module statuses which are not in the configured D616
// sources from reappearing in the token palette.
Hooks.on("canvasReady", () => {
  installConditions({ force: true }).catch((error) => console.error(`[${MODULE_ID}] Failed to refresh exclusive conditions`, error));
});
Hooks.on("renderTokenHUD", (_hud, html) => {
  // Run after all synchronous render hooks. Some modules append their own
  // statuses during the same render cycle; the D616 palette remains the final
  // source of truth and the already-rendered HUD is pruned immediately.
  queueMicrotask(() => {
    installConditions({ force: true })
      .then(() => __mmrpg_filterRenderedTokenHud(html))
      .catch((error) => console.error(`[${MODULE_ID}] Failed to filter Token HUD conditions`, error));
  });
});

// Key change: only updateCombat; use combat.previous.turn safely
Hooks.on("updateCombat",(combat, changed, options)=>{
  if(options?.m616BubbleTransition)return;
  if(("turn" in changed) || ("round" in changed)) {
    applyEndTurnDamageFromCombat(combat, "updateCombat");
    maybePromptRecoveryOnTurnStart(combat, changed);
  }
});

/* =========================
 * Recovery prompt (KARMA)
 *  - If the active combatant is INCAPACITATED or DEMORALIZED, prompt to spend 1 KARMA
 *    to attempt a recovery roll.
 *  - INCAPACITATED: RESILIENCE check. On success, recover Health using the shared Karma calculation.
 *  - DEMORALIZED: VIGILANCE check. On success, recover Focus using the shared Karma calculation.
 *  - If both are present, INCAPACITATED is prompted first.
 *  - If no KARMA, a chat message informs that recovery can't be attempted.
 *
 * NOTE: Only the GM creates the prompt to avoid duplicates.
 * Owners can still click the buttons (whispered to owners + GM).
 * ========================= */

const RECOVERY_STATUS = {
  incapacitated: "mmrpg.incapacitated",
  demoralized: "mmrpg.demoralized",
};


function _mmrpgHasStatus(actorOrToken, statusId){
  try {
    if (!actorOrToken) return false;
    // TokenDocument/Token exposes .actor and .document; Actor exposes .statuses.
    const a = actorOrToken instanceof Actor ? actorOrToken : (actorOrToken.actor || actorOrToken.document?.actor);
    const statuses = a?.statuses;
    if (statuses && typeof statuses.has === "function") return statuses.has(statusId);

    // Fallback: search active effects.
    const effects = a?.effects?.contents || a?.effects || [];
    for (const ef of effects) {
      const st = ef?.statuses;
      if (st && typeof st.has === "function" && st.has(statusId)) return true;
      const flags = ef?.flags || {};
      const core = flags?.core;
      if (core?.statusId === statusId) return true;
    }
  } catch(_e){ /* ignore */ }
  return false;
}

function _mmrpgRecoveryWhisperRecipients(actor){
  const recips = new Set();
  try {
    for (const user of (ChatMessage.getWhisperRecipients?.("GM") || [])) {
      if (user?.id) recips.add(user.id);
      else if (typeof user === "string") recips.add(user);
    }
  } catch(_e){ /* ignore */ }
  try {
    const OWNER = CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
    for (const u of (game.users || [])) {
      if (!u || u.isGM) continue;
      if (actor?.testUserPermission?.(u, OWNER)) recips.add(u.id);
    }
  } catch(_e){ /* ignore */ }
  return Array.from(recips);
}

function _mmrpgRecoveryKey(combat){
  const c = combat;
  const comb = c?.combatant;
  if (!c || !comb) return null;
  return `${c.id || c._id}:${c.round}:${c.turn}:${comb.id || comb._id}`;
}

async function maybePromptRecoveryOnTurnStart(combat, changed){
  try {
    if (!__mmrpg_isPrimaryGM()) return;
    if (!combat?.started) return;
    const comb = combat.combatant;
    if (!comb) return;

    const key = _mmrpgRecoveryKey(combat);
    if (!key) return;
    if (globalThis.__MMRPG_RECOVERY_PROMPT_KEY === key) return;
    globalThis.__MMRPG_RECOVERY_PROMPT_KEY = key;

    // Resolve actor
    const token = comb.token ? comb.token.object : canvas?.tokens?.get?.(comb.tokenId);
    const actor = token?.actor || comb.actor;
    if (!actor) return;

    // Only prompt for player-owned actors OR GM-controlled actors with KARMA.
    const OWNER = CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
    const isPlayerOwned = (game.users || []).some(u => !u.isGM && actor.testUserPermission?.(u, OWNER));
    const karma = Number(actor.system?.karma?.value ?? 0) || 0;
    if (!isPlayerOwned && karma <= 0) return;

    const subject = token?.document || token || actor;
    const hasIncap = _mmrpgHasStatus(subject, RECOVERY_STATUS.incapacitated) || _mmrpgHasStatus(actor, RECOVERY_STATUS.incapacitated);
    const hasDemo  = _mmrpgHasStatus(subject, RECOVERY_STATUS.demoralized) || _mmrpgHasStatus(actor, RECOVERY_STATUS.demoralized);
    if (!hasIncap && !hasDemo) return;

    // Decide which condition to prompt first
    const mode = hasIncap ? "incapacitated" : "demoralized";
    const labelPt = mode === "incapacitated" ? "INCAPACITADO" : "DESMORALIZADO";
    const abilityLabelPt = mode === "incapacitated" ? "RESILIÊNCIA" : "VIGILÂNCIA";

    const whisper = _mmrpgRecoveryWhisperRecipients(actor);

    if (karma <= 0) {
      await ChatMessage.create({
        whisper,
        content: `<div class="mmrpg-recovery mmrpg-recovery--no-karma" data-actor-uuid="${actor.uuid}" data-mode="${mode}">
          <p><b>${actor.name}</b> está <b>${labelPt}</b>, mas não tem <b>KARMA</b> para realizar uma jogada de Recuperação.</p>
        </div>`
      });
      return;
    }

    await ChatMessage.create({
      whisper,
      flags:{[SYS_ID]:{nativeKarmaLegacyPrompt:{actorUuid:actor.uuid,mode:mode==='incapacitated'?'health':'focus',turnKey:`${combat.id}:${combat.round}:${combat.turn}:${comb.id}`}}},
      content: `<div class="mmrpg-recovery" data-actor-uuid="${actor.uuid}" data-mode="${mode}">
        <p><b>${actor.name}</b> está <b>${labelPt}</b>. Gastar <b>1 KARMA</b> para tentar Recuperação? (Teste de <b>${abilityLabelPt}</b>)</p>
        <div class="mmrpg-recovery__buttons" style="display:flex; gap:6px; margin-top:6px;">
          <button type="button" class="mmrpg-recovery-btn" data-action="yes">SIM</button>
          <button type="button" class="mmrpg-recovery-btn" data-action="no">NÃO</button>
        </div>
      </div>`
    });
  } catch(e){
    console.warn("[multiverse-d616] recovery prompt error", e);
  }
}

document.addEventListener("click", async (ev) => {
  const btn = ev.target?.closest?.(".mmrpg-recovery-btn");
  if (!btn) return;

  const root = btn.closest?.(".mmrpg-recovery");
  if (!root) return;

  const action = btn.getAttribute("data-action") || "";
  const actorUuid = root.getAttribute("data-actor-uuid") || "";
  const mode = root.getAttribute("data-mode") || "";
  if (!actorUuid || !mode) return;

  // Disable buttons immediately to avoid double clicks
  try {
    for (const b of root.querySelectorAll?.(".mmrpg-recovery-btn") || []) b.disabled = true;
  } catch(_e){ /* ignore */ }

  try {
    const actor = await fromUuid(actorUuid);
    if (!actor) throw new Error("Actor not found");

    // Permission: owners or GM only
    const OWNER = CONST?.DOCUMENT_OWNERSHIP_LEVELS?.OWNER ?? 3;
    const hasOwner = actor.testUserPermission?.(game.user, OWNER);
    if (!hasOwner && !game.user.isGM) {
      ui.notifications?.warn?.(
        game.i18n?.localize?.("MULTIVERSE_D616.PermissionDenied") ||
          "You do not have permission to perform this action."
      );
      return;
    }

    if (action === "no") {
      // Re-enable for GM/owner in case they clicked by mistake? Keep disabled to avoid spam.
      return;
    }

    const karma = Number(actor.system?.karma?.value ?? 0) || 0;
    if (karma <= 0) {
      ui.notifications?.warn?.("Sem KARMA para Recuperação.");
      return;
    }

    await submitKarma(actor, mode === 'incapacitated' ? 'health' : 'focus', {promptId:root.closest?.('[data-message-id]')?.dataset?.messageId??null});
  } catch(e){
    console.error("[multiverse-d616] recovery click error", e);
    ui.notifications?.warn?.(e.message??String(e));
    for (const b of root.querySelectorAll?.(".mmrpg-recovery-btn") || []) b.disabled = false;
  }
}, false);

// ===== Automatic incapacitated/demoralized statuses =====
const __MMRPG_FU2 = globalThis.foundry?.utils ?? { getProperty: (o,p)=>p.split(".").reduce((a,k)=>a?.[k],o) };

function __mmrpg_isPrimaryGM() {
  const gm = game.users?.activeGM ?? game.users?.find?.((user) => user.active && user.isGM);
  return gm ? gm.id === game.user?.id : !!game.user?.isGM;
}

async function __mmrpg_ensureStatus2(actor, statusId, active) {
  if (!actor) return;
  await installConditions();

  const has = actor.statuses?.has?.(statusId) ?? false;
  if (has === active) return;

  try {
    // For an unlinked token, actor is the synthetic Actor and therefore only
    // that exact Token Actor is changed.
    if (actor.toggleStatusEffect) {
      await actor.toggleStatusEffect(statusId, { active });
      return;
    }
  } catch (error) {
    // A small number of module load orders can still query the status before
    // Foundry has rebuilt its internal status lookup. Fall through to a direct
    // ActiveEffect operation instead of repeatedly failing during ready.
    console.debug(`[${MODULE_ID}] toggleStatusEffect fallback for ${statusId}`, error);
  }

  const matching = (actor.effects ?? []).filter((effect) =>
    effect.statuses?.has?.(statusId) || effect.getFlag?.("core", "statusId") === statusId
  );

  if (!active) {
    const ids = matching.map((effect) => effect.id).filter(Boolean);
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    return;
  }

  if (matching.length) return;
  const statusConfig = Array.isArray(CONFIG.statusEffects)
    ? CONFIG.statusEffects.find((entry) => entry?.id === statusId)
    : CONFIG.statusEffects?.[statusId];
  const condition = (CONDITION_DATA?.conditions ?? []).find((entry) => entry.id === statusId);
  const img = statusConfig?.img ?? statusConfig?.icon ?? __mmrpg_iconPath(condition?.icon);
  const name = statusConfig?.name ?? statusConfig?.label ?? condition?.name ?? statusId;

  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name,
    img,
    statuses: [statusId],
    disabled: false,
    transfer: false,
    flags: { core: { statusId } },
  }]);
}

async function __mmrpg_applyFromStats2(actor) {
  if(actor?.type==='rankx')return;
  // Ready hooks are not awaited by Foundry. Ensure the exclusive palette has
  // finished loading before automatic KO/Demoralized statuses are evaluated.
  await installConditions();
  await withActorEffectWrite(actor,async()=>{
    const hp = Number(__MMRPG_FU2.getProperty(actor, "system.health.value")) || 0;
    await __mmrpg_ensureStatus2(actor, "mmrpg.incapacitated", hp <= 0 && !activeZeroRescue(actor,"health"));
    const fp = Number(__MMRPG_FU2.getProperty(actor, "system.focus.value")) || 0;
    await __mmrpg_ensureStatus2(actor, "mmrpg.demoralized",  fp <= 0 && !activeZeroRescue(actor,"focus"));
  });
}

function __mmrpg_statsChanged(changes) {
  if (!changes || typeof changes !== "object") return false;
  const keys = Object.keys(changes);
  if (keys.some((key) =>
    key === "system.health" || key === "system.focus" ||
    key === "system.health.value" || key === "system.focus.value" ||
    key.startsWith("system.health.") || key.startsWith("system.focus.")
  )) return true;
  return (
    foundry.utils.hasProperty(changes, "system.health.value") ||
    foundry.utils.hasProperty(changes, "system.focus.value")
  );
}

if (!globalThis.__MMRPG_CHUD_HOOKS__) {
  globalThis.__MMRPG_CHUD_HOOKS__ = true;

  Hooks.on("ready", async () => {
    if (!__mmrpg_isPrimaryGM()) return;
    try {
      for (const a of game.actors ?? []) {
        await __mmrpg_applyFromStats2(a);
      }
    } catch (err) {
      console.error("MMRPG Conditions HUD ready apply error", err);
    }
  });

  Hooks.on("updateActor", async (actor, changes) => {
    if (!__mmrpg_isPrimaryGM() || !__mmrpg_statsChanged(changes)) return;
    try {
      await __mmrpg_applyFromStats2(actor);
    } catch (err) {
      console.error("MMRPG Conditions HUD updateActor error", err);
    }
  });

  // Expose debug in console
  globalThis.MMRPG_CHUD = Object.assign(globalThis.MMRPG_CHUD ?? {}, {
    applyFromStats: __mmrpg_applyFromStats2
  });
}
// ===== end automatic statuses =====
