import { MAT } from "./materials.js";
import {
  placeBoxLike,
  placeCylinder,
  placePrimitive,
  placeProp,
  placeSofaTrigger,
  localToWorld,
  clamp,
} from "./transform.js";
import { mulberry32, hashId } from "./geom.js";

const FLOOR_T = 0.02;

function originOf(item) {
  return [item.x, FLOOR_T + (item.elev || 0) + (item.baseY || 0), item.z];
}

/** v4 local frame: X width, Y up, Z front. Roomwright local +Y points toward world -Z at yaw 0. */
function addV4(out, origin, yaw, name, cx, y0, cz, wx, dz, hy, material, extraYaw = 0, lean = 0) {
  if (wx <= 0 || dz <= 0 || hy <= 0) return;
  const center = localToWorld(origin, yaw, cx, -cz, y0 + hy / 2);
  out.push(placeBoxLike({ name, center, size: [wx, dz, hy], yaw: yaw + extraYaw, lean, material }));
}

function addCyl(out, origin, yaw, cx, y0, cz, dia, hy, material) {
  const center = localToWorld(origin, yaw, cx, -cz, y0 + hy / 2);
  out.push(placeCylinder({ center, diameter: dia, length: hy, yaw, material }));
}

function addSphere(out, origin, yaw, cx, y0, cz, dx, dz, dy, material) {
  const center = localToWorld(origin, yaw, cx, -cz, y0 + dy / 2);
  out.push(placePrimitive({ name: "Sphere", center, size: [dx, dz, dy], yaw, material }));
}

function addProp(out, origin, yaw, name, cx, y0, cz, extraYaw = 0) {
  const p = localToWorld(origin, yaw, cx, -cz, y0);
  out.push(placeProp(name, p, yaw + extraYaw));
}

function addSit(out, origin, yaw, cx, cz, triggerYaw) {
  const p = localToWorld(origin, yaw, cx, -cz, 0.06);
  out.push(placeSofaTrigger(p, (yaw + triggerYaw) % 360));
}

function livedOf(item) {
  return item.livedIn ?? 3;
}
function highOf(item) {
  return item.detail !== "low";
}

export const V4_TYPES = new Set([
  "bookshelf",
  "lsofa",
  "linensofa",
  "curvedsofa",
  "marble",
  "tvwall",
  "cabinet",
  "mezzanine",
  "stair",
  "steps",
  "tray",
]);

export function v4Footprint(item) {
  if (item.type === "bookshelf") return { w: clamp(item.width || 1.24, 0.8, 3.6), d: 0.36 };
  if (item.type === "lsofa") {
    const w = clamp(item.width || 3.1, 2.2, 4.6);
    return { w, d: 2.2 };
  }
  if (item.type === "linensofa") return { w: clamp(item.width || 2.24, 1.6, 3.4), d: 1.9 };
  if (item.type === "curvedsofa") {
    const r = clamp(item.radius || 2.55, 1.6, 4.2);
    const a = clamp(item.arc || 90, 50, 140);
    return { w: 2 * r * Math.sin((a * Math.PI) / 360) + 1.1, d: r * (1 - Math.cos((a * Math.PI) / 360)) + 1.1 };
  }
  if (item.type === "marble") return { w: clamp(item.width || 1.44, 0.9, 2.2), d: 0.88 };
  if (item.type === "tvwall") return { w: clamp(item.width || 4.0, 2.8, 6.2), d: 0.52 };
  if (item.type === "cabinet") return { w: clamp(item.width || 1.32, 0.8, 3.2), d: 0.48 };
  if (item.type === "mezzanine") return { w: 4.9, d: 3.3 };
  if (item.type === "stair") return { w: 4.2, d: 1.7 };
  if (item.type === "steps") return { w: clamp(item.width || 4.2, 2.2, 6.5), d: clamp(item.depth || 2.8, 1.6, 4.5) };
  if (item.type === "tray") return { w: clamp(item.width || 4.4, 2.2, 8), d: clamp(item.depth || 3.6, 2.0, 7) };
  return null;
}

export function v4Defaults(type) {
  if (type === "bookshelf") return { width: 1.24 };
  if (type === "lsofa") return { width: 3.1, chaise: "right" };
  if (type === "linensofa") return { width: 2.24 };
  if (type === "curvedsofa") return { radius: 2.55, arc: 90 };
  if (type === "marble") return { width: 1.44 };
  if (type === "tvwall") return { width: 4.0 };
  if (type === "cabinet") return { width: 1.32 };
  if (type === "stair") return { height: 2.1 };
  if (type === "steps") return { width: 4.2, depth: 2.8, steps: 3 };
  if (type === "tray") return { width: 4.4, depth: 3.6 };
  return {};
}

