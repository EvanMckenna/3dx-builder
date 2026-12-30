import { createViewport, renderItemThumbnail } from "./viewport.js";
import {
  defaultItem,
  defaultRoomRect,
  defaultRoomPoly,
  roomWalls,
  roomPoints,
  itemFootprint,
  presetPoints,
  styledLivingRoom,
  generateItem,
  outwardNormal,
  FLOOR_T,
} from "./generate.js";
import { rectFromDrag, snap, snapPoint, closestOnSegment, dist, pointInPoly, ensureCCW } from "./geom.js";
import { buildPickables, exportWorld, downloadWorld, parseWorld, sceneObjectCount } from "./world.js";
import { dirFromYaw, clamp } from "./transform.js";
import { MAT } from "./materials.js";

const CATALOGUE = [
  { type: "bookshelf", cat: "live", name: "Bookshelf", blurb: "Bays grow with width" },
  { type: "sofa", cat: "live", name: "Sofa", blurb: "Roll-arm, sit trigger" },
  { type: "coffee", cat: "live", name: "Coffee table", blurb: "Lived-in clutter" },
  { type: "rug", cat: "live", name: "Rug", blurb: "Border and field" },
  { type: "door", cat: "build", name: "Door", blurb: "Cuts the wall" },
  { type: "window", cat: "build", name: "Window", blurb: "Sill and mullions" },
  { type: "square", cat: "build", name: "Square room", blurb: "Drop, then reshape" },
  { type: "l", cat: "build", name: "L room", blurb: "Drop, then reshape" },
  { type: "octagon", cat: "build", name: "Octagon", blurb: "Drop, then reshape" },
  { type: "living", cat: "live", name: "Living room", blurb: "Furnished preset" },
];

const SWATCHES = [
  { id: MAT.plaster, color: "#e8e0d2", kind: "wall" },
  { id: MAT.marble, color: "#e6e2da", kind: "wall" },
  { id: MAT.concrete, color: "#b7b3ab", kind: "wall" },
  { id: MAT.walnut, color: "#6b4428", kind: "wall" },
  { id: MAT.floorWood, color: "#b8884e", kind: "floor" },
  { id: MAT.teak, color: "#8d5a32", kind: "floor" },
  { id: MAT.wood, color: "#9a6a3a", kind: "floor" },
  { id: "tiles", color: "#d9d3c7", kind: "floor" },
];

const SNAP_STEPS = [1, 0.5, 0.25];
const WALL_MODES = ["up", "cutaway", "down"];
const WALL_LABELS = { up: "Walls up", cutaway: "Cutaway", down: "Walls down" };
const LEVEL_STEP = 3.2;

const canvas = document.getElementById("view");
const propsBody = document.getElementById("props-body");
const countEl = document.getElementById("object-count");
const hintEl = document.getElementById("stage-hint");
const statusEl = document.getElementById("stage-status");
const catalogueEl = document.getElementById("catalogue");

const state = {
  rooms: [],
  items: [],
  platforms: [],
  imported: [],
  selection: null,
  tool: "select",
  placing: null,
  clone: null,
  cat: "all",
  wallMode: "up",
  snapIndex: 1,
  level: 0,
  levelHeights: { 0: 2.8 },
  paint: MAT.plaster,
};

const history = { past: [], future: [] };
let drag = null;
let polyPts = [];
let altDown = false;
let shiftDown = false;
let cameraXZ = [7.4, 8.6];
let refreshQueued = false;

function snapStep() {
  return SNAP_STEPS[state.snapIndex];
}
function snapN(n) {
  return altDown ? n : snap(n, snapStep());
}
function snapP(p) {
  return altDown ? p : snapPoint(p, snapStep());
}
function levelY() {
  return state.level * LEVEL_STEP;
}
function levelHeight() {
  return state.levelHeights[state.level] || 2.8;
}

function snapshot() {
  return structuredClone({
    rooms: state.rooms,
    items: state.items,
    platforms: state.platforms,
    imported: state.imported,
    levelHeights: state.levelHeights,
  });
}
function restore(snap) {
  state.rooms = snap.rooms;
  state.items = snap.items;
  state.platforms = snap.platforms || [];
  state.imported = snap.imported;
  state.levelHeights = snap.levelHeights || { 0: 2.8 };
  state.selection = null;
}
function pushHistory() {
  history.past.push(snapshot());
  if (history.past.length > 80) history.past.shift();
  history.future = [];
}
function undo() {
  if (!history.past.length) return;
  history.future.push(snapshot());
  restore(history.past.pop());
  refresh();
}
function redo() {
  if (!history.future.length) return;
  history.past.push(snapshot());
  restore(history.future.pop());
  refresh();
}

