import * as THREE from "three";
import { enclosedFloors, type WallSeg } from "./rooms";

export type PolishContext = {
  walls: readonly WallSeg[];
  lotW: number;
  lotD: number;
  wallDisplay: "up" | "cutaway" | "down";
  floorColor: string;
};

let context: PolishContext = {
  walls: [],
  lotW: 8,
  lotD: 8,
  wallDisplay: "cutaway",
  floorColor: "#c9a27c",
};

export function setPolishContext(next: PolishContext): void {
  context = next;
}

const PLASTER = "#f0e2d4";
const PLASTER_CAP = "#f6ebe1";
const STONE = "#e4d3c2";
const CUT = 1.05;

/** Warm the lot: plaster walls, a soft sky gradient, floors only inside rooms. */
export function polishScene(scene: THREE.Scene): void {
  paintSky(scene);
  hideSky(scene);
  warmFill(scene);
  dressWalls(scene);
  dressFloors(scene);
  warmFoundation(scene);
}

function warmFill(scene: THREE.Scene): void {
  if (scene.getObjectByName("rw-fill")) return;
  const fill = new THREE.HemisphereLight(0xfff4ea, 0xd7c0aa, 0.72);
  fill.name = "rw-fill";
  scene.add(fill);
}

function paintSky(scene: THREE.Scene): void {
  if (!scene.userData.rwGradient) {
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const gradient = ctx.createLinearGradient(0, 0, 0, 256);
      gradient.addColorStop(0, "#f7efe6");
      gradient.addColorStop(0.55, "#f3e4d4");
      gradient.addColorStop(1, "#e7d3c2");
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 8, 256);
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      scene.userData.rwGradient = texture;
    }
  }
  if (scene.userData.rwGradient) scene.background = scene.userData.rwGradient as THREE.Texture;
}

function hideSky(scene: THREE.Scene): void {
  scene.traverse((node) => {
    const tag = String(node.userData.type ?? "");
    if (tag.startsWith("sky:")) node.visible = false;
  });
}

function dressWalls(scene: THREE.Scene): void {
  const cut = context.wallDisplay !== "up";
  scene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const tag = String(mesh.userData.type ?? "");
    const interior = tag === "interior-wall";
    const shell = tag === "wall";
    if (!interior && !shell) return;
    if (String(mesh.userData.wallId ?? "").startsWith("curve-") || mesh.name.includes("curve-")) {
      mesh.visible = false;
      mesh.scale.setScalar(0.0001);
      return;
    }
    if (/baseboard/i.test(mesh.name)) return;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (material && "color" in material) {
        (material as THREE.MeshStandardMaterial).color.set(PLASTER);
        if ("roughness" in material) (material as THREE.MeshStandardMaterial).roughness = 0.88;
      }
    }
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (!interior) return;
    const params = (mesh.geometry as THREE.BoxGeometry).parameters;
    const full = params?.height || mesh.userData.rwFullH || 2.6;
    mesh.userData.rwFullH = full;
    if (params?.width) {
      mesh.userData.rwLen = params.width;
      mesh.scale.x = (params.width + 0.16) / params.width;
    }
    if (cut) {
      mesh.scale.y = CUT / full;
      mesh.position.y = CUT / 2;
    } else if (mesh.userData.rwFullH) {
      mesh.scale.y = 1;
      mesh.position.y = full / 2;
    }
  });
  rebuildDressing(scene, cut);
}

