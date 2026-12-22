import { CORE_ASPECT_KEYS, DIFFICULTIES } from "../helpers/constants.mjs";
import { activateCheckForm, checkToggles, segmented } from "./check-dialog.mjs";

/** "Demander" reste grisé, avec un rappel, tant qu'aucun personnage n'est coché. */
function requireTarget(form) {
  const send = form.querySelector("button[data-action=send]");
  const reminder = form.querySelector(".no-target");
  const update = () => {
    const missing = !form.querySelector("input[name=target]:checked");
    send.disabled = missing;
    reminder.classList.toggle("shown", missing);
  };
  form.addEventListener("change", update);
  // Bouton principal grisé : Entrée activerait le suivant (Annuler) et ferait
  // perdre toute la saisie. Sur un bouton, elle garde son effet normal.
  form.addEventListener("keydown", event => {
    if (event.key === "Enter" && send.disabled && !event.target.closest("button")) event.preventDefault();
  });
  update();
}

/**
 * Fenêtre de l'Hôte pour demander un Check : personnages, Aspect, difficulté,
 * Edges et Flaws de la situation, Facing Evil, Risky et Harmless.
 * @param {Actor[]} characters  Personnages encore dans l'histoire.
 * @returns {Promise<object|null>} La demande, ou null si annulé.
 *   `aspectPath` désigne un Aspect Fondamental ; un Aspect de l'Histoire n'a que
 *   son `aspectLabel` (son emplacement peut varier d'une fiche à l'autre).
 */
export async function promptCheckRequest(characters) {
  const { DialogV2 } = foundry.applications.api;
  const { escapeHTML } = foundry.utils;
  const loc = key => game.i18n.localize(key);

  const rows = characters.map(a => `
    <label class="participant-choice">
      <input type="checkbox" name="target" value="${a.id}" ${characters.length === 1 ? "checked" : ""} />
      <img src="${escapeHTML(a.img)}" alt="" />
      <span>${escapeHTML(a.name)}</span>
    </label>`).join("");

  const coreOptions = CORE_ASPECT_KEYS.map(key => `<option value="core.${key}">${loc(`OMENS13.Aspect.${key}`)}</option>`).join("");
  // Aspects de l'Histoire de tous les personnages, sans doublon.
  const storyLabels = new Map();
  for (const actor of characters) {
    for (const { label } of Object.values(actor.system.story)) {
      const name = label.trim();
      if (name && !storyLabels.has(name.toLowerCase())) storyLabels.set(name.toLowerCase(), name);
    }
  }
  const storyOptions = [...storyLabels.values()].map(l => `<option value="story:${escapeHTML(l)}">${escapeHTML(l)}</option>`).join("");
  const difficultyOptions = DIFFICULTIES.map(d =>
    `<option value="${d}" ${d === "average" ? "selected" : ""}>${loc(`OMENS13.Difficulty.${d}`)}</option>`
  ).join("");

  const content = `
    <div class="omens13 check-dialog check-request-dialog">
      <div class="request-targets">
        ${rows}
        <p class="no-target"><i class="fa-solid fa-triangle-exclamation"></i> ${loc("OMENS13.Request.NoTarget")}</p>
      </div>
      <div class="form-group">
        <label>${loc("OMENS13.CheckDialog.Aspect")}</label>
        <select name="aspect">
          <optgroup label="${loc("OMENS13.Sheet.CoreAspects")}">${coreOptions}</optgroup>
          ${storyOptions ? `<optgroup label="${loc("OMENS13.Sheet.StoryAspects")}">${storyOptions}</optgroup>` : ""}
        </select>
      </div>
      <div class="form-group">
        <label>${loc("OMENS13.CheckDialog.Difficulty")}</label>
        <select name="difficulty">${difficultyOptions}</select>
      </div>
      <div class="form-group">
        <label>${loc("OMENS13.CheckDialog.Edges")}</label>
        ${segmented("edges", [0, 1, 2])}
      </div>
      <div class="form-group">
        <label>${loc("OMENS13.CheckDialog.Flaws")}</label>
        ${segmented("flaws", [0, 1, 2])}
      </div>
      <p class="hint">${loc("OMENS13.Request.Hint")}</p>
      ${checkToggles()}
    </div>`;

  const result = await DialogV2.wait({
    classes: ["omens13"],
    window: { title: loc("OMENS13.Request.Title") },
    position: { width: 480 },
    content,
    render: (event, dialog) => {
      const form = dialog.element.querySelector("form");
      activateCheckForm(form);
      requireTarget(form);
    },
    buttons: [
      {
        action: "send",
        label: loc("OMENS13.Request.Send"),
        icon: "fa-solid fa-paper-plane",
        default: true,
        callback: (event, button) => {
          const { aspect, difficulty, edges, flaws, facingEvilOmen, risky, harmless } = button.form.elements;
          const isStory = aspect.value.startsWith("story:");
          return {
            targets: [...button.form.querySelectorAll("input[name=target]:checked")].map(i => i.value),
            aspectPath: isStory ? null : aspect.value,
            aspectLabel: isStory ? aspect.value.slice("story:".length) : aspect.selectedOptions[0].text,
            difficulty: difficulty.value,
            edges: Number(edges.value) || 0,
            flaws: Number(flaws.value) || 0,
            facingEvilOmen: facingEvilOmen.checked ? 1 : 0,
            risky: risky.checked,
            harmless: harmless.checked
          };
        }
      },
      { action: "cancel", label: loc("OMENS13.CheckDialog.Cancel"), icon: "fa-solid fa-xmark" }
    ],
    rejectClose: false
  });
  return result?.targets?.length ? result : null;
}