function bookcaseFrame(out, origin, yaw, w, h, d) {
  const t = 0.026;
  addV4(out, origin, yaw, "Box", 0, 0, 0, w, d, 0.08, MAT.plaster);
  addV4(out, origin, yaw, "Box", 0, 0.08, 0.008, w + 0.02, d + 0.016, 0.02, MAT.plaster);
  addV4(out, origin, yaw, "Box", -w / 2 + t / 2, 0.1, 0, t, d, h - 0.16, MAT.plaster);
  addV4(out, origin, yaw, "Box", w / 2 - t / 2, 0.1, 0, t, d, h - 0.16, MAT.plaster);
  addV4(out, origin, yaw, "Box", 0, 0.1, -d / 2 + 0.008, w - 2 * t, 0.016, h - 0.16, MAT.plaster);
  addV4(out, origin, yaw, "Box", 0, h - 0.06, 0, w + 0.02, d + 0.02, 0.028, MAT.plaster);
  addV4(out, origin, yaw, "Box", 0, h - 0.032, 0.01, w + 0.06, d + 0.04, 0.032, MAT.plaster);
  const shelfYs = [0.1, 0.48, 0.86, 1.24, 1.62];
  for (const sy of shelfYs.slice(1)) addV4(out, origin, yaw, "Box", 0, sy - 0.024, 0.004, w - 2 * t, d - 0.02, 0.024, MAT.floorWoodAlt);
  return { shelfYs, innerW: w - 2 * t - 0.02 };
}

export function generateV4Bookshelf(item) {
  const out = [];
  const origin = originOf(item);
  const yaw = item.yaw || 0;
  const w = clamp(item.width || 1.24, 0.8, 3.6);
  const h = 2.1;
  const d = 0.32;
  const lived = livedOf(item);
  const high = highOf(item);
  const { shelfYs, innerW } = bookcaseFrame(out, origin, yaw, w, h, d);
  const rand = mulberry32(hashId(item.id) + lived * 17);
  const xLeft = -innerW / 2;
  const xRight = innerW / 2;
  const fill = lived / 5;

  shelfYs.forEach((sy, si) => {
    if (lived <= 0) return;
    let x = xLeft + 0.015;
    if (!high) {
      const runs = [0.26, 0.22, 0.28, 0.2];
      for (let ri = 0; ri < runs.length && x < xLeft + innerW * (0.3 + fill * 0.65); ri++) {
        const rw = runs[ri] * (innerW / 1.1);
        const bh = 0.17 + rand() * 0.1;
        addV4(out, origin, yaw, "Box", x + rw / 2, sy, 0.015, rw, 0.18, bh, MAT.fabric);
        x += rw + 0.045;
      }
      return;
    }
    const target = xLeft + innerW * (0.28 + fill * 0.68);
    while (x < target && x < xRight - 0.06) {
      const mode = rand();
      if (mode < 0.14 && x < xRight - 0.24) {
        const bw = 0.18 + rand() * 0.05;
        let cy = sy;
        for (let k = 0; k < 3; k++) {
          const bt = 0.024 + rand() * 0.014;
          addV4(out, origin, yaw, "Box", x + bw / 2, cy, 0.01, bw, 0.17, bt, MAT.fabric);
          cy += bt;
        }
        x += bw + 0.05;
      } else if (mode < 0.24 && x < xRight - 0.18) {
        if (si % 2 === 0) {
          addCyl(out, origin, yaw, x + 0.065, sy, 0.02, 0.085, 0.15, MAT.plaster);
          addCyl(out, origin, yaw, x + 0.065, sy + 0.15, 0.02, 0.042, 0.045, MAT.plaster);
        } else addSphere(out, origin, yaw, x + 0.065, sy, 0.02, 0.1, 0.1, 0.1, MAT.plaster);
        x += 0.17;
      } else {
        const nBooks = 3 + Math.floor(rand() * 4);
        for (let bi = 0; bi < nBooks; bi++) {
          const bt = 0.022 + rand() * 0.026;
          const bh = 0.16 + rand() * 0.13;
          if (x + bt > target) break;
          addV4(out, origin, yaw, "Box", x + bt / 2, sy, 0.02, bt, 0.18, bh, bi % 3 === 0 ? MAT.leather : MAT.fabric);
          x += bt + 0.003;
        }
        x += 0.03;
      }
    }
  });
  if (lived >= 4) addProp(out, origin, yaw, high ? "plant_1" : "plant_2", high ? -0.34 : 0.32, h, 0);
  return out;
}

