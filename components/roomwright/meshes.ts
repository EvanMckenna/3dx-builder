import * as THREE from "three";
import { generateItem } from "@/js/generate.js";
import { viewColor } from "@/js/materials.js";
import { plantStandIn } from "@/js/plants.js";
import { poseFromObject, applyEuler } from "@/js/transform.js";

type WorldPart = {
  n?: string;
  p?: number[];
  r?: number[];
  s?: number[];
  c?: number[];
  m?: string;
  objects?: WorldPart[];
  _accId?: string;
};

const DECOR_SCALE: Record<string, number> = {
  style_8: 0.68,
  style_10: 0.68,
  style_12: 0.67,
  style_14: 0.7,
  style_19: 0.64,
  style_58: 0.66,
};

const artCache = new Map<number, THREE.CanvasTexture>();

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 28);
const sphGeo = new THREE.SphereGeometry(0.5, 20, 14);
const shaped = new Map<string, THREE.BufferGeometry>();

function facedBox(sx: number, sy: number, sz: number, radius: number, crown = 0): THREE.BufferGeometry {
  const key = `${sx.toFixed(3)}:${sy.toFixed(3)}:${sz.toFixed(3)}:${radius.toFixed(3)}:${crown.toFixed(3)}`;
  const hit = shaped.get(key);
  if (hit) return hit;
  const geo = new THREE.BoxGeometry(sx, sy, sz, radius > 0.001 ? 5 : 1, radius > 0.001 ? 3 : 1, radius > 0.001 ? 5 : 1);
  if (radius > 0.001 || crown > 0) {
    const pos = geo.attributes.position;
    if (!pos) return geo;
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const r = Math.max(0, Math.min(radius, hx * 0.45, hy * 0.45, hz * 0.45));
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      if (r > 0.001) {
        const cx = Math.max(-(hx - r), Math.min(hx - r, x));
        const cy = Math.max(-(hy - r), Math.min(hy - r, y));
        const cz = Math.max(-(hz - r), Math.min(hz - r, z));
        const dx = x - cx;
        const dy = y - cy;
        const dz = z - cz;
        const len = Math.hypot(dx, dy, dz) || 1;
        if (Math.abs(x) > hx - r || Math.abs(y) > hy - r || Math.abs(z) > hz - r) {
          x = cx + (dx / len) * r;
          y = cy + (dy / len) * r;
          z = cz + (dz / len) * r;
        }
      }
      if (crown > 0 && y > hy * 0.35) {
        const u = 1 - (x / hx) ** 2;
        const v = 1 - (z / hz) ** 2;
        y += crown * Math.max(0, u) * Math.max(0, v) * ((y - hy * 0.35) / (hy * 0.65));
      }
      pos.setXYZ(i, x, y, z);
    }
    geo.computeVertexNormals();
  }
  shaped.set(key, geo);
  return geo;
}

function tubeGeo(): THREE.BufferGeometry {
  const hit = shaped.get("tube");
  if (hit) return hit;
  const geo = new THREE.LatheGeometry([
    new THREE.Vector2(0.42, -0.5),
    new THREE.Vector2(0.5, -0.5),
    new THREE.Vector2(0.5, 0.5),
    new THREE.Vector2(0.42, 0.5),
    new THREE.Vector2(0.42, -0.5),
  ], 24);
  shaped.set("tube", geo);
  return geo;
}

function materialOf(part: WorldPart): THREE.MeshStandardMaterial {
  const name = part.m || "";
  let hex = viewColor(name, 0xc8c2b6) as number;
  if (part.c && part.c.length === 3) {
    const r = Math.round(((hex >> 16) & 255) * (part.c[0] ?? 1));
    const g = Math.round(((hex >> 8) & 255) * (part.c[1] ?? 1));
    const b = Math.round((hex & 255) * (part.c[2] ?? 1));
    hex = (r << 16) | (g << 8) | b;
  }
  const fabric = /Fabric|Blanket|Carpet|linen/i.test(name);
  const leather = /Leather/i.test(name);
  const metal = /metal|Metal|brass/i.test(name);
  const wood = /Wood|wood|walnut/i.test(name);
  const glass = /Glass/i.test(name);
  const glow = name === "Illum FLAT" || Boolean(part.n?.startsWith("Light"));
  if (fabric && part.c && part.c.length === 3) {
    const r = Math.round(Math.min(1, part.c[0] ?? 1) * 232);
    const g = Math.round(Math.min(1, part.c[1] ?? 1) * 214);
    const b = Math.round(Math.min(1, part.c[2] ?? 1) * 196);
    hex = (r << 16) | (g << 8) | b;
  }
  return new THREE.MeshStandardMaterial({
    color: hex,
    roughness: glow ? 0.32 : glass ? 0.08 : fabric ? 0.92 : leather ? 0.48 : metal ? 0.32 : wood ? 0.58 : 0.72,
    metalness: metal ? 0.72 : glass ? 0.05 : 0.02,
    transparent: glass,
    opacity: glass ? 0.45 : 1,
    emissive: glow ? 0xffe2a0 : 0x000000,
    emissiveIntensity: glow ? 1.4 : 0,
  });
}

