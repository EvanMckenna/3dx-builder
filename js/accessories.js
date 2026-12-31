/**
 * Lived-in vignettes built from primitives.
 * Each slider level adds the next curated layer. Reroll picks a layout, not random scatter.
 */
import { mulberry32 } from "./geom.js";
import { MAT } from "./materials.js";

const CREAM = [0.93, 0.89, 0.83];
const TEAL = [0.42, 0.58, 0.62];
const TERR = [0.72, 0.46, 0.38];
const SAGE = [0.62, 0.72, 0.66];
const MUSTARD = [0.78, 0.62, 0.28];
const ORANGE = [0.78, 0.46, 0.24];
const BLACK = [0.16, 0.16, 0.17];
const GREY = [0.55, 0.54, 0.52];
const GOLD = [0.72, 0.62, 0.32];
const WALNUT = [0.64, 0.55, 0.48];
const PAGES = [0.94, 0.92, 0.88];
const GLASS = [0.86, 0.92, 0.94];
const SCREEN = [0.28, 0.46, 0.72];
const COPPER = [0.72, 0.46, 0.28];

const SPINES = [TEAL, CREAM, TERR, SAGE, MUSTARD];

function hardback(h, x, y, z, w, d, t, cover, yaw = 0) {
  const thick = Math.max(0.024, t);
  h.boxCh(x, y, z, w, d, thick, cover, MAT.plaster, yaw);
  h.box(x, y + 0.003, z, w - 0.016, d - 0.012, Math.max(0.02, thick - 0.006), PAGES, MAT.plaster, yaw);
}

function stack(h, x, y, z, colors, yaw = 0) {
  let top = y;
  colors.forEach((cover, i) => {
    hardback(h, x + i * 0.008, top, z - i * 0.006, 0.22 - i * 0.008, 0.16, 0.028, cover, yaw + (i - 1) * 4);
    top += 0.028;
  });
  return top;
}

function tray(h, x, y, z, yaw = 0) {
  h.boxCh(x, y, z, 0.34, 0.22, 0.024, [0.62, 0.52, 0.38], MAT.walnut, yaw);
  h.box(x, y + 0.018, z, 0.3, 0.18, 0.02, [0.7, 0.6, 0.44], MAT.floorWood, yaw);
  for (let i = -2; i <= 2; i++) h.box(x, y + 0.02, z + i * 0.03, 0.28, 0.02, 0.02, [0.58, 0.48, 0.34], MAT.walnut, yaw);
  h.cyl(x - 0.15, y + 0.01, z, 0.03, 0.04, WALNUT, MAT.walnut);
  h.cyl(x + 0.15, y + 0.01, z, 0.03, 0.04, WALNUT, MAT.walnut);
}

function grassPot(h, x, y, z, scale = 0.32) {
  h.cyl(x, y, z, 0.09, 0.03, GREY, MAT.plaster);
  h.cyl(x, y + 0.02, z, 0.08, 0.08, GREY, MAT.concrete);
  h.cyl(x, y + 0.09, z, 0.06, 0.022, [0.28, 0.18, 0.12], MAT.concrete);
  h.prop("GrS5", x, y + 0.11, z, 16, [scale, scale, scale * 1.15]);
}

function blackVase(h, x, y, z) {
  h.cyl(x, y, z, 0.07, 0.22, BLACK, MAT.metalAlt);
  h.cyl(x, y + 0.2, z, 0.05, 0.03, BLACK, MAT.metalAlt);
  h.prop("GrS9", x, y + 0.22, z, 8, [0.16, 0.16, 0.32]);
}

function whiskey(h, x, y, z) {
  h.cyl(x, y, z, 0.09, 0.02, WALNUT, MAT.walnut);
  h.cyl(x, y + 0.018, z, 0.055, 0.07, GLASS, MAT.glass);
  h.cyl(x, y + 0.03, z, 0.042, 0.03, [0.62, 0.4, 0.18], MAT.glass);
}

