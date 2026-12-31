/** Plain, villa-safe materials. Viewport colours are approximate; export tint stays white. */

export const MAT = {
  plaster: "plaster_1",
  floorWood: "WoodSmoothY",
  floorWoodAlt: "WoodSmoothX",
  teak: "WoodTeakX",
  walnut: "WoodWalnutY",
  walnutX: "WoodWalnutX",
  wood: "wood_4",
  woodAlt: "wood_14X",
  fabric: "Fabric_Muslin",
  throw: "BlanketX",
  leather: "Leather_Backside",
  marble: "Marble",
  marbleToronto: "MarbleToronto",
  marbleGreen: "MarbleGreen",
  concrete: "concrete_9",
  concreteFloor: "concrete_1",
  copper: "MetalOldCopper",
  metal: "metal_4",
  metalAlt: "metal_5",
  glass: "GlassClear",
  glassRib: "GlassRefrThin",
  mirror: "mirror_1",
  glow: "Illum FLAT",
};

export const VIEW_COLOR = {
  plaster_1: 0xe8e0d2,
  PlasterTerracotta: 0xc76b47,
  Fabric_Carpet: 0xcfc6b8,
  old_glossy_plastic: 0xd8d2c8,
  WoodZebranoY: 0x8a6238,
  WoodSmoothY: 0xb8884e,
  WoodSmoothX: 0xa67842,
  WoodTeakX: 0x8d5a32,
  WoodWalnutY: 0x6b4428,
  WoodWalnutX: 0x5c3a22,
  wood_4: 0x9a6a3a,
  wood_14X: 0x7a5230,
  Fabric_Muslin: 0xf4f1ee,
  BlanketX: 0xf7f4ef,
  Leather_Backside: 0xf0ebe6,
  Marble: 0xe6e2da,
  MarbleToronto: 0xe4ddd2,
  MarbleGreen: 0xb7d4c6,
  concrete_9: 0xb7b3ab,
  concrete_1: 0xd8d4cc,
  MetalOldCopper: 0xb87333,
  metal_4: 0x8a8f93,
  metal_5: 0x5c6166,
  GlassClear: 0xb9d4de,
  GlassRefrThin: 0xc5ddd8,
  mirror_1: 0xd5dde2,
  "Illum FLAT": 0xfff1c2,
};

export const BOOK_MATS = [
  MAT.leather,
  MAT.fabric,
  MAT.throw,
  MAT.teak,
  MAT.walnut,
  MAT.wood,
  MAT.walnutX,
  MAT.metal,
];

export function viewColor(material, fallback = 0xb0b0b0) {
  return VIEW_COLOR[material] ?? fallback;
}

export function shade(hex, delta) {
  const r = Math.max(0, Math.min(255, ((hex >> 16) & 255) + delta));
  const g = Math.max(0, Math.min(255, ((hex >> 8) & 255) + delta));
  const b = Math.max(0, Math.min(255, (hex & 255) + delta));
  return (r << 16) | (g << 8) | b;
}
