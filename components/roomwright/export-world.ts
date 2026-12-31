import { generateItem } from "../../js/generate.js";
import { yawFromDir } from "../../js/transform.js";
import { serializeWorld, parseWorld, DEFAULT_AMBIENT } from "../../js/world.js";
import type { RwItem, RwPlatform } from "./store";
import type { FurnitureItem, InteriorWall, RoomLayout } from "../room-organizer/lib/types";

function storeyHeight(floor: { height?: number } | undefined): number {
  return floor?.height ?? 3;
}

function floorElevation(floors: readonly { height?: number }[], index: number): number {
  let y = 0;
  const top = Math.min(index, floors.length);
  for (let i = 0; i < top; i++) y += storeyHeight(floors[i]);
  return y;
}

const WALL_T = 0.16;
const OVERLAP = 0.008;

type Box = {
  n: string;
  p: number[];
  r: number[];
  s: number[];
  c: number[];
  m: string;
};

function clean(n: number): number {
  const rounded = Math.round(n * 1000) / 1000;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function box(cx: number, bottom: number, cz: number, w: number, d: number, h: number, yaw: number, color: number[], mat: string): Box {
  return { n: "Box", p: [clean(cx), clean(bottom), clean(cz)], r: [270, clean(yaw), 0], s: [clean(w), clean(d), clean(h)], c: color, m: mat };
}

function hex(color: string | undefined, fallback: number[]): number[] {
  if (!color || !/^#?[0-9a-fA-F]{6}$/.test(color)) return fallback;
  const raw = color.replace("#", "");
  return [parseInt(raw.slice(0, 2), 16) / 255, parseInt(raw.slice(2, 4), 16) / 255, parseInt(raw.slice(4, 6), 16) / 255];
}

const PLASTER = [0.93, 0.89, 0.82];
const TERRACOTTA = [0.72, 0.4, 0.28];
const OATMEAL = [0.84, 0.78, 0.68];
const WALNUT = [0.42, 0.28, 0.18];

type Opening = { along: number; width: number; sill: number; height: number };

function wallBoxes(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  baseY: number,
  height: number,
  openings: Opening[],
  color: number[],
): Box[] {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz);
  if (len < 0.05) return [];
  const yaw = yawFromDir(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  const pad = WALL_T / 2 + OVERLAP;
  const cuts = openings
    .map((op) => ({
      x0: Math.max(0.02, op.along - op.width / 2),
      x1: Math.min(len - 0.02, op.along + op.width / 2),
      y0: op.sill,
      y1: op.sill + op.height,
    }))
    .filter((cut) => cut.x1 - cut.x0 > 0.05)
    .sort((a, b) => a.x0 - b.x0);

  const spans: { a: number; b: number; y0: number; y1: number }[] = [];
  let cursor = -pad;
  const end = len + pad;
  if (!cuts.length) spans.push({ a: cursor, b: end, y0: 0, y1: height });
  else {
    for (const cut of cuts) {
      if (cut.x0 > cursor + 0.01) spans.push({ a: cursor, b: cut.x0, y0: 0, y1: height });
      if (cut.y0 > 0.02) spans.push({ a: cut.x0, b: cut.x1, y0: 0, y1: cut.y0 });
      if (cut.y1 < height - 0.02) spans.push({ a: cut.x0, b: cut.x1, y0: cut.y1, y1: height });
      cursor = cut.x1;
    }
    if (end > cursor + 0.01) spans.push({ a: cursor, b: end, y0: 0, y1: height });
  }

  return spans
    .filter((span) => span.b - span.a > 0.02 && span.y1 - span.y0 > 0.02)
    .map((span) => {
      const mid = (span.a + span.b) / 2;
      return box(x1 + ux * mid, baseY + span.y0, z1 + uz * mid, span.b - span.a, WALL_T, span.y1 - span.y0, yaw, color, "plaster_1");
    });
}

function openingsOnWall(items: FurnitureItem[], x1: number, z1: number, x2: number, z2: number): Opening[] {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const len = Math.hypot(dx, dz) || 1;
  const out: Opening[] = [];
  for (const item of items) {
    if (item.type !== "door" && item.type !== "window") continue;
    const px = item.position?.x ?? 0;
    const pz = item.position?.z ?? 0;
    const t = ((px - x1) * dx + (pz - z1) * dz) / (len * len);
    if (t < -0.02 || t > 1.02) continue;
    const dist = Math.hypot(px - (x1 + dx * t), pz - (z1 + dz * t));
    if (dist > 0.45) continue;
    const door = item.type === "door";
    out.push({
      along: Math.max(0, Math.min(len, t * len)),
      width: item.width || (door ? 0.9 : 1.2),
      sill: door ? 0 : (item.sillHeight ?? 0.9),
      height: item.height || (door ? 2.1 : 1.2),
    });
  }
  return out;
}

function shellWalls(layout: RoomLayout): { x1: number; z1: number; x2: number; z2: number }[] {
  const hw = layout.width / 2;
  const hd = layout.height / 2;
  return [
    { x1: -hw, z1: -hd, x2: hw, z2: -hd },
    { x1: hw, z1: -hd, x2: hw, z2: hd },
    { x1: hw, z1: hd, x2: -hw, z2: hd },
    { x1: -hw, z1: hd, x2: -hw, z2: -hd },
  ];
}

function roofBoxes(layout: RoomLayout, baseY: number): Box[] {
  const style = layout.roof?.style ?? "none";
  if (style === "none") return [];
  const hw = layout.width / 2 + 0.25;
  const hd = layout.height / 2 + 0.25;
  const color = hex(layout.roof?.color, WALNUT);
  if (style === "flat") return [box(0, baseY, 0, hw * 2, hd * 2, 0.12, 0, color, "plaster_1")];
  const rise = Math.min(layout.width, layout.height) * 0.28;
  const pitch = (Math.atan2(rise, hd) * 180) / Math.PI;
  const slope = Math.hypot(hd, rise);
  return [
    { ...box(0, baseY, -hd / 2, hw * 2, slope, 0.08, 0, color, "plaster_1"), r: [270 - pitch, 0, 0] },
    { ...box(0, baseY, hd / 2, hw * 2, slope, 0.08, 180, color, "plaster_1"), r: [270 - pitch, 180, 0] },
  ];
}

export function exportRoomwrightWorld(layout: RoomLayout, items: RwItem[], platforms: RwPlatform[], foundation: number) {
  const groups: { n: string; objects: unknown[] }[] = [];
  layout.floors.forEach((floor, index) => {
    const baseY = floorElevation(layout.floors, index) + foundation;
    const height = Math.max(2.4, storeyHeight(floor) - 0.2);
    const wallColor = hex(floor.wallColors?.north, PLASTER);
    const objects: Box[] = [];
    const inset = WALL_T / 2 - 0.004;
    objects.push(
      box(0, baseY, 0, layout.width - inset * 2, layout.height - inset * 2, 0.04, 0, hex(floor.floorColor, OATMEAL), "Fabric_Carpet"),
    );
    const walls = [...shellWalls(layout), ...(floor.interiorWalls ?? [])];
    for (const wall of walls) {
      objects.push(...wallBoxes(wall.x1, wall.z1, wall.x2, wall.z2, baseY + 0.04, height, openingsOnWall(floor.items, wall.x1, wall.z1, wall.x2, wall.z2), wallColor));
    }
    if (foundation > 0.01 && index === 0) {
      objects.push(box(0, 0, 0, layout.width + 0.08, layout.height + 0.08, foundation, 0, TERRACOTTA, "plaster_1"));
    }
    groups.push({ n: "group", objects });
  });

  const top = floorElevation(layout.floors, layout.floors.length) + foundation;
  const roof = roofBoxes(layout, top);
  if (roof.length) groups.push({ n: "group", objects: roof });

  for (const platform of platforms) {
    const y = floorElevation(layout.floors, platform.level) + foundation;
    groups.push({
      n: "group",
      objects: [box(platform.x, y, platform.z, platform.w, platform.d, platform.height, 0, OATMEAL, "plaster_1")],
    });
  }

  for (const item of items) {
    const y = floorElevation(layout.floors, item.level) + foundation;
    const parts = generateItem({ ...item, baseY: y }) || [];
    groups.push({ n: "group", objects: parts });
  }

  return {
    respawn: { p: [0, foundation, layout.height / 2 + 2.2], r: 3.1416 },
    ambient: DEFAULT_AMBIENT.slice(),
    oceanlevel: 0.0,
    weather: "Sunny",
    valuetype: "float",
    objects: groups,
    roomwright: { version: 4, items, platforms, foundation },
  };
}

export function downloadRoomwrightWorld(world: unknown, filename = "roomwright.world"): void {
  const blob = new Blob([serializeWorld(world)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function importRoomwrightWorld(text: string): { items: RwItem[]; platforms: RwPlatform[]; foundation: number } | null {
  const parsed = parseWorld(text) as { roomwright?: { items?: RwItem[]; platforms?: RwPlatform[]; foundation?: number } };
  if (!parsed.roomwright) return null;
  return {
    items: parsed.roomwright.items ?? [],
    platforms: parsed.roomwright.platforms ?? [],
    foundation: parsed.roomwright.foundation ?? 0,
  };
}

export function wallSegmentCount(walls: InteriorWall[] | undefined): number {
  return (walls ?? []).filter((wall) => Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1) >= 0.05).length;
}
