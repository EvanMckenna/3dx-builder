import { catalogueCoverage, buildCatalogue } from "../js/catalogue.js";
import { generateItem, defaultItem } from "../js/generate.js";
import { packItem } from "../js/pack.js";

const report = catalogueCoverage();
const entries = buildCatalogue();
const broken = [];
for (const entry of entries) {
  if (["wall", "room", "square", "l", "octagon", "triangle", "halfwall", "paint-floor", "tiles", "planks", "roof-short", "roof-mid", "roof-tall", "roof-double", "door", "door-glass", "window", "skirting", "trim-cornice", "cornice", "platform", "foundation", "foundation-trim", "sunken"].includes(entry.type)) continue;
  const objects = generateItem({ ...defaultItem(entry.type, 0, 0), livedIn: 0 });
  if (!objects?.length && !packItem(entry.type)) broken.push(entry.type);
}
console.log(JSON.stringify({ ...report, broken }, null, 2));
if (!report.ok || broken.length) process.exit(1);
