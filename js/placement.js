import { PACK_ITEMS } from "./pack_data.js";
import { localToWorld, worldToLocal } from "./transform.js";

const PACK = new Map(PACK_ITEMS.map((item) => [item.id, item]));
const SINK = 0.0015;
const MARGIN = 0.018;
const MIN_AREA = 0.035;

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
  const boxes = accessoryBoxes(foot.parts, x, y, z);
  for (const box of boxes) {
    for (const part of hostParts) {
      const host = localBox(part);
      if (!host) continue;
      const support = (Math.abs(host.y1 - surface.y) < 0.006 || thinCover(host, surface)) && overlapsXZ(host, surface, -0.002);
      if (support && box.y0 >= host.y1 - 0.006) continue;
      if (boxesOverlap(box, host, 0.001)) return false;
    }
    for (const other of placed) {
      if (boxesOverlap(box, other, 0.003)) return false;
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
  if (["bookshelves", "media_units", "bookshelf"].includes(family) || item.type === "bookshelf") return "shelf";
  if (["beds", "bed", "row10_bedding"].includes(family) || item.type === "bed") return "bed";
  if (["sofas", "armchairs", "ottomans", "lsofa", "armchair", "sofa", "linensofa"].includes(family) || ["lsofa", "armchair", "sofa"].includes(item.type)) return "seat";
  if (["coffee_tables", "coffee", "marble"].includes(family) || ["coffee", "marble"].includes(item.type)) return "coffee";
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
  if (!surfaces.length) return { template: "none", ids: [], placed: [] };
  const seed = (item.seed ?? 1) >>> 0;
  const rand = rng(seed + 91);
  const template = TEMPLATES[seed % TEMPLATES.length];
  const pool = poolFor(item);
  const want = countFor(level, kind);
  const placedBoxes = [];
  const chosen = [];
  const used = new Set();
  let guard = 0;
  while (chosen.length < want && guard < 120) {
    guard++;
    const id = pool[Math.floor(rand() * pool.length)];
    if (!id || (used.has(id) && pool.length > want)) continue;
    const pick = PACK.get(id);
    if (!pick) continue;
    const raw = item.detail === "low" ? pick.low.parts : pick.high.parts;
    const parts = recolor(raw, rand);
    const foot = footprintOf(parts);
    if (!foot || foot.w < 0.02) continue;
    foot.parts = parts;
    const surface = pickSurface(surfaces, kind, template, chosen.length, rand);
    if (!surface) continue;
    let accepted = null;
    const candidates = [];
    const steps = 12;
    for (let ix = 0; ix < steps; ix++) {
      for (let iz = 0; iz < steps; iz++) {
        const u = (ix + 0.5) / steps;
        const v = (iz + 0.5) / steps;
        const cx = surface.round ? surface.cx + (u - 0.5) * surface.radius * 1.1 : surface.x0 + u * (surface.x1 - surface.x0);
        const cz = surface.round ? surface.cz + (v - 0.5) * surface.radius * 1.1 : surface.z0 + v * (surface.z1 - surface.z0);
        const bias = template === "left" ? u : template === "right" ? 1 - u : template === "sparse" ? Math.abs(u - 0.5) : Math.abs(u - ((chosen.length + 0.5) / Math.max(1, want)));
        candidates.push({ x: cx - (foot.x0 + foot.x1) / 2, z: cz - (foot.z0 + foot.z1) / 2, bias: bias + rand() * 0.08 });
      }
    }
    candidates.sort((a, b) => a.bias - b.bias);
    for (const slot of candidates) {
      if (!placementFits(hostParts, surface, foot, slot.x, slot.z, placedBoxes)) continue;
      accepted = {
        id,
        parts,
        foot,
        x: slot.x,
        z: slot.z,
        y: restHeight(hostParts, surface, foot, slot.x, slot.z) - foot.y0 - SINK,
        surface: surface.id,
        surfaceY: restHeight(hostParts, surface, foot, slot.x, slot.z),
        stack: false,
      };
      break;
    }
    if (!accepted) continue;
    used.add(id);
    chosen.push(accepted);
    placedBoxes.push(...accessoryBoxes(accepted.parts, accepted.x, accepted.y, accepted.z));
    const trayLike = /tray|style_1|style_3|style_5|style_8|style_10|style_12/.test(id) && accepted.foot.w * accepted.foot.d >= 0.035 && accepted.foot.h <= 0.14;
    if (template === "tray" && trayLike && chosen.length < want) {
      surfaces.push({
        x0: accepted.x + accepted.foot.x0 + 0.01,
        x1: accepted.x + accepted.foot.x1 - 0.01,
        z0: accepted.z + accepted.foot.z0 + 0.01,
        z1: accepted.z + accepted.foot.z1 - 0.01,
        y: accepted.y + accepted.foot.y1,
        clearance: 0.4,
        id: 1000 + chosen.length,
        stackOf: id,
      });
    }
  }
  return { template, ids: chosen.map((entry) => entry.id), placed: chosen };
}

export function stylingSignature(item, hostParts, level) {
  const plan = planLivedIn(item, hostParts, level);
  return `${plan.template}|${plan.ids.join(",")}`;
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
    const surface = stack
      ? null
      : surfaces.find((entry) => entry.id === acc.surface);
    const supportY = acc.surfaceY ?? surface?.y;
    if (!stack) {
      if (!surface || !insideSurface(surface, acc.foot, acc.x, acc.z)) issues.push(`${acc.id} off surface`);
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
    for (const box of accBoxes) {
      for (const other of boxes) {
        if (boxesOverlap(box, other, 0.003)) issues.push(`${acc.id} intersects accessory`);
      }
    }
    boxes.push(...accBoxes);
  }
  return { count: plan.placed.length, issues: [...new Set(issues)], surfaces: surfaces.length, template: plan.template, ids: plan.ids };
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
    for (const surface of supportSurfaces(hostParts)) {
      if (!placementFits(hostParts, surface, foot, lx, lz, [])) continue;
      const y = (host.baseY || 0) + surface.y - foot.y0 - SINK;
      if (!best || y > best.y) best = { host, x, z, y, ok: true };
    }
  }
  return best || { ok: false, x, z, y: 0 };
}

export { yawPoint, SINK };
