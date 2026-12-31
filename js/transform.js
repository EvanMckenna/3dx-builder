/**
 * 3DXChat placement helper.
 *
 * Verified against Evan's villa file:
 * - Y is up. 1 unit = 1 m.
 * - Box, BoxCh, BoxSoft1, Cylinder and Sphere all pivot at local (0,0,0).
 *   Extents: X ∈ [−sx/2, +sx/2], Y ∈ [−sy/2, +sy/2], Z ∈ [0, +sz].
 *   The object grows along local +Z from its pivot.
 * - Standard upright pose: r = [270, yaw, 0],
 *   p = [centre_x, bottom_y, centre_z],
 *   s = [width_x, depth_z, height_y].
 * - Cylinder uses the same rule: length along local +Z.
 *   Upright legs: r = [270, yaw, 0], p at the bottom.
 *   Horizontal cylinders are avoided; rolls use BoxSoft1.
 *
 * Yaw sign: positive yaw turns local +X toward world −Z.
 * local +X = (cos yaw, 0, −sin yaw)
 * yaw = atan2(−dirZ, dirX)
 *
 * sofa_ph: one per straight run, no s/c/m, y = floor + 0.06.
 * yaw 270 → long axis along world X (faces +Z)
 * yaw 180 → long axis along world Z (faces −X)
 *
 * Every exported primitive in this app is produced by these helpers.
 */

export const UPRIGHT_RX = 270;
export const WHITE = [1, 1, 1];

const DEG = Math.PI / 180;

export function round3(n) {
  return Math.round(n * 1000) / 1000;
}

export function round3v(v) {
  return [round3(v[0]), round3(v[1]), round3(v[2])];
}

export function clamp(n, a, b) {
  return Math.max(a, Math.min(b, n));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function yawFromDir(dx, dz) {
  return ((Math.atan2(-dz, dx) / DEG) + 360) % 360;
}

export function dirFromYaw(yaw) {
  const a = yaw * DEG;
  return [Math.cos(a), -Math.sin(a)];
}

/**
 * Convert a local offset into world space for an upright object.
 * After r=[270,yaw,0]:
 *   local +X → (cos yaw, 0, −sin yaw)
 *   local +Y → (−sin yaw, 0, −cos yaw) wait: Rx(270) maps local +Y to world −Z,
 *              then yaw is applied.
 *   local +Z → (0, 1, 0)
 */
export function localToWorld(origin, yaw, lx, ly, lz) {
  const a = yaw * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  // Rx(270): (lx, ly, lz) → (lx, lz, −ly)
  const x0 = lx;
  const y0 = lz;
  const z0 = -ly;
  // Yaw around world Y: +X → (c, 0, −s), +Z → (s, 0, c)
  return [
    origin[0] + x0 * c + z0 * s,
    origin[1] + y0,
    origin[2] - x0 * s + z0 * c,
  ];
}

export function worldToLocal(origin, yaw, wx, wy, wz) {
  const a = yaw * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  const dx = wx - origin[0];
  const dy = wy - origin[1];
  const dz = wz - origin[2];
  const x0 = dx * c - dz * s;
  const z0 = dx * s + dz * c;
  return [x0, -z0, dy];
}

function rotateZ(x, y, z, deg) {
  const a = deg * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c - y * s, x * s + y * c, z];
}

function rotateX(x, y, z, deg) {
  const a = deg * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x, y * c - z * s, y * s + z * c];
}

function rotateY(x, y, z, deg) {
  const a = deg * DEG;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [x * c + z * s, y, -x * s + z * c];
}

/** Apply stored Euler r=[rx,ry,rz] in Unity order: Z, then X, then Y. */
export function applyEuler(v, r) {
  let [x, y, z] = v;
  [x, y, z] = rotateZ(x, y, z, r[2] || 0);
  [x, y, z] = rotateX(x, y, z, r[0] || 0);
  [x, y, z] = rotateY(x, y, z, r[1] || 0);
  return [x, y, z];
}

/**
 * Place any verified primitive from a desired geometric centre, local size, and yaw.
 * size = [local X, local Y, local Z] = [width, depth, height] when upright.
 * The pivot lands at the bottom-face centre: p = [cx, bottom_y, cz] for lean = 0.
 */
