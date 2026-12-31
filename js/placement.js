import { PACK_ITEMS } from "./pack_data.js";
import { obbOverlap, partObb, partsCollide } from "./collision.js";
import { localToWorld, worldToLocal } from "./transform.js";

const PACK = new Map(PACK_ITEMS.map((item) => [item.id, item]));
const SINK = 0.0015;
const MARGIN = 0.018;
const MIN_AREA = 0.035;
const DECOR_SCALE = { style_8: 0.68, style_10: 0.68, style_12: 0.67, style_14: 0.7, style_19: 0.64, style_58: 0.66 };

export const PALETTE = {
  terracotta: [0.72, 0.4, 0.28],
  oatmeal: [0.84, 0.78, 0.68],
  cream: [0.93, 0.89, 0.82],
  walnut: [0.42, 0.28, 0.18],
  sage: [0.55, 0.64, 0.52],
  blue: [0.52, 0.62, 0.7],
};
const PALETTE_LIST = Object.values(PALETTE);

const POOLS = {
  shelf: ["style_8", "style_10", "style_12", "style_14", "style_17", "style_19", "style_21", "style_26", "style_28", "style_30", "style_33", "style_35", "style_61", "style_63", "style_75", "style_77", "basket_with_throw"],
  table: ["style_1", "style_3", "style_5", "style_8", "style_10", "style_19", "style_21", "style_28", "style_33", "style_35", "style_38", "style_40", "style_45", "style_47", "style_49", "style_52", "style_58", "style_68", "style_75", "style_77"],
  coffee: ["style_1", "style_3", "style_8", "style_10", "style_19", "style_28", "style_33", "style_38", "style_45", "style_47", "style_49", "style_52", "style_58", "style_75", "fruit_bowl_dish"],
  kitchen: ["style_3", "style_19", "style_33", "style_35", "style_45", "style_49", "style_52", "fruit_bowl_dish", "canister_trio_villa", "canister_trio_cream_brass", "oil_vinegar_tray", "cake_stand_dome"],
  desk: ["style_8", "style_10", "style_14", "style_54", "style_56", "style_61", "style_68", "style_70", "style_19"],
  night: ["style_8", "style_10", "style_38", "style_68", "style_19", "style_56"],
  bath: ["toiletries_amber_trio", "toiletries_soap_diffuser", "toiletries_cotton_jar_cup", "towels_folded_stack", "style_19", "style_33"],
  bed: ["cushions_trio_villa", "cushions_bolster_pair", "throw_draped_bed", "bedding_linen_oatmeal", "bedding_terracotta_warm"],
  seat: ["cushions_trio_villa", "cushions_bolster_pair", "throw_draped_arm"],
};

const TEMPLATES = ["left", "right", "trio", "sparse", "tray", "rhythm"];

function yawPoint(item, lx, lz) {
  const p = localToWorld([item.x, 0, item.z], item.yaw || 0, lx, -lz, 0);
  return [p[0], p[2]];
}

export function localBox(part) {
  if (!part?.p || !part.s) return null;
  const yaw = ((part.r?.[1] || 0) * Math.PI) / 180;
  const hx = Math.abs(part.s[0]) / 2;
  const hz = Math.abs(part.s[1]) / 2;
  const c = Math.abs(Math.cos(yaw));
  const s = Math.abs(Math.sin(yaw));
  const ex = hx * c + hz * s;
  const ez = hx * s + hz * c;
  return {
    x0: part.p[0] - ex,
    x1: part.p[0] + ex,
    z0: part.p[2] - ez,
    z1: part.p[2] + ez,
    y0: part.p[1],
    y1: part.p[1] + Math.abs(part.s[2]),
    round: part.n === "Cylinder" || part.n === "Tube",
    cx: part.p[0],
    cz: part.p[2],
    radius: (Math.abs(part.s[0]) + Math.abs(part.s[1])) / 4,
  };
}

function areaOf(box) {
  return Math.max(0, box.x1 - box.x0) * Math.max(0, box.z1 - box.z0);
}

function overlapsXZ(a, b, pad = 0) {
  return a.x0 < b.x1 - pad && a.x1 > b.x0 + pad && a.z0 < b.z1 - pad && a.z1 > b.z0 + pad;
}

function touches(a, b) {
  const gapX = Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1));
  const gapZ = Math.max(0, Math.max(a.z0, b.z0) - Math.min(a.z1, b.z1));
  const overlapX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const overlapZ = Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0);
  return (gapX <= 0.02 && overlapZ > 0.08) || (gapZ <= 0.02 && overlapX > 0.08);
}

function overlapArea(a, b) {
  const x = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  const z = Math.max(0, Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0));
  return x * z;
}

function isSupportPart(box) {
  if (!box) return false;
  const area = box.round ? Math.PI * box.radius * box.radius : areaOf(box);
  if (area < MIN_AREA) return false;
  const span = Math.min(box.x1 - box.x0, box.z1 - box.z0);
  const tall = box.y1 - box.y0;
  if (tall > 0.18 && span < 0.22) return false;
  if (tall <= 0.1 && area >= MIN_AREA) return true;
  if (box.y1 >= 0.28 && area >= 0.08 && tall <= 0.55) return true;
  return false;
}

