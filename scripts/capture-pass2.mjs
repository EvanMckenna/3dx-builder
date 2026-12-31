import fs from "node:fs";
import puppeteer from "puppeteer-core";

const out = "/opt/cursor/artifacts";
fs.mkdirSync(out, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--window-size=1600,1000"],
  defaultViewport: { width: 1600, height: 1000 },
});
const page = await browser.newPage();
page.on("pageerror", (err) => console.log("ERR", err.message));

async function fresh() {
  await page.goto("http://127.0.0.1:3000/", { waitUntil: "networkidle0", timeout: 60000 });
  await page.evaluate(() => {
    localStorage.removeItem("standalone-room-organizer-layout");
    localStorage.removeItem("roomwright-items-v1");
  });
  await page.reload({ waitUntil: "networkidle0" });
  await page.waitForSelector(".rw-lot", { timeout: 45000 });
  await new Promise((r) => setTimeout(r, 2600));
}

async function canvasBox() {
  return (await page.$("canvas.pc-scene-canvas")).boundingBox();
}

async function clickText(selector, text) {
  await page.evaluate((sel, label) => {
    [...document.querySelectorAll(sel)].find((b) => (b.textContent || "").includes(label))?.click();
  }, selector, text);
  await new Promise((r) => setTimeout(r, 220));
}

async function look(px, py, pz, tx, ty, tz) {
  await page.evaluate((args) => window.__rwLook?.(...args), [px, py, pz, tx, ty, tz]);
  await new Promise((r) => setTimeout(r, 400));
}

async function wallsUp() {
  for (let i = 0; i < 4; i++) {
    await clickText(".rw-pill button", "View");
    const label = await page.$eval(".rw-view-pop", (el) => el.textContent || "").catch(() => "");
    if (label.includes("Walls up")) break;
    await clickText(".rw-pop button", "Walls");
  }
  await page.evaluate(() => {
    if (document.querySelector(".rw-view-pop")) [...document.querySelectorAll(".rw-pill button")].find((b) => (b.textContent || "").includes("View"))?.click();
  });
}

async function wallsDown() {
  for (let i = 0; i < 4; i++) {
    await clickText(".rw-pill button", "View");
    const label = await page.$eval(".rw-view-pop", (el) => el.textContent || "").catch(() => "");
    if (label.includes("Walls down")) break;
    await clickText(".rw-pop button", "Walls");
  }
  await clickText(".rw-pill button", "View");
}

const room = [
  { id: "r1", x1: -2.5, z1: -1.9, x2: 2.5, z2: -1.9 },
  { id: "r2", x1: 2.5, z1: -1.9, x2: 2.5, z2: 1.9 },
  { id: "r3", x1: 2.5, z1: 1.9, x2: -2.5, z2: 1.9 },
  { id: "r4", x1: -2.5, z1: 1.9, x2: -2.5, z2: -1.9 },
];

await fresh();
await wallsDown();
await look(7.4, 6.2, 8.2, 0, 0.2, 0);
await page.screenshot({ path: `${out}/p2-01-empty.png` });

await fresh();
let box = await canvasBox();
await clickText(".rw-pill button", "Room");
await page.mouse.move(box.x + box.width * 0.38, box.y + box.height * 0.40);
await page.mouse.down();
await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.66, { steps: 14 });
await new Promise((r) => setTimeout(r, 320));
await page.screenshot({ path: `${out}/p2-02-room-draw.png` });
await page.mouse.up();
await new Promise((r) => setTimeout(r, 1200));

await clickText(".rw-pill button", "Furnish");
box = await canvasBox();
await page.mouse.click(box.x + box.width * 0.50, box.y + box.height * 0.655);
await new Promise((r) => setTimeout(r, 450));
console.log("wall mini", await page.evaluate(() => document.querySelector(".rw-mini")?.textContent || "none"));
await page.screenshot({ path: `${out}/p2-03-wall-toolbar.png` });

await page.evaluate((walls) => {
  const next = walls.slice();
  const a = { x: -2.05, z: -0.15 };
  const b = { x: -0.15, z: -0.15 };
  const bulge = { x: -1.1, z: 1.25 };
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const span = Math.hypot(dx, dz) || 1;
  const nx = -dz / span;
  const nz = dx / span;
  const side = (bulge.x - (a.x + b.x) / 2) * nx + (bulge.z - (a.z + b.z) / 2) * nz;
  let prev = a;
  for (let i = 1; i <= 48; i++) {
    const t = i / 48;
    const bend = Math.sin(Math.PI * t) * side;
    const point = { x: a.x + dx * t + nx * bend, z: a.z + dz * t + nz * bend };
    next.push({ id: `curve-still-${i}`, x1: prev.x, z1: prev.z, x2: point.x, z2: point.z });
    prev = point;
  }
  const layout = JSON.parse(localStorage.getItem("standalone-room-organizer-layout"));
  layout.roof = { style: "none" };
  layout.floors[0].interiorWalls = next;
  localStorage.setItem("standalone-room-organizer-layout", JSON.stringify(layout));
  localStorage.setItem("roomwright-items-v1", JSON.stringify({
    foundation: 0,
    platforms: [{
      id: "plat-still",
      x: 1.15,
      z: -0.15,
      w: 1.85,
      d: 1.25,
      height: 0.5,
      level: 0,
      led: true,
      steps: true,
      railings: { north: "glass", west: "glass", east: "glass" },
    }],
    features: [],
    items: [],
  }));
}, room);
await page.reload({ waitUntil: "networkidle0" });
await page.waitForSelector(".rw-lot");
await new Promise((r) => setTimeout(r, 2800));
await look(4.4, 2.8, 4.8, 0.1, 0.45, 0.1);
await page.screenshot({ path: `${out}/p2-04-curve-platform.png` });

