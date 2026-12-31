"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useEditorViewActions, useRoomEditor, useViewSettings } from "@/components/room-organizer/contexts";
import { buildCatalogue, ROOM_TABS, FUNCTION_TABS } from "@/js/catalogue.js";
import { defaultItem, generateItem, itemFootprint } from "@/js/generate.js";
import { modularSpec } from "@/js/modular.js";
import { nextStylingSeed, partsToLocal, resolvePlacement } from "@/js/placement.js";
import { downloadRoomwrightWorld, exportRoomwrightWorld, importRoomwrightWorld } from "./export-world";
import { buildFeatureGroup, buildItemGroup, buildPlatformGroup, disposeGroup } from "./meshes";
import { polishScene, setPolishContext } from "./polish";
import { clipWallOutsideRect, curveClearOfWalls, curveWalls, distanceToSegment, roomAt, roomEdges, type Rect } from "./rooms";
import {
  addRwFeature,
  addRwItem,
  addRwPlatform,
  getRwState,
  removeRwItem,
  replaceRwItems,
  setRwState,
  subscribeRw,
  updateRwItem,
  updateRwPlatform,
  type RwItem,
} from "./store";
import { thumbnailFor } from "./thumbs";
import { rwTools } from "./tool-flags";
import type { MutableRefObject } from "react";
import type * as THREE from "three";
import "./roomwright.css";

type Tool = "select" | "wall" | "room" | "platform" | "paint" | "curve" | "mezzanine" | "roof" | "stairs";

type CatalogueEntry = {
  type: string;
  name: string;
  rooms?: string[];
  fn?: string;
  sub?: string;
  build?: boolean;
};

const CATALOGUE = buildCatalogue() as CatalogueEntry[];
const ROOMS = [
  { id: "bedroom", label: "Bedroom" },
  { id: "bathroom", label: "Bathroom" },
  { id: "living", label: "Living" },
  { id: "kitchen", label: "Kitchen" },
  { id: "dining", label: "Dining" },
  { id: "outdoor", label: "Garden" },
  { id: "office", label: "Office" },
  { id: "build", label: "Build" },
] as const;

const PAINTS = ["#e7d3c4", "#c46a4a", "#efe6d6", "#6d4c3d", "#8aa084", "#7f96a8"];

export type RoomwrightChromeProps = {
  canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  sceneRef: MutableRefObject<THREE.Scene | null>;
  cameraRef: MutableRefObject<THREE.PerspectiveCamera | null>;
  controlsRef: MutableRefObject<{ target: THREE.Vector3; update: () => void; enabled: boolean } | null>;
  worldPositionFromClient: (clientX: number, clientY: number) => { x: number; z: number } | null;
  armStamp: (spec: { shape: "rectangle"; width: number; depth: number }) => void;
  cancelStamp: () => void;
  invalidate: () => void;
  requestShadowUpdate: () => void;
};

function useRw() {
  return useSyncExternalStore(subscribeRw, getRwState, getRwState);
}

function footprint(item: RwItem) {
  return itemFootprint(item) as { w: number; d: number };
}

function placeSpot(type: string, x: number, z: number, items: RwItem[], level: number) {
  const hosts = items
    .filter((item) => item.level === level && /table|counter|island|desk|shelf|nightstand|sideboard|coffee|marble/.test(item.type))
    .map((item) => ({
      ...item,
      localParts: partsToLocal(item, (generateItem({ ...item, livedIn: item.livedIn ?? 0 }) || []) as never[]),
    }));
  const probe = { ...(defaultItem(type, x, z) as RwItem), level, livedIn: 0, detail: "high" as const };
  const probeParts = (generateItem(probe) || []) as { p?: number[]; s?: number[] }[];
  const others = items
    .filter((item) => item.level === level && !item.type.includes("rug"))
    .map((item) => (generateItem(item) || []) as { p?: number[]; s?: number[] }[]);
  const resolved = resolvePlacement(hosts, { probeParts, parts: type.includes("rug") ? [] : others }, type, x, z) as { ok: boolean; x: number; z: number; y: number };
  return { ...probe, x: resolved.x, z: resolved.z, ...(resolved.y ? { baseY: resolved.y } : {}), ok: resolved.ok };
}

function rotateInPlace(item: RwItem, delta: number): RwItem {
  return { ...item, yaw: ((item.yaw || 0) + delta + 360) % 360 };
}