export function generateLSofa(item) {
  const out = [];
  const origin = originOf(item);
  const yaw = item.yaw || 0;
  const width = clamp(item.width || 3.1, 2.2, 4.6);
  const flip = item.chaise === "left" ? -1 : 1;
  const lived = livedOf(item);
  const high = highOf(item);
  const plinth = 0.05;
  const seatH = 0.38;
  const backH = 0.74;
  const mainW = width - 0.1;
  addV4(out, origin, yaw, "Box", 0, 0, 0, mainW, 0.9, plinth, MAT.walnutX);
  addV4(out, origin, yaw, "Box", flip * (width / 2 - 0.5), 0, 1.22, 0.9, 1.5, plinth, MAT.walnutX);

  const nMain = Math.max(5, Math.round(width / 0.34));
  const cw = (width - 0.36) / nMain;
  for (let i = 0; i < nMain; i++) {
    const cx = -width / 2 + 0.18 + cw / 2 + i * cw;
    addV4(out, origin, yaw, "BoxSoft1", cx, plinth, 0.04, cw - 0.015, 0.88, seatH - plinth, MAT.fabric);
    if (high) addV4(out, origin, yaw, "BoxSoft1", cx, seatH - 0.06, -0.38, cw - 0.015, 0.24, backH - seatH + 0.06, MAT.fabric);
    else addV4(out, origin, yaw, "Box", cx, seatH - 0.06, -0.38, cw - 0.02, 0.22, backH - seatH + 0.04, MAT.fabric);
  }
  for (let j = 0; j < 3; j++) addV4(out, origin, yaw, "BoxSoft1", -flip * (width / 2 - 0.09), plinth, -0.32 + j * 0.31, 0.22, 0.29, 0.56, MAT.fabric);

  addV4(out, origin, yaw, "BoxSoft1", flip * (width / 2 - 0.11), plinth, -0.38, 0.24, 0.24, backH - plinth, MAT.fabric);
  const nRet = 5;
  const rw = 1.52 / nRet;
  for (let i = 0; i < nRet; i++) {
    const cz = 0.5 + rw / 2 + i * rw;
    addV4(out, origin, yaw, "BoxSoft1", flip * (width / 2 - 0.59), plinth, cz, 0.86, rw - 0.015, seatH - plinth, MAT.fabric);
    addV4(out, origin, yaw, "BoxSoft1", flip * (width / 2 - 0.11), seatH - 0.06, cz, 0.24, rw - 0.015, backH - seatH + 0.06, MAT.fabric);
  }
  for (let j = 0; j < 3; j++) addV4(out, origin, yaw, "BoxSoft1", flip * (width / 2 - 0.87 + j * 0.28), plinth, 2.08, 0.26, 0.2, 0.54, MAT.fabric);

  if (lived >= 1) addV4(out, origin, yaw, "BoxSoft1", -flip * 1.05, seatH, -0.16, 0.42, 0.14, 0.4, MAT.fabric, 14);
  if (lived >= 2) addV4(out, origin, yaw, "BoxSoft1", -flip * 0.72, seatH, -0.1, 0.36, 0.13, 0.34, MAT.fabric, 6);
  if (lived >= 3) addV4(out, origin, yaw, "BoxSoft1", flip * 0.96, seatH, -0.16, 0.42, 0.14, 0.4, MAT.throw, -20);
  if (lived >= 4) addSphere(out, origin, yaw, flip * 1.12, seatH, 0.08, 0.3, 0.22, 0.3, MAT.fabric);
  if (lived >= 5) {
    addV4(out, origin, yaw, "BoxSoft1", flip * 1.18, seatH, 1.3, 0.14, 0.38, 0.36, MAT.throw, 10);
    addV4(out, origin, yaw, "BoxCh", -flip * 1.46, 0.61, 0.05, 0.26, 0.44, 0.03, MAT.throw);
  }

  addSit(out, origin, yaw, -flip * 0.15, 0.08, 270);
  addSit(out, origin, yaw, flip * (width / 2 - 0.59), 1.25, flip > 0 ? 180 : 0);
  return out;
}

export function generateLinenSofa(item) {
  const out = [];
  const origin = originOf(item);
  const yaw = item.yaw || 0;
  const w = clamp(item.width || 2.24, 1.6, 3.4);
  const d = 1.0;
  const lived = livedOf(item);
  addV4(out, origin, yaw, "Box", 0, 0, 0, w, d, 0.28, MAT.fabric);
  addV4(out, origin, yaw, "Box", 0, 0, d / 2 + 0.005, w - 0.04, 0.012, 0.18, MAT.fabric);
  const cushions = w > 2.5 ? 3 : 2;
  for (let i = 0; i < cushions; i++) {
    const cx = -((cushions - 1) * 0.46) + i * 0.92;
    addV4(out, origin, yaw, "BoxSoft1", cx * (w / 2.24), 0.27, 0.07, Math.min(0.9, w / cushions - 0.08), 0.78, 0.18, MAT.fabric);
  }
  addV4(out, origin, yaw, "BoxCh", 0, 0.27, -d / 2 + 0.11, w - 0.34, 0.22, 0.56, MAT.fabric);
  for (const side of [-1, 1]) addV4(out, origin, yaw, "BoxSoft1", side * (w * 0.2), 0.44, -0.27, w * 0.38, 0.22, 0.42, MAT.fabric);
  if (lived >= 2) addV4(out, origin, yaw, "BoxSoft1", 0, 0.44, -0.13, 0.54, 0.15, 0.34, MAT.fabric);
  for (const side of [-1, 1]) {
    const ax = side * (w / 2 - 0.11);
    addV4(out, origin, yaw, "BoxCh", ax, 0.27, 0.02, 0.22, d - 0.04, 0.36, MAT.fabric);
    addV4(out, origin, yaw, "BoxSoft1", ax, 0.58, 0.02, 0.25, d - 0.02, 0.14, MAT.fabric);
  }
  if (lived >= 4) {
    addV4(out, origin, yaw, "BoxCh", -w / 2 + 0.11, 0.72, 0.12, 0.28, 0.46, 0.03, MAT.throw);
    addV4(out, origin, yaw, "BoxCh", -w / 2 - 0.02, 0.3, 0.12, 0.03, 0.44, 0.42, MAT.throw);
  }
  addV4(out, origin, yaw, "Box", 0, 0, 1.12, 0.9, 0.76, 0.28, MAT.fabric);
  addV4(out, origin, yaw, "BoxSoft1", 0, 0.27, 1.12, 0.92, 0.78, 0.17, MAT.fabric);
  addSit(out, origin, yaw, 0, 0.08, 270);
  return out;
}

