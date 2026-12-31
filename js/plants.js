/** Scalable built-in plants. Stored like primitives: r=[270,yaw,0], s[2] is height. */
export const SCALABLE_PLANTS = ["GrS1", "GrS2", "GrS3", "GrS4", "GrS5", "GrS6", "GrS7", "GrS8", "GrS9", "Bush1"];
export const PLANT_PROPS = [...SCALABLE_PLANTS, "plant_1"];
export const PLANT_SET = new Set([
  ...PLANT_PROPS,
  "plant_2", "FernCover01", "FernCover02",
  "DwarfPalmettoPalm01", "DwarfPalmettoPalm02",
  "BananaPlantCover01", "BananaPlantCover02",
  "Bush2", "YoungCoconutPalm01", "FlowerPatch01",
]);

export function isPlantProp(name) {
  return PLANT_SET.has(name);
}

export function isScalablePlant(name) {
  return SCALABLE_PLANTS.includes(name);
}

/** Guessed stand-in at s=1. In-game height is unverified, about 0.6-1.2 m. */
export function plantStandIn(name, scale = [1, 1, 1]) {
  const sx = Math.abs(scale[0] || 1);
  const sy = Math.abs(scale[2] || 1);
  if (name === "plant_1") return { kind: "tree", h: 2.1, r: 0.55 };
  if (name === "Bush1") return { kind: "bush", h: 0.85 * sy, r: 0.38 * sx };
  const n = Number(String(name).replace("GrS", "")) || 1;
  const kinds = ["tuft", "tuft", "coral", "sprig", "wheat", "broad", "coral", "tuft", "broad"];
  return { kind: kinds[(n - 1) % kinds.length], h: 0.9 * sy, r: 0.28 * sx };
}

export const PLANTER_TYPES = new Set(["tallcyl", "bowlplanter", "sqplanter", "tablepot", "pairvase"]);

export function defaultPlant(type) {
  if (type === "tablepot") return "GrS3";
  if (type === "pairvase") return "GrS6";
  if (type === "bowlplanter") return "GrS5";
  if (type === "sqplanter") return "Bush1";
  return "plant_1";
}

export function defaultPlantScale(type) {
  if (type === "tablepot") return { uniform: 0.28, height: 0.32 };
  if (type === "pairvase") return { uniform: 0.42, height: 0.55 };
  if (type === "bowlplanter") return { uniform: 0.7, height: 0.62 };
  if (type === "sqplanter") return { uniform: 0.62, height: 0.7 };
  return { uniform: 1, height: 1 };
}

export function plantSizeUnverified(name) {
  return !!name && name !== "plant_1";
}

export function plantsForPot(type) {
  const list = SCALABLE_PLANTS.slice();
  if (type === "tallcyl" || type === "bowlplanter" || type === "sqplanter") list.push("plant_1");
  return list;
}
