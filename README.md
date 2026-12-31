# Roomwright

A browser room builder for 3DXChat. Draw walls and rooms, furnish them from the Roomwright catalogue, and export a `.world` file.

The editor is built on the MIT-licensed [threejs-sims-house-builder](https://github.com/ch-bas/threejs-sims-house-builder) by Bassem Chagra. See `LICENSE` and `THIRD_PARTY_NOTICES.md`.

## Run locally

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Static export

```bash
npm run build
```

The export lands in `out/`. GitHub Pages for this repo must use **GitHub Actions** as the source. The workflow in `.github/workflows/deploy.yml` builds with `basePath` `/3dx-builder` and publishes `https://evanmckenna.github.io/3dx-builder/`.

## Using the builder

1. **Room** — press, drag a rectangle, release.
2. **Wall** — press, drag, release. A stroke shorter than 0.25 m places nothing.
3. **Curve** — click A, click B, click the bulge.
4. **Platform** — click the floor.
5. Catalogue — shop by room or by function, then click the floor to place. A red ghost means the footprint hits another piece. Rugs are exempt.
6. Select a piece to set detail, lived-in styling, reroll, and modules.
7. **Export .world** writes groups named exactly `group`, with decimal numbers.

English only. Career mode, clients, budget, people, weather, street scenery, Wi-Fi and CCTV overlays, the language picker, and print/CAD export are hidden.