function orient(mesh: THREE.Object3D, r: number[]): void {
  const xAxis = applyEuler([1, 0, 0], r);
  const yAxis = applyEuler([0, 0, 1], r);
  const zAxis = applyEuler([0, 1, 0], r);
  const basis = new THREE.Matrix4().makeBasis(
    new THREE.Vector3(xAxis[0], xAxis[1], xAxis[2]),
    new THREE.Vector3(yAxis[0], yAxis[1], yAxis[2]),
    new THREE.Vector3(zAxis[0], zAxis[1], zAxis[2]),
  );
  mesh.quaternion.setFromRotationMatrix(basis);
}

function addPlant(group: THREE.Group, part: WorldPart, owner: string): void {
  const stand = plantStandIn(part.n, part.s || [1, 1, 1]);
  const plant = new THREE.Group();
  const green = new THREE.MeshStandardMaterial({ color: stand.kind === "wheat" ? "#8a7a42" : "#5f7d52", roughness: 0.9 });
  if (stand.kind === "tree") {
    const trunk = new THREE.Mesh(cylGeo, new THREE.MeshStandardMaterial({ color: "#6a5340", roughness: 0.86 }));
    trunk.scale.set(0.09, stand.h * 0.45, 0.09);
    trunk.position.y = stand.h * 0.22;
    const crown = new THREE.Mesh(sphGeo, green);
    crown.scale.set(stand.r * 1.3, stand.r * 1.1, stand.r * 1.3);
    crown.position.y = stand.h * 0.62;
    plant.add(trunk, crown);
  } else if (stand.kind === "bush") {
    const pot = new THREE.Mesh(cylGeo, new THREE.MeshStandardMaterial({ color: "#c4a484", roughness: 0.7 }));
    pot.scale.set(stand.r * 0.7, stand.h * 0.28, stand.r * 0.7);
    pot.position.y = stand.h * 0.14;
    plant.add(pot);
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * Math.PI * 2;
      const leaf = new THREE.Mesh(sphGeo, new THREE.MeshStandardMaterial({ color: i % 2 ? "#4f7348" : "#6d8b58", roughness: 0.88 }));
      leaf.scale.set(stand.r * 0.42, stand.r * 0.34, stand.r * 0.42);
      leaf.position.set(Math.cos(a) * stand.r * 0.32, stand.h * (0.42 + (i % 3) * 0.08), Math.sin(a) * stand.r * 0.32);
      plant.add(leaf);
    }
    const heart = new THREE.Mesh(sphGeo, green);
    heart.scale.set(stand.r * 0.7, stand.r * 0.62, stand.r * 0.7);
    heart.position.y = stand.h * 0.58;
    plant.add(heart);
  } else {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const blade = new THREE.Mesh(boxGeo, green);
      blade.scale.set(0.016, stand.h * 0.72, 0.028);
      blade.position.set(Math.cos(a) * stand.r * 0.22, stand.h * 0.36, Math.sin(a) * stand.r * 0.22);
      blade.rotation.z = Math.cos(a) * 0.35;
      blade.rotation.x = Math.sin(a) * 0.35;
      plant.add(blade);
    }
  }
  plant.position.set(part.p?.[0] ?? 0, part.p?.[1] ?? 0, part.p?.[2] ?? 0);
  plant.rotation.y = THREE.MathUtils.degToRad(part.r?.[1] ?? 0);
  plant.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { rwOwner: owner };
  });
  group.add(plant);
}

