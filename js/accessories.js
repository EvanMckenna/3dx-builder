/**
 * Lived-in accessories. Deterministic from item.seed + item.livedIn.
 * Parts are at least 2 cm and overlap their host surface.
 */
import { mulberry32 } from "./geom.js";
import { MAT } from "./materials.js";

const CREAM = [0.93, 0.89, 0.83];
const SAND = [0.86, 0.8, 0.73];
const SAGE = [0.62, 0.72, 0.66];
const CLAY = [0.8, 0.6, 0.55];
const OAT = [0.9, 0.86, 0.8];
const WALNUT = [0.64, 0.55, 0.48];
const BRASS = [0.86, 0.74, 0.52];
const MARBLE = [0.96, 0.95, 0.93];
const LEAF = [0.42, 0.58, 0.4];
const LEAF_HI = [0.52, 0.66, 0.46];
const BLOSSOM = [0.97, 0.95, 0.93];
const WAX = [0.94, 0.9, 0.82];
const FLAME = [1, 0.78, 0.4];
const GLASS = [0.9, 0.94, 0.95];
const PAGES = [0.92, 0.9, 0.86];

const PALETTES = {
  warm: [CREAM, SAND, CLAY, OAT, [0.78, 0.7, 0.62]],
  sage: [SAGE, CREAM, OAT, [0.7, 0.76, 0.72], SAND],
  linen: [CREAM, OAT, SAND, [0.88, 0.84, 0.78]],
};

function pick(rand, list) {
  return list[Math.floor(rand() * list.length) % list.length];
}

function book(h, x, y, z, w, d, t, cover, yaw = 0) {
  h.boxCh(x, y, z, w, d, Math.max(0.022, t), cover, MAT.plaster, yaw);
  h.box(x, y + 0.004, z, w - 0.02, d - 0.016, Math.max(0.02, t - 0.006), PAGES, MAT.plaster, yaw);
}

function candle(h, x, y, z, dia = 0.07, height = 0.1) {
  h.cyl(x, y, z, Math.max(0.04, dia), height, WAX, MAT.plaster);
  h.sphere(x, y + height - 0.004, z, 0.022, 0.022, 0.03, FLAME, MAT.glow);
}

function bowl(h, x, y, z, dia = 0.22) {
  h.sphere(x, y, z, dia, dia, 0.07, [0.55, 0.5, 0.46], MAT.metalAlt);
  h.cyl(x, y + 0.04, z, dia * 0.62, 0.022, [0.42, 0.38, 0.36], MAT.metalAlt);
}

function vaseStems(h, x, y, z, scale = 1) {
  const vh = 0.22 * scale;
  h.cyl(x, y, z, 0.11 * scale, vh, [0.42, 0.4, 0.4], MAT.glass);
  // Fuller stems: 2 cm thick, rooted inside the vase, with blossom clusters.
  const stems = [
    [-0.03, 0.02, 0.34],
    [0.025, -0.015, 0.4],
    [0.0, 0.03, 0.3],
    [-0.02, -0.025, 0.36],
    [0.03, 0.01, 0.28],
  ];
  for (const [dx, dz, len] of stems) {
    const L = len * scale;
    h.box(x + dx * scale, y + vh - 0.06, z + dz * scale, 0.024, 0.024, L, WALNUT, MAT.walnut);
    h.sphere(x + dx * scale, y + vh + L - 0.08, z + dz * scale, 0.09 * scale, 0.09 * scale, 0.07 * scale, BLOSSOM, MAT.plaster);
    h.sphere(x + dx * scale + 0.03, y + vh + L - 0.12, z + dz * scale, 0.06 * scale, 0.06 * scale, 0.05 * scale, BLOSSOM, MAT.plaster);
    h.sphere(x + dx * scale - 0.025, y + vh + L - 0.1, z + dz * scale + 0.02, 0.055 * scale, 0.055 * scale, 0.045 * scale, BLOSSOM, MAT.plaster);
  }
}

function plant(h, x, y, z, scale = 1) {
  h.cyl(x, y, z, 0.1 * scale, 0.08 * scale, [0.72, 0.68, 0.62], MAT.plaster);
  h.sphere(x, y + 0.05 * scale, z, 0.16 * scale, 0.16 * scale, 0.14 * scale, LEAF, MAT.fabric);
  h.sphere(x + 0.03, y + 0.1 * scale, z - 0.02, 0.12 * scale, 0.12 * scale, 0.1 * scale, LEAF_HI, MAT.fabric);
}

