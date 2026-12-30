import { readFileSync } from "node:fs";
import { defaultRoomRect, styledLivingRoom } from "../js/generate.js";
import {
  exportWorld,
  mergeIntoWorld,
  serializeWorld,
  testCubeWorld,
  worldBounds,
} from "../js/world.js";

const villa = {
  respawn: { p: [-79.13849, 4.59905529, -30.125309], r: 0.000139474869 },
  ambient: [1.0, 1.0, 0.9, 1.0, 1.0, 0.8, 1.0, 1.0, 1.0, 1.0, 1.0],
  oceanlevel: 0.0,
  weather: "Night",
  valuetype: "float",
  objects: [{ n: "Box", p: [-60.0, 29.82, -60.0], r: [270.0, 0.0, 0.0], s: [1.0, 1.0, 1.0], c: [1.0, 1.0, 1.0], m: "plaster_1" }],
};

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function assertNoBareInts(text) {
  const re = /"(?:p|r|s|c|ambient|oceanlevel)"\s*:\s*(\[[^\]]*\]|-?\d+(?:\.\d+)?)/g;
  let m;
  while ((m = re.exec(text))) {
    const chunk = m[1];
    const nums = chunk.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi) || [];
    for (const n of nums) {
      assert(n.includes(".") || /e/i.test(n), `bare integer ${n} in ${chunk}`);
    }
  }
  assert(!/\bnull\b/.test(text), "null in export");
  assert(!/\bNaN\b/.test(text), "NaN in export");
}

function checkHeader(world, text, { merged = false } = {}) {
  assert(typeof world.respawn.r === "number", "respawn.r must be a scalar");
  assert(Array.isArray(world.respawn.p) && world.respawn.p.length === 3, "respawn.p");
  assert(world.valuetype === "float", "valuetype");
  if (!merged) {
    assert(world.oceanlevel === 0, "oceanlevel");
    assert(JSON.stringify(world.ambient) === JSON.stringify(villa.ambient), "ambient");
  }
  const parsed = JSON.parse(text);
  assert(typeof parsed.respawn.r === "number", "reparsed respawn.r");
  assertNoBareInts(text);
}

const room = defaultRoomRect({ x0: -2, z0: -2, x1: 2, z1: 2 });
const state = { rooms: [room], items: [], platforms: [], imported: [] };
const origin = [-79.14, 4.6, -30.13];
const world = exportWorld(state, origin);
const text = serializeWorld(world);
checkHeader(world, text);

const bounds = worldBounds(world.objects);
assert(world.respawn.p[2] < bounds.min[2], "respawn should stand in front of the build");
assert(Math.abs(world.respawn.p[0] - bounds.center[0]) < 0.05, "respawn x faces the centre");

const cube = testCubeWorld([1, 2, 3]);
const cubeText = serializeWorld(cube);
checkHeader(cube, cubeText);
assert(cube.objects.length === 1 && cube.objects[0].s[0] === 1, "test cube");

const merged = mergeIntoWorld(villa, state, origin);
const mergedText = serializeWorld(merged);
checkHeader(merged, mergedText, { merged: true });
assert(merged.respawn.r === villa.respawn.r, "merge keeps scalar respawn");
assert(merged.weather === "Night", "merge keeps weather");
assert(merged.objects.length === villa.objects.length + world.objects.length, "merge appends");

const living = styledLivingRoom(0, 0);
const livingWorld = exportWorld({ rooms: [living.room], items: living.items, platforms: [], imported: [] }, origin);
checkHeader(livingWorld, serializeWorld(livingWorld));

if (process.argv[2]) {
  const sample = readFileSync(process.argv[2], "utf8");
  const data = JSON.parse(sample);
  assert(typeof data.respawn.r === "number", "sample respawn.r");
}

console.log("world export format ok");
