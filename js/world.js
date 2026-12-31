import { offsetObject, flattenObjects, countObjects } from "./transform.js";
import { generateRoom, generateItem, generatePlatform } from "./generate.js";

function stripMeta(obj) {
  const next = { ...obj };
  delete next._role;
  delete next._wall;
  delete next._archReveal;
  if (next.objects) next.objects = next.objects.map(stripMeta);
  return next;
}

export const DEFAULT_AMBIENT = [1.0, 1.0, 0.9, 1.0, 1.0, 0.8, 1.0, 1.0, 1.0, 1.0, 1.0];

export function buildSceneGroups(state) {
  const groups = [];
  for (const room of state.rooms) {
    groups.push({ n: "group", objects: generateRoom(room, null, state.rooms).map(stripMeta) });
  }
  for (const platform of state.platforms || []) {
    groups.push({ n: "group", objects: generatePlatform(platform).map(stripMeta) });
  }
  for (const item of state.items) {
    groups.push({ n: "group", objects: generateItem(item).map(stripMeta) });
  }
  if (state.imported?.length) {
    groups.push({ n: "group", objects: state.imported });
  }
  return groups;
}

export function buildPickables(state, view = null) {
  const list = [];
  const level = state.level || 0;
  for (const room of state.rooms) {
    if ((room.level || 0) !== level) continue;
    list.push({ kind: "room", id: room.id, objects: generateRoom(room, view, state.rooms), grey: false });
  }
  for (const platform of state.platforms || []) {
    if ((platform.level || 0) !== level) continue;
    list.push({ kind: "platform", id: platform.id, objects: generatePlatform(platform), grey: false });
  }
  for (const item of state.items) {
    if ((item.level || 0) !== level) continue;
    list.push({ kind: "item", id: item.id, objects: generateItem(item), grey: false });
  }
  if (state.imported?.length) {
    list.push({ kind: "import", id: "import", objects: state.imported, grey: true });
  }
  return list;
}

function worldBounds(objects) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const walk = (nodes) => {
    for (const obj of nodes || []) {
      if (obj?.n === "group") walk(obj.objects);
      else if (obj?.p) {
        const s = obj.s || [0, 0, 0];
        const hx = Math.max(Math.abs(s[0] || 0), Math.abs(s[1] || 0)) / 2;
        min[0] = Math.min(min[0], obj.p[0] - hx);
        min[1] = Math.min(min[1], obj.p[1]);
        min[2] = Math.min(min[2], obj.p[2] - hx);
        max[0] = Math.max(max[0], obj.p[0] + hx);
        max[1] = Math.max(max[1], obj.p[1] + Math.abs(s[2] || 0));
        max[2] = Math.max(max[2], obj.p[2] + hx);
      }
    }
  };
  walk(objects);
  if (!Number.isFinite(min[0])) return { min: [0, 0, 0], max: [0, 0, 0], center: [0, 0, 0] };
  return { min, max, center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2] };
}

function respawnInFront(bounds) {
  const round = (n) => Math.round(n * 1000) / 1000;
  const x = bounds.center[0];
  const z = bounds.min[2] - 2.2;
  return { p: [round(x), round(bounds.min[1]), round(z)], r: round(Math.atan2(bounds.center[0] - x, bounds.center[2] - z)) };
}

function floatLiteral(n) {
  if (!Number.isFinite(n)) throw new Error("World export contains a non-finite number.");
  const text = String(n);
  return text.includes(".") || /e/i.test(text) ? text : `${text}.0`;
}

function writeValue(value) {
  if (value == null) throw new Error("World export contains null.");
  if (typeof value === "number") return floatLiteral(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) return `[${value.map(writeValue).join(",")}]`;
  return `{${Object.keys(value).map((k) => `${JSON.stringify(k)}:${writeValue(value[k])}`).join(",")}}`;
}

export function serializeWorld(world) {
  return writeValue(world);
}

export function exportWorld(state, origin) {
  const groups = buildSceneGroups(state).map((g) => offsetObject(g, origin));
  return {
    respawn: respawnInFront(worldBounds(groups)),
    ambient: DEFAULT_AMBIENT.slice(),
    oceanlevel: 0.0,
    weather: "Sunny",
    valuetype: "float",
    objects: groups,
    roomwright: {
      version: 3,
      rooms: state.rooms,
      items: state.items,
      platforms: state.platforms || [],
      levelHeights: state.levelHeights || { 0: 2.8 },
    },
  };
}