function selectedRoom() {
  if (state.selection?.kind === "room") return state.rooms.find((r) => r.id === state.selection.id);
  if (state.selection?.kind === "opening") return state.rooms.find((r) => r.id === state.selection.roomId);
  return null;
}
function selectedItem() {
  if (state.selection?.kind === "item") return state.items.find((i) => i.id === state.selection.id);
  return null;
}
function selectedOpening() {
  const room = selectedRoom();
  if (!room || state.selection?.kind !== "opening") return null;
  return room.openings.find((o) => o.id === state.selection.id) || null;
}

function viewState() {
  return { mode: state.wallMode, camera: cameraXZ };
}

function setTool(tool, placing = null) {
  state.tool = tool;
  state.placing = placing;
  if (tool !== "eyedrop") state.clone = placing ? state.clone : null;
  polyPts = [];
  viewport.setPreview(null);
  document.querySelectorAll(".tool").forEach((b) => b.classList.toggle("active", b.dataset.tool === tool && !placing));
  document.querySelectorAll(".item-card").forEach((b) => b.classList.toggle("active", b.dataset.type === placing));
  document.getElementById("paint-block").hidden = tool !== "paint";
  const hints = {
    select: "Click a room for wall handles. Drag the room to move it with its furniture.",
    room: "Drag a rectangle. Hold Shift to force a square.",
    poly: "Click corners, then double-click to close.",
    door: "Click a wall to cut a door.",
    window: "Click a wall to cut a window.",
    paint: "Click a wall or floor. Alt paints the whole wall run, Shift paints the room.",
    platform: "Drag a raised platform. Hold Alt for a sunken area.",
    eyedrop: "Click a placed item to pick up a copy.",
    place: "Click to place. Alt frees the grid. Items snap flush to nearby walls.",
  };
  hintEl.textContent = hints[placing ? "place" : tool] || hints.select;
  viewport.setOrbitEnabled(tool === "select" && !placing);
}

function refresh() {
  const groups = buildPickables(state, viewState());
  viewport.setScene(groups, {
    kind: state.selection?.kind,
    item: selectedItem(),
    room: state.selection?.kind === "room" ? selectedRoom() : null,
  });
  const n = sceneObjectCount(state);
  countEl.textContent = `${n} object${n === 1 ? "" : "s"}`;
  document.getElementById("wall-label").textContent = WALL_LABELS[state.wallMode];
  document.getElementById("snap-label").textContent = `${snapStep()} m`;
  document.getElementById("level-label").textContent = `Level ${state.level + 1}`;
  renderProps();
}

function queueRefresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  requestAnimationFrame(() => {
    refreshQueued = false;
    if (state.wallMode === "cutaway") refresh();
  });
}

function thumbFor(type) {
  if (type === "living") return renderItemThumbnail(generateItem(defaultItem("sofa", 0, 0)));
  if (["square", "l", "octagon", "door", "window"].includes(type)) {
    const room = defaultRoomPoly(presetPoints(type === "door" || type === "window" ? "square" : type, 0, 0));
    if (type === "door") room.openings.push({ id: "d", kind: "door", wallIndex: 0, t: 0.5, width: 0.95, height: 2.1, sill: 0, style: "panel", hinge: "left", open: 40 });
    if (type === "window") room.openings.push({ id: "w", kind: "window", wallIndex: 0, t: 0.5, width: 1.2, height: 1.25, sill: 0.9 });
    const objects = buildPickables({ rooms: [room], items: [], platforms: [], imported: [], level: 0 })[0].objects;
    const focus = type === "door" || type === "window" ? objects.filter((o) => o._role === "opening" || o._role === "wall") : objects.filter((o) => o._role !== "floor");
    return renderItemThumbnail(focus.length ? focus : objects);
  }
  return renderItemThumbnail(generateItem(defaultItem(type, 0, 0)));
}

