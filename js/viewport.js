import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { poseFromObject, dirFromYaw, applyEuler } from "./transform.js";
import { viewColor, shade } from "./materials.js";
import { itemFootprint, roomWalls, roomPoints, outwardNormal } from "./generate.js";
import { ensureCCW } from "./geom.js";

const GREY = 0x9aa3a0;

function spow(val, exp) {
  return Math.sign(val) * Math.abs(val) ** exp;
}

/** Rounded pillow in a unit cube, Y up, matching the hero preview superellipsoids. */
function makePillow(eY, eXZ, nu, nv) {
  const verts = [];
  const norms = [];
  const uvs = [];
  const idx = [];
  const rows = [];
  for (let iv = 0; iv <= nv; iv++) {
    const v = -Math.PI / 2 + (Math.PI * iv) / nv;
    const row = [];
    const cv = Math.cos(v);
    const sv = Math.sin(v);
    const y = 0.5 * spow(sv, eY);
    const r = spow(cv, eY);
    for (let iu = 0; iu <= nu; iu++) {
      const u = -Math.PI + (Math.PI * 2 * iu) / nu;
      const x = 0.5 * r * spow(Math.cos(u), eXZ);
      const z = 0.5 * r * spow(Math.sin(u), eXZ);
      row.push(verts.length / 3);
      verts.push(x, y, z);
      const nx = x;
      const ny = y * (eXZ / Math.max(0.15, eY));
      const nz = z;
      const len = Math.hypot(nx, ny, nz) || 1;
      norms.push(nx / len, ny / len, nz / len);
      uvs.push(iu / nu, iv / nv);
    }
    rows.push(row);
  }
  for (let iv = 0; iv < nv; iv++) {
    for (let iu = 0; iu < nu; iu++) {
      const a = rows[iv][iu];
      const b = rows[iv][iu + 1];
      const c = rows[iv + 1][iu];
      const d = rows[iv + 1][iu + 1];
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(norms, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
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
  scene.fog = new THREE.Fog(0xdde6ea, 32, 70);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);
  camera.position.set(7.4, 6.2, 8.6);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.target.set(0, 0.7, 0);
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minDistance = 2;
  controls.maxDistance = 42;
  controls.mouseButtons = {
    LEFT: THREE.MOUSE.ROTATE,
    MIDDLE: THREE.MOUSE.DOLLY,
    RIGHT: THREE.MOUSE.PAN,
  };

  scene.add(new THREE.HemisphereLight(0xf7f1e6, 0x8d978c, 0.72));
  const sun = new THREE.DirectionalLight(0xfff4e4, 1.35);
  sun.position.set(7, 14, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.00025;
  sun.shadow.radius = 3;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 46;
  sun.shadow.camera.left = -18;
  sun.shadow.camera.right = 18;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -18;
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0xffffff, 0.12));

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(36, 64),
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

  const grid = new THREE.GridHelper(40, 40, 0x8b978e, 0xa7b1aa);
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
  const boxChGeo = makePillow(0.18, 0.18, 16, 10);
  const softGeo = makePillow(0.42, 0.42, 18, 12);
  const sofaGeo = makePillow(0.62, 0.52, 18, 12);
  const cylGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 24);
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
    return new THREE.MeshStandardMaterial({
      color: hex,
      map: marble ? marbleMap : null,
      roughness: glow ? 0.32 : fabric ? 0.92 : leather ? 0.48 : metal ? 0.28 : marble ? 0.22 : wood ? 0.58 : 0.7,
      metalness: metal ? 0.86 : marble ? 0.04 : 0.02,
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

  function addObjectMesh(obj, owner, grey, index) {
    const pose = poseFromObject(obj);
    let mesh;
    if (pose.kind === "cylinder") {
      mesh = new THREE.Mesh(cylGeo, materialFor(obj, grey, (index % 5) * 4 - 8));
      mesh.scale.set(pose.diameter, pose.length, pose.diameter);
    } else if (pose.kind === "sphere") {
      mesh = new THREE.Mesh(sphGeo, materialFor(obj, grey, 0));
      mesh.scale.set(pose.size[0], pose.size[2], pose.size[1]);
    } else {
      const geo = obj.n === "Sofa2" ? sofaGeo : obj.n === "BoxSoft1" ? softGeo : obj.n === "BoxCh" ? boxChGeo : boxGeo;
      mesh = new THREE.Mesh(geo, materialFor(obj, grey, obj.m && /Wood|wood/.test(obj.m) ? (index % 7) * 3 - 9 : 0));
      mesh.scale.set(pose.size[0], pose.size[2], pose.size[1]);
    }
    mesh.position.set(pose.center[0], pose.center[1], pose.center[2]);
    orientMesh(mesh, pose);
    mesh.castShadow = obj.n !== "sofa_ph";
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
        const knob = new THREE.Mesh(
          new THREE.SphereGeometry(0.065, 18, 14),
          new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.32 }),
        );
        knob.position.set(item.x + dir[0] * (fp.w / 2 + 0.14), y + 0.16, item.z + dir[1] * (fp.w / 2 + 0.14));
        addHandle(knob, { type: "widen" });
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
    }
  }

  function setScene(groups, selection) {
    clearContent();
    let i = 0;
    for (const group of groups) {
      for (const obj of group.objects) addObjectMesh(obj, { kind: group.kind, id: group.id }, group.grey, i++);
    }
    drawSelection(selection);
    applyDim();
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
    focusItem(item, span = 1.6) {
      if (!item) {
        this.clearFocus();
        return;
      }
      if (!savedCam) {
        savedCam = { pos: camera.position.clone(), target: controls.target.clone() };
      }
      const target = new THREE.Vector3(item.x, 0.42 + (item.elev || 0) + (item.baseY || 0), item.z);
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

export function renderItemThumbnail(objects, size = 128) {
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
    const mesh = new THREE.Mesh(
      boxGeo,
      new THREE.MeshStandardMaterial({ color: viewColor(obj.m, 0xb7a48a), roughness: 0.7 }),
    );
    mesh.scale.set(pose.size[0], pose.size[2], pose.size[1]);
    mesh.position.set(pose.center[0], pose.center[1], pose.center[2]);
    mesh.rotation.y = THREE.MathUtils.degToRad(pose.yaw || 0);
    scene.add(mesh);
    min.min(new THREE.Vector3(pose.center[0] - 0.4, pose.center[1] - 0.4, pose.center[2] - 0.4));
    max.max(new THREE.Vector3(pose.center[0] + 0.4, pose.center[1] + 0.4, pose.center[2] + 0.4));
  }
  const center = min.clone().add(max).multiplyScalar(0.5);
  const span = Math.max(max.x - min.x, max.y - min.y, max.z - min.z, 1.2);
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