function coasterStack(h, x, y, z) {
  h.cyl(x, y, z, 0.08, 0.02, WALNUT, MAT.walnut);
  h.cyl(x, y + 0.018, z, 0.076, 0.02, CREAM, MAT.plaster);
  h.cyl(x, y + 0.036, z, 0.072, 0.02, WALNUT, MAT.walnut);
}

function phone(h, x, y, z, yaw = 12) {
  h.boxCh(x, y, z, 0.07, 0.14, 0.02, BLACK, MAT.metalAlt, yaw);
  h.box(x, y + 0.016, z, 0.058, 0.12, 0.02, SCREEN, MAT.glow, yaw);
}

function note(h, x, y, z, yaw = -8) {
  h.box(x, y, z, 0.1, 0.08, 0.02, CREAM, MAT.plaster, yaw);
}

function jar(h, x, y, z, fill) {
  h.cyl(x, y, z, 0.08, 0.14, GLASS, MAT.glass);
  h.cyl(x, y + 0.03, z, 0.06, 0.08, fill, MAT.plaster);
  h.cyl(x, y + 0.13, z, 0.084, 0.022, BLACK, MAT.metalAlt);
}

function mug(h, x, y, z, color) {
  h.cyl(x, y, z, 0.06, 0.07, color, MAT.plaster);
  h.cyl(x + 0.04, y + 0.02, z, 0.02, 0.04, color, MAT.plaster);
}

function frame(h, x, y, z) {
  h.box(x, y, z, 0.22, 0.02, 0.28, BLACK, MAT.metalAlt);
  h.box(x, y + 0.02, z + 0.004, 0.16, 0.02, 0.22, CREAM, MAT.fabric);
}

function dish(h, x, y, z) {
  h.cyl(x, y, z, 0.2, 0.024, BLACK, MAT.metalAlt);
  h.sphere(x + 0.02, y + 0.02, z, 0.05, 0.04, 0.035, GREY, MAT.concrete);
}

function bowlPlanter(h, x, y, z) {
  h.cyl(x, y, z, 0.22, 0.05, [0.74, 0.7, 0.64], MAT.concrete);
  h.cyl(x, y + 0.04, z, 0.16, 0.022, [0.28, 0.18, 0.12], MAT.concrete);
  h.prop("GrS5", x, y + 0.06, z, 20, [0.45, 0.45, 0.4]);
}

function mark(h, start, level) {
  for (let i = start; i < h.objs.length; i++) {
    h.objs[i]._acc = true;
    h.objs[i]._level = level;
    h.objs[i]._drop = i - start;
  }
}

function coffeeVignette(h, item, level, layout) {
  const y = 0.42;
  const flip = layout ? -1 : 1;
  if (level >= 1) {
    tray(h, -0.22 * flip, y, 0.04, 6 * flip);
    stack(h, -0.22 * flip, y + 0.036, 0.04, [TEAL, CREAM, TERR], 8 * flip);
  }
  if (level >= 2) grassPot(h, 0.28 * flip, y, 0.12, 0.18);
  if (level >= 3) blackVase(h, 0.08 * flip, y, -0.16);
  if (level >= 4) {
    hardback(h, -0.02 * flip, y, 0.16, 0.2, 0.14, 0.026, layout ? MUSTARD : ORANGE, 18 * flip);
    whiskey(h, 0.32 * flip, y, -0.08);
  }
  if (level >= 5) {
    coasterStack(h, -0.38 * flip, y, -0.14);
    phone(h, 0.18 * flip, y, 0.18, 14 * flip);
    note(h, 0.02 * flip, y, -0.02, -10 * flip);
  }
}

function sideVignette(h, level, layout) {
  const y = 0.52;
  if (level >= 1) stack(h, -0.04, y, 0.02, [CREAM, SAGE, TEAL], layout ? -6 : 8);
  if (level >= 2) grassPot(h, 0.1, y, -0.06, 0.26);
  if (level >= 3) whiskey(h, -0.1, y, -0.08);
  if (level >= 4) note(h, 0.08, y, 0.1, 12);
  if (level >= 5) phone(h, -0.08, y, 0.1, -16);
}

