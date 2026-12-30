/**
 * Hero catalogue generators. Geometry follows the hero pack, with parts
 * thickened to 2 cm and contacts overlapped so the gap checker passes.
 */
import { MAT } from "./materials.js";
import { clamp } from "./transform.js";
import { Hero, LIGHT_WARM, LIGHT_AMBER, LIGHT_ACCENT, DOWN_ROT } from "./hero_place.js";
import { addLivedIn } from "./accessories.js";

const MAUVE = [0.77, 0.66, 0.68];
const MAUVE_HI = [0.8, 0.7, 0.72];
const MAUVE_LO = [0.73, 0.62, 0.64];
const LINEN = [0.9, 0.87, 0.82];
const LINEN_HI = [0.94, 0.91, 0.86];
const BOUCLE = [0.86, 0.82, 0.76];
const LEATHER = [0.42, 0.4, 0.4];
const LEATHER_HI = [0.5, 0.48, 0.47];
const WALNUT = [0.64, 0.55, 0.48];
const BRASS = [0.86, 0.74, 0.52];
const MARBLE = [0.96, 0.95, 0.93];
const GREEN = [0.78, 0.9, 0.84];
const WHITE = [0.96, 0.95, 0.93];
const TAUPE = [0.7, 0.66, 0.62];
const GLASS = [0.9, 0.95, 0.97];
const LED = [1, 0.92, 0.78];
const SAGE = [0.62, 0.72, 0.66];
const CREAM = [0.93, 0.89, 0.83];

export const HERO_TYPES = new Set([
  "lsofa", "linensofa", "armchair", "atriumsofa", "curvedsofa",
  "coffee", "marble", "sidetable",
  "tvwall", "island", "kitchenrun", "stool", "dining", "sideboard",
  "bed", "nightstand", "bench", "panelwall",
  "bookshelf", "cabinet",
  "arclamp", "globelamp", "tablelamp", "sconce", "pendant",
  "olive", "fiddle", "art", "mirror", "rug", "jutrug",
  "mezzanine", "stair", "cove", "featurewall", "partition", "firewall",
  "steps", "tray",
]);

export function heroDefaults(type) {
  const map = {
    lsofa: { width: 3.08, depth: 1.7, chaise: "right", palette: "warm" },
    linensofa: { width: 2.24, depth: 1.9, palette: "linen" },
    armchair: { width: 0.92, depth: 0.88, palette: "linen" },
    atriumsofa: { width: 3.6, depth: 1.28, palette: "linen" },
    curvedsofa: { width: 3.2, depth: 1.6, radius: 2.4, arc: 90 },
    coffee: { width: 1.4, depth: 0.82 },
    marble: { width: 1.4, depth: 0.82 },
    sidetable: { width: 0.48, depth: 0.48 },
    tvwall: { width: 4.0, depth: 0.5, height: 2.7 },
    island: { width: 2.8, depth: 1.12, height: 0.92 },
    kitchenrun: { width: 3.6, depth: 0.62, height: 2.45 },
    stool: { width: 0.44, depth: 0.42 },
    dining: { width: 2.2, depth: 1.05 },
    sideboard: { width: 2.2, depth: 0.46, height: 0.74 },
    bed: { width: 1.93, depth: 2.03, height: 1.5 },
    nightstand: { width: 0.55, depth: 0.42, height: 0.5 },
    bench: { width: 1.4, depth: 0.46, height: 0.46 },
    panelwall: { width: 3.8, depth: 0.08, height: 2.7 },
    bookshelf: { width: 1.24, depth: 0.34, height: 2.1 },
    cabinet: { width: 1.32, depth: 0.46, height: 2.36 },
    arclamp: { width: 1.1, depth: 0.5 },
    globelamp: { width: 0.44, depth: 0.44 },
    tablelamp: { width: 0.38, depth: 0.38 },
    sconce: { width: 0.16, depth: 0.22 },
    pendant: { width: 0.62, depth: 0.62 },
    olive: { width: 1.3, depth: 1.3 },
    fiddle: { width: 0.7, depth: 0.7 },
    art: { width: 0.7, depth: 0.06, height: 0.9 },
    mirror: { width: 0.7, depth: 0.06, height: 1.4 },
    rug: { width: 2.4, depth: 1.7 },
    jutrug: { width: 2.2, depth: 1.6 },
    mezzanine: { width: 5.2, depth: 3.2, radius: 1.25, height: 2.75 },
    stair: { width: 1.42, depth: 3.4, height: 2.75, run: 0.3 },
    cove: { width: 4.4, depth: 3.6, height: 2.8 },
    featurewall: { width: 2.4, depth: 0.1, height: 2.5, material: "MarbleGreen" },
    partition: { width: 1.4, depth: 0.08, height: 2.75 },
    firewall: { width: 3.4, depth: 0.55, height: 2.5 },
    steps: { width: 4.2, depth: 2.8, steps: 3 },
    tray: { width: 4.4, depth: 3.6 },
  };
  return map[type] || {};
}

export function heroFootprint(item) {
  const d = heroDefaults(item.type);
  if (!HERO_TYPES.has(item.type) && item.type !== "sofa") return null;
  const w = item.width || d.width || 1;
  const depth = item.depth || d.depth || 1;
  if (item.type === "lsofa") return { w, d: depth };
  if (item.type === "dining") return { w: depth + 1.3, d: w + 1.3 };
  if (item.type === "stair") return { w: item.width || 1.42, d: item.depth || 3.4 };
  if (item.type === "mezzanine") return { w, d: depth };
  if (item.type === "cove" || item.type === "tray") return { w, d: depth };
  return { w, d: depth };
}

function highOf(item) {
  return item.detail !== "low";
}

function finish(h, item) {
  const fp = heroFootprint(item) || { w: 1, d: 1 };
  addLivedIn(h, item, fp);
  return h.objs;
}

/* ---------------- sofas ---------------- */