function addPart(group: THREE.Group, part: WorldPart, owner: string, type = ""): void {
  if (part.n === "group" && part.objects) {
    for (const child of part.objects) addPart(group, child, owner, type);
    return;
  }
  if (!part.p) return;
  if (part.n === "sofa_ph" || part.n === "chair_ph" || part.n === "bed_ph") return;
  const pose = poseFromObject(part);
  if (pose.kind === "plant") {
    addPlant(group, part, owner);
    return;
  }
  let mesh: THREE.Mesh;
  if (pose.kind === "cylinder" || part.n === "Cylinder") {
    mesh = new THREE.Mesh(cylGeo, materialOf(part));
    mesh.scale.set(pose.diameter ?? 1, pose.length ?? 1, pose.diameter ?? 1);
  } else if (pose.kind === "sphere" || part.n === "Sphere") {
    mesh = new THREE.Mesh(sphGeo, materialOf(part));
    mesh.scale.set(pose.size[0] ?? 1, pose.size[2] ?? 1, pose.size[1] ?? 1);
  } else if (pose.kind === "tube" || part.n === "Tube") {
    mesh = new THREE.Mesh(tubeGeo(), materialOf(part));
    mesh.scale.set(pose.size[0] ?? 1, pose.size[2] ?? 1, pose.size[1] ?? 1);
  } else if (pose.kind === "light") {
    const shade = new THREE.Mesh(cylGeo, new THREE.MeshStandardMaterial({ color: "#f6efe4", roughness: 0.7, emissive: "#ffe2b0", emissiveIntensity: 0.35 }));
    shade.scale.set(0.34, 0.22, 0.34);
    shade.position.set(pose.center[0] ?? 0, (pose.center[1] ?? 0) + 0.02, pose.center[2] ?? 0);
    shade.castShadow = true;
    shade.userData = { rwOwner: owner };
    group.add(shade);
    mesh = new THREE.Mesh(sphGeo, materialOf({ ...part, n: "LightP", m: "Illum FLAT" }));
    mesh.scale.setScalar(0.1);
  } else {
    let sx = pose.size[0] ?? 1;
    let sy = pose.size[2] ?? 1;
    let sz = pose.size[1] ?? 1;
    if ((type === "style_61" || type === "style_63") && Math.min(sx, sy, sz) > 0.012 && Math.min(sx, sy, sz) < 0.02) {
      if (sx < 0.02) sx = 0.01;
      if (sy < 0.02) sy = 0.01;
      if (sz < 0.02) sz = 0.01;
    }
    const minDim = Math.min(sx, sy, sz);
    const radius = part.n === "Sofa2" ? minDim * 0.22 : part.n === "BoxSoft1" ? minDim * 0.18 : part.n === "BoxCh" ? Math.min(0.018, minDim * 0.22) : 0;
    const crown = part.n === "Sofa2" ? sy * 0.08 : 0;
    mesh = new THREE.Mesh(facedBox(sx, sy, sz, radius, crown), materialOf(part));
    if ((type === "style_61" || type === "style_63") && Math.min(sx, sy, sz) < 0.006 && Math.max(sx, sy) > 0.15) {
      mesh.userData.rwArt = true;
    }
  }
  mesh.position.set(pose.center[0] ?? 0, pose.center[1] ?? 0, pose.center[2] ?? 0);
  orient(mesh, pose.r || [270, 0, 0]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { ...mesh.userData, rwOwner: owner };
  group.add(mesh);
}

export function buildItemGroup(item: Record<string, unknown>): THREE.Group {
  const group = new THREE.Group();
  group.userData = { rwOwner: item.id };
  const type = String(item.type ?? "");
  const parts = scaleDecorParts((generateItem(item) || []) as WorldPart[], type, item);
  for (const part of parts) addPart(group, part, String(item.id), type);
  if (type === "style_61" || type === "style_63") dressFrame(group, String(item.id ?? type));
  return group;
}

function scaleDecorParts(parts: WorldPart[], type: string, item: Record<string, unknown>): WorldPart[] {
  const own = DECOR_SCALE[type];
  const origin = { x: Number(item.x) || 0, y: Number(item.baseY) || 0, z: Number(item.z) || 0 };
  const centers = new Map<string, { x: number; y: number; z: number; n: number }>();
  for (const part of parts) {
    if (!part._accId || !DECOR_SCALE[part._accId] || !part.p) continue;
    const hit = centers.get(part._accId) ?? { x: 0, y: 0, z: 0, n: 0 };
    hit.x += part.p[0] ?? 0;
    hit.y += part.p[1] ?? 0;
    hit.z += part.p[2] ?? 0;
    hit.n += 1;
    centers.set(part._accId, hit);
  }
  return parts.map((part) => {
    const scale = own ?? (part._accId ? DECOR_SCALE[part._accId] : undefined);
    if (!scale || !part.p || !part.s) return part;
    const center = part._accId ? centers.get(part._accId) : null;
    const cx = center ? center.x / center.n : origin.x;
    const cy = center ? center.y / center.n : origin.y;
    const cz = center ? center.z / center.n : origin.z;
    return {
      ...part,
      p: [cx + ((part.p[0] ?? 0) - cx) * scale, cy + ((part.p[1] ?? 0) - cy) * scale, cz + ((part.p[2] ?? 0) - cz) * scale],
      s: part.s.map((value) => value * scale),
    };
  });
}

function artTexture(seed: string): THREE.CanvasTexture {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619) >>> 0;
  const variant = hash % 5;
  const cached = artCache.get(variant);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#f3eadf";
    ctx.fillRect(0, 0, 128, 160);
    if (variant === 0) {
      ctx.fillStyle = "#c46a4a";
      ctx.beginPath();
      ctx.ellipse(58, 78, 34, 46, -0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#efe4d4";
      ctx.beginPath();
      ctx.arc(86, 46, 16, 0, Math.PI * 2);
      ctx.fill();
    } else if (variant === 1) {
      ctx.strokeStyle = "#6d4c3d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(24, 118);
      ctx.quadraticCurveTo(64, 28, 104, 112);
      ctx.stroke();
      ctx.fillStyle = "#8aa084";
      ctx.fillRect(28, 108, 72, 18);
    } else if (variant === 2) {
      ctx.fillStyle = "#d7c2aa";
      ctx.fillRect(0, 96, 128, 64);
      ctx.fillStyle = "#c46a4a";
      ctx.beginPath();
      ctx.moveTo(0, 104);
      ctx.lineTo(46, 62);
      ctx.lineTo(78, 98);
      ctx.lineTo(128, 54);
      ctx.lineTo(128, 160);
      ctx.lineTo(0, 160);
      ctx.fill();
      ctx.fillStyle = "#8aa084";
      ctx.fillRect(0, 124, 128, 36);
    } else if (variant === 3) {
      ctx.fillStyle = "#8aa084";
      ctx.beginPath();
      ctx.ellipse(64, 86, 40, 28, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#c46a4a";
      ctx.beginPath();
      ctx.arc(48, 58, 18, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.strokeStyle = "#8a5a44";
      ctx.lineWidth = 1.5;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.moveTo(22, 36 + i * 18);
        ctx.lineTo(106, 28 + i * 20);
        ctx.stroke();
      }
      ctx.fillStyle = "#d7b48a";
      ctx.fillRect(36, 96, 56, 28);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  artCache.set(variant, texture);
  return texture;
}

function dressFrame(group: THREE.Group, seed: string): void {
  const texture = artTexture(seed);
  group.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (mesh.userData.rwArt) {
      mesh.material = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.72 });
    }
  });
}