export function generateCurvedSofa(item) {
  const out = [];
  const origin = originOf(item);
  const yaw = item.yaw || 0;
  const R = clamp(item.radius || 2.55, 1.6, 4.2);
  const arc = clamp(item.arc || 90, 50, 140);
  const lived = livedOf(item);
  const high = highOf(item);
  const zc = R + 0.05;
  const nSeg = Math.max(5, Math.round(arc / 13));
  const phiMin = -arc / 2;
  const dphi = arc / nSeg;
  const segW = 2 * R * Math.sin((dphi * Math.PI) / 360) + 0.06;

  for (let i = 0; i < nSeg; i++) {
    const phiDeg = phiMin + (i + 0.5) * dphi;
    const phi = (phiDeg * Math.PI) / 180;
    const segYaw = (-phiDeg + 360) % 360;
    const rxIn = -Math.sin(phi);
    const rzIn = Math.cos(phi);
    const cx = R * Math.sin(phi);
    const cz = zc - R * Math.cos(phi);
    addV4(out, origin, yaw, "Box", cx, 0, cz, segW - 0.04, 0.86, 0.05, MAT.walnutX, segYaw);
    addV4(out, origin, yaw, "BoxCh", cx, 0.05, cz, segW, 0.96, 0.22, MAT.leather, segYaw);
    addV4(out, origin, yaw, "BoxSoft1", cx + rxIn * 0.07, 0.27, cz + rzIn * 0.07, segW - 0.02, 0.78, 0.16, MAT.leather, segYaw);
    addV4(out, origin, yaw, "BoxCh", cx - rxIn * 0.38, 0.27, cz - rzIn * 0.38, segW + 0.04, 0.2, 0.48, MAT.leather, segYaw);
    if (high) addV4(out, origin, yaw, "BoxSoft1", cx - rxIn * 0.24, 0.42, cz - rzIn * 0.24, segW - 0.03, 0.2, 0.34, MAT.leather, segYaw);
    if (lived >= 2 && i % 2 === 0) addV4(out, origin, yaw, "BoxSoft1", cx - rxIn * 0.12, 0.43, cz - rzIn * 0.12, 0.38, 0.13, 0.34, MAT.fabric, (segYaw + 10) % 360);
  }
  const sitIdx = [Math.floor(nSeg * 0.2), Math.floor(nSeg * 0.5), Math.floor(nSeg * 0.8)];
  for (const idx of sitIdx) {
    const phiDeg = phiMin + (idx + 0.5) * dphi;
    const phi = (phiDeg * Math.PI) / 180;
    const cx = (R - 0.1) * Math.sin(phi);
    const cz = zc - (R - 0.1) * Math.cos(phi);
    addSit(out, origin, yaw, cx, cz, (270 - phiDeg + 360) % 360);
  }
  return out;
}

export function generateMarbleTable(item) {
  const out = [];
  const origin = originOf(item);
  const yaw = item.yaw || 0;
  const w = clamp(item.width || 1.44, 0.9, 2.2);
  const d = 0.88;
  const h = 0.38;
  const slab = 0.13;
  const baseH = h - slab;
  const lived = livedOf(item);
  const high = highOf(item);
  addV4(out, origin, yaw, "Box", 0.24 * (w / 1.44), 0, 0, 0.78 * (w / 1.44), 0.68, baseH, MAT.metalAlt);
  addV4(out, origin, yaw, "Box", -0.34 * (w / 1.44), 0, 0, 0.74 * (w / 1.44), d - 0.04, baseH, MAT.copper);
  addV4(out, origin, yaw, "Box", 0.35 * (w / 1.44), 0, 0, 0.68 * (w / 1.44), d - 0.06, 0.03, MAT.copper);
  addV4(out, origin, yaw, "BoxCh", 0, baseH, 0, w, d, slab, MAT.marble);
  if (lived >= 1) {
    addV4(out, origin, yaw, "Box", -0.36, h, -0.06, 0.34, 0.25, 0.032, MAT.plaster, 4);
    if (high) {
      addV4(out, origin, yaw, "Box", -0.35, h + 0.032, -0.06, 0.3, 0.22, 0.026, MAT.fabric, -2);
      addV4(out, origin, yaw, "Box", -0.36, h + 0.058, -0.06, 0.26, 0.19, 0.022, MAT.fabric, 2);
    }
  }
  if (lived >= 3) {
    addCyl(out, origin, yaw, 0.22, h, 0.02, 0.38, 0.016, MAT.copper);
    addCyl(out, origin, yaw, 0.26, h + 0.016, -0.02, 0.12, 0.22, MAT.glass);
  }
  if (lived >= 4) {
    addCyl(out, origin, yaw, 0.13, h + 0.016, 0.08, 0.055, 0.11, MAT.plaster);
    addSphere(out, origin, yaw, 0.13, h + 0.126, 0.08, 0.022, 0.022, 0.032, MAT.glow);
  }
  if (lived >= 5) {
    addProp(out, origin, yaw, "Cup-coffee", -0.1, h, 0.24);
    addProp(out, origin, yaw, "drinkGlassWineRed", 0.54 * (w / 1.44), h, 0.2);
  }
  return out;
}