function channelSofa(item, leather) {
  const h = new Hero(item);
  const width = clamp(item.width || (leather ? 3.6 : 3.08), leather ? 2.4 : 2.2, leather ? 5.2 : 4.8);
  const flip = item.chaise === "left" ? -1 : 1;
  const high = highOf(item);
  const pitch = 0.28;
  const ch = 0.306;
  const body = leather ? [0.72, 0.68, 0.64] : MAUVE;
  const hi = leather ? [0.78, 0.74, 0.7] : MAUVE_HI;
  const lo = leather ? [0.66, 0.62, 0.58] : MAUVE_LO;
  const seam = leather ? [0.58, 0.54, 0.5] : [0.54, 0.44, 0.46];
  const mat = leather ? MAT.leather : MAT.fabric;
  const chaise = !leather;
  const n = Math.max(6, Math.round(width / pitch));
  const used = (n - 1) * pitch;
  const xs = [];
  for (let i = 0; i < n; i++) xs.push(-used / 2 + i * pitch);
  const zOff = chaise ? -0.72 : -0.42;
  const yBase = 0.045;
  const seatN = chaise ? Math.max(4, n - 5) : n - 2;
  const chaiseStart = seatN + 1;

  h.box(0, 0.01, 0.52 + zOff, used - 0.1, 0.82, 0.04, WALNUT, MAT.walnut);
  if (chaise) h.box(flip * (used / 2 - pitch * 1.4), 0.01, 1.24 + zOff, pitch * 3.1, 0.54, 0.04, WALNUT, MAT.walnut);
  h.boxCh(0, yBase + 0.03, 0.16 + zOff, used + 0.2, 0.2, 0.58, seam, mat);
  h.boxCh(-used * 0.15, yBase + 0.03, 0.65 + zOff, used * 0.55, 0.66, 0.3, seam, mat);

  for (let i = 0; i < n; i++) {
    const cx = xs[i];
    h.soft(cx, yBase, 0.16 + zOff, ch, 0.33, 0.685, body, mat);
    if (high && i >= 1) h.tilted("BoxSoft1", [cx, 0.535, 0.28 + zOff], ch * 0.99, 0.175, 0.38, hi, mat, 280, 0, 0);
    if (high) h.soft(cx, yBase, 0.095 + zOff, ch * 0.99, 0.19, 0.31, lo, mat);
  }
  const armX = flip > 0 ? xs[0] : xs[n - 1];
  for (const cz of [0.41, 0.67, 0.93]) {
    if (high) {
      h.soft(armX, yBase, cz + zOff, ch, 0.288, 0.305, lo, mat);
      h.soft(armX, 0.325, cz + zOff, ch, 0.288, 0.315, body, mat);
    } else {
      h.soft(armX, yBase, cz + zOff, ch, 0.288, 0.595, body, mat);
    }
  }
  for (let i = 1; i <= seatN; i++) {
    const cx = xs[i];
    if (high) {
      h.soft(cx, yBase, 0.68 + zOff, ch, 0.81, 0.2, lo, mat);
      h.soft(cx, 0.22, 0.68 + zOff, ch, 0.81, 0.205, hi, mat);
      h.soft(cx, 0.375, 0.68 + zOff, ch * 0.94, 0.74, 0.062, hi, mat);
      h.soft(cx, 0.225, 1.03 + zOff, ch * 0.99, 0.13, 0.185, body, mat);
    } else {
      h.soft(cx, yBase, 0.68 + zOff, ch, 0.82, 0.388, hi, mat);
    }
  }
  if (chaise) {
    for (let i = chaiseStart; i < n; i++) {
      const cx = flip > 0 ? xs[i] : xs[n - 1 - i];
      if (high) {
        h.soft(cx, yBase, 0.62 + zOff, ch, 0.698, 0.2, lo, mat);
        h.soft(cx, 0.22, 0.62 + zOff, ch, 0.698, 0.205, hi, mat);
        h.soft(cx, yBase, 1.3 + zOff, ch, 0.698, 0.2, lo, mat);
        h.soft(cx, 0.22, 1.3 + zOff, ch, 0.698, 0.205, hi, mat);
        h.soft(cx, 0.225, 1.59 + zOff, ch * 0.99, 0.13, 0.185, body, mat);
      } else {
        h.soft(cx, yBase, 0.62 + zOff, ch, 0.698, 0.388, hi, mat);
        h.soft(cx, yBase, 1.3 + zOff, ch, 0.698, 0.388, hi, mat);
      }
    }
    const chaiseX = flip * (used / 2 - pitch * 1.5);
    h.trigger("sofa_ph", chaiseX, 0.06, 0.96 + zOff, flip > 0 ? 180 : 0);
  }
  h.trigger("sofa_ph", -flip * 0.2, 0.06, 0.68 + zOff, 270);
  return finish(h, item);
}

function linenSofa(item) {
  const h = new Hero(item);
  const w = clamp(item.width || 2.24, 1.6, 3.6);
  const high = highOf(item);
  const seats = Math.max(2, Math.round((w - 0.4) / 0.7));
  h.box(0, 0.02, 0.05, w - 0.08, 0.9, 0.08, WALNUT, MAT.walnut);
  h.boxCh(0, 0.1, 0.05, w, 0.96, 0.28, LINEN, MAT.fabric);
  h.boxCh(0, 0.36, -0.34, w - 0.28, 0.2, 0.42, LINEN, MAT.fabric);
  const seatW = (w - 0.42) / seats;
  for (let i = 0; i < seats; i++) {
    const x = -((seats - 1) * seatW) / 2 + i * seatW;
    h.soft(x, 0.36, 0.08, seatW - 0.02, 0.72, 0.16, LINEN_HI, MAT.fabric);
    h.soft(x, 0.5, -0.22, seatW - 0.04, 0.16, 0.36, LINEN_HI, MAT.fabric);
  }
  for (const side of [-1, 1]) {
    h.boxCh(side * (w / 2 - 0.11), 0.28, 0.04, 0.22, 0.9, 0.36, LINEN, MAT.fabric);
    h.soft(side * (w / 2 - 0.11), 0.6, 0.04, 0.24, 0.92, 0.12, LINEN_HI, MAT.fabric);
  }
  if (high) {
    h.box(-0.34, 0.02, 1.15, 0.84, 0.68, 0.28, LINEN, MAT.fabric);
    h.soft(-0.34, 0.28, 1.15, 0.86, 0.7, 0.14, LINEN_HI, MAT.fabric);
  }
  h.trigger("sofa_ph", 0, 0.06, 0.08, 270);
  return finish(h, item);
}

function armchair(item) {
  const h = new Hero(item);
  const high = highOf(item);
  h.cyl(0, 0, 0.02, 0.66, 0.06, WALNUT, MAT.walnut);
  h.soft(0, 0.06, 0.03, 0.7, 0.64, 0.18, BOUCLE, MAT.fabric);
  const n = high ? 16 : 9;
  for (let i = 0; i < n; i++) {
    const th = -110 + (220 * i) / (n - 1);
    const a = (th * Math.PI) / 180;
    const x = 0.4 * Math.sin(a);
    const z = 0.02 - 0.34 * Math.cos(a);
    h.soft(x, 0.08, z, 0.16, 0.16, 0.52, BOUCLE, MAT.fabric, -th);
  }
  h.soft(0, 0.24, 0.1, 0.66, 0.54, 0.16, LINEN_HI, MAT.fabric);
  h.sofa2(0, 0.38, 0.1, 0.6, 0.5, 0.1, LINEN_HI, MAT.fabric);
  h.trigger("chair_ph", 0, 0.06, 0.08, 270);
  return finish(h, item);
}