function solid(color: string, roughness = 0.72, metalness = 0.02): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function oakDeck(tint: string): THREE.MeshStandardMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 16) {
      ctx.fillStyle = y % 32 === 0 ? "rgba(255,255,255,0.08)" : "rgba(90,52,28,0.08)";
      ctx.fillRect(0, y, 128, 14);
      ctx.fillStyle = "rgba(90, 52, 28, 0.2)";
      ctx.fillRect(0, y + 14, 128, 2);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 2);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.55, color: "#ffffff" });
}

function addBox(group: THREE.Group, owner: string, x: number, y: number, z: number, w: number, h: number, d: number, material: THREE.Material): void {
  const mesh = new THREE.Mesh(boxGeo, material);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { rwOwner: owner };
  group.add(mesh);
}

export function buildPlatformGroup(platform: {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  height: number;
  led?: boolean;
  steps?: boolean;
  mezzanine?: boolean;
  railing?: "glass" | "metal" | "timber" | "halfwall";
  railings?: Partial<Record<"north" | "south" | "east" | "west", "glass" | "metal" | "timber" | "halfwall">>;
  curve?: { ax: number; az: number; bx: number; bz: number; bulge: number; segments: number };
}): THREE.Group {
  const group = new THREE.Group();
  const deck = oakDeck(platform.mezzanine ? "#e2c8aa" : "#d7b48a");
  const rise = platform.mezzanine ? Math.max(platform.height, 2.2) : platform.height;
  if (platform.mezzanine) {
    addBox(group, platform.id, platform.x, rise, platform.z, platform.w, 0.12, platform.d, deck);
    const post = solid("#8d6a4e", 0.7);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      addBox(group, platform.id, platform.x + dx * (platform.w / 2 - 0.06), rise / 2, platform.z + dz * (platform.d / 2 - 0.06), 0.055, rise, 0.055, post);
    }
  } else {
    addBox(group, platform.id, platform.x, rise / 2, platform.z, platform.w, rise, platform.d, solid("#c4a07a", 0.7));
    addBox(group, platform.id, platform.x, rise + 0.02, platform.z, platform.w + 0.03, 0.04, platform.d + 0.03, deck);
  }
  if (platform.curve) addCurvedEdge(group, platform, rise, deck);
  if (platform.steps !== false && !platform.mezzanine) {
    const steps = Math.max(3, Math.round(rise / 0.15));
    const stepD = 0.28;
    const treadW = Math.min(platform.w * 0.72, 1.45);
    for (let i = 0; i < steps; i++) {
      const top = rise * ((i + 1) / steps);
      const z = platform.z + platform.d / 2 + stepD * (steps - i - 0.5);
      addBox(group, platform.id, platform.x, top / 2, z, treadW, top, stepD, solid("#d2a57a", 0.58));
      addBox(group, platform.id, platform.x, top - 0.012, z, treadW + 0.01, 0.024, stepD + 0.01, oakDeck("#e0c09a"));
      if (platform.led) {
        const led = new THREE.MeshStandardMaterial({ color: "#ffe7b0", emissive: "#ffcc77", emissiveIntensity: 2.2, roughness: 0.28 });
        addBox(group, platform.id, platform.x, top - 0.07, z + stepD / 2 + 0.006, treadW * 0.92, 0.028, 0.03, led);
      }
    }
  }
  if (platform.mezzanine) {
    const edge = solid("#b08968", 0.6);
    addBox(group, platform.id, platform.x, rise + 0.08, platform.z - platform.d / 2, platform.w + 0.04, 0.08, 0.06, edge);
    addBox(group, platform.id, platform.x, rise + 0.08, platform.z + platform.d / 2, platform.w + 0.04, 0.08, 0.06, edge);
    addBox(group, platform.id, platform.x - platform.w / 2, rise + 0.08, platform.z, 0.06, 0.08, platform.d + 0.04, edge);
    addBox(group, platform.id, platform.x + platform.w / 2, rise + 0.08, platform.z, 0.06, 0.08, platform.d + 0.04, edge);
  }
  addRailing(group, platform, rise);
  return group;
}

