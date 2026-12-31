import * as THREE from "three";
import { defaultItem } from "@/js/generate.js";
import { buildItemGroup, disposeGroup } from "./meshes";

const cache = new Map<string, string>();
let renderer: THREE.WebGLRenderer | null = null;

function ensureRenderer(): THREE.WebGLRenderer {
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setSize(192, 192);
    renderer.setClearColor(0xf6efe6, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  return renderer;
}

export function thumbnailFor(type: string): string {
  const hit = cache.get(type);
  if (hit) return hit;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff4e8, 0xcbb8a4, 1.1));
  const sun = new THREE.DirectionalLight(0xfff1dd, 1.4);
  sun.position.set(2.2, 3.4, 2.6);
  scene.add(sun);
  const group = buildItemGroup({ ...defaultItem(type, 0, 0), livedIn: 0, detail: "high" });
  scene.add(group);
  const box = new THREE.Box3().setFromObject(group);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const span = Math.max(size.x, size.y, size.z, 0.4);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40);
  camera.position.set(center.x + span * 1.15, center.y + span * 0.85, center.z + span * 1.25);
  camera.lookAt(center);
  const gl = ensureRenderer();
  gl.render(scene, camera);
  const url = gl.domElement.toDataURL("image/png");
  cache.set(type, url);
  disposeGroup(group);
  return url;
}