function curvedSofa(item) {
  const h = new Hero(item);
  const R = clamp(item.radius || 2.4, 1.6, 4.2);
  const arc = clamp(item.arc || 90, 50, 140);
  const n = Math.max(5, Math.round(arc / 12));
  const dphi = arc / n;
  for (let i = 0; i < n; i++) {
    const phi = -arc / 2 + (i + 0.5) * dphi;
    const a = (phi * Math.PI) / 180;
    const cx = R * Math.sin(a);
    const cz = R - R * Math.cos(a);
    const yaw = -phi;
    const seg = 2 * R * Math.sin((dphi * Math.PI) / 360) + 0.04;
    h.box(cx, 0.02, cz, seg, 0.86, 0.08, WALNUT, MAT.walnut, yaw);
    h.soft(cx, 0.1, cz, seg, 0.8, 0.28, LEATHER, MAT.leather, yaw);
    h.soft(cx - Math.sin(a) * 0.28, 0.28, cz + Math.cos(a) * 0.28, seg, 0.2, 0.4, LEATHER_HI, MAT.leather, yaw);
  }
  h.trigger("sofa_ph", 0, 0.06, 0.15, 270);
  return finish(h, item);
}

/* ---------------- tables ---------------- */

function coffeeTable(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 1.4, 0.9, 2.2);
  const D = clamp(item.depth || 0.82, 0.6, 1.2);
  const high = highOf(item);
  const slab = 0.12;
  const top = 0.37;
  const sb = top - slab;
  h.boxCh(0, sb, 0, W, D, slab, [0.97, 0.96, 0.94], MAT.marble);
  const bx0 = -W / 2 + 0.02;
  const bx1 = bx0 + W * 0.35;
  const bcx = (bx0 + bx1) / 2;
  const bw = bx1 - bx0;
  if (high) {
    h.boxCh(bcx, 0, 0, bw - 0.05, D - 0.2, 0.02, [0.62, 0.5, 0.32], MAT.copper);
    h.boxCh(bcx, 0.02, 0, bw, D - 0.12, sb - 0.03, BRASS, MAT.copper);
    h.box(bcx, sb - 0.012, 0, bw - 0.03, D - 0.15, 0.02, [0.62, 0.5, 0.32], MAT.copper);
  } else {
    h.boxCh(bcx, 0, 0, bw, D - 0.12, sb, BRASS, MAT.copper);
  }
  h.box(W * 0.16, 0, 0, W * 0.58, D - 0.16, 0.04, [0.42, 0.4, 0.38], MAT.metalAlt);
  h.boxCh(W / 2 - 0.08, 0.03, 0, 0.05, D - 0.16, sb - 0.03, [0.42, 0.4, 0.38], MAT.metalAlt);
  return finish(h, item);
}

function sideTable(item) {
  const h = new Hero(item);
  const high = highOf(item);
  if (high) {
    h.cyl(0, 0, 0, 0.34, 0.02, [0.62, 0.5, 0.32], MAT.copper);
    h.cyl(0, 0.02, 0, 0.38, 0.42, BRASS, MAT.copper);
  } else {
    h.cyl(0, 0, 0, 0.38, 0.46, BRASS, MAT.copper);
  }
  h.cyl(0, 0.44, 0, 0.48, 0.04, MARBLE, MAT.marble);
  return finish(h, item);
}

/* ---------------- storage / walls ---------------- */

function bookshelf(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 1.24, 0.8, 3.6);
  const H = clamp(item.height || 2.1, 1.2, 2.6);
  const D = 0.34;
  const bays = Math.max(1, Math.round(W / 0.7));
  const bay = W / bays;
  h.box(0, 0, 0, W, D, 0.08, WHITE, MAT.plaster);
  h.box(-W / 2 + 0.02, 0.08, 0, 0.04, D, H - 0.12, WHITE, MAT.plaster);
  h.box(W / 2 - 0.02, 0.08, 0, 0.04, D, H - 0.12, WHITE, MAT.plaster);
  h.box(0, 0.08, -D / 2 + 0.015, W - 0.04, 0.03, H - 0.12, WHITE, MAT.plaster);
  h.box(0, H - 0.04, 0, W + 0.04, D + 0.02, 0.04, WHITE, MAT.plaster);
  for (let b = 1; b < bays; b++) h.box(-W / 2 + bay * b, 0.08, 0, 0.03, D - 0.02, H - 0.14, WHITE, MAT.plaster);
  const shelves = 4;
  for (let s = 1; s <= shelves; s++) {
    const y = 0.08 + ((H - 0.16) * s) / (shelves + 0.2);
    h.box(0, y, 0.01, W - 0.06, D - 0.04, 0.024, [0.78, 0.7, 0.58], MAT.floorWoodAlt);
  }
  return finish(h, item);
}

function tvWall(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 4, 2.6, 6.4);
  const H = clamp(item.height || 2.7, 2.2, 3.2);
  const high = highOf(item);
  const bays = Math.max(1, Math.round((W - 2.2) / 0.7));
  h.box(0, 0, -0.16, W, 0.08, H, WHITE, MAT.plaster);
  h.box(0, 0, 0.02, 1.7, 0.36, 0.5, WHITE, MAT.plaster);
  h.box(0, 1.15, 0.04, 1.5, 0.06, 0.84, [0.2, 0.2, 0.22], MAT.metalAlt);
  h.box(0, 1.18, 0.08, 1.42, 0.03, 0.76, [0.16, 0.17, 0.2], MAT.mirror);
  h.box(0, 0.52, 0.06, 1.46, 0.22, 0.28, [0.18, 0.17, 0.16], MAT.metalAlt);
  h.box(0, 0.58, 0.1, 1.3, 0.08, 0.08, LED, MAT.glow);
  h.light("LightP", 0, 0.7, 0.14, 0.2, LIGHT_AMBER);
  const side = (W - 1.9) / 2;
  const slats = Math.max(3, Math.round(side / 0.08));
  for (const s of [-1, 1]) {
    const cx = s * (0.95 + side / 2);
    h.box(cx, 0, 0.02, side, 0.06, H, WALNUT, MAT.walnut);
    if (high) {
      for (let i = 0; i < slats; i++) {
        const x = s * (1.0 + i * (side / slats));
        h.box(x, 0, 0.045, 0.045, 0.06, H, WALNUT, MAT.walnut);
      }
    }
    const alcW = Math.min(0.62, side * 0.7);
    h.box(s * (W / 2 - alcW / 2 - 0.02), 0.2, 0.04, alcW, 0.28, H - 0.3, [0.78, 0.7, 0.58], MAT.floorWood);
    for (let k = 0; k < bays && k < 3; k++) {
      h.box(s * (W / 2 - alcW / 2 - 0.02), 0.7 + k * 0.55, 0.06, alcW - 0.04, 0.26, 0.024, [0.78, 0.7, 0.58], MAT.floorWoodAlt);
    }
    if (high) h.light("Light90", s * 1.4, 2.1, 0.12, 0.7, LIGHT_WARM, DOWN_ROT);
  }
  return finish(h, item);
}