function addCurvedEdge(
  group: THREE.Group,
  platform: { id: string; curve?: { ax: number; az: number; bx: number; bz: number; bulge: number } },
  rise: number,
  material: THREE.Material,
): void {
  const curve = platform.curve;
  if (!curve) return;
  const a = { x: curve.ax, z: curve.az };
  const b = { x: curve.bx, z: curve.bz };
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const span = Math.hypot(dx, dz) || 1;
  const nx = -dz / span;
  const nz = dx / span;
  let prev = a;
  for (let i = 1; i <= 36; i++) {
    const t = i / 36;
    const bend = Math.sin(Math.PI * t) * curve.bulge;
    const point = { x: a.x + dx * t + nx * bend, z: a.z + dz * t + nz * bend };
    const cx = (prev.x + point.x) / 2;
    const cz = (prev.z + point.z) / 2;
    const len = Math.hypot(point.x - prev.x, point.z - prev.z) + 0.02;
    const mesh = new THREE.Mesh(boxGeo, material);
    mesh.scale.set(len, 0.08, 0.22);
    mesh.position.set(cx, rise + 0.02, cz);
    mesh.rotation.y = -Math.atan2(point.z - prev.z, point.x - prev.x);
    mesh.castShadow = true;
    mesh.userData = { rwOwner: platform.id };
    group.add(mesh);
    prev = point;
  }
  void mx;
  void mz;
}

