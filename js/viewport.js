import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { poseFromObject, dirFromYaw, applyEuler } from "./transform.js";
import { viewColor, shade } from "./materials.js";
import { itemFootprint, roomWalls, roomPoints, outwardNormal } from "./generate.js";
import { archProfile, packItem, faceYaw } from "./pack.js";
import { plantStandIn } from "./plants.js";
import { ensureCCW } from "./geom.js";

const GREY = 0x9aa3a0;

const geoCache = new Map();

/** Box with flat faces. radius 0 is a hard box; otherwise edges are rounded, faces stay flat. */
function makeFacedBox(sx, sy, sz, radius, crown = 0) {
  const hx = sx / 2;
  const hy = sy / 2;
  const hz = sz / 2;
  const r = Math.max(0, Math.min(radius, hx * 0.45, hy * 0.45, hz * 0.45));
  const geo = new THREE.BoxGeometry(sx, sy, sz, r > 0.001 ? 6 : 1, r > 0.001 ? 4 : 1, r > 0.001 ? 6 : 1);
  if (r <= 0.001 && crown <= 0) return geo;
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const ax = Math.abs(x);
    const ay = Math.abs(y);
    const az = Math.abs(z);
    const ix = hx - r;
    const iy = hy - r;
    const iz = hz - r;
    if (r > 0.001 && (ax > ix || ay > iy || az > iz)) {
      const cx = Math.max(-ix, Math.min(ix, x));
      const cy = Math.max(-iy, Math.min(iy, y));
      const cz = Math.max(-iz, Math.min(iz, z));
      let dx = x - cx;
      let dy = y - cy;
      let dz = z - cz;
      const len = Math.hypot(dx, dy, dz) || 1;
      x = cx + (dx / len) * r;
      y = cy + (dy / len) * r;
      z = cz + (dz / len) * r;
    }
    if (crown > 0 && y > hy * 0.35) {
      const u = 1 - (x / hx) ** 2;
      const v = 1 - (z / hz) ** 2;
      y += crown * Math.max(0, u) * Math.max(0, v) * ((y - hy * 0.35) / (hy * 0.65));
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function shapedGeo(kind, sx, sy, sz) {
  const key = `${kind}:${sx.toFixed(3)}:${sy.toFixed(3)}:${sz.toFixed(3)}`;
  if (geoCache.has(key)) return geoCache.get(key);
  const minDim = Math.min(sx, sy, sz);
  let geo;
  if (kind === "BoxCh") geo = makeFacedBox(sx, sy, sz, Math.min(0.018, minDim * 0.22));
  else if (kind === "BoxSoft1") geo = makeFacedBox(sx, sy, sz, minDim * 0.18);
  else if (kind === "Sofa2") geo = makeFacedBox(sx, sy, sz, minDim * 0.22, sy * 0.08);
  else if (kind === "Tube") geo = makeTubeGeo();
  else if (kind === "Dish1" || kind === "Dish2") geo = makeDishGeo(kind === "Dish2" ? 0.32 : 0.24);
  else if (kind === "SemiArchCh2") geo = makeArchGeo();
  else geo = makeFacedBox(sx, sy, sz, 0);
  geoCache.set(key, geo);
  return geo;
}

function makeTubeGeo() {
  const pts = [
    new THREE.Vector2(0.42, -0.5),
    new THREE.Vector2(0.5, -0.5),
    new THREE.Vector2(0.5, 0.5),
    new THREE.Vector2(0.42, 0.5),
    new THREE.Vector2(0.42, -0.5),
  ];
  return new THREE.LatheGeometry(pts, 28);
}

function makeDishGeo(rBot) {
  const pts = [
    new THREE.Vector2(0.001, -0.5),
    new THREE.Vector2(rBot, -0.5),
    new THREE.Vector2(0.46, -0.12),
    new THREE.Vector2(0.5, 0.5),
    new THREE.Vector2(0.42, 0.42),
    new THREE.Vector2(0.28, -0.18),
    new THREE.Vector2(0.001, -0.28),
  ];
  return new THREE.LatheGeometry(pts, 28);
}

function makeArchGeo() {
  const shape = new THREE.Shape();
  const outer = 0.5;
  const inner = 0.34;
  shape.absarc(0, 0, outer, 0, Math.PI, false);
  shape.absarc(0, 0, inner, Math.PI, 0, true);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 18 });
  geo.translate(0, 0, -0.5);
  geo.rotateX(Math.PI / 2);
  return geo;
}

function marbleTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#f3f0ea";
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = "rgba(168, 160, 150, 0.28)";
  g.lineWidth = 1.2;
  for (let i = 0; i < 7; i++) {
    g.beginPath();
    g.moveTo(0, 30 + i * 32);
    for (let x = 0; x <= 256; x += 16) g.lineTo(x, 30 + i * 32 + Math.sin(x * 0.04 + i) * 10);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function skyTexture() {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 256;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, "#d7e4ee");
  grd.addColorStop(0.45, "#e7eef2");
  grd.addColorStop(1, "#d5ddd6");
  g.fillStyle = grd;
  g.fillRect(0, 0, 16, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createViewport(canvas, handlers = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = skyTexture();
  scene.fog = null;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 480);
  camera.position.set(7.4, 6.2, 8.6);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.zoomToCursor = true;
  controls.zoomSpeed = 0.85;
  controls.rotateSpeed = 0.72;
  controls.panSpeed = 0.8;
  controls.screenSpacePanning = true;
  controls.target.set(0, 0.7, 0);
  controls.minPolarAngle = 0.18;
  controls.maxPolarAngle = Math.PI * 0.48;
  controls.minDistance = 1.6;
  controls.maxDistance = 96;
  controls.mouseButtons = {
    LEFT: -1,
    MIDDLE: THREE.MOUSE.PAN,
    RIGHT: THREE.MOUSE.ROTATE,
  };
  canvas.addEventListener("pointerdown", (ev) => {
    if (ev.button === 2) controls.mouseButtons.RIGHT = ev.shiftKey ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
  });

  scene.add(new THREE.HemisphereLight(0xf7f1e6, 0x8d978c, 0.72));
  const sun = new THREE.DirectionalLight(0xfff4e4, 1.35);
  sun.position.set(7, 14, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00025;
  sun.shadow.radius = 3;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 80;
  sun.shadow.camera.left = -28;
  sun.shadow.camera.right = 28;
  sun.shadow.camera.top = 28;
  sun.shadow.camera.bottom = -28;
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0xffffff, 0.12));

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(110, 72),
    new THREE.MeshStandardMaterial({ color: 0xc5cfc6, roughness: 0.96, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  const contact = new THREE.Mesh(
    new THREE.CircleGeometry(8, 48),
    new THREE.MeshBasicMaterial({ color: 0x3a342c, transparent: true, opacity: 0.16, depthWrite: false }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = 0.004;
  scene.add(contact);

  const grid = new THREE.GridHelper(80, 80, 0x8b978e, 0xa7b1aa);
  grid.position.y = 0.003;
  grid.material.transparent = true;
  grid.material.opacity = 0.72;
  scene.add(grid);

  const content = new THREE.Group();
  scene.add(content);
  const overlay = new THREE.Group();
  scene.add(overlay);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.28, 0.55, 0.78);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 40);
  const sphGeo = new THREE.SphereGeometry(0.5, 24, 16);
  const marbleMap = marbleTexture();

  let pickables = [];
  let handles = [];
  let lastCam = "";
  let accentHex = 0x1f7a74;
  let handleHex = 0xf08ab4;
  let animateAcc = false;
  let focus = null;
  let dimAmount = 0;
  let dimTarget = 0;
  let camTween = null;
  let savedCam = null;

  function resize() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    bloom.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function setPointer(ev) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
  }

  function hitGround(ev) {
    setPointer(ev);
    const pt = new THREE.Vector3();
    if (!raycaster.ray.intersectPlane(groundPlane, pt)) return null;
    return [pt.x, pt.z];
  }

  function hitContent(ev) {
    setPointer(ev);
    const hits = raycaster.intersectObjects(pickables, false);
    return hits[0] || null;
  }

  function hitHandle(ev) {
    setPointer(ev);
    const hits = raycaster.intersectObjects(handles, true);
    if (!hits.length) return null;
    let obj = hits[0].object;
    while (obj && !obj.userData.handle) obj = obj.parent;
    return obj?.userData || null;
  }

  function clearContent() {
    while (content.children.length) {
      const child = content.children.pop();
      child.traverse((n) => {
        if (n.material) {
          if (Array.isArray(n.material)) n.material.forEach((m) => m.dispose());
          else n.material.dispose();
        }
      });
    }
    pickables = [];
  }

  function materialFor(obj, grey, tintShift) {
    if (grey) {
      return new THREE.MeshStandardMaterial({
        color: GREY,
        roughness: 0.86,
        metalness: 0.02,
        transparent: true,
        opacity: 0.7,
      });
    }
    if (obj.n === "sofa_ph" || obj.n === "chair_ph" || obj.n === "bed_ph") {
      return new THREE.MeshStandardMaterial({
        color: 0x3d8f6e,
        roughness: 0.55,
        transparent: true,
        opacity: 0.28,
      });
    }
    if (obj.n && obj.n.startsWith("Light")) {
      return new THREE.MeshStandardMaterial({
        color: 0xffe2a8,
        emissive: 0xffc978,
        emissiveIntensity: 1.6,
        roughness: 0.3,
      });
    }
    let hex = shade(viewColor(obj.m, 0xc8c2b6), tintShift * 0.25);
    if (obj.c && obj.c.length === 3) {
      const r = Math.round(((hex >> 16) & 255) * obj.c[0]);
      const g = Math.round(((hex >> 8) & 255) * obj.c[1]);
      const b = Math.round((hex & 255) * obj.c[2]);
      hex = (r << 16) | (g << 8) | b;
    }
    const glass = obj.m === "GlassClear" || obj.m === "GlassRefrThin";
    const glow = obj.m === "Illum FLAT";
    const wood = obj.m && /Wood|wood/.test(obj.m);
    const fabric = obj.m && /Fabric|Blanket/.test(obj.m);
    const leather = obj.m && /Leather/.test(obj.m);
    const metal = obj.m && /metal|Metal/.test(obj.m);
    const marble = obj.m && /Marble/.test(obj.m);
    if (glass) {
      return new THREE.MeshPhysicalMaterial({
        color: hex,
        roughness: 0.06,
        metalness: 0,
        transmission: 0.72,
        thickness: 0.04,
        transparent: true,
        opacity: 0.55,
      });
    }
    if (marble) {
      return new THREE.MeshPhysicalMaterial({
        color: hex,
        map: marbleMap,
        roughness: 0.12,
        metalness: 0.02,
        clearcoat: 0.72,
        clearcoatRoughness: 0.08,
      });
    }
    return new THREE.MeshStandardMaterial({
      color: hex,
      roughness: glow ? 0.32 : fabric ? 0.92 : leather ? 0.48 : metal ? 0.28 : wood ? 0.58 : 0.7,
      metalness: metal ? 0.86 : 0.02,
      emissive: glow ? 0xffe2a0 : 0x000000,
      emissiveIntensity: glow ? 1.8 : 0,
    });
  }

  function orientMesh(mesh, pose) {
    const r = pose.r || [270, pose.yaw || 0, 0];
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

  function plantMesh(obj) {
    const stand = plantStandIn(obj.n, obj.s || [1, 1, 1]);
    const group = new THREE.Group();
    const green = new THREE.MeshStandardMaterial({ color: stand.kind === "wheat" ? 0x8a7a42 : 0x5f7d52, roughness: 0.9 });
    if (stand.kind === "tree") {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, stand.h * 0.45, 8), new THREE.MeshStandardMaterial({ color: 0x6a5340, roughness: 0.86 }));
      trunk.position.y = stand.h * 0.22;
      const crown = new THREE.Mesh(new THREE.SphereGeometry(stand.r * 0.7, 10, 8), green);
      crown.position.y = stand.h * 0.62;
      crown.scale.y = 0.85;
      group.add(trunk, crown);
    } else if (stand.kind === "bush") {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(stand.r * 0.42, 8, 6), green);
        leaf.position.set(Math.cos(a) * stand.r * 0.28, stand.h * 0.42, Math.sin(a) * stand.r * 0.28);
        group.add(leaf);
      }
    } else {
      const blades = stand.kind === "wheat" ? 9 : 7;
      for (let i = 0; i < blades; i++) {
        const a = (i / blades) * Math.PI * 2;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.012, stand.h * (stand.kind === "wheat" ? 0.95 : 0.7), 0.02), green);
        blade.position.set(Math.cos(a) * stand.r * 0.22, stand.h * 0.38, Math.sin(a) * stand.r * 0.22);
        blade.rotation.z = Math.cos(a) * 0.35;
        blade.rotation.x = Math.sin(a) * 0.35;
        group.add(blade);
      }
    }
    group.position.set(obj.p[0], obj.p[1], obj.p[2]);
    group.rotation.y = THREE.MathUtils.degToRad((obj.r && obj.r[1]) || 0);
    group.userData.plant = true;
    return group;
  }

  function addObjectMesh(obj, owner, grey, index) {
    const pose = poseFromObject(obj);
    if (obj._archReveal) return;
    if (pose.kind === "plant" && obj.n !== "plant_1") {
      const mesh = plantMesh(obj);
      mesh.userData = { owner, name: obj.n, role: obj._role, wall: obj._wall, acc: !!obj._acc };
      content.add(mesh);
      if (!grey) mesh.traverse((n) => { if (n.isMesh) pickables.push(n); });
      mesh.traverse((n) => { if (n.isMesh) n.userData = mesh.userData; });
      return;
    }
    if (obj.n === "plant_1") {
      const mesh = plantMesh(obj);
      mesh.userData = { owner, name: obj.n };
      content.add(mesh);
      mesh.traverse((n) => { if (n.isMesh) { n.userData = mesh.userData; if (!grey) pickables.push(n); } });
      return;
    }
    let mesh;
    if (pose.kind === "cylinder") {
      mesh = new THREE.Mesh(cylGeo, materialFor(obj, grey, (index % 5) * 4 - 8));
      mesh.scale.set(pose.diameter, pose.length, pose.diameter);
    } else if (pose.kind === "tube" || pose.kind === "dish" || pose.kind === "arch") {
      const geo = shapedGeo(obj.n, pose.size[0], pose.size[2], pose.size[1]);
      mesh = new THREE.Mesh(geo, materialFor(obj, grey, 0));
      mesh.scale.set(pose.size[0], pose.size[2], pose.size[1]);
    } else if (pose.kind === "sphere") {
      mesh = new THREE.Mesh(sphGeo, materialFor(obj, grey, 0));
      mesh.scale.set(pose.size[0], pose.size[2], pose.size[1]);
    } else if (pose.kind === "plant") {
      mesh = plantMesh(obj);
    } else {
      const geo = shapedGeo(obj.n, pose.size[0], pose.size[2], pose.size[1]);
      mesh = new THREE.Mesh(geo, materialFor(obj, grey, obj.m && /Wood|wood/.test(obj.m) ? (index % 7) * 3 - 9 : 0));
    }
    mesh.position.set(pose.center[0], pose.center[1], pose.center[2]);
    orientMesh(mesh, pose);
    const soft = obj.m && /Fabric|Blanket|Leather/.test(obj.m);
    mesh.castShadow = obj.n !== "sofa_ph" && !soft;
    if (soft && mesh.material) mesh.material.shadowSide = THREE.FrontSide;
    mesh.receiveShadow = true;
    mesh.userData = { owner, name: obj.n, role: obj._role, wall: obj._wall, acc: !!obj._acc };
    if (obj._acc && animateAcc) {
      const delay = (obj._drop || 0) * 45;
      mesh.position.y += 0.1;
      mesh.userData.drop = { from: mesh.position.y, to: mesh.position.y - 0.1, t0: performance.now() + delay };
    }
    content.add(mesh);
    if (!grey) pickables.push(mesh);
  }

  function clearOverlay() {
    while (overlay.children.length) {
      const child = overlay.children.pop();
      child.traverse((n) => {
        if (n.geometry && n.geometry !== boxGeo) n.geometry.dispose();
        if (n.material) {
          if (Array.isArray(n.material)) n.material.forEach((m) => m.dispose());
          else n.material.dispose();
        }
      });
    }
    handles = [];
  }

  function addHandle(mesh, data) {
    mesh.userData = { handle: true, ...data };
    overlay.add(mesh);
    handles.push(mesh);
  }

  function makeArrow(color) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.04, emissive: color, emissiveIntensity: 0.12 });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.38, 10), mat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.z = 0.19;
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.2, 12), mat);
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.46;
    g.add(shaft, head);
    return g;
  }

  function addWireBox(pts, y0, y1) {
    const segs = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      segs.push(a[0], y0, a[1], b[0], y0, b[1]);
      segs.push(a[0], y1, a[1], b[0], y1, b[1]);
      segs.push(a[0], y0, a[1], a[0], y1, a[1]);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(segs, 3));
    overlay.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffffff })));
  }

  function drawSelection(selection) {
    clearOverlay();
    if (!selection) return;
    if (selection.kind === "item" && selection.item) {
      const item = selection.item;
      const fp = itemFootprint(item);
      const y = 0.03 + (item.elev || 0) + (item.baseY || 0);
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(fp.w + 0.05, 0.015, fp.d + 0.05)),
        new THREE.LineBasicMaterial({ color: 0xffffff }),
      );
      edges.position.set(item.x, y, item.z);
      edges.rotation.y = THREE.MathUtils.degToRad(item.yaw || 0);
      overlay.add(edges);

      if (item.type !== "rug") {
        const dir = dirFromYaw(item.yaw || 0);
        const side = [-dir[1], dir[0]];
        for (const sign of [-1, 1]) {
          const tab = new THREE.Mesh(
            new THREE.BoxGeometry(0.08, 0.08, 0.16),
            new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.4, emissive: accentHex, emissiveIntensity: 0.2 }),
          );
          tab.position.set(item.x + dir[0] * sign * (fp.w / 2 + 0.12), y + 0.16, item.z + dir[1] * sign * (fp.w / 2 + 0.12));
          tab.rotation.y = THREE.MathUtils.degToRad(item.yaw || 0);
          addHandle(tab, { type: "widen" });
        }
        if (["coffee", "rug", "dining", "bookshelf", "lsofa"].includes(item.type) === false && item.depth) {
          const tab = new THREE.Mesh(
            new THREE.BoxGeometry(0.16, 0.08, 0.08),
            new THREE.MeshStandardMaterial({ color: 0xf0c36a, roughness: 0.4 }),
          );
          tab.position.set(item.x + side[0] * (fp.d / 2 + 0.12), y + 0.16, item.z + side[1] * (fp.d / 2 + 0.12));
          addHandle(tab, { type: "deepen" });
        }
      }
    }
    if (selection.kind === "room" && selection.room) {
      const room = selection.room;
      const pts = ensureCCW(roomPoints(room));
      const walls = roomWalls(room);
      const y0 = (room.baseY || 0) + 0.04;
      const y1 = y0 + (room.height || 2.8);
      addWireBox(pts, y0, y1);
      for (const wall of walls) {
        if ((room.removedWalls || []).includes(wall.index)) continue;
        const n = outwardNormal(wall, pts);
        const arrow = makeArrow(handleHex);
        arrow.position.set(wall.mid[0] + n[0] * 0.28, y0 + 0.55, wall.mid[1] + n[1] * 0.28);
        arrow.lookAt(wall.mid[0] + n[0] * 2, y0 + 0.55, wall.mid[1] + n[1] * 2);
        addHandle(arrow, { type: "wall", roomId: room.id, wallIndex: wall.index, nx: n[0], nz: n[1] });
      }
      for (let i = 0; i < pts.length; i++) {
        const node = new THREE.Mesh(
          new THREE.SphereGeometry(0.09, 12, 10),
          new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, emissive: accentHex, emissiveIntensity: 0.15 }),
        );
        node.position.set(pts[i][0], y0 + 0.12, pts[i][1]);
        addHandle(node, { type: "node", roomId: room.id, index: i });
      }
    }
  }

  function     setScene(groups, selection, rooms, view) {
    clearContent();
    let i = 0;
    for (const group of groups) {
      for (const obj of group.objects) addObjectMesh(obj, { kind: group.kind, id: group.id }, group.grey, i++);
    }
    drawArchLiners(rooms, view);
    drawSelection(selection);
    applyDim();
  }

  function drawArchLiners(rooms, view) {
    for (const room of rooms || []) {
      const pts = ensureCCW(roomPoints(room));
      const walls = roomWalls(room);
      for (const op of room.openings || []) {
        const pack = op.pack ? packItem(op.pack) : null;
        const arch = pack ? archProfile(pack) : null;
        if (!arch) continue;
        const crown = Math.max(...arch.samples.map((s) => s.y));
        const round = crown >= arch.spring + arch.radius - 0.12;
        const wall = walls.find((w) => w.index === op.wallIndex);
        if (!wall) continue;
        if (view?.mode === "down" || (view?.mode === "cutaway" && view.camera && (view.camera[0] - wall.mid[0]) * outwardNormal(wall, pts)[0] + (view.camera[1] - wall.mid[1]) * outwardNormal(wall, pts)[1] > 0.02)) continue;
        const inward = [-outwardNormal(wall, pts)[0], -outwardNormal(wall, pts)[1]];
        const along = op.t * wall.len;
        const wx = wall.a[0] + (wall.dx / wall.len) * along;
        const wz = wall.a[1] + (wall.dz / wall.len) * along;
        const shape = new THREE.Shape();
        const r = arch.radius;
        const band = 0.07;
        if (round) {
          shape.absarc(0, 0, r + band, Math.PI, 0, true);
          shape.absarc(0, 0, Math.max(0.05, r - 0.035), 0, Math.PI, false);
        } else {
          const pts = arch.samples;
          shape.moveTo(pts[0].x, pts[0].y - arch.spring);
          for (const pt of pts) shape.lineTo(pt.x, pt.y - arch.spring);
          for (let i = pts.length - 1; i >= 0; i--) shape.lineTo(pts[i].x, pts[i].y - arch.spring + band);
          shape.closePath();
        }
        const geo = new THREE.ExtrudeGeometry(shape, { depth: (room.thickness || 0.15) + 0.03, bevelEnabled: false, curveSegments: 32 });
        const mat = new THREE.MeshStandardMaterial({ color: viewColor(room.wallMaterial || "plaster_1", 0xe8e0d2), roughness: 0.86 });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(wx + inward[0] * ((room.thickness || 0.15) / 2 + 0.012), (room.baseY || 0) + arch.spring, wz + inward[1] * ((room.thickness || 0.15) / 2 + 0.012));
        mesh.rotation.y = THREE.MathUtils.degToRad(faceYaw(inward));
        content.add(mesh);
      }
    }
  }

  function applyDim() {
    const focusId = dimTarget > 0.01 && focus ? focus.id : null;
    content.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.material || !mesh.userData.owner) return;
      const on = !focusId || mesh.userData.owner.id === focusId;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat.userData.baseOpacity == null) mat.userData.baseOpacity = mat.opacity;
        mat.transparent = mat.transparent || dimAmount > 0.02;
        mat.opacity = on ? mat.userData.baseOpacity : mat.userData.baseOpacity * (1 - dimAmount * 0.72);
        mat.color && mat.userData.baseColor == null && (mat.userData.baseColor = mat.color.clone());
        if (mat.userData.baseColor) {
          mat.color.copy(mat.userData.baseColor);
          if (!on) {
            const grey = (mat.color.r + mat.color.g + mat.color.b) / 3;
            mat.color.r += (grey - mat.color.r) * dimAmount * 0.7;
            mat.color.g += (grey - mat.color.g) * dimAmount * 0.7;
            mat.color.b += (grey - mat.color.b) * dimAmount * 0.7;
            mat.color.multiplyScalar(1 - dimAmount * 0.28);
          }
        }
      }
    });
  }

  let hoverId = null;
  function setHover(id) {
    hoverId = id;
    canvas.style.cursor = id ? "pointer" : "";
    content.traverse((mesh) => {
      if (!mesh.isMesh || !mesh.material || !mesh.userData.owner) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (!mat.emissive) continue;
        const on = id && mesh.userData.owner.id === id;
        mat.emissive.setHex(on ? accentHex : 0x000000);
        mat.emissiveIntensity = on ? 0.18 : (mat.userData.glow || 0);
      }
    });
  }

  function setBuildPreview(spec) {
    const old = overlay.getObjectByName("build-preview");
    if (old) {
      overlay.remove(old);
      old.traverse((n) => {
        if (n.geometry) n.geometry.dispose();
        if (n.material) n.material.dispose();
      });
    }
    if (!spec) return;
    const group = new THREE.Group();
    group.name = "build-preview";
    const mat = new THREE.MeshStandardMaterial({
      color: 0xe8e0d2,
      transparent: true,
      opacity: spec.ghost === false ? 0.92 : 0.48,
      roughness: 0.8,
      depthWrite: false,
    });
    for (const wall of spec.walls || []) {
      const dx = wall.b[0] - wall.a[0];
      const dz = wall.b[1] - wall.a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.05) continue;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(len, spec.height || 2.8, 0.15), mat);
      mesh.position.set((wall.a[0] + wall.b[0]) / 2, (spec.baseY || 0) + (spec.height || 2.8) / 2, (wall.a[1] + wall.b[1]) / 2);
      mesh.rotation.y = Math.atan2(dx, dz);
      group.add(mesh);
    }
    if (spec.floor && spec.floor.length > 2) {
      const shape = new THREE.Shape(spec.floor.map((p) => new THREE.Vector2(p[0], -p[1])));
      const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshStandardMaterial({ color: 0xc9a36a, transparent: true, opacity: 0.35, side: THREE.DoubleSide }));
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = 0.03;
      group.add(floor);
    }
    if (spec.snap) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.12, 0.2, 24),
        new THREE.MeshBasicMaterial({ color: accentHex, side: THREE.DoubleSide }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(spec.snap[0], 0.04, spec.snap[1]);
      group.add(ring);
    }
    overlay.add(group);
  }

  function setPreview(points, closed) {
    const existing = overlay.getObjectByName("preview");
    if (existing) {
      overlay.remove(existing);
      existing.geometry.dispose();
      existing.material.dispose();
    }
    if (!points || points.length < 1) return;
    const verts = [];
    for (const p of points) verts.push(p[0], 0.05, p[1]);
    if (closed && points.length > 2) verts.push(points[0][0], 0.05, points[0][1]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: accentHex }));
    line.name = "preview";
    overlay.add(line);
  }

  function cameraXZ() {
    return [camera.position.x, camera.position.z];
  }

  function tick() {
    const now = performance.now();
    content.traverse((mesh) => {
      const drop = mesh.userData?.drop;
      if (!drop) return;
      if (now < drop.t0) {
        mesh.position.y = drop.from;
        return;
      }
      const u = Math.min(1, (now - drop.t0) / 250);
      const e = 1 - Math.pow(1 - u, 3);
      const settle = u > 0.72 ? Math.sin((u - 0.72) * Math.PI) * 0.012 : 0;
      mesh.position.y = drop.from + (drop.to - drop.from) * e + settle;
      if (u >= 1) {
        mesh.position.y = drop.to;
        delete mesh.userData.drop;
      }
    });
    if (camTween) {
      const u = Math.min(1, (now - camTween.t0) / 600);
      const e = u * u * (3 - 2 * u);
      camera.position.lerpVectors(camTween.fromPos, camTween.toPos, e);
      controls.target.lerpVectors(camTween.fromTarget, camTween.toTarget, e);
      if (u >= 1) camTween = null;
    }
    dimAmount += (dimTarget - dimAmount) * 0.08;
    if (Math.abs(dimTarget - dimAmount) > 0.002 || dimAmount > 0.01) applyDim();
    controls.update();
    composer.render();
    const key = `${camera.position.x.toFixed(2)},${camera.position.z.toFixed(2)},${camera.position.y.toFixed(2)}`;
    if (key !== lastCam) {
      lastCam = key;
      handlers.onCameraMove?.(cameraXZ());
    }
    handlers.onFrame?.();
    requestAnimationFrame(tick);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  tick();
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("webglcontextlost", (ev) => {
    ev.preventDefault();
  });
  canvas.addEventListener("webglcontextrestored", () => {
    resize();
  });

  return {
    hitGround,
    hitContent,
    hitHandle,
    setScene,
    setPreview,
    setBuildPreview,
    setHover,
    hoverAt(ev) {
      setPointer(ev);
      const hits = raycaster.intersectObjects(pickables, false);
      return hits[0]?.object.userData.owner || null;
    },
    panBy(dx, dz) {
      camera.position.x += dx;
      camera.position.z += dz;
      controls.target.x += dx;
      controls.target.z += dz;
    },
    yawBy(deg) {
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
      camera.position.copy(controls.target).add(offset);
    },
    cameraXZ,
    setOrbitEnabled(on) {
      controls.enabled = on;
    },
    resize,
    project(x, y, z) {
      const v = new THREE.Vector3(x, y, z).project(camera);
      const rect = canvas.getBoundingClientRect();
      return {
        x: (v.x * 0.5 + 0.5) * rect.width,
        y: (-v.y * 0.5 + 0.5) * rect.height,
        visible: v.z < 1,
      };
    },
    setAccent(hex) {
      accentHex = hex;
    },
    zoomBy(factor) {
      const offset = camera.position.clone().sub(controls.target);
      offset.multiplyScalar(factor);
      const dist = offset.length();
      if (dist < controls.minDistance || dist > controls.maxDistance) return;
      camera.position.copy(controls.target).add(offset);
    },
    orbitBy(deg) {
      const offset = camera.position.clone().sub(controls.target);
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(deg));
      camera.position.copy(controls.target).add(offset);
    },
    resetView() {
      focus = null;
      dimTarget = 0;
      camera.position.set(7.4, 6.2, 8.6);
      controls.target.set(0, 0.7, 0);
    },
    setView(pos, target) {
      focus = null;
      camera.position.set(pos[0], pos[1], pos[2]);
      controls.target.set(target[0], target[1], target[2]);
      controls.update();
    },
    focusItem(item, span = 1.6) {
      if (!item) {
        this.clearFocus();
        return;
      }
      if (!savedCam) {
        savedCam = { pos: camera.position.clone(), target: controls.target.clone() };
      }
      const target = new THREE.Vector3(item.x + 0.35, 0.42 + (item.elev || 0) + (item.baseY || 0), item.z);
      const fov = THREE.MathUtils.degToRad(camera.fov);
      const dist = Math.max(1.15, (span * 0.92) / Math.tan(fov / 2));
      const dir = camera.position.clone().sub(controls.target).normalize();
      if (dir.lengthSq() < 0.01) dir.set(0.55, 0.42, 0.72).normalize();
      const pos = target.clone().add(dir.multiplyScalar(dist));
      focus = { id: item.id, target, pos };
      camTween = {
        t0: performance.now(),
        fromPos: camera.position.clone(),
        fromTarget: controls.target.clone(),
        toPos: pos,
        toTarget: target,
      };
      dimTarget = 0.62;
    },
    clearFocus() {
      focus = null;
      dimTarget = 0;
      if (savedCam) {
        camTween = {
          t0: performance.now(),
          fromPos: camera.position.clone(),
          fromTarget: controls.target.clone(),
          toPos: savedCam.pos.clone(),
          toTarget: savedCam.target.clone(),
        };
        savedCam = null;
      }
    },
    setAnimateAccessories(on) {
      animateAcc = !!on;
    },
    setHorizonFade(on) {
      scene.fog = on ? new THREE.Fog(0xdde6ea, 168, 260) : null;
    },
    horizonFadeEnabled() {
      return !!scene.fog;
    },
  };
}

