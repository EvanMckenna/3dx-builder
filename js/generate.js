import { MAT, BOOK_MATS } from "./materials.js";
import { generateV4Item, v4Defaults, v4Footprint, V4_TYPES } from "./v4items.js";
import { generateHeroItem, heroDefaults, heroFootprint, HERO_TYPES } from "./hero.js";
import { generatePackItem, packFootprint, packItem, openingSize, wallPlaneZ, faceYaw, archProfile } from "./pack.js";
import { livedInWorldParts, partsToLocal } from "./placement.js";
import { generateModularParts, modularSpec } from "./modular.js";
import {
  placeBoxLike,
  placeProp,
  placeSofaTrigger,
  localToWorld,
  yawFromDir,
  clamp,
} from "./transform.js";
import {
  rectPoints,
  ensureCCW,
  pointInPoly,
  polyBounds,
  closestOnSegment,
  mulberry32,
  hashId,
} from "./geom.js";

const WALL_H = 2.8;
const WALL_T = 0.15;
const FLOOR_T = 0.02;
const SKIRT_H = 0.09;
const SKIRT_T = 0.018;

function box(name, center, size, yaw, material, lean = 0) {
  return placeBoxLike({ name, center, size, yaw, lean, material });
}

function addLocal(out, origin, yaw, name, localCenter, size, material, extraYaw = 0, lean = 0) {
  const c = localToWorld(origin, yaw, localCenter[0], localCenter[1], localCenter[2]);
  out.push(box(name, c, size, yaw + extraYaw, material, lean));
}

export function roomPoints(room) {
  if (room.points?.length) return room.points;
  return rectPoints(room.rect);
}

export function roomBaseY(room) {
  return room.baseY || 0;
}

export function outwardNormal(wall, pts, open = false) {
  const n = inwardNormal(wall, pts, open);
  return [-n[0], -n[1]];
}

export function wallFacesCamera(wall, pts, camera) {
  if (!camera) return false;
  const n = outwardNormal(wall, pts);
  return (camera[0] - wall.mid[0]) * n[0] + (camera[1] - wall.mid[1]) * n[1] > 0.02;
}

function tag(obj, role, wall = -1) {
  obj._role = role;
  obj._wall = wall;
  return obj;
}

function lift(objects, dy) {
  if (!dy) return objects;
  for (const obj of objects) {
    if (obj.p) obj.p = [obj.p[0], Math.round((obj.p[1] + dy) * 1000) / 1000, obj.p[2]];
  }
  return objects;
}

export function roomWalls(room) {
  const open = !!room.open;
  const pts = open ? roomPoints(room) : ensureCCW(roomPoints(room));
  const walls = [];
  const last = open ? pts.length - 1 : pts.length;
  for (let i = 0; i < last; i++) {
    const a = pts[i];
    const b = open ? pts[i + 1] : pts[(i + 1) % pts.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    walls.push({
      index: i,
      a,
      b,
      dx,
      dz,
      len,
      yaw: yawFromDir(dx, dz),
      mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
    });
  }
  return walls;
}

function inwardNormal(wall, pts, open = false) {
  const nx = -wall.dz / wall.len;
  const nz = wall.dx / wall.len;
  if (open || pts.length < 3) return [nx, nz];
  const probe = [wall.mid[0] + nx * 0.2, wall.mid[1] + nz * 0.2];
  if (pointInPoly(probe[0], probe[1], pts)) return [nx, nz];
  return [-nx, -nz];
}

function openingList(room, wallIndex) {
  return (room.openings || [])
    .filter((o) => o.wallIndex === wallIndex)
    .slice()
    .sort((a, b) => a.t - b.t);
}

function archHoleY(arch, x0, x1) {
  const samples = arch.samples || [];
  const at = (x) => {
    if (!samples.length) return arch.spring;
    if (x <= samples[0].x) return samples[0].y;
    if (x >= samples[samples.length - 1].x) return samples[samples.length - 1].y;
    for (let i = 0; i < samples.length - 1; i++) {
      if (x >= samples[i].x && x <= samples[i + 1].x) {
        const t = (x - samples[i].x) / Math.max(1e-4, samples[i + 1].x - samples[i].x);
        return samples[i].y + (samples[i + 1].y - samples[i].y) * t;
      }
    }
    return arch.spring;
  };
  return Math.min(at(x0), at(x1), at((x0 + x1) / 2));
}

function wallSolids(wall, openings, height) {
  const cuts = [];
  for (const op of openings) {
    const pack = op.pack ? packItem(op.pack) : null;
    const arch = pack ? archProfile(pack) : null;
    const half = (arch?.width || op.width) / 2;
    const c = op.t * wall.len;
    cuts.push({
      x0: clamp(c - half, 0.02, wall.len - 0.02),
      x1: clamp(c + half, 0.02, wall.len - 0.02),
      y0: op.kind === "window" || arch?.sill ? (arch?.sill ?? op.sill) : 0,
      y1: arch ? arch.spring : op.kind === "window" ? op.sill + op.height : op.height,
      arch,
    });
  }
  const xs = [0];
  for (const c of cuts) {
    xs.push(c.x0, c.x1);
  }
  xs.push(wall.len);
  xs.sort((a, b) => a - b);
  const solids = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const x0 = xs[i];
    const x1 = xs[i + 1];
    if (x1 - x0 < 0.02) continue;
    const mid = (x0 + x1) / 2;
    const covering = cuts.filter((c) => mid > c.x0 && mid < c.x1);
    if (!covering.length) {
      solids.push({ x0, x1, y0: 0, y1: height });
      continue;
    }
    const hole = covering[0];
    if (hole.y0 > 0.02) solids.push({ x0, x1, y0: 0, y1: hole.y0 });
    if (hole.arch) {
      const slices = Math.max(64, hole.arch.segments * 4);
      const span = hole.x1 - hole.x0;
      for (let s = 0; s < slices; s++) {
        const sx0 = hole.x0 + (span * s) / slices;
        const sx1 = hole.x0 + (span * (s + 1)) / slices;
        const cx = (hole.x0 + hole.x1) / 2;
        const yHole = Math.min(height, archHoleY(hole.arch, sx0 - cx, sx1 - cx));
        if (height - yHole > 0.015) solids.push({ x0: sx0, x1: sx1, y0: yHole, y1: height });
      }
    } else if (height - hole.y1 > 0.02) {
      solids.push({ x0, x1, y0: hole.y1, y1: height });
    }
  }
  return solids;
}