function rebuildDressing(scene: THREE.Scene, cut: boolean): void {
  const signature = `${cut ? "cut" : "full"}|${context.walls.map((wall) => `${wall.id}:${wall.x1}:${wall.z1}:${wall.x2}:${wall.z2}`).join(",")}`;
  const existing = scene.getObjectByName("rw-dressing");
  if (existing && existing.userData.signature === signature) return;
  if (existing) {
    scene.remove(existing);
    dispose(existing);
  }
  const group = new THREE.Group();
  group.name = "rw-dressing";
  group.userData.signature = signature;
  const capMat = new THREE.MeshStandardMaterial({ color: PLASTER_CAP, roughness: 0.8 });
  const postMat = new THREE.MeshStandardMaterial({ color: PLASTER, roughness: 0.86 });
  const height = cut ? CUT : 2.6;
  const joints = new Map<string, { x: number; z: number }>();
  for (const wall of context.walls) {
    if (wall.id.startsWith("curve-")) continue;
    const dx = wall.x2 - wall.x1;
    const dz = wall.z2 - wall.z1;
    const span = Math.hypot(dx, dz);
    if (span < 0.08) continue;
    const cap = new THREE.Mesh(new THREE.BoxGeometry(span + 0.18, 0.028, 0.172), capMat);
    cap.position.set((wall.x1 + wall.x2) / 2, height + 0.016, (wall.z1 + wall.z2) / 2);
    cap.rotation.y = -Math.atan2(dz, dx);
    cap.castShadow = true;
    cap.receiveShadow = true;
    cap.userData.rwOwner = "dressing";
    group.add(cap);
    for (const point of [{ x: wall.x1, z: wall.z1 }, { x: wall.x2, z: wall.z2 }]) {
      joints.set(`${point.x.toFixed(2)},${point.z.toFixed(2)}`, point);
    }
  }
  addSmoothCurves(group, height, postMat);
  for (const point of joints.values()) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.168, height, 0.168), postMat);
    post.position.set(point.x, height / 2, point.z);
    const cornerCap = new THREE.Mesh(new THREE.BoxGeometry(0.176, 0.028, 0.176), capMat);
    cornerCap.position.set(point.x, height + 0.016, point.z);
    cornerCap.userData.rwOwner = "dressing";
    group.add(cornerCap);
    post.castShadow = true;
    post.receiveShadow = true;
    post.userData.rwOwner = "dressing";
    group.add(post);
  }
  scene.add(group);
}

function warmLotFloor(scene: THREE.Scene): void {
  const lotFloor = scene.getObjectByName("Floor") as THREE.Mesh | null;
  if (!lotFloor || Array.isArray(lotFloor.material)) return;
  const material = lotFloor.material as THREE.MeshStandardMaterial;
  if (material.map) {
    material.map = null;
    material.needsUpdate = true;
  }
  material.color.set("#e7d3c0");
  material.roughness = 0.78;
  scene.traverse((node) => {
    if (node.type === "GridHelper") {
      const grid = node as THREE.LineSegments;
      const material = grid.material as THREE.LineBasicMaterial;
      material.transparent = true;
      material.opacity = 0.28;
      material.color.set("#c4a890");
      material.depthWrite = false;
    }
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const name = mesh.name || "";
    if (!/ground|grass|lot|terrain/i.test(name) && node.userData.type !== "ground") return;
    const mat = mesh.material;
    if (mat && !Array.isArray(mat) && "color" in mat) (mat as THREE.MeshStandardMaterial).color.set("#e8d7c6");
  });
}

function dressFloors(scene: THREE.Scene): void {
  warmLotFloor(scene);
  const lotFloor = scene.getObjectByName("Floor");
  const rooms = enclosedFloors(context.walls, context.lotW, context.lotD);
  if (lotFloor) lotFloor.visible = rooms.length === 0;
  const existing = scene.getObjectByName("rw-floors");
  const signature = `${rooms.map((room) => `${room.x.toFixed(2)}:${room.z.toFixed(2)}:${room.w.toFixed(2)}`).join("|")}|${context.floorColor}`;
  if (existing && existing.userData.signature === signature) return;
  if (existing) {
    scene.remove(existing);
    dispose(existing);
  }
  if (rooms.length === 0) return;
  const group = new THREE.Group();
  group.name = "rw-floors";
  group.userData.signature = signature;
  const patio = new THREE.Mesh(
    new THREE.PlaneGeometry(context.lotW - 0.2, context.lotD - 0.2),
    new THREE.MeshStandardMaterial({ color: STONE, roughness: 0.92 }),
  );
  patio.rotation.x = -Math.PI / 2;
  patio.position.y = 0.004;
  patio.receiveShadow = true;
  patio.userData.rwOwner = "floor";
  group.add(patio);
  const oak = oakMaterial();
  for (const room of rooms) {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(room.w, room.d), oak);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(room.x, 0.014, room.z);
    floor.receiveShadow = true;
    floor.userData.rwOwner = "floor";
    group.add(floor);
  }
  scene.add(group);
}

