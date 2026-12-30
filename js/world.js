import { offsetObject, flattenObjects, countObjects } from "./transform.js";
import { generateRoom, generateItem, generatePlatform } from "./generate.js";

function stripMeta(obj) {
  const next = { ...obj };
  delete next._role;
  delete next._wall;
  if (next.objects) next.objects = next.objects.map(stripMeta);
  return next;
}

/** Header values copied from Evan's working villa and hero-pack .world files. */
export const DEFAULT_AMBIENT = [1.0, 1.0, 0.9, 1.0, 1.0, 0.8, 1.0, 1.0, 1.0, 1.0, 1.0];
export const DEFAULT_OCEAN = 0.0;
export const DEFAULT_WEATHER = "Sunny";

export function buildSceneGroups(state) {
  const groups = [];
  for (const room of state.rooms) {
    groups.push({ n: "group", objects: generateRoom(room).map(stripMeta) });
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
    list.push({ kind: "room", id: room.id, objects: generateRoom(room, view), grey: false });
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

function walkObjects(nodes, visit) {
  for (const node of nodes || []) {
    if (node?.n === "group" && node.objects) walkObjects(node.objects, visit);
    else if (node) visit(node);
  }
}

export function worldBounds(objects) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  let any = false;
  walkObjects(objects, (obj) => {
    if (!obj.p) return;
    any = true;
    const p = obj.p;
    const s = obj.s || [0, 0, 0];
    const hx = Math.max(Math.abs(s[0] || 0), Math.abs(s[1] || 0)) / 2;
    const hy = Math.abs(s[2] || 0);
    const lo = [p[0] - hx, p[1], p[2] - hx];
    const hi = [p[0] + hx, p[1] + hy, p[2] + hx];
    for (let i = 0; i < 3; i++) {
      if (lo[i] < min[i]) min[i] = lo[i];
      if (hi[i] > max[i]) max[i] = hi[i];
    }
  });
  if (!any) return { min: [0, 0, 0], max: [0, 0, 0], center: [0, 0, 0], size: [0, 0, 0] };
  return {
    min,
    max,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
    size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]],
  };
}

/** Stand just in front of the build (lower Z) and face it. r is a scalar yaw in radians. */
export function respawnInFront(bounds) {
  const x = bounds.center[0];
  const y = bounds.min[1];
  const z = bounds.min[2] - 2.2;
  const dx = bounds.center[0] - x;
  const dz = bounds.center[2] - z;
  const yaw = Math.atan2(dx, dz);
  const round = (n) => Math.round(n * 1000) / 1000;
  return { p: [round(x), round(y), round(z)], r: round(yaw) };
}

function header(respawn) {
  return {
    respawn: { p: respawn.p.slice(), r: respawn.r },
    ambient: DEFAULT_AMBIENT.slice(),
    oceanlevel: DEFAULT_OCEAN,
    weather: DEFAULT_WEATHER,
    valuetype: "float",
  };
}

export function exportWorld(state, origin) {
  const groups = buildSceneGroups(state).map((g) => offsetObject(g, origin));
  const bounds = worldBounds(groups);
  return {
    ...header(respawnInFront(bounds)),
    objects: groups,
  };
}

export function testCubeWorld(origin) {
  const box = {
    n: "Box",
    p: origin.slice(),
    r: [270, 0, 0],
    s: [1, 1, 1],
    c: [1, 1, 1],
    m: "plaster_1",
  };
  const bounds = worldBounds([box]);
  return {
    ...header(respawnInFront(bounds)),
    objects: [box],
  };
}

export function mergeIntoWorld(base, state, origin) {
  if (!base || !Array.isArray(base.objects)) {
    throw new Error("That file is not a 3DXChat .world (missing objects array).");
  }
  const added = buildSceneGroups(state).map((g) => offsetObject(g, origin));
  return {
    respawn: base.respawn,
    ambient: base.ambient,
    oceanlevel: base.oceanlevel,
    weather: base.weather,
    valuetype: base.valuetype || "float",
    objects: base.objects.concat(added),
  };
}

function floatLiteral(n) {
  if (!Number.isFinite(n)) throw new Error("World export contains a non-finite number.");
  const text = String(n);
  if (text.includes(".") || text.includes("e") || text.includes("E")) return text;
  return `${text}.0`;
}

function writeValue(value) {
  if (value === null || value === undefined) throw new Error("World export contains null.");
  if (typeof value === "number") return floatLiteral(value);
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  if (Array.isArray(value)) return `[${value.map(writeValue).join(",")}]`;
  if (typeof value === "object") {
    const keys = Object.keys(value);
    return `{${keys.map((k) => `${JSON.stringify(k)}:${writeValue(value[k])}`).join(",")}}`;
  }
  throw new Error("World export contains an unsupported value.");
}

/** Custom serializer so valuetype float files never emit bare integers. */
export function serializeWorld(world) {
  return writeValue(world);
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
  return flattenObjects(data.objects);
}

export function parseWorldFile(text) {
  const data = JSON.parse(text);
  if (!data || !Array.isArray(data.objects)) {
    throw new Error("This file is not a 3DXChat .world (missing objects array).");
  }
  return data;
}

export function sceneObjectCount(state) {
  return countObjects(buildSceneGroups(state));
}

export function exportSummary(state, origin) {
  const groups = buildSceneGroups(state).map((g) => offsetObject(g, origin));
  const bounds = worldBounds(groups);
  const respawn = respawnInFront(bounds);
  return { bounds, respawn, objects: countObjects(groups) };
}