function cup(h, x, y, z) {
  h.cyl(x, y, z, 0.07, 0.07, CREAM, MAT.plaster);
  h.cyl(x, y + 0.05, z, 0.055, 0.022, [0.45, 0.32, 0.24], MAT.plaster);
}

function tray(h, x, y, z, dia = 0.36) {
  h.cyl(x, y, z, dia, 0.022, BRASS, MAT.copper);
}

function wineGlass(h, x, y, z) {
  h.cyl(x, y, z, 0.06, 0.02, GLASS, MAT.glass);
  h.cyl(x, y + 0.018, z, 0.02, 0.08, GLASS, MAT.glass);
  h.sphere(x, y + 0.09, z, 0.055, 0.055, 0.07, GLASS, MAT.glass);
}

const POOLS = {
  table: ["books", "stack", "tray", "candle", "bowl", "vase", "plant", "cup"],
  seat: ["scatter", "lumbar", "throw", "blanket"],
  bed: ["scatter", "lumbar", "throw", "blanket", "pillow", "runner"],
  shelf: ["books", "vase", "ceramic", "print", "plant", "lamp"],
  dining: ["runner", "setting", "candle", "centre"],
  kitchen: ["board", "fruit", "stems", "cookbooks", "cup"],
};

export function poolFor(type) {
  if (["coffee", "marble", "sidetable"].includes(type)) return "table";
  if (["lsofa", "linensofa", "sofa", "armchair", "atriumsofa", "bench", "curvedsofa"].includes(type)) return "seat";
  if (type === "bed") return "bed";
  if (["bookshelf", "cabinet", "tvwall", "sideboard", "kitchenrun"].includes(type)) return "shelf";
  if (type === "dining") return "dining";
  if (type === "island") return "kitchen";
  return null;
}

function surfaceOf(item, fp) {
  const type = item.type;
  if (type === "coffee" || type === "marble") return { y: 0.37, w: (item.width || 1.4) * 0.72, d: 0.52, soft: false };
  if (type === "sidetable") return { y: 0.488, w: 0.28, d: 0.28, soft: false };
  if (type === "dining") return { y: 0.75, w: (item.width || 2.2) * 0.7, d: 0.55, soft: false };
  if (type === "island") return { y: 0.92, w: (item.width || 2.8) * 0.7, d: 0.7, soft: false };
  if (type === "sideboard") return { y: 0.74, w: (item.width || 2.2) * 0.7, d: 0.28, soft: false };
  if (["lsofa", "linensofa", "sofa", "atriumsofa"].includes(type)) {
    return { y: 0.4, w: (item.width || fp.w) * 0.62, d: 0.42, soft: true };
  }
  if (type === "curvedsofa") return { y: 0.36, w: 0.7, d: 0.36, soft: true };
  if (type === "armchair") return { y: 0.42, w: 0.42, d: 0.36, soft: true };
  if (type === "bed") return { y: 0.58, w: (item.width || 1.93) * 0.7, d: 0.7, soft: true };
  if (type === "bench") return { y: 0.44, w: (item.width || 1.4) * 0.6, d: 0.28, soft: true };
  if (type === "bookshelf") {
    const H = item.height || 2.1;
    const shelves = [1, 2, 3].map((s) => 0.08 + ((H - 0.16) * s) / 4.2 + 0.024);
    return { y: shelves[0], w: (item.width || fp.w) * 0.55, d: 0.16, soft: false, shelves };
  }
  if (type === "cabinet") return { y: 0.624, w: (item.width || fp.w) * 0.55, d: 0.16, soft: false, shelves: [0.624, 1.074, 1.524, 1.974] };
  if (type === "tvwall") return { y: 0.724, w: Math.min(0.4, (item.width || 4) * 0.12), d: 0.16, soft: false, shelves: [0.724, 1.274, 1.824], sides: true };
  if (type === "kitchenrun") return { y: 0.93, w: 0.4, d: 0.2, soft: false, shelves: [0.93, 1.424, 1.924] };
  return { y: 0.4, w: 0.6, d: 0.4, soft: false };
}