function renderCatalogue() {
  catalogueEl.innerHTML = "";
  for (const entry of CATALOGUE) {
    if (state.cat !== "all" && entry.cat !== state.cat) continue;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "item-card";
    btn.dataset.type = entry.type;
    btn.innerHTML = `<img alt="" src="${thumbFor(entry.type)}" /><strong>${entry.name}</strong><span>${entry.blurb}</span>`;
    btn.addEventListener("click", () => {
      if (entry.type === "door" || entry.type === "window") setTool(entry.type);
      else setTool("place", entry.type);
    });
    catalogueEl.appendChild(btn);
  }
  const sw = document.getElementById("swatches");
  sw.innerHTML = "";
  for (const s of SWATCHES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch";
    b.style.background = s.color;
    b.title = s.id;
    b.classList.toggle("active", state.paint === s.id);
    b.addEventListener("click", () => {
      state.paint = s.id;
      renderCatalogue();
    });
    sw.appendChild(b);
  }
  if (window.lucide) window.lucide.createIcons();
}

function fieldRange(label, value, min, max, step, onInput) {
  const wrap = document.createElement("div");
  wrap.className = "field";
  wrap.innerHTML = `<label><span>${label}</span><span>${value}</span></label>`;
  const input = document.createElement("input");
  input.type = "range";
  input.min = min;
  input.max = max;
  input.step = step;
  input.value = value;
  input.addEventListener("input", () => {
    wrap.querySelector("label span:last-child").textContent = input.value;
    onInput(Number(input.value), false);
  });
  input.addEventListener("change", () => onInput(Number(input.value), true));
  wrap.appendChild(input);
  return wrap;
}
function seg(options, current, onPick) {
  const wrap = document.createElement("div");
  wrap.className = "seg";
  for (const opt of options) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = opt.label;
    b.classList.toggle("active", opt.id === current);
    b.addEventListener("click", () => onPick(opt.id));
    wrap.appendChild(b);
  }
  return wrap;
}
function title(text) {
  const h = document.createElement("p");
  h.style.fontWeight = "700";
  h.style.margin = "0 0 8px";
  h.style.color = "var(--ink)";
  h.textContent = text;
  return h;
}
function label(text) {
  const d = document.createElement("div");
  d.className = "label";
  d.textContent = text;
  return d;
}
function check(text, on, fn) {
  const l = document.createElement("label");
  l.className = "check";
  const i = document.createElement("input");
  i.type = "checkbox";
  i.checked = on;
  i.addEventListener("change", () => fn(i.checked));
  l.append(i, document.createTextNode(text));
  return l;
}
function deleteBtn(text) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "danger";
  b.textContent = text;
  b.addEventListener("click", deleteSelection);
  return b;
}

