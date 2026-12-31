import { PACK_ITEMS } from "./pack_data.js";
import { HERO_TYPES } from "./hero.js";

const BUILD_TOOLS = [
  { type: "wall", name: "Wall tool", blurb: "Click corners", sub: "walls" },
  { type: "room", name: "Room tool", blurb: "Drag a rectangle", sub: "walls" },
  { type: "square", name: "Square room", blurb: "Drop, then reshape", sub: "walls" },
  { type: "l", name: "L room", blurb: "Drop, then reshape", sub: "walls" },
  { type: "octagon", name: "Octagon", blurb: "Drop, then reshape", sub: "walls" },
  { type: "triangle", name: "Triangle", blurb: "Drop, then reshape", sub: "walls" },
  { type: "halfwall", name: "Half walls", blurb: "Low wall room", sub: "walls" },
  { type: "paint-floor", name: "Floor paint", blurb: "Click a floor", sub: "floors" },
  { type: "tiles", name: "Tiles", blurb: "Square tile floor", sub: "floors" },
  { type: "planks", name: "Planks", blurb: "Wood plank floor", sub: "floors" },
  { type: "roof-short", name: "Short walls", blurb: "2.4 m", sub: "walls" },
  { type: "roof-mid", name: "Medium walls", blurb: "2.8 m", sub: "walls" },
  { type: "roof-tall", name: "Tall walls", blurb: "3.5 m", sub: "walls" },
  { type: "roof-double", name: "Double height", blurb: "6.8 m walls", sub: "walls" },
  { type: "door", name: "Door", blurb: "Cuts the wall", sub: "doors" },
  { type: "door-glass", name: "Glass door", blurb: "Widens to a double", sub: "doors" },
  { type: "window", name: "Window", blurb: "Sill and mullions", sub: "windows" },
  { type: "skirting", name: "Skirting", blurb: "Toggle base trim", sub: "trim" },
  { type: "trim-cornice", name: "Cornice", blurb: "Toggle top trim", sub: "trim" },
  { type: "cornice", name: "Ceiling cornice", blurb: "Toggle ceiling trim", sub: "trim" },
  { type: "platform", name: "Platform", blurb: "Raised deck", sub: "stairs" },
  { type: "foundation", name: "Foundation", blurb: "Low platform", sub: "stairs" },
  { type: "foundation-trim", name: "Lot platform", blurb: "Lot platform", sub: "stairs" },
  { type: "sunken", name: "Sunken pad", blurb: "Hold-free pit", sub: "stairs" },
];

const HERO = [
  { type: "lsofa", name: "Modular sofa", rooms: ["living"], fn: "seating", sub: "seating" },
  { type: "sofa", name: "Linen sofa", rooms: ["living"], fn: "seating", sub: "seating" },
  { type: "armchair", name: "Armchair", rooms: ["living", "bedroom"], fn: "seating", sub: "seating" },
  { type: "coffee", name: "Coffee table", rooms: ["living"], fn: "surfaces", sub: "tables" },
  { type: "marble", name: "Marble coffee table", rooms: ["living"], fn: "surfaces", sub: "tables" },
  { type: "sidetable", name: "Side table", rooms: ["living", "bedroom"], fn: "surfaces", sub: "tables" },
  { type: "rug", name: "Wool rug", rooms: ["living", "bedroom", "dining"], fn: "soft", sub: "soft" },
  { type: "jutrug", name: "Jute rug", rooms: ["bedroom", "living"], fn: "soft", sub: "soft" },
  { type: "bookshelf", name: "Bookcase", rooms: ["living", "office", "bedroom"], fn: "storage", sub: "storage" },
  { type: "dining", name: "Dining set", rooms: ["dining"], fn: "surfaces", sub: "tables" },
  { type: "sideboard", name: "Sideboard", rooms: ["dining", "living"], fn: "storage", sub: "storage" },
  { type: "island", name: "Kitchen island", rooms: ["kitchen"], fn: "surfaces", sub: "counters" },
  { type: "tallcyl", name: "Tall planter", rooms: ["outdoor", "living"], fn: "plants", sub: "plants" },
  { type: "bowlplanter", name: "Bowl planter", rooms: ["outdoor", "living", "bathroom"], fn: "plants", sub: "plants" },
  { type: "sqplanter", name: "Square planter", rooms: ["outdoor"], fn: "plants", sub: "plants" },
  { type: "tablepot", name: "Table pot", rooms: ["living", "bathroom", "office"], fn: "plants", sub: "plants" },
  { type: "pairvase", name: "Floor vases", rooms: ["living", "dining"], fn: "decor", sub: "decor" },
  { type: "tvwall", name: "Slat TV wall", rooms: ["living"], fn: "storage", sub: "storage" },
  { type: "bed", name: "King bed", rooms: ["bedroom"], fn: "soft", sub: "beds" },
  { type: "nightstand", name: "Nightstand", rooms: ["bedroom"], fn: "storage", sub: "bedside" },
  { type: "bench", name: "End bench", rooms: ["bedroom"], fn: "seating", sub: "seating" },
  { type: "globelamp", name: "Globe lamp", rooms: ["living", "bedroom"], fn: "lighting", sub: "lighting" },
  { type: "tablelamp", name: "Table lamp", rooms: ["living", "bedroom", "office"], fn: "lighting", sub: "lighting" },
  { type: "steps", name: "Platform steps", rooms: ["build"], fn: "storage", sub: "stairs", build: true },
  { type: "mezzanine", name: "Curved mezzanine", rooms: ["build"], fn: "storage", sub: "stairs", build: true },
  { type: "stair", name: "Floating stair", rooms: ["build"], fn: "storage", sub: "stairs", build: true },
  { type: "cove", name: "LED cove", rooms: ["build"], fn: "lighting", sub: "trim", build: true },
  { type: "tray", name: "Tray ceiling", rooms: ["build"], fn: "lighting", sub: "trim", build: true },
  { type: "featurewall", name: "Feature wall", rooms: ["build"], fn: "storage", sub: "walls", build: true },
  { type: "partition", name: "Fluted glass", rooms: ["build"], fn: "storage", sub: "walls", build: true },
  { type: "firewall", name: "TV / fire wall", rooms: ["build", "living"], fn: "storage", sub: "walls", build: true },
  { type: "cabinet", name: "Glass cabinet", rooms: ["living", "dining"], fn: "storage", sub: "storage" },
  { type: "linensofa", name: "Loose linen sofa", rooms: ["living"], fn: "seating", sub: "seating" },
  { type: "curvedsofa", name: "Curved sofa", rooms: ["living"], fn: "seating", sub: "seating" },
];

