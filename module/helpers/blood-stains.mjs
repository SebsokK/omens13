import { SYSTEM_ID } from "./constants.mjs";

/**
 * Taches de sang de la fiche de personnage : une par Blessure. Tout est dessiné
 * par le code (aucune image), et toujours de la même façon pour un personnage
 * donné : le tirage est amorcé par l'ID de l'Acteur et le rang de la tache.
 */

const SVG_NS = "http://www.w3.org/2000/svg";
const VIEW = 300; // côté du carré dans lequel chaque tache est dessinée

/**
 * Emplacements, dans l'ordre des Blessures : centre en % de la fiche, et taille
 * en pixels. Surtout les bords, pour que la fiche reste agréable à lire.
 */
const SLOTS = [
  { x: 95, y: 27, size: 230 },
  { x: 3, y: 66, size: 270 },
  { x: 76, y: 97, size: 300 },
  { x: 15, y: 3, size: 250 },
  { x: 99, y: 66, size: 330 },
  { x: 32, y: 99, size: 320 },
  { x: 52, y: 44, size: 360 }
];

/** Générateur pseudo-aléatoire (mulberry32) amorcé par un texte. */
function seededRandom(text) {
  let seed = 2166136261;
  for (const char of text) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619);
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round = n => Math.round(n * 10) / 10;

/** Contour irrégulier et arrondi autour d'un centre ; `spikes` : part de pointes. */
function blobPath(random, cx, cy, radius, { points = 22, spikes = 0.25 } = {}) {
  const ring = Array.from({ length: points }, (_, i) => {
    const angle = (i / points) * Math.PI * 2;
    const reach = random() < spikes ? 1.15 + random() * 0.55 : 0.78 + random() * 0.24;
    return [cx + Math.cos(angle) * radius * reach, cy + Math.sin(angle) * radius * reach];
  });
  const middle = (a, b) => `${round((a[0] + b[0]) / 2)} ${round((a[1] + b[1]) / 2)}`;
  let path = `M${middle(ring.at(-1), ring[0])}`;
  ring.forEach((p, i) => {
    path += `Q${round(p[0])} ${round(p[1])} ${middle(p, ring[(i + 1) % points])}`;
  });
  return `${path}Z`;
}

/** Coulure : un filet qui s'affine puis se termine par une goutte. */
function dripPath(x, y, width, length) {
  const w = width / 2;
  const end = y + length;
  return `M${round(x - w * 1.8)} ${round(y)}`
    + `Q${round(x - w * 0.6)} ${round(y + length * 0.25)} ${round(x - w * 0.6)} ${round(end - w * 2)}`
    + `C${round(x - w * 1.5)} ${round(end)} ${round(x + w * 1.5)} ${round(end)} ${round(x + w * 0.6)} ${round(end - w * 2)}`
    + `Q${round(x + w * 0.6)} ${round(y + length * 0.25)} ${round(x + w * 1.8)} ${round(y)}Z`;
}

function svgElement(tag, attributes) {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  return element;
}

function createStain(actorId, index) {
  const random = seededRandom(`${actorId}.${index}`);
  const slot = SLOTS[index % SLOTS.length];
  const svg = svgElement("svg", { viewBox: `0 0 ${VIEW} ${VIEW}`, class: "blood-stain" });
  svg.style.left = `${slot.x + (random() - 0.5) * 6}%`;
  svg.style.top = `${slot.y + (random() - 0.5) * 6}%`;
  svg.style.width = svg.style.height = `${slot.size}px`;

  const center = VIEW / 2;
  const radius = 42 + random() * 12;

  // Coulures d'abord : la tache principale recouvre leur départ.
  const drips = 2 + Math.floor(random() * 3);
  for (let i = 0; i < drips; i++) {
    const x = center + (random() - 0.5) * radius * 1.4;
    svg.append(svgElement("path", {
      class: "drip",
      d: dripPath(x, center + radius * 0.4, 5 + random() * 6, 45 + random() * 65)
    }));
  }

  svg.append(svgElement("path", { d: blobPath(random, center, center, radius) }));

  // Gouttelettes projetées, plus petites et plus allongées en s'éloignant.
  const drops = 22 + Math.floor(random() * 14);
  for (let i = 0; i < drops; i++) {
    const angle = random() * Math.PI * 2;
    const distance = radius * (1.15 + Math.pow(random(), 1.6) * 1.7);
    const size = Math.max(1, (1 - distance / 170) * 11 * random() + 1);
    const cx = round(center + Math.cos(angle) * distance);
    const cy = round(center + Math.sin(angle) * distance);
    svg.append(svgElement("ellipse", {
      cx, cy,
      rx: round(size * (1 + distance / 130)),
      ry: round(size),
      transform: `rotate(${round(angle * 180 / Math.PI)} ${cx} ${cy})`
    }));
  }

  // Cœur plus sombre : le sang qui sèche.
  svg.append(svgElement("path", { class: "dry", d: blobPath(random, center, center, radius * 0.62, { spikes: 0.1 }) }));
  return svg;
}

/** Réglage "Taches de sang" de ce joueur. */
export function bloodStainsEnabled() {
  return game.settings.get(SYSTEM_ID, "bloodStains");
}

/**
 * Nombre de taches d'un personnage. À la mort, ses dés retournent au sac et ses
 * Blessures retombent à 0 : la fiche reste alors tachée au maximum.
 */
export function countStains(system) {
  return system.outOfStory ? Math.max(system.wounds.deathThreshold, 5) : system.wounds.value;
}

/** Pose les taches sur la fiche ; celles de rang >= `freshFrom` sont animées. */
export function drawBloodStains(sheet, actorId, count, freshFrom = count) {
  if (!sheet || !count) return;
  const layer = document.createElement("div");
  layer.className = "blood-layer";
  layer.setAttribute("aria-hidden", "true");
  for (let i = 0; i < Math.min(count, SLOTS.length); i++) {
    const stain = createStain(actorId, i);
    if (i >= freshFrom) stain.classList.add("fresh");
    layer.append(stain);
  }
  sheet.append(layer);
}