function renderProps() {
  propsBody.innerHTML = "";
  const item = selectedItem();
  const room = selectedRoom();
  const opening = selectedOpening();

  if (opening && room) {
    propsBody.appendChild(title(opening.kind === "door" ? "Door" : "Window"));
    propsBody.appendChild(fieldRange("Width (m)", opening.width, 0.7, 2.4, 0.05, (v, commit) => {
      if (commit) pushHistory();
      opening.width = v;
      refresh();
    }));
    if (opening.kind === "door") {
      propsBody.appendChild(label("Style"));
      propsBody.appendChild(seg([{ id: "panel", label: "Panelled" }, { id: "glass", label: "Glass" }], opening.style || "panel", (id) => { pushHistory(); opening.style = id; refresh(); }));
      propsBody.appendChild(label("Hinge"));
      propsBody.appendChild(seg([{ id: "left", label: "Left" }, { id: "right", label: "Right" }], opening.hinge || "left", (id) => { pushHistory(); opening.hinge = id; refresh(); }));
      propsBody.appendChild(fieldRange("Open angle", opening.open ?? 35, 0, 90, 1, (v, commit) => {
        if (commit) pushHistory();
        opening.open = v;
        refresh();
      }));
    }
    propsBody.appendChild(deleteBtn("Delete opening"));
    return;
  }

  if (item) {
    propsBody.appendChild(title(item.type === "coffee" ? "Coffee table" : item.type[0].toUpperCase() + item.type.slice(1)));
    if (item.type !== "rug") {
      propsBody.appendChild(fieldRange("Lived-in", item.livedIn ?? 0, 0, 5, 1, (v, commit) => {
        if (commit) pushHistory();
        item.livedIn = v;
        refresh();
      }));
      propsBody.appendChild(label("Detail"));
      propsBody.appendChild(seg([{ id: "high", label: "High" }, { id: "low", label: "Low" }], item.detail || "high", (id) => { pushHistory(); item.detail = id; refresh(); }));
    }
    const fp = itemFootprint(item);
    propsBody.appendChild(fieldRange("Width (m)", Number(fp.w.toFixed(2)), item.type === "sofa" ? 1.35 : 0.7, item.type === "bookshelf" ? 4.8 : 3.6, 0.05, (v, commit) => {
      if (commit) pushHistory();
      item.width = v;
      refresh();
    }));
    propsBody.appendChild(fieldRange("Height (m)", Number((item.elev || 0).toFixed(2)), 0, 2.2, 0.05, (v, commit) => {
      if (commit) pushHistory();
      item.elev = v;
      refresh();
    }));
    const meta = document.createElement("p");
    meta.textContent = `Yaw ${Math.round(item.yaw || 0)}°. , and . rotate 45°. 9 / 0 raise and lower.`;
    propsBody.appendChild(meta);
    propsBody.appendChild(deleteBtn("Delete item"));
    return;
  }

  if (room && state.selection?.kind === "room") {
    propsBody.appendChild(title("Room"));
    propsBody.appendChild(label("Wall height"));
    propsBody.appendChild(seg(
      [{ id: "2.4", label: "Short" }, { id: "2.8", label: "Medium" }, { id: "3.5", label: "Tall" }],
      String(room.height || 2.8),
      (id) => { pushHistory(); room.height = Number(id); state.levelHeights[state.level] = Number(id); refresh(); },
    ));
    propsBody.appendChild(label("Floor"));
    propsBody.appendChild(seg([{ id: "planks", label: "Planks" }, { id: "tiles", label: "Tiles" }], room.floor.kind, (id) => {
      pushHistory();
      room.floor.kind = id;
      room.floor.pattern = id === "tiles" ? "square" : "straight";
      refresh();
    }));
    const patterns = room.floor.kind === "tiles"
      ? [{ id: "square", label: "Square" }, { id: "large", label: "Large format" }]
      : [{ id: "straight", label: "Straight" }, { id: "herringbone", label: "Herringbone" }];
    propsBody.appendChild(seg(patterns, room.floor.pattern, (id) => { pushHistory(); room.floor.pattern = id; refresh(); }));
    propsBody.appendChild(check("Skirting board", room.skirting !== false, (on) => { pushHistory(); room.skirting = on; refresh(); }));
    propsBody.appendChild(check("Stepped cornice", room.cornice !== false, (on) => { pushHistory(); room.cornice = on; refresh(); }));
    propsBody.appendChild(deleteBtn("Delete room"));
    return;
  }

  const empty = document.createElement("p");
  empty.className = "empty";
  empty.textContent = "Select a room, item, door, or window.";
  propsBody.appendChild(empty);
}

function deleteSelection() {
  if (!state.selection) return;
  pushHistory();
  if (state.selection.kind === "item") state.items = state.items.filter((i) => i.id !== state.selection.id);
  else if (state.selection.kind === "room") state.rooms = state.rooms.filter((r) => r.id !== state.selection.id);
  else if (state.selection.kind === "platform") state.platforms = state.platforms.filter((p) => p.id !== state.selection.id);
  else if (state.selection.kind === "opening") {
    const room = state.rooms.find((r) => r.id === state.selection.roomId);
    if (room) room.openings = room.openings.filter((o) => o.id !== state.selection.id);
  }
  state.selection = null;
  refresh();
}

function findWallHit(x, z) {
  let best = null;
  for (const room of state.rooms) {
    if ((room.level || 0) !== state.level) continue;
    for (const wall of roomWalls(room)) {
      if ((room.removedWalls || []).includes(wall.index)) continue;
      const hit = closestOnSegment(x, z, wall.a[0], wall.a[1], wall.b[0], wall.b[1]);
      if (hit.dist < 0.5 && (!best || hit.dist < best.dist)) best = { room, wall, ...hit };
    }
  }
  return best;
}

function placeOpening(kind, x, z) {
  const hit = findWallHit(x, z);
  if (!hit) {
    statusEl.textContent = "Click closer to a wall.";
    return;
  }
  const width = kind === "door" ? 0.95 : 1.2;
  const margin = width / 2 + 0.12;
  if (hit.t * hit.wall.len < margin || (1 - hit.t) * hit.wall.len < margin) {
    statusEl.textContent = "That opening is too close to a corner.";
    return;
  }
  pushHistory();
  const opening = {
    id: `${kind}-${Math.random().toString(36).slice(2, 8)}`,
    kind,
    wallIndex: hit.wall.index,
    t: hit.t,
    width,
    height: kind === "door" ? 2.1 : 1.25,
    sill: kind === "window" ? 0.9 : 0,
    style: "panel",
    hinge: "left",
    open: 40,
  };
  hit.room.openings.push(opening);
  state.selection = { kind: "opening", id: opening.id, roomId: hit.room.id };
  setTool("select");
  refresh();
}