export function generateTvWall(item) {
  const out = [];
  const origin = originOf(item);
  const yaw = item.yaw || 0;
  const W = clamp(item.width || 4.0, 2.8, 6.2);
  const H = 2.7;
  const D = 0.48;
  const lived = livedOf(item);
  const high = highOf(item);
  const cbW = Math.min(1.84, W * 0.46);
  addV4(out, origin, yaw, "Box", 0, 0, -D / 2 + 0.04, W, 0.08, H, MAT.plaster);
  addV4(out, origin, yaw, "Box", 0, 0, 0.04, cbW, D - 0.08, 0.54, MAT.plaster);
  addV4(out, origin, yaw, "Box", 0, 0.88, 0.04, cbW, D - 0.08, 0.4, MAT.plaster);
  addV4(out, origin, yaw, "Box", 0, 2.08, 0.04, cbW, D - 0.08, H - 2.08, MAT.plaster);
  for (const side of [-1, 1]) {
    addV4(out, origin, yaw, "Box", side * (cbW / 2 - 0.095), 0.54, 0.04, 0.19, D - 0.08, 0.34, MAT.plaster);
    addV4(out, origin, yaw, "Box", side * (cbW / 2 - 0.115), 1.28, 0.04, 0.23, D - 0.08, 0.8, MAT.plaster);
  }
  addV4(out, origin, yaw, "Box", 0, 1.29, 0.14, 1.36, 0.04, 0.78, MAT.metalAlt);
  addV4(out, origin, yaw, "Box", 0, 1.31, 0.165, 1.31, 0.012, 0.73, MAT.mirror);
  addV4(out, origin, yaw, "Box", 0, 0.54, 0.06, 1.44, 0.28, 0.03, MAT.metalAlt);
  addV4(out, origin, yaw, "Box", 0, 0.57, 0.02, 1.44, 0.06, 0.31, MAT.metalAlt);
  addV4(out, origin, yaw, "Box", 0, 0.57, 0.12, 1.36, 0.08, 0.07, MAT.glow);
  if (high) addV4(out, origin, yaw, "Box", 0, 0.64, 0.12, 1.28, 0.04, 0.08, MAT.glow);
  addV4(out, origin, yaw, "Box", 0, 0.55, 0.21, 1.44, 0.012, 0.32, MAT.glass);

  const slatPitch = 0.068;
  const sideSpan = Math.max(0.28, (W - cbW) / 2 - 0.7);
  const slats = Math.max(3, Math.round(sideSpan / slatPitch));
  for (const side of [-1, 1]) {
    addV4(out, origin, yaw, "Box", side * (cbW / 2 + sideSpan / 2), 0, 0.14, sideSpan, 0.03, H, MAT.walnut);
    for (let i = 0; i < slats; i++) {
      const sx = side * (cbW / 2 + 0.035 + i * (sideSpan / slats));
      addV4(out, origin, yaw, "Box", sx, 0, 0.19, 0.042, 0.055, H, MAT.walnut);
    }
  }

  const alcW = clamp(0.42 + (W - 4) * 0.12, 0.42, 0.9);
  const shelfYs = [0.46, 1.04, 1.62, 2.2];
  for (const side of [-1, 1]) {
    const ax = side * (W / 2 - alcW / 2 - 0.04);
    addV4(out, origin, yaw, "Box", ax, 0, -0.14, alcW, 0.03, H, MAT.floorWood);
    addV4(out, origin, yaw, "Box", side * (W / 2 - 0.02), 0, 0.03, 0.04, D - 0.06, H, MAT.floorWood);
    addV4(out, origin, yaw, "Box", ax, 0, 0.03, alcW, D - 0.08, 0.44, MAT.floorWoodAlt);
    shelfYs.forEach((sy, si) => {
      addV4(out, origin, yaw, "Box", ax, sy, 0.03, alcW, 0.34, 0.032, MAT.floorWoodAlt);
      addV4(out, origin, yaw, "Box", ax, sy - 0.012, 0.12, alcW - 0.04, 0.022, 0.012, MAT.glow);
      if (lived >= si + 1) {
        if (si === 0) addCyl(out, origin, yaw, ax - 0.12, sy + 0.032, 0.04, 0.11, 0.2, MAT.plaster);
        if (si === 1 && high) addV4(out, origin, yaw, "Box", ax - 0.1, sy + 0.032, 0.03, 0.16, 0.17, 0.24, MAT.fabric);
        if (si === 2) addCyl(out, origin, yaw, ax, sy + 0.032, 0.04, 0.12, 0.16, MAT.plaster);
        if (si === 3) addSphere(out, origin, yaw, ax, sy + 0.032, 0.04, 0.16, 0.14, 0.16, MAT.plaster);
      }
    });
  }
  return out;
}