function warmFoundation(scene: THREE.Scene): void {
  const foundation = scene.getObjectByName("Foundation");
  if (!foundation) return;
  foundation.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = mesh.material;
    if (material && !Array.isArray(material) && "color" in material) {
      (material as THREE.MeshStandardMaterial).color.set("#d7c2ae");
    }
  });
}

function oakMaterial(): THREE.MeshStandardMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#c4926a";
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? "#c9966e" : "#be8a60";
      ctx.fillRect(0, y, 256, 30);
      ctx.fillStyle = "rgba(90, 52, 28, 0.18)";
      ctx.fillRect(0, y + 30, 256, 2);
      for (let x = (y / 32) % 2 === 0 ? 0 : 64; x < 256; x += 128) {
        ctx.fillRect(x, y, 2, 30);
      }
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);
  texture.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.58, color: "#ffffff" });
}

function addSmoothCurves(group: THREE.Group, height: number, material: THREE.Material): void {
  const curves = context.walls.filter((wall) => wall.id.startsWith("curve-"));
  if (curves.length < 2) return;
  const ends = [curves[0]!, curves[curves.length - 1]!];
  for (const wall of [ends[0]!, ends[1]!]) {
    const point = wall === ends[0] ? { x: wall.x1, z: wall.z1 } : { x: wall.x2, z: wall.z2 };
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, height, 0.18), material);
    post.position.set(point.x, height / 2, point.z);
    post.castShadow = true;
    post.userData.rwOwner = "curve";
    group.add(post);
  }
  const points: THREE.Vector3[] = [new THREE.Vector3(curves[0]!.x1, 0, curves[0]!.z1)];
  for (const wall of curves) points.push(new THREE.Vector3(wall.x2, 0, wall.z2));
  const samples = densify(points, 96);
  const wall = new THREE.Mesh(curveRibbon(samples, height, 0.16), material);
  wall.castShadow = true;
  wall.receiveShadow = true;
  wall.userData.rwOwner = "curve";
  group.add(wall);
  const capMat = new THREE.MeshStandardMaterial({ color: PLASTER_CAP, roughness: 0.8 });
  const cap = new THREE.Mesh(curveRibbon(samples, 0.028, 0.176), capMat);
  cap.position.y = height + 0.002;
  cap.userData.rwOwner = "curve";
  group.add(cap);
}

function densify(points: THREE.Vector3[], count: number): THREE.Vector3[] {
  const lengths = [0];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const next = points[i]!;
    lengths.push(lengths[i - 1]! + Math.hypot(next.x - prev.x, next.z - prev.z));
  }
  const total = lengths[lengths.length - 1] || 1;
  const samples: THREE.Vector3[] = [];
  for (let i = 0; i <= count; i++) {
    const target = (i / count) * total;
    let seg = 1;
    while (seg < lengths.length - 1 && lengths[seg]! < target) seg += 1;
    const a = points[seg - 1]!;
    const b = points[seg]!;
    const span = (lengths[seg]! - lengths[seg - 1]!) || 1;
    const t = (target - lengths[seg - 1]!) / span;
    samples.push(new THREE.Vector3(a.x + (b.x - a.x) * t, 0, a.z + (b.z - a.z) * t));
  }
  return samples;
}

function curveRibbon(points: THREE.Vector3[], height: number, thickness: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const half = thickness / 2;
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)]!;
    const next = points[Math.min(points.length - 1, i + 1)]!;
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    const point = points[i]!;
    positions.push(
      point.x + nx * half, 0, point.z + nz * half,
      point.x - nx * half, 0, point.z - nz * half,
      point.x + nx * half, height, point.z + nz * half,
      point.x - nx * half, height, point.z - nz * half,
    );
  }
  for (let i = 0; i < points.length - 1; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    indices.push(a, b, b + 2, a, b + 2, a + 2);
    indices.push(a + 1, a + 3, b + 3, a + 1, b + 3, b + 1);
    indices.push(a + 2, a + 3, b + 3, a + 2, b + 3, b + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function dispose(root: THREE.Object3D): void {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
    else material?.dispose();
  });
}