function emitWallPiece(out, wall, x0, x1, y0, y1, thickness, material, room, wallRef, props) {
  const len = x1 - x0;
  const h = y1 - y0;
  if (len < 0.015 || h < 0.015) return;
  const along = x0 + len / 2;
  const wx = wall.a[0] + (wall.dx / wall.len) * along;
  const wz = wall.a[1] + (wall.dz / wall.len) * along;
  const inner = props?.inner;
  const outer = props?.outer;
  if (inner && outer && inner !== outer && room && wallRef) {
    const pts = roomPoints(room);
    const n = inwardNormal(wallRef, pts, !!room.open);
    const half = thickness / 2;
    out.push(box("Box", [wx + n[0] * half / 2, y0 + h / 2, wz + n[1] * half / 2], [len, half + 0.004, h], wall.yaw, inner));
    out.push(box("Box", [wx - n[0] * half / 2, y0 + h / 2, wz - n[1] * half / 2], [len, half + 0.004, h], wall.yaw, outer));
    return;
  }
  out.push(
    box("Box", [wx, y0 + h / 2, wz], [len, thickness, h], wall.yaw, material),
  );
}

function emitTrimRun(out, wall, pts, y, height, thick, inset, material) {
  const n = inwardNormal(wall, pts);
  const openings = [];
  const len = wall.len;
  const wx = wall.mid[0] + n[0] * (WALL_T / 2 + inset);
  const wz = wall.mid[1] + n[1] * (WALL_T / 2 + inset);
  out.push(box("Box", [wx, y + height / 2, wz], [len + 0.02, thick, height], wall.yaw, material));
  return openings;
}

function templateModule(tpl) {
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const part of tpl.parts || []) {
    if (!part.p || !part.s) continue;
    x0 = Math.min(x0, part.p[0] - Math.abs(part.s[0]) / 2);
    x1 = Math.max(x1, part.p[0] + Math.abs(part.s[0]) / 2);
  }
  return Number.isFinite(x0) ? Math.max(0.4, x1 - x0) : tpl.w;
}

function axisAligned(pts) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (Math.abs(a[0] - b[0]) > 0.001 && Math.abs(a[1] - b[1]) > 0.001) return false;
  }
  return true;
}

function isRectPoly(pts) {
  if (pts.length !== 4 || !axisAligned(pts)) return false;
  const b = polyBounds(pts);
  return pts.every((p) => (Math.abs(p[0] - b.x0) < 0.001 || Math.abs(p[0] - b.x1) < 0.001) && (Math.abs(p[1] - b.z0) < 0.001 || Math.abs(p[1] - b.z1) < 0.001));
}

function pushFloorBox(out, x0, z0, x1, z1, mat) {
  const w = x1 - x0;
  const d = z1 - z0;
  if (w < 0.04 || d < 0.04) return;
  out.push(tag(box("Box", [(x0 + x1) / 2, FLOOR_T / 2, (z0 + z1) / 2], [w, d, FLOOR_T], 0, mat), "floor"));
}

function generateFloor(out, room, pts) {
  if (!room.floor) return;
  const floor = room.floor;
  const floorMat = floor.material || (floor.kind === "tiles" ? MAT.marble : MAT.floorWood);
  const pad = (room.thickness || WALL_T) / 2;
  if (isRectPoly(pts)) {
    const b = polyBounds(pts);
    pushFloorBox(out, b.x0 - pad, b.z0 - pad, b.x1 + pad, b.z1 + pad, floorMat);
    return;
  }
  if (axisAligned(pts)) {
    const zs = [...new Set(pts.map((p) => Math.round(p[1] * 1000) / 1000))].sort((a, b) => a - b);
    for (let i = 0; i < zs.length - 1; i++) {
      const z0 = zs[i];
      const z1 = zs[i + 1];
      const zm = (z0 + z1) / 2;
      const xs = [];
      for (let e = 0; e < pts.length; e++) {
        const a = pts[e];
        const b = pts[(e + 1) % pts.length];
        if (Math.abs(a[0] - b[0]) > 0.001) continue;
        if ((a[1] - zm) * (b[1] - zm) > 0) continue;
        xs.push(a[0]);
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        pushFloorBox(out, xs[k] - pad, z0 - (i === 0 ? pad : 0), xs[k + 1] + pad, z1 + (i === zs.length - 2 ? pad : 0.002), floorMat);
      }
    }
    return;
  }
  const bounds = polyBounds(pts);
  const step = 0.25;
  for (let z = bounds.z0; z < bounds.z1 - 0.01; z += step) {
    for (let x = bounds.x0; x < bounds.x1 - 0.01; x += step) {
      const x1 = Math.min(bounds.x1, x + step + 0.004);
      const z1 = Math.min(bounds.z1, z + step + 0.004);
      const cx = (x + x1) / 2;
      const cz = (z + z1) / 2;
      if (!pointInPoly(cx, cz, pts)) continue;
      pushFloorBox(out, x, z, x1, z1, floorMat);
    }
  }
  return;
}