function snapItemToWall(item) {
  if (altDown) return;
  const hit = findWallHit(item.x, item.z);
  if (!hit || hit.dist > 0.55) return;
  const pts = ensureCCW(roomPoints(hit.room));
  const inward = (() => {
    const n = outwardNormal(hit.wall, pts);
    return [-n[0], -n[1]];
  })();
  const fp = itemFootprint(item);
  const depth = item.type === "rug" ? 0 : fp.d / 2;
  item.x = hit.x + inward[0] * (0.08 + depth);
  item.z = hit.z + inward[1] * (0.08 + depth);
  const tx = -inward[0];
  const tz = -inward[1];
  item.yaw = ((Math.atan2(-tx, -tz) * 180) / Math.PI + 360) % 360;
}

function placeCatalogue(type, x, z) {
  pushHistory();
  const extra = { level: state.level, baseY: levelY(), height: levelHeight() };
  if (type === "living") {
    const made = styledLivingRoom(x, z, extra);
    state.rooms.push(made.room);
    state.items.push(...made.items.map((it) => ({ ...it, level: state.level, baseY: levelY() })));
    state.selection = { kind: "room", id: made.room.id };
  } else if (type === "square" || type === "l" || type === "octagon") {
    const room = defaultRoomPoly(presetPoints(type, x, z), extra);
    state.rooms.push(room);
    state.selection = { kind: "room", id: room.id };
  } else {
    const src = state.clone;
    const item = src
      ? { ...structuredClone(src), id: `${src.type}-${Math.random().toString(36).slice(2, 8)}`, x, z }
      : defaultItem(type, x, z);
    item.level = state.level;
    item.baseY = levelY();
    snapItemToWall(item);
    state.items.push(item);
    state.selection = { kind: "item", id: item.id };
  }
  setTool("select");
  refresh();
}

function paintAt(ev, ground) {
  const hitMesh = viewport.hitContent(ev);
  const wallHit = ground ? findWallHit(ground[0], ground[1]) : null;
  if (wallHit && (!hitMesh || hitMesh.object.userData.role !== "floor")) {
    pushHistory();
    const sw = SWATCHES.find((s) => s.id === state.paint);
    const mat = sw?.kind === "floor" ? MAT.plaster : state.paint;
    if (ev.shiftKey) wallHit.room.wallMaterial = mat;
    else if (ev.altKey) wallHit.room.wallMats[wallHit.wall.index] = mat;
    else wallHit.room.wallMats[wallHit.wall.index] = mat;
    if (ev.shiftKey) wallHit.room.wallMats = {};
    refresh();
    return;
  }
  if (ground) {
    const room = state.rooms.find((r) => (r.level || 0) === state.level && pointInPoly(ground[0], ground[1], ensureCCW(roomPoints(r))));
    if (!room) return;
    pushHistory();
    if (state.paint === "tiles") {
      room.floor.kind = "tiles";
      room.floor.pattern = "square";
      room.floor.material = null;
    } else {
      room.floor.kind = "planks";
      room.floor.material = state.paint;
    }
    refresh();
  }
}

