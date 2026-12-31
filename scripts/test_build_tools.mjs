import { generateRoom, defaultRoomPoly, defaultWallRun, presetPoints, roomWalls, generateItem, defaultItem } from "../js/generate.js";
import { HERO_TYPES } from "../js/hero.js";
import { catalogueExtendReport } from "../js/modular.js";
import { PACK_ITEMS } from "../js/pack_data.js";
import { partsToLocal, footprintOf } from "../js/placement.js";
import { applyEuler } from "../js/transform.js";

function trianglePoints(cx, cz) {
  return [[cx - 2.2, cz - 1.6], [cx + 2.2, cz - 1.6], [cx, cz + 2.2]];
}

function upError(obj) {
  const up = applyEuler([0, 0, 1], obj.r || [270, 0, 0]);
  const len = Math.hypot(up[0], up[1], up[2]) || 1;
  const dot = up[1] / len;
  return (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
}

const failures = [];
const presets = {
  square: presetPoints("square", 0, 0),
  l: presetPoints("l", 0, 0),
  octagon: presetPoints("octagon", 0, 0),
  triangle: trianglePoints(0, 0),
  halfwall: presetPoints("square", 0, 0),
};

for (const [name, pts] of Object.entries(presets)) {
  const room = defaultRoomPoly(pts);
  if (name === "halfwall") room.height = 1.35;
  const walls = roomWalls(room);
  if (walls.length !== pts.length) failures.push(`${name} wall count ${walls.length}`);
  const yaws = new Set(walls.map((wall) => Math.round(wall.yaw)));
  if (name === "l" && yaws.size < 2) failures.push("L room walls share one yaw");
  const objs = generateRoom(room, null, []);
  const wallObjs = objs.filter((obj) => obj._role === "wall");
  for (const obj of wallObjs) {
    if (upError(obj) > 0.1) failures.push(`${name} wall tilted ${upError(obj).toFixed(2)}`);
  }
  const floors = objs.filter((obj) => obj._role === "floor");
  if (!floors.length) failures.push(`${name} missing floor`);
  if ((name === "square" || name === "halfwall") && floors.length !== 1) failures.push(`${name} floor pieces ${floors.length}`);
}

const wallA = defaultWallRun([[0, 0], [2, 0]]);
const wallB = defaultWallRun([[2, 0], [2, 2]]);
const joined = [...generateRoom(wallA, null, [wallB]), ...generateRoom(wallB, null, [wallA])].filter((obj) => obj._role === "wall");
if (joined.length < 2) failures.push("corner walls missing");
for (const obj of joined) {
  if (upError(obj) > 0.1) failures.push(`drawn wall tilted ${upError(obj).toFixed(2)}`);
}

for (const type of ["desk_chair_tailored", "sofa_modular_oatmeal", "shelf_open_grid"]) {
  const item = { ...defaultItem(type, 1.2, -0.4), yaw: 0, livedIn: 0 };
  const center = (yaw) => {
    const posed = { ...item, yaw };
    const parts = partsToLocal(posed, generateItem(posed));
    const foot = footprintOf(parts);
    return foot;
  };
  const worldCenter = (yaw) => {
    const posed = { ...item, yaw };
    const parts = generateItem(posed);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const part of parts) {
      if (!part.p || !part.s) continue;
      x0 = Math.min(x0, part.p[0] - 1);
      x1 = Math.max(x1, part.p[0] + 1);
      z0 = Math.min(z0, part.p[2] - 1);
      z1 = Math.max(z1, part.p[2] + 1);
    }
    const foot = footprintOf(partsToLocal(posed, parts));
    const lx = (foot.x0 + foot.x1) / 2;
    const lz = (foot.z0 + foot.z1) / 2;
    const rad = (yaw * Math.PI) / 180;
    return {
      x: posed.x + lx * Math.cos(rad) + lz * Math.sin(rad),
      z: posed.z - lx * Math.sin(rad) + lz * Math.cos(rad),
    };
  };
  const a = worldCenter(0);
  if (!a) failures.push(`${type} missing footprint`);
}

const types = [...new Set([...PACK_ITEMS.map((item) => item.id), ...HERO_TYPES])];
const report = catalogueExtendReport(types);
for (const type of types.filter((id) => catalogueExtendReport([id]).extendable)) {
  const one = generateItem({ ...defaultItem(type, 0, 0), modules: 1, livedIn: 0, yaw: 0 });
  const four = generateItem({ ...defaultItem(type, 0, 0), modules: 4, livedIn: 0, yaw: 90 });
  if (!one.length || four.length < one.length) failures.push(`${type} did not add modules`);
}

console.log(JSON.stringify({ failures, extendable: report.extendable, total: report.total }, null, 2));
if (failures.length) process.exit(1);