export function generateCabinet(item) {
  const out = [];
  const origin = originOf(item);
  const yaw = item.yaw || 0;
  const W = clamp(item.width || 1.32, 0.8, 3.2);
  const H = 2.36;
  const D = 0.46;
  const ft = 0.036;
  const lived = livedOf(item);
  const high = highOf(item);
  const bays = Math.max(1, Math.round(W / 0.66));
  addV4(out, origin, yaw, "Box", 0, 0, 0, W - 0.04, D - 0.04, 0.1, MAT.walnutX);
  addV4(out, origin, yaw, "Box", 0, 0.1, 0, W, D, 0.035, MAT.walnutX);
  addV4(out, origin, yaw, "Box", 0, H - 0.04, 0, W + 0.04, D + 0.03, 0.04, MAT.walnutX);
  addV4(out, origin, yaw, "Box", 0, 0.135, -D / 2 + 0.012, W - 0.04, 0.024, H - 0.175, MAT.walnut);
  for (const sx of [-W / 2 + ft / 2, W / 2 - ft / 2]) {
    for (const sz of [-D / 2 + ft / 2, D / 2 - ft / 2]) addV4(out, origin, yaw, "Box", sx, 0.135, sz, ft, ft, H - 0.175, MAT.walnut);
  }
  for (const sx of [-W / 2 + 0.015, W / 2 - 0.015]) addV4(out, origin, yaw, "Box", sx, 0.15, 0, 0.012, D - 2 * ft, H - 0.21, MAT.glass);
  const dw = (W - 2 * ft - 0.01) / bays;
  for (let b = 0; b < bays; b++) {
    const dx = -W / 2 + ft + dw / 2 + b * dw;
    const fz = D / 2 - 0.012;
    addV4(out, origin, yaw, "Box", dx - dw / 2 + 0.018, 0.14, fz, 0.036, 0.024, H - 0.18, MAT.walnut);
    addV4(out, origin, yaw, "Box", dx + dw / 2 - 0.018, 0.14, fz, 0.036, 0.024, H - 0.18, MAT.walnut);
    addV4(out, origin, yaw, "Box", dx, 0.14, fz, dw, 0.024, 0.04, MAT.walnutX);
    addV4(out, origin, yaw, "Box", dx, H - 0.08, fz, dw, 0.024, 0.04, MAT.walnutX);
    addV4(out, origin, yaw, "Box", dx, 0.18, fz, dw - 0.072, 0.01, H - 0.26, MAT.glass);
    addV4(out, origin, yaw, "Box", dx + (b < bays / 2 ? 0.03 : -0.03), 0.96, fz + 0.024, 0.014, 0.024, 0.36, MAT.copper);
  }
  if (high) {
    for (const sx of [-W / 2 + ft + 0.012, W / 2 - ft - 0.012]) addV4(out, origin, yaw, "Box", sx, 0.15, D / 2 - 0.055, 0.014, 0.014, H - 0.21, MAT.glow);
  }
  const shelfYs = [0.56, 1.0, 1.44, 1.88];
  shelfYs.forEach((sy, si) => {
    addV4(out, origin, yaw, "Box", 0, sy, -0.01, W - 2 * ft - 0.01, D - 0.08, 0.024, MAT.walnutX);
    if (high) addV4(out, origin, yaw, "Box", 0, sy - 0.01, D / 2 - 0.08, W - 2 * ft - 0.04, 0.014, 0.01, MAT.glow);
    if (lived >= si + 1) {
      const yTop = sy + 0.024;
      if (si === 0) addV4(out, origin, yaw, "Box", -W * 0.2, yTop, 0, 0.24, 0.18, 0.03, MAT.plaster);
      if (si === 1) addCyl(out, origin, yaw, W * 0.18, yTop, -0.02, 0.11, 0.24, MAT.plaster);
      if (si === 2) addSphere(out, origin, yaw, -W * 0.16, yTop, 0, 0.14, 0.14, 0.14, MAT.plaster);
      if (si === 3) addCyl(out, origin, yaw, -W * 0.14, yTop, 0, 0.14, 0.18, MAT.plaster);
    }
  });
  return out;
}