function addRailing(
  group: THREE.Group,
  platform: {
    id: string;
    x: number;
    z: number;
    w: number;
    d: number;
    railing?: string;
    railings?: Partial<Record<"north" | "south" | "east" | "west", string>>;
    steps?: boolean;
    mezzanine?: boolean;
  },
  rise: number,
): void {
  const y = rise + 0.46;
  const edges: ["north" | "south" | "east" | "west", number, number, number, number][] = [
    ["north", platform.x, platform.z - platform.d / 2, platform.w, 0.04],
    ["south", platform.x, platform.z + platform.d / 2, platform.w, 0.04],
    ["west", platform.x - platform.w / 2, platform.z, 0.04, platform.d],
    ["east", platform.x + platform.w / 2, platform.z, 0.04, platform.d],
  ];
  for (const [edge, x, z, w, d] of edges) {
    if (edge === "south" && platform.steps !== false && !platform.mezzanine) continue;
    const style = platform.railings?.[edge] ?? platform.railing;
    if (!style) continue;
    if (style === "glass") {
      const glass = new THREE.MeshStandardMaterial({ color: "#f7fcfd", roughness: 0.03, metalness: 0.04, transparent: true, opacity: 0.16, depthWrite: false });
      addBox(group, platform.id, x, y, z, Math.max(w - 0.03, 0.012), 0.86, Math.max(d - 0.03, 0.012), glass);
      const lip = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.08, metalness: 0.02, transparent: true, opacity: 0.55, depthWrite: false });
      addBox(group, platform.id, x, rise + 0.88, z, w, 0.012, d, lip);
      const metal = solid("#d5cec6", 0.42, 0.22);
      addBox(group, platform.id, x, rise + 0.92, z, w + 0.01, 0.016, d + 0.01, metal);
      const posts = Math.max(2, Math.round(Math.max(w, d) / 0.85));
      for (let i = 0; i <= posts; i++) {
        const t = i / posts - 0.5;
        const px = w > d ? x + t * w : x;
        const pz = d >= w ? z + t * d : z;
        addBox(group, platform.id, px, rise + 0.46, pz, 0.014, 0.9, 0.014, metal);
      }
    } else if (style === "metal") {
      addBox(group, platform.id, x, rise + 0.9, z, w, 0.03, d, solid("#b7a48c", 0.35, 0.45));
      addBox(group, platform.id, x, rise + 0.48, z, w, 0.02, d, solid("#b7a48c", 0.35, 0.45));
    } else if (style === "timber") {
      const wood = solid("#8a5a3c", 0.7);
      addBox(group, platform.id, x, rise + 0.9, z, w, 0.04, d, wood);
      const count = Math.max(2, Math.round(Math.max(w, d) / 0.18));
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count - 0.5;
        const px = w > d ? x + t * w : x;
        const pz = d > w ? z + t * d : z;
        addBox(group, platform.id, px, rise + 0.46, pz, 0.03, 0.88, 0.03, wood);
      }
    } else {
      addBox(group, platform.id, x, rise + 0.45, z, Math.max(w, 0.12), 0.9, Math.max(d, 0.12), solid("#efe4d6", 0.86));
      addBox(group, platform.id, x, rise + 0.92, z, Math.max(w, 0.16), 0.05, Math.max(d, 0.16), solid("#c46a4a", 0.7));
    }
  }
}