export function RoomwrightChrome(props: RoomwrightChromeProps): JSX.Element {
  const { layout, activeFloorIndex, actions, history } = useRoomEditor();
  const view = useViewSettings("wallDisplay", "walkthroughMode", "snapToGrid", "drawWallMode");
  const { setView, toggle } = useEditorViewActions();
  const rw = useRw();
  const [tool, setTool] = useState<Tool>("select");
  const [room, setRoom] = useState<(typeof ROOMS)[number]["id"]>("living");
  const [shop, setShop] = useState<"room" | "function">("room");
  const [query, setQuery] = useState("");
  const [sub, setSub] = useState<string | null>("seating");
  const [barOpen, setBarOpen] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const [held, setHeld] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ x: number; z: number; ok: boolean } | null>(null);
  const [about, setAbout] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [buildOpen, setBuildOpen] = useState(false);
  const [hover, setHover] = useState<string | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [roomDrag, setRoomDrag] = useState<{ x0: number; z0: number; x1: number; z1: number } | null>(null);
  const [grid, setGrid] = useState(0.25);
  const [curve, setCurve] = useState<{ a?: { x: number; z: number }; b?: { x: number; z: number } }>({});
  const [measure, setMeasure] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const [outline, setOutline] = useState<{ x: number; y: number }[] | null>(null);
  const [edgePick, setEdgePick] = useState<"north" | "south" | "east" | "west" | null>(null);
  const [pickedRoom, setPickedRoom] = useState<Rect | null>(null);
  const drag = useRef<{ start: { x: number; z: number }; moved: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const selected = rw.items.find((item) => item.id === rw.selectedId) ?? null;

  const tabs = shop === "room" ? ROOM_TABS[room] ?? [] : FUNCTION_TABS;
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CATALOGUE.filter((entry) => {
      if (q) return entry.name.toLowerCase().includes(q) || entry.type.toLowerCase().includes(q);
      if (shop === "room") {
        if (!(entry.rooms ?? []).includes(room)) return false;
      } else if (entry.fn !== sub && sub) {
        return entry.fn === sub;
      } else if (shop === "function" && sub) {
        return entry.fn === sub;
      }
      if (sub && shop === "room") return entry.sub === sub;
      if (shop === "function" && !sub) return true;
      return true;
    }).slice(0, 80);
  }, [query, room, shop, sub]);

  useEffect(() => {
    document.body.classList.add("rw-shell");
    setView((current) => ({ ...current, showOutdoor: false, showWiFiSignals: false, showCameraVision: false, showNpcs: false, weather: "clear" }));
    return () => document.body.classList.remove("rw-shell");
    // Run once: setView identity is stable, and re-running would fight the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    rwTools.dragWall = tool === "wall";
    rwTools.curve = tool === "curve";
    if (tool === "wall" || tool === "curve") setView((current) => ({ ...current, drawWallMode: true }));
    else {
      setView((current) => ({ ...current, drawWallMode: false }));
      props.cancelStamp();
    }
    const controls = props.controlsRef.current;
    if (controls) controls.enabled = tool !== "room" && tool !== "wall" && tool !== "curve" && tool !== "platform" && tool !== "mezzanine";
    // props callbacks are stable enough; including props retriggers the stamp forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tool, setView]);

  useEffect(() => {
    const scene = props.sceneRef.current;
    if (!scene) return;
    const existing = scene.getObjectByName("rw-furniture");
    if (existing) {
      scene.remove(existing);
      disposeGroup(existing);
    }
    void import("three").then((THREE) => {
      if (props.sceneRef.current !== scene) return;
      const group = new THREE.Group();
      group.name = "rw-furniture";
      for (const item of rw.items) {
        if (item.level !== activeFloorIndex) continue;
        group.add(buildItemGroup({ ...item, baseY: (item.baseY ?? 0) + rw.foundation }));
      }
      for (const platform of rw.platforms) {
        if (platform.level !== activeFloorIndex) continue;
        group.add(buildPlatformGroup(platform));
      }
      for (const feature of rw.features) {
        if (feature.level !== activeFloorIndex) continue;
        group.add(buildFeatureGroup(feature));
      }
      scene.add(group);
      setPolishContext({
        walls: layout.floors[activeFloorIndex]?.interiorWalls ?? [],
        lotW: layout.width,
        lotD: layout.height,
        wallDisplay: view.wallDisplay,
        floorColor: layout.floors[activeFloorIndex]?.floorColor ?? "#c9a27c",
      });
      polishScene(scene);
      props.requestShadowUpdate();
    });
  }, [rw.items, rw.platforms, rw.features, rw.foundation, activeFloorIndex, props, layout, view.wallDisplay]);

  useEffect(() => {
    const look = (px: number, py: number, pz: number, tx: number, ty: number, tz: number) => {
      const camera = props.cameraRef.current;
      const controls = props.controlsRef.current;
      if (!camera || !controls) return;
      camera.position.set(px, py, pz);
      controls.target.set(tx, ty, tz);
      controls.update();
      props.invalidate();
    };
    (window as unknown as { __rwLook?: typeof look; __rwScene?: () => unknown }).__rwLook = look;
    (window as unknown as { __rwScene?: () => unknown }).__rwScene = () => props.sceneRef.current;
    return () => {
      delete (window as unknown as { __rwLook?: typeof look }).__rwLook;
    };
  }, [props]);

  useEffect(() => {
    if (!roomDrag) {
      setOutline(null);
      return;
    }
    const camera = props.cameraRef.current;
    const canvas = props.canvasRef.current;
    if (!camera || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const corners = [
      [roomDrag.x0, roomDrag.z0],
      [roomDrag.x1, roomDrag.z0],
      [roomDrag.x1, roomDrag.z1],
      [roomDrag.x0, roomDrag.z1],
    ] as const;
    setOutline(corners.map(([x, z]) => {
      const point = camera.position.clone().set(x, 0.04, z).project(camera);
      return {
        x: rect.left + (point.x * 0.5 + 0.5) * rect.width,
        y: rect.top + (-point.y * 0.5 + 0.5) * rect.height,
      };
    }));
  }, [roomDrag, props]);

  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const scene = props.sceneRef.current;
      if (scene) {
        setPolishContext({
          walls: layout.floors[activeFloorIndex]?.interiorWalls ?? [],
          lotW: layout.width,
          lotD: layout.height,
          wallDisplay: view.wallDisplay,
          floorColor: layout.floors[activeFloorIndex]?.floorColor ?? "#c9a27c",
        });
        polishScene(scene);
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [props, layout, activeFloorIndex, view.wallDisplay]);

  useEffect(() => {
    if (!barOpen) return;
    let cancelled = false;
    const queue = visible.map((entry) => entry.type).filter((type) => !thumbs[type]);
    const step = () => {
      if (cancelled) return;
      const type = queue.shift();
      if (!type) return;
      try {
        const url = thumbnailFor(type);
        setThumbs((current) => ({ ...current, [type]: url }));
      } catch {
        setThumbs((current) => ({ ...current, [type]: "" }));
      }
      window.setTimeout(step, 0);
    };
    step();
    return () => {
      cancelled = true;
    };
  }, [barOpen, visible, thumbs]);

  useEffect(() => {
    const canvas = props.canvasRef.current;
    if (!canvas) return;

    const snap = (value: number) => Math.round(value / grid) * grid;

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const hit = props.worldPositionFromClient(event.clientX, event.clientY);
      if (!hit) return;
      setAnchor({ x: event.clientX, y: event.clientY });
      if (tool === "wall" || tool === "room" || tool === "curve") {
        event.stopPropagation();
        drag.current = { start: { x: snap(hit.x), z: snap(hit.z) }, moved: false };
        canvas.setPointerCapture(event.pointerId);
      }
    };

    const onMove = (event: PointerEvent) => {
      const hit = props.worldPositionFromClient(event.clientX, event.clientY);
      if (!hit) return;
      if (tool === "curve" && curve.a && curve.b) {
        setMeasure("Drag to set the curve");
      }
      if ((tool === "wall" || tool === "room") && drag.current) {
        drag.current.moved = true;
        if (tool === "room") {
          const w = Math.abs(hit.x - drag.current.start.x);
          const d = Math.abs(hit.z - drag.current.start.z);
          setRoomDrag({ x0: drag.current.start.x, z0: drag.current.start.z, x1: snap(hit.x), z1: snap(hit.z) });
          setMeasure(`${w.toFixed(1)} × ${d.toFixed(1)} m`);
        } else {
          const len = Math.hypot(hit.x - drag.current.start.x, hit.z - drag.current.start.z);
          setMeasure(`${len.toFixed(2)} m`);
        }
      }
      if (held) {
        const spot = placeSpot(held, snap(hit.x), snap(hit.z), rw.items, activeFloorIndex);
        setGhost({ x: spot.x, z: spot.z, ok: spot.ok });
        const fp = footprint(spot);
        const camera = props.cameraRef.current;
        const rect = canvas.getBoundingClientRect();
        if (camera) {
          const yaw = ((spot.yaw || 0) * Math.PI) / 180;
          const corners = [[-fp.w / 2, -fp.d / 2], [fp.w / 2, -fp.d / 2], [fp.w / 2, fp.d / 2], [-fp.w / 2, fp.d / 2]] as const;
          setOutline(corners.map(([lx, lz]) => {
            const wx = spot.x + lx * Math.cos(yaw) + lz * Math.sin(yaw);
            const wz = spot.z - lx * Math.sin(yaw) + lz * Math.cos(yaw);
            const point = camera.position.clone().set(wx, (spot.baseY || 0) + 0.04, wz).project(camera);
            return { x: rect.left + (point.x * 0.5 + 0.5) * rect.width, y: rect.top + (-point.y * 0.5 + 0.5) * rect.height };
          }));
        }
      }
    };

    const onUp = (event: PointerEvent) => {
      const hit = props.worldPositionFromClient(event.clientX, event.clientY);
      if (tool === "room" && drag.current && hit) {
        const start = drag.current.start;
        const end = { x: snap(hit.x), z: snap(hit.z) };
        drag.current = null;
        setMeasure(null);
        setRoomDrag(null);
        commitRoom(start, end, layout.floors[activeFloorIndex]?.interiorWalls ?? [], actions);
        setOutline(null);
        return;
      }
      if (tool === "wall" && drag.current && hit) {
        const start = drag.current.start;
        const end = { x: snap(hit.x), z: snap(hit.z) };
        const len = Math.hypot(end.x - start.x, end.z - start.z);
        drag.current = null;
        setMeasure(null);
        if (len >= 0.25) {
          actions.addInteriorWall({
            id: `wall-${Date.now().toString(36)}`,
            x1: start.x,
            z1: start.z,
            x2: end.x,
            z2: end.z,
          });
        }
        return;
      }
      if (!hit) return;
      const x = snap(hit.x);
      const z = snap(hit.z);
      if (tool === "curve") {
        if (!curve.a) setCurve({ a: { x, z } });
        else if (!curve.b) setCurve({ a: curve.a, b: { x, z } });
        else {
          const stamp = Date.now().toString(36);
          const existing = layout.floors[activeFloorIndex]?.interiorWalls ?? [];
          const drawn = curveWalls(curve.a, curve.b, { x, z }, stamp);
          const platform = rw.platforms.find((entry) => entry.id === rw.selectedId);
          if (platform) {
            const dx = curve.b.x - curve.a.x;
            const dz = curve.b.z - curve.a.z;
            const span = Math.hypot(dx, dz) || 1;
            const bulge = (x - (curve.a.x + curve.b.x) / 2) * (-dz / span) + (z - (curve.a.z + curve.b.z) / 2) * (dx / span);
            updateRwPlatform(platform.id, { curve: { ax: curve.a.x, az: curve.a.z, bx: curve.b.x, bz: curve.b.z, bulge, segments: 36 } });
          } else if (curveClearOfWalls(drawn, existing).length === drawn.length) {
            for (const chord of drawn) actions.addInteriorWall(chord);
          } else {
            setMeasure("Curve meets another wall");
          }
          setCurve({});
          if (!platform) setMeasure(null);
        }
        return;
      }
      if (tool === "platform" || tool === "mezzanine") {
        addRwPlatform({
          id: `plat-${Date.now().toString(36)}`,
          x,
          z,
          w: 2.2,
          d: 1.8,
          height: tool === "mezzanine" ? 2.4 : 0.42,
          level: activeFloorIndex,
          led: true,
          steps: tool === "platform",
          mezzanine: tool === "mezzanine",
        });
        return;
      }
      if (tool === "stairs") {
        actions.addItems([{
          id: `stairs-${Date.now().toString(36)}`,
          type: "stairs",
          name: "Stairs",
          width: 1,
          depth: 2.6,
          height: 3,
          color: "#c4a484",
          icon: "",
          position: { x, z },
          rotation: 0,
        }]);
        return;
      }
      if (tool === "paint") {
        actions.setFloorColor(PAINTS[Math.floor(Math.random() * PAINTS.length)] ?? "#efe6d6");
        return;
      }
      if (held) {
        const spot = placeSpot(held, x, z, rw.items, activeFloorIndex);
        if (spot.ok) addRwItem(spot);
        setGhost(null);
        setOutline(null);
        return;
      }
      if (tool === "select") {
        const wall = (layout.floors[activeFloorIndex]?.interiorWalls ?? []).find((entry) => distanceToSegment(x, z, entry) < 0.28);
        if (wall) {
          setRwState({ selectedWallId: wall.id, selectedId: null });
          setPickedRoom(null);
          setRoomDrag(null);
          return;
        }
        const platform = rw.platforms.find((entry) => Math.abs(entry.x - x) < entry.w / 2 + 0.2 && Math.abs(entry.z - z) < entry.d / 2 + 0.55);
        if (platform) {
          const edge = nearestPlatformEdge(platform, x, z);
          setRwState({ selectedId: platform.id, selectedWallId: null });
          setEdgePick(edge);
          return;
        }
      }
      if (tool === "select") {
        const roomHit = roomAt(layout.floors[activeFloorIndex]?.interiorWalls ?? [], x, z);
        const hitItem = [...rw.items].reverse().find((item) => {
          if (item.level !== activeFloorIndex) return false;
          const fp = footprint(item);
          return Math.abs(item.x - x) <= fp.w / 2 + 0.15 && Math.abs(item.z - z) <= fp.d / 2 + 0.15;
        });
        setRwState({ selectedId: hitItem?.id ?? null, selectedWallId: null });
        setPickedRoom(hitItem ? null : roomHit);
        if (roomHit && !hitItem) {
          setRoomDrag(roomHit);
        } else if (!roomDrag) {
          setRoomDrag(null);
        }
      }
    };

    const onDragOver = (event: DragEvent) => {
      if (!held) return;
      event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      event.preventDefault();
      const hit = props.worldPositionFromClient(event.clientX, event.clientY);
      if (!hit || !held) return;
      const x = snap(hit.x);
      const z = snap(hit.z);
      const spot = placeSpot(held, x, z, rw.items, activeFloorIndex);
      if (spot.ok) addRwItem(spot);
      setHeld(null);
      setOutline(null);
    };
    canvas.addEventListener("pointerdown", onDown, true);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("dragover", onDragOver);
    canvas.addEventListener("drop", onDrop);
    return () => {
      canvas.removeEventListener("pointerdown", onDown, true);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("dragover", onDragOver);
      canvas.removeEventListener("drop", onDrop);
    };
  }, [tool, held, grid, curve, rw.items, rw.platforms, rw.selectedId, roomDrag, layout.floors, activeFloorIndex, actions, props]);

  const cycleWalls = () => {
    const order = ["up", "cutaway", "down"] as const;
    const next = order[(order.indexOf(view.wallDisplay) + 1) % order.length] ?? "cutaway";
    setView((current) => ({ ...current, wallDisplay: next }));
  };

  return (
    <div className="rw-chrome">
      <aside className="rw-lot">
        <strong>Roomwright</strong>
        <span>{layout.name}</span>
        <dl>
          <div><dt>Lot</dt><dd>{layout.width.toFixed(1)} × {layout.height.toFixed(1)} m</dd></div>
          <div><dt>Objects</dt><dd>{rw.items.length + (layout.floors[activeFloorIndex]?.items.length ?? 0)}</dd></div>
          <div><dt>Level</dt><dd>{activeFloorIndex + 1}</dd></div>
        </dl>
        <div className="rw-lot-actions">
          <button type="button" onClick={() => fileRef.current?.click()}>Import</button>
          <button
            type="button"
            className="rw-primary"
            onClick={() => downloadRoomwrightWorld(exportRoomwrightWorld(layout, rw.items, rw.platforms, rw.foundation))}
          >
            Export .world
          </button>
        </div>
        <button type="button" className="rw-link" onClick={() => setAbout(true)}>About</button>
        <input
          ref={fileRef}
          type="file"
          accept=".world,application/json"
          hidden
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const imported = importRoomwrightWorld(await file.text());
            if (imported) {
              replaceRwItems(imported.items);
              setRwState({ foundation: imported.foundation });
            }
            event.target.value = "";
          }}
        />
      </aside>

      <div className="rw-pill" role="toolbar" aria-label="Build tools">
        {([
          ["wall", "Walls"],
          ["room", "Room"],
          ["platform", "Platform"],
          ["paint", "Paint"],
          ["select", "Furnish"],
        ] as [Tool, string][]).map(([id, label]) => (
          <button key={id} type="button" className={tool === id ? "active" : ""} onClick={() => { setTool(id); setBuildOpen(false); }}>
            <i aria-hidden="true">{id === "wall" ? "▭" : id === "room" ? "▢" : id === "platform" ? "▤" : id === "paint" ? "◐" : "◇"}</i>
            {label}
          </button>
        ))}
        <button type="button" className={buildOpen ? "active" : ""} onClick={() => setBuildOpen((open) => !open)}>Build</button>
        <button type="button" className="rw-icon" aria-label="Undo" onClick={() => history.undo()} disabled={!history.canUndo}>↶</button>
        <button type="button" className="rw-icon" aria-label="Redo" onClick={() => history.redo()} disabled={!history.canRedo}>↷</button>
        <span className="rw-stepper">
          <button type="button" aria-label="Level down" onClick={() => actions.setActiveFloorIndex(Math.max(0, activeFloorIndex - 1))}>−</button>
          <b>{activeFloorIndex + 1}</b>
          <button type="button" aria-label="Level up" onClick={() => {
            if (activeFloorIndex + 1 >= layout.floors.length) actions.addFloor();
            actions.setActiveFloorIndex(activeFloorIndex + 1);
          }}>+</button>
        </span>
        <button type="button" className={viewOpen ? "active" : ""} onClick={() => setViewOpen((open) => !open)}>View</button>
      </div>
      {buildOpen && (
        <div className="rw-pop rw-build-pop">
          <button type="button" onClick={() => { setTool("curve"); setBuildOpen(false); }}>Curve</button>
          <button type="button" onClick={() => { setTool("mezzanine"); setBuildOpen(false); }}>Mezzanine</button>
          <button type="button" onClick={() => { setTool("stairs"); setBuildOpen(false); }}>Stairs</button>
          <button type="button" onClick={() => { actions.setRoofStyle("gable"); setBuildOpen(false); }}>Gable roof</button>
          <button type="button" onClick={() => { actions.setRoofStyle("hipped"); setBuildOpen(false); }}>Hip roof</button>
          <button type="button" onClick={() => { actions.setRoofStyle("flat"); setBuildOpen(false); }}>Flat roof</button>
          <button type="button" onClick={() => { actions.setRoofStyle("none"); setBuildOpen(false); }}>No roof</button>
        </div>
      )}
      {viewOpen && (
        <div className="rw-pop rw-view-pop">
          <button type="button" onClick={() => { const next = grid === 0.25 ? 0.5 : grid === 0.5 ? 1 : 0.25; setGrid(next); }}>Grid {grid} m</button>
          <button type="button" onClick={cycleWalls}>Walls {view.wallDisplay}</button>
          <button type="button" onClick={() => toggle("walkthroughMode")}>{view.walkthroughMode ? "Leave walk" : "Walk"}</button>
          <button type="button" onClick={() => setRwState({ foundation: rw.foundation > 0 ? 0 : 0.3 })}>Foundation {rw.foundation ? "on" : "off"}</button>
        </div>
      )}
      {(roomDrag || pickedRoom) && (
        <div className="rw-room-size">
          {Math.abs((roomDrag ?? pickedRoom)!.x1 - (roomDrag ?? pickedRoom)!.x0).toFixed(1)} × {Math.abs((roomDrag ?? pickedRoom)!.z1 - (roomDrag ?? pickedRoom)!.z0).toFixed(1)} m
        </div>
      )}
      {outline && outline.length === 4 && (
        <svg className={`rw-outline ${ghost && !ghost.ok ? "bad" : ""}`} aria-hidden="true">
          <polygon points={outline.map((point) => `${point.x},${point.y}`).join(" ")} />
          {outline.map((point, index) => <circle key={index} cx={point.x} cy={point.y} r="7" />)}
        </svg>
      )}

      {measure && <div className="rw-measure">{measure}</div>}
      {ghost && <div className={`rw-ghost ${ghost.ok ? "ok" : "bad"}`}>{ghost.ok ? "Place" : "Blocked"}</div>}

      {selected && (
        <div className="rw-mini" style={anchor ? { left: anchor.x, top: Math.max(72, anchor.y - 54), bottom: "auto", transform: "translate(-50%, -100%)" } : undefined}>
          <button type="button" onClick={() => updateRwItem(selected.id, rotateInPlace(selected, 90))}>Rotate</button>
          <button type="button" onClick={() => updateRwItem(selected.id, { x: selected.x + 0.25 })}>Move</button>
          <button type="button" onClick={() => addRwItem({ ...selected, id: `${selected.type}-${Date.now().toString(36)}`, x: selected.x + 0.4 })}>Duplicate</button>
          <button type="button" onClick={() => removeRwItem(selected.id)}>Delete</button>
          <button type="button" onClick={() => updateRwItem(selected.id, { baseY: (selected.baseY ?? 0) + 0.1 })}>Raise</button>
          <button type="button" onClick={() => updateRwItem(selected.id, { baseY: Math.max(0, (selected.baseY ?? 0) - 0.1) })}>Lower</button>
          {modularSpec(selected.type) && (
            <button type="button" onClick={() => updateRwItem(selected.id, { modules: Math.min(4, (selected.modules ?? 1) + 1) })}>Module</button>
          )}
          {/island|counter|table/.test(selected.type) && (
            <>
              <button type="button" onClick={() => addRwFeature({ id: `feat-${Date.now()}`, kind: "utensils", x: selected.x, y: 0.9, z: selected.z, yaw: selected.yaw, level: selected.level })}>Utensils</button>
              <button type="button" onClick={() => addRwFeature({ id: `feat-${Date.now()}`, kind: "coffee", x: selected.x + 0.3, y: 0.9, z: selected.z, yaw: selected.yaw, level: selected.level })}>Coffee</button>
            </>
          )}
        </div>
      )}
      {pickedRoom && (
        <div className="rw-mini" style={anchor ? { left: anchor.x, top: Math.max(72, anchor.y - 54), bottom: "auto", transform: "translate(-50%, -100%)" } : undefined}>
          <button type="button" onClick={() => resizeRoom(pickedRoom, 0.25, layout, activeFloorIndex, actions, setPickedRoom)}>Push</button>
          <button type="button" onClick={() => resizeRoom(pickedRoom, -0.25, layout, activeFloorIndex, actions, setPickedRoom)}>Pull</button>
        </div>
      )}
      {rw.selectedWallId && (
        <div className="rw-mini" style={anchor ? { left: anchor.x, top: Math.max(72, anchor.y - 54), bottom: "auto", transform: "translate(-50%, -100%)" } : undefined}>
          <button type="button" onClick={() => nudgeWall(rw.selectedWallId, 0.25, layout, activeFloorIndex, actions)}>Push</button>
          <button type="button" onClick={() => nudgeWall(rw.selectedWallId, -0.25, layout, activeFloorIndex, actions)}>Pull</button>
          <button type="button" onClick={() => addWallFeature(rw.selectedWallId, "cove", layout, activeFloorIndex)}>Light bar</button>
          <button type="button" onClick={() => addWallFeature(rw.selectedWallId, "spice", layout, activeFloorIndex)}>Spice rack</button>
          <button type="button" onClick={() => addWallFeature(rw.selectedWallId, "shelf", layout, activeFloorIndex)}>Shelves</button>
          <button type="button" onClick={() => rw.selectedWallId && actions.removeInteriorWall(rw.selectedWallId)}>Delete</button>
        </div>
      )}
      {rw.platforms.some((platform) => platform.id === rw.selectedId) && (
        <div className="rw-mini" style={anchor ? { left: anchor.x, top: Math.max(72, anchor.y - 54), bottom: "auto", transform: "translate(-50%, -100%)" } : undefined}>
          <button type="button" onClick={() => rw.selectedId && updateRwPlatform(rw.selectedId, { height: Math.min(1.2, (rw.platforms.find((platform) => platform.id === rw.selectedId)?.height ?? 0.42) + 0.14) })}>Higher</button>
          <button type="button" onClick={() => rw.selectedId && updateRwPlatform(rw.selectedId, { led: !(rw.platforms.find((platform) => platform.id === rw.selectedId)?.led) })}>LED</button>
          {(["glass", "metal", "timber", "halfwall"] as const).map((style) => (
            <button
              key={style}
              type="button"
              onClick={() => {
                const platform = rw.platforms.find((entry) => entry.id === rw.selectedId);
                if (!platform || !rw.selectedId) return;
                if (edgePick) updateRwPlatform(rw.selectedId, { railings: { ...platform.railings, [edgePick]: style } });
                else updateRwPlatform(rw.selectedId, { railing: style });
              }}
            >
              {style === "halfwall" ? "half wall" : style}
            </button>
          ))}
        </div>
      )}

      <aside className={`rw-props ${propsOpen ? "" : "collapsed"}`}>
        <button type="button" className="rw-link" onClick={() => setPropsOpen((open) => !open)}>
          {propsOpen ? "Hide" : "Properties"}
        </button>
        {propsOpen && selected && (
          <>
            <strong>{selected.type}</strong>
            <label>
              Detail
              <input
                type="range"
                min={0}
                max={1}
                step={1}
                value={selected.detail === "low" ? 0 : 1}
                onChange={(event) => updateRwItem(selected.id, { detail: event.target.value === "0" ? "low" : "high" })}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                const detail = selected.detail === "low" ? "low" : "high";
                setRwState({ items: rw.items.map((item) => ({ ...item, detail })) });
              }}
            >
              Set all
            </button>
            <label>
              Lived-in {selected.livedIn}
              <input
                type="range"
                min={0}
                max={5}
                step={1}
                value={selected.livedIn}
                onChange={(event) => updateRwItem(selected.id, { livedIn: Number(event.target.value) })}
              />
            </label>
            <button
              type="button"
              onClick={() => updateRwItem(selected.id, { seed: nextStylingSeed(selected, [], Math.max(1, selected.livedIn)) as number })}
            >
              Reroll styling
            </button>
            {modularSpec(selected.type) && (
              <label>
                Modules {selected.modules ?? 1}
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={1}
                  value={selected.modules ?? 1}
                  onChange={(event) => updateRwItem(selected.id, { modules: Number(event.target.value) })}
                />
              </label>
            )}
          </>
        )}
        {propsOpen && !selected && <p>Select a piece to edit detail, lived-in styling, and modules.</p>}
      </aside>

      <section className={`rw-bar ${barOpen ? "" : "slim"}`}>
        <button type="button" className="rw-bar-toggle" onClick={() => setBarOpen((open) => !open)}>
          {barOpen ? "Collapse catalogue" : "Catalogue"}
        </button>
        {barOpen && (
          <>
            <div className="rw-house" aria-label="Shop by room">
              {ROOMS.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  className={room === entry.id && shop === "room" ? "active" : ""}
                  onClick={() => {
                    setShop("room");
                    setRoom(entry.id);
                    setSub(null);
                  }}
                >
                  {entry.label}
                </button>
              ))}
            </div>
            <div className="rw-cats">
              <div className="rw-shop">
                <button type="button" className={shop === "room" ? "active" : ""} onClick={() => setShop("room")}>Shop by room</button>
                <button type="button" className={shop === "function" ? "active" : ""} onClick={() => setShop("function")}>Shop by function</button>
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search" aria-label="Search catalogue" />
              </div>
              <div className="rw-sub">
                {(tabs as { id: string; label: string }[]).map((tab) => (
                  <button key={tab.id} type="button" className={sub === tab.id ? "active" : ""} onClick={() => setSub(tab.id)}>
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="rw-tiles">
                {visible.map((entry) => (
                  <button
                    key={entry.type}
                    type="button"
                    className="rw-tile"
                    title={entry.name}
                    draggable
                    onDragStart={() => setHeld(entry.type)}
                    onMouseEnter={() => setHover(entry.type)}
                    onMouseLeave={() => setHover(null)}
                    onClick={() => {
                      if (entry.type === "wall") setTool("wall");
                      else if (entry.type === "room") setTool("room");
                      else if (entry.type === "platform") setTool("platform");
                      else if (entry.type === "door" || entry.type === "window") setHeld(entry.type);
                      else setHeld(entry.type);
                    }}
                  >
                    {thumbs[entry.type] ? <span className="rw-thumb" style={{ backgroundImage: `url(${thumbs[entry.type]})` }} /> : <span className="rw-thumb-wait" />}
                    <b>{entry.name}</b>
                    <em>{entry.name}</em>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </section>
      {hover && <div className="rw-hover"><strong>{CATALOGUE.find((entry) => entry.type === hover)?.name}</strong><span>{hoverSize(hover)}</span></div>}
      {edgePick && rw.platforms.some((platform) => platform.id === rw.selectedId) && (
        <div className="rw-measure">{edgePick} edge</div>
      )}

      {about && (
        <div className="rw-about" role="dialog" aria-label="About">
          <div>
            <h2>Roomwright</h2>
            <p>
              Built on the MIT-licensed Three.js house builder by Bassem Chagra (ch-bas).
              The original licence is in LICENSE and THIRD_PARTY_NOTICES.md.
            </p>
            <a href="https://github.com/ch-bas/threejs-sims-house-builder">Original project</a>
            <button type="button" onClick={() => setAbout(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

function hoverSize(type: string): string {
  const fp = itemFootprint({ ...defaultItem(type, 0, 0), livedIn: 0 }) as { w: number; d: number };
  return `${fp.w.toFixed(2)} × ${fp.d.toFixed(2)} m`;
}

function commitRoom(
  start: { x: number; z: number },
  end: { x: number; z: number },
  walls: readonly { id: string; x1: number; z1: number; x2: number; z2: number }[],
  actions: { addInteriorWall: (wall: { id: string; x1: number; z1: number; x2: number; z2: number }) => void; removeInteriorWall: (id: string) => void },
): void {
  const rect = { x0: start.x, z0: start.z, x1: end.x, z1: end.z };
  if (Math.abs(end.x - start.x) < 0.8 || Math.abs(end.z - start.z) < 0.8) return;
  for (const wall of walls) {
    const kept = clipWallOutsideRect(wall, rect);
    if (kept.length === 1 && kept[0]?.id === wall.id) continue;
    actions.removeInteriorWall(wall.id);
    for (const piece of kept) actions.addInteriorWall(piece);
  }
  const stamp = Date.now().toString(36);
  for (const edge of roomEdges(rect, stamp)) {
    const already = walls.some((wall) => sameWall(wall, edge));
    if (!already) actions.addInteriorWall(edge);
  }
}

function sameWall(
  a: { x1: number; z1: number; x2: number; z2: number },
  b: { x1: number; z1: number; x2: number; z2: number },
): boolean {
  const close = (x1: number, z1: number, x2: number, z2: number) => Math.hypot(x1 - x2, z1 - z2) < 0.08;
  return (close(a.x1, a.z1, b.x1, b.z1) && close(a.x2, a.z2, b.x2, b.z2)) || (close(a.x1, a.z1, b.x2, b.z2) && close(a.x2, a.z2, b.x1, b.z1));
}

function nearestPlatformEdge(
  platform: { x: number; z: number; w: number; d: number },
  x: number,
  z: number,
): "north" | "south" | "east" | "west" {
  const dist = {
    north: Math.abs(z - (platform.z - platform.d / 2)),
    south: Math.abs(z - (platform.z + platform.d / 2)),
    west: Math.abs(x - (platform.x - platform.w / 2)),
    east: Math.abs(x - (platform.x + platform.w / 2)),
  };
  return (Object.entries(dist).sort((a, b) => a[1] - b[1])[0]?.[0] ?? "north") as "north" | "south" | "east" | "west";
}

function resizeRoom(
  room: Rect,
  delta: number,
  layout: { floors: { interiorWalls?: { id: string; x1: number; z1: number; x2: number; z2: number }[] }[] },
  floor: number,
  actions: { removeInteriorWall: (id: string) => void; addInteriorWall: (wall: { id: string; x1: number; z1: number; x2: number; z2: number }) => void },
  setPickedRoom: (room: Rect) => void,
): void {
  const next = { x0: room.x0 - delta, z0: room.z0 - delta, x1: room.x1 + delta, z1: room.z1 + delta };
  if (next.x1 - next.x0 < 1 || next.z1 - next.z0 < 1) return;
  const walls = layout.floors[floor]?.interiorWalls ?? [];
  for (const wall of walls) {
    const mx = (wall.x1 + wall.x2) / 2;
    const mz = (wall.z1 + wall.z2) / 2;
    const onEdge =
      (Math.abs(mx - room.x0) < 0.12 || Math.abs(mx - room.x1) < 0.12 || Math.abs(mz - room.z0) < 0.12 || Math.abs(mz - room.z1) < 0.12) &&
      mx >= room.x0 - 0.15 && mx <= room.x1 + 0.15 && mz >= room.z0 - 0.15 && mz <= room.z1 + 0.15;
    if (!onEdge) continue;
    actions.removeInteriorWall(wall.id);
  }
  const stamp = Date.now().toString(36);
  for (const edge of roomEdges(next, stamp)) actions.addInteriorWall(edge);
  setPickedRoom(next);
}

function nudgeWall(
  id: string | null,
  delta: number,
  layout: { floors: { interiorWalls?: { id: string; x1: number; z1: number; x2: number; z2: number }[] }[] },
  floor: number,
  actions: { removeInteriorWall: (id: string) => void; addInteriorWall: (wall: { id: string; x1: number; z1: number; x2: number; z2: number }) => void },
): void {
  const wall = layout.floors[floor]?.interiorWalls?.find((entry) => entry.id === id);
  if (!wall || !id) return;
  const dx = wall.x2 - wall.x1;
  const dz = wall.z2 - wall.z1;
  const len = Math.hypot(dx, dz) || 1;
  const nx = (-dz / len) * delta;
  const nz = (dx / len) * delta;
  actions.removeInteriorWall(id);
  actions.addInteriorWall({ id, x1: wall.x1 + nx, z1: wall.z1 + nz, x2: wall.x2 + nx, z2: wall.z2 + nz });
}

function addWallFeature(
  id: string | null,
  kind: "cove" | "spice" | "shelf",
  layout: { floors: { interiorWalls?: { id: string; x1: number; z1: number; x2: number; z2: number }[] }[] },
  floor: number,
): void {
  const wall = layout.floors[floor]?.interiorWalls?.find((entry) => entry.id === id);
  if (!wall) return;
  addRwFeature({
    id: `feat-${Date.now().toString(36)}`,
    kind,
    x: (wall.x1 + wall.x2) / 2,
    y: kind === "cove" ? 2.55 : 1.3,
    z: (wall.z1 + wall.z2) / 2,
    yaw: (Math.atan2(wall.x2 - wall.x1, wall.z2 - wall.z1) * 180) / Math.PI,
    level: floor,
  });
}