function onPointerDown(ev) {
  if (ev.button !== 0) return;
  altDown = ev.altKey;
  shiftDown = ev.shiftKey;
  const ground = viewport.hitGround(ev);

  if (state.tool === "room" && ground) {
    viewport.setOrbitEnabled(false);
    drag = { type: "room", start: snapP(ground) };
    return;
  }
  if (state.tool === "platform" && ground) {
    viewport.setOrbitEnabled(false);
    drag = { type: "platform", start: snapP(ground), sunken: ev.altKey };
    return;
  }
  if (state.tool === "poly" && ground) {
    const pt = snapP(ground);
    if (ev.detail >= 2 && polyPts.length >= 3) {
      pushHistory();
      const room = defaultRoomPoly(polyPts, { level: state.level, baseY: levelY(), height: levelHeight() });
      state.rooms.push(room);
      state.selection = { kind: "room", id: room.id };
      polyPts = [];
      viewport.setPreview(null);
      setTool("select");
      refresh();
      return;
    }
    if (!polyPts.length || dist(polyPts[polyPts.length - 1], pt) > 0.15) polyPts.push(pt);
    viewport.setPreview(polyPts, false);
    return;
  }
  if ((state.tool === "door" || state.tool === "window") && ground) {
    placeOpening(state.tool, ground[0], ground[1]);
    return;
  }
  if (state.tool === "paint") {
    paintAt(ev, ground);
    return;
  }
  if (state.tool === "eyedrop") {
    const hit = viewport.hitContent(ev);
    if (hit?.object.userData.owner.kind === "item") {
      const item = state.items.find((i) => i.id === hit.object.userData.owner.id);
      if (item) {
        state.clone = structuredClone(item);
        setTool("place", item.type);
        statusEl.textContent = "Eyedropper picked up a copy.";
      }
    }
    return;
  }
  if (state.tool === "place" && state.placing && ground) {
    placeCatalogue(state.placing, snapN(ground[0]), snapN(ground[1]));
    return;
  }

  const handle = viewport.hitHandle(ev);
  if (handle?.type === "widen" && selectedItem()) {
    viewport.setOrbitEnabled(false);
    pushHistory();
    drag = { type: "widen", item: selectedItem() };
    return;
  }
  if (handle?.type === "wall") {
    viewport.setOrbitEnabled(false);
    pushHistory();
    drag = { type: "wall", roomId: handle.roomId, wallIndex: handle.wallIndex, nx: handle.nx, nz: handle.nz, start: ground };
    return;
  }

  const hit = viewport.hitContent(ev);
  if (hit && state.tool === "select") {
    const owner = hit.object.userData.owner;
    if (owner.kind === "item") {
      const item = state.items.find((i) => i.id === owner.id);
      state.selection = { kind: "item", id: owner.id };
      viewport.setOrbitEnabled(false);
      pushHistory();
      drag = { type: ev.shiftKey ? "height" : "move", item, ox: item.x, oz: item.z, oy: item.elev || 0, start: ground, sy: ev.clientY };
      refresh();
      return;
    }
    if (owner.kind === "room") {
      const room = state.rooms.find((r) => r.id === owner.id);
      if (ev.ctrlKey && ground) {
        const wallHit = findWallHit(ground[0], ground[1]);
        if (wallHit && wallHit.room.id === room.id) {
          viewport.setOrbitEnabled(false);
          drag = { type: "delete-wall", room, wallIndex: wallHit.wall.index, start: ground };
          return;
        }
      }
      if (room && ground) {
        const wallHit = findWallHit(ground[0], ground[1]);
        if (wallHit && wallHit.room.id === room.id) {
          const op = room.openings.find((o) => o.wallIndex === wallHit.wall.index && Math.abs(o.t - wallHit.t) * wallHit.wall.len < o.width / 2 + 0.08);
          if (op && hit.object.userData.role === "opening") {
            state.selection = { kind: "opening", id: op.id, roomId: room.id };
            refresh();
            return;
          }
        }
      }
      state.selection = { kind: "room", id: owner.id };
      viewport.setOrbitEnabled(false);
      pushHistory();
      drag = {
        type: "move-room",
        room,
        start: ground,
        pts: roomPoints(room).map((p) => p.slice()),
        items: state.items.filter((it) => pointInPoly(it.x, it.z, ensureCCW(roomPoints(room)))).map((it) => ({ id: it.id, x: it.x, z: it.z })),
      };
      refresh();
      return;
    }
  }

  if (state.tool === "select" && !hit) {
    state.selection = null;
    refresh();
  }
}

