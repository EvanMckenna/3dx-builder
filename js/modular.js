import { PACK_ITEMS } from "./pack_data.js";
import { HERO_TYPES } from "./hero.js";

const PACK = new Map(PACK_ITEMS.map((item) => [item.id, item]));

const EXTEND_FAMILIES = new Set([
  "sofas", "consoles_sideboard", "media_units", "bookshelves", "dining", "desks", "beds",
  "row01_shelves_mugs", "row09_rugs", "panelling", "cornices",
]);

const EXTEND_IDS = new Set([
  "planter_trough_concrete", "curtains_sheer_panel", "curtains_double_frame",
  "towel_rail_heated", "vanity_floating_walnut", "vanity_stone_plinth", "vanity_double_walnut",
  "arch_glass_&_slim_metal_balustrade",
]);

const NO_EXTEND = {
  styling: "A single styling object, not a run of repeating parts.",
  vignette: "A composed scene, not a repeating module.",
  armchairs: "A single seat.",
  ottomans: "A single pouf or ottoman.",
  stools: "A single seat.",
  nightstands: "A single bedside cabinet.",
  coffee_tables: "A single table top. Nested tables are a fixed pair.",
  side_tables: "A single table.",
  row02_utensils_canisters: "Small counter objects.",
  row03_prep_essentials: "Small counter objects.",
  row04_appliances_bakeware: "Single appliances.",
  row05_counter_vignettes: "A composed counter scene.",
  row06_planters_core: "A single planter, except the trough.",
  row07_planters_stands_trees: "A single plant or stand.",
  row08_cushions_throws: "Soft goods placed as one piece.",
  row10_bedding: "A single bedding set.",
  row11_curtains_towels_basket: "A single towel or basket, except curtain panels.",
  row01_toiletries_basins: "Single fittings.",
  row02_mirrors_towels: "A single mirror or towel, except the towel rail.",
  row03_sanitary_accessories: "Single bathroom fixtures.",
  row04_vanities_caddy: "A bath caddy, except vanity runs.",
  row05_baths_showers: "Single bath or shower fixtures.",
  row06_vignettes: "A composed bathroom scene.",
  doors: "An opening, sized by the wall cut rather than modules.",
  windows: "An opening, sized by the wall cut rather than modules.",
  arches: "An opening, sized by the wall cut rather than modules.",
  niches: "A single recess.",
  stairs: "A single stair flight, except the balustrade run.",
  columns_beams: "A single structural piece.",
};

const HERO_NO = {
  armchair: "A single seat.",
  coffee: "A single table.",
  marble: "A single table.",
  sidetable: "A single table.",
  nightstand: "A single bedside cabinet.",
  globelamp: "A single lamp.",
  tablelamp: "A single lamp.",
  tallcyl: "A single planter.",
  bowlplanter: "A single planter.",
  sqplanter: "A single planter.",
  tablepot: "A single planter.",
  pairvase: "A single vase pair.",
  mezzanine: "A fitted architectural piece.",
  cove: "A fitted ceiling piece.",
  tray: "A fitted ceiling piece.",
  featurewall: "A single feature wall.",
  firewall: "A single feature wall.",
  steps: "A single stair flight.",
  stair: "A single stair flight.",
};

export function extendDecision(type) {
  const pack = PACK.get(type);
  if (pack) {
    if (/chair/.test(pack.id)) return { extend: false, why: "A single chair." };
    if (pack.id === "dining_table_round") return { extend: false, why: "A round table has no repeating bay." };
    if (EXTEND_IDS.has(pack.id) || EXTEND_FAMILIES.has(pack.family)) return { extend: true, why: "Repeating run: " + pack.family.replaceAll("_", " ") };
    if (NO_EXTEND[pack.family]) return { extend: false, why: NO_EXTEND[pack.family] };
    if (pack.role !== "place" && pack.role !== "paint") return { extend: false, why: "Not a placeable repeating object." };
    return { extend: false, why: "No repeating module in this piece." };
  }
  if (HERO_NO[type]) return { extend: false, why: HERO_NO[type] };
  if (["lsofa", "sofa", "linensofa", "bookshelf", "sideboard", "tvwall", "island", "bed", "bench", "rug", "jutrug", "partition", "dining", "kitchenrun"].includes(type)) {
    return { extend: true, why: "Repeating furniture run." };
  }
  if (HERO_TYPES.has(type)) return { extend: false, why: "A single hero piece." };
  return { extend: false, why: "No repeating module." };
}

export function modularSpec(type) {
  return extendDecision(type).extend ? { kind: "repeat" } : null;
}

export function moduleCount(item) {
  if (!modularSpec(item.type)) return null;
  if (item.modules) return Math.max(1, Math.min(4, Math.round(item.modules)));
  return 1;
}

function spanX(parts) {
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const part of parts) {
    if (!part.p || !part.s) continue;
    x0 = Math.min(x0, part.p[0] - Math.abs(part.s[0]) / 2);
    x1 = Math.max(x1, part.p[0] + Math.abs(part.s[0]) / 2);
  }
  return { x0, x1, w: x1 - x0 };
}

function isUpright(part) {
  if (!part.s) return false;
  return Math.abs(part.s[0]) < 0.08 && Math.abs(part.s[2]) > 0.4;
}

export function extendParts(parts, count) {
  if (!parts?.length || count <= 1) return parts;
  const span = spanX(parts);
  const uprights = parts.filter(isUpright);
  const joint = uprights.length ? Math.min(...uprights.map((part) => Math.abs(part.s[0]))) : 0.02;
  const pitch = Math.max(0.2, span.w - joint - 0.008);
  const out = [];
  for (let i = 0; i < count; i++) {
    const dx = (i - (count - 1) / 2) * pitch;
    for (const part of parts) {
      if (i > 0 && isUpright(part) && part.p[0] < span.x0 + 0.08) continue;
      out.push({ ...part, p: [part.p[0] + dx, part.p[1], part.p[2]] });
    }
  }
  return out;
}

export function generateModularParts(item, baseParts) {
  if (!modularSpec(item.type) || !baseParts) return null;
  return extendParts(baseParts, moduleCount(item) || 1);
}

export function modularWidth(item, baseParts) {
  const parts = generateModularParts(item, baseParts) || baseParts;
  return spanX(parts || []).w;
}

export function catalogueExtendReport(types) {
  const extendable = [];
  const fixed = [];
  for (const type of types) {
    const decision = extendDecision(type);
    if (decision.extend) extendable.push(type);
    else fixed.push({ type, why: decision.why });
  }
  return { total: types.length, extendable: extendable.length, fixed };
}