function generateArchitrave(out, wall, op, pts) {
  const n = inwardNormal(wall, pts);
  const along = op.t * wall.len;
  const wx = wall.a[0] + (wall.dx / wall.len) * along;
  const wz = wall.a[1] + (wall.dz / wall.len) * along;
  const y0 = op.kind === "window" ? op.sill : 0;
  const h = op.height;
  const w = op.width;
  const board = 0.07;
  const thick = 0.02;
  const faces = [1, -1];
  for (const side of faces) {
    const ox = n[0] * side * (WALL_T / 2 + thick / 2);
    const oz = n[1] * side * (WALL_T / 2 + thick / 2);
    const cx = wx + ox;
    const cz = wz + oz;
    const origin = [cx, 0, cz];
    addLocal(out, origin, wall.yaw, "Box", [-(w / 2 + board / 2), 0, y0 + h / 2], [board, thick, h + board], MAT.walnut);
    addLocal(out, origin, wall.yaw, "Box", [w / 2 + board / 2, 0, y0 + h / 2], [board, thick, h + board], MAT.walnut);
    addLocal(out, origin, wall.yaw, "Box", [0, 0, y0 + h + board / 2], [w + board * 2, thick, board], MAT.walnut);
    if (op.kind === "window") {
      addLocal(out, origin, wall.yaw, "Box", [0, 0, y0 - board / 2], [w + board * 2, thick, board], MAT.walnut);
    }
  }
}

function generateDoor(out, wall, op, pts) {
  generateArchitrave(out, wall, op, pts);
  const along = op.t * wall.len;
  const wx = wall.a[0] + (wall.dx / wall.len) * along;
  const wz = wall.a[1] + (wall.dz / wall.len) * along;
  const origin = [wx, 0, wz];
  const jamb = 0.04;
  addLocal(out, origin, wall.yaw, "Box", [-op.width / 2 + jamb / 2, 0, op.height / 2], [jamb, WALL_T + 0.01, op.height], MAT.walnut);
  addLocal(out, origin, wall.yaw, "Box", [op.width / 2 - jamb / 2, 0, op.height / 2], [jamb, WALL_T + 0.01, op.height], MAT.walnut);
  addLocal(out, origin, wall.yaw, "Box", [0, 0, op.height - jamb / 2], [op.width, WALL_T + 0.01, jamb], MAT.walnut);

  const double = op.width >= 1.3 || (op.style === "glass" && op.width >= 1.25);
  const leaves = double ? 2 : 1;
  const leafW = (op.width - jamb * 2 - 0.01) / leaves;
  const thick = 0.04;
  const open = clamp(op.open ?? 35, 0, 90);
  const hingeLeft = (op.hinge || "left") === "left";

  for (let i = 0; i < leaves; i++) {
    const leftLeaf = i === 0;
    const hingeOnLeft = double ? leftLeaf : hingeLeft;
    const closedCenterX = double
      ? (leftLeaf ? -op.width / 2 + jamb + leafW / 2 : op.width / 2 - jamb - leafW / 2)
      : 0;
    const hingeX = hingeOnLeft ? closedCenterX - leafW / 2 : closedCenterX + leafW / 2;
    const swing = hingeOnLeft ? -open : open;
    const rad = (swing * Math.PI) / 180;
    const localFromHinge = hingeOnLeft ? leafW / 2 : -leafW / 2;
    const leafLocalX = hingeX + Math.cos(rad) * localFromHinge;
    const leafLocalY = Math.sin(rad) * localFromHinge;
    const leafYaw = wall.yaw + swing;
    const leafOrigin = localToWorld(origin, wall.yaw, leafLocalX, leafLocalY, 0);
    emitDoorLeaf(out, leafOrigin, leafYaw, leafW, op.height - jamb - 0.02, thick, op.style || "panel");
  }
}

function emitDoorLeaf(out, origin, yaw, width, height, thick, style) {
  if (style === "glass") {
    addLocal(out, origin, yaw, "BoxCh", [0, 0, height / 2], [width, thick, height], MAT.walnut);
    addLocal(out, origin, yaw, "Box", [0, 0, height / 2], [width - 0.1, thick * 0.35, height - 0.16], MAT.glass);
    addLocal(out, origin, yaw, "Box", [0, 0, height * 0.5], [width - 0.1, thick * 0.5, 0.03], MAT.walnut);
    return;
  }
  addLocal(out, origin, yaw, "Box", [0, 0, height / 2], [width, thick, height], MAT.walnut);
  const inset = 0.07;
  addLocal(out, origin, yaw, "BoxCh", [0, thick * 0.35, height * 0.72], [width - inset * 2, 0.012, height * 0.38], MAT.teak);
  addLocal(out, origin, yaw, "BoxCh", [0, thick * 0.35, height * 0.28], [width - inset * 2, 0.012, height * 0.38], MAT.teak);
  addLocal(out, origin, yaw, "Box", [width * 0.32, thick * 0.7, height * 0.5], [0.02, 0.03, 0.12], MAT.copper);
}

