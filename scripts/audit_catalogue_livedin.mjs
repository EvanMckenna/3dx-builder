import { checkPiece } from "../js/check_gaps.js";
import { generateItem, defaultItem } from "../js/generate.js";
import { HERO_TYPES } from "../js/hero.js";
import { PACK_ITEMS } from "../js/pack_data.js";
import {
  checkLivedIn,
  supportSurfaces,
  partsToLocal,
  footprintOf,
  localBox,
  planLivedIn,
  accessoryCategory,
  stylingSignature,
  nextStylingSeed,
} from "../js/placement.js";

const SKIP_FAMILIES = new Set([
  "styling", "vignette", "row09_rugs", "row11_curtains_towels_basket",
  "row06_planters_core", "row07_planters_stands_trees",
  "doors", "windows", "arches", "panelling", "cornices", "niches", "stairs", "columns_beams",
]);
const SKIP_HERO = new Set([
  "rug", "jutrug", "tallcyl", "bowlplanter", "sqplanter", "tablepot", "pairvase",
  "globelamp", "tablelamp", "mezzanine", "stair", "cove", "featurewall", "partition",
  "firewall", "steps", "tray",
]);
const SEEDS = [3, 11, 42];
const LEVELS = [1, 2, 3, 4, 5];

function stretchPack(parts, scale) {
  return parts.map((part) => ({
    ...part,
    p: part.p ? [part.p[0] * scale, part.p[1], part.p[2]] : part.p,
    s: part.s ? [part.s[0] * scale, part.s[1], part.s[2]] : part.s,
  }));
}

function hostCases() {
  const cases = [];
  for (const pack of PACK_ITEMS) {
    if (pack.role !== "place" || SKIP_FAMILIES.has(pack.family)) continue;
    cases.push({
      id: pack.id,
      kind: "pack",
      local: pack.high.parts,
      stretched: stretchPack(pack.high.parts, 1.2),
      gapItem: { ...defaultItem(pack.id, 0, 0), livedIn: 0, detail: "high", yaw: 0 },
    });
  }
  for (const type of [...HERO_TYPES, "sofa"]) {
    if (SKIP_HERO.has(type)) continue;
    const base = { ...defaultItem(type, 0, 0), livedIn: 0, detail: "high", yaw: 0, seed: 7 };
    const host = generateItem(base);
    const stretchedItem = { ...base, width: (base.width || 1.2) * 1.25 };
    cases.push({
      id: type,
      kind: "hero",
      local: partsToLocal(base, host),
      stretched: partsToLocal(stretchedItem, generateItem(stretchedItem)),
      gapItem: base,
      stretchedGap: stretchedItem,
    });
  }
  return cases;
}

function gapFails(item) {
  const objects = generateItem(item).filter((part) => !part._acc);
  const res = checkPiece(objects);
  return res.floater.length + res.near_miss.length;
}

const before = { items: 0, placements: 0, failures: 0 };
const after = { items: 0, placements: 0, failures: 0, gapFailures: 0 };
const failures = [];

for (const host of hostCases()) {
  after.items++;
  for (const sample of [
    { label: "default", parts: host.local, gap: host.gapItem },
    { label: "stretched", parts: host.stretched, gap: host.stretchedGap || host.gapItem },
  ]) {
    const gaps = gapFails(sample.gap);
    if (gaps) {
      after.gapFailures++;
      failures.push(`${host.id} ${sample.label} gaps ${gaps}`);
    }
    if (!supportSurfaces(sample.parts).length) continue;
    for (const seed of SEEDS) {
      for (const level of LEVELS) {
        const item = { type: host.id, detail: "high", seed, x: 0, z: 0, yaw: 0, livedIn: level };
        const result = checkLivedIn(item, sample.parts, level);
        after.placements += result.count;
        if (result.issues.length) {
          after.failures += result.issues.length;
          failures.push(`${host.id} ${sample.label} L${level} s${seed}: ${result.issues.slice(0, 3).join(", ")}`);
        }
        const plan = planLivedIn(item, sample.parts, level);
        const counts = {};
        for (const acc of plan.placed) counts[accessoryCategory(acc.id)] = (counts[accessoryCategory(acc.id)] || 0) + 1;
        const kind = host.id;
        if (/desk/.test(kind) && (counts.lamp || 0) > 1) {
          after.failures++;
          failures.push(`${host.id} desk has ${counts.lamp} lamps`);
        }
        if (/desk/.test(kind) && (counts.laptop || 0) > 1) {
          after.failures++;
          failures.push(`${host.id} desk has ${counts.laptop} laptops`);
        }
        if (/nightstand/.test(kind) && (counts.lamp || 0) > 1) {
          after.failures++;
          failures.push(`${host.id} nightstand has ${counts.lamp} lamps`);
        }
        if (/^coffee_/.test(kind) && (counts.lamp || 0) > 0) {
          after.failures++;
          failures.push(`${host.id} coffee table has a lamp`);
        }
        if (/dining_table/.test(kind) && (counts.centrepiece || 0) > 1) {
          after.failures++;
          failures.push(`${host.id} dining table has ${counts.centrepiece} centrepieces`);
        }
        for (const acc of plan.placed) {
          const bottom = acc.y + acc.foot.y0;
          if (Math.abs(bottom - (acc.surfaceY - 0.0015)) > 0.002) {
            after.failures++;
            failures.push(`${host.id} ${acc.id} rest ${bottom.toFixed(4)} vs ${acc.surfaceY}`);
          }
          const foot = footprintOf(acc.parts);
          if (!foot) {
            after.failures++;
            failures.push(`${host.id} ${acc.id} missing footprint`);
          }
          for (const part of sample.parts) {
            const box = localBox(part);
            if (!box) continue;
            if (box.y1 < acc.surfaceY - 0.01) continue;
          }
        }
      }
    }
  }
}

let rerollHosts = 0;
let rerollFails = 0;
for (const host of hostCases()) {
  if (!supportSurfaces(host.local).length) continue;
  const probe = checkLivedIn({ type: host.id, detail: "high", seed: 7, x: 0, z: 0, yaw: 0 }, host.local, 5);
  if (!probe.count) continue;
  rerollHosts++;
  const signatures = new Set();
  let item = { type: host.id, detail: "high", seed: 7, x: 0, z: 0, yaw: 0, livedIn: 5 };
  let previous = "";
  for (let i = 0; i < 10; i++) {
    const signature = stylingSignature(item, host.local, 5);
    const check = checkLivedIn(item, host.local, 5);
    if (check.issues.length) {
      rerollFails++;
      failures.push(`reroll ${host.id} audit ${check.issues[0]}`);
    }
    if (check.count && signature === previous) {
      rerollFails++;
      failures.push(`reroll ${host.id} repeated ${signature}`);
    }
    signatures.add(signature);
    previous = signature;
    item = { ...item, seed: nextStylingSeed(item, host.local, 5) };
  }
  const need = Math.min(4, signatures.size + 3);
  if (signatures.size < 2 && signatures.size > 0) {
    rerollFails++;
    failures.push(`reroll ${host.id} only ${signatures.size} distinct stylings`);
  }
}

console.log(JSON.stringify({
  itemsChecked: after.items,
  placementsChecked: after.placements,
  placementFailures: after.failures,
  gapFailures: after.gapFailures,
  rerollHosts,
  rerollFails,
  failureSamples: failures.slice(0, 30),
}, null, 2));

if (after.failures || after.gapFailures || rerollFails) process.exit(1);