function cabinet(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 1.32, 0.8, 3.4);
  const H = 2.3;
  const D = 0.46;
  const bays = Math.max(1, Math.round(W / 0.66));
  h.box(0, 0, 0, W, D, 0.1, WALNUT, MAT.walnutX);
  h.box(0, 0.1, -D / 2 + 0.02, W, 0.03, H - 0.16, WALNUT, MAT.walnut);
  h.box(-W / 2 + 0.02, 0.1, 0, 0.04, D, H - 0.14, WALNUT, MAT.walnut);
  h.box(W / 2 - 0.02, 0.1, 0, 0.04, D, H - 0.14, WALNUT, MAT.walnut);
  h.box(0, H - 0.04, 0, W + 0.02, D + 0.02, 0.04, WALNUT, MAT.walnutX);
  const dw = (W - 0.08) / bays;
  for (let b = 0; b < bays; b++) {
    const x = -W / 2 + 0.04 + dw * (b + 0.5);
    h.box(x, 0.16, D / 2 - 0.02, dw - 0.01, 0.03, H - 0.26, GLASS, MAT.glass);
  }
  for (const y of [0.6, 1.05, 1.5, 1.95]) h.box(0, y, 0, W - 0.05, D - 0.06, 0.024, WALNUT, MAT.walnutX);
  return finish(h, item);
}

/* ---------------- kitchen / dining ---------------- */

function island(item) {
  const h = new Hero(item);
  const L = clamp(item.width || 2.8, 1.6, 4.4);
  const D = clamp(item.depth || 1.12, 0.9, 1.4);
  const top = 0.92;
  const cabs = Math.max(2, Math.round(L / 0.7));
  h.box(0, 0, 0, L - 0.12, D - 0.28, 0.09, WALNUT, MAT.walnut);
  h.box(0, 0.09, -0.04, L - 0.1, D - 0.32, top - 0.17, WALNUT, MAT.walnut);
  const doorW = (L - 0.16) / cabs;
  for (let i = 0; i < cabs; i++) {
    const x = -L / 2 + 0.08 + doorW * (i + 0.5);
    h.box(x, 0.1, -D / 2 + 0.16, doorW - 0.02, 0.03, top - 0.22, WALNUT, MAT.walnut);
  }
  h.box(-L / 2 + 0.02, 0, 0, 0.04, D, top - 0.08, MARBLE, MAT.marble);
  h.box(L / 2 - 0.02, 0, 0, 0.04, D, top - 0.08, MARBLE, MAT.marble);
  h.box(0, top - 0.08, 0, L, D, 0.08, MARBLE, MAT.marble);
  h.cyl(-0.3, top, -0.1, 0.04, 0.28, BRASS, MAT.copper);
  const stools = Math.max(2, Math.round(L / 0.85));
  for (let i = 0; i < stools; i++) {
    const x = -((stools - 1) * 0.7) / 2 + i * 0.7;
    stoolAt(h, x, D / 2 + 0.28);
  }
  return finish(h, item);
}

function stoolAt(h, x, z) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) h.box(x + sx * 0.16, 0, z + sz * 0.14, 0.03, 0.03, 0.58, BRASS, MAT.copper);
  }
  h.soft(x, 0.58, z, 0.42, 0.38, 0.08, CREAM, MAT.fabric);
  h.soft(x, 0.66, z + 0.16, 0.36, 0.05, 0.18, LINEN, MAT.leather);
  h.trigger("chair_ph", x, 0.06, z, 90);
}

function kitchenRun(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 3.6, 2.1, 6);
  const H = 2.45;
  const D = 0.62;
  const mods = Math.max(3, Math.round(W / 0.7));
  const mw = W / mods;
  h.box(0, 0, 0, W, D, 0.09, WALNUT, MAT.walnut);
  h.box(0, 0.09, 0, W, D, H - 0.09, WHITE, MAT.plaster);
  for (let i = 0; i < mods; i++) {
    const x = -W / 2 + mw * (i + 0.5);
    const open = i === mods - 1;
    if (open) {
      h.box(x, 0.9, 0.02, mw - 0.04, D - 0.04, 0.03, WALNUT, MAT.walnut);
      h.box(x, 1.4, 0.02, mw - 0.04, D - 0.06, 0.024, WALNUT, MAT.walnut);
      h.box(x, 1.9, 0.02, mw - 0.04, D - 0.06, 0.024, WALNUT, MAT.walnut);
      h.light("LightP", x, 1.36, D / 2 - 0.08, 0.14, LIGHT_AMBER);
    } else {
      h.box(x, 0.1, D / 2 - 0.01, mw - 0.02, 0.03, H - 0.16, i === 1 ? [0.8, 0.79, 0.78] : WHITE, i === 1 ? MAT.metal : MAT.plaster);
    }
  }
  return finish(h, item);
}

function diningChair(h, x, z, yaw) {
  const high = true;
  for (const [lx, lz] of [[-0.18, 0.16], [0.18, 0.16], [-0.18, -0.15], [0.18, -0.15]]) {
    const wx = x + lx * Math.cos((yaw * Math.PI) / 180) + lz * Math.sin((yaw * Math.PI) / 180);
    const wz = z - lx * Math.sin((yaw * Math.PI) / 180) + lz * Math.cos((yaw * Math.PI) / 180);
    h.cyl(wx, 0, wz, 0.032, 0.42, WALNUT, MAT.walnut);
  }
  h.boxCh(x, 0.4, z, 0.46, 0.42, 0.04, WALNUT, MAT.walnut, yaw);
  h.soft(x, 0.44, z, 0.46, 0.42, 0.07, SAGE, MAT.fabric, yaw);
  const n = high ? 7 : 5;
  for (let i = 0; i < n; i++) {
    const th = -70 + (140 * i) / (n - 1);
    const a = (th * Math.PI) / 180;
    const lx = 0.22 * Math.sin(a);
    const lz = -0.16 - 0.08 * Math.cos(a);
    const wx = x + lx * Math.cos((yaw * Math.PI) / 180) + lz * Math.sin((yaw * Math.PI) / 180);
    const wz = z - lx * Math.sin((yaw * Math.PI) / 180) + lz * Math.cos((yaw * Math.PI) / 180);
    h.soft(wx, 0.48, wz, 0.12, 0.06, 0.36, SAGE, MAT.fabric, yaw - th);
  }
  // chair_ph yaw = facing + 180; chair faces local +Z after its own yaw, item yaw already applied by Hero.
  h.trigger("chair_ph", x, 0.06, z, (yaw + 180) % 360);
}