function kitchenVignette(h, item, level) {
  const y = 0.92;
  const W = item.width || 2.8;
  if (level >= 1) {
    h.box(0, y, -0.42, 0.04, 0.04, 0.52, WALNUT, MAT.walnut);
    h.box(0, 1.42, -0.42, Math.min(1.6, W * 0.55), 0.22, 0.03, WALNUT, MAT.walnut);
    jar(h, -0.36, 1.45, -0.42, [0.72, 0.62, 0.4]);
    jar(h, -0.18, 1.45, -0.42, [0.55, 0.42, 0.28]);
    jar(h, 0.0, 1.45, -0.42, [0.78, 0.74, 0.62]);
  }
  if (level >= 2) {
    h.box(0, 1.4, -0.4, Math.min(1.5, W * 0.5), 0.02, 0.024, BLACK, MAT.metalAlt);
    const cols = [CREAM, SAGE, TERR, MUSTARD];
    for (let i = 0; i < 4; i++) {
      const x = -0.36 + i * 0.22;
      h.box(x, 1.22, -0.4, 0.02, 0.02, 0.18, BLACK, MAT.metalAlt);
      mug(h, x, 1.16, -0.4, cols[i]);
    }
  }
  if (level >= 3) {
    h.cyl(-0.42, y, 0.18, 0.09, 0.16, CREAM, MAT.plaster);
    h.cyl(-0.28, y, 0.18, 0.09, 0.18, SAGE, MAT.plaster);
    h.cyl(-0.14, y, 0.18, 0.09, 0.14, WALNUT, MAT.walnut);
    h.cyl(-0.42, y + 0.15, 0.18, 0.094, 0.022, WALNUT, MAT.walnut);
    h.cyl(-0.28, y + 0.17, 0.18, 0.094, 0.022, WALNUT, MAT.walnut);
    h.cyl(-0.14, y + 0.13, 0.18, 0.094, 0.022, WALNUT, MAT.walnut);
  }
  if (level >= 4) bowlPlanter(h, 0.42, y, 0.1);
  if (level >= 5) {
    h.box(0.2, 1.45, -0.4, 0.03, 0.03, 0.28, WALNUT, MAT.walnut);
    h.box(0.42, 1.7, -0.4, 0.7, 0.02, 0.024, BLACK, MAT.metalAlt);
    h.cyl(0.28, 1.52, -0.4, 0.02, 0.18, COPPER, MAT.copper);
    h.cyl(0.4, 1.5, -0.4, 0.02, 0.2, COPPER, MAT.copper);
    grassPot(h, 0.62, 1.45, -0.4, 0.22);
    h.cyl(0.12, 1.45, -0.42, 0.06, 0.12, [0.9, 0.88, 0.82], MAT.plaster);
    h.prop("GrS9", 0.12, 1.56, -0.42, 30, [0.2, 0.2, 0.28]);
  }
}

function consoleVignette(h, item, level, layout) {
  const y = 0.748;
  const W = item.width || 2.2;
  if (level >= 1) {
    h.box(0, y, -0.18, Math.min(1.3, W * 0.6), 0.03, 0.7, [0.9, 0.88, 0.84], MAT.plaster);
    for (let i = 0; i < 4; i++) frame(h, -0.48 + i * 0.28, 1.15, -0.16);
  }
  if (level >= 2) bowlPlanter(h, -W * 0.28, y, 0.02);
  if (level >= 3) dish(h, 0.05, y, 0.04);
  if (level >= 4) {
    stack(h, 0.38, y, -0.02, [TEAL, CREAM, TERR, SAGE], layout ? 6 : -4);
    h.boxCh(0.22, y, 0.1, 0.12, 0.02, 0.16, WALNUT, MAT.walnut, 16);
  }
  if (level >= 5) {
    h.cyl(-0.05, y, -0.08, 0.12, 0.05, CREAM, MAT.plaster);
    h.cyl(-0.05, y + 0.04, -0.08, 0.08, 0.022, [0.42, 0.38, 0.34], MAT.plaster);
  }
}