export function buildFeatureGroup(feature: { id: string; kind: string; x: number; y: number; z: number; yaw: number }): THREE.Group {
  const group = new THREE.Group();
  group.position.set(feature.x, feature.y, feature.z);
  group.rotation.y = (feature.yaw * Math.PI) / 180;
  if (feature.kind === "cove") {
    const led = new THREE.MeshStandardMaterial({ color: "#fff1cc", emissive: "#ffd89a", emissiveIntensity: 1.6, roughness: 0.32 });
    addBox(group, feature.id, 0, 0, 0, 1.8, 0.05, 0.08, led);
    addBox(group, feature.id, 0, -0.04, 0, 1.86, 0.03, 0.12, solid("#f6ebe1", 0.8));
  } else if (feature.kind === "spice") {
    addBox(group, feature.id, 0, 0.22, 0, 0.78, 0.46, 0.12, solid("#8a5a3c"));
    addBox(group, feature.id, 0, 0.46, 0.02, 0.74, 0.025, 0.14, solid("#c4a484"));
    const jars = ["#c46a4a", "#efe6d6", "#6d8b58", "#d7b48a", "#8a5a3c"];
    for (let i = 0; i < 5; i++) {
      const jar = new THREE.Mesh(cylGeo, solid(jars[i] ?? "#efe6d6", 0.45));
      jar.scale.set(0.07, 0.12, 0.07);
      jar.position.set(-0.28 + i * 0.14, 0.28, 0.06);
      jar.castShadow = true;
      jar.userData = { rwOwner: feature.id };
      group.add(jar);
    }
  } else if (feature.kind === "shelf") {
    addBox(group, feature.id, 0, 0.28, 0, 1.05, 0.04, 0.26, solid("#6d4c3d"));
    addBox(group, feature.id, 0, 0.64, 0, 1.05, 0.04, 0.26, solid("#6d4c3d"));
    addBox(group, feature.id, -0.46, 0.46, -0.08, 0.03, 0.4, 0.03, solid("#8d8176", 0.35, 0.4));
    addBox(group, feature.id, 0.46, 0.46, -0.08, 0.03, 0.4, 0.03, solid("#8d8176", 0.35, 0.4));
    const bowl = new THREE.Mesh(sphGeo, solid("#efe6d6", 0.5));
    bowl.scale.set(0.16, 0.08, 0.16);
    bowl.position.set(-0.28, 0.36, 0.02);
    bowl.userData = { rwOwner: feature.id };
    group.add(bowl);
    const vase = new THREE.Mesh(cylGeo, solid("#c46a4a", 0.48));
    vase.scale.set(0.1, 0.16, 0.1);
    vase.position.set(0.24, 0.74, 0.02);
    vase.userData = { rwOwner: feature.id };
    group.add(vase);
  } else if (feature.kind === "utensils") {
    const crock = new THREE.Mesh(cylGeo, solid("#f3ebe3", 0.55));
    crock.scale.set(0.16, 0.2, 0.16);
    crock.position.y = 0.1;
    crock.castShadow = true;
    crock.userData = { rwOwner: feature.id };
    group.add(crock);
    addBox(group, feature.id, -0.03, 0.3, 0, 0.016, 0.26, 0.016, solid("#c4b09a", 0.35, 0.45));
    addBox(group, feature.id, 0.025, 0.32, 0.015, 0.016, 0.28, 0.016, solid("#8d8176", 0.32, 0.5));
    addBox(group, feature.id, 0.0, 0.28, -0.03, 0.07, 0.2, 0.012, solid("#6d4c3d", 0.6));
  } else {
    addBox(group, feature.id, 0, 0.15, -0.02, 0.26, 0.28, 0.22, solid("#3a312c", 0.36));
    addBox(group, feature.id, 0, 0.32, 0.01, 0.2, 0.05, 0.16, solid("#c46a4a", 0.42));
    const boiler = new THREE.Mesh(cylGeo, solid("#2a2420", 0.34, 0.2));
    boiler.scale.set(0.08, 0.1, 0.08);
    boiler.position.set(0, 0.22, 0.12);
    boiler.userData = { rwOwner: feature.id };
    group.add(boiler);
    const cup = new THREE.Mesh(cylGeo, solid("#f6efe6", 0.4));
    cup.scale.set(0.07, 0.08, 0.07);
    cup.position.set(0.14, 0.04, 0.16);
    cup.castShadow = true;
    cup.userData = { rwOwner: feature.id };
    group.add(cup);
    addBox(group, feature.id, 0, 0.18, 0.13, 0.08, 0.015, 0.04, solid("#8d8176", 0.3, 0.5));
  }
  return group;
}

export function disposeGroup(group: THREE.Object3D): void {
  group.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh && mesh.material) {
      const material = mesh.material;
      if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
      else material.dispose();
    }
  });
}