function onPointerMove(ev) {
  altDown = ev.altKey;
  if (!drag) return;
  const ground = viewport.hitGround(ev);
  if (drag.type === "height" && drag.item) {
    drag.item.elev = clamp(drag.oy + (drag.sy - ev.clientY) * 0.01, 0, 2.4);
    refresh();
    return;
  }
  if (!ground) return;
  if (drag.type === "room" || drag.type === "platform") {
    let b = snapP(ground);
    if (drag.type === "room" && ev.shiftKey) {
      const side = Math.max(Math.abs(b[0] - drag.start[0]), Math.abs(b[1] - drag.start[1]));
      b = [drag.start[0] + Math.sign(b[0] - drag.start[0] || 1) * side, drag.start[1] + Math.sign(b[1] - drag.start[1] || 1) * side];
    }
    viewport.setPreview([[drag.start[0], drag.start[1]], [b[0], drag.start[1]], [b[0], b[1]], [drag.start[0], b[1]]], true);
  }
  if (drag.type === "move" && drag.item && drag.start) {
    drag.item.x = snapN(drag.ox + (ground[0] - drag.start[0]));
    drag.item.z = snapN(drag.oz + (ground[1] - drag.start[1]));
    if (!altDown) {
      const yaw = drag.item.yaw;
      snapItemToWall(drag.item);
      if (findWallHit(drag.item.x, drag.item.z)?.dist > 0.55) drag.item.yaw = yaw;
    }
    refresh();
  }
  if (drag.type === "widen" && drag.item) {
    const dir = dirFromYaw(drag.item.yaw || 0);
    const along = (ground[0] - drag.item.x) * dir[0] + (ground[1] - drag.item.z) * dir[1];
    drag.item.width = Math.round(clamp(Math.abs(along) * 2, 0.7, drag.item.type === "bookshelf" ? 4.8 : 3.6) * 20) / 20;
    refresh();
  }
  if (drag.type === "wall" && drag.start) {
    const room = state.rooms.find((r) => r.id === drag.roomId);
    if (!room) return;
    const distN = (ground[0] - drag.start[0]) * drag.nx + (ground[1] - drag.start[1]) * drag.nz;
    const step = altDown ? distN : snap(distN, snapStep());
    const pts = roomPoints(room).map((p) => p.slice());
    const i = drag.wallIndex;
    const j = (i + 1) % pts.length;
    if (!drag.base) drag.base = pts.map((p) => p.slice());
    room.points = drag.base.map((p) => p.slice());
    room.points[i][0] += drag.nx * step;
    room.points[i][1] += drag.nz * step;
    room.points[j][0] += drag.nx * step;
    room.points[j][1] += drag.nz * step;
    room.kind = "poly";
    refresh();
  }
  if (drag.type === "move-room" && drag.start) {
    const dx = snapN(ground[0] - drag.start[0]);
    const dz = snapN(ground[1] - drag.start[1]);
    drag.room.points = drag.pts.map((p) => [p[0] + dx, p[1] + dz]);
    for (const rec of drag.items) {
      const item = state.items.find((i) => i.id === rec.id);
      if (item) {
        item.x = rec.x + dx;
        item.z = rec.z + dz;
      }
    }
    refresh();
  }
}

function onPointerUp(ev) {
  const ground = viewport.hitGround(ev);
  if ((drag?.type === "room" || drag?.type === "platform") && ground) {
    let end = snapP(ground);
    if (drag.type === "room" && ev.shiftKey) {
      const side = Math.max(Math.abs(end[0] - drag.start[0]), Math.abs(end[1] - drag.start[1]));
      end = [drag.start[0] + Math.sign(end[0] - drag.start[0] || 1) * side, drag.start[1] + Math.sign(end[1] - drag.start[1] || 1) * side];
    }
    const rect = rectFromDrag(drag.start, end);
    if (rect.x1 - rect.x0 >= 1.2 && rect.z1 - rect.z0 >= 1.2) {
      pushHistory();
      if (drag.type === "room") {
        const room = defaultRoomRect(rect, { level: state.level, baseY: levelY(), height: levelHeight() });
        state.rooms.push(room);
        state.selection = { kind: "room", id: room.id };
      } else {
        state.platforms.push({
          id: `plat-${Math.random().toString(36).slice(2, 8)}`,
          ...rect,
          height: 0.18,
          sunken: drag.sunken,
          level: state.level,
          baseY: levelY(),
        });
      }
      setTool("select");
    }
    viewport.setPreview(null);
    refresh();
  }
  if (drag?.type === "delete-wall" && ground && dist(drag.start, ground) > 0.4) {
    pushHistory();
    drag.room.removedWalls = [...new Set([...(drag.room.removedWalls || []), drag.wallIndex])];
    refresh();
  }
  drag = null;
  viewport.setOrbitEnabled(state.tool === "select" && !state.placing);
}

function cycleWalls(dir) {
  const i = WALL_MODES.indexOf(state.wallMode);
  state.wallMode = WALL_MODES[(i + dir + WALL_MODES.length) % WALL_MODES.length];
  refresh();
}

const viewport = createViewport(canvas, {
  onCameraMove(xz) {
    cameraXZ = xz;
    queueRefresh();
  },
});

canvas.addEventListener("pointerdown", onPointerDown);
window.addEventListener("pointermove", onPointerMove);
window.addEventListener("pointerup", onPointerUp);