function dining(item) {
  const h = new Hero(item);
  const L = clamp(item.width || 2.2, 1.4, 3.6);
  const W = clamp(item.depth || 1.05, 0.9, 1.3);
  h.box(0, 0, 0, L - 0.5, 0.5, 0.04, WALNUT, MAT.walnut);
  h.cyl(0, 0.04, 0, 0.42, 0.58, WALNUT, MAT.walnut);
  h.boxCh(0, 0.62, 0, L, W, 0.06, [0.72, 0.58, 0.42], MAT.walnut);
  h.cyl(-L / 2 + 0.28, 0.62, 0, W * 0.92, 0.06, [0.72, 0.58, 0.42], MAT.walnut);
  h.cyl(L / 2 - 0.28, 0.62, 0, W * 0.92, 0.06, [0.72, 0.58, 0.42], MAT.walnut);
  const perSide = Math.max(1, Math.round(L / 0.75));
  for (let i = 0; i < perSide; i++) {
    const x = -((perSide - 1) * 0.62) / 2 + i * 0.62;
    diningChair(h, x, -W / 2 - 0.32, 0);
    diningChair(h, x, W / 2 + 0.32, 180);
  }
  diningChair(h, -L / 2 - 0.32, 0, 90);
  diningChair(h, L / 2 + 0.32, 0, 270);
  // pendant
  h.box(0, 2.4, 0, Math.min(1.4, L * 0.6), 0.12, 0.03, BRASS, MAT.copper);
  const globes = [-0.4, 0, 0.4];
  for (const z of globes) {
    h.cyl(0, 1.9, z, 0.02, 0.5, BRASS, MAT.copper);
    h.sphere(0, 1.72, z, 0.22, 0.22, 0.22, GLASS, MAT.glass);
    h.light("LightP", 0, 1.82, z, 0.22, LIGHT_AMBER);
  }
  h.light("Light90", 0, 1.95, 0, 0.85, LIGHT_WARM, DOWN_ROT);
  return finish(h, item);
}

function sideboard(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 2.2, 1.2, 3.4);
  const doors = Math.max(2, Math.round(W / 0.55));
  h.box(0, 0.08, 0, W - 0.08, 0.4, 0.08, WALNUT, MAT.walnut);
  h.box(0, 0.16, 0, W, 0.46, 0.6, WALNUT, MAT.walnut);
  const dw = W / doors;
  for (let i = 0; i < doors; i++) {
    const x = -W / 2 + dw * (i + 0.5);
    h.box(x, 0.2, 0.22, dw - 0.03, 0.024, 0.5, [0.58, 0.46, 0.36], MAT.walnut);
    h.box(x, 0.42, 0.24, 0.08, 0.02, 0.02, BRASS, MAT.copper);
  }
  h.light("LightP", -W * 0.28, 1.05, 0.05, 0.18, LIGHT_AMBER);
  h.cyl(-W * 0.28, 0.74, 0.02, 0.12, 0.16, CREAM, MAT.plaster);
  h.cyl(-W * 0.28, 0.9, 0.02, 0.22, 0.16, CREAM, MAT.fabric);
  return finish(h, item);
}

/* ---------------- bedroom ---------------- */

function bed(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 1.93, 1.2, 2.2);
  const D = clamp(item.depth || 2.03, 1.8, 2.3);
  const H = clamp(item.height || 1.5, 1.1, 1.8);
  const high = highOf(item);
  h.box(0, 0, 0, W - 0.3, D - 0.36, 0.06, WALNUT, MAT.walnut);
  h.boxCh(0, 0.06, 0, W, D, 0.26, LINEN, MAT.fabric);
  h.soft(0, 0.3, 0, W, D, 0.26, LINEN_HI, MAT.fabric);
  h.boxCh(0, 0.22, -D / 2 - 0.04, W + 0.36, 0.16, H - 0.22, LINEN, MAT.fabric);
  const n = high ? 10 : 6;
  const inner = W + 0.2;
  for (let i = 0; i < n; i++) {
    const x = -inner / 2 + (inner / n) * (i + 0.5);
    h.boxCh(x, 0.3, -D / 2 + 0.02, inner / n - 0.015, 0.1, H - 0.4, i % 2 ? LINEN : LINEN_HI, MAT.fabric);
  }
  h.soft(0, H - 0.04, -D / 2 - 0.02, W + 0.4, 0.2, 0.08, LINEN_HI, MAT.fabric);
  h.soft(-W * 0.22, 0.54, -D / 2 + 0.28, W * 0.4, 0.28, 0.16, CREAM, MAT.fabric);
  h.soft(W * 0.22, 0.54, -D / 2 + 0.28, W * 0.4, 0.28, 0.16, CREAM, MAT.fabric);
  h.soft(0, 0.54, 0.15, W + 0.08, D * 0.62, 0.1, LINEN, MAT.throw);
  h.trigger("bed_ph", 0, 0.06, 0.05, 180);
  return finish(h, item);
}

function nightstand(item) {
  const h = new Hero(item);
  h.box(0, 0.22, 0, 0.55, 0.4, 0.28, WALNUT, MAT.walnut);
  h.box(0, 0.34, 0.18, 0.46, 0.024, 0.1, [0.58, 0.46, 0.36], MAT.walnut);
  h.cyl(0.08, 0.5, 0, 0.12, 0.14, CREAM, MAT.plaster);
  h.cyl(0.08, 0.64, 0, 0.2, 0.14, CREAM, MAT.fabric);
  h.light("LightP", 0.08, 0.7, 0, 0.18, LIGHT_AMBER);
  return finish(h, item);
}

function bench(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 1.4, 0.9, 2.2);
  h.box(0, 0.08, 0, W - 0.1, 0.36, 0.06, WALNUT, MAT.walnut);
  h.soft(0, 0.14, 0, W, 0.44, 0.32, LINEN, MAT.fabric);
  h.trigger("sofa_ph", 0, 0.06, 0, 270);
  return finish(h, item);
}

