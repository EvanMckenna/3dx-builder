import { createViewport, renderItemThumbnail } from "./viewport.js";
import {
  defaultItem,
  defaultRoomRect,
  defaultRoomPoly,
  defaultWallRun,
  roomWalls,
  roomPoints,
  itemFootprint,
  presetPoints,
  styledLivingRoom,
  generateItem,
  outwardNormal,
  FLOOR_T,
} from "./generate.js";
import { rectFromDrag, snap, snapPoint, closestOnSegment, dist, pointInPoly, ensureCCW, polyBounds } from "./geom.js";
import { buildPickables, exportWorld, downloadWorld, parseWorld, sceneObjectCount, plantCalibrationWorld } from "./world.js";
import { dirFromYaw, clamp } from "./transform.js";
import { MAT } from "./materials.js";
import { plantsForPot, plantSizeUnverified, PLANTER_TYPES } from "./plants.js";
import { packItem, openingSize } from "./pack.js";
import { modularSpec, moduleCount } from "./modular.js";
import { nextStylingSeed, partsToLocal } from "./placement.js";
import { buildCatalogue, ROOM_TABS, FUNCTION_TABS } from "./catalogue.js";

const CATALOGUE = buildCatalogue();

const HOUSE_LABELS = {
  bedroom: "Bedroom",
  bathroom: "Bathroom",
  kitchen: "Kitchen",
  living: "Living room",
  dining: "Dining room",
  outdoor: "Outdoor / Garden",
  office: "Office",
  build: "Build",
  walls: "Walls & rooms",
  walls: "Walls & rooms",
  floors: "Floors",
  roof: "Roof & ceilings",
  openings: "Doors & windows",
  stairs: "Stairs & platforms",
  trim: "Trim",
  foundation: "Foundation",
  living: "Living",
  kitchen: "Kitchen",
  dining: "Dining",
  bedroom: "Bedroom",
  bathroom: "Bathroom",
  decor: "Decor",
  plants: "Plants",
  soft: "Soft goods",
  lighting: "Lighting",
  architecture: "Architecture",
  lighting: "Lighting",
};

const SUBCATS = {
  walls: [
    { id: "draw", icon: "pen-line", tip: "Draw" },
    { id: "preset", icon: "shapes", tip: "Room shapes" },
  ],
  floors: [{ id: "paint", icon: "paintbrush", tip: "Floors" }],
  roof: [
    { id: "height", icon: "move-vertical", tip: "Height" },
    { id: "trim", icon: "minus", tip: "Ceiling trim" },
  ],
  openings: [{ id: "cut", icon: "door-open", tip: "Openings" }],
  stairs: [{ id: "level", icon: "layers", tip: "Platforms" }],
  trim: [{ id: "edge", icon: "frame", tip: "Trim" }],
  foundation: [{ id: "base", icon: "square", tip: "Foundation" }],
  living: [
    { id: "seat", icon: "armchair", tip: "Seating" },
    { id: "table", icon: "table", tip: "Tables" },
    { id: "soft", icon: "square", tip: "Rugs" },
    { id: "store", icon: "book-open", tip: "Storage" },
    { id: "preset", icon: "lamp", tip: "Sets" },
  ],
  kitchen: [
    { id: "table", icon: "table", tip: "Tables" },
    { id: "store", icon: "book-open", tip: "Storage" },
  ],
  architecture: [
    { id: "doors", icon: "door-open", tip: "Doors" },
    { id: "windows", icon: "app-window", tip: "Windows" },
    { id: "arches", icon: "orbit", tip: "Arches & Niches" },
    { id: "trim", icon: "frame", tip: "Panelling & Trim" },
    { id: "stairs", icon: "layers", tip: "Stairs" },
    { id: "columns", icon: "columns-3", tip: "Columns & Beams" },
  ],
  lighting: [{ id: "cove", icon: "lamp", tip: "Lighting" }],
  bedroom: [
    { id: "soft", icon: "square", tip: "Rugs" },
    { id: "store", icon: "book-open", tip: "Storage" },
  ],
  bathroom: [{ id: "soft", icon: "square", tip: "Rugs" }],
  decor: [
    { id: "planter", icon: "flower-2", tip: "Planters" },
    { id: "soft", icon: "square", tip: "Rugs" },
  ],
};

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
const FURNITURE_PARTS = new Set(["living", "kitchen", "dining", "bedroom", "bathroom", "decor", "plants", "soft", "lighting"]);

const canvas = document.getElementById("view");
const propsBody = document.getElementById("props-body");
const countEl = document.getElementById("object-count");
const hintEl = document.getElementById("stage-hint");
const statusEl = document.getElementById("stage-status");
const catalogueEl = document.getElementById("catalogue");
const floatCard = document.getElementById("float-card");
const itemWidget = document.getElementById("item-widget");
const lotEl = document.getElementById("lot-size");
const levelReadout = document.getElementById("level-readout");

const state = {
  rooms: [],
  items: [],
  platforms: [],
  imported: [],
  selection: null,
  tool: "select",
  placing: null,
  clone: null,
  lastDetail: "high",
  cat: "all",
  wallMode: "up",
  snapIndex: 2,
  level: 0,
  levelHeights: { 0: 2.8 },
  paint: MAT.plaster,
  mode: "build",
  part: "build",
  shop: "room",
  sub: "",
  query: "",
  halfWalls: false,
  experimental: false,
  sunkenNext: false,
};

const history = { past: [], future: [] };
let drag = null;
let polyPts = [];
let wallRun = null;
let wallClick = null;
let wallDrag = null;
let wallDragFrom = null;
let wallLabel = null;
let altDown = false;
let shiftDown = false;
let cameraXZ = [7.4, 8.6];
let refreshQueued = false;
let lastFocusId = null;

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
  return state.halfWalls ? 1.35 : state.levelHeights[state.level] || 2.8;
}
function trianglePoints(cx, cz) {
  return [
    [cx, cz - 2.4],
    [cx + 2.4, cz + 1.8],
    [cx - 2.4, cz + 1.8],
  ];
}
function accentNumber() {
  const hex = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
  return Number.parseInt(hex.replace("#", ""), 16) || 0x1f7a74;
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
  if (state.selection?.kind === "opening" || state.selection?.kind === "wall") return state.rooms.find((r) => r.id === state.selection.roomId);
  return null;
}
function selectedItem() {
  if (state.selection?.kind === "item") return state.items.find((i) => i.id === state.selection.id);
  return null;
}
function hostLocalParts(item) {
  const pack = packItem(item.type);
  if (pack) return (item.detail === "low" ? pack.low.parts : pack.high.parts) || [];
  return partsToLocal(item, generateItem({ ...item, livedIn: 0 }));
}

function rerollSeed(item) {
  return nextStylingSeed(item, hostLocalParts(item), Math.max(1, item.livedIn || 5));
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
  state.tool = tool === "move-room" ? "select" : tool;
  state.placing = placing;
  if (tool !== "eyedrop") state.clone = placing ? state.clone : null;
  polyPts = [];
  viewport.setPreview(null);
  document.querySelectorAll(".tool[data-tool]").forEach((b) => {
    const match = b.dataset.tool === tool || (tool === "select" && b.dataset.tool === "move-room" && state.tool === "select" && b.classList.contains("force-active"));
    b.classList.toggle("active", b.dataset.tool === state.tool && !placing && b.dataset.tool !== "move-room");
    if (b.dataset.tool === "move-room") b.classList.toggle("active", tool === "move-room");
  });
  document.querySelectorAll(".item-card").forEach((b) => b.classList.toggle("active", b.dataset.type === placing || b.dataset.type === tool));
  document.getElementById("paint-block").hidden = state.tool !== "paint";
  const hints = {
    select: "Click a room for wall handles. Drag the room to move it with its furniture.",
    "move-room": "Drag a room to move it with its furniture.",
    room: "Drag a rectangle for a room. Or click corners for an L or polygon. Esc cancels.",
    poly: "Drag on the grid to draw a wall. Drag from a wall end to continue.",
    door: "Click a wall to cut a door.",
    "door-glass": "Click a wall to cut a glass door. Widen past 1.25 m for a double.",
    window: "Click a wall to cut a window.",
    paint: "Click a wall or floor. Alt paints the whole wall run, Shift paints the room.",
    platform: "Drag a raised platform. Hold Alt for a sunken area.",
    eyedrop: "Click a placed item to pick up a copy.",
    place: "Click to place. Alt frees the grid. Items snap flush to nearby walls.",
  };
  hintEl.textContent = hints[placing ? "place" : tool] || hints.select;
  viewport.setOrbitEnabled(true);
}