document.querySelectorAll(".tool").forEach((btn) => btn.addEventListener("click", () => setTool(btn.dataset.tool)));
document.querySelectorAll(".cat").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.cat = btn.dataset.cat;
    document.querySelectorAll(".cat").forEach((b) => b.classList.toggle("active", b === btn));
    renderCatalogue();
  });
});

document.getElementById("btn-undo").addEventListener("click", undo);
document.getElementById("btn-redo").addEventListener("click", redo);
document.getElementById("btn-walls").addEventListener("click", () => cycleWalls(1));
document.getElementById("btn-snap").addEventListener("click", () => {
  state.snapIndex = (state.snapIndex + 1) % SNAP_STEPS.length;
  refresh();
});
document.getElementById("btn-level-up").addEventListener("click", () => {
  state.level += 1;
  if (state.levelHeights[state.level] == null) state.levelHeights[state.level] = 2.8;
  refresh();
});
document.getElementById("btn-level-down").addEventListener("click", () => {
  state.level = Math.max(0, state.level - 1);
  refresh();
});
document.getElementById("btn-export").addEventListener("click", () => document.getElementById("export-dialog").showModal());
document.getElementById("export-form").addEventListener("submit", (ev) => {
  if (ev.submitter?.value !== "ok") return;
  const fd = new FormData(ev.target);
  downloadWorld(exportWorld(state, [Number(fd.get("x") || 0), Number(fd.get("y") || 0), Number(fd.get("z") || 0)]));
});
document.getElementById("btn-import").addEventListener("click", () => document.getElementById("import-file").click());
document.getElementById("import-file").addEventListener("change", async (ev) => {
  const file = ev.target.files?.[0];
  if (!file) return;
  try {
    pushHistory();
    state.imported = parseWorld(await file.text());
    refresh();
  } catch (err) {
    statusEl.textContent = err.message;
  }
  ev.target.value = "";
});

window.addEventListener("keydown", (ev) => {
  if (ev.key === "Alt") altDown = true;
  if (ev.key === "Shift") shiftDown = true;
  if (ev.target.matches("input, textarea, select")) return;
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") {
    ev.preventDefault();
    ev.shiftKey ? redo() : undo();
  } else if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "y") {
    ev.preventDefault();
    redo();
  } else if (ev.key === "Delete" || ev.key === "Backspace") {
    ev.preventDefault();
    deleteSelection();
  } else if (ev.key.toLowerCase() === "r") {
    const item = selectedItem();
    if (item) {
      pushHistory();
      item.yaw = ((item.yaw || 0) + (altDown ? 15 : 90)) % 360;
      refresh();
    }
  } else if (ev.key === "," || ev.key === ".") {
    const item = selectedItem();
    if (item) {
      pushHistory();
      item.yaw = ((item.yaw || 0) + (ev.key === "." ? 45 : -45) + 360) % 360;
      refresh();
    }
  } else if (ev.key === "9" || ev.key === "0") {
    const item = selectedItem();
    if (item) {
      pushHistory();
      item.elev = clamp((item.elev || 0) + (ev.key === "9" ? 0.05 : -0.05), 0, 2.4);
      refresh();
    }
  } else if (ev.key === "PageUp") {
    ev.preventDefault();
    cycleWalls(-1);
  } else if (ev.key === "PageDown") {
    ev.preventDefault();
    cycleWalls(1);
  } else if (ev.key === "F5") {
    ev.preventDefault();
    state.snapIndex = (state.snapIndex + 1) % SNAP_STEPS.length;
    refresh();
  } else if (ev.key.toLowerCase() === "e") setTool("eyedrop");
  else if (ev.key === "Escape") {
    setTool("select");
    state.selection = null;
    refresh();
  } else if (ev.key.toLowerCase() === "v") setTool("select");
});
window.addEventListener("keyup", (ev) => {
  if (ev.key === "Alt") altDown = false;
  if (ev.key === "Shift") shiftDown = false;
});

window.__rw = {
  state,
  refresh,
  setTool,
  loadLiving() {
    const made = styledLivingRoom(0, 0, { level: 0, baseY: 0, height: 2.8 });
    state.rooms = [made.room];
    state.items = made.items;
    state.selection = { kind: "room", id: made.room.id };
    state.wallMode = "cutaway";
    refresh();
  },
  setWalls(mode) {
    state.wallMode = mode;
    refresh();
  },
};

renderCatalogue();
setTool("select");
refresh();
if (window.lucide) window.lucide.createIcons();
if (new URLSearchParams(location.search).get("demo") === "living") window.__rw.loadLiving();
