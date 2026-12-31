import { PACK_ITEMS } from "./pack_data.js";
import { localToWorld } from "./transform.js";
import { livedInWorldParts } from "./placement.js";
import { generateModularParts, modularSpec } from "./modular.js";

export const PACK_BY_ID = new Map(PACK_ITEMS.map((item) => [item.id, item]));

export function packItem(id) {
  return PACK_BY_ID.get(id) || null;
}

export function packTemplate(item) {
  const pack = packItem(item.type);
  if (!pack) return null;
  return item.detail === "low" ? pack.low : pack.high;
}

export function templateBounds(tpl) {
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  let y1 = 0;
  for (const part of tpl.parts || []) {
    if (!part.p || !part.s) continue;
    const hx = Math.abs(part.s[0]) / 2;
    const hz = Math.abs(part.s[1]) / 2;
    x0 = Math.min(x0, part.p[0] - hx);
    x1 = Math.max(x1, part.p[0] + hx);
    z0 = Math.min(z0, part.p[2] - hz);
    z1 = Math.max(z1, part.p[2] + hz);
    y1 = Math.max(y1, part.p[1] + Math.abs(part.s[2]));
  }
  if (!Number.isFinite(x0)) return { w: tpl.w, d: tpl.d, h: tpl.h };
  return { w: Math.max(0.08, x1 - x0), d: Math.max(0.08, z1 - z0), h: Math.max(0.04, y1) };
}

export function packFootprint(item) {
  const tpl = packTemplate(item);
  if (!tpl) return null;
  return templateBounds(tpl);
}

function isShowroomWall(part) {
  if (!part?.s || part.n !== "Box" || part.m !== "plaster_1") return false;
  const depth = Math.abs(part.s[1]);
  const height = Math.abs(part.s[2]);
  const width = Math.abs(part.s[0]);
  return depth >= 0.14 && height >= 0.28 && width >= 0.24;
}

function isArchFiller(part) {
  if (!part?.s || !part.p || part.n !== "Box" || part.m !== "plaster_1") return false;
  if (Math.abs((part.r?.[0] ?? 270) - 270) > 1) return false;
  return part.s[1] >= 0.14 && part.s[0] < 0.5 && part.s[2] > 0.04 && part.p[1] > 1.2;
}

export function archProfile(pack) {
  const parts = pack?.high?.parts || [];
  const curve = parts.filter((part) => part.p && part.r && part.s && Math.abs((part.r[0] ?? 270) - 270) > 4 && Math.abs(part.s[2]) < 0.28);
  if (curve.length < 6) return null;
  const spring = Math.min(...curve.map((part) => part.p[1]));
  const radius = Math.max(...curve.map((part) => Math.abs(part.p[0]))) - 0.01;
  if (!(radius > 0.2)) return null;
  const samples = curve
    .map((part) => ({ x: part.p[0], y: part.p[1] - Math.abs(part.s?.[1] || 0.04) * 0.15 }))
    .sort((a, b) => a.x - b.x);
  const sillPart = parts.find((part) => part.m === "MarbleToronto" && part.s && part.s[2] < 0.06);
  const sill = pack.family === "windows" ? 0.85 : pack.opening === "niche" || pack.family === "niches" || pack.family === "arches" && /niche|shelving/.test(pack.id) ? Math.max(0.55, (sillPart?.p[1] || 0.7) - 0.04) : 0;
  return {
    width: Math.round(radius * 2 * 1000) / 1000,
    radius: Math.round(radius * 1000) / 1000,
    spring: Math.round(spring * 1000) / 1000,
    height: Math.round((spring + radius) * 1000) / 1000,
    sill,
    segments: Math.max(8, Math.round(curve.length / 2)),
    samples,
  };
}

export function wallPlaneZ(tpl) {
  const slabs = (tpl.parts || []).filter(isShowroomWall);
  if (!slabs.length) return 0;
  return slabs.reduce((sum, part) => sum + part.p[2], 0) / slabs.length;
}

export function faceYaw(inward) {
  return ((Math.atan2(inward[0], inward[1]) * 180) / Math.PI + 360) % 360;
}

function placePart(part, item) {
  const origin = [item.x, (item.baseY || 0) + (item.elev || 0), item.z];
  const yaw = item.yaw || 0;
  const next = { ...part };
  if (part.p) {
    const p = localToWorld(origin, yaw, part.p[0], -part.p[2], part.p[1]);
    next.p = p.map((n) => Math.round(n * 1000) / 1000);
  }
  if (part.r) next.r = [part.r[0], Math.round(((part.r[1] || 0) + yaw) * 1000) / 1000, part.r[2] || 0];
  return next;
}

export function generatePackItem(item) {
  const tpl = packTemplate(item);
  if (!tpl) return null;
  const modular = !item.trimOnly && !item.openingFit && modularSpec(item.type) ? generateModularParts(item, tpl.parts) : null;
  const source = modular || (item.trimOnly || item.openingFit
    ? tpl.parts.filter((part) => !isShowroomWall(part) && !(item.openingFit && isArchFiller(part)))
    : tpl.parts);
  const out = source.map((part) => {
    const placed = placePart(part, item);
    if (item.openingFit && part.r && part.s && Math.abs((part.r[0] ?? 270) - 270) > 4 && Math.abs(part.s[2]) < 0.28) placed._archReveal = true;
    return placed;
  });
  const level = Math.max(0, Math.min(5, item.livedIn ?? 0));
  const family = packItem(item.type)?.family || "";
  const hostFamily = !["styling", "vignette", "row09_rugs", "row11_curtains_towels_basket", "row06_planters_core", "row07_planters_stands_trees", "doors", "windows", "arches", "panelling", "cornices", "niches", "stairs", "columns_beams"].includes(family);
  if (level > 0 && packItem(item.type)?.role === "place" && hostFamily) {
    out.push(...livedInWorldParts(item, source, level));
  }
  return out;
}