function lotLabel() {
  if (!state.rooms.length) return "Empty";
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const room of state.rooms) {
    const b = polyBounds(ensureCCW(roomPoints(room)));
    minX = Math.min(minX, b.x0);
    maxX = Math.max(maxX, b.x1);
    minZ = Math.min(minZ, b.z0);
    maxZ = Math.max(maxZ, b.z1);
  }
  if (!Number.isFinite(minX)) return "Empty";
  return `${(maxX - minX).toFixed(1)} × ${(maxZ - minZ).toFixed(1)} m`;
}

function refresh() {
  const groups = buildPickables(state, viewState());
  viewport.setScene(groups, {
    kind: state.selection?.kind,
    item: selectedItem(),
    room: state.selection?.kind === "room" || state.selection?.kind === "wall" ? selectedRoom() : null,
  }, state.rooms, viewState());
  const n = sceneObjectCount(state);
  countEl.textContent = `${n} object${n === 1 ? "" : "s"}`;
  document.getElementById("wall-label").textContent = WALL_LABELS[state.wallMode];
  document.getElementById("snap-label").textContent = `${snapStep()}`;
  document.getElementById("level-label").textContent = `${state.level + 1}`;
  levelReadout.textContent = `${state.level + 1}`;
  lotEl.textContent = lotLabel();
  renderProps();
  positionOverlays();
  const focused = selectedItem();
  if (focused && focused.id !== lastFocusId) {
    viewport.focusItem(focused, Math.max(itemFootprint(focused).w, itemFootprint(focused).d, 1.1));
    lastFocusId = focused.id;
  } else if (!focused && lastFocusId) {
    viewport.clearFocus();
    lastFocusId = null;
  }
  saveProject();
}

function queueRefresh() {
  if (refreshQueued) return;
  refreshQueued = true;
  requestAnimationFrame(() => {
    refreshQueued = false;
    if (state.wallMode === "cutaway") refresh();
    else positionOverlays();
  });
}

const thumbCache = new Map();
function thumbFor(type) {
  const key = `${type}:${state.paint}`;
  if (thumbCache.has(key)) return thumbCache.get(key);
  const url = renderThumb(type);
  thumbCache.set(key, url);
  return url;
}
function renderThumb(type) {
  if (type === "living") return renderItemThumbnail(generateItem(defaultItem("sofa", 0, 0)));
  if (["lsofa", "linensofa", "curvedsofa", "marble", "tvwall", "cabinet", "mezzanine", "stair", "steps", "tray", "bookshelf"].includes(type)) {
    return renderItemThumbnail(generateItem(defaultItem(type, 0, 0)));
  }
  if (["square", "l", "octagon", "triangle", "halfwall", "door", "door-glass", "window", "wall", "room"].includes(type)) {
    const kind = type === "l" || type === "octagon" ? type : "square";
    const pts = type === "triangle" ? trianglePoints(0, 0) : presetPoints(kind, 0, 0);
    const room = defaultRoomPoly(pts);
    if (type === "halfwall") room.height = 1.35;
    if (type === "door" || type === "door-glass") room.openings.push({ id: "d", kind: "door", wallIndex: 0, t: 0.5, width: type === "door-glass" ? 1.4 : 0.95, height: 2.1, sill: 0, style: type === "door-glass" ? "glass" : "panel", hinge: "left", open: 40 });
    if (type === "window") room.openings.push({ id: "w", kind: "window", wallIndex: 0, t: 0.5, width: 1.2, height: 1.25, sill: 0.9 });
    const objects = buildPickables({ rooms: [room], items: [], platforms: [], imported: [], level: 0 })[0].objects;
    const focus = type === "door" || type === "window" ? objects.filter((o) => o._role === "opening" || o._role === "wall") : objects.filter((o) => o._role !== "floor");
    return renderItemThumbnail(focus.length ? focus : objects);
  }
  if (["platform", "foundation", "foundation-trim", "sunken"].includes(type)) {
    return renderItemThumbnail(generateItem(defaultItem("rug", 0, 0)));
  }
  if (["paint-floor", "tiles", "planks", "roof-short", "roof-mid", "roof-tall", "cornice", "skirting", "trim-cornice"].includes(type)) {
    const room = defaultRoomPoly(presetPoints("square", 0, 0));
    const objects = buildPickables({ rooms: [room], items: [], platforms: [], imported: [], level: 0 })[0].objects;
    return renderItemThumbnail(objects);
  }
  return renderItemThumbnail(generateItem(defaultItem(type, 0, 0)));
}

function visibleEntries() {
  const q = state.query.trim().toLowerCase();
  return CATALOGUE.filter((entry) => {
    if (q) return `${entry.name} ${entry.blurb} ${entry.type}`.toLowerCase().includes(q);
    if (state.shop === "function") {
      if (entry.build) return false;
      if (state.sub && entry.fn !== state.sub) return false;
      return true;
    }
    if (!state.part || state.part === "house") return false;
    if (!(entry.rooms || []).includes(state.part)) return false;
    if (state.sub && entry.sub !== state.sub) return false;
    return true;
  });
}

function renderSubcats() {
  const wrap = document.getElementById("subcats");
  wrap.innerHTML = "";
  const list = state.shop === "function" ? FUNCTION_TABS : (ROOM_TABS[state.part] || []);
  if (state.sub && !list.some((s) => s.id === state.sub)) state.sub = "";
  for (const sub of list) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "subcat";
    b.textContent = sub.label;
    b.classList.toggle("active", sub.id === state.sub);
    b.addEventListener("click", () => {
      state.sub = state.sub === sub.id ? "" : sub.id;
      renderCatalogue();
    });
    wrap.appendChild(b);
  }
}

