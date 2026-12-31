/**
 * Gap / floater / thin-strip checker, ported from the hero pack's check_gaps.py.
 * Lights and *_ph triggers are exempt. Each item group is one piece.
 *
 * FLOATER   nearest gap to any other part > 0.5 mm
 * THIN      any axis < 2 cm and sitting within 2 cm of another part
 * NEAR-MISS nearest gap between 2 mm and 3 cm
 */

export const TOUCH_EPS = 0.0005;
export const NEAR_MIN = 0.002;
export const NEAR_MAX = 0.03;
export const THIN = 0.02;

const CORNERS = [];
for (const x of [-0.5, 0.5]) {
  for (const y of [-0.5, 0.5]) {
    for (const z of [0, 1]) CORNERS.push([x, y, z]);
  }
}

function rotMat(rx, ry, rz) {
  const ax = (rx * Math.PI) / 180;
  const ay = (ry * Math.PI) / 180;
  const az = (rz * Math.PI) / 180;
  const cx = Math.cos(ax);
  const sx = Math.sin(ax);
  const cy = Math.cos(ay);
  const sy = Math.sin(ay);
  const cz = Math.cos(az);
  const sz = Math.sin(az);
  // Ry @ Rx @ Rz, row-major 3x3
  const Rx = [
    [1, 0, 0],
    [0, cx, -sx],
    [0, sx, cx],
  ];
  const Ry = [
    [cy, 0, sy],
    [0, 1, 0],
    [-sy, 0, cy],
  ];
  const Rz = [
    [cz, -sz, 0],
    [sz, cz, 0],
    [0, 0, 1],
  ];
  return mul3(Ry, mul3(Rx, Rz));
}

function mul3(a, b) {
  const o = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      o[i][j] = a[i][0] * b[0][j] + a[i][1] * b[1][j] + a[i][2] * b[2][j];
    }
  }
  return o;
}

function apply(R, v) {
  return [
    R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
    R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
    R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2],
  ];
}

export function aabbOf(obj) {
  const p = obj.p || [0, 0, 0];
  if (!obj.s) return { min: p.slice(), max: p.slice() };
  const s = obj.s.map((v) => Math.abs(v));
  const R = rotMat(...(obj.r || [270, 0, 0]));
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const c of CORNERS) {
    const local = [c[0] * s[0], c[1] * s[1], c[2] * s[2]];
    const w = apply(R, local);
    for (let i = 0; i < 3; i++) {
      const v = w[i] + p[i];
      if (v < min[i]) min[i] = v;
      if (v > max[i]) max[i] = v;
    }
  }
  return { min, max };
}

function gapOf(a, b) {
  const d = [0, 1, 2].map((i) => Math.max(0, Math.max(a.min[i] - b.max[i], b.min[i] - a.max[i])));
  return Math.hypot(d[0], d[1], d[2]);
}

const PLANT_PROPS = new Set([
  "plant_1", "plant_2", "FernCover01", "FernCover02",
  "DwarfPalmettoPalm01", "DwarfPalmettoPalm02",
  "BananaPlantCover01", "BananaPlantCover02",
  "Bush1", "Bush2", "YoungCoconutPalm01", "FlowerPatch01",
  "GrS1", "GrS2", "GrS3", "GrS4", "GrS5", "GrS6", "GrS7", "GrS8", "GrS9",
]);

export function exempt(obj) {
  const n = obj.n || "";
  return n.startsWith("Light") || n.endsWith("_ph") || PLANT_PROPS.has(n);
}

export function checkPiece(objects) {
  const parts = (objects || []).filter((o) => o.p && !exempt(o));
  const boxes = parts.map(aabbOf);
  const res = { parts: parts.length, floater: [], thin: [], near_miss: [] };
  const n = parts.length;
  for (let i = 0; i < n; i++) {
    let best = 1e9;
    let bj = -1;
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const g = gapOf(boxes[i], boxes[j]);
      if (g < best) {
        best = g;
        bj = j;
      }
    }
    const o = parts[i];
    const info = {
      i,
      n: o.n,
      p: o.p,
      s: o.s,
      m: o.m,
      nearest_gap_mm: Math.round(best * 10000) / 10,
      nearest: bj >= 0 ? parts[bj].n : null,
    };
    if (n > 1 && best > TOUCH_EPS) res.floater.push(info);
    if (n > 1 && best >= NEAR_MIN && best <= NEAR_MAX) res.near_miss.push(info);
    if (o.s && Math.min(...o.s.map((v) => Math.abs(v))) < THIN && best <= THIN) {
      res.thin.push({ ...info, min_axis_cm: Math.round(Math.min(...o.s.map((v) => Math.abs(v))) * 10000) / 100 });
    }
  }
  return res;
}

export function summarize(res) {
  return {
    parts: res.parts,
    floaters: res.floater.length,
    thin: res.thin.length,
    near: res.near_miss.length,
    ok: res.floater.length + res.thin.length + res.near_miss.length === 0,
  };
}
