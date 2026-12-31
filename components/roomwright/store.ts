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
  steps?: boolean;
  mezzanine?: boolean;
  railing?: "glass" | "metal" | "timber" | "halfwall";
  railings?: Partial<Record<"north" | "south" | "east" | "west", "glass" | "metal" | "timber" | "halfwall">>;
  curve?: { ax: number; az: number; bx: number; bz: number; bulge: number; segments: number };
};

export type RwFeature = {
  id: string;
  kind: "cove" | "spice" | "shelf" | "utensils" | "coffee";
  x: number;
  y: number;
  z: number;
  yaw: number;
  level: number;
};

export type RwState = {
  items: RwItem[];
  platforms: RwPlatform[];
  features: RwFeature[];
  selectedId: string | null;
  selectedWallId: string | null;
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
      features: Array.isArray(parsed.features) ? parsed.features : [],
      selectedId: null,
      selectedWallId: null,
      foundation: Number(parsed.foundation) || 0,
    };
  } catch {
    return empty();
  }
}

function empty(): RwState {
  return { items: [], platforms: [], features: [], selectedId: null, selectedWallId: null, foundation: 0 };
}

function persist(): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(KEY, JSON.stringify({ items: state.items, platforms: state.platforms, features: state.features, foundation: state.foundation }));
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
  state = { ...state, platforms: [...state.platforms, platform], selectedId: platform.id };
  emit();
}

export function updateRwPlatform(id: string, patch: Partial<RwPlatform>): void {
  state = {
    ...state,
    platforms: state.platforms.map((platform) => (platform.id === id ? { ...platform, ...patch } : platform)),
  };
  emit();
}

export function addRwFeature(feature: RwFeature): void {
  state = { ...state, features: [...state.features, feature] };
  emit();
}

export function replaceRwItems(items: RwItem[]): void {
  state = { ...state, items, selectedId: null };
  emit();
}