function applyHousePart(part) {
  state.part = part;
  state.sub = part === "bedroom" ? "beds" : "";
  state.query = "";
  state.shop = "room";
  document.getElementById("catalogue-search").value = "";
  state.mode = part === "build" ? "build" : "buy";
  document.querySelectorAll(".mode-btn").forEach((b) => {
    const on = b.dataset.mode === state.mode;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  document.querySelectorAll(".shop-btn").forEach((b) => b.classList.toggle("active", b.dataset.shop === state.shop));
  document.querySelectorAll(".house-part").forEach((g) => g.classList.toggle("active", g.dataset.part === part));
  document.getElementById("house-label").textContent = HOUSE_LABELS[part] || "Choose a room";
  const back = document.getElementById("house-back");
  if (back) back.hidden = part === "house";
  renderCatalogue();
}

function activateEntry(entry) {
  if (entry.type === "door" || entry.type === "window" || entry.type === "door-glass") setTool(entry.type === "door-glass" ? "door-glass" : entry.type);
  else if (entry.type === "wall") setTool("poly");
  else if (entry.type === "room") {
    state.halfWalls = false;
    setTool("room");
  } else if (entry.type === "halfwall") {
    state.halfWalls = true;
    setTool("room");
  } else if (entry.type === "platform" || entry.type === "foundation" || entry.type === "foundation-trim") {
    state.sunkenNext = false;
    setTool("platform");
  } else if (entry.type === "sunken") {
    state.sunkenNext = true;
    setTool("platform");
  } else if (entry.type === "paint-floor" || entry.type === "tiles" || entry.type === "planks") {
    state.paint = entry.type === "tiles" ? "tiles" : MAT.floorWood;
    setTool("paint");
    renderCatalogue();
  } else if (entry.type.startsWith("roof-") || entry.type === "cornice" || entry.type === "trim-cornice" || entry.type === "skirting") {
    applyRoomFinish(entry.type);
  } else if (packItem(entry.type)?.role === "opening") {
    setTool("pack-opening", entry.type);
  } else if (packItem(entry.type)?.role === "paint") {
    setTool("pack-paint", entry.type);
  } else setTool("place", entry.type);
}

function applyRoomFinish(kind) {
  const room = selectedRoom() || state.rooms.find((r) => (r.level || 0) === state.level);
  if (!room) {
    statusEl.textContent = "Select a room first.";
    return;
  }
  pushHistory();
  if (kind === "roof-short") room.height = 2.4;
  if (kind === "roof-mid") room.height = 2.8;
  if (kind === "roof-tall") room.height = 3.5;
  if (kind === "roof-double") room.height = 6.8;
  if (kind === "roof-short" || kind === "roof-mid" || kind === "roof-tall") state.levelHeights[state.level] = room.height;
  if (kind === "cornice" || kind === "trim-cornice") room.cornice = room.cornice === false;
  if (kind === "skirting") room.skirting = room.skirting === false;
  state.selection = { kind: "room", id: room.id };
  refresh();
}

function renderCatalogue() {
  renderSubcats();
  catalogueEl.innerHTML = "";
  for (const entry of visibleEntries()) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "item-card";
    btn.dataset.type = entry.type;
    btn.title = entry.blurb;
    btn.innerHTML = `<img alt="" src="${thumbFor(entry.type)}" /><strong>${entry.name}</strong><span>${entry.blurb}</span>`;
    btn.addEventListener("click", () => activateEntry(entry));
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
  viewport.resize();
}

function normalizeDetail(value) {
  return value === "low" ? "low" : "high";
}

function setItemDetail(item, detail) {
  pushHistory();
  item.detail = normalizeDetail(detail);
  state.lastDetail = item.detail;
  refresh();
}

function detailSlider(item) {
  const wrap = document.createElement("div");
  wrap.className = "field";
  const current = normalizeDetail(item.detail);
  wrap.innerHTML = `<label><span>Detail</span><span>${current === "low" ? "Low" : "High"}</span></label>`;
  const input = document.createElement("input");
  input.type = "range";
  input.min = "0";
  input.max = "1";
  input.step = "1";
  input.value = current === "low" ? "0" : "1";
  input.setAttribute("aria-label", "Detail for this item");
  input.addEventListener("input", () => {
    const detail = input.value === "0" ? "low" : "high";
    wrap.querySelector("label span:last-child").textContent = detail === "low" ? "Low" : "High";
    item.detail = detail;
    state.lastDetail = detail;
    refresh();
  });
  input.addEventListener("change", () => {
    pushHistory();
    item.detail = input.value === "0" ? "low" : "high";
    state.lastDetail = item.detail;
    refresh();
  });
  wrap.appendChild(input);
  const all = document.createElement("button");
  all.type = "button";
  all.className = "ghost";
  all.textContent = "Set all items to this detail";
  all.addEventListener("click", () => {
    pushHistory();
    const detail = normalizeDetail(item.detail);
    for (const other of state.items) other.detail = detail;
    state.lastDetail = detail;
    refresh();
  });
  wrap.appendChild(all);
  return wrap;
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

function materialSwatches(current, onPick) {
  const wrap = document.createElement("div");
  wrap.className = "swatches";
  for (const s of SWATCHES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "swatch";
    b.style.background = s.color;
    b.title = s.id;
    b.classList.toggle("active", current === s.id);
    b.addEventListener("click", () => onPick(s.id));
    wrap.appendChild(b);
  }
  return wrap;
}

function renderProps() {
  propsBody.innerHTML = "";
  const item = selectedItem();
  const room = selectedRoom();
  const opening = selectedOpening();
  const cardTitle = document.getElementById("float-card-title");

  if (!state.selection) {
    floatCard.hidden = true;
    itemWidget.hidden = true;
    return;
  }
  floatCard.hidden = false;

  if (opening && room) {
    cardTitle.textContent = opening.kind === "door" ? "Door" : "Window";
    propsBody.appendChild(fieldRange("Width (m)", opening.width, 0.7, 2.4, 0.05, (v, commit) => {
      if (commit) pushHistory();
      opening.width = v;
      if (opening.pack === "arch_black_steel_glass_door_single" && v > 1.4) {
        opening.pack = "arch_black_steel_glass_door_double";
        opening.width = Math.max(v, 1.7);
      } else if (opening.pack === "arch_black_steel_glass_door_double" && v <= 1.4) {
        opening.pack = "arch_black_steel_glass_door_single";
      }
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
    itemWidget.hidden = true;
    return;
  }

  if (item) {
    const names = {
      coffee: "Coffee table",
      lsofa: "Modular sofa",
      atriumsofa: "Atrium sofa",
      armchair: "Armchair",
      tallcyl: "Tall floor planter",
      bowlplanter: "Wide bowl planter",
      sqplanter: "Square concrete planter",
      tablepot: "Tabletop pot",
      pairvase: "Pair of floor vases",
      sidetable: "Side table",
      island: "Kitchen island",
      kitchenrun: "Kitchen run",
      dining: "Dining table",
      sideboard: "Sideboard",
      bed: "King bed",
      nightstand: "Nightstand",
      bench: "End bench",
      panelwall: "Panel wall",
      cove: "LED cove",
      featurewall: "Feature wall",
      partition: "Fluted glass",
      firewall: "TV / fire wall",
      olive: "Olive tree",
      globelamp: "Globe lamp",
      linensofa: "Linen sofa",
      curvedsofa: "Curved sofa",
      marble: "Marble table",
      tvwall: "TV wall",
      cabinet: "Cabinet",
      mezzanine: "Mezzanine",
      stair: "Stone stair",
      steps: "Platform steps",
      tray: "Tray ceiling",
      bookshelf: "Bookcase",
    };
    const name = packItem(item.type)?.name || names[item.type] || item.type[0].toUpperCase() + item.type.slice(1);
    cardTitle.textContent = name;
    if (packItem(item.type)) {
      propsBody.appendChild(detailSlider(item));
    }
    if (item.type !== "rug" && item.type !== "jutrug") {
      const before = sceneObjectCount(state);
      propsBody.appendChild(fieldRange("Lived-in", item.livedIn ?? 0, 0, 5, 1, (v, commit) => {
        if (commit) pushHistory();
        item.livedIn = v;
        viewport.setAnimateAccessories(true);
        refresh();
        viewport.setAnimateAccessories(false);
        const after = sceneObjectCount(state);
        const delta = after - before;
        statusEl.textContent = `${after} objects (${delta >= 0 ? "+" : ""}${delta})`;
      }));
      const reroll = document.createElement("button");
      reroll.type = "button";
      reroll.className = "ghost";
      reroll.textContent = "Reroll styling";
      reroll.addEventListener("click", () => {
        pushHistory();
        item.seed = rerollSeed(item);
        viewport.setAnimateAccessories(true);
        refresh();
        viewport.setAnimateAccessories(false);
      });
      propsBody.appendChild(reroll);
      if (!packItem(item.type)) {
        propsBody.appendChild(label("Detail"));
        propsBody.appendChild(seg([{ id: "high", label: "High" }, { id: "low", label: "Low" }], item.detail || "high", (id) => setItemDetail(item, id)));
      }
    }
    propsBody.appendChild(label("Style"));
    propsBody.appendChild(seg(
      [{ id: "classic", label: "Classic" }, { id: "soft", label: "Soft" }, { id: "sharp", label: "Sharp" }],
      item.style || "classic",
      (id) => {
        pushHistory();
        item.style = id;
        if (id === "sharp") item.detail = "low";
        if (id === "soft") item.detail = "high";
        refresh();
      },
    ));
    propsBody.appendChild(label("Tint"));
    propsBody.appendChild(seg(
      [
        { id: "1,1,1", label: "Natural" },
        { id: "0.86,0.8,0.74", label: "Warm" },
        { id: "0.78,0.84,0.8", label: "Sage" },
      ],
      (item.tint || [1, 1, 1]).join(","),
      (id) => {
        pushHistory();
        item.tint = id.split(",").map(Number);
        refresh();
      },
    ));
    propsBody.appendChild(label("Material"));
    propsBody.appendChild(materialSwatches(item.material || MAT.walnut, (id) => {
      pushHistory();
      item.material = id;
      state.paint = id;
      refresh();
    }));
    const fp = itemFootprint(item);
    if (item.type === "curvedsofa") {
      propsBody.appendChild(fieldRange("Arc radius (m)", item.radius || 2.55, 1.6, 4.2, 0.05, (v, commit) => {
        if (commit) pushHistory();
        item.radius = v;
        refresh();
      }));
      propsBody.appendChild(fieldRange("Arc angle", item.arc || 90, 50, 140, 1, (v, commit) => {
        if (commit) pushHistory();
        item.arc = v;
        refresh();
      }));
    } else if (item.type === "stair") {
      propsBody.appendChild(fieldRange("Height (m)", item.height || 2.1, 1.05, 3.5, 0.05, (v, commit) => {
        if (commit) pushHistory();
        item.height = v;
        refresh();
      }));
    } else if (item.type === "steps") {
      propsBody.appendChild(fieldRange("Width (m)", item.width || 4.2, 2.2, 6.5, 0.05, (v, commit) => {
        if (commit) pushHistory();
        item.width = v;
        refresh();
      }));
      propsBody.appendChild(fieldRange("Depth (m)", item.depth || 2.8, 1.6, 4.5, 0.05, (v, commit) => {
        if (commit) pushHistory();
        item.depth = v;
        refresh();
      }));
      propsBody.appendChild(fieldRange("Steps", item.steps || 3, 2, 6, 1, (v, commit) => {
        if (commit) pushHistory();
        item.steps = v;
        refresh();
      }));
    } else {
      const size = document.createElement("p");
      size.textContent = modularSpec(item.type)
        ? `Drag the end handle to add modules. ${moduleCount(item)} modules.`
        : `Drag the end handles to stretch. ${Number((item.width || fp.w).toFixed(2))} m wide.`;
      propsBody.appendChild(size);
    }
    if (item.type === "mezzanine") {
      propsBody.appendChild(fieldRange("Curve radius (m)", item.radius || 1.25, 0.6, 2.4, 0.05, (v, commit) => {
        if (commit) pushHistory();
        item.radius = v;
        refresh();
      }));
      propsBody.appendChild(fieldRange("Slab height (m)", item.height || 2.75, 2.2, 4.2, 0.05, (v, commit) => {
        if (commit) pushHistory();
        item.height = v;
        refresh();
      }));
    }
    if (item.type === "stair") {
      propsBody.appendChild(fieldRange("Rise (m)", item.height || 2.75, 1.2, 4.2, 0.05, (v, commit) => {
        if (commit) pushHistory();
        item.height = v;
        refresh();
      }));
      propsBody.appendChild(fieldRange("Run (m)", item.run || 0.3, 0.24, 0.36, 0.01, (v, commit) => {
        if (commit) pushHistory();
        item.run = v;
        refresh();
      }));
    }
    if (["featurewall", "partition", "firewall", "bed", "tvwall", "panelwall"].includes(item.type)) {
      propsBody.appendChild(fieldRange("Piece height (m)", item.height || 2.5, 1.1, 3.4, 0.05, (v, commit) => {
        if (commit) pushHistory();
        item.height = v;
        refresh();
      }));
    }
    if (item.type === "featurewall") {
      propsBody.appendChild(label("Stone"));
      propsBody.appendChild(seg([{ id: "MarbleGreen", label: "Green marble" }, { id: "Marble", label: "White marble" }], item.material || "MarbleGreen", (id) => {
        pushHistory();
        item.material = id;
        refresh();
      }));
    }
    if (PLANTER_TYPES.has(item.type)) {
      const choices = plantsForPot(item.type);
      propsBody.appendChild(label("Plant"));
      const select = document.createElement("select");
      for (const name of choices) {
        const opt = document.createElement("option");
        opt.value = name;
        opt.textContent = name;
        if ((item.plant || choices[0]) === name) opt.selected = true;
        select.appendChild(opt);
      }
      select.addEventListener("change", () => {
        pushHistory();
        item.plant = select.value;
        refresh();
      });
      propsBody.appendChild(select);
      propsBody.appendChild(fieldRange("Plant scale", item.plantScale ?? 1, 0.15, 1.4, 0.02, (v, commit) => {
        if (commit) pushHistory();
        item.plantScale = v;
        refresh();
      }));
      propsBody.appendChild(fieldRange("Plant height", item.plantHeight ?? 1, 0.15, 1.8, 0.02, (v, commit) => {
        if (commit) pushHistory();
        item.plantHeight = v;
        refresh();
      }));
      propsBody.appendChild(fieldRange("Pot scale", item.potScale ?? 1, 0.7, 1.4, 0.02, (v, commit) => {
        if (commit) pushHistory();
        item.potScale = v;
        refresh();
      }));
      propsBody.appendChild(fieldRange("Plant offset (m)", item.plantOffset ?? 0, -0.08, 0.2, 0.01, (v, commit) => {
        if (commit) pushHistory();
        item.plantOffset = v;
        refresh();
      }));
      const note = document.createElement("p");
      note.textContent = plantSizeUnverified(item.plant) || item.plant !== "plant_1"
        ? "In-game size unverified until calibrated."
        : "plant_1 stays unscaled and belongs in this floor planter.";
      propsBody.appendChild(note);
    }
    if (item.type === "lsofa") {
      propsBody.appendChild(label("Chaise"));
      propsBody.appendChild(seg([{ id: "none", label: "Straight" }, { id: "left", label: "Left" }, { id: "right", label: "Right" }], item.chaise || "none", (id) => {
        pushHistory();
        item.chaise = id;
        refresh();
      }));
    }
    if (item.type === "tray") {
      propsBody.appendChild(fieldRange("Width (m)", item.width || 4.4, 2.2, 8, 0.05, (v, commit) => {
        if (commit) pushHistory();
        item.width = v;
        refresh();
      }));
      propsBody.appendChild(fieldRange("Depth (m)", item.depth || 3.6, 2.0, 7, 0.05, (v, commit) => {
        if (commit) pushHistory();
        item.depth = v;
        refresh();
      }));
    }
    propsBody.appendChild(fieldRange("Height (m)", Number((item.elev || 0).toFixed(2)), 0, 2.2, 0.05, (v, commit) => {
      if (commit) pushHistory();
      item.elev = v;
      refresh();
    }));
    const meta = document.createElement("p");
    meta.textContent = `Yaw ${Math.round(item.yaw || 0)}°. , and . rotate 45°. 9 / 0 raise and lower.`;
    propsBody.appendChild(meta);
    propsBody.appendChild(deleteBtn("Delete item"));
    itemWidget.hidden = false;
    return;
  }

  if (room && state.selection?.kind === "wall") {
    const index = state.selection.wallIndex;
    const props = room.wallProps?.[index] || {};
    cardTitle.textContent = "Wall";
    propsBody.appendChild(fieldRange("Height (m)", props.height || room.height || 2.8, 1.2, 4.2, 0.1, (v, commit) => {
      if (commit) pushHistory();
      room.wallProps = room.wallProps || {};
      room.wallProps[index] = { ...(room.wallProps[index] || {}), height: v };
      refresh();
    }));
    propsBody.appendChild(fieldRange("Thickness (m)", props.thickness || room.thickness || 0.15, 0.08, 0.4, 0.01, (v, commit) => {
      if (commit) pushHistory();
      room.wallProps = room.wallProps || {};
      room.wallProps[index] = { ...(room.wallProps[index] || {}), thickness: v };
      refresh();
    }));
    propsBody.appendChild(label("Finish"));
    propsBody.appendChild(materialSwatches(props.material || room.wallMaterial, (id) => {
      pushHistory();
      room.wallProps = room.wallProps || {};
      room.wallProps[index] = { ...(room.wallProps[index] || {}), material: id };
      refresh();
    }));
    propsBody.appendChild(label("Inside colour"));
    propsBody.appendChild(materialSwatches(props.inner || props.material || room.wallMaterial, (id) => {
      pushHistory();
      room.wallProps = room.wallProps || {};
      room.wallProps[index] = { ...(room.wallProps[index] || {}), inner: id };
      refresh();
    }));
    propsBody.appendChild(label("Outside colour"));
    propsBody.appendChild(materialSwatches(props.outer || props.material || room.wallMaterial, (id) => {
      pushHistory();
      room.wallProps = room.wallProps || {};
      room.wallProps[index] = { ...(room.wallProps[index] || {}), outer: id };
      refresh();
    }));
    propsBody.appendChild(deleteBtn("Delete wall"));
    itemWidget.hidden = true;
    return;
  }

  if (room && state.selection?.kind === "room") {
    cardTitle.textContent = "Room";
    propsBody.appendChild(label("Wall height"));
    propsBody.appendChild(seg(
      [{ id: "2.4", label: "Short" }, { id: "2.8", label: "Medium" }, { id: "3.5", label: "Tall" }],
      String(room.height || 2.8),
      (id) => { pushHistory(); room.height = Number(id); state.levelHeights[state.level] = Number(id); refresh(); },
    ));
    if (!room.open && room.floor) {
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
    }
    propsBody.appendChild(label("Material"));
    propsBody.appendChild(materialSwatches(room.wallMaterial, (id) => {
      pushHistory();
      if (id === "tiles" && room.floor) {
        room.floor.kind = "tiles";
        room.floor.pattern = "square";
      } else if (room.floor && SWATCHES.find((s) => s.id === id)?.kind === "floor") {
        room.floor.kind = "planks";
        room.floor.material = id;
      } else {
        room.wallMaterial = id;
      }
      refresh();
    }));
    propsBody.appendChild(check("Ceiling", !!room.ceiling, (on) => { pushHistory(); room.ceiling = on; refresh(); }));
    propsBody.appendChild(check("Skirting board", room.skirting !== false, (on) => { pushHistory(); room.skirting = on; refresh(); }));
    propsBody.appendChild(check("Stepped cornice", room.cornice !== false, (on) => { pushHistory(); room.cornice = on; refresh(); }));
    propsBody.appendChild(deleteBtn("Delete room"));
    itemWidget.hidden = true;
    return;
  }

  floatCard.hidden = true;
  itemWidget.hidden = true;
}

function placeCard(left, top) {
  const bar = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--bar")) || 248;
  const cardH = floatCard.offsetHeight || 280;
  const maxTop = Math.max(86, window.innerHeight - bar - cardH - 22);
  const maxLeft = Math.max(12, window.innerWidth - 264);
  floatCard.style.left = `${Math.round(Math.min(maxLeft, Math.max(12, left)))}px`;
  floatCard.style.top = `${Math.round(Math.min(maxTop, Math.max(86, top)))}px`;
}

function positionOverlays() {
  const item = selectedItem();
  const room = state.selection?.kind === "room" ? selectedRoom() : null;
  const opening = selectedOpening();
  if (item) {
    const p = viewport.project(item.x, (item.baseY || 0) + (item.elev || 0) + 1.35, item.z);
    itemWidget.hidden = false;
    itemWidget.style.left = `${Math.round(p.x - 58)}px`;
    itemWidget.style.top = `${Math.round(Math.max(86, p.y - 46))}px`;
    const fp = itemFootprint(item);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => viewport.project(item.x + sx * fp.w / 2, (item.baseY || 0) + 0.4, item.z + sz * fp.d / 2));
    const right = Math.max(...corners.map((c) => c.x));
    const left = Math.min(...corners.map((c) => c.x));
    const top = Math.min(...corners.map((c) => c.y));
    placeCard(window.innerWidth - 292, 96);
  } else if (room) {
    const pts = roomPoints(room);
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    const p = viewport.project(cx, (room.baseY || 0) + (room.height || 2.8) + 0.2, cz);
    placeCard(p.x + 120, p.y - 40);
  } else if (opening && selectedRoom()) {
    placeCard(260, 120);
  }
}

function deleteSelection() {
  if (!state.selection) return;
  pushHistory();
  if (state.selection.kind === "item") state.items = state.items.filter((i) => i.id !== state.selection.id);
  else if (state.selection.kind === "room") state.rooms = state.rooms.filter((r) => r.id !== state.selection.id);
  else if (state.selection.kind === "wall") {
    const room = state.rooms.find((r) => r.id === state.selection.roomId);
    if (room) room.removedWalls = [...new Set([...(room.removedWalls || []), state.selection.wallIndex])];
  }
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

function placePackOpening(type, x, z) {
  const pack = packItem(type);
  const hit = findWallHit(x, z);
  if (!pack || !hit) {
    statusEl.textContent = "Click closer to a wall.";
    return;
  }
  const size = openingSize(pack);
  pushHistory();
  const opening = {
    id: `pack-${Math.random().toString(36).slice(2, 8)}`,
    kind: pack.opening === "window" ? "window" : "door",
    pack: type,
    detail: "high",
    wallIndex: hit.wall.index,
    t: hit.t,
    along: hit.t * hit.wall.len,
    width: size.width,
    height: size.height,
    sill: size.sill,
    arch: size.arch || null,
    style: "panel",
    hinge: "left",
    open: 55,
  };
  hit.room.openings.push(opening);
  state.selection = { kind: "opening", id: opening.id, roomId: hit.room.id };
  setTool("select");
  refresh();
}

function paintPackWall(type, x, z) {
  const hit = findWallHit(x, z);
  if (!hit) {
    statusEl.textContent = "Click a wall face.";
    return;
  }
  pushHistory();
  hit.room.wallPaint = hit.room.wallPaint || {};
  hit.room.wallPaint[hit.wall.index] = type;
  refresh();
}

function placeOpening(kind, x, z) {
  const glass = kind === "door-glass";
  if (glass) kind = "door";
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
    along: hit.t * hit.wall.len,
    width,
    height: kind === "door" ? 2.1 : 1.25,
    sill: kind === "window" ? 0.9 : 0,
    style: glass ? "glass" : "panel",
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

function fitTrayToRoom(item, x, z) {
  const room = selectedRoom() || state.rooms.find((r) => (r.level || 0) === state.level && pointInPoly(x, z, ensureCCW(roomPoints(r))));
  if (!room) return;
  const b = polyBounds(ensureCCW(roomPoints(room)));
  item.x = (b.x0 + b.x1) / 2;
  item.z = (b.z0 + b.z1) / 2;
  item.width = Math.max(2.2, b.x1 - b.x0 - 0.16);
  item.depth = Math.max(2.0, b.z1 - b.z0 - 0.16);
  item.elev = Math.max(0, (room.height || 2.8) - 0.42);
  item.yaw = 0;
}

function placeCatalogue(type, x, z) {
  pushHistory();
  const extra = { level: state.level, baseY: levelY(), height: levelHeight() };
  if (type === "living") {
    const made = styledLivingRoom(x, z, extra);
    state.rooms.push(made.room);
    state.items.push(...made.items.map((it) => ({ ...it, level: state.level, baseY: levelY() })));
    state.selection = { kind: "room", id: made.room.id };
  } else if (type === "square" || type === "l" || type === "octagon" || type === "triangle" || type === "halfwall") {
    const pts = type === "triangle" ? trianglePoints(x, z) : presetPoints(type === "halfwall" ? "square" : type, x, z);
    const room = defaultRoomPoly(pts, extra);
    if (type === "halfwall") room.height = 1.35;
    state.rooms.push(room);
    state.selection = { kind: "room", id: room.id };
  } else {
    const src = state.clone;
    const item = src
      ? { ...structuredClone(src), id: `${src.type}-${Math.random().toString(36).slice(2, 8)}`, x, z }
      : defaultItem(type, x, z);
    if (!src) item.detail = normalizeDetail(state.lastDetail);
    item.level = state.level;
    item.baseY = levelY();
    if (type === "tray" || type === "cove") fitTrayToRoom(item, x, z);
    else snapItemToWall(item);
    if (type === "featurewall" || type === "partition" || type === "firewall" || type === "tvwall" || type === "panelwall") snapItemToWall(item);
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
    if (!room.floor) room.floor = { kind: "planks", pattern: "straight" };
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
    drag = { type: "platform", start: snapP(ground), sunken: ev.altKey || state.sunkenNext };
    return;
  }
  if (state.tool === "poly" && ground) {
    viewport.setOrbitEnabled(false);
    const start = wallSnap(ground, null).pt;
    wallDragFrom = start;
    wallDrag = { start, live: start, shift: ev.shiftKey };
    showWallPreview(start, start);
    return;
  }
  if (state.tool === "room-poly" && ground) {
    wallClick = { x: ev.clientX, y: ev.clientY, ground };
    return;
  }
  if ((state.tool === "door" || state.tool === "door-glass" || state.tool === "window") && ground) {
    placeOpening(state.tool, ground[0], ground[1]);
    return;
  }
  if (state.tool === "pack-opening" && ground && state.placing) {
    placePackOpening(state.placing, ground[0], ground[1]);
    return;
  }
  if (state.tool === "pack-paint" && ground && state.placing) {
    paintPackWall(state.placing, ground[0], ground[1]);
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
  if (handle?.type === "node") {
    viewport.setOrbitEnabled(false);
    pushHistory();
    drag = { type: "node", roomId: handle.roomId, index: handle.index };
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
    if (owner?.kind === "item") {
      const item = state.items.find((i) => i.id === owner.id);
      state.selection = { kind: "item", id: owner.id };
      viewport.setOrbitEnabled(false);
      viewport.focusItem(item, Math.max(itemFootprint(item).w, itemFootprint(item).d, 1.2));
      pushHistory();
      drag = { type: ev.shiftKey ? "height" : "move", item, ox: item.x, oz: item.z, oy: item.elev || 0, start: ground, sy: ev.clientY };
      refresh();
      return;
    }
    if (owner?.kind === "room") {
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
      const wallHit = ground ? findWallHit(ground[0], ground[1]) : null;
      if (wallHit && wallHit.room.id === room.id && wallHit.dist < 0.28) {
        state.selection = { kind: "wall", roomId: room.id, wallIndex: wallHit.wall.index };
        refresh();
        return;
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

function syncOpenings(room) {
  const walls = roomWalls(room);
  for (const op of room.openings || []) {
    const wall = walls.find((w) => w.index === op.wallIndex);
    if (!wall) continue;
    if (op.along == null) op.along = (op.t || 0) * wall.len;
    op.t = clamp(op.along / Math.max(0.2, wall.len), 0.05, 0.95);
  }
}

function wallSnap(raw, from) {
  let pt = altDown ? raw.slice() : [snap(raw[0], 0.25), snap(raw[1], 0.25)];
  if (from && !altDown) {
    const dx = pt[0] - from[0];
    const dz = pt[1] - from[1];
    const len = Math.hypot(dx, dz);
    if (len > 0.05 && !shiftDown) {
      const ang = Math.atan2(dz, dx);
      const snapped = Math.round(ang / (Math.PI / 4)) * (Math.PI / 4);
      pt = [from[0] + Math.cos(snapped) * len, from[1] + Math.sin(snapped) * len];
      pt = [snap(pt[0], 0.25), snap(pt[1], 0.25)];
    }
  }
  let snapAt = null;
  const targets = [];
  if (wallRun?.points?.length) targets.push(wallRun.points[0]);
  for (const room of state.rooms) {
    if ((room.level || 0) !== state.level) continue;
    for (const p of room.points || []) targets.push(p);
  }
  for (const t of targets) {
    if (dist(pt, t) < 0.38) {
      pt = t.slice();
      snapAt = t;
      break;
    }
  }
  if (!snapAt) {
    let best = null;
    for (const room of state.rooms) {
      if ((room.level || 0) !== state.level) continue;
      for (const wall of roomWalls(room)) {
        const hit = closestOnSegment(pt[0], pt[1], wall.a[0], wall.a[1], wall.b[0], wall.b[1]);
        if (!best || hit.dist < best.dist) best = hit;
      }
    }
    if (best && best.dist < 0.32) {
      pt = [best.x, best.z];
      snapAt = pt;
    }
  }
  return { pt, snapAt };
}

function wallSegments(points, live) {
  const walls = [];
  for (let i = 0; i < points.length - 1; i++) walls.push({ a: points[i], b: points[i + 1] });
  if (live && points.length) walls.push({ a: points[points.length - 1], b: live });
  return walls;
}

function showWallPreview(live, snapAt) {
  const points = wallRun?.points || [];
  viewport.setBuildPreview({
    walls: wallSegments(points, live),
    height: levelHeight(),
    baseY: levelY(),
    ghost: true,
    snap: snapAt,
  });
  if (!wallLabel) {
    wallLabel = document.createElement("div");
    wallLabel.className = "wall-measure frost";
    document.querySelector(".app").appendChild(wallLabel);
  }
  if (live && points.length) {
    const a = points[points.length - 1];
    const len = dist(a, live);
    const mid = viewport.project((a[0] + live[0]) / 2, levelY() + levelHeight() + 0.15, (a[1] + live[1]) / 2);
    wallLabel.hidden = false;
    wallLabel.textContent = `${len.toFixed(2)} m`;
    wallLabel.style.left = `${Math.round(mid.x)}px`;
    wallLabel.style.top = `${Math.round(mid.y)}px`;
  } else if (wallLabel) wallLabel.hidden = true;
}

function beginWall(ev, ground) {
  viewport.setOrbitEnabled(false);
  const from = wallRun?.points?.length ? wallRun.points[wallRun.points.length - 1] : null;
  const { pt, snapAt } = wallSnap(ground, from);
  if (ev.detail >= 2 && wallRun?.points?.length >= 2) {
    finishWallRun(false);
    return;
  }
  if (!wallRun) {
    wallRun = { points: [pt], live: pt, roomMode: state.tool === "room-poly" };
    hintEl.textContent = wallRun.roomMode ? "Click the next corner. Click the first point to close the room." : "Move to aim the wall, then click to place the corner.";
  } else {
    commitWallPoint(pt, snapAt);
  }
  if (wallRun) showWallPreview(wallRun.live, snapAt);
}

function commitWallPoint(pt, snapAt) {
  if (!wallRun) return;
  const last = wallRun.points[wallRun.points.length - 1];
  if (dist(last, pt) < 0.2) return;
  wallRun.points.push(pt.slice());
  const start = wallRun.points[0];
  if (wallRun.points.length >= 3 && dist(pt, start) < 0.05) {
    finishWallRun(true);
    return;
  }
  if (snapAt && wallRun.points.length >= 2 && dist(snapAt, start) < 0.05) finishWallRun(true);
}

function pointOnRoom(room, pt) {
  for (const wall of roomWalls(room)) {
    const hit = closestOnSegment(pt[0], pt[1], wall.a[0], wall.a[1], wall.b[0], wall.b[1]);
    if (hit.dist < 0.08) return wall;
  }
  return null;
}

function mergeWallRunIntoRoom(points) {
  if (points.length < 3) return null;
  const start = points[0];
  const end = points[points.length - 1];
  for (const room of state.rooms) {
    if (room.open || (room.level || 0) !== state.level) continue;
    if (!pointOnRoom(room, start) || !pointOnRoom(room, end)) continue;
    const pts = roomPoints(room).map((p) => p.slice());
    const insertAt = (pt) => {
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        if (closestOnSegment(pt[0], pt[1], a[0], a[1], b[0], b[1]).dist < 0.08) return i;
      }
      return -1;
    };
    const i0 = insertAt(start);
    const i1 = insertAt(end);
    if (i0 < 0 || i1 < 0) continue;
    const chain = points.map((p) => p.slice());
    const forward = [];
    for (let i = (i0 + 1) % pts.length; i !== (i1 + 1) % pts.length; i = (i + 1) % pts.length) forward.push(pts[i]);
    const candidateA = [start, ...chain.slice(1, -1), end, ...forward];
    const candidateB = [end, ...chain.slice(1, -1).reverse(), start, ...pts.filter((p) => !forward.includes(p) && dist(p, start) > 0.05 && dist(p, end) > 0.05)];
    const area = (poly) => Math.abs(poly.reduce((s, p, i) => {
      const q = poly[(i + 1) % poly.length];
      return s + p[0] * q[1] - q[0] * p[1];
    }, 0) / 2);
    room.points = ensureCCW(area(candidateA) >= area(candidateB) ? candidateA : candidateB);
    room.kind = "poly";
    return room;
  }
  return null;
}

function closeDrawnWalls() {
  const open = state.rooms.filter((room) => room.open && (room.level || 0) === state.level && room.points?.length >= 2);
  if (open.length < 3) return;
  const key = (p) => `${p[0].toFixed(2)},${p[1].toFixed(2)}`;
  const segs = open.map((room) => ({ room, a: room.points[0], b: room.points[room.points.length - 1] }));
  const adj = new Map();
  for (const seg of segs) {
    for (const [from, to] of [[seg.a, seg.b], [seg.b, seg.a]]) {
      const id = key(from);
      if (!adj.has(id)) adj.set(id, []);
      adj.get(id).push({ seg, to });
    }
  }
  const newest = segs[segs.length - 1];
  const startKey = key(newest.a);
  const stack = [{ at: newest.b, path: [newest], keys: new Set([startKey, key(newest.b)]) }];
  while (stack.length) {
    const node = stack.pop();
    if (key(node.at) === startKey && node.path.length >= 3) {
      let cursor = newest.a;
      const ordered = [cursor];
      for (const seg of node.path) {
        cursor = key(seg.a) === key(cursor) ? seg.b : seg.a;
        ordered.push(cursor);
      }
      ordered.pop();
      const used = new Set(node.path.map((seg) => seg.room));
      const room = defaultRoomPoly(ordered, { level: state.level, baseY: levelY(), height: levelHeight() });
      room.floor = null;
      state.rooms = state.rooms.filter((entry) => !used.has(entry));
      state.rooms.push(room);
      state.selection = { kind: "room", id: room.id };
      statusEl.textContent = "Walls joined. Add a floor from the catalogue.";
      return;
    }
    for (const next of adj.get(key(node.at)) || []) {
      if (node.path.includes(next.seg)) continue;
      const nextKey = key(next.to);
      if (nextKey !== startKey && node.keys.has(nextKey)) continue;
      stack.push({ at: next.to, path: [...node.path, next.seg], keys: new Set([...node.keys, nextKey]) });
    }
  }
}

function finishWallRun(closed) {
  if (!wallRun || wallRun.points.length < 2) {
    wallRun = null;
    viewport.setBuildPreview(null);
    if (wallLabel) wallLabel.hidden = true;
    return;
  }
  pushHistory();
  const extra = { level: state.level, baseY: levelY(), height: levelHeight() };
  const merged = !closed && mergeWallRunIntoRoom(wallRun.points);
  const room = merged || (closed && wallRun.points.length >= 3
    ? defaultRoomPoly(wallRun.points, extra)
    : defaultWallRun(wallRun.points, extra));
  if (!merged) state.rooms.push(room);
  state.selection = { kind: "room", id: room.id };
  wallRun = null;
  viewport.setBuildPreview(null);
  if (wallLabel) wallLabel.hidden = true;
  setTool("select");
  refresh();
}

function onPointerMove(ev) {
  altDown = ev.altKey;
  if (state.tool === "select" && !drag) {
    const owner = viewport.hoverAt(ev);
    viewport.setHover(owner?.kind === "item" || owner?.kind === "room" ? owner.id : null);
  }
  if (state.tool === "poly" && wallDrag) {
    const ground = viewport.hitGround(ev);
    if (ground) {
      shiftDown = ev.shiftKey;
      const { pt, snapAt } = wallSnap(ground, wallDrag.start);
      wallDrag.live = pt;
      wallRun = { points: [wallDrag.start], live: pt };
      showWallPreview(pt, snapAt);
    }
    return;
  }
  if ((state.tool === "poly" || state.tool === "room-poly") && wallRun) {
    const ground = viewport.hitGround(ev);
    if (ground) {
      const from = wallRun.points[wallRun.points.length - 1];
      const { pt, snapAt } = wallSnap(ground, from);
      wallRun.live = pt;
      showWallPreview(pt, snapAt);
    }
  } else if (state.tool === "poly" || state.tool === "room-poly") {
    const ground = viewport.hitGround(ev);
    if (ground) {
      const { pt, snapAt } = wallSnap(ground, null);
      viewport.setBuildPreview({ walls: [], height: levelHeight(), baseY: levelY(), snap: snapAt || pt });
    }
  }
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
    const pts = [[drag.start[0], drag.start[1]], [b[0], drag.start[1]], [b[0], b[1]], [drag.start[0], b[1]]];
    viewport.setBuildPreview({
      walls: pts.map((p, i) => ({ a: p, b: pts[(i + 1) % 4] })),
      floor: pts,
      height: levelHeight(),
      baseY: levelY(),
      ghost: true,
    });
    const w = Math.abs(b[0] - drag.start[0]);
    const d = Math.abs(b[1] - drag.start[1]);
    if (!wallLabel) {
      wallLabel = document.createElement("div");
      wallLabel.className = "wall-measure frost";
      document.querySelector(".app").appendChild(wallLabel);
    }
    const mid = viewport.project((drag.start[0] + b[0]) / 2, levelY() + 0.2, (drag.start[1] + b[1]) / 2);
    wallLabel.hidden = false;
    wallLabel.textContent = `${w.toFixed(2)} × ${d.toFixed(2)} m`;
    wallLabel.style.left = `${Math.round(mid.x)}px`;
    wallLabel.style.top = `${Math.round(mid.y)}px`;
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
    const maxW = ["lsofa", "atriumsofa", "linensofa", "dining", "island", "kitchenrun", "tvwall", "mezzanine"].includes(drag.item.type) ? 6.4 : 4.8;
    if (modularSpec(drag.item.type)) {
      const base = itemFootprint({ ...drag.item, modules: 1 }).w || 1;
      drag.item.modules = Math.max(1, Math.min(4, Math.round((Math.abs(along) * 2) / Math.max(0.3, base))));
      statusEl.textContent = `${drag.item.modules} modules`;
    } else {
      drag.item.width = Math.round(clamp(Math.abs(along) * 2, 0.7, maxW) * 4) / 4;
      statusEl.textContent = `${drag.item.width.toFixed(2)} m`;
    }
    refresh();
  }
  if (drag.type === "deepen" && drag.item) {
    const dir = dirFromYaw((drag.item.yaw || 0) + 90);
    const along = (ground[0] - drag.item.x) * dir[0] + (ground[1] - drag.item.z) * dir[1];
    drag.item.depth = Math.round(clamp(Math.abs(along) * 2, 0.4, 3.2) * 4) / 4;
    statusEl.textContent = `${drag.item.depth.toFixed(2)} m`;
    refresh();
  }
  if (drag.type === "node") {
    const room = state.rooms.find((r) => r.id === drag.roomId);
    if (!room) return;
    const { pt } = wallSnap(ground, null);
    room.points[drag.index] = pt;
    room.kind = "poly";
    syncOpenings(room);
    refresh();
    return;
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
    syncOpenings(room);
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
  if (wallDrag && state.tool === "poly") {
    const ground = viewport.hitGround(ev);
    const end = ground ? wallSnap(ground, wallDrag.start).pt : wallDrag.live;
    const len = dist(wallDrag.start, end);
    wallDrag = null;
    wallRun = null;
    viewport.setBuildPreview(null);
    if (wallLabel) wallLabel.hidden = true;
    if (len >= 0.25) {
      pushHistory();
      const room = defaultWallRun([wallDragFrom, end], { level: state.level, baseY: levelY(), height: levelHeight() });
      state.rooms.push(room);
      state.selection = { kind: "room", id: room.id };
      closeDrawnWalls();
    }
    refresh();
    return;
  }
  if (wallClick && state.tool === "room-poly") {
    const moved = Math.hypot(ev.clientX - wallClick.x, ev.clientY - wallClick.y);
    if (moved < 6) beginWall(ev, wallClick.ground);
    wallClick = null;
  }
  if ((drag?.type === "room" || drag?.type === "platform") && ground) {
    let end = snapP(ground);
    if (drag.type === "room" && ev.shiftKey) {
      const side = Math.max(Math.abs(end[0] - drag.start[0]), Math.abs(end[1] - drag.start[1]));
      end = [drag.start[0] + Math.sign(end[0] - drag.start[0] || 1) * side, drag.start[1] + Math.sign(end[1] - drag.start[1] || 1) * side];
    }
    const rect = rectFromDrag(drag.start, end);
    const dragged = Math.hypot(end[0] - drag.start[0], end[1] - drag.start[1]);
    if (drag.type === "room" && dragged < 0.35) {
      state.tool = "room-poly";
      beginWall(ev, drag.start);
      drag = null;
      return;
    }
    if (rect.x1 - rect.x0 >= 1.2 && rect.z1 - rect.z0 >= 1.2) {
      pushHistory();
      if (drag.type === "room") {
        const room = defaultRoomRect(rect, { level: state.level, baseY: levelY(), height: levelHeight() });
        state.rooms.push(room);
        state.selection = { kind: "room", id: room.id };
        state.halfWalls = false;
      } else {
        state.platforms.push({
          id: `plat-${Math.random().toString(36).slice(2, 8)}`,
          ...rect,
          height: 0.18,
          sunken: drag.sunken,
          level: state.level,
          baseY: levelY(),
        });
        state.sunkenNext = false;
      }
      setTool("select");
    }
    viewport.setPreview(null);
    viewport.setBuildPreview(null);
    refresh();
  }
  if (drag?.type === "delete-wall" && ground && dist(drag.start, ground) > 0.4) {
    pushHistory();
    drag.room.removedWalls = [...new Set([...(drag.room.removedWalls || []), drag.wallIndex])];
    refresh();
  }
  drag = null;
  viewport.setOrbitEnabled(true);
}

function cycleWalls(dir) {
  const i = WALL_MODES.indexOf(state.wallMode);
  state.wallMode = WALL_MODES[(i + dir + WALL_MODES.length) % WALL_MODES.length];
  refresh();
}

function footprintCenterWorld(item) {
  const parts = partsToLocal({ ...item, yaw: 0, x: 0, z: 0 }, generateItem({ ...item, yaw: 0, x: 0, z: 0, livedIn: 0 }));
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const part of parts) {
    if (!part.p || !part.s) continue;
    x0 = Math.min(x0, part.p[0] - Math.abs(part.s[0]) / 2);
    x1 = Math.max(x1, part.p[0] + Math.abs(part.s[0]) / 2);
    z0 = Math.min(z0, part.p[2] - Math.abs(part.s[1]) / 2);
    z1 = Math.max(z1, part.p[2] + Math.abs(part.s[1]) / 2);
  }
  if (!Number.isFinite(x0)) return { x: item.x, z: item.z };
  const lx = (x0 + x1) / 2;
  const lz = (z0 + z1) / 2;
  const yaw = ((item.yaw || 0) * Math.PI) / 180;
  return {
    x: item.x + lx * Math.cos(yaw) + lz * Math.sin(yaw),
    z: item.z - lx * Math.sin(yaw) + lz * Math.cos(yaw),
  };
}

function rotateSelected(delta) {
  const item = selectedItem();
  if (!item) return;
  pushHistory();
  const before = footprintCenterWorld(item);
  item.yaw = ((item.yaw || 0) + delta + 360) % 360;
  const after = footprintCenterWorld(item);
  item.x += before.x - after.x;
  item.z += before.z - after.z;
  refresh();
}

const viewport = createViewport(canvas, {
  onCameraMove(xz) {
    cameraXZ = xz;
    queueRefresh();
  },
  onFrame() {
    positionOverlays();
  },
});

canvas.addEventListener("pointerdown", onPointerDown);
window.addEventListener("pointermove", onPointerMove);
window.addEventListener("pointerup", onPointerUp);

document.querySelectorAll(".tool[data-tool]").forEach((btn) => btn.addEventListener("click", () => setTool(btn.dataset.tool)));
document.querySelectorAll(".mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.mode = btn.dataset.mode;
    applyHousePart(state.mode === "buy" ? "house" : "build");
  });
});
document.querySelectorAll(".house-part").forEach((part) => {
  const pick = () => applyHousePart(part.dataset.part);
  part.addEventListener("click", pick);
  part.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      pick();
    }
  });
  part.addEventListener("mouseenter", () => {
    part.classList.add("is-hot");
    document.getElementById("house-label").textContent = HOUSE_LABELS[part.dataset.part] || part.dataset.part;
  });
  part.addEventListener("mouseleave", () => {
    part.classList.remove("is-hot");
    document.getElementById("house-label").textContent = HOUSE_LABELS[state.part] || "Choose a room";
  });
});
document.querySelectorAll(".shop-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.shop = btn.dataset.shop;
    state.sub = state.shop === "function" ? "seating" : "";
    state.part = state.shop === "function" ? "function" : "house";
    document.querySelectorAll(".shop-btn").forEach((b) => b.classList.toggle("active", b === btn));
    document.getElementById("house-label").textContent = state.shop === "function" ? "Shop by function" : "Choose a room";
    renderCatalogue();
  });
});
document.getElementById("house-back")?.addEventListener("click", () => applyHousePart("house"));
document.getElementById("catalogue-toggle")?.addEventListener("click", () => {
  const collapsed = document.documentElement.classList.toggle("catalogue-collapsed");
  const button = document.getElementById("catalogue-toggle");
  button.textContent = collapsed ? "Show catalogue" : "Hide catalogue";
  button.setAttribute("aria-expanded", collapsed ? "false" : "true");
  viewport.resize();
});

document.getElementById("catalogue-search").addEventListener("input", (ev) => {
  state.query = ev.target.value;
  renderCatalogue();
});
document.getElementById("filter-chip")?.addEventListener("click", () => document.getElementById("filter-dialog").showModal());
document.querySelectorAll(".ui-scale button").forEach((btn) => {
  btn.addEventListener("click", () => {
    const ui = btn.dataset.ui;
    document.documentElement.dataset.ui = ui;
    localStorage.setItem("roomwright-ui", ui);
    document.querySelectorAll(".ui-scale button").forEach((b) => b.classList.toggle("active", b === btn));
  });
});
document.documentElement.dataset.ui = localStorage.getItem("roomwright-ui") || "l";
document.querySelectorAll(".ui-scale button").forEach((b) => b.classList.toggle("active", b.dataset.ui === document.documentElement.dataset.ui));
document.getElementById("experimental-chip")?.addEventListener("click", () => {
  state.experimental = !state.experimental;
  document.getElementById("experimental-chip").classList.toggle("active", state.experimental);
  document.getElementById("experimental-chip").textContent = state.experimental ? "Experimental on" : "Experimental";
  renderCatalogue();
});
document.getElementById("filter-dialog").addEventListener("close", () => {
  const picked = document.querySelector('#filter-dialog input[name="filter"]:checked');
  state.cat = picked?.value || "all";
  const chip = document.getElementById("filter-chip");
  if (chip) chip.textContent = state.cat === "all" ? "Filter items" : `Filter: ${state.cat}`;
  renderCatalogue();
});
document.getElementById("float-card-close").addEventListener("click", () => {
  state.selection = null;
  viewport.clearFocus();
  refresh();
});
document.getElementById("btn-item-rot-l").addEventListener("click", () => rotateSelected(-45));
document.getElementById("btn-item-rot-r").addEventListener("click", () => rotateSelected(45));
document.getElementById("btn-item-move").addEventListener("click", () => setTool("select"));
document.getElementById("btn-delete").addEventListener("click", () => {
  if (state.selection) deleteSelection();
  else statusEl.textContent = "Select something to delete.";
});
document.getElementById("btn-undo").addEventListener("click", undo);
document.getElementById("btn-redo").addEventListener("click", redo);
document.getElementById("btn-walls").addEventListener("click", () => cycleWalls(1));
document.getElementById("horizon-fade").addEventListener("change", (ev) => {
  viewport.setHorizonFade(ev.target.checked);
});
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
document.getElementById("btn-cam-left").addEventListener("click", () => viewport.orbitBy(-18));
document.getElementById("btn-cam-right").addEventListener("click", () => viewport.orbitBy(18));
document.getElementById("btn-cam-in").addEventListener("click", () => viewport.zoomBy(0.86));
document.getElementById("btn-cam-out").addEventListener("click", () => viewport.zoomBy(1.16));
document.getElementById("btn-cam-reset").addEventListener("click", () => viewport.resetView());
document.getElementById("accent-color").addEventListener("input", (ev) => {
  document.documentElement.style.setProperty("--accent", ev.target.value);
  viewport.setAccent(accentNumber());
});
document.getElementById("btn-export").addEventListener("click", () => document.getElementById("export-dialog").showModal());
document.getElementById("btn-plant-cal")?.addEventListener("click", () => {
  const fd = new FormData(document.getElementById("export-form"));
  downloadWorld(plantCalibrationWorld([Number(fd.get("x") || 0), Number(fd.get("y") || 0), Number(fd.get("z") || 0)]), "plant-calibration.world");
});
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
    const parsed = parseWorld(await file.text());
    if (parsed.roomwright?.items) {
      state.rooms = parsed.roomwright.rooms || [];
      state.items = (parsed.roomwright.items || []).map((item) => ({ ...item, detail: normalizeDetail(item.detail) }));
      state.platforms = parsed.roomwright.platforms || [];
      state.levelHeights = parsed.roomwright.levelHeights || state.levelHeights;
      state.imported = [];
    } else {
      state.imported = parsed.objects;
    }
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
  } else if (ev.key === "Enter" && (state.tool === "poly" || state.tool === "room-poly")) {
    ev.preventDefault();
    finishWallRun(state.tool === "room-poly" && wallRun.points.length >= 3);
  } else if ((ev.key === "Delete" || ev.key === "Backspace") && state.tool === "poly" && wallRun) {
    ev.preventDefault();
    wallRun.points.pop();
    if (!wallRun.points.length) wallRun = null;
    showWallPreview(wallRun?.live || null, null);
  } else if (ev.key === "Delete" || ev.key === "Backspace") {
    ev.preventDefault();
    deleteSelection();
  } else if (ev.key.toLowerCase() === "r") {
    rotateSelected(ev.shiftKey ? 7 : altDown ? 15 : 45);
  } else if (ev.key === "," || ev.key === ".") {
    rotateSelected(ev.key === "." ? 45 : -45);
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
  else if (ev.key === "Escape" && (wallRun || wallDrag)) {
    wallDrag = null;
    wallRun = null;
    viewport.setBuildPreview(null);
    if (wallLabel) wallLabel.hidden = true;
  } else if (ev.key === "Escape") {
    setTool("select");
    state.selection = null;
    viewport.clearFocus();
    itemWidget.hidden = true;
    floatCard.hidden = true;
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
    state.selection = null;
    state.wallMode = "cutaway";
    viewport.setView([-5.2, 6.4, -6.2], [0.1, 0.5, 0.1]);
    refresh();
  },
  setWalls(mode) {
    state.wallMode = mode;
    refresh();
  },
  setView(pos, target) {
    viewport.setView(pos, target);
  },
  project(x, y, z) {
    return viewport.project(x, y, z);
  },
  checkGaps() {
    return runDevCheck();
  },
};