await page.evaluate((walls) => {
  const layout = JSON.parse(localStorage.getItem("standalone-room-organizer-layout"));
  layout.floors[0].interiorWalls = walls;
  localStorage.setItem("standalone-room-organizer-layout", JSON.stringify(layout));
  localStorage.setItem("roomwright-items-v1", JSON.stringify({
    foundation: 0,
    platforms: [{ id: "mezz-still", x: 0.15, z: -0.15, w: 2.3, d: 1.6, height: 2.35, level: 0, mezzanine: true, steps: false, railing: "glass" }],
    features: [],
    items: [],
  }));
}, room);
await page.reload({ waitUntil: "networkidle0" });
await page.waitForSelector(".rw-lot");
await new Promise((r) => setTimeout(r, 2400));
await look(4.2, 3.2, 4.6, 0.1, 1.3, -0.05);
await page.screenshot({ path: `${out}/p2-05-mezzanine.png` });

await page.evaluate((walls) => {
  const layout = JSON.parse(localStorage.getItem("standalone-room-organizer-layout"));
  layout.roof = { style: "none" };
  layout.floors[0].interiorWalls = walls;
  localStorage.setItem("standalone-room-organizer-layout", JSON.stringify(layout));
  localStorage.setItem("roomwright-items-v1", JSON.stringify({
    foundation: 0, platforms: [], features: [],
    items: [
      { id: "sofa", type: "sofa_modular_oatmeal", x: 0, z: -0.7, yaw: 0, level: 0, livedIn: 2, seed: 11, detail: "high" },
      { id: "rug", type: "rug_wool_border", x: 0, z: 0.3, yaw: 0, level: 0, livedIn: 0, seed: 3, detail: "high" },
    ],
  }));
}, room);
await page.reload({ waitUntil: "networkidle0" });
await page.waitForSelector(".rw-lot");
await new Promise((r) => setTimeout(r, 1800));
await look(3.6, 2.6, 4.2, 0, 0.6, 0);
await clickText("button", "Catalogue");
await new Promise((r) => setTimeout(r, 5000));
const tile = await page.$(".rw-tile");
if (tile) await tile.hover();
await new Promise((r) => setTimeout(r, 350));
console.log("hover", await page.evaluate(() => document.querySelector(".rw-hover")?.textContent || "none"));
console.log("thumbs", await page.evaluate(() => document.querySelectorAll(".rw-thumb").length));
await page.screenshot({ path: `${out}/p2-06-catalogue.png` });

await page.evaluate((walls) => {
  const layout = JSON.parse(localStorage.getItem("standalone-room-organizer-layout"));
  layout.roof = { style: "none" };
  layout.floors[0].interiorWalls = walls;
  localStorage.setItem("standalone-room-organizer-layout", JSON.stringify(layout));
  localStorage.setItem("roomwright-items-v1", JSON.stringify({
    foundation: 0,
    platforms: [],
    features: [],
    items: [
      { id: "sofa", type: "sofa_modular_oatmeal", x: 0, z: -0.72, yaw: 0, level: 0, livedIn: 3, seed: 11, detail: "high" },
      { id: "rug", type: "rug_wool_border", x: 0, z: 0.28, yaw: 0, level: 0, livedIn: 0, seed: 3, detail: "high" },
      { id: "coffee", type: "coffee_marble_plinth", x: 0, z: 0.32, yaw: 0, level: 0, livedIn: 5, seed: 21, detail: "high" },
      { id: "books", type: "style_12", x: -0.38, z: 0.18, yaw: 18, level: 0, livedIn: 0, seed: 4, detail: "high", baseY: 0.48 },
      { id: "vase", type: "style_19", x: 0.38, z: 0.22, yaw: 0, level: 0, livedIn: 0, seed: 7, detail: "high", baseY: 0.48 },
      { id: "mag", type: "style_58", x: 0.02, z: 0.5, yaw: -12, level: 0, livedIn: 0, seed: 2, detail: "high", baseY: 0.48 },
      { id: "plant", type: "planter_tall_cyl_bush", x: 1.9, z: -1.2, yaw: 0, level: 0, livedIn: 0, seed: 8, detail: "high" },
      { id: "plant2", type: "planter_ribbed_ceramic", x: -1.95, z: 1.15, yaw: 0, level: 0, livedIn: 0, seed: 5, detail: "high" },
      { id: "lamp", type: "globelamp", x: -1.85, z: -1.15, yaw: 0, level: 0, livedIn: 0, seed: 4, detail: "high" },
      { id: "lamp2", type: "tablelamp", x: 1.7, z: -1.15, yaw: 0, level: 0, livedIn: 0, seed: 6, detail: "high" },
      { id: "art", type: "style_61", x: -0.7, z: -1.78, yaw: 180, level: 0, livedIn: 0, seed: 2, detail: "high", baseY: 1.2 },
      { id: "art2", type: "style_61", x: 0.7, z: -1.78, yaw: 180, level: 0, livedIn: 0, seed: 3, detail: "high", baseY: 1.2 },
    ],
  }));
}, room);
await page.reload({ waitUntil: "networkidle0" });
await page.waitForSelector(".rw-lot");
await new Promise((r) => setTimeout(r, 3000));
await wallsUp();
await look(0.15, 1.42, 1.35, 0, 0.55, -0.55);
await page.screenshot({ path: `${out}/p2-07-living.png` });

