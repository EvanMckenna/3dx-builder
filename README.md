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

1. **Room** — drag a rectangle. Walls are 2.8 m high and 0.15 m thick. The floor fills with individual planks.
2. **Custom room** — click corners, then double-click to close.
3. **Door / Window** — click a wall. The wall splits around the opening and gets board architraves.
4. Catalogue — click Bookshelf, Sofa, Coffee table, or Rug, then click the floor.
5. Select a piece to drag it. **R** rotates 90°, **, / .** rotate 45°, **9 / 0** raise and lower. Drag the gold handle to widen. Hold **Alt** for free placement; **F5** cycles grid snap.
6. Select a room to show wall handles. Drag a handle to push or pull that wall. Drag the room to move it with its furniture. **Ctrl-drag** along a wall deletes that wall.
7. **Page Up / Page Down** or the Walls button cycles walls up, cutaway, and walls down.
8. Paint, eyedropper (**E**), platforms, floor levels, and the furnished Living room preset are on the toolbar and catalogue.
9. The inspector holds the lived-in slider, High/Low detail, floor pattern, door swing, and hinge.
10. **Export .world** — enter an origin (for example your world’s respawn). Each room and item is its own group.
11. **Import** — load an existing `.world` as grey reference boxes.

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
js/viewport.js    Three.js view
js/world.js       export / import
js/app.js         tools, history, UI
```