export function isContainerPart(box, part) {
  if (!box) return false;
  const name = `${part?.n || ""} ${part?.m || ""}`;
  if (/plant|GrS|Bush|Light/.test(name)) return false;
  const span = Math.max(box.x1 - box.x0, box.z1 - box.z0);
  const tall = box.y1 - box.y0;
  return tall >= 0.1 && span <= 0.46 && tall > span * 0.45 && box.y0 > 0.02;
}

function subtractRect(region, cut) {
  if (!overlapsXZ(region, cut, 0.002)) return [region];
  const out = [];
  if (cut.x0 > region.x0 + 0.03) out.push({ ...region, x1: Math.min(region.x1, cut.x0) });
  if (cut.x1 < region.x1 - 0.03) out.push({ ...region, x0: Math.max(region.x0, cut.x1) });
  const midX0 = Math.max(region.x0, cut.x0);
  const midX1 = Math.min(region.x1, cut.x1);
  if (midX1 - midX0 > 0.03) {
    if (cut.z0 > region.z0 + 0.03) out.push({ ...region, x0: midX0, x1: midX1, z1: Math.min(region.z1, cut.z0) });
    if (cut.z1 < region.z1 - 0.03) out.push({ ...region, x0: midX0, x1: midX1, z0: Math.max(region.z0, cut.z1) });
  }
  return out.filter((r) => r.x1 - r.x0 > 0.08 && r.z1 - r.z0 > 0.08);
}

function splitAround(surface, blockers) {
  let regions = [{ ...surface }];
  for (const block of blockers) {
    const next = [];
    for (const region of regions) next.push(...subtractRect(region, block));
    regions = next;
  }
  return regions;
}

function coveredBy(support, boxes) {
  const cuts = [];
  for (const entry of boxes) {
    if (entry.box === support.box) continue;
    const above = entry.box.y0 > support.box.y1 + 0.004 && entry.box.y0 < support.box.y1 + 0.12 && entry.box.y1 > support.box.y1 + 0.02;
    if (!above) continue;
    if (overlapArea(support.box, entry.box) < 0.008) continue;
    cuts.push(entry.box);
  }
  return cuts;
}

export function supportSurfaces(parts) {
  const boxes = parts.map((part) => ({ part, box: localBox(part) })).filter((entry) => entry.box);
  const supports = boxes.filter((entry) => isSupportPart(entry.box));
  const raw = [];
  for (const support of supports) {
    const top = support.box.y1;
    const covered = coveredBy(support, boxes);
    const exposedArea = (support.box.round ? Math.PI * support.box.radius ** 2 : areaOf(support.box))
      - covered.reduce((sum, cut) => sum + overlapArea(support.box, cut), 0);
    if (exposedArea < MIN_AREA) continue;
    const blockers = boxes
      .filter((entry) => {
        if (entry === support) return false;
        const tall = entry.box.y1 - entry.box.y0;
        const span = Math.min(entry.box.x1 - entry.box.x0, entry.box.z1 - entry.box.z0);
        return entry.box.y1 > top + 0.04 && entry.box.y0 < top + 0.06 && tall > 0.1 && span < 0.14;
      })
      .map((entry) => entry.box);
    const base = {
      x0: support.box.x0,
      x1: support.box.x1,
      z0: support.box.z0,
      z1: support.box.z1,
      y: top,
      round: support.box.round && Math.abs((support.part.s?.[0] || 0) - (support.part.s?.[1] || 0)) < 0.05,
      cx: support.box.cx,
      cz: support.box.cz,
      radius: support.box.radius,
    };
    const cuts = [...blockers, ...covered];
    const regions = splitAround(base, cuts).map((region) => ({ ...region, round: false }));
    if (base.round && !cuts.length) regions.splice(0, regions.length, base);
    for (const region of regions) {
      let clearance = 2.4;
      for (const entry of boxes) {
        if (entry.box.y0 < top + 0.025) continue;
        if (!overlapsXZ(region, entry.box, 0.008)) continue;
        clearance = Math.min(clearance, entry.box.y0 - top);
      }
      if (clearance < 0.05) continue;
      if (!region.round && (region.x1 - region.x0) * (region.z1 - region.z0) < MIN_AREA) continue;
      raw.push({ ...region, y: top, clearance });
    }
  }
  raw.sort((a, b) => b.y - a.y || areaOf(b) - areaOf(a));
  const kept = [];
  for (const surface of raw) {
    const dup = kept.find((other) => Math.abs(other.y - surface.y) < 0.012 && (overlapArea(other, surface) > Math.min(areaOf(other), areaOf(surface)) * 0.72 || touches(other, surface)));
    if (dup) {
      dup.x0 = Math.min(dup.x0, surface.x0);
      dup.x1 = Math.max(dup.x1, surface.x1);
      dup.z0 = Math.min(dup.z0, surface.z0);
      dup.z1 = Math.max(dup.z1, surface.z1);
      dup.clearance = Math.min(dup.clearance, surface.clearance);
      if (surface.round) {
        dup.round = true;
        dup.radius = Math.max(dup.radius || 0, surface.radius || 0);
        dup.cx = surface.cx;
        dup.cz = surface.cz;
      }
      continue;
    }
    kept.push({ ...surface });
  }
  const tops = kept.filter((surface) => !kept.some((other) => other !== surface && other.y > surface.y + 0.008 && other.y < surface.y + 0.08 && overlapArea(other, surface) > areaOf(surface) * 0.55));
  return tops
    .sort((a, b) => a.y - b.y || a.x0 - b.x0)
    .map((surface, id) => ({ ...surface, id }));
}