let thumbRenderer = null;
function thumbnailRenderer(size) {
  if (!thumbRenderer) {
    thumbRenderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    thumbRenderer.outputColorSpace = THREE.SRGBColorSpace;
    thumbRenderer.toneMapping = THREE.ACESFilmicToneMapping;
  }
  thumbRenderer.setSize(size, size, false);
  return thumbRenderer;
}

export function renderItemThumbnail(objects, size = 192) {
  const renderer = thumbnailRenderer(size);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff6ea, 0x8a9188, 1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.1);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  let min = new THREE.Vector3(Infinity, Infinity, Infinity);
  let max = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const obj of objects) {
    if (!obj.s && obj.n !== "sofa_ph") continue;
    const pose = poseFromObject(obj);
    const geo = pose.kind === "cylinder" || pose.kind === "tube"
      ? new THREE.CylinderGeometry(0.5, 0.5, 1, 16)
      : pose.kind === "sphere" || pose.kind === "dish"
        ? new THREE.SphereGeometry(0.5, 16, 12)
        : boxGeo;
    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: viewColor(obj.m, 0xb7a48a), roughness: 0.7 }),
    );
    if (pose.kind === "cylinder" || pose.kind === "tube") mesh.scale.set(pose.diameter, pose.length, pose.diameter);
    else mesh.scale.set(pose.size[0], pose.size[2], pose.size[1]);
    mesh.position.set(pose.center[0], pose.center[1], pose.center[2]);
    mesh.rotation.y = THREE.MathUtils.degToRad(pose.yaw || 0);
    scene.add(mesh);
    const reach = Math.max(pose.size?.[0] || pose.diameter || 0.3, pose.size?.[1] || pose.diameter || 0.3, pose.size?.[2] || pose.length || 0.3) * 0.55;
    min.min(new THREE.Vector3(pose.center[0] - reach, pose.center[1] - reach, pose.center[2] - reach));
    max.max(new THREE.Vector3(pose.center[0] + reach, pose.center[1] + reach, pose.center[2] + reach));
  }
  const center = min.clone().add(max).multiplyScalar(0.5);
  const span = Math.max(max.x - min.x, max.y - min.y, max.z - min.z, 0.35);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 40);
  camera.position.set(center.x + span * 0.9, center.y + span * 0.7, center.z + span * 1.05);
  camera.lookAt(center);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/png");
  scene.traverse((n) => {
    if (n.material) n.material.dispose();
  });
  boxGeo.dispose();
  return url;
}