function panelWall(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 3.8, 1.6, 6);
  const H = clamp(item.height || 2.7, 2, 3.4);
  const n = Math.max(4, Math.round(W / 0.28));
  h.box(0, 0, 0, W, 0.04, H, TAUPE, MAT.plaster);
  for (let i = 0; i < n; i++) {
    const x = -W / 2 + (W / n) * (i + 0.5);
    h.box(x, 0.04, 0.02, W / n - 0.02, 0.03, H - 0.08, i % 2 ? WHITE : TAUPE, MAT.plaster);
  }
  h.light("LightP", -W * 0.28, 1.6, 0.12, 0.16, LIGHT_AMBER);
  h.light("LightP", W * 0.28, 1.6, 0.12, 0.16, LIGHT_AMBER);
  return h.objs;
}

/* ---------------- lighting / decor ---------------- */

function arcLamp(item) {
  const h = new Hero(item);
  h.cyl(-0.4, 0, 0, 0.36, 0.04, MARBLE, MAT.marble);
  h.cyl(-0.4, 0.04, 0, 0.03, 1.55, BRASS, MAT.copper);
  const n = 36;
  h.sphere(-0.4, 1.54, 0, 0.1, 0.1, 0.1, BRASS, MAT.copper);
  for (let i = 0; i <= n; i++) {
    const t = Math.PI * (i / n);
    const x = -0.4 + 0.48 * (1 - Math.cos(t));
    const y = 1.58 + 0.4 * Math.sin(t);
    h.sphere(x, y - 0.05, 0, 0.1, 0.1, 0.1, BRASS, MAT.copper);
  }
  h.sphere(0.56, 1.48, 0, 0.08, 0.08, 0.12, BRASS, MAT.copper);
  h.sphere(0.56, 1.4, 0, 0.36, 0.36, 0.22, CREAM, MAT.plaster);
  h.sphere(0.56, 1.38, 0, 0.3, 0.3, 0.08, LED, MAT.glow);
  h.light("LightP", 0.56, 1.48, 0, 0.22, LIGHT_AMBER);
  return h.objs;
}

function globeLamp(item) {
  const h = new Hero(item);
  h.cyl(0, 0, 0, 0.28, 0.035, MARBLE, MAT.marble);
  h.cyl(0, 0.03, 0, 0.03, 1.02, BRASS, MAT.copper);
  h.sphere(0, 1.05, 0, 0.4, 0.4, 0.4, LED, MAT.glow);
  h.light("LightP", 0, 1.25, 0, 0.24, LIGHT_WARM);
  return h.objs;
}

function tableLamp(item) {
  const h = new Hero(item);
  h.cyl(0, 0, 0, 0.14, 0.03, CREAM, MAT.plaster);
  h.sphere(0, 0.03, 0, 0.2, 0.2, 0.22, CREAM, MAT.plaster);
  h.cyl(0, 0.24, 0, 0.03, 0.1, BRASS, MAT.copper);
  h.cyl(0, 0.34, 0, 0.28, 0.2, CREAM, MAT.fabric);
  h.light("LightP", 0, 0.44, 0, 0.18, LIGHT_AMBER);
  return h.objs;
}

function sconce(item) {
  const h = new Hero(item);
  h.boxCh(0, 0.1, -0.02, 0.1, 0.06, 0.22, BRASS, MAT.copper);
  h.box(0, 0.18, 0.04, 0.03, 0.16, 0.03, BRASS, MAT.copper);
  h.cyl(0, 0.16, 0.1, 0.12, 0.2, LED, MAT.glow);
  h.light("LightP", 0, 0.28, 0.12, 0.16, LIGHT_AMBER);
  return h.objs;
}

function pendant(item) {
  const h = new Hero(item);
  const drop = item.elev ? 0 : 0;
  h.cyl(0, 2.3, 0, 0.12, 0.03, WHITE, MAT.plaster);
  h.cyl(0, 1.95, 0, 0.022, 0.35, BRASS, MAT.copper);
  h.sphere(0, 1.7, 0, 0.46, 0.46, 0.28, WHITE, MAT.plaster);
  h.sphere(0, 1.68, 0, 0.4, 0.4, 0.1, LED, MAT.glow);
  h.light("LightP", 0, 1.78, 0, 0.22, LIGHT_WARM);
  return h.objs;
}

function olive(item) {
  const h = new Hero(item);
  const high = highOf(item);
  h.box(0, 0, 0, 0.52, 0.52, 0.08, TAUPE, MAT.plaster);
  h.box(0, 0.08, 0, 0.46, 0.46, 0.36, [0.78, 0.74, 0.68], MAT.plaster);
  h.box(0, 0.4, 0, 0.38, 0.38, 0.04, [0.4, 0.32, 0.26], MAT.plaster);
  // Full indoor tree, not a bonsai: trunk ~1.7 m plus a wide canopy.
  h.cyl(0, 0.42, 0, 0.08, 1.15, [0.5, 0.4, 0.32], MAT.walnut);
  h.cyl(0.02, 1.5, 0.01, 0.06, 0.45, [0.5, 0.4, 0.32], MAT.walnut);
  const limbs = high ? 8 : 5;
  for (let i = 0; i < limbs; i++) {
    const a = (i / limbs) * Math.PI * 2;
    const x = Math.cos(a) * 0.28;
    const z = Math.sin(a) * 0.28;
    h.box(x * 0.5, 1.55, z * 0.5, 0.04, 0.04, 0.42, [0.5, 0.4, 0.32], MAT.walnut, (a * 180) / Math.PI);
    h.sphere(x, 1.85, z, 0.42, 0.42, 0.28, i % 2 ? [0.42, 0.56, 0.38] : [0.5, 0.62, 0.42], MAT.fabric);
  }
  h.sphere(0, 2.05, 0, 0.5, 0.5, 0.32, [0.46, 0.6, 0.4], MAT.fabric);
  return h.objs;
}

function fiddle(item) {
  const h = new Hero(item);
  h.cyl(0, 0, 0, 0.28, 0.28, TAUPE, MAT.plaster);
  h.cyl(0, 0.26, 0, 0.04, 0.7, [0.45, 0.36, 0.28], MAT.walnut);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.1;
    h.sphere(Math.cos(a) * 0.12, 0.7 + i * 0.08, Math.sin(a) * 0.12, 0.22, 0.08, 0.16, [0.32, 0.5, 0.3], MAT.fabric);
  }
  return h.objs;
}