function generateWindow(out, wall, op, pts) {
  generateArchitrave(out, wall, op, pts);
  const along = op.t * wall.len;
  const wx = wall.a[0] + (wall.dx / wall.len) * along;
  const wz = wall.a[1] + (wall.dz / wall.len) * along;
  const origin = [wx, 0, wz];
  const y0 = op.sill;
  const h = op.height;
  const w = op.width;
  const frame = 0.045;
  addLocal(out, origin, wall.yaw, "Box", [-w / 2 + frame / 2, 0, y0 + h / 2], [frame, WALL_T, h], MAT.walnut);
  addLocal(out, origin, wall.yaw, "Box", [w / 2 - frame / 2, 0, y0 + h / 2], [frame, WALL_T, h], MAT.walnut);
  addLocal(out, origin, wall.yaw, "Box", [0, 0, y0 + frame / 2], [w, WALL_T, frame], MAT.walnut);
  addLocal(out, origin, wall.yaw, "Box", [0, 0, y0 + h - frame / 2], [w, WALL_T, frame], MAT.walnut);

  const panes = Math.max(1, Math.round(w / 0.55));
  const innerW = w - frame * 2;
  for (let i = 1; i < panes; i++) {
    const x = -innerW / 2 + (innerW / panes) * i;
    addLocal(out, origin, wall.yaw, "Box", [x, 0, y0 + h / 2], [0.03, WALL_T * 0.7, h - frame * 2], MAT.walnut);
  }
  if (h > 1.1) {
    addLocal(out, origin, wall.yaw, "Box", [0, 0, y0 + h / 2], [innerW, WALL_T * 0.7, 0.03], MAT.walnut);
  }
  addLocal(out, origin, wall.yaw, "Box", [0, 0, y0 + h / 2], [innerW - 0.02, 0.012, h - frame * 2], MAT.glass);

  const n = inwardNormal(wall, pts);
  const sillDepth = 0.16;
  const sx = wx + n[0] * (WALL_T / 2 + sillDepth / 2 - 0.02);
  const sz = wz + n[1] * (WALL_T / 2 + sillDepth / 2 - 0.02);
  out.push(box("BoxCh", [sx, y0 - 0.015, sz], [w + 0.1, sillDepth, 0.03], wall.yaw, MAT.walnut));
}

function sameSegment(a, b) {
  const close = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.03;
  return (close(a.a, b.a) && close(a.b, b.b)) || (close(a.a, b.b) && close(a.b, b.a));
}

function endpointJoined(wall, end, room, others) {
  const pt = end === "start" ? wall.a : wall.b;
  const rooms = [room, ...(others || [])];
  for (const other of rooms) {
    if ((other.level || 0) !== (room.level || 0)) continue;
    for (const candidate of roomWalls(other)) {
      if (other === room && candidate.index === wall.index) continue;
      const hit = closestOnSegment(pt[0], pt[1], candidate.a[0], candidate.a[1], candidate.b[0], candidate.b[1]);
      if (hit.dist < 0.04) return true;
    }
  }
  return false;
}

export function generateRoom(room, view = null, others = []) {
  const out = [];
  const open = !!room.open;
  const pts = open ? roomPoints(room) : ensureCCW(roomPoints(room));
  const fullH = room.height || WALL_H;
  const thick = room.thickness || WALL_T;
  const wallMatDefault = room.wallMaterial || MAT.plaster;
  if (!open && room.floor) generateFloor(out, room, pts);
  const walls = roomWalls(room);
  const removed = new Set(room.removedWalls || []);
  for (const wall of walls) {
    if (removed.has(wall.index)) continue;
    const cut = view && (view.mode === "down" || (view.mode === "cutaway" && wallFacesCamera(wall, pts, view.camera)));
    const height = cut ? 0.3 : fullH;
    const wallMat = room.wallMats?.[wall.index] || wallMatDefault;
    const openings = cut ? [] : openingList(room, wall.index);
    const packOpenings = openings.filter((op) => op.pack);
    const solids = wallSolids(wall, openings, height);
    const before = out.length;
    const props = room.wallProps?.[wall.index] || {};
    const wallThick = props.thickness || thick;
    const wallHeight = cut ? 0.3 : (props.height || height);
    const wallSolidsNow = cut ? wallSolids(wall, [], wallHeight) : wallSolids(wall, openings, wallHeight);
    const pad = wallThick / 2 + 0.008;
    const joinStart = wall.index > 0 || !open || endpointJoined(wall, "start", room, others);
    const joinEnd = wall.index < walls.length - 1 || !open || endpointJoined(wall, "end", room, others);
    if (others.some((other) => other.id !== room.id && (other.level || 0) === (room.level || 0) && roomWalls(other).some((candidate) => sameSegment(wall, candidate)) && other.id < room.id)) continue;
    for (const s of wallSolidsNow) {
      const x0 = s.x0 <= 0.001 && joinStart ? s.x0 - pad : s.x0;
      const x1 = s.x1 >= wall.len - 0.001 && joinEnd ? s.x1 + pad : s.x1;
      emitWallPiece(out, wall, x0, x1, s.y0, Math.min(s.y1, wallHeight), wallThick, props.material || wallMat, room, wall, props);
    }
    for (let i = before; i < out.length; i++) tag(out[i], "wall", wall.index);
    if (!cut && room.wallPaint?.[wall.index]) {
      const pack = packItem(room.wallPaint[wall.index]);
      if (pack) {
        const tpl = pack.high;
        const module = Math.max(0.4, templateModule(tpl));
        const count = Math.max(1, Math.ceil((wall.len - 0.12) / module));
        const inward = inwardNormal(wall, pts, open);
        const yaw = faceYaw(inward);
        const plane = wallPlaneZ(tpl);
        for (let i = 0; i < count; i++) {
          const along = 0.06 + (i + 0.5) * ((wall.len - 0.12) / count);
          const blocked = openings.some((op) => Math.abs(along - op.t * wall.len) < op.width / 2 + 0.2);
          if (blocked) continue;
          const wx = wall.a[0] + (wall.dx / wall.len) * along + inward[0] * (thick / 2 - plane);
          const wz = wall.a[1] + (wall.dz / wall.len) * along + inward[1] * (thick / 2 - plane);
          const placed = generatePackItem({ type: pack.id, x: wx, z: wz, yaw, detail: "high", livedIn: 0, trimOnly: true });
          if (placed) out.push(...placed);
        }
      }
    }
    if (!open && room.skirting !== false) {
      const t0 = out.length;
      emitTrimRun(out, wall, pts, FLOOR_T, SKIRT_H, SKIRT_T, SKIRT_T / 2, room.trimMaterial || MAT.walnut);
      for (let i = t0; i < out.length; i++) tag(out[i], "trim", wall.index);
    }
    if (!open && !cut && room.cornice !== false) {
      const t0 = out.length;
      emitTrimRun(out, wall, pts, height - 0.08, 0.04, 0.05, 0.02, wallMat);
      emitTrimRun(out, wall, pts, height - 0.04, 0.03, 0.08, 0.03, wallMat);
      emitTrimRun(out, wall, pts, height - 0.015, 0.02, 0.11, 0.04, wallMat);
      for (let i = t0; i < out.length; i++) tag(out[i], "cornice", wall.index);
    }
    if (!cut) {
      const t0 = out.length;
      for (const op of openings) {
        if (op.pack) {
          const along = op.t * wall.len;
          const inward = inwardNormal(wall, pts, open);
          const pack = packItem(op.pack);
          const plane = pack ? wallPlaneZ(pack.high) : 0;
          const wx = wall.a[0] + (wall.dx / wall.len) * along - inward[0] * plane;
          const wz = wall.a[1] + (wall.dz / wall.len) * along - inward[1] * plane;
          const placed = generatePackItem({
            type: op.pack,
            x: wx,
            z: wz,
            yaw: faceYaw(inward),
            detail: op.detail || "high",
            baseY: 0,
            livedIn: 0,
            openingFit: true,
          });
          if (placed) out.push(...placed);
        } else if (op.kind === "door") generateDoor(out, wall, op, pts);
        else generateWindow(out, wall, op, pts);
      }
      for (let i = t0; i < out.length; i++) tag(out[i], "opening", wall.index);
    }
  }
  if (!open && room.ceiling) {
    const bounds = polyBounds(pts);
    out.push(tag(box("Box", [(bounds.x0 + bounds.x1) / 2, fullH + 0.02, (bounds.z0 + bounds.z1) / 2], [bounds.x1 - bounds.x0, bounds.z1 - bounds.z0, 0.04], 0, room.wallMaterial || MAT.plaster), "ceiling"));
  }
  return lift(out, roomBaseY(room));
}

