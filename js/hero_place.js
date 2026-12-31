/**
 * Hero placement helpers.
 * Local frame matches the Python generators: X width, Y up, Z depth.
 * At item yaw 0, local +Z maps to world +Z.
 * Upright pose r = [270, yaw, 0], p = bottom centre, s = [wx, dz, hy].
 */
import { localToWorld, round3, round3v, applyEuler } from "./transform.js";

export const WHITE = [1, 1, 1];
export const MIN_AXIS = 0.02;

export const LIGHT_WARM = [0.3737, 0.3116, 0.2246];
export const LIGHT_AMBER = [0.2789, 0.1973, 0.0749];
export const LIGHT_ACCENT = [0.4667, 0.4235, 0.3176];
export const DOWN_ROT = [341.99, 180, 180];

function thick(v) {
  const n = Math.abs(v);
  return n < MIN_AXIS ? MIN_AXIS : n;
}

export class Hero {
  constructor(item) {
    this.item = item;
    this.origin = [
      item.x,
      0.02 + (item.elev || 0) + (item.baseY || 0),
      item.z,
    ];
    this.yaw = item.yaw || 0;
    this.objs = [];
    this.tint = item.tint || WHITE;
  }

  worldPoint(cx, y, cz) {
    return localToWorld(this.origin, this.yaw, cx, -cz, y);
  }

  color(c) {
    const base = c || WHITE;
    const t = this.tint;
    return [round3(base[0] * t[0]), round3(base[1] * t[1]), round3(base[2] * t[2])];
  }

  place(name, cx, y0, cz, wx, dz, hy, color, mat, yaw = 0) {
    if (wx <= 0 || dz <= 0 || hy <= 0) return;
    wx = thick(wx);
    dz = thick(dz);
    hy = thick(hy);
    const p = this.worldPoint(cx, y0, cz);
    const obj = {
      n: name,
      p: round3v(p),
      r: [270, round3((this.yaw + yaw) % 360), 0],
      s: round3v([wx, dz, hy]),
      c: this.color(color),
    };
    if (mat) obj.m = mat;
    this.objs.push(obj);
    return obj;
  }

  box(cx, y0, cz, wx, dz, hy, color, mat, yaw = 0) {
    return this.place("Box", cx, y0, cz, wx, dz, hy, color, mat, yaw);
  }
  boxCh(cx, y0, cz, wx, dz, hy, color, mat, yaw = 0) {
    return this.place("BoxCh", cx, y0, cz, wx, dz, hy, color, mat, yaw);
  }
  soft(cx, y0, cz, wx, dz, hy, color, mat, yaw = 0) {
    return this.place("BoxSoft1", cx, y0, cz, wx, dz, hy, color, mat, yaw);
  }
  sofa2(cx, y0, cz, wx, dz, hy, color, mat, yaw = 0) {
    return this.place("Sofa2", cx, y0, cz, wx, dz, hy, color, mat, yaw);
  }
  cyl(cx, y0, cz, dia, hy, color, mat) {
    return this.place("Cylinder", cx, y0, cz, dia, dia, hy, color, mat, 0);
  }
  sphere(cx, y0, cz, dx, dz, hy, color, mat) {
    return this.place("Sphere", cx, y0, cz, dx, dz, hy, color, mat, 0);
  }

  /** Tilted primitive. centre is local geometric centre. */
  tilted(name, centre, wx, dz, hy, color, mat, rx, ry, rz = 0) {
    wx = thick(wx);
    dz = thick(dz);
    hy = thick(hy);
    const rLocal = [rx, ry, rz];
    const up = applyEuler([0, 0, hy / 2], rLocal);
    const pivotLocal = [centre[0] - up[0], centre[1] - up[1], centre[2] - up[2]];
    // pivotLocal is in Python axes (x, y-up, z). Convert to world.
    const p = this.worldPoint(pivotLocal[0], pivotLocal[1], pivotLocal[2]);
    const obj = {
      n: name,
      p: round3v(p),
      r: [round3(rx), round3((ry + this.yaw) % 360), round3(rz)],
      s: round3v([wx, dz, hy]),
      c: this.color(color),
    };
    if (mat) obj.m = mat;
    this.objs.push(obj);
    return obj;
  }

  trigger(name, cx, y0, cz, yaw) {
    const p = this.worldPoint(cx, y0, cz);
    this.objs.push({
      n: name,
      p: round3v(p),
      r: [270, round3((this.yaw + yaw) % 360), 0],
    });
  }

  /**
   * Built-in prop. World files store these as n/p/r with r=[270, yaw, 0].
   * Scale is locked at [1,1,1] because the game mesh cannot be resized.
   */
  prop(name, cx, y0, cz, yaw = 0, scale = null) {
    const p = this.worldPoint(cx, y0, cz);
    const obj = {
      n: name,
      p: round3v(p),
      r: [270, round3((this.yaw + yaw) % 360), 0],
    };
    if (name === "plant_1") {
      // plant_1 is a full-size tree and cannot be scaled.
    } else if (scale) {
      obj.s = [round3(scale[0]), round3(scale[1]), round3(scale[2])];
    } else {
      obj.s = [1, 1, 1];
    }
    this.objs.push(obj);
  }

  light(kind, cx, y, cz, scale, color, rot) {
    const p = this.worldPoint(cx, y, cz);
    const r = rot ? [rot[0], round3((rot[1] + this.yaw) % 360), rot[2]] : [270, round3(this.yaw), 0];
    const s = round3(scale);
    this.objs.push({
      n: kind,
      p: round3v(p),
      r,
      s: [s, s, s],
      c: (color || LIGHT_WARM).map((v) => Math.round(v * 10000) / 10000),
    });
  }

  markFrom(index, tag) {
    for (let i = index; i < this.objs.length; i++) this.objs[i][tag] = true;
  }
}