function art(item) {
  const h = new Hero(item);
  const W = item.width || 0.7;
  const H = item.height || 0.9;
  h.boxCh(0, 0.8, 0, W, 0.04, H, WALNUT, MAT.walnut);
  h.box(0, 0.84, 0.01, W - 0.08, 0.02, H - 0.08, CREAM, MAT.plaster);
  h.box(0.04, 0.95, 0.016, W * 0.4, 0.02, H * 0.35, SAGE, MAT.fabric);
  return h.objs;
}

function mirror(item) {
  const h = new Hero(item);
  h.boxCh(0, 0.2, 0, 0.7, 0.04, 1.2, BRASS, MAT.copper);
  h.box(0, 0.24, 0.01, 0.62, 0.02, 1.12, [0.85, 0.88, 0.9], MAT.mirror);
  h.cyl(0, 1.28, 0, 0.62, 0.04, BRASS, MAT.copper);
  return h.objs;
}

function rug(item, jute) {
  const h = new Hero(item);
  const W = clamp(item.width || 2.4, 1, 4.5);
  const D = clamp(item.depth || 1.7, 0.8, 3.5);
  h.box(0, 0.002, 0, W, D, 0.02, jute ? [0.78, 0.7, 0.55] : CREAM, MAT.fabric);
  h.box(0, 0.012, 0, W - 0.16, D - 0.16, 0.02, jute ? [0.72, 0.64, 0.5] : LINEN, MAT.throw);
  return h.objs;
}

/* ---------------- architecture ---------------- */

function mezzanine(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 5.2, 2.4, 9);
  const D = clamp(item.depth || 3.2, 1.8, 7);
  const y = clamp(item.height || 2.75, 2.2, 4.2);
  const R = clamp(item.radius || 1.25, 0.6, 2.4);
  const slab = 0.28;
  const rail = 1.0;
  const high = highOf(item);
  h.box(0, y, -D * 0.15, W, D * 0.7, slab, WHITE, MAT.plaster);
  h.box(-W * 0.22, y, D * 0.28, W * 0.5, D * 0.42, slab, WHITE, MAT.plaster);
  const n = high ? 8 : 5;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * (Math.PI / 2);
    const cx = W * 0.08 + R * Math.cos(a) * 0.15;
    const cz = D * 0.22 + R * Math.sin(a) * 0.15;
    const chord = (R * Math.PI) / (2 * n) + 0.06;
    const yaw = (-(a * 180) / Math.PI + 360) % 360;
    h.box(W * 0.12 + Math.cos(a) * R * 0.35, y, D * 0.18 + Math.sin(a) * R * 0.35, chord, R * 0.55, slab, WHITE, MAT.plaster, yaw);
    h.box(W * 0.12 + Math.cos(a) * (R * 0.35 + 0.08), y - 0.02, D * 0.18 + Math.sin(a) * (R * 0.35 + 0.08), chord, 0.04, 0.024, LED, MAT.glow, yaw);
    h.box(W * 0.12 + Math.cos(a) * (R * 0.35 + 0.06), y + slab, D * 0.18 + Math.sin(a) * (R * 0.35 + 0.06), chord, 0.024, rail, GLASS, MAT.glass, yaw);
  }
  h.box(0, y - 0.02, D * 0.2, W * 0.7, 0.04, 0.024, LED, MAT.glow);
  h.box(0, y + slab, D * 0.22, W * 0.72, 0.024, rail, GLASS, MAT.glass);
  h.box(0, y + slab, D * 0.22, W * 0.72, 0.03, 0.03, [0.78, 0.79, 0.8], MAT.metalAlt);
  h.light("LightP", 0, y - 0.04, D * 0.18, 0.16, LIGHT_WARM);
  return h.objs;
}

function stair(item) {
  const h = new Hero(item);
  const riseTotal = clamp(item.height || 2.75, 1.2, 4.2);
  const run = clamp(item.run || 0.3, 0.24, 0.36);
  const width = clamp(item.width || 1.42, 0.9, 2.2);
  const rise = 0.17;
  const n = Math.max(6, Math.round(riseTotal / rise));
  const treadT = 0.07;
  h.box(-width / 2 + 0.02, 0, 0, 0.14, n * run + 0.04, riseTotal, TAUPE, MAT.plaster);
  for (let i = 0; i < n; i++) {
    const y = (i + 1) * (riseTotal / n) - treadT;
    const z = -((n - 1) * run) / 2 + i * run;
    h.boxCh(0.04, y, z, width, run + 0.02, treadT, MARBLE, MAT.marble);
    h.box(0.04, y - 0.02, z + run * 0.2, width - 0.1, 0.03, 0.022, LED, MAT.glow);
  }
  h.box(width / 2 + 0.02, 0.4, 0, 0.024, n * run * 0.92, 1.0, GLASS, MAT.glass);
  h.light("LightP", 0, 0.3, n * run * 0.3, 0.14, LIGHT_AMBER);
  return h.objs;
}

function cove(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 4.4, 2.2, 10);
  const D = clamp(item.depth || 3.6, 2, 9);
  const y = item.elev || 0;
  const border = Math.min(0.5, Math.min(W, D) * 0.14);
  h.box(0, y + 0.22, 0, W, D, 0.08, WHITE, MAT.plaster);
  h.box(0, y, -D / 2 + border / 2, W, border, 0.22, WHITE, MAT.plaster);
  h.box(0, y, D / 2 - border / 2, W, border, 0.22, WHITE, MAT.plaster);
  h.box(-W / 2 + border / 2, y, 0, border, D - border * 2, 0.22, WHITE, MAT.plaster);
  h.box(W / 2 - border / 2, y, 0, border, D - border * 2, 0.22, WHITE, MAT.plaster);
  const iw = W - border * 2;
  const id = D - border * 2;
  h.box(0, y + 0.04, -id / 2, iw, 0.04, 0.024, LED, MAT.glow);
  h.box(0, y + 0.04, id / 2, iw, 0.04, 0.024, LED, MAT.glow);
  h.box(-iw / 2, y + 0.04, 0, 0.04, id, 0.024, LED, MAT.glow);
  h.box(iw / 2, y + 0.04, 0, 0.04, id, 0.024, LED, MAT.glow);
  const nx = Math.max(2, Math.round(W / 1.6));
  const nz = Math.max(2, Math.round(D / 1.6));
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const x = -W / 2 + ((i + 0.5) * W) / nx;
      const z = -D / 2 + ((j + 0.5) * D) / nz;
      h.cyl(x, y - 0.02, z, 0.1, 0.024, [0.25, 0.24, 0.24], MAT.metalAlt);
      h.cyl(x, y - 0.03, z, 0.07, 0.02, LED, MAT.glow);
      h.light("Light90", x, y - 0.04, z, 0.72, LIGHT_WARM, DOWN_ROT);
    }
  }
  return h.objs;
}

