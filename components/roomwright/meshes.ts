import * as THREE from "three";
import { generateItem } from "@/js/generate.js";
import { poseFromObject, applyEuler } from "@/js/transform.js";

type WorldPart = {
  n?: string;
  p?: number[];
  r?: number[];
  s?: number[];
  c?: number[];
  m?: string;
  objects?: WorldPart[];
};

const boxGeo = new THREE.BoxGeometry(1, 1, 1);
const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 16);
const sphGeo = new THREE.SphereGeometry(0.5, 16, 12);

function colorOf(part: WorldPart): THREE.Color {
  const c = part.c;
  if (!c || c.length < 3) return new THREE.Color("#d8cfc2");
  return new THREE.Color(c[0] ?? 0.85, c[1] ?? 0.8, c[2] ?? 0.74);
}

function materialOf(part: WorldPart): THREE.MeshStandardMaterial {
  const name = part.m || "";
  const fabric = /Fabric|Blanket|Carpet|linen/i.test(name);
  const metal = /brass|metal/i.test(name) && !/metal_5/.test(name);
  const wood = /Wood|walnut/i.test(name);
  return new THREE.MeshStandardMaterial({
    color: colorOf(part),
    roughness: fabric ? 0.92 : metal ? 0.42 : wood ? 0.62 : 0.78,
    metalness: metal ? 0.35 : 0.02,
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

function addPart(group: THREE.Group, part: WorldPart, owner: string): void {
  if (part.n === "group" && part.objects) {
    for (const child of part.objects) addPart(group, child, owner);
    return;
  }
  if (!part.p) return;
  const pose = poseFromObject(part);
  let mesh: THREE.Mesh;
  if (pose.kind === "cylinder") {
    mesh = new THREE.Mesh(cylGeo, materialOf(part));
    mesh.scale.set(pose.diameter ?? 1, pose.length ?? 1, pose.diameter ?? 1);
  } else if (pose.kind === "sphere") {
    mesh = new THREE.Mesh(sphGeo, materialOf(part));
    mesh.scale.set(pose.size[0] ?? 1, pose.size[2] ?? 1, pose.size[1] ?? 1);
  } else if (pose.kind === "plant" || pose.kind === "light") {
    mesh = new THREE.Mesh(sphGeo, materialOf(part));
    const s = pose.size || [0.3, 0.3, 0.4];
    mesh.scale.set(s[0] ?? 0.3, s[2] || s[1] || 0.4, s[1] ?? 0.3);
  } else {
    mesh = new THREE.Mesh(boxGeo, materialOf(part));
    mesh.scale.set(pose.size[0] ?? 1, pose.size[2] ?? 1, pose.size[1] ?? 1);
  }
  mesh.position.set(pose.center[0] ?? 0, pose.center[1] ?? 0, pose.center[2] ?? 0);
  orient(mesh, pose.r || [270, 0, 0]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { rwOwner: owner };
  group.add(mesh);
}

export function buildItemGroup(item: Record<string, unknown>): THREE.Group {
  const group = new THREE.Group();
  group.userData = { rwOwner: item.id };
  const parts = (generateItem(item) || []) as WorldPart[];
  for (const part of parts) addPart(group, part, String(item.id));
  return group;
}

export function buildPlatformGroup(platform: {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  height: number;
  led?: boolean;
}): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: "#c4a484", roughness: 0.7 });
  const mesh = new THREE.Mesh(boxGeo, mat);
  mesh.scale.set(platform.w, platform.height, platform.d);
  mesh.position.set(platform.x, platform.height / 2, platform.z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { rwOwner: platform.id };
  group.add(mesh);
  if (platform.led) {
    const led = new THREE.Mesh(
      boxGeo,
      new THREE.MeshStandardMaterial({ color: "#f3e0b8", emissive: "#f0c27a", emissiveIntensity: 0.8, roughness: 0.4 }),
    );
    led.scale.set(platform.w + 0.02, 0.02, 0.03);
    led.position.set(platform.x, platform.height + 0.01, platform.z + platform.d / 2);
    group.add(led);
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