function occupy(slots, x, z, r) {
  for (const s of slots) {
    if (Math.hypot(s.x - x, s.z - z) < s.r + r + 0.02) return false;
  }
  slots.push({ x, z, r });
  return true;
}

function placeKind(h, kind, x, y, z, rand, pal, scale) {
  const col = pick(rand, pal);
  if (kind === "books") book(h, x, y, z, 0.24, 0.17, 0.03, col, rand() * 12 - 6);
  else if (kind === "stack") {
    book(h, x, y, z, 0.24, 0.17, 0.032, col, 4);
    book(h, x + 0.01, y + 0.032, z, 0.22, 0.16, 0.028, pick(rand, pal), -3);
    book(h, x - 0.005, y + 0.06, z, 0.2, 0.15, 0.026, pick(rand, pal), 2);
  } else if (kind === "tray") {
    tray(h, x, y, z, 0.4);
    candle(h, x - 0.08, y + 0.022, z + 0.06, 0.07, 0.1);
  } else if (kind === "candle") candle(h, x, y, z, 0.075, 0.11);
  else if (kind === "bowl") bowl(h, x, y, z, 0.24);
  else if (kind === "vase" || kind === "stems") vaseStems(h, x, y, z, 1.15);
  else if (kind === "plant") plant(h, x, y, z, scale);
  else if (kind === "cup") cup(h, x, y, z);
  else if (kind === "scatter") {
    h.tilted("Sofa2", [x, y + 0.12, z], 0.36 * scale, 0.14, 0.32 * scale, col, MAT.fabric, 286, rand() * 30 - 15, 0);
  } else if (kind === "lumbar") {
    h.soft(x, y - 0.02, z, 0.42 * scale, 0.14, 0.22, col, MAT.throw, rand() * 12 - 6);
  } else if (kind === "throw" || kind === "blanket") {
    h.soft(x, y - 0.015, z, 0.46 * scale, 0.32 * scale, 0.03, col, MAT.throw, rand() * 10 - 5);
  } else if (kind === "pillow") {
    h.sofa2(x, y - 0.02, z, 0.4, 0.22, 0.28, col, MAT.fabric);
  } else if (kind === "runner") {
    h.soft(x, y - 0.01, z, 0.7 * scale, 0.28, 0.028, col, MAT.throw);
  } else if (kind === "ceramic") {
    h.cyl(x, y, z, 0.1, 0.16, col, MAT.plaster);
  } else if (kind === "print") {
    h.boxCh(x, y, z, 0.18, 0.03, 0.24, CREAM, MAT.plaster);
    h.box(x, y + 0.03, z + 0.004, 0.14, 0.02, 0.18, col, MAT.fabric);
  } else if (kind === "lamp") {
    h.cyl(x, y, z, 0.1, 0.04, BRASS, MAT.copper);
    h.cyl(x, y + 0.04, z, 0.16, 0.14, CREAM, MAT.fabric);
    h.light("LightP", x, y + 0.12, z, 0.16, [0.2789, 0.1973, 0.0749]);
  } else if (kind === "runner" || kind === "dining-runner") {
    h.box(x, y, z, 0.36, 0.9 * scale, 0.022, CREAM, MAT.fabric);
  } else if (kind === "setting") {
    h.cyl(x, y, z, 0.22, 0.02, MARBLE, MAT.plaster);
    wineGlass(h, x + 0.08, y + 0.02, z + 0.1);
  } else if (kind === "centre") {
    bowl(h, x, y, z, 0.26);
    h.sphere(x, y + 0.04, z, 0.07, 0.07, 0.06, [0.78, 0.72, 0.42], MAT.plaster);
  } else if (kind === "board") {
    h.boxCh(x, y, z, 0.32, 0.2, 0.024, WALNUT, MAT.walnut, 6);
    h.sphere(x, y + 0.02, z, 0.1, 0.06, 0.05, [0.86, 0.74, 0.52], MAT.plaster);
  } else if (kind === "fruit") {
    bowl(h, x, y, z, 0.22);
    h.sphere(x - 0.03, y + 0.04, z, 0.06, 0.06, 0.055, [0.82, 0.42, 0.32], MAT.plaster);
    h.sphere(x + 0.04, y + 0.04, z + 0.02, 0.055, 0.055, 0.05, [0.86, 0.7, 0.32], MAT.plaster);
  } else if (kind === "cookbooks") {
    book(h, x, y, z, 0.24, 0.18, 0.028, col, 8);
    book(h, x, y + 0.028, z, 0.22, 0.17, 0.024, pick(rand, pal), -4);
  }
}