export function generateMezzanine(item) {
  const out = [];
  const origin = originOf(item);
  const yaw = item.yaw || 0;
  const ySlab = 2.55;
  const slabT = 0.34;
  const railH = 1.05;
  const high = highOf(item);
  addV4(out, origin, yaw, "Box", -0.55, ySlab, 0.1, 3.7, 3.0, slabT, MAT.plaster);
  addV4(out, origin, yaw, "Box", 1.85, ySlab, -0.45, 1.1, 1.9, slabT, MAT.plaster);
  addCyl(out, origin, yaw, -2.1, 0, -1.1, 0.24, ySlab, MAT.plaster);
  addCyl(out, origin, yaw, 2.1, 0, -1.1, 0.24, ySlab, MAT.plaster);
  addV4(out, origin, yaw, "Box", -0.55, ySlab - 0.015, 1.54, 3.7, 0.035, 0.018, MAT.glow);
  addV4(out, origin, yaw, "Box", -0.55, ySlab + slabT, 1.54, 3.7, 0.045, 0.055, MAT.metalAlt);
  addV4(out, origin, yaw, "Box", -0.55, ySlab + slabT + 0.055, 1.54, 3.68, 0.018, railH - 0.08, MAT.glass);
  addV4(out, origin, yaw, "Box", -0.55, ySlab + slabT + railH - 0.025, 1.54, 3.7, 0.04, 0.025, MAT.metalAlt);
  addV4(out, origin, yaw, "Box", 2.34, ySlab - 0.015, -0.45, 0.035, 1.9, 0.018, MAT.glow);
  addV4(out, origin, yaw, "Box", 2.34, ySlab + slabT, -0.45, 0.045, 1.9, 0.055, MAT.metalAlt);
  addV4(out, origin, yaw, "Box", 2.34, ySlab + slabT + 0.055, -0.45, 0.018, 1.88, railH - 0.08, MAT.glass);
  addV4(out, origin, yaw, "Box", 2.34, ySlab + slabT + railH - 0.025, -0.45, 0.04, 1.9, 0.025, MAT.metalAlt);
  const ccx = 1.3;
  const ccz = 0.5;
  const R = 1.1;
  const nArc = high ? 7 : 4;
  const da = 90 / nArc;
  for (let i = 0; i < nArc; i++) {
    const aDeg = (i + 0.5) * da;
    const a = (aDeg * Math.PI) / 180;
    const segYaw = ((Math.atan2(-Math.cos(a), -Math.sin(a)) * 180) / Math.PI + 360) % 360;
    const chord = 2 * R * Math.sin((da * Math.PI) / 360) + 0.04;
    addV4(out, origin, yaw, "Box", ccx + (R / 2) * Math.cos(a), ySlab, ccz + (R / 2) * Math.sin(a), chord, R, slabT, MAT.plaster, segYaw);
    const rLed = R - 0.06;
    const cLed = 2 * rLed * Math.sin((da * Math.PI) / 360) + 0.02;
    const lx = ccx + rLed * Math.cos(a);
    const lz = ccz + rLed * Math.sin(a);
    addV4(out, origin, yaw, "Box", lx, ySlab - 0.015, lz, cLed, 0.035, 0.018, MAT.glow, segYaw);
    addV4(out, origin, yaw, "Box", lx, ySlab + slabT, lz, cLed + 0.01, 0.045, 0.055, MAT.metalAlt, segYaw);
    addV4(out, origin, yaw, "Box", lx, ySlab + slabT + 0.055, lz, cLed, 0.018, railH - 0.08, MAT.glass, segYaw);
    addV4(out, origin, yaw, "Box", lx, ySlab + slabT + railH - 0.025, lz, cLed + 0.01, 0.04, 0.025, MAT.metalAlt, segYaw);
  }
  return out;
}

export function generateStair(item) {
  const out = [];
  const origin = originOf(item);
  const yaw = item.yaw || 0;
  const height = clamp(item.height || 2.1, 1.05, 3.5);
  const rise = 0.175;
  const nSteps = Math.max(4, Math.round(height / rise));
  const run = 0.29;
  const treadW = 1.32;
  const treadD = 0.34;
  const treadT = 0.085;
  const wallT = 0.28;
  const totalRun = nSteps * run + 0.7;
  const wallH = nSteps * rise + 1.15;
  const x0 = -totalRun / 2 + 0.35;
  const high = highOf(item);
  addV4(out, origin, yaw, "Box", 0, 0, -treadW / 2 - wallT / 2, totalRun, wallT, wallH, MAT.marble);
  for (let i = 0; i < nSteps; i++) {
    const yBot = (i + 1) * rise - treadT;
    const xc = x0 + i * run;
    addV4(out, origin, yaw, "BoxCh", xc, yBot, 0, treadD, treadW, treadT, MAT.concrete);
    if (high) addV4(out, origin, yaw, "Box", xc - treadD / 2 + 0.035, yBot - 0.012, 0, 0.026, treadW - 0.06, 0.012, MAT.glow);
  }
  const gz = treadW / 2 - 0.02;
  for (let i = 0; i < nSteps; i += 2) {
    const yBot = (i + 1) * rise;
    const xc = x0 + (i + 0.5) * run;
    addV4(out, origin, yaw, "Box", xc, yBot, gz, run * 2 + 0.04, 0.018, 0.98, MAT.glass);
    addV4(out, origin, yaw, "Box", xc, yBot + 0.98, gz, run * 2 + 0.05, 0.042, 0.028, MAT.metalAlt);
  }
  return out;
}

export function generateSteps(item) {
  const out = [];
  const origin = originOf(item);
  const yaw = item.yaw || 0;
  const width = clamp(item.width || 4.2, 2.2, 6.5);
  const depth = clamp(item.depth || 2.8, 1.6, 4.5);
  const steps = Math.max(2, Math.min(6, Math.round(item.steps || 3)));
  const lived = livedOf(item);
  const rise = 0.14;
  for (let i = 0; i < steps; i++) {
    const w = width - i * (width * 0.19);
    const d = depth - i * (depth * 0.23);
    const y0 = i * rise;
    const zc = -depth / 2 + d / 2;
    const lip = 0.055;
    addV4(out, origin, yaw, "Box", 0, y0, zc - 0.02, w - 0.1, d - 0.06, rise - lip, MAT.concrete);
    addV4(out, origin, yaw, "BoxCh", 0, y0 + rise - lip, zc, w, d, lip, MAT.concrete);
    const ledY = y0 + rise - lip - 0.014;
    addV4(out, origin, yaw, "Box", 0, ledY, zc + d / 2 - 0.022, w - 0.04, 0.024, 0.014, MAT.glow);
    addV4(out, origin, yaw, "Box", -w / 2 + 0.022, ledY, zc, 0.024, d - 0.04, 0.014, MAT.glow);
    addV4(out, origin, yaw, "Box", w / 2 - 0.022, ledY, zc, 0.024, d - 0.04, 0.014, MAT.glow);
  }
  if (lived >= 3) {
    addV4(out, origin, yaw, "Box", width * 0.36, rise, depth * 0.24, 0.9, 0.78, 0.04, MAT.concrete);
    addProp(out, origin, yaw, "plant_1", width * 0.33, rise + 0.04, depth * 0.22);
    if (lived >= 5) addProp(out, origin, yaw, "plant_2", width * 0.4, rise + 0.04, depth * 0.27);
  }
  return out;
}

