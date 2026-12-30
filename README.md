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
5. Buy mode — click a house room or the Architecture / Lighting marks, then place a catalogue tile. Living includes the v4 L sofa, linen sofa, curved sofa, marble table, TV wall, and high/low bookcase. Architecture holds the mezzanine, stone stair, and platform steps. Lighting holds the tray ceiling, which fits the selected room. Search and **Filter items** narrow the tile grid.
6. Select a piece to drag it. The floating widget rotates it. **R** rotates 90°, **, / .** rotate 45°, **9 / 0** raise and lower. Drag the accent handle to widen. Hold **Alt** for free placement; **F5** cycles grid snap.
7. Select a room to show a white outline and wall arrows. Drag an arrow to push or pull that wall. Drag the room to move it with its furniture. **Ctrl-drag** along a wall deletes that wall.
8. **Page Up / Page Down** or the wall-view button cycles walls up, cutaway, and walls down.
9. Paint, eyedropper (**E**), platforms, floor levels, undo/redo, and the sledgehammer sit on the top pill.
10. The floating card holds lived-in, High/Low detail, style, material, floor pattern, door swing, and hinge.
11. **Export .world** — **Merge into my world** is the main path: load your existing `.world` and the build is appended, keeping that file’s respawn, ambient and weather. The dialog shows the exported bounds and centre. A standalone download writes the villa header (`respawn.r` as a scalar, `oceanlevel` 0.0) and places the respawn just in front of the build. **Download test cube** writes one 1 m box at the chosen origin.
12. **Import** — load an existing `.world` as grey reference boxes.

**Ctrl+Z / Ctrl+Y** undo and redo. **Delete** removes the selection. Add `?demo=living` to open the furnished preset.

## Pivot rules used on export

Every primitive goes through `js/transform.js`.

- Upright pose `r = [270, yaw, 0]`, local Z up.
- Box, BoxCh, BoxSoft1, Cylinder, and Sphere pivot at local `(0,0,0)` and grow along local `+Z`.
- `p = [centre_x, bottom_y, centre_z]`, `s = [width, depth, height]`.
- Positive yaw turns local `+X` toward world `−Z`.
- Tint is always `c = [1,1,1]`. Colour comes from plain materials.
- One `sofa_ph` per sofa, `y = floor + 0.06`, yawed so its long axis follows the seat.

## Project layout

```
index.html
css/app.css
js/transform.js   pivot helper
js/generate.js    rooms, floors, furniture, openings
js/v4items.js     v4 parametric furniture and architecture
js/viewport.js    Three.js view
js/world.js       export / import
js/app.js         tools, history, UI
```