export function generatePlatform(platform) {
  const out = [];
  const x0 = Math.min(platform.x0, platform.x1);
  const x1 = Math.max(platform.x0, platform.x1);
  const z0 = Math.min(platform.z0, platform.z1);
  const z1 = Math.max(platform.z0, platform.z1);
  const h = Math.abs(platform.height || 0.18);
  const y = (platform.baseY || 0) + (platform.sunken ? -h / 2 : h / 2);
  const mat = platform.material || MAT.walnut;
  out.push(tag(box("Box", [(x0 + x1) / 2, y, (z0 + z1) / 2], [x1 - x0, z1 - z0, h], 0, mat), "platform"));
  return out;
}

function shelfMetrics(item) {
  const width = clamp(item.width || 1.2, 0.7, 4.8);
  const bays = Math.max(1, Math.round(width / 1.15));
  const bayW = width / bays;
  return { width, bays, bayW, depth: 0.34, height: 2.05 };
}

export function generateBookshelf(item) {
  const out = [];
  const origin = [item.x, FLOOR_T + (item.elev || 0) + (item.baseY || 0), item.z];
  const yaw = item.yaw || 0;
  const { width, bays, bayW, depth, height } = shelfMetrics(item);
  const lived = item.livedIn ?? 3;
  const high = item.detail !== "low";
  const wood = MAT.walnut;
  const side = 0.03;
  const rand = mulberry32(hashId(item.id) + lived * 17);

  addLocal(out, origin, yaw, "Box", [0, 0, 0.04], [width + 0.04, depth + 0.02, 0.08], wood);
  addLocal(out, origin, yaw, "Box", [-width / 2 + side / 2, 0, height / 2], [side, depth, height], wood);
  addLocal(out, origin, yaw, "Box", [width / 2 - side / 2, 0, height / 2], [side, depth, height], wood);
  addLocal(out, origin, yaw, "Box", [0, depth / 2 - 0.01, height / 2], [width, 0.016, height], MAT.teak);
  addLocal(out, origin, yaw, "BoxCh", [0, 0, height + 0.02], [width + 0.06, depth + 0.04, 0.04], wood);

  for (let b = 1; b < bays; b++) {
    const x = -width / 2 + bayW * b;
    addLocal(out, origin, yaw, "Box", [x, 0, height / 2], [0.024, depth - 0.02, height - 0.1], wood);
  }

  const shelves = 5;
  const gap = (height - 0.16) / shelves;
  for (let s = 0; s <= shelves; s++) {
    const y = 0.1 + s * gap;
    addLocal(out, origin, yaw, "Box", [0, 0, y], [width - 0.02, depth - 0.02, 0.022], wood);
    if (s === shelves) continue;
    const shelfTop = y + 0.011;
    for (let b = 0; b < bays; b++) {
      const x0 = -width / 2 + bayW * b + 0.04;
      fillShelfBay(out, origin, yaw, x0, bayW - 0.08, depth, shelfTop, lived, high, rand, s, b);
    }
  }

  return out;
}

