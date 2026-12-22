import { isRequestAnswered } from "./chat-card.mjs";
import { rollCheck } from "./roll-check.mjs";

/**
 * Demande de Check par l'Hôte : une carte de chat avec un bouton par personnage
 * demandé. Le joueur clique, la fenêtre de Check s'ouvre avec les réglages de
 * l'Hôte (Aspect, difficulté, Facing Evil, Risky, Harmless), et il ne lui reste
 * qu'à choisir son objet et ses Edges/Flaws.
 *
 * Qui a déjà répondu n'est pas stocké sur la demande (un joueur ne peut pas
 * modifier un message de l'Hôte) : chaque carte de résultat porte l'ID de la
 * demande, voir isRequestAnswered().
 *
 * @param {object} request  L'objet renvoyé par promptCheckRequest().
 */
export async function postCheckRequest(request) {
  const content = await foundry.applications.handlebars.renderTemplate("systems/omens13/templates/chat/check-request.hbs", {
    ...request,
    difficultyLabel: game.i18n.localize(`OMENS13.Difficulty.${request.difficulty}`),
    characters: request.targets.map(id => game.actors.get(id)).filter(Boolean).map(a => ({ id: a.id, name: a.name, img: a.img }))
  });

  await ChatMessage.create({
    speaker: { alias: game.i18n.localize("OMENS13.Request.Host") },
    content,
    sound: CONFIG.sounds.notification,
    flags: { omens13: { checkRequest: request } }
  });
}

/** Chemin de l'Aspect demandé sur ce personnage, ou null s'il ne l'a pas. */
function resolveAspectPath(actor, { aspectPath, aspectLabel }) {
  if (aspectPath) return aspectPath;
  // Un Aspect de l'Histoire se retrouve par son nom : son emplacement peut
  // varier d'une fiche à l'autre.
  const normalize = label => label.trim().toLowerCase();
  const key = Object.keys(actor.system.story).find(k => normalize(actor.system.story[k].label) === normalize(aspectLabel));
  return key ? `story.${key}` : null;
}

function markDone(button) {
  button.disabled = true;
  button.classList.add("done");
}

/** Active les boutons d'une carte de demande (hook renderChatMessageHTML). */
export function activateCheckRequest(message, html) {
  const request = message.flags?.omens13?.checkRequest;
  if (!request) return;

  for (const button of html.querySelectorAll(".check-request-btn")) {
    const actor = game.actors.get(button.dataset.actorId);
    if (isRequestAnswered(message.id, button.dataset.actorId)) {
      markDone(button);
      continue;
    }
    if (!actor?.isOwner) {
      button.disabled = true;
      continue;
    }

    button.addEventListener("click", async () => {
      const aspectPath = resolveAspectPath(actor, request);
      if (!aspectPath) {
        ui.notifications.warn(game.i18n.format("OMENS13.Request.NoAspect", { name: actor.name, aspect: request.aspectLabel }));
        return;
      }
      // Bloqué tant que la fenêtre est ouverte ; réactivé si le joueur annule.
      button.disabled = true;
      try {
        await rollCheck(actor, { aspectPath, request, requestId: message.id });
      } finally {
        button.disabled = button.classList.contains("done");
      }
    });
  }
}

/** Un résultat vient d'arriver : coche le personnage sur la carte de la demande. */
export function onRequestAnswered(message) {
  const { requestId, requestActorId } = message.flags?.omens13 ?? {};
  if (!requestId) return;
  document
    .querySelectorAll(`[data-message-id="${requestId}"] .check-request-btn[data-actor-id="${requestActorId}"]`)
    .forEach(markDone);
}