function diningVignette(h, item, level) {
  const y = 0.75;
  if (level >= 1) h.box(0, y, 0, 0.28, Math.min(1.1, (item.depth || 0.9) * 0.7), 0.02, CREAM, MAT.fabric);
  if (level >= 2) {
    whiskey(h, -0.28, y, -0.16);
    whiskey(h, 0.28, y, 0.16);
  }
  if (level >= 3) grassPot(h, 0, y, 0, 0.28);
  if (level >= 4) stack(h, -0.4, y, 0.12, [CREAM, SAGE], 10);
  if (level >= 5) note(h, 0.36, y, -0.1, -8);
}

function shelfVignette(h, item, level) {
  const H = item.height || 2.1;
  const y = 0.08 + ((H - 0.16) * 2) / 4.2 + 0.024;
  if (level >= 1) stack(h, -0.2, y, 0.02, [TEAL, CREAM, TERR], 0);
  if (level >= 2) grassPot(h, 0.22, y, 0.02, 0.24);
  if (level >= 3) h.cyl(0.02, y, 0.04, 0.1, 0.05, CREAM, MAT.plaster);
  if (level >= 4) hardback(h, -0.28, y, -0.02, 0.16, 0.12, 0.024, MUSTARD, 12);
  if (level >= 5) jar(h, 0.32, y, 0, [0.7, 0.62, 0.42]);
}

export function poolFor(type) {
  if (["coffee", "marble", "sidetable", "dining", "island", "sideboard", "bookshelf"].includes(type)) return type;
  if (["lsofa", "armchair"].includes(type)) return "seat";
  return null;
}

export function addLivedIn(h, item, fp) {
  const level = Math.max(0, Math.min(5, item.livedIn ?? 0));
  if (level <= 0) return 0;
  const seed = (item.seed ?? 1) >>> 0;
  const rand = mulberry32(seed + 17);
  const layout = rand() > 0.5 ? 1 : 0;
  const start = h.objs.length;

  if (item.type === "coffee" || item.type === "marble") coffeeVignette(h, item, level, layout);
  else if (item.type === "sidetable") sideVignette(h, level, layout);
  else if (item.type === "island") kitchenVignette(h, item, level);
  else if (item.type === "sideboard") consoleVignette(h, item, level, layout);
  else if (item.type === "dining") diningVignette(h, item, level);
  else if (item.type === "bookshelf") shelfVignette(h, item, level);
  else if (item.type === "lsofa" || item.type === "armchair") {
    const y = 0.42;
    if (level >= 1) h.tilted("Sofa2", [-0.42, y + 0.12, -0.16], 0.34, 0.16, 0.32, SAGE, MAT.fabric, 258, 16, 0);
    if (level >= 2) h.tilted("Sofa2", [0.38, y + 0.12, -0.14], 0.32, 0.16, 0.3, TERR, MAT.fabric, 258, -14, 0);
    if (level >= 3) h.tilted("Sofa2", [-0.08, y + 0.1, -0.12], 0.3, 0.14, 0.26, CREAM, MAT.fabric, 260, 8, 0);
    if (level >= 4) {
      const arm = (item.width || 3.29) / 2 - 0.12;
      h.boxCh(arm, y - 0.02, 0.02, 0.28, 0.36, 0.04, [0.78, 0.7, 0.6], MAT.throw);
      h.boxCh(arm + 0.1, 0.18, 0.02, 0.04, 0.34, 0.28, [0.78, 0.7, 0.6], MAT.throw);
    }
  }

  mark(h, start, level);
  return h.objs.length - start;
}