export function generateTray(item) {
  const out = [];
  const origin = originOf(item);
  const yaw = item.yaw || 0;
  const W = clamp(item.width || 4.4, 2.2, 8);
  const D = clamp(item.depth || 3.6, 2.0, 7);
  const lived = livedOf(item);
  const high = highOf(item);
  const ySoffit = 0;
  const soffitH = 0.24;
  const border = Math.min(0.56, Math.min(W, D) * 0.16);
  const innerW = W - 2 * border;
  const innerD = D - 2 * border;
  addV4(out, origin, yaw, "Box", 0, ySoffit + soffitH, 0, W, D, 0.1, MAT.plaster);
  addV4(out, origin, yaw, "Box", 0, ySoffit, -D / 2 + border / 2, W, border, soffitH, MAT.plaster);
  addV4(out, origin, yaw, "Box", 0, ySoffit, D / 2 - border / 2, W, border, soffitH, MAT.plaster);
  addV4(out, origin, yaw, "Box", -W / 2 + border / 2, ySoffit, 0, border, innerD, soffitH, MAT.plaster);
  addV4(out, origin, yaw, "Box", W / 2 - border / 2, ySoffit, 0, border, innerD, soffitH, MAT.plaster);
  const lip = 0.08;
  addV4(out, origin, yaw, "Box", 0, ySoffit, -innerD / 2 + lip / 2, innerW, lip, 0.045, MAT.plaster);
  addV4(out, origin, yaw, "Box", 0, ySoffit, innerD / 2 - lip / 2, innerW, lip, 0.045, MAT.plaster);
  addV4(out, origin, yaw, "Box", -innerW / 2 + lip / 2, ySoffit, 0, lip, innerD - 2 * lip, 0.045, MAT.plaster);
  addV4(out, origin, yaw, "Box", innerW / 2 - lip / 2, ySoffit, 0, lip, innerD - 2 * lip, 0.045, MAT.plaster);
  const ledY = ySoffit + 0.048;
  addV4(out, origin, yaw, "Box", 0, ledY, -innerD / 2 + 0.025, innerW - 0.02, 0.028, 0.022, MAT.glow);
  addV4(out, origin, yaw, "Box", 0, ledY, innerD / 2 - 0.025, innerW - 0.02, 0.028, 0.022, MAT.glow);
  addV4(out, origin, yaw, "Box", -innerW / 2 + 0.025, ledY, 0, 0.028, innerD - 0.06, 0.022, MAT.glow);
  addV4(out, origin, yaw, "Box", innerW / 2 - 0.025, ledY, 0, 0.028, innerD - 0.06, 0.022, MAT.glow);
  if (high) {
    for (const dx of [-W / 2 + border / 2, W / 2 - border / 2]) {
      for (const dz of [-D / 2 + border / 2, D / 2 - border / 2]) {
        addCyl(out, origin, yaw, dx, ySoffit - 0.008, dz, 0.11, 0.012, MAT.metalAlt);
        addCyl(out, origin, yaw, dx, ySoffit - 0.01, dz, 0.08, 0.01, MAT.glow);
      }
    }
  }
  if (lived >= 2) {
    addCyl(out, origin, yaw, 0, ySoffit + soffitH - 0.04, 0, 0.18, 0.04, MAT.copper);
    addCyl(out, origin, yaw, 0, ySoffit - 0.36, 0, 0.024, 0.6, MAT.copper);
    const globes = lived >= 4 ? 7 : 3;
    for (let i = 0; i < globes; i++) {
      const a = (i / globes) * Math.PI * 2;
      const gx = Math.cos(a) * 0.16;
      const gz = Math.sin(a) * 0.16;
      addSphere(out, origin, yaw, gx, ySoffit - 0.52, gz, 0.16, 0.16, 0.16, MAT.glass);
      addSphere(out, origin, yaw, gx, ySoffit - 0.47, gz, 0.06, 0.06, 0.06, MAT.glow);
    }
  }
  return out;
}

export function generateV4Item(item) {
  if (item.type === "bookshelf") return generateV4Bookshelf(item);
  if (item.type === "lsofa") return generateLSofa(item);
  if (item.type === "linensofa") return generateLinenSofa(item);
  if (item.type === "curvedsofa") return generateCurvedSofa(item);
  if (item.type === "marble") return generateMarbleTable(item);
  if (item.type === "tvwall") return generateTvWall(item);
  if (item.type === "cabinet") return generateCabinet(item);
  if (item.type === "mezzanine") return generateMezzanine(item);
  if (item.type === "stair") return generateStair(item);
  if (item.type === "steps") return generateSteps(item);
  if (item.type === "tray") return generateTray(item);
  return null;
}
