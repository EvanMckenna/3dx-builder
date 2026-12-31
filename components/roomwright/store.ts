export type RwItem = {
  id: string;
  type: string;
  x: number;
  z: number;
  yaw: number;
  level: number;
  livedIn: number;
  seed: number;
  detail: "high" | "low";
  modules?: number;
  tint?: string;
  baseY?: number;
};

export type RwPlatform = {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  height: number;
  level: number;
  led?: boolean;
  curve?: { ax: number; az: number; bx: number; bz: number; bulge: number; segments: number };
};

export type RwState = {
  items: RwItem[];
  platforms: RwPlatform[];
  selectedId: string | null;
  foundation: number;
};

const KEY = "roomwright-items-v1";

type Listener = () => void;

let state: RwState = load();
const listeners = new Set<Listener>();

function load(): RwState {
  if (typeof localStorage === "undefined") return empty();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty();
    const parsed = JSON.parse(raw) as RwState;
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      platforms: Array.isArray(parsed.platforms) ? parsed.platforms : [],
      selectedId: null,
      foundation: Number(parsed.foundation) || 0,
    };
  } catch {
    return empty();
  }
}

function empty(): RwState {
  return { items: [], platforms: [], selectedId: null, foundation: 0 };
}

function persist(): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify({ items: state.items, platforms: state.platforms, foundation: state.foundation }));
}

function emit(): void {
  persist();
  for (const listener of listeners) listener();
}

export function getRwState(): RwState {
  return state;
}

export function subscribeRw(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setRwState(patch: Partial<RwState>): void {
  state = { ...state, ...patch };
  emit();
}

export function addRwItem(item: RwItem): void {
  state = { ...state, items: [...state.items, item], selectedId: item.id };
  emit();
}

export function updateRwItem(id: string, patch: Partial<RwItem>): void {
  state = {
    ...state,
    items: state.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
  };
  emit();
}

export function removeRwItem(id: string): void {
  state = {
    ...state,
    items: state.items.filter((item) => item.id !== id),
    selectedId: state.selectedId === id ? null : state.selectedId,
  };
  emit();
}

export function addRwPlatform(platform: RwPlatform): void {
  state = { ...state, platforms: [...state.platforms, platform] };
  emit();
}

export function replaceRwItems(items: RwItem[]): void {
  state = { ...state, items, selectedId: null };
  emit();
}