export function footprintOf(parts) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const part of parts) {
    const box = localBox(part);
    if (!box) continue;
    x0 = Math.min(x0, box.x0);
    x1 = Math.max(x1, box.x1);
    z0 = Math.min(z0, box.z0);
    z1 = Math.max(z1, box.z1);
    y0 = Math.min(y0, box.y0);
    y1 = Math.max(y1, box.y1);
  }
  if (!Number.isFinite(x0)) return null;
  return { x0, x1, z0, z1, y0, y1, w: x1 - x0, d: z1 - z0, h: y1 - y0 };
}

function insideSurface(surface, foot, x, z) {
  const x0 = x + foot.x0 - MARGIN;
  const x1 = x + foot.x1 + MARGIN;
  const z0 = z + foot.z0 - MARGIN;
  const z1 = z + foot.z1 + MARGIN;
  if (surface.round) {
    const corners = [[x0, z0], [x0, z1], [x1, z0], [x1, z1]];
    return corners.every(([cx, cz]) => Math.hypot(cx - surface.cx, cz - surface.cz) <= surface.radius - 0.012);
  }
  return x0 >= surface.x0 && x1 <= surface.x1 && z0 >= surface.z0 && z1 <= surface.z1;
}

function boxesOverlap(a, b, pad = 0.002) {
  return a.x0 < b.x1 - pad && a.x1 > b.x0 + pad && a.z0 < b.z1 - pad && a.z1 > b.z0 + pad && a.y0 < b.y1 - pad && a.y1 > b.y0 + pad;
}

function accessoryBoxes(parts, x, y, z) {
  return parts.map((part) => {
    const box = localBox(part);
    if (!box) return null;
    return { x0: box.x0 + x, x1: box.x1 + x, z0: box.z0 + z, z1: box.z1 + z, y0: box.y0 + y, y1: box.y1 + y };
  }).filter(Boolean);
}

function clearanceOver(hostParts, surface, foot, x, z) {
  const region = { x0: x + foot.x0, x1: x + foot.x1, z0: z + foot.z0, z1: z + foot.z1 };
  let clearance = 2.4;
  for (const part of hostParts) {
    const host = localBox(part);
    if (!host || host.y0 < surface.y + 0.02) continue;
    if (!overlapsXZ(region, host, 0.004)) continue;
    clearance = Math.min(clearance, host.y0 - surface.y);
  }
  return clearance;
}

function restHeight(hostParts, surface, foot, x, z) {
  const region = { x0: x + foot.x0, x1: x + foot.x1, z0: z + foot.z0, z1: z + foot.z1 };
  let y = surface.y;
  for (const part of hostParts) {
    const host = localBox(part);
    if (!host) continue;
    if (host.y1 - host.y0 > 0.08) continue;
    if (host.y0 < surface.y - 0.01 || host.y1 > surface.y + 0.08) continue;
    if (overlapArea(region, host) < Math.min(areaOf(region), areaOf(host)) * 0.35) continue;
    y = Math.max(y, host.y1);
  }
  return y;
}

function thinCover(host, surface) {
  return host.y1 - host.y0 <= 0.08 && host.y0 >= surface.y - 0.01 && host.y1 <= surface.y + 0.08;
}