export function placePrimitive({
  name = "Box",
  center,
  size,
  yaw = 0,
  lean = 0,
  material,
  color = WHITE,
}) {
  const height = size[2];
  const r = [UPRIGHT_RX, yaw, lean];
  const up = applyEuler([0, 0, height / 2], r);
  const p = [center[0] - up[0], center[1] - up[1], center[2] - up[2]];
  const obj = {
    n: name,
    p: round3v(p),
    r: [round3(r[0]), round3(r[1]), round3(r[2])],
    s: round3v(size),
    c: color.slice(),
  };
  if (material) obj.m = material;
  return obj;
}

export function placeBoxLike(opts) {
  return placePrimitive(opts);
}

/** Upright cylinder. Length runs along local +Z; pivot at the bottom. */
export function placeCylinder({
  center,
  diameter,
  length,
  yaw = 0,
  material,
  color = WHITE,
}) {
  return placePrimitive({
    name: "Cylinder",
    center,
    size: [diameter, diameter, length],
    yaw,
    material,
    color,
  });
}

/** Built-in props keep their catalogue pose; only position and yaw change. */
export function placeProp(name, position, yaw = 0) {
  return {
    n: name,
    p: round3v(position),
    r: [UPRIGHT_RX, round3(yaw), 0],
  };
}

/** Sit trigger: one per straight sofa run. No scale, colour, or material. */
export function placeSofaTrigger(position, yaw) {
  return {
    n: "sofa_ph",
    p: round3v(position),
    r: [UPRIGHT_RX, round3(yaw), 0],
  };
}

/**
 * Recover a viewport pose from an exported object so rendering uses the same rules.
 */
export function poseFromObject(obj) {
  const name = obj.n;
  const p = obj.p || [0, 0, 0];
  const r = obj.r || [0, 0, 0];
  const s = obj.s || [1, 1, 1];

  if (name && name.startsWith("Light")) {
    const scale = Math.abs(s[0] || 0.2);
    return {
      kind: "light",
      center: [p[0], p[1], p[2]],
      size: [0.08, 0.08, 0.08],
      yaw: r[1] || 0,
      r,
      scale,
    };
  }

  const plant = name && /^(plant_|FernCover|DwarfPalmetto|BananaPlant|Bush|YoungCoconut|FlowerPatch|GrS)/.test(name);
  if (plant) {
    return {
      kind: "plant",
      center: [p[0], p[1], p[2]],
      size: obj.s ? [Math.abs(obj.s[0]), Math.abs(obj.s[1]), Math.abs(obj.s[2])] : [1, 1, 1],
      yaw: r[1] || 0,
      r,
      plant: name,
    };
  }

  if (!obj.s) {
    const sofa = name === "sofa_ph" || name === "bed_ph";
    const chair = name === "chair_ph";
    const yaw = r[1] || 0;
    const alongX = Math.abs(((yaw % 180) + 180) % 180 - 90) < 1;
    return {
      kind: plant ? "plant" : "prop",
      center: [p[0], p[1] + (sofa || chair ? 0.02 : plant ? 0 : 0.08), p[2]],
      size: sofa ? (alongX ? [1.8, 0.7, 0.04] : [0.7, 1.8, 0.04]) : chair ? [0.46, 0.46, 0.04] : [0.12, 0.12, 0.16],
      yaw,
      r,
      plant: plant ? name : null,
    };
  }

  const height = Math.abs(s[2]);
  const up = applyEuler([0, 0, height / 2], r);
  const kind = name === "Cylinder" ? "cylinder" : name === "Tube" ? "tube" : name === "Sphere" ? "sphere" : name === "Dish1" || name === "Dish2" ? "dish" : name === "SemiArchCh2" ? "arch" : "box";
  return {
    kind,
    center: [p[0] + up[0], p[1] + up[1], p[2] + up[2]],
    size: [Math.abs(s[0]), Math.abs(s[1]), height],
    diameter: (Math.abs(s[0]) + Math.abs(s[1])) * 0.5,
    length: height,
    yaw: r[1] || 0,
    lean: r[2] || 0,
    r,
  };
}

export function offsetObject(obj, origin) {
  const next = { ...obj };
  if (obj.p) next.p = round3v([obj.p[0] + origin[0], obj.p[1] + origin[1], obj.p[2] + origin[2]]);
  if (obj.objects) next.objects = obj.objects.map((child) => offsetObject(child, origin));
  return next;
}

export function countObjects(nodes) {
  let n = 0;
  for (const node of nodes) {
    if (node.n === "group" && node.objects) n += countObjects(node.objects);
    else n += 1;
  }
  return n;
}

export function flattenObjects(nodes, out = []) {
  for (const node of nodes || []) {
    if (node.n === "group" && node.objects) flattenObjects(node.objects, out);
    else out.push(node);
  }
  return out;
}