function fillShelfBay(out, origin, yaw, x0, bayW, depth, shelfTop, lived, high, rand, shelf, bay) {
  if (lived <= 0) return;
  const fill = lived / 5;
  if (!high) {
    const runs = lived >= 4 ? 2 : 1;
    for (let i = 0; i < runs; i++) {
      const w = bayW * (0.35 + fill * 0.5) / runs;
      const x = x0 + w / 2 + i * (w + 0.02);
      const h = 0.18 + fill * 0.08;
      addLocal(out, origin, yaw, "Box", [x, 0.02, shelfTop + h / 2], [w, 0.16, h], BOOK_MATS[(shelf + bay + i) % BOOK_MATS.length]);
    }
    return;
  }

  let x = x0;
  const target = x0 + bayW * (0.25 + fill * 0.72);
  let n = 0;
  while (x < target && n < 18) {
    const thick = 0.02 + rand() * 0.03;
    const tall = 0.15 + rand() * 0.15;
    const turned = rand() > 0.82 && lived >= 2 ? (rand() > 0.5 ? 8 : -7) : 0;
    const mat = BOOK_MATS[Math.floor(rand() * BOOK_MATS.length)];
    addLocal(
      out,
      origin,
      yaw,
      "Box",
      [x + thick / 2, 0.01, shelfTop + tall / 2],
      [thick, 0.15 + rand() * 0.04, tall],
      mat,
      turned,
    );
    x += thick + 0.003;
    n++;
    if (rand() > 0.88 && lived >= 3) {
      const stackH = 0.025 + rand() * 0.02;
      addLocal(out, origin, yaw, "Box", [x + 0.07, 0.0, shelfTop + stackH / 2], [0.14, 0.16, stackH], MAT.fabric);
      x += 0.16;
    }
  }
  if (lived >= 4 && shelf === 2 && bay === 0) {
    addLocal(out, origin, yaw, "BoxSoft1", [x0 + bayW * 0.7, 0, shelfTop + 0.04], [0.1, 0.1, 0.08], MAT.copper);
  }
}

export function sofaWidth(item) {
  return clamp(item.width || 1.9, 1.35, 3.6);
}

export function generateSofa(item) {
  const out = [];
  const origin = [item.x, FLOOR_T + (item.elev || 0) + (item.baseY || 0), item.z];
  const yaw = item.yaw || 0;
  const width = sofaWidth(item);
  const lived = item.livedIn ?? 2;
  const depth = 0.92;
  const seats = Math.max(2, Math.round((width - 0.36) / 0.62));
  const fabric = MAT.fabric;
  const leather = MAT.leather;

  addLocal(out, origin, yaw, "Box", [0, 0.02, 0.16], [width - 0.08, depth - 0.1, 0.18], MAT.walnut);
  addLocal(out, origin, yaw, "BoxSoft1", [0, 0.04, 0.34], [width - 0.28, depth - 0.22, 0.16], fabric);
  addLocal(out, origin, yaw, "BoxSoft1", [0, depth / 2 - 0.12, 0.62], [width - 0.28, 0.18, 0.52], fabric);
  addLocal(out, origin, yaw, "BoxSoft1", [-width / 2 + 0.1, 0.02, 0.48], [0.2, depth - 0.08, 0.42], leather);
  addLocal(out, origin, yaw, "BoxSoft1", [width / 2 - 0.1, 0.02, 0.48], [0.2, depth - 0.08, 0.42], leather);
  addLocal(out, origin, yaw, "BoxSoft1", [-width / 2 + 0.1, 0.02, 0.7], [0.2, 0.2, 0.16], leather);
  addLocal(out, origin, yaw, "BoxSoft1", [width / 2 - 0.1, 0.02, 0.7], [0.2, 0.2, 0.16], leather);

  const seatW = (width - 0.4) / seats;
  for (let i = 0; i < seats; i++) {
    const x = -width / 2 + 0.2 + seatW * (i + 0.5);
    addLocal(out, origin, yaw, "BoxSoft1", [x, -0.02, 0.46], [seatW - 0.03, depth - 0.34, 0.1], fabric);
    addLocal(out, origin, yaw, "BoxSoft1", [x, depth / 2 - 0.16, 0.7], [seatW - 0.04, 0.12, 0.36], fabric);
  }

  const leg = 0.05;
  const lx = width / 2 - 0.1;
  const lz = depth / 2 - 0.1;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addLocal(out, origin, yaw, "Box", [sx * lx, sz * lz, 0.05], [leg, leg, 0.1], MAT.walnut);
    }
  }

  if (lived >= 1) {
    addLocal(out, origin, yaw, "BoxSoft1", [-width * 0.22, 0.08, 0.62], [0.32, 0.12, 0.28], MAT.throw);
  }
  if (lived >= 3) {
    addLocal(out, origin, yaw, "BoxSoft1", [width * 0.2, 0.1, 0.6], [0.3, 0.12, 0.26], MAT.leather);
  }
  if (lived >= 5) {
    addLocal(out, origin, yaw, "BoxSoft1", [width * 0.05, -0.18, 0.5], [width * 0.42, 0.38, 0.04], MAT.throw);
  }

  // Front faces local −Y (world +Z at yaw 0). Sit trigger long axis along sofa length (local X).
  // Calibration: yaw 270 → long axis along X, faces +Z. Item yaw 0 uses trigger yaw 270.
  const triggerYaw = (yaw + 270) % 360;
  const seat = localToWorld(origin, yaw, 0, -0.02, 0.06);
  seat[1] = FLOOR_T + (item.elev || 0) + (item.baseY || 0) + 0.06;
  out.push(placeSofaTrigger(seat, triggerYaw));
  return out;
}