await page.evaluate((walls) => {
  const layout = JSON.parse(localStorage.getItem("standalone-room-organizer-layout"));
  layout.floors[0].interiorWalls = walls;
  localStorage.setItem("standalone-room-organizer-layout", JSON.stringify(layout));
  localStorage.setItem("roomwright-items-v1", JSON.stringify({
    foundation: 0,
    platforms: [],
    features: [
      { id: "u1", kind: "utensils", x: -0.55, y: 0.92, z: 0.05, yaw: 0, level: 0 },
      { id: "c1", kind: "coffee", x: 0.45, y: 0.92, z: 0.02, yaw: 0, level: 0 },
      { id: "s1", kind: "spice", x: -0.7, y: 1.35, z: -1.72, yaw: 0, level: 0 },
      { id: "h1", kind: "shelf", x: 0.85, y: 1.25, z: -1.72, yaw: 0, level: 0 },
      { id: "l1", kind: "cove", x: 0, y: 2.35, z: -1.72, yaw: 0, level: 0 },
    ],
    items: [
      { id: "island", type: "island", x: 0, z: 0.05, yaw: 0, level: 0, livedIn: 3, seed: 9, detail: "high" },
      { id: "plant", type: "planter_ribbed_ceramic", x: 1.95, z: 1.15, yaw: 0, level: 0, livedIn: 0, seed: 4, detail: "high" },
    ],
  }));
}, room);
await page.reload({ waitUntil: "networkidle0" });
await page.waitForSelector(".rw-lot");
await new Promise((r) => setTimeout(r, 2800));
await wallsUp();
await look(0.05, 1.48, 1.4, 0, 0.95, -0.7);
await page.screenshot({ path: `${out}/p2-08-kitchen.png` });

await page.evaluate((walls) => {
  const layout = JSON.parse(localStorage.getItem("standalone-room-organizer-layout"));
  layout.roof = { style: "gable", color: "#8a4e38" };
  layout.floors[0].interiorWalls = walls;
  localStorage.setItem("standalone-room-organizer-layout", JSON.stringify(layout));
  localStorage.setItem("roomwright-items-v1", JSON.stringify({ foundation: 0, platforms: [], features: [], items: [] }));
}, room);
await page.reload({ waitUntil: "networkidle0" });
await page.waitForSelector(".rw-lot");
await new Promise((r) => setTimeout(r, 2600));
await wallsUp();
await page.evaluate(() => {
  const open = document.querySelector(".rw-view-pop");
  if (open) [...document.querySelectorAll(".rw-pill button")].find((b) => (b.textContent || "").includes("View"))?.click();
});
await new Promise((r) => setTimeout(r, 200));
await look(8.6, 4.8, 9.4, 0, 1.5, 0);
await page.screenshot({ path: `${out}/p2-09-villa.png` });

await page.evaluate((walls) => {
  const layout = JSON.parse(localStorage.getItem("standalone-room-organizer-layout"));
  layout.roof = { style: "none" };
  layout.floors[0].interiorWalls = walls;
  localStorage.setItem("standalone-room-organizer-layout", JSON.stringify(layout));
  localStorage.setItem("roomwright-items-v1", JSON.stringify({ foundation: 0, platforms: [], features: [], items: [] }));
}, room);
await page.reload({ waitUntil: "networkidle0" });
await page.waitForSelector(".rw-lot");
await new Promise((r) => setTimeout(r, 2400));
await look(1.35, 1.05, 1.15, 2.35, 0.7, 1.75);
await page.screenshot({ path: `${out}/p2-10-corner.png` });

console.log("captured");
await browser.close();
