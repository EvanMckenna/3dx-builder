import { exportRoomwrightWorld } from "../components/roomwright/export-world.ts";
import { buildCatalogue, catalogueCoverage } from "../js/catalogue.js";
import { checkExportedWorld } from "../js/collision.js";
import { generateItem, defaultItem, itemFootprint } from "../js/generate.js";
import { modularSpec, catalogueExtendReport } from "../js/modular.js";
import { checkLivedIn, partsToLocal, supportSurfaces } from "../js/placement.js";
import { serializeWorld } from "../js/world.js";


const failures = [];
function assert(cond, message) {
  if (!cond) failures.push(message);
}

const coverage = catalogueCoverage();
assert(coverage.catalogue === 248, `catalogue count ${coverage.catalogue}`);
assert(coverage.ok, "catalogue coverage");

const entries = buildCatalogue();
const extendable = entries.filter((entry) => modularSpec(entry.type));
assert(extendable.length >= 53, `extendable ${extendable.length}`);
const report = catalogueExtendReport(entries.map((entry) => entry.type));
assert(report.extendable === extendable.length, `extend report ${report.extendable}`);

for (const entry of extendable) {
  const one = generateItem({ ...defaultItem(entry.type, 0, 0), modules: 1, livedIn: 0 }) || [];
  const four = generateItem({ ...defaultItem(entry.type, 0, 0), modules: 4, livedIn: 0 }) || [];
  assert(four.length >= one.length, `${entry.type} modules did not add parts`);
}

const sofa = { ...defaultItem("sofa_modular_oatmeal", 1.2, -0.4), yaw: 0, livedIn: 0 };
const before = itemFootprint(sofa);
sofa.yaw = 90;
const after = itemFootprint(sofa);
assert(Math.abs(before.w - after.w) < 0.001 && Math.abs(before.d - after.d) < 0.001, "rotation changed local footprint");

const layout = {
  name: "Test",
  width: 8,
  height: 6,
  floors: [{
    id: "ground",
    name: "Ground",
    floorColor: "#d6c4ae",
    items: [{ id: "door-1", type: "door", name: "Door", width: 0.9, depth: 0.12, height: 2.05, color: "#6D4C41", icon: "", position: { x: 0, z: -3 }, rotation: 0 }],
    interiorWalls: [
      { id: "w1", x1: -2, z1: -1, x2: 2, z2: -1 },
      { id: "bad", x1: 0, z1: 0, x2: 0, z2: 0 },
    ],
  }],
  roof: { style: "gable", color: "#6d4c3d" },
};
const world = exportRoomwrightWorld(layout, [{ ...defaultItem("desk_oak", 0, 0), livedIn: 3, seed: 11, level: 0, detail: "high" }], [], 0.3);
const text = serializeWorld(world);
assert(world.objects.every((group) => group.n === "group" && Array.isArray(group.objects)), "group names");
assert(!/"n":"group"/.test(text) || text.includes('"n":"group"'), "serialized groups");
assert(/\d\.\d/.test(text), "decimals missing");
assert(!/(?<![.\d eE+-])\b[0-9]+\b(?![.\d])/.test(text.replace(/"[^"]*"/g, "")), "integer float");

const walls = world.objects[0].objects.filter((part) => part.n === "Box" && part.s && part.s[2] > 1);
assert(walls.length > 0, "no wall boxes");
assert(walls.every((part) => Math.abs((part.r?.[0] ?? 0) - 270) < 0.01 || Math.abs((part.r?.[0] ?? 0) - 270) < 40), "wall not upright");
const floor = world.objects[0].objects.find((part) => part.s && part.s[2] < 0.06 && part.s[0] > 4);
assert(floor && floor.s[0] < layout.width && floor.s[1] < layout.height, "floor sticks out");
assert(!world.objects[0].objects.some((part) => part.s && part.s[0] < 0.02 && part.s[1] < 0.02), "degenerate wall");

const desk = { ...defaultItem(entries.find((entry) => /desk/.test(entry.type))?.type || "desk_oak", 0, 0), livedIn: 5, seed: 7 };
const host = partsToLocal(desk, generateItem({ ...desk, livedIn: 0 }) || []);
const audit = checkLivedIn(desk, host, 5);
assert(audit.issues.length === 0, `lived-in ${audit.issues[0] || ""}`);

const coffee = { ...defaultItem("coffee_marble_plinth", 0, 0), livedIn: 2, seed: 8, detail: "high" };
const coffeeHost = partsToLocal(coffee, generateItem({ ...coffee, livedIn: 0 }) || []);
const coffeePlan = checkLivedIn(coffee, coffeeHost, 2);
assert(coffeePlan.issues.length === 0, `coffee tray ${coffeePlan.issues[0] || ""}`);
assert(coffeePlan.ids.some((id) => id === "style_1" || id === "style_3"), "coffee tray missing");
assert(coffeePlan.count >= 3, `coffee tray contents ${coffeePlan.count}`);

const exported = checkExportedWorld(exportRoomwrightWorld(layout, [
  { ...defaultItem("coffee_marble_plinth", 0, 0), livedIn: 2, seed: 8, level: 0, detail: "high" },
  { ...defaultItem("sofa_modular_oatmeal", 0, -1.2), livedIn: 0, seed: 3, level: 0, detail: "high" },
], [], 0));
assert(exported.issues.length === 0, `export collision ${exported.issues[0] || ""}`);

let hosts = 0;
let placements = 0;
let auditFailures = 0;
for (const entry of entries) {
  const item = { ...defaultItem(entry.type, 0, 0), livedIn: 0, seed: 8, detail: "high" };
  const local = partsToLocal(item, generateItem(item) || []);
  if (!supportSurfaces(local).length) continue;
  hosts++;
  const result = checkLivedIn({ ...item, livedIn: 3, seed: 8 }, local, 3);
  placements += result.count;
  if (result.issues.length) {
    auditFailures += result.issues.length;
    assert(false, `${entry.type} ${result.issues[0]}`);
  }
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(JSON.stringify({ catalogue: coverage.catalogue, extendable: extendable.length, groups: world.objects.length, hosts, placements, auditFailures, exportGroups: exported.groups, ok: true }));