function featureWall(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 2.4, 0.8, 5);
  const H = clamp(item.height || 2.5, 1.2, 3.2);
  const mat = item.material === "Marble" ? MAT.marble : "MarbleGreen";
  const col = mat === MAT.marble ? MARBLE : GREEN;
  h.box(0, 0.12, -0.02, W, 0.04, H, col, mat);
  h.box(-W / 2, 0.12, 0.01, 0.024, 0.05, H, BRASS, MAT.copper);
  h.box(W / 2, 0.12, 0.01, 0.024, 0.05, H, BRASS, MAT.copper);
  h.box(0, 0.12, 0.01, W + 0.02, 0.05, 0.024, BRASS, MAT.copper);
  h.box(0, 0.12 + H, 0.01, W + 0.02, 0.05, 0.024, BRASS, MAT.copper);
  h.box(-W / 2 + 0.04, 0.16, -0.04, 0.03, 0.024, H - 0.08, LED, MAT.glow);
  h.box(W / 2 - 0.04, 0.16, -0.04, 0.03, 0.024, H - 0.08, LED, MAT.glow);
  h.light("Light45", 0, H, 0.16, 0.5, LIGHT_ACCENT, DOWN_ROT);
  return h.objs;
}

function partition(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 1.4, 0.6, 4);
  const H = clamp(item.height || 2.75, 1.6, 3.4);
  const ribs = Math.max(6, Math.round(W / 0.06));
  h.box(-W / 2, 0, 0, 0.036, 0.05, H, [0.28, 0.26, 0.24], MAT.metalAlt);
  h.box(W / 2, 0, 0, 0.036, 0.05, H, [0.28, 0.26, 0.24], MAT.metalAlt);
  h.box(0, 0, 0, W, 0.05, 0.036, [0.28, 0.26, 0.24], MAT.metalAlt);
  h.box(0, H - 0.036, 0, W, 0.05, 0.036, [0.28, 0.26, 0.24], MAT.metalAlt);
  h.box(0, 0.04, 0, W - 0.06, 0.02, H - 0.08, GLASS, MAT.glass);
  for (let i = 0; i < ribs; i++) {
    const x = -W / 2 + 0.05 + ((W - 0.1) * (i + 0.5)) / ribs;
    h.box(x, 0.04, 0.012, 0.024, 0.02, H - 0.08, GLASS, i % 2 ? MAT.glass : "GlassRefrThin");
  }
  return h.objs;
}

function firewall(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 3.4, 2.2, 5.5);
  const H = clamp(item.height || 2.5, 2, 3.2);
  h.box(0, 0.2, 0, W, 0.08, H - 0.2, GREEN, "MarbleGreen");
  h.box(0, H - 0.02, 0.02, W, 0.06, 0.024, BRASS, MAT.copper);
  h.box(0, 0.2, 0.02, W, 0.06, 0.024, BRASS, MAT.copper);
  h.box(0, 1.15, 0.05, Math.min(1.8, W * 0.55), 0.04, 0.9, [0.16, 0.16, 0.18], MAT.metalAlt);
  h.box(0, 0.55, 0.06, Math.min(1.6, W * 0.5), 0.16, 0.28, [0.18, 0.17, 0.16], MAT.metalAlt);
  h.box(0, 0.62, 0.1, Math.min(1.4, W * 0.45), 0.06, 0.08, LED, MAT.glow);
  h.box(0, 0.08, 0.22, W * 0.9, 0.4, 0.22, MARBLE, MAT.marble);
  h.light("LightP", 0, 0.72, 0.16, 0.2, LIGHT_AMBER);
  h.light("Light45", 0, H - 0.1, 0.2, 0.48, LIGHT_ACCENT, DOWN_ROT);
  return finish(h, item);
}

function steps(item) {
  const h = new Hero(item);
  const W = clamp(item.width || 4.2, 2.2, 6.5);
  const D = clamp(item.depth || 2.8, 1.6, 4.5);
  const n = Math.max(2, Math.min(6, Math.round(item.steps || 3)));
  for (let i = 0; i < n; i++) {
    const w = W - i * 0.35;
    const d = D - i * 0.28;
    h.box(0, i * 0.16, -D / 2 + d / 2, w, d, 0.16, [0.86, 0.84, 0.8], MAT.concrete);
    h.box(0, i * 0.16 + 0.14, -D / 2 + d - 0.03, w - 0.06, 0.03, 0.022, LED, MAT.glow);
  }
  return h.objs;
}

export function generateHeroItem(item) {
  const t = item.type;
  if (t === "lsofa") return channelSofa(item, false);
  if (t === "atriumsofa") return channelSofa(item, true);
  if (t === "linensofa" || t === "sofa") return linenSofa(item);
  if (t === "armchair") return armchair(item);
  if (t === "curvedsofa") return curvedSofa(item);
  if (t === "coffee" || t === "marble") return coffeeTable(item);
  if (t === "sidetable") return sideTable(item);
  if (t === "tvwall") return tvWall(item);
  if (t === "bookshelf") return bookshelf(item);
  if (t === "cabinet") return cabinet(item);
  if (t === "island") return island(item);
  if (t === "kitchenrun") return kitchenRun(item);
  if (t === "stool") {
    const h = new Hero(item);
    stoolAt(h, 0, 0);
    return h.objs;
  }
  if (t === "dining") return dining(item);
  if (t === "sideboard") return sideboard(item);
  if (t === "bed") return bed(item);
  if (t === "nightstand") return nightstand(item);
  if (t === "bench") return bench(item);
  if (t === "panelwall") return panelWall(item);
  if (t === "arclamp") return arcLamp(item);
  if (t === "globelamp") return globeLamp(item);
  if (t === "tablelamp") return tableLamp(item);
  if (t === "sconce") return sconce(item);
  if (t === "pendant") return pendant(item);
  if (t === "olive") return olive(item);
  if (t === "fiddle") return fiddle(item);
  if (t === "art") return art(item);
  if (t === "mirror") return mirror(item);
  if (t === "rug") return rug(item, false);
  if (t === "jutrug") return rug(item, true);
  if (t === "mezzanine") return mezzanine(item);
  if (t === "stair") return stair(item);
  if (t === "cove" || t === "tray") return cove(item);
  if (t === "featurewall") return featureWall(item);
  if (t === "partition") return partition(item);
  if (t === "firewall") return firewall(item);
  if (t === "steps") return steps(item);
  return null;
}
