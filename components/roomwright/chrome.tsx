"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useEditorViewActions, useRoomEditor, useViewSettings } from "@/components/room-organizer/contexts";
import { buildCatalogue, ROOM_TABS, FUNCTION_TABS } from "@/js/catalogue.js";
import { defaultItem, itemFootprint } from "@/js/generate.js";
import { modularSpec } from "@/js/modular.js";
import { nextStylingSeed } from "@/js/placement.js";
import { downloadRoomwrightWorld, exportRoomwrightWorld, importRoomwrightWorld } from "./export-world";
import { buildItemGroup, buildPlatformGroup, disposeGroup } from "./meshes";
import {
  addRwItem,
  addRwPlatform,
  getRwState,
  removeRwItem,
  replaceRwItems,
  setRwState,
  subscribeRw,
  updateRwItem,
  type RwItem,
} from "./store";
import { rwTools } from "./tool-flags";
import type { MutableRefObject } from "react";
import type * as THREE from "three";
import "./roomwright.css";

type Tool = "select" | "wall" | "room" | "platform" | "paint" | "demolish" | "curve";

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
  worldPositionFromClient: (clientX: number, clientY: number) => { x: number; z: number } | null;
  armStamp: (spec: { shape: "rectangle"; width: number; depth: number }) => void;
  cancelStamp: () => void;
  invalidate: () => void;
};

function useRw() {
  return useSyncExternalStore(subscribeRw, getRwState, getRwState);
}

function footprint(item: RwItem) {
  return itemFootprint(item) as { w: number; d: number };
}

