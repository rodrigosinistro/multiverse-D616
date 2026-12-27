/**
 * Native GM scene tools — incorporated from the user's Recuperação Diária
 * and Novo Dia de Jogo macros. Keep both operations independent.
 *
 * Foundry v14 User#isGM is true for GAMEMASTER and ASSISTANT only.
 * Check it at registration AND at invocation, not only in the UI.
 */
const RECOVERY_TOOL = "m616DailyRecovery";
const NEW_DAY_TOOL = "m616NewGameDay";
const busy = new Set();

async function runGMTool(key, label, task) {
  if (!globalThis.game?.user?.isGM) {
    ui.notifications.warn(`${label}: disponível apenas para Mestre ou Mestre Assistente.`);
    return false;
  }
  // Do not submit the same operation twice while a click is in progress.
  if (busy.has(key)) return false;
  busy.add(key);
  try {
    return await task();
  } catch (error) {
    console.error(`[multiverse-d616] ${label}`, error);
    ui.notifications.error(`${label}: não foi possível concluir a operação. Verifique o console.`);
    return false;
  } finally {
    busy.delete(key);
  }
}

export function recoverDailyPlayers() {
  return runGMTool(RECOVERY_TOOL, "Recuperação dos Jogadores", async () => {
    // Same scope as the original macro: all world Actors of type character
    // with a player owner, including those not in the current scene/offline.
    const pcs = game.actors.filter(a => a.type === "character" && a.hasPlayerOwner);
    if (!pcs.length) {
      ui.notifications.info("Nenhum personagem de jogador encontrado para recuperar.");
      return false;
    }

    const updates = pcs.map(a => ({
      _id: a.id,
      "system.health.value": a.system?.health?.max ?? 0,
      "system.focus.value": a.system?.focus?.max ?? 0
    }));

    await Actor.updateDocuments(updates);
    const nomes = pcs.map(a => a.name).join(", ");
    ui.notifications.info(`Recuperação diária aplicada (${pcs.length}): ${nomes}`);
    return true;
  });
}

export function startNewGameDay() {
  return runGMTool(NEW_DAY_TOOL, "Novo Dia de Jogo", async () => {
    // The original macro advances canonical world time rather than editing
    // power flags. Foundry's updateWorldTime hooks handle daily expiry.
    await game.time.advance(86400);
    try {
      await ChatMessage.create({
        content: "<h2>Um novo dia começou!</h2><p>O tempo de jogo avançou 24 horas.</p>"
      });
    } catch (error) {
      // Time was already advanced. Do not report it as a failed advance and
      // invite a second click just because the informational chat post failed.
      console.error("[multiverse-d616] Novo Dia de Jogo: aviso no chat", error);
      ui.notifications.warn("O tempo avançou 24 horas, mas não foi possível publicar o aviso no chat.");
    }
    ui.notifications.info("Novo dia de jogo iniciado!");
    return true;
  });
}

/** Add two true button tools immediately after the existing turn tracker. */
export function addDailyGMTools(tokenControl, trackerOrder) {
  if (!tokenControl?.tools) return;
  const tools = tokenControl.tools;
  // Rebuilding the scene controls for a different role must not leave a
  // previous privileged tool in a reused controls object.
  if (!globalThis.game?.user?.isGM) {
    delete tools[RECOVERY_TOOL];
    delete tools[NEW_DAY_TOOL];
    return;
  }
  tools[RECOVERY_TOOL] = {
    name: RECOVERY_TOOL,
    title: "Recuperação dos Jogadores",
    icon: "fa-solid fa-heart-pulse",
    order: trackerOrder + 1,
    button: true,
    visible: true,
    onChange: recoverDailyPlayers
  };
  tools[NEW_DAY_TOOL] = {
    name: NEW_DAY_TOOL,
    title: "Novo Dia de Jogo",
    icon: "fa-solid fa-sun",
    order: trackerOrder + 2,
    button: true,
    visible: true,
    onChange: startNewGameDay
  };
}