export function generateCoffeeTable(item) {
  const out = [];
  const origin = [item.x, FLOOR_T + (item.elev || 0) + (item.baseY || 0), item.z];
  const yaw = item.yaw || 0;
  const width = clamp(item.width || 1.15, 0.7, 1.8);
  const depth = 0.62;
  const lived = item.livedIn ?? 2;
  const high = item.detail !== "low";
  const topY = 0.42;

  addLocal(out, origin, yaw, "BoxCh", [0, 0, topY], [width, depth, 0.035], MAT.walnut);
  addLocal(out, origin, yaw, "Box", [0, 0, 0.38], [width - 0.08, depth - 0.08, 0.03], MAT.teak);
  const lx = width / 2 - 0.07;
  const lz = depth / 2 - 0.07;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addLocal(out, origin, yaw, "Box", [sx * lx, sz * lz, 0.2], [0.045, 0.045, 0.4], MAT.walnut);
    }
  }
  addLocal(out, origin, yaw, "Box", [0, 0, 0.16], [width - 0.16, depth - 0.16, 0.02], MAT.teak);

  const top = topY + 0.018;
  if (lived >= 1) {
    if (high) {
      addLocal(out, origin, yaw, "Box", [-0.18, 0.04, top + 0.012], [0.16, 0.22, 0.024], MAT.leather);
      addLocal(out, origin, yaw, "Box", [-0.16, 0.03, top + 0.034], [0.15, 0.21, 0.02], MAT.fabric);
    } else {
      addLocal(out, origin, yaw, "Box", [-0.17, 0.04, top + 0.02], [0.18, 0.22, 0.04], MAT.leather);
    }
  }
  if (lived >= 2) {
    const p = localToWorld(origin, yaw, 0.22, 0.08, top);
    out.push(placeProp("Cup-coffee", p, yaw + 12));
  }
  if (lived >= 3) {
    addLocal(out, origin, yaw, "BoxCh", [0.02, -0.12, top + 0.05], [0.07, 0.07, 0.1], MAT.glow);
    addLocal(out, origin, yaw, "Box", [0.02, -0.12, top + 0.11], [0.015, 0.015, 0.03], MAT.fabric);
  }
  if (lived >= 4) {
    addLocal(out, origin, yaw, "BoxSoft1", [-0.28, -0.1, top + 0.03], [0.16, 0.16, 0.05], MAT.marble);
  }
  if (lived >= 5) {
    const p = localToWorld(origin, yaw, 0.28, -0.12, top);
    out.push(placeProp("plant_1", p, yaw));
    const g = localToWorld(origin, yaw, 0.08, 0.14, top);
    out.push(placeProp("drinkGlassWineRed", g, yaw));
  }
  return out;
}

export function generateRug(item) {
  const out = [];
  const origin = [item.x, 0.021 + (item.elev || 0) + (item.baseY || 0), item.z];
  const yaw = item.yaw || 0;
  const width = clamp(item.width || 2.2, 1.0, 4.0);
  const depth = item.depth || 1.5;
  addLocal(out, origin, yaw, "Box", [0, 0, 0.006], [width, depth, 0.012], MAT.throw);
  addLocal(out, origin, yaw, "Box", [0, 0, 0.01], [width - 0.16, depth - 0.16, 0.01], MAT.fabric);
  addLocal(out, origin, yaw, "Box", [0, 0, 0.013], [width - 0.28, depth - 0.28, 0.008], MAT.leather);
  return out;
}

export function generateItem(item) {
  const packed = generatePackItem(item);
  if (packed) return packed;
  if (modularSpec(item.type) && !packItem(item.type)) {
    const heroBase = generateHeroItem({ ...item, type: item.type === "sofa" ? "linensofa" : item.type, livedIn: 0, yaw: 0, x: 0, z: 0 }) || [];
    const localBase = partsToLocal({ ...item, yaw: 0, x: 0, z: 0 }, heroBase);
    const parts = generateModularParts(item, localBase) || localBase;
    const placed = parts.map((part) => {
      const next = { ...part };
      const p = localToWorld([item.x, (item.baseY || 0) + (item.elev || 0), item.z], item.yaw || 0, part.p[0], -part.p[2], part.p[1]);
      next.p = p.map((n) => Math.round(n * 1000) / 1000);
      next.r = [part.r[0], (part.r[1] || 0) + (item.yaw || 0), part.r[2] || 0];
      return next;
    });
    const level = Math.max(0, Math.min(5, item.livedIn ?? 0));
    if (level > 0) placed.push(...livedInWorldParts(item, parts, level));
    return placed;
  }
  if (HERO_TYPES.has(item.type) || item.type === "sofa") {
    const heroItem = item.type === "sofa" ? { ...item, type: "linensofa" } : item;
    const planter = ["tallcyl", "bowlplanter", "sqplanter", "tablepot", "pairvase"].includes(heroItem.type);
    const hero = generateHeroItem(planter ? heroItem : { ...heroItem, livedIn: 0 });
    if (!hero) return hero;
    const level = Math.max(0, Math.min(5, item.livedIn ?? 0));
    const skip = ["rug", "jutrug", "tallcyl", "bowlplanter", "sqplanter", "tablepot", "pairvase", "globelamp", "tablelamp", "mezzanine", "stair", "cove", "featurewall", "partition", "firewall", "steps", "tray"];
    if (level > 0 && !skip.includes(heroItem.type) && !skip.includes(item.type)) {
      hero.push(...livedInWorldParts(item, partsToLocal(item, hero), level));
    }
    return hero;
  }
  if (V4_TYPES.has(item.type)) return generateV4Item(item) || [];
  if (item.type === "sofa") return generateSofa(item);
  if (item.type === "coffee") return generateCoffeeTable(item);
  if (item.type === "rug") return generateRug(item);
  return [];
}

const modularFootprints = new Map();

function modularFootprint(item) {
  const key = `${item.type}|${item.modules || 1}|${item.detail || "high"}|${item.levels || 0}`;
  if (modularFootprints.has(key)) return modularFootprints.get(key);
  const posed = { ...item, x: 0, z: 0, yaw: 0, livedIn: 0, baseY: 0, elev: 0 };
  const local = partsToLocal(posed, generateItem(posed) || []);
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const part of local) {
    if (!part.p || !part.s) continue;
    x0 = Math.min(x0, part.p[0] - Math.abs(part.s[0]) / 2);
    x1 = Math.max(x1, part.p[0] + Math.abs(part.s[0]) / 2);
    z0 = Math.min(z0, part.p[2] - Math.abs(part.s[1]) / 2);
    z1 = Math.max(z1, part.p[2] + Math.abs(part.s[1]) / 2);
  }
  const fp = Number.isFinite(x0) ? { w: Math.max(0.2, x1 - x0), d: Math.max(0.2, z1 - z0) } : { w: 1, d: 1 };
  modularFootprints.set(key, fp);
  return fp;
}

