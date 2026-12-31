import { checkPiece, summarize } from "../js/check_gaps.js";
import { defaultItem, generateItem } from "../js/generate.js";
import { HERO_TYPES, heroDefaults } from "../js/hero.js";

const types = [...HERO_TYPES, "sofa"];
const widths = [null, "min", "max"];
let failed = 0;
let checked = 0;

for (const type of types) {
  const base = defaultItem(type === "sofa" ? "sofa" : type, 0, 0);
  const defs = heroDefaults(type === "sofa" ? "linensofa" : type);
  const w0 = base.width || defs.width || 1.2;
  const samples = [
    { ...base, width: w0, livedIn: 0, detail: "high" },
    { ...base, width: Math.max(0.8, w0 * 0.75), livedIn: 3, detail: "high" },
    { ...base, width: w0 * 1.25, livedIn: 5, detail: "low" },
    { ...base, width: w0, livedIn: 5, detail: "high", seed: 42 },
  ];
  for (const item of samples) {
    const objs = generateItem(item);
    const res = checkPiece(objs);
    const sum = summarize(res);
    checked++;
    if (!sum.ok) {
      failed++;
      console.log(
        `FAIL ${type} w=${item.width} lived=${item.livedIn} detail=${item.detail} parts=${sum.parts} float=${sum.floaters} thin=${sum.thin} near=${sum.near}`,
      );
      for (const kind of ["floater", "thin", "near_miss"]) {
        for (const it of res[kind].slice(0, 4)) {
          console.log(`   ${kind} ${it.n} p=${JSON.stringify(it.p)} s=${JSON.stringify(it.s)} gap=${it.nearest_gap_mm}mm`);
        }
      }
    }
  }
}

console.log(`checked ${checked}, failed ${failed}`);
if (failed) process.exit(1);
