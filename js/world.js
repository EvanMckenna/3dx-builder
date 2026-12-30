import { offsetObject, flattenObjects, countObjects } from "./transform.js";
import { generateRoom, generateItem, generatePlatform } from "./generate.js";

function stripMeta(obj) {
  const next = { ...obj };
  delete next._role;
  delete next._wall;
  if (next.objects) next.objects = next.objects.map(stripMeta);
  return next;
}

export const DEFAULT_AMBIENT = [1.2, 1.0, 0.85, 1.1, 0.7, 0.9, 0.6, 1.0, 0.8, 1.3, 0.9];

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

export function exportWorld(state, origin) {
  const groups = buildSceneGroups(state).map((g) => offsetObject(g, origin));
  return {
    respawn: { p: origin.map((n) => Math.round(n * 1000) / 1000), r: [0, 0, 0] },
    ambient: DEFAULT_AMBIENT.slice(),
    oceanlevel: -0.5,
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

export function downloadWorld(world, filename = "room-builder.world") {
  const blob = new Blob([JSON.stringify(world)], { type: "application/json" });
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