export function placementFits(hostParts, surface, foot, x, z, placed) {
  if (!insideSurface(surface, foot, x, z)) return false;
  if (foot.h > clearanceOver(hostParts, surface, foot, x, z) - 0.012) return false;
  const y = restHeight(hostParts, surface, foot, x, z) - foot.y0 - SINK;
  const moved = foot.parts.map((part) => ({
    ...part,
    p: [(part.p?.[0] || 0) + x, (part.p?.[1] || 0) + y, (part.p?.[2] || 0) + z],
  }));
  for (const part of moved) {
    const box = partObb(part);
    if (!box) continue;
    for (const hostPart of hostParts) {
      const host = localBox(hostPart);
      const hostBox = partObb(hostPart);
      if (!host || !hostBox) continue;
      const support = (Math.abs(host.y1 - surface.y) < 0.006 || thinCover(host, surface)) && overlapsXZ(host, surface, -0.002);
      if (support && box.y0 >= host.y1 - 0.006) continue;
      if (obbOverlap(box, hostBox, 0.002)) return false;
    }
    for (const other of placed) {
      const otherBox = partObb(other);
      if (otherBox && obbOverlap(box, otherBox, 0.002)) return false;
    }
  }
  return true;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hostKind(item) {
  const pack = PACK.get(item.type);
  const family = pack?.family || item.type;
  if (["bookshelves", "bookshelf"].includes(family) || item.type === "bookshelf") return "shelf";
  if (["beds", "bed", "row10_bedding"].includes(family) || item.type === "bed") return "bed";
  if (["sofas", "armchairs", "ottomans", "lsofa", "armchair", "sofa", "linensofa"].includes(family) || ["lsofa", "armchair", "sofa"].includes(item.type)) return "seat";
  if (["coffee_tables", "coffee", "marble"].includes(family) || ["coffee", "marble"].includes(item.type)) return "coffee";
  if ((family === "dining" || item.type === "dining") && !/chair/.test(item.type)) return "dining";
  if (["consoles_sideboard", "media_units", "sideboard", "tvwall"].includes(family) || ["sideboard", "tvwall"].includes(item.type)) return "sideboard";
  if (pack?.cat === "bathroom") return "bath";
  if (pack?.cat === "kitchen" || family === "kitchen" || ["island", "sideboard"].includes(item.type)) return "kitchen";
  if (family === "desks") return "desk";
  if (["nightstands", "nightstand", "sidetable"].includes(family) || ["nightstand", "sidetable"].includes(item.type)) return "night";
  return "table";
}

function poolFor(item) {
  const kind = hostKind(item);
  return (POOLS[kind] || POOLS.table).filter((id) => PACK.has(id));
}

const RECIPE_PROPS = {
  recipe_laptop: [
    { n: "Box", p: [0, 0, 0], r: [270, 0, 0], s: [0.32, 0.22, 0.014], m: "metal_4", c: [0.18, 0.19, 0.21] },
    { n: "Box", p: [0, 0.09, -0.1], r: [270, 0, 0], s: [0.32, 0.012, 0.2], m: "metal_4", c: [0.12, 0.13, 0.15] },
  ],
  recipe_mug: [
    { n: "Cylinder", p: [0, 0, 0], r: [270, 0, 0], s: [0.08, 0.08, 0.09], m: "plaster_1", c: [0.86, 0.82, 0.76] },
  ],
  recipe_pen: [
    { n: "Cylinder", p: [0, 0, 0], r: [270, 0, 0], s: [0.07, 0.07, 0.11], m: "metal_4", c: [0.25, 0.22, 0.18] },
  ],
};

export function accessoryCategory(id) {
  if (id === "recipe_laptop" || id === "style_54" || id === "style_56" || id === "style_58") return "laptop";
  if (id === "recipe_mug" || id === "style_45") return "mug";
  if (id === "recipe_pen" || id === "style_52") return "pen";
  if (["style_68", "style_70", "style_72", "style_42"].includes(id)) return "lamp";
  if (["style_8", "style_10", "style_12", "style_14"].includes(id)) return "book";
  if (["style_26", "style_28", "style_30", "toiletries_vanity_tray_plant", "planter_low_bowl_villa"].includes(id)) return "plant";
  if (["style_1", "style_3", "style_5", "oil_vinegar_tray"].includes(id)) return "tray";
  if (["style_19", "style_17", "style_21"].includes(id)) return "vase";
  if (["style_35", "style_28", "fruit_bowl_dish"].includes(id)) return "centrepiece";
  if (id === "desk_chair_tailored" || id.startsWith("dining_chair")) return "chair";
  if (["toiletries_soap_diffuser", "toiletries_amber_trio"].includes(id)) return "soap";
  if (id === "towels_folded_stack" || id === "towel_bath_edge_drape") return "towel";
  if (["canister_trio_villa", "canister_trio_cream_brass", "chopping_boards_lean"].includes(id)) return "kitchen";
  return "object";
}

function recipeForHost(kind, level, rand) {
  const pick = (ids) => ids[Math.floor(rand() * ids.length)];
  const slots = [];
  const add = (category, ids, anchor, minLevel) => {
    if (level >= minLevel) slots.push({ category, id: pick(ids), anchor });
  };
  if (kind === "desk") {
    add("laptop", ["recipe_laptop", "style_56"], "front", 1);
    add("mug", ["recipe_mug", "style_45"], "front-right", 2);
    add("lamp", ["style_68", "style_70", "style_72"], "back-left", 3);
    add("pen", ["recipe_pen", "style_52"], "back-right", 3);
    add(rand() < 0.5 ? "plant" : "book", rand() < 0.5 ? ["style_30", "style_26"] : ["style_8", "style_10"], "left", 4);
    add("chair", ["desk_chair_tailored"], "floor-front", 5);
  } else if (kind === "night") {
    add("lamp", ["style_68", "style_70"], "back", 1);
    add("book", ["style_8", "style_10"], "front", 3);
    add(rand() < 0.5 ? "mug" : "plant", rand() < 0.5 ? ["style_45", "recipe_mug"] : ["style_30"], "right", 5);
  } else if (kind === "coffee") {
    add("tray", ["style_1", "style_3"], "center", 1);
    add("book", ["style_8", "style_10", "style_12"], "left", 1);
    add("vase", ["style_19", "style_75"], "right", 2);
    add("object", ["style_33", "style_45"], "center", 3);
  } else if (kind === "dining") {
    add("centrepiece", ["style_35", "style_28", "fruit_bowl_dish"], "center", 1);
    add("mug", ["style_45", "style_47"], "front", 4);
  } else if (kind === "kitchen") {
    add("kitchen", ["canister_trio_villa", "chopping_boards_lean", "oil_vinegar_tray"], "left", 1);
    add("tray", ["oil_vinegar_tray", "style_3"], "right", 3);
  } else if (kind === "shelf") {
    add("book", ["style_8", "style_10", "style_14"], "rhythm", 1);
    add("book", ["style_10", "style_12"], "rhythm", 2);
    add("object", ["style_19", "style_33", "style_75"], "rhythm", 3);
    add("book", ["style_8", "style_14"], "rhythm", 4);
    add("plant", ["style_30", "style_26"], "rhythm", 5);
  } else if (kind === "sideboard") {
    add(rand() < 0.5 ? "lamp" : "vase", rand() < 0.5 ? ["style_68", "style_70"] : ["style_19", "style_21"], "left", 1);
    add("book", ["style_8", "style_10"], "center", 3);
    add("object", ["style_33", "style_75", "style_38"], "right", 5);
  } else if (kind === "bath") {
    add("soap", ["toiletries_soap_diffuser", "toiletries_amber_trio"], "left", 1);
    add("towel", ["towels_folded_stack"], "right", 3);
    add("plant", ["toiletries_vanity_tray_plant", "style_30"], "back", 5);
  } else if (kind === "seat") {
    add("object", ["cushions_trio_villa", "cushions_bolster_pair"], "left", 1);
    add("object", ["throw_draped_arm", "cushions_bolster_pair"], "right", 3);
  } else if (kind === "bed") {
    add("object", ["cushions_trio_villa", "cushions_bolster_pair", "bedding_linen_oatmeal"], "back", 1);
    add("object", ["throw_draped_bed", "bedding_terracotta_warm"], "front", 3);
  } else {
    add("object", ["style_8", "style_19", "style_33", "style_45"], "center", 1);
    if (level >= 3) add("book", ["style_8", "style_10", "style_12"], "left", 3);
  }
  return slots;
}

function anchorPoint(surface, foot, anchor, index) {
  const cx = surface.round ? surface.cx : (surface.x0 + surface.x1) / 2;
  const cz = surface.round ? surface.cz : (surface.z0 + surface.z1) / 2;
  const x0 = surface.x0 + MARGIN + foot.w / 2;
  const x1 = surface.x1 - MARGIN - foot.w / 2;
  const zFront = surface.z0 + MARGIN + foot.d / 2;
  const zBack = surface.z1 - MARGIN - foot.d / 2;
  let x = cx;
  let z = cz;
  const jitter = ((index * 17) % 5) * 0.01;
  if (anchor === "front") z = zFront;
  else if (anchor === "back") z = zBack;
  else if (anchor === "back-left") { x = x0; z = zBack; }
  else if (anchor === "back-right") { x = x1; z = zBack; }
  else if (anchor === "front-right") { x = x1 - 0.04; z = zFront; }
  else if (anchor === "left") x = x0;
  else if (anchor === "right") x = x1;
  else if (anchor === "rhythm") x = x0 + ((index % 3) / 2) * Math.max(0, x1 - x0);
  return { x: x - (foot.x0 + foot.x1) / 2, z: z - (foot.z0 + foot.z1) / 2 };
}

function partsForAccessory(id, detail) {
  if (RECIPE_PROPS[id]) return RECIPE_PROPS[id].map((part) => ({ ...part }));
  const pick = PACK.get(id);
  if (!pick) return null;
  const parts = (detail === "low" ? pick.low.parts : pick.high.parts).map((part) => ({ ...part }));
  const scale = DECOR_SCALE[id];
  if (!scale) return parts;
  const foot = footprintOf(parts);
  if (!foot) return parts;
  const cx = (foot.x0 + foot.x1) / 2;
  const cz = (foot.z0 + foot.z1) / 2;
  return parts.map((part) => ({
    ...part,
    p: [cx + ((part.p?.[0] || 0) - cx) * scale, foot.y0 + ((part.p?.[1] || 0) - foot.y0) * scale, cz + ((part.p?.[2] || 0) - cz) * scale],
    s: (part.s || []).map((value) => value * scale),
  }));
}

function nestsInTray(category) {
  return ["book", "vase", "mug", "object", "centrepiece", "pen", "soap"].includes(category);
}

function nestedTraySurface(parts, x, y, z, id) {
  const placed = parts.map((part) => ({
    ...part,
    p: [(part.p?.[0] || 0) + x, (part.p?.[1] || 0) + y, (part.p?.[2] || 0) + z],
  }));
  const boxes = placed.map((part) => localBox(part)).filter(Boolean);
  if (!boxes.length) return null;
  const foot = footprintOf(placed);
  if (!foot) return null;
  const baseTop = Math.max(...boxes.filter((box) => box.y1 <= foot.y0 + 0.028 && areaOf(box) > 0.008).map((box) => box.y1), foot.y0 + 0.012);
  const rim = boxes.filter((box) => box.y1 > baseTop + 0.01);
  let x0 = foot.x0 + 0.02;
  let x1 = foot.x1 - 0.02;
  let z0 = foot.z0 + 0.02;
  let z1 = foot.z1 - 0.02;
  const cx = (foot.x0 + foot.x1) / 2;
  const cz = (foot.z0 + foot.z1) / 2;
  for (const box of rim) {
    const wide = box.x1 - box.x0 >= box.z1 - box.z0;
    if (wide && box.z1 <= foot.z0 + 0.05) z0 = Math.max(z0, box.z1);
    else if (wide && box.z0 >= foot.z1 - 0.05) z1 = Math.min(z1, box.z0);
    else if (!wide && box.x1 <= foot.x0 + 0.05) x0 = Math.max(x0, box.x1);
    else if (!wide && box.x0 >= foot.x1 - 0.05) x1 = Math.min(x1, box.x0);
  }
  if (x1 - x0 < 0.08 || z1 - z0 < 0.08) return null;
  const round = id === "style_3" || id === "fruit_bowl_dish" || id === "style_35";
  return {
    id,
    tray: true,
    x0,
    x1,
    z0,
    z1,
    y: baseTop,
    clearance: 2.4,
    round,
    cx,
    cz,
    radius: Math.min(x1 - x0, z1 - z0) / 2,
  };
}

function countFor(level, kind) {
  const base = [0, 1, 2, 3, 4, 5][Math.max(0, Math.min(5, level))];
  if (kind === "seat" || kind === "bed") return Math.min(base, level >= 5 ? 3 : level >= 3 ? 2 : 1);
  if (kind === "night") return Math.min(base, 3);
  return base;
}

function recolor(parts, rand) {
  const target = PALETTE_LIST[Math.floor(rand() * PALETTE_LIST.length)];
  return parts.map((part) => {
    if (!part.c || part.m === "metal_5") return { ...part, m: part.m === "metal_5" ? "metal_4" : part.m };
    if (/Glass|mirror|Illum|GrS|Bush|plant/i.test(`${part.n} ${part.m}`)) return { ...part };
    const lum = (part.c[0] + part.c[1] + part.c[2]) / 3;
    const mix = 0.55;
    return {
      ...part,
      c: part.c.map((channel, i) => Math.round((channel * (1 - mix) + target[i] * (0.45 + lum * 0.55)) * 1000) / 1000),
    };
  });
}

function slotPoint(surface, foot, template, index, count, rand) {
  const usableW = surface.round ? surface.radius * 1.15 : Math.max(0.04, surface.x1 - surface.x0 - foot.w - MARGIN * 2);
  const usableD = surface.round ? surface.radius * 1.15 : Math.max(0.04, surface.z1 - surface.z0 - foot.d - MARGIN * 2);
  const cx = surface.round ? surface.cx : (surface.x0 + surface.x1) / 2;
  const cz = surface.round ? surface.cz : (surface.z0 + surface.z1) / 2;
  let u = 0.5;
  if (template === "left") u = 0.18 + index * 0.16;
  else if (template === "right") u = 0.82 - index * 0.16;
  else if (template === "trio") u = count <= 1 ? 0.5 : 0.22 + (index / Math.max(1, count - 1)) * 0.56;
  else if (template === "sparse") u = 0.5;
  else if (template === "tray") u = 0.42 + (index % 3) * 0.08;
  else u = (index + 0.5) / Math.max(1, count);
  u = Math.max(0.08, Math.min(0.92, u + (rand() - 0.5) * 0.06));
  const v = template === "rhythm" ? 0.5 : 0.42 + rand() * 0.16;
  const x = surface.round ? cx + (u - 0.5) * usableW : surface.x0 + MARGIN + foot.w / 2 - foot.x0 + u * usableW;
  const z = surface.round ? cz + (v - 0.5) * usableD * 0.45 : surface.z0 + MARGIN + foot.d / 2 - foot.z0 + v * usableD;
  return { x: x - (foot.x0 + foot.x1) / 2, z: z - (foot.z0 + foot.z1) / 2 };
}

function pickSurface(surfaces, kind, template, index, rand) {
  if (!surfaces.length) return null;
  if (kind === "shelf" || template === "rhythm") {
    const shelves = [...surfaces].sort((a, b) => a.y - b.y);
    return shelves[index % shelves.length];
  }
  const raised = surfaces.filter((surface) => surface.y >= 0.28);
  const open = (raised.length ? raised : surfaces).filter((surface) => surface.clearance > 0.08);
  const list = (open.length ? open : raised.length ? raised : surfaces).slice().sort((a, b) => areaOf(b) - areaOf(a));
  if (template === "sparse") return list[0];
  if (kind === "seat" || kind === "bed") {
    const high = list.slice().sort((a, b) => b.y - a.y || areaOf(b) - areaOf(a));
    return high[Math.floor(rand() * Math.min(2, high.length))];
  }
  return list[Math.floor(rand() * Math.min(list.length, 4))];
}

export function planLivedIn(item, hostParts, level) {
  const kind = hostKind(item);
  if (level <= 0) return { template: "none", ids: [], placed: [] };
  const surfaces = supportSurfaces(hostParts);
  const seed = (item.seed ?? 1) >>> 0;
  const rand = rng(seed + 91);
  const slots = recipeForHost(kind === "table" && /sideboard|console|media/.test(item.type) ? "sideboard" : kind, level, rand);
  const placedBoxes = [];
  const chosen = [];
  const traySurfaces = [];
  const usedCat = new Map();
  const orderedSlots = [...slots].sort((a, b) => Number(b.category === "tray") - Number(a.category === "tray"));
  for (const slot of orderedSlots) {
    const count = usedCat.get(slot.category) || 0;
    const cap = slot.category === "book" && kind === "shelf" ? 3 : 1;
    if (count >= cap) continue;
    const raw = partsForAccessory(slot.id, item.detail);
    if (!raw) continue;
    const parts = slot.id.startsWith("recipe_") ? raw : recolor(raw, rand);
    const foot = footprintOf(parts);
    if (!foot || foot.w < 0.02) continue;
    foot.parts = parts;
    if (slot.anchor === "floor-front") {
      const host = footprintOf(hostParts);
      if (!host) continue;
      const x = -((foot.x0 + foot.x1) / 2);
      const z = host.z0 - foot.d / 2 - 0.08 - ((foot.z0 + foot.z1) / 2);
      chosen.push({ id: slot.id, parts, foot, x, z, y: -foot.y0, surface: -1, surfaceY: 0, stack: false, floor: true, category: slot.category });
      usedCat.set(slot.category, count + 1);
      continue;
    }
    const nest = traySurfaces.length > 0 && nestsInTray(slot.category);
    if (!surfaces.length && !nest) continue;
    const ordered = nest
      ? traySurfaces
      : [...surfaces].sort((a, b) => b.y - a.y || (b.x1 - b.x0) * (b.z1 - b.z0) - (a.x1 - a.x0) * (a.z1 - a.z0));
    if (!nest && kind === "shelf") ordered.sort((a, b) => a.y - b.y);
    let accepted = null;
    let surface = null;
    for (const candidateSurface of ordered) {
      surface = candidateSurface;
      const preferred = anchorPoint(surface, foot, slot.anchor, chosen.length);
      const candidates = [preferred];
      for (let ix = 0; ix < 8; ix++) {
        for (let iz = 0; iz < 6; iz++) {
          const u = (ix + 0.5) / 8;
          const v = (iz + 0.5) / 6;
          const cx = surface.x0 + u * (surface.x1 - surface.x0);
          const cz = surface.z0 + v * (surface.z1 - surface.z0);
          candidates.push({
            x: cx - (foot.x0 + foot.x1) / 2,
            z: cz - (foot.z0 + foot.z1) / 2,
            bias: Math.hypot(cx - (preferred.x + (foot.x0 + foot.x1) / 2), cz - (preferred.z + (foot.z0 + foot.z1) / 2)),
          });
        }
      }
      candidates.sort((a, b) => (a.bias || 0) - (b.bias || 0));
      for (const spot of candidates) {
        if (!placementFits(hostParts, surface, foot, spot.x, spot.z, placedBoxes)) continue;
        const y = surface.tray ? surface.y : restHeight(hostParts, surface, foot, spot.x, spot.z);
        accepted = { id: slot.id, parts, foot, x: spot.x, z: spot.z, y: y - foot.y0 - SINK, surface: surface.id, surfaceY: y, stack: false, category: slot.category, tray: !!surface.tray, trayBox: surface.tray ? { x0: surface.x0, x1: surface.x1, z0: surface.z0, z1: surface.z1, y: surface.y } : null };
        break;
      }
      if (accepted) break;
    }
    if (!accepted) continue;
    chosen.push(accepted);
    usedCat.set(slot.category, count + 1);
    placedBoxes.push(...accepted.parts.map((part) => ({
      ...part,
      p: [(part.p?.[0] || 0) + accepted.x, (part.p?.[1] || 0) + accepted.y, (part.p?.[2] || 0) + accepted.z],
    })));
    if (slot.category === "tray" || slot.id === "fruit_bowl_dish" || slot.id === "style_35") {
      const nested = nestedTraySurface(accepted.parts, accepted.x, accepted.y, accepted.z, slot.id);
      if (nested) traySurfaces.push(nested);
    }
  }
  return { template: "recipe", ids: chosen.map((entry) => entry.id), placed: chosen };
}

export function stylingSignature(item, hostParts, level) {
  const plan = planLivedIn(item, hostParts, level);
  return `${plan.template}|${plan.placed.map((entry) => `${entry.id}@${entry.x.toFixed(2)},${entry.z.toFixed(2)}`).join(",")}`;
}

export function nextStylingSeed(item, hostParts, level) {
  const current = stylingSignature(item, hostParts, level);
  let seed = ((item.seed || 1) + 17) >>> 0;
  let fallback = seed;
  for (let i = 0; i < 48; i++) {
    const next = stylingSignature({ ...item, seed }, hostParts, level);
    if (next !== current && !next.endsWith("|")) return seed;
    if (next !== current) fallback = seed;
    seed = (seed + 29 + i * 17) >>> 0;
  }
  return fallback;
}

export function livedInWorldParts(item, hostParts, level) {
  const planned = planLivedIn(item, hostParts, level).placed;
  const out = [];
  for (const acc of planned) {
    for (const part of acc.parts) {
      const next = { ...part };
      const lx = (part.p?.[0] || 0) + acc.x;
      const ly = (part.p?.[1] || 0) + acc.y;
      const lz = (part.p?.[2] || 0) + acc.z;
      const p = localToWorld([item.x, item.baseY || 0, item.z], item.yaw || 0, lx, -lz, ly);
      next.p = p.map((n) => Math.round(n * 1000) / 1000);
      if (part.r) next.r = [part.r[0], (part.r[1] || 0) + (item.yaw || 0), part.r[2] || 0];
      next._acc = true;
      next._accId = acc.id;
      out.push(next);
    }
  }
  return out;
}

export function partsToLocal(item, parts) {
  const origin = [item.x || 0, item.baseY || 0, item.z || 0];
  const yaw = item.yaw || 0;
  return parts.filter((part) => part.p && part.s).map((part) => {
    const loc = worldToLocal(origin, yaw, part.p[0], part.p[1], part.p[2]);
    const next = { ...part, p: [loc[0], loc[2], -loc[1]] };
    if (part.r) next.r = [part.r[0], (part.r[1] || 0) - yaw, part.r[2] || 0];
    return next;
  });
}

function containerBoxes(parts) {
  return parts.map((part) => ({ part, box: localBox(part) })).filter((entry) => isContainerPart(entry.box, entry.part));
}

export function checkLivedIn(item, hostParts, level) {
  const plan = planLivedIn(item, hostParts, level);
  const surfaces = supportSurfaces(hostParts);
  const issues = [];
  const boxes = [];
  const containers = containerBoxes(hostParts);
  for (const acc of plan.placed) {
    const stack = surfaces.length && acc.surface >= 1000;
    const surface = stack || acc.floor
      ? null
      : acc.tray
        ? acc.trayBox
        : surfaces.find((entry) => entry.id === acc.surface);
    const supportY = acc.surfaceY ?? surface?.y;
    if (!stack && !acc.floor) {
      if (!surface || !insideSurface(surface, acc.foot, acc.x, acc.z)) issues.push(`${acc.id} off surface`);
    }
    if (acc.tray) {
      const box = acc.trayBox;
      const x0 = acc.x + acc.foot.x0;
      const x1 = acc.x + acc.foot.x1;
      const z0 = acc.z + acc.foot.z0;
      const z1 = acc.z + acc.foot.z1;
      if (!box || x0 < box.x0 || x1 > box.x1 || z0 < box.z0 || z1 > box.z1) issues.push(`${acc.id} outside tray`);
    }
    const bottom = acc.y + acc.foot.y0;
    if (supportY == null || Math.abs(bottom - (supportY - SINK)) > 0.002) issues.push(`${acc.id} not resting`);
    if (surface && acc.foot.h > clearanceOver(hostParts, surface, acc.foot, acc.x, acc.z) - 0.008) issues.push(`${acc.id} no clearance`);
    if (surface && bottom + 0.002 < surface.y - 0.004) issues.push(`${acc.id} under surface`);
    const accBoxes = accessoryBoxes(acc.parts, acc.x, acc.y, acc.z);
    const cx = acc.x + (acc.foot.x0 + acc.foot.x1) / 2;
    const cz = acc.z + (acc.foot.z0 + acc.foot.z1) / 2;
    for (const container of containers) {
      if (cx > container.box.x0 && cx < container.box.x1 && cz > container.box.z0 && cz < container.box.z1 && bottom < container.box.y1 - 0.01 && bottom > container.box.y0) {
        issues.push(`${acc.id} inside container`);
      }
    }
    if (surface && !placementFits(hostParts, surface, acc.foot, acc.x, acc.z, boxes)) issues.push(`${acc.id} intersects host`);
    if (acc.floor && Math.abs((acc.y + acc.foot.y0) - 0) > 0.01) issues.push(`${acc.id} chair not on floor`);
    const moved = acc.parts.map((part) => ({
      ...part,
      p: [(part.p?.[0] || 0) + acc.x, (part.p?.[1] || 0) + acc.y, (part.p?.[2] || 0) + acc.z],
    }));
    for (const part of moved) {
      const box = partObb(part);
      for (const other of boxes) {
        if (box && obbOverlap(box, partObb(other), 0.002)) issues.push(`${acc.id} intersects accessory`);
      }
    }
    boxes.push(...moved);
  }
  return { count: plan.placed.length, issues: [...new Set(issues)], surfaces: surfaces.length, template: plan.template, ids: plan.ids };
}

export function resolvePlacement(hosts, others, type, x, z, detail = "high") {
  const snapped = snapOntoHost(hosts, type, x, z, detail);
  if (snapped?.ok) return snapped;
  const probe = others.probeParts || [];
  for (const other of others.parts || []) {
    if (partsCollide(probe, other, 0.002)) return { ok: false, x, z, y: 0 };
  }
  return { ok: true, x, z, y: 0 };
}

export function snapOntoHost(hosts, type, x, z, detail = "high") {
  const pick = PACK.get(type);
  if (!pick) return null;
  const parts = detail === "low" ? pick.low.parts : pick.high.parts;
  const foot = footprintOf(parts);
  if (!foot) return null;
  foot.parts = parts;
  let best = null;
  for (const host of hosts) {
    const hostParts = host.localParts || [];
    const local = worldToLocal([host.x, 0, host.z], host.yaw || 0, x, 0, z);
    const lx = local[0];
    const lz = local[1];
    const surfaces = supportSurfaces(hostParts);
    const spots = [{ lx, lz }];
    for (let ix = -3; ix <= 3; ix++) {
      for (let iz = -3; iz <= 3; iz++) {
        if (!ix && !iz) continue;
        spots.push({ lx: lx + ix * 0.04, lz: lz + iz * 0.04 });
      }
    }
    spots.sort((a, b) => Math.hypot(a.lx - lx, a.lz - lz) - Math.hypot(b.lx - lx, b.lz - lz));
    for (const surface of surfaces) {
      for (const spot of spots) {
        if (!placementFits(hostParts, surface, foot, spot.lx, spot.lz, host.blockers || [])) continue;
        const world = localToWorld([host.x, 0, host.z], host.yaw || 0, spot.lx, -spot.lz, 0);
        const y = (host.baseY || 0) + surface.y - foot.y0 - SINK;
        const dist = Math.hypot(spot.lx - lx, spot.lz - lz);
        if (!best || dist < best.dist - 1e-6 || (Math.abs(dist - best.dist) < 1e-6 && y > best.y)) {
          best = { host, x: world[0], z: world[2], y, ok: true, dist };
        }
        break;
      }
    }
  }
  return best || { ok: false, x, z, y: 0 };
}

export { yawPoint, SINK };