function digitBoxes(n, x, z) {
  const strokes = {
    0: [[0, 0.7, 0.16, 0.04], [0, 0, 0.16, 0.04], [-0.06, 0.35, 0.04, 0.7], [0.06, 0.35, 0.04, 0.7]],
    1: [[0.02, 0.35, 0.04, 0.7]],
    2: [[0, 0.7, 0.16, 0.04], [0.06, 0.52, 0.04, 0.32], [0, 0.35, 0.16, 0.04], [-0.06, 0.18, 0.04, 0.32], [0, 0, 0.16, 0.04]],
    3: [[0, 0.7, 0.16, 0.04], [0.06, 0.35, 0.04, 0.7], [0, 0.35, 0.16, 0.04], [0, 0, 0.16, 0.04]],
    4: [[-0.06, 0.52, 0.04, 0.36], [0, 0.35, 0.16, 0.04], [0.06, 0.35, 0.04, 0.7]],
    5: [[0, 0.7, 0.16, 0.04], [-0.06, 0.52, 0.04, 0.32], [0, 0.35, 0.16, 0.04], [0.06, 0.18, 0.04, 0.32], [0, 0, 0.16, 0.04]],
    6: [[0, 0.7, 0.16, 0.04], [-0.06, 0.35, 0.04, 0.7], [0, 0.35, 0.16, 0.04], [0.06, 0.18, 0.04, 0.32], [0, 0, 0.16, 0.04]],
    7: [[0, 0.7, 0.16, 0.04], [0.06, 0.35, 0.04, 0.7]],
    8: [[0, 0.7, 0.16, 0.04], [0, 0.35, 0.16, 0.04], [0, 0, 0.16, 0.04], [-0.06, 0.35, 0.04, 0.7], [0.06, 0.35, 0.04, 0.7]],
    9: [[0, 0.7, 0.16, 0.04], [0, 0.35, 0.16, 0.04], [-0.06, 0.52, 0.04, 0.32], [0.06, 0.35, 0.04, 0.7], [0, 0, 0.16, 0.04]],
  };
  return (strokes[n] || strokes[0]).map(([dx, y, w, h]) => ({
    n: "Box",
    p: [x + dx, y, z],
    r: [270, 0, 0],
    s: [w, 0.02, h],
    c: [0.2, 0.2, 0.2],
    m: "plaster_1",
  }));
}

export function plantCalibrationWorld(origin = [0, 0, 0]) {
  const names = ["GrS1", "GrS2", "GrS3", "GrS4", "GrS5", "GrS6", "GrS7", "GrS8", "GrS9", "Bush1"];
  const objects = [];
  names.forEach((name, i) => {
    const x = origin[0] + i * 2.2;
    const z = origin[2];
    objects.push({ n: "Box", p: [x, origin[1], z], r: [270, 0, 0], s: [1, 1, 1], c: [0.85, 0.82, 0.76], m: "plaster_1" });
    objects.push({ n: name, p: [x + 1.1, origin[1], z], r: [270, 0, 0], s: [1, 1, 1] });
    const label = name === "Bush1" ? 0 : Number(name.slice(3));
    objects.push(...digitBoxes(label, x + 1.1, z - 0.7).map((b) => ({ ...b, p: [b.p[0], b.p[1] + origin[1], b.p[2]] })));
  });
  const bounds = worldBounds(objects);
  return {
    respawn: respawnInFront(bounds),
    ambient: DEFAULT_AMBIENT.slice(),
    oceanlevel: 0.0,
    weather: "Sunny",
    valuetype: "float",
    objects,
  };
}

export function downloadWorld(world, filename = "room-builder.world") {
  const blob = new Blob([serializeWorld(world)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function parseWorld(text) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.objects)) {
    throw new Error("This file is not a 3DXChat .world (missing objects array).");
  }
  return { objects: flattenObjects(data.objects), roomwright: data.roomwright || null };
}

export function sceneObjectCount(state) {
  return countObjects(buildSceneGroups(state));
}