export function itemFootprint(item) {
  if (modularSpec(item.type)) return modularFootprint(item);
  const packed = packFootprint(item);
  if (packed) return packed;
  const hero = heroFootprint(item.type === "sofa" ? { ...item, type: "linensofa" } : item);
  if (hero) return hero;
  const v4 = v4Footprint(item);
  if (v4) return v4;
  if (item.type === "bookshelf") {
    const m = shelfMetrics(item);
    return { w: m.width, d: m.depth };
  }
  if (item.type === "sofa") return { w: sofaWidth(item), d: 0.92 };
  if (item.type === "coffee") return { w: clamp(item.width || 1.15, 0.7, 1.8), d: 0.62 };
  if (item.type === "rug") return { w: clamp(item.width || 2.2, 1, 4), d: item.depth || 1.5 };
  return { w: 1, d: 1 };
}

export function defaultItem(type, x, z) {
  const base = {
    id: `${type}-${Math.random().toString(36).slice(2, 8)}`,
    type,
    x,
    z,
    yaw: 0,
    livedIn: type === "rug" || type === "jutrug" ? 0 : 0,
    detail: "high",
    seed: (Math.random() * 1e9) >>> 0,
  };
  Object.assign(base, v4Defaults(type), heroDefaults(type));
  if (type === "bookshelf") base.width = 1.24;
  if (["tallcyl", "bowlplanter", "sqplanter", "tablepot", "pairvase"].includes(type)) {
    base.potScale = 1;
    base.plantOffset = 0;
  }
  if (type === "sofa") base.width = 1.9;
  if (type === "coffee") base.width = 1.15;
  if (type === "rug") {
    base.width = 2.2;
    base.depth = 1.5;
  }
  return base;
}

export function defaultRoomRect(rect, extra = {}) {
  return defaultRoomPoly(rectPoints(rect), extra);
}

export function defaultWallRun(points, extra = {}) {
  return {
    ...defaultRoomPoly(points, extra),
    id: `wall-${Math.random().toString(36).slice(2, 8)}`,
    kind: "wall",
    open: true,
    points: points.map((p) => [p[0], p[1]]),
    skirting: false,
    cornice: false,
    floor: null,
  };
}

export function defaultRoomPoly(points, extra = {}) {
  return {
    id: `room-${Math.random().toString(36).slice(2, 8)}`,
    kind: "poly",
    open: false,
    points: ensureCCW(points.map((p) => [p[0], p[1]])),
    height: extra.height || WALL_H,
    thickness: WALL_T,
    floor: { kind: "planks", pattern: "straight" },
    wallMaterial: MAT.plaster,
    trimMaterial: MAT.walnut,
    wallMats: {},
    removedWalls: [],
    skirting: true,
    cornice: true,
    openings: [],
    level: extra.level || 0,
    baseY: extra.baseY || 0,
  };
}

export function presetPoints(kind, cx, cz) {
  if (kind === "square") {
    return [[cx - 2.2, cz - 2.2], [cx + 2.2, cz - 2.2], [cx + 2.2, cz + 2.2], [cx - 2.2, cz + 2.2]];
  }
  if (kind === "l") {
    return [
      [cx - 2.6, cz - 2.2],
      [cx + 2.6, cz - 2.2],
      [cx + 2.6, cz + 0.2],
      [cx + 0.2, cz + 0.2],
      [cx + 0.2, cz + 2.4],
      [cx - 2.6, cz + 2.4],
    ];
  }
  const pts = [];
  const r = 2.5;
  for (let i = 0; i < 8; i++) {
    const a = (Math.PI / 4) * i + Math.PI / 8;
    pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return pts;
}

export function styledLivingRoom(cx = 0, cz = 0, extra = {}) {
  const room = defaultRoomRect({ x0: cx - 3.3, z0: cz - 2.7, x1: cx + 3.3, z1: cz + 2.7 }, extra);
  room.wallPaint = { 2: "arch_vertical_walnut_slats" };
  room.openings.push(
    { id: `door-${Math.random().toString(36).slice(2, 7)}`, kind: "door", pack: "arch_flush_walnut_door", wallIndex: 1, t: 0.28, width: 1.0, height: 2.15, sill: 0, style: "panel", hinge: "left", open: 55, detail: "high" },
    { id: `win-${Math.random().toString(36).slice(2, 7)}`, kind: "window", pack: "arch_large_picture_window", wallIndex: 1, t: 0.72, width: 1.7, height: 1.35, sill: 0.85, detail: "high" },
  );
  const items = [
    { ...defaultItem("rug_wool_border", cx + 0.1, cz + 0.05), livedIn: 0, baseY: extra.baseY || 0 },
    { ...defaultItem("sofa_modular_oatmeal", cx - 0.15, cz + 1.35), yaw: 180, livedIn: 0, seed: 11, baseY: extra.baseY || 0 },
    { ...defaultItem("coffee_marble_plinth", cx - 0.1, cz + 0.15), livedIn: 0, seed: 21, baseY: extra.baseY || 0 },
    { ...defaultItem("sideboard_mcm_walnut", cx - 2.55, cz - 0.15), yaw: 90, livedIn: 2, seed: 4, baseY: extra.baseY || 0 },
    { ...defaultItem("armchair_boucle_tub", cx + 1.55, cz + 0.35), yaw: 230, livedIn: 0, seed: 3, baseY: extra.baseY || 0 },
    { ...defaultItem("planter_tall_cyl_bush", cx + 2.45, cz - 1.85), livedIn: 0, seed: 8, baseY: extra.baseY || 0 },
  ];
  return { room, items };
}

export { WALL_H, WALL_T, FLOOR_T };