function packPlacement(item) {
  const family = item.family;
  const cat = item.cat;
  if (item.role === "opening" || item.role === "paint" || cat === "architecture") {
    const sub = family === "doors" ? "doors"
      : family === "windows" ? "windows"
      : family === "arches" || family === "niches" ? "arches"
      : family === "panelling" || family === "cornices" ? "trim"
      : family === "stairs" ? "stairs"
      : "columns";
    return { rooms: ["build"], fn: "storage", sub, build: true };
  }
  if (family === "sofas" || family === "armchairs" || family === "ottomans") return { rooms: ["living", "bedroom"], fn: "seating", sub: "seating" };
  if (family === "coffee_tables" || family === "side_tables") return { rooms: family === "side_tables" ? ["living", "bedroom"] : ["living"], fn: "surfaces", sub: "tables" };
  if (family === "consoles_sideboard") return { rooms: ["living", "dining"], fn: "storage", sub: "storage" };
  if (family === "media_units" || family === "bookshelves") return { rooms: ["living", "office"], fn: "storage", sub: "storage" };
  if (family === "desks") return { rooms: ["office"], fn: "surfaces", sub: "desks" };
  if (family === "beds") return { rooms: ["bedroom"], fn: "soft", sub: "beds" };
  if (family === "nightstands") return { rooms: ["bedroom"], fn: "storage", sub: "bedside" };
  if (family === "dining") return { rooms: item.id.includes("chair") ? ["dining"] : ["dining"], fn: item.id.includes("chair") ? "seating" : "surfaces", sub: item.id.includes("chair") ? "seating" : "tables" };
  if (family === "stools" || cat === "kitchen") return { rooms: ["kitchen", "dining"], fn: family === "stools" ? "seating" : "decor", sub: family === "stools" ? "seating" : "kitchen" };
  if (cat === "plants" || family.includes("planter")) return { rooms: ["outdoor", "living", "bathroom"], fn: "plants", sub: "plants" };
  if (family === "row08_cushions_throws" || family === "row10_bedding") return { rooms: family === "row10_bedding" ? ["bedroom"] : ["living", "bedroom"], fn: "soft", sub: "soft" };
  if (family === "row09_rugs") return { rooms: ["living", "bedroom", "dining"], fn: "soft", sub: "soft" };
  if (family === "row11_curtains_towels_basket") return { rooms: item.id.includes("curtain") ? ["living", "bedroom"] : ["bathroom", "bedroom"], fn: "soft", sub: "soft" };
  if (cat === "bathroom") return { rooms: ["bathroom"], fn: family.includes("vanit") || family.includes("bath") ? "surfaces" : "decor", sub: family.includes("mirror") ? "mirrors" : "bath" };
  if (cat === "lighting" || item.id === "style_68" || item.id === "style_70" || item.id === "style_72") return { rooms: ["living", "bedroom", "office"], fn: "lighting", sub: "lighting" };
  if (family === "styling" || family === "vignette") return { rooms: ["living", "dining", "bedroom", "office"], fn: "decor", sub: "decor" };
  return { rooms: ["living"], fn: "decor", sub: "decor" };
}