function overlaps(a: RwItem, b: RwItem): boolean {
  if (a.type.includes("rug") || b.type.includes("rug")) return false;
  const fa = footprint(a);
  const fb = footprint(b);
  const yawA = ((a.yaw || 0) * Math.PI) / 180;
  const yawB = ((b.yaw || 0) * Math.PI) / 180;
  const ext = (f: { w: number; d: number }, yaw: number) => ({
    x: (Math.abs(Math.cos(yaw)) * f.w + Math.abs(Math.sin(yaw)) * f.d) / 2,
    z: (Math.abs(Math.sin(yaw)) * f.w + Math.abs(Math.cos(yaw)) * f.d) / 2,
  });
  const ea = ext(fa, yawA);
  const eb = ext(fb, yawB);
  return Math.abs(a.x - b.x) < ea.x + eb.x - 0.02 && Math.abs(a.z - b.z) < ea.z + eb.z - 0.02;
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
  const [barOpen, setBarOpen] = useState(true);
  const [propsOpen, setPropsOpen] = useState(true);
  const [held, setHeld] = useState<string | null>(null);
  const [ghost, setGhost] = useState<{ x: number; z: number; ok: boolean } | null>(null);
  const [about, setAbout] = useState(false);
  const [grid, setGrid] = useState(0.25);
  const [curve, setCurve] = useState<{ a?: { x: number; z: number }; b?: { x: number; z: number } }>({});
  const [measure, setMeasure] = useState<string | null>(null);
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
    if (tool === "wall" || tool === "room" || tool === "curve") setView((current) => ({ ...current, drawWallMode: true }));
    else {
      setView((current) => ({ ...current, drawWallMode: false }));
      props.cancelStamp();
    }
    if (tool === "room") props.armStamp({ shape: "rectangle", width: 4, depth: 3 });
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
        group.add(buildItemGroup({ ...item, baseY: rw.foundation }));
      }
      for (const platform of rw.platforms) {
        if (platform.level !== activeFloorIndex) continue;
        group.add(buildPlatformGroup(platform));
      }
      scene.add(group);
      props.invalidate();
    });
  }, [rw.items, rw.platforms, rw.foundation, activeFloorIndex, props]);

  useEffect(() => {
    const canvas = props.canvasRef.current;
    if (!canvas) return;

    const snap = (value: number) => Math.round(value / grid) * grid;

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const hit = props.worldPositionFromClient(event.clientX, event.clientY);
      if (!hit) return;
      if (tool === "wall") {
        drag.current = { start: { x: snap(hit.x), z: snap(hit.z) }, moved: false };
        canvas.setPointerCapture(event.pointerId);
      }
    };

    const onMove = (event: PointerEvent) => {
      const hit = props.worldPositionFromClient(event.clientX, event.clientY);
      if (!hit) return;
      if (tool === "wall" && drag.current) {
        drag.current.moved = true;
        const len = Math.hypot(hit.x - drag.current.start.x, hit.z - drag.current.start.z);
        setMeasure(`${len.toFixed(2)} m`);
      }
      if (held) {
        const x = snap(hit.x);
        const z = snap(hit.z);
        const probe = { ...(defaultItem(held, x, z) as RwItem), level: activeFloorIndex };
        const ok = !rw.items.some((item) => item.level === activeFloorIndex && overlaps(probe, item));
        setGhost({ x, z, ok });
      }
    };

    const onUp = (event: PointerEvent) => {
      const hit = props.worldPositionFromClient(event.clientX, event.clientY);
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
          placeCurve(curve.a, curve.b, { x, z }, actions.addInteriorWall);
          setCurve({});
        }
        return;
      }
      if (tool === "platform") {
        addRwPlatform({
          id: `plat-${Date.now().toString(36)}`,
          x,
          z,
          w: 2,
          d: 1.6,
          height: 0.42,
          level: activeFloorIndex,
          led: true,
        });
        return;
      }
      if (tool === "paint") {
        actions.setFloorColor(PAINTS[Math.floor(Math.random() * PAINTS.length)] ?? "#efe6d6");
        return;
      }
      if (held) {
        const placed = { ...(defaultItem(held, x, z) as RwItem), level: activeFloorIndex, livedIn: 0, detail: "high" as const };
        const blocked = rw.items.some((item) => item.level === activeFloorIndex && overlaps(placed, item));
        if (!blocked) addRwItem(placed);
        setGhost(null);
        return;
      }
      if (tool === "select" || tool === "demolish") {
        const hitItem = [...rw.items].reverse().find((item) => {
          if (item.level !== activeFloorIndex) return false;
          const fp = footprint(item);
          return Math.abs(item.x - x) <= fp.w / 2 + 0.15 && Math.abs(item.z - z) <= fp.d / 2 + 0.15;
        });
        if (tool === "demolish" && hitItem) removeRwItem(hitItem.id);
        else setRwState({ selectedId: hitItem?.id ?? null });
      }
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    return () => {
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
    };
  }, [tool, held, grid, curve, rw.items, activeFloorIndex, actions, props]);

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
        {(["select", "wall", "room", "platform", "paint", "demolish", "curve"] as Tool[]).map((id) => (
          <button key={id} type="button" className={tool === id ? "active" : ""} onClick={() => setTool(id)}>
            {id}
          </button>
        ))}
        <button type="button" onClick={() => history.undo()} disabled={!history.canUndo}>Undo</button>
        <button type="button" onClick={() => history.redo()} disabled={!history.canRedo}>Redo</button>
        <button type="button" onClick={() => actions.setActiveFloorIndex(Math.max(0, activeFloorIndex - 1))}>Level −</button>
        <button
          type="button"
          onClick={() => {
            if (activeFloorIndex + 1 >= layout.floors.length) actions.addFloor();
            actions.setActiveFloorIndex(activeFloorIndex + 1);
          }}
        >
          Level +
        </button>
        <button
          type="button"
          onClick={() => {
            const next = grid === 0.25 ? 0.5 : grid === 0.5 ? 1 : 0.25;
            setGrid(next);
            setView((current) => ({ ...current, snapToGrid: true }));
          }}
        >
          Grid {grid}
        </button>
        <button type="button" onClick={cycleWalls}>Walls {view.wallDisplay}</button>
        <button type="button" onClick={() => toggle("walkthroughMode")}>{view.walkthroughMode ? "Exit walk" : "Walk"}</button>
        <button
          type="button"
          onClick={() => setRwState({ foundation: rw.foundation > 0 ? 0 : 0.3 })}
        >
          Foundation {rw.foundation ? "on" : "off"}
        </button>
      </div>

      {measure && <div className="rw-measure">{measure}</div>}
      {ghost && <div className={`rw-ghost ${ghost.ok ? "ok" : "bad"}`}>{ghost.ok ? "Place" : "Blocked"}</div>}

      {selected && (
        <div className="rw-mini">
          <button type="button" onClick={() => updateRwItem(selected.id, rotateInPlace(selected, 90))}>Rotate</button>
          <button type="button" onClick={() => removeRwItem(selected.id)}>Remove</button>
          {modularSpec(selected.type) && (
            <button
              type="button"
              onClick={() => updateRwItem(selected.id, { modules: Math.min(4, (selected.modules ?? 1) + 1) })}
            >
              Add module
            </button>
          )}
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
                    onClick={() => {
                      if (entry.type === "wall") setTool("wall");
                      else if (entry.type === "room") setTool("room");
                      else if (entry.type === "platform") setTool("platform");
                      else if (entry.type === "door" || entry.type === "window") setHeld(entry.type);
                      else setHeld(entry.type);
                    }}
                  >
                    <span>{entry.name.slice(0, 1)}</span>
                    <b>{entry.name}</b>
                    <em>{entry.name}</em>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </section>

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

function placeCurve(
  a: { x: number; z: number },
  b: { x: number; z: number },
  bulge: { x: number; z: number },
  add: (wall: { id: string; x1: number; z1: number; x2: number; z2: number }) => void,
): void {
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dz) || 1;
  const nx = -dz / len;
  const nz = dx / len;
  const side = (bulge.x - mx) * nx + (bulge.z - mz) * nz;
  const segments = 8;
  let prev = a;
  for (let i = 1; i <= segments; i++) {
    const t = i / segments;
    const bend = Math.sin(Math.PI * t) * side;
    const point = { x: a.x + dx * t + nx * bend, z: a.z + dz * t + nz * bend };
    add({
      id: `curve-${Date.now().toString(36)}-${i}`,
      x1: prev.x,
      z1: prev.z,
      x2: point.x,
      z2: point.z,
    });
    prev = point;
  }
}