const STORE = "roomwright-v03";
function saveProject() {
  try {
    localStorage.setItem(STORE, JSON.stringify({
      rooms: state.rooms,
      items: state.items,
      platforms: state.platforms,
      levelHeights: state.levelHeights,
      lastDetail: state.lastDetail,
    }));
  } catch { /* private mode */ }
}
function loadProject() {
  try {
    const raw = localStorage.getItem(STORE);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (data.rooms) state.rooms = data.rooms;
    if (data.items) state.items = data.items;
    if (data.platforms) state.platforms = data.platforms;
    if (data.levelHeights) state.levelHeights = data.levelHeights;
    if (data.lastDetail) state.lastDetail = normalizeDetail(data.lastDetail);
    for (const item of state.items || []) item.detail = normalizeDetail(item.detail);
  } catch { /* ignore bad cache */ }
}

async function runDevCheck() {
  const { checkPiece, summarize } = await import("./check_gaps.js");
  const { defaultItem, generateItem } = await import("./generate.js");
  const types = ["coffee", "lsofa", "atriumsofa", "dining", "island", "tvwall", "bed", "mezzanine", "stair", "cove", "featurewall", "partition", "firewall"];
  const fails = [];
  for (const type of types) {
    for (const lived of [0, 5]) {
      const item = { ...defaultItem(type, 0, 0), livedIn: lived, seed: 7 };
      const sum = summarize(checkPiece(generateItem(item)));
      if (!sum.ok) fails.push(`${type} L${lived} f${sum.floaters} t${sum.thin} n${sum.near}`);
    }
  }
  statusEl.textContent = fails.length ? `Gap check: ${fails.join("; ")}` : "Gap check: all sampled items pass";
  return fails;
}

applyHousePart("house");
setTool("select");
loadProject();
refresh();
if (window.lucide) window.lucide.createIcons();
if (new URLSearchParams(location.search).get("demo") === "living") window.__rw.loadLiving();
if (new URLSearchParams(location.search).get("dev") === "1") runDevCheck();