export function buildCatalogue() {
  const entries = [];
  for (const tool of BUILD_TOOLS) {
    entries.push({ ...tool, cat: "build", rooms: ["build"], fn: "storage", build: true, source: "build" });
  }
  for (const item of PACK_ITEMS) {
    const place = packPlacement(item);
    entries.push({
      type: item.id,
      name: item.name,
      blurb: item.family.replaceAll("_", " "),
      cat: place.build ? "build" : "live",
      source: "pack",
      ...place,
    });
  }
  for (const item of HERO) {
    entries.push({
      ...item,
      blurb: "Hero item",
      cat: item.build ? "build" : "live",
      source: "hero",
    });
  }
  return entries;
}

export function catalogueCoverage(entries = buildCatalogue()) {
  const types = new Set(entries.map((entry) => entry.type));
  const missingPack = PACK_ITEMS.filter((item) => !types.has(item.id)).map((item) => item.id);
  const missingHero = [...HERO_TYPES, "sofa", "cabinet", "linensofa", "curvedsofa"].filter((type) => !types.has(type));
  const missingBuild = BUILD_TOOLS.filter((tool) => !types.has(tool.type)).map((tool) => tool.type);
  const known = new Set([
    ...PACK_ITEMS.map((item) => item.id),
    ...HERO_TYPES,
    "sofa", "cabinet", "linensofa", "curvedsofa",
    ...BUILD_TOOLS.map((tool) => tool.type),
  ]);
  const orphans = entries.filter((entry) => !known.has(entry.type)).map((entry) => entry.type);
  const uncategorised = entries.filter((entry) => !entry.rooms?.length || !entry.fn || !entry.sub).map((entry) => entry.type);
  return {
    pack: PACK_ITEMS.length,
    hero: HERO.length,
    build: BUILD_TOOLS.length,
    catalogue: entries.length,
    missingPack,
    missingHero,
    missingBuild,
    orphans,
    uncategorised,
    ok: !missingPack.length && !missingHero.length && !missingBuild.length && !orphans.length && !uncategorised.length,
  };
}

export const ROOM_TABS = {
  bedroom: [
    { id: "beds", label: "Beds" },
    { id: "bedside", label: "Bedside" },
    { id: "storage", label: "Storage" },
    { id: "soft", label: "Soft goods" },
    { id: "decor", label: "Decor" },
    { id: "lighting", label: "Lighting" },
    { id: "seating", label: "Seating" },
    { id: "plants", label: "Plants" },
  ],
  bathroom: [
    { id: "bath", label: "Bath" },
    { id: "mirrors", label: "Mirrors" },
    { id: "soft", label: "Soft goods" },
    { id: "decor", label: "Decor" },
    { id: "plants", label: "Plants" },
  ],
  kitchen: [
    { id: "kitchen", label: "Kitchen" },
    { id: "counters", label: "Counters" },
    { id: "seating", label: "Seating" },
    { id: "decor", label: "Decor" },
  ],
  living: [
    { id: "seating", label: "Seating" },
    { id: "tables", label: "Tables" },
    { id: "storage", label: "Storage" },
    { id: "soft", label: "Soft goods" },
    { id: "decor", label: "Decor" },
    { id: "plants", label: "Plants" },
    { id: "lighting", label: "Lighting" },
  ],
  dining: [
    { id: "tables", label: "Tables" },
    { id: "seating", label: "Seating" },
    { id: "storage", label: "Storage" },
    { id: "decor", label: "Decor" },
    { id: "soft", label: "Soft goods" },
  ],
  outdoor: [
    { id: "plants", label: "Plants" },
  ],
  office: [
    { id: "desks", label: "Desks" },
    { id: "storage", label: "Storage" },
    { id: "decor", label: "Decor" },
    { id: "lighting", label: "Lighting" },
    { id: "plants", label: "Plants" },
  ],
  build: [
    { id: "walls", label: "Walls" },
    { id: "floors", label: "Floors" },
    { id: "doors", label: "Doors" },
    { id: "windows", label: "Windows" },
    { id: "arches", label: "Arches" },
    { id: "trim", label: "Panelling" },
    { id: "stairs", label: "Stairs" },
    { id: "columns", label: "Columns" },
  ],
};

export const FUNCTION_TABS = [
  { id: "seating", label: "Seating" },
  { id: "surfaces", label: "Surfaces" },
  { id: "storage", label: "Storage" },
  { id: "decor", label: "Decor" },
  { id: "plants", label: "Plants" },
  { id: "lighting", label: "Lighting" },
  { id: "soft", label: "Soft goods" },
];