const SOFT = {
  cushion: "cushions_trio_villa",
  bolster: "cushions_bolster_pair",
  throw: "throw_draped_arm",
};

function recipeFor(pack) {
  const family = pack.family;
  if (family === "sofas" || family === "armchairs" || family === "ottomans") {
    return [
      { id: SOFT.cushion, x: -0.55, z: 0.04, y: 0.43 },
      { id: SOFT.bolster, x: 0.5, z: 0.02, y: 0.43 },
      { id: SOFT.throw, x: 0.85, z: 0.1, y: 0.4 },
      { id: "style_8", x: -0.15, z: 0.16, y: 0.43 },
      { id: "style_33", x: 0.12, z: -0.08, y: 0.43 },
    ];
  }
  if (family === "bookshelves" || family === "media_units") {
    return [
      { id: "style_10", x: -0.28, z: 0.02, y: 0.42 },
      { id: "style_8", x: 0.22, z: 0.02, y: 0.42 },
      { id: "style_12", x: -0.22, z: 0.02, y: 0.92 },
      { id: "style_19", x: 0.26, z: 0.0, y: 0.92 },
      { id: "style_28", x: 0.0, z: 0.0, y: 1.4 },
    ];
  }
  if (family === "beds" || family === "row10_bedding") {
    return [
      { id: SOFT.cushion, x: -0.4, z: -0.55, y: 0.52 },
      { id: SOFT.cushion, x: 0.4, z: -0.55, y: 0.52 },
      { id: "throw_draped_bed", x: 0, z: 0.45, y: 0.48 },
      { id: "style_10", x: 0.7, z: 0.1, y: 0.5 },
      { id: SOFT.bolster, x: 0, z: -0.35, y: 0.54 },
    ];
  }
  const surface = Math.max(0.32, Math.min(0.78, templateBounds(pack.high).h));
  return [
    { id: "style_3", x: -0.16, z: 0.02, y: surface },
    { id: "style_10", x: -0.16, z: 0.02, y: surface + 0.06 },
    { id: "style_19", x: 0.2, z: -0.06, y: surface },
    { id: "style_28", x: 0.22, z: 0.12, y: surface },
    { id: "style_45", x: -0.02, z: -0.14, y: surface },
  ];
}

function livedInParts(item, tpl, level) {
  const pack = packItem(item.type);
  const recipe = recipeFor(pack);
  const seed = (item.seed ?? 1) >>> 0;
  const flip = seed % 2 === 0 ? 1 : -1;
  const out = [];
  for (let i = 0; i < Math.min(level, recipe.length); i++) {
    const step = recipe[i];
    const pick = packItem(step.id);
    if (!pick) continue;
    const acc = item.detail === "low" ? pick.low : pick.high;
    const lx = step.x * flip;
    const lz = step.z;
    const host = {
      ...item,
      elev: (item.elev || 0) + step.y,
      yaw: (item.yaw || 0) + ((seed + i) % 5) - 2,
    };
    const shift = localToWorld([item.x, 0, item.z], item.yaw || 0, lx, -lz, 0);
    for (const part of acc.parts) {
      const placed = placePart(part, host);
      if (placed.p) {
        placed.p = [placed.p[0] + (shift[0] - item.x), placed.p[1], placed.p[2] + (shift[2] - item.z)];
      }
      placed._acc = true;
      out.push(placed);
    }
  }
  return out;
}

export function openingSize(pack) {
  const name = pack.name.toLowerCase();
  if (pack.family === "doors") return { width: name.includes("double") ? 1.8 : 1.0, height: 2.15, sill: 0 };
  const arch = archProfile(pack);
  if (arch) return { width: arch.width, height: arch.height, sill: arch.sill, arch };
  if (pack.family === "windows") return { width: Math.min(1.8, Math.max(0.8, pack.high.w)), height: 1.25, sill: 0.9 };
  if (pack.family === "arches") return { width: Math.min(1.6, Math.max(0.9, pack.high.w * 0.7)), height: 2.2, sill: 0 };
  return { width: Math.min(1.4, Math.max(0.7, pack.high.w * 0.6)), height: 1.4, sill: 0.7 };
}

function architectureSection(family) {
  if (family === "doors") return "doors";
  if (family === "windows") return "windows";
  if (family === "arches" || family === "niches") return "arches";
  if (family === "panelling" || family === "cornices") return "trim";
  if (family === "stairs") return "stairs";
  return "columns";
}

export function catalogueFromPack() {
  return PACK_ITEMS.map((item) => ({
    type: item.id,
    cat: item.cat === "architecture" ? "build" : "live",
    part: item.cat === "architecture" ? "architecture" : item.cat,
    sub: item.cat === "architecture" ? architectureSection(item.family) : item.family,
    name: item.name,
    blurb: item.role === "opening" ? "Cuts the wall" : item.role === "paint" ? "Runs the wall face" : item.family.replaceAll("_", " "),
    rooms: item.cat === "dining" ? ["dining", "kitchen"] : [item.cat],
    pack: true,
  }));
}