/**
 * Add lived-in accessories for levels 1..livedIn.
 * Returns the number of accessory objects added.
 */
export function addLivedIn(h, item, fp) {
  const level = Math.max(0, Math.min(5, item.livedIn ?? 0));
  if (level <= 0) return 0;
  const poolName = poolFor(item.type);
  if (!poolName) return 0;
  const pool = POOLS[poolName];
  const seed = (item.seed ?? 1) >>> 0;
  const rand = mulberry32(seed + level * 97);
  const pal = PALETTES[item.palette || (poolName === "seat" || poolName === "bed" ? "linen" : "warm")];
  const surf = surfaceOf(item, fp);
  const slots = [];
  const start = h.objs.length;
  const scale = Math.max(0.75, Math.min(1.25, (item.width || fp.w || 1.2) / 1.6));

  // Dining and kitchen have structured layouts at higher levels, plus random extras.
  if (poolName === "dining" && level >= 1) {
    placeKind(h, "runner", 0, surf.y, 0, rand, pal, scale);
  }
  if (poolName === "dining" && level >= 2) {
    const n = Math.max(2, Math.round((item.width || 2.2) / 0.7));
    for (let i = 0; i < n; i++) {
      const z = -((n - 1) * 0.42) / 2 + i * 0.42;
      placeKind(h, "setting", -0.28, surf.y, z, rand, pal, 1);
      placeKind(h, "setting", 0.28, surf.y, z, rand, pal, 1);
    }
  }

  if (poolName === "table") {
    const top = surf.y;
    const plan = [
      ["stack", -0.38, 0.08],
      ["books", -0.34, -0.16],
      ["tray", 0.28, 0.04],
      ["candle", 0.16, 0.12],
      ["vase", -0.02, -0.22],
      ["bowl", -0.08, 0.16],
      ["cup", 0.08, -0.18],
      ["plant", 0.42, 0.16],
      ["candle", -0.12, -0.2],
      ["books", 0.02, 0.2],
    ];
    const n = Math.min(plan.length, level * 2);
    for (let i = 0; i < n; i++) {
      const [kind, x, z] = plan[i];
      placeKind(h, kind, x, top, z, rand, pal, 1);
    }
  }

  const count = poolName === "table" || poolName === "dining" ? 0 : level * 2;
  for (let i = 0; i < count; i++) {
    const kind = pool[(Math.floor(rand() * pool.length) + i) % pool.length];
    let placed = false;
    for (let attempt = 0; attempt < 12 && !placed; attempt++) {
      const x = (rand() - 0.5) * surf.w;
      const z = (rand() - 0.5) * surf.d;
      const r = 0.12 * scale;
      if (!occupy(slots, x, z, r)) continue;
      const sink = surf.soft ? 0.012 + rand() * 0.016 : 0.002;
      const shelfY = Array.isArray(surf.shelves) ? surf.shelves[i % surf.shelves.length] : null;
      const y = shelfY != null ? shelfY - 0.002 : surf.y - sink;
      const px = surf.sides ? ((i % 2 === 0 ? -1 : 1) * ((item.width || 4) / 2 - 0.28)) : x;
      placeKind(h, kind, px, y, z, rand, pal, scale);
      placed = true;
    }
  }

  if (poolName === "dining" && level >= 4) placeKind(h, "candle", 0, surf.y + 0.01, 0.42, rand, pal, 1);
  if (poolName === "dining" && level >= 5) placeKind(h, "centre", 0, surf.y + 0.01, 0, rand, pal, 1);
  if (poolName === "kitchen" && level >= 3) placeKind(h, "cup", 0.4, surf.y, 0.2, rand, pal, 1);

  for (let i = start; i < h.objs.length; i++) {
    h.objs[i]._acc = true;
    h.objs[i]._level = level;
    h.objs[i]._drop = i - start;
  }
  return h.objs.length - start;
}
