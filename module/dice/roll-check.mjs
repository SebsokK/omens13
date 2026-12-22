import { CORE_ASPECT_KEYS, RATING_TN } from "../helpers/constants.mjs";
import { performCheck } from "./bourse-engine.mjs";
import { postCheckCard, postSacrificeCard, isRequestAnswered } from "./chat-card.mjs";
import { promptCheckOptions } from "../apps/check-dialog.mjs";

/**
 * Prépare et lance un Check, depuis une ligne d'Aspect, un objet de la fiche, ou
 * une demande de l'Hôte (voir check-request.mjs). La fenêtre permet de choisir
 * l'Aspect et l'objet ; un objet intact ajoute un Edge, un objet cassé un Flaw
 * (p.10), dans la limite de 2 chacun.
 * @param {Actor} actor
 * @param {object} [options]
 * @param {string|null} [options.aspectPath]  Aspect présélectionné (ex. "core.evade").
 * @param {number|null} [options.gearIndex]   Objet présélectionné.
 * @param {object|null} [options.request]     Réglages imposés par l'Hôte.
 * @param {string|null} [options.requestId]   ID du message de la demande.
 * @returns {Promise<boolean>} true si le Check a eu lieu.
 */
export async function rollCheck(actor, { aspectPath = null, gearIndex = null, request = null, requestId = null } = {}) {
  const warn = key => {
    ui.notifications.warn(game.i18n.localize(key));
    return false;
  };
  const system = actor.system;
  if (system.outOfStory) return warn("OMENS13.Bourse.OutOfStory");

  // Tous les Aspects, y compris ceux sans Notation : la fenêtre les affiche
  // grisés (non jouables) plutôt que de les faire disparaître sans explication.
  const aspects = [
    ...CORE_ASPECT_KEYS.map(key => ({ group: "core", path: `core.${key}`, aspect: system.core[key], label: game.i18n.localize(`OMENS13.Aspect.${key}`) })),
    ...Object.entries(system.story).map(([key, aspect]) => ({
      group: "story", path: `story.${key}`, aspect, label: aspect.label || game.i18n.localize("OMENS13.Sheet.UnnamedAspect")
    }))
  ].map(({ group, path, aspect, label }) => ({ group, path, label, tn: RATING_TN[aspect.rating] ?? null, strained: aspect.strain }));
  const rated = aspects.filter(a => a.tn != null);

  // Depuis un Aspect sans Notation, ou si aucun Aspect n'est noté.
  if (!rated.length || (aspectPath && !rated.some(a => a.path === aspectPath))) return warn("OMENS13.Sheet.NoRatingWarning");

  const subject = aspectPath ? rated.find(a => a.path === aspectPath).label : system.gear[gearIndex]?.name ?? "";
  const options = await promptCheckOptions({
    aspects,
    aspectPath: aspectPath ?? rated[0].path,
    gear: system.gear,
    gearIndex,
    permanentFlaw: system.wounds.hasPermanentFlaw,
    request,
    title: game.i18n.format("OMENS13.CheckDialog.Title", { aspect: subject })
  });
  if (!options) return false;

  // Un autre propriétaire du personnage a pu répondre pendant que la fenêtre était ouverte.
  if (requestId && isRequestAnswered(requestId, actor.id)) return warn("OMENS13.Request.AlreadyDone");

  const { gearIndex: chosenGear, aspectPath: chosenPath, ...checkOptions } = options;
  const aspect = aspects.find(a => a.path === chosenPath);
  const gear = chosenGear == null ? null : actor.system.gear[chosenGear];
  if (gear) {
    if (gear.broken) checkOptions.flaws = Math.min(2, checkOptions.flaws + 1);
    else checkOptions.edges = Math.min(2, checkOptions.edges + 1);
  }

  const result = await performCheck({
    actor,
    aspectLabel: aspect.label,
    aspectPath: chosenPath,
    baseTn: aspect.tn,
    ...checkOptions,
    askSacrifice: dice => askSacrifice(actor, dice)
  });
  if (!result) return false;

  if (result.sacrifice) {
    await postSacrificeCard(actor, aspect.label, requestId);
    return true;
  }
  if (gear) result.gear = { name: gear.name, broken: gear.broken };
  await postCheckCard(result, requestId);
  return true;
}

/**
 * Sacrifice héroïque (p.9) : montre les dés tirés (sans leur valeur) et
 * demande au joueur s'il lance les dés ou s'il se sacrifie.
 * @returns {Promise<boolean>} true si le joueur se sacrifie.
 */
async function askSacrifice(actor, dice) {
  const loc = key => game.i18n.localize(key);
  const pips = dice.map(d => `<span class="pip ${d.type} filled" title="${loc(`OMENS13.Chat.Die.${d.type}`)}"></span>`).join("");
  const choice = await foundry.applications.api.DialogV2.wait({
    classes: ["omens13"],
    window: { title: loc("OMENS13.Sacrifice.Title") },
    position: { width: 420 },
    content: `<div class="omens13 sacrifice-dialog">
      <p>${loc("OMENS13.Sacrifice.Drawn")}</p>
      <div class="pip-row">${pips}</div>
      <p class="hint">${game.i18n.format("OMENS13.Sacrifice.Hint", { name: foundry.utils.escapeHTML(actor.name) })}</p>
    </div>`,
    buttons: [
      { action: "roll", label: loc("OMENS13.Sacrifice.Roll"), icon: "fa-solid fa-dice", default: true },
      { action: "sacrifice", label: loc("OMENS13.Sacrifice.Sacrifice"), icon: "fa-solid fa-khanda", class: "sacrifice" }
    ],
    rejectClose: false
  });
  return choice === "sacrifice";
}
