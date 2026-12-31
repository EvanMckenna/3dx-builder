import { PACK_ITEMS } from "./pack_data.js";
import { localToWorld } from "./transform.js";

export const PACK_BY_ID = new Map(PACK_ITEMS.map((item) => [item.id, item]));

export function packItem(id) {
  return PACK_BY_ID.get(id) || null;
}

export function packTemplate(item) {
  const pack = packItem(item.type);
  if (!pack) return null;
  return item.detail === "low" ? pack.low : pack.high;
}

export function packFootprint(item) {
  const tpl = packTemplate(item);
  if (!tpl) return null;
  return { w: tpl.w, d: tpl.d, h: tpl.h };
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
  const source = item.trimOnly
    ? tpl.parts.filter((part) => !(part.n === "Box" && part.s && part.s[2] >= 2.2 && part.s[1] >= 0.14))
    : tpl.parts;
  const out = source.map((part) => placePart(part, item));
  const level = Math.max(0, Math.min(5, item.livedIn ?? 0));
  if (level > 0 && packItem(item.type)?.role === "place" && !["styling", "vignette"].includes(packItem(item.type).family)) {
    out.push(...livedInParts(item, tpl, level));
  }
  return out;
}

const STYLE_POOL = PACK_ITEMS.filter((item) => item.family === "styling" && item.high.h < 0.42 && item.high.w < 0.55);

function livedInParts(item, tpl, level) {
  const seed = (item.seed ?? 1) >>> 0;
  const out = [];
  const count = Math.min(STYLE_POOL.length, level);
  for (let i = 0; i < count; i++) {
    const pick = STYLE_POOL[(seed + i * 7) % STYLE_POOL.length];
    const acc = item.detail === "low" ? pick.low : pick.high;
    const x = ((i % 3) - 1) * Math.min(0.28, tpl.w * 0.22);
    const z = (i < 3 ? -1 : 1) * Math.min(0.12, tpl.d * 0.16);
    const host = {
      ...item,
      x: item.x,
      z: item.z,
      elev: (item.elev || 0) + Math.min(0.42, Math.max(0.28, tpl.h * 0.55)),
      yaw: (item.yaw || 0) + ((seed + i) % 7) - 3,
    };
    for (const part of acc.parts) {
      const placed = placePart(part, host);
      if (placed.p) {
        const shifted = localToWorld([item.x, 0, item.z], item.yaw || 0, x, -z, 0);
        placed.p = [placed.p[0] + (shifted[0] - item.x), placed.p[1], placed.p[2] + (shifted[2] - item.z)];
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
  if (pack.family === "windows") return { width: Math.min(1.8, Math.max(0.8, pack.high.w)), height: 1.25, sill: 0.9 };
  if (pack.family === "arches") return { width: Math.min(1.6, Math.max(0.9, pack.high.w * 0.7)), height: 2.2, sill: 0 };
  return { width: Math.min(1.4, Math.max(0.7, pack.high.w * 0.6)), height: 1.4, sill: 0.7 };
}

export function catalogueFromPack() {
  return PACK_ITEMS.map((item) => ({
    type: item.id,
    cat: item.cat === "architecture" ? "build" : "live",
    part: item.cat === "architecture" ? (item.role === "paint" ? "trim" : item.role === "opening" ? "openings" : "stairs") : item.cat,
    sub: item.family,
    name: item.name,
    blurb: item.role === "opening" ? "Cuts the wall" : item.role === "paint" ? "Runs the wall face" : item.family.replaceAll("_", " "),
    rooms: item.cat === "dining" ? ["dining", "kitchen"] : [item.cat],
    pack: true,
  }));
}
