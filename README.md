# Roomwright

A static, browser-based room builder for 3DXChat. Draw rooms, place lived-in furniture made from the game’s primitives, and export a `.world` file to Merge into an existing world.

No server and no build step. Three.js loads from a CDN import map.

## Run locally

ES modules cannot load from `file://`. Serve the folder:

```bash
python3 -m http.server 8080
```

Open [http://localhost:8080](http://localhost:8080).

## Deploy to GitHub Pages

1. Push this repository to GitHub.
2. In the repo settings, open **Pages**.
3. Set the source to **Deploy from a branch**, branch `main`, folder `/` (root).
4. Save. The site is the repository root: `index.html`, `css/`, and `js/`.

All asset paths are relative, so the same files work at `https://<user>.github.io/<repo>/`.

## Using the builder

The editor uses a full-bleed 3D view with a bottom catalogue, a centred tool pill, and floating selection cards.

1. **Build / Buy** — switch modes at the top right. In Build, click parts of the house picker to choose walls, floors, roof, openings, platforms, trim, or foundation. Hovering a part highlights it.
2. **Room** — drag a rectangle. Walls are 2.8 m high and 0.15 m thick. The floor fills with individual planks. Half-wall rooms use a lower wall height.
3. **Wall tool** — click corners, then double-click to close. Preset square, L, octagon, and triangle rooms drop from the catalogue.
4. **Door / Window** — click a wall. The wall splits around the opening and gets board architraves.
5. Buy mode — click a house room or the Lighting mark, then place a hero catalogue tile. Living includes the channel L sofa, linen sofa, atrium sofa, bouclé chair, marble coffee table, and slat TV wall. Kitchen holds the island, run, dining table, and sideboard. Bedroom holds the king bed, nightstands, and bench. Build mode holds the atrium tools: curved mezzanine, floating stair, LED cove, feature wall, fluted glass, and TV/fire wall. There is no furnished room preset. Search and **Filter items** narrow the tile grid.
6. Select a piece to drag it. The floating widget rotates it. **R** rotates 90°, **, / .** rotate 45°, **9 / 0** raise and lower. Drag the accent handle to widen. Hold **Alt** for free placement; **F5** cycles grid snap.
7. Select a room to show a white outline and wall arrows. Drag an arrow to push or pull that wall. Drag the room to move it with its furniture. **Ctrl-drag** along a wall deletes that wall.
8. **Page Up / Page Down** or the wall-view button cycles walls up, cutaway, and walls down.
9. Paint, eyedropper (**E**), platforms, floor levels, undo/redo, and the sledgehammer sit on the top pill.
10. Selecting a piece eases the camera in. The floating card holds the Lived-in slider (0–5), Reroll, High/Low detail, tint, material, and width. Width adds sofa cushions, dining chairs, cabinet bays, and kitchen modules. A glass door wider than 1.25 m becomes a double door. Add `?dev=1` to run the gap checker.
11. **Export .world** — enter an origin (for example your world’s respawn). Each room and item is its own group.
12. **Import** — load an existing `.world` as grey reference boxes.

**Ctrl+Z / Ctrl+Y** undo and redo. **Delete** removes the selection. The scene, including each item’s lived-in level and styling seed, is kept in the browser and in a Roomwright `.world` export.

## Pivot rules used on export

Every primitive goes through `js/transform.js`.

- Upright pose `r = [270, yaw, 0]`, local Z up.
- Box, BoxCh, BoxSoft1, Cylinder, and Sphere pivot at local `(0,0,0)` and grow along local `+Z`.
- `p = [centre_x, bottom_y, centre_z]`, `s = [width, depth, height]`.
- Positive yaw turns local `+X` toward world `−Z`.
- Hero pieces may tint plain materials. Dark tints are avoided.
- Lights export as `Light90`, `LightP`, and `Light45` with uniform scale. Sit and bed triggers export as `sofa_ph`, `chair_ph`, and `bed_ph`.
- One `sofa_ph` per sofa, `y = floor + 0.06`, yawed so its long axis follows the seat.

## Project layout

```
index.html
css/app.css
js/transform.js   pivot helper
js/generate.js    rooms, floors, furniture, openings
js/hero.js        hero catalogue, stretch rules, architecture tools
js/accessories.js lived-in accessory pools
js/check_gaps.js  floater, thin-strip, and seam checker
js/v4items.js     earlier parametric pieces kept as fallbacks
js/viewport.js    Three.js view
js/world.js       export / import
js/app.js         tools, history, UI
```
