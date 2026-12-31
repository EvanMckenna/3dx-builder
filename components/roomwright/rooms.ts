export type WallSeg = { id: string; x1: number; z1: number; x2: number; z2: number };

export type Rect = { x0: number; z0: number; x1: number; z1: number };

const MIN_WALL = 0.22;

function len(wall: WallSeg): number {
  return Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1);
}

/** Keep the parts of a wall that sit outside a new room, so nothing runs through it. */
export function clipWallOutsideRect(wall: WallSeg, rect: Rect): WallSeg[] {
  const x0 = Math.min(rect.x0, rect.x1);
  const x1 = Math.max(rect.x0, rect.x1);
  const z0 = Math.min(rect.z0, rect.z1);
  const z1 = Math.max(rect.z0, rect.z1);
  const dx = wall.x2 - wall.x1;
  const dz = wall.z2 - wall.z1;
  const hits = [0, 1];
  const consider = (t: number) => {
    if (t > 0.001 && t < 0.999) hits.push(t);
  };
  if (Math.abs(dx) > 1e-6) {
    consider((x0 - wall.x1) / dx);
    consider((x1 - wall.x1) / dx);
  }
  if (Math.abs(dz) > 1e-6) {
    consider((z0 - wall.z1) / dz);
    consider((z1 - wall.z1) / dz);
  }
  hits.sort((a, b) => a - b);
  const kept: WallSeg[] = [];
  for (let i = 0; i < hits.length - 1; i++) {
    const a = hits[i] ?? 0;
    const b = hits[i + 1] ?? 1;
    if (b - a < 0.01) continue;
    const mx = wall.x1 + dx * ((a + b) / 2);
    const mz = wall.z1 + dz * ((a + b) / 2);
    const inside = mx > x0 + 0.02 && mx < x1 - 0.02 && mz > z0 + 0.02 && mz < z1 - 0.02;
    if (inside) continue;
    const piece: WallSeg = {
      id: `${wall.id}-k${i}`,
      x1: wall.x1 + dx * a,
      z1: wall.z1 + dz * a,
      x2: wall.x1 + dx * b,
      z2: wall.z1 + dz * b,
    };
    if (len(piece) >= MIN_WALL) kept.push(piece);
  }
  if (kept.length === 1 && Math.abs(len(kept[0]!) - len(wall)) < 0.02) {
    return [{ ...wall }];
  }
  return kept;
}

export function roomEdges(rect: Rect, stamp: string): WallSeg[] {
  const x0 = Math.min(rect.x0, rect.x1);
  const x1 = Math.max(rect.x0, rect.x1);
  const z0 = Math.min(rect.z0, rect.z1);
  const z1 = Math.max(rect.z0, rect.z1);
  return [
    { id: `room-${stamp}-0`, x1: x0, z1: z0, x2: x1, z2: z0 },
    { id: `room-${stamp}-1`, x1: x1, z1: z0, x2: x1, z2: z1 },
    { id: `room-${stamp}-2`, x1: x1, z1: z1, x2: x0, z2: z1 },
    { id: `room-${stamp}-3`, x1: x0, z1: z1, x2: x0, z2: z0 },
  ];
}

export function curvePoints(
  a: { x: number; z: number },
  b: { x: number; z: number },
  bulge: { x: number; z: number },
  segments = 28,
): { x: number; z: number }[] {
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const span = Math.hypot(dx, dz) || 1;
  const nx = -dz / span;
  const nz = dx / span;
  const side = (bulge.x - mx) * nx + (bulge.z - mz) * nz;
  const points: { x: number; z: number }[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const bend = Math.sin(Math.PI * t) * side;
    points.push({ x: a.x + dx * t + nx * bend, z: a.z + dz * t + nz * bend });
  }
  return points;
}

export function curveWalls(
  a: { x: number; z: number },
  b: { x: number; z: number },
  bulge: { x: number; z: number },
  stamp: string,
): WallSeg[] {
  const points = curvePoints(a, b, bulge, 48);
  const walls: WallSeg[] = [];
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const point = points[i]!;
    const ox = point.x - prev.x;
    const oz = point.z - prev.z;
    const span = Math.hypot(ox, oz) || 1;
    walls.push({
      id: `curve-${stamp}-${i}`,
      x1: prev.x - (ox / span) * 0.01,
      z1: prev.z - (oz / span) * 0.01,
      x2: point.x + (ox / span) * 0.01,
      z2: point.z + (oz / span) * 0.01,
    });
  }
  return walls;
}

/** Drop curve chords whose midpoint lands on an existing wall. */
export function curveClearOfWalls(chords: WallSeg[], walls: readonly WallSeg[]): WallSeg[] {
  return chords.filter((chord) => {
    const mx = (chord.x1 + chord.x2) / 2;
    const mz = (chord.z1 + chord.z2) / 2;
    return !walls.some((wall) => distanceToSegment(mx, mz, wall) < 0.12);
  });
}

export function distanceToSegment(x: number, z: number, wall: WallSeg): number {
  const dx = wall.x2 - wall.x1;
  const dz = wall.z2 - wall.z1;
  const span = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - wall.x1) * dx + (z - wall.z1) * dz) / span));
  return Math.hypot(x - (wall.x1 + dx * t), z - (wall.z1 + dz * t));
}

export type FloorRect = { x: number; z: number; w: number; d: number };

/** Floors only in cells enclosed by walls, merged into rectangles. */
export function enclosedFloors(walls: readonly WallSeg[], lotW: number, lotD: number, cell = 0.2): FloorRect[] {
  if (walls.length === 0) return [];
  const cols = Math.max(1, Math.round(lotW / cell));
  const rows = Math.max(1, Math.round(lotD / cell));
  const blocked = new Uint8Array(cols * rows);
  const mark = (x: number, z: number) => {
    const c = Math.floor((x + lotW / 2) / cell);
    const r = Math.floor((z + lotD / 2) / cell);
    if (c >= 0 && r >= 0 && c < cols && r < rows) blocked[r * cols + c] = 1;
  };
  for (const wall of walls) {
    const span = len(wall);
    const steps = Math.max(1, Math.ceil(span / (cell * 0.45)));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      mark(wall.x1 + (wall.x2 - wall.x1) * t, wall.z1 + (wall.z2 - wall.z1) * t);
    }
  }
  const outside = new Uint8Array(cols * rows);
  const queue: number[] = [];
  const push = (c: number, r: number) => {
    if (c < 0 || r < 0 || c >= cols || r >= rows) return;
    const i = r * cols + c;
    if (outside[i] || blocked[i]) return;
    outside[i] = 1;
    queue.push(i);
  };
  for (let c = 0; c < cols; c++) {
    push(c, 0);
    push(c, rows - 1);
  }
  for (let r = 0; r < rows; r++) {
    push(0, r);
    push(cols - 1, r);
  }
  while (queue.length) {
    const i = queue.pop()!;
    const c = i % cols;
    const r = (i - c) / cols;
    push(c + 1, r);
    push(c - 1, r);
    push(c, r + 1);
    push(c, r - 1);
  }
  const used = new Uint8Array(cols * rows);
  const rects: FloorRect[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (used[i] || outside[i] || blocked[i]) continue;
      let c1 = c;
      while (c1 + 1 < cols && !used[r * cols + c1 + 1] && !outside[r * cols + c1 + 1] && !blocked[r * cols + c1 + 1]) c1++;
      let r1 = r;
      grow: while (r1 + 1 < rows) {
        for (let cc = c; cc <= c1; cc++) {
          const j = (r1 + 1) * cols + cc;
          if (used[j] || outside[j] || blocked[j]) break grow;
        }
        r1++;
      }
      for (let rr = r; rr <= r1; rr++) {
        for (let cc = c; cc <= c1; cc++) used[rr * cols + cc] = 1;
      }
      const w = (c1 - c + 1) * cell;
      const d = (r1 - r + 1) * cell;
      if (w < 0.35 || d < 0.35) continue;
      rects.push({
        x: -lotW / 2 + (c + (c1 - c + 1) / 2) * cell,
        z: -lotD / 2 + (r + (r1 - r + 1) / 2) * cell,
        w: w + 0.22,
        d: d + 0.22,
      });
    }
  }
  return rects;
}

/** Axis-aligned room whose walls contain the point, if the click landed inside one. */
export function roomAt(walls: readonly WallSeg[], x: number, z: number): Rect | null {
  const xs = new Set<number>();
  const zs = new Set<number>();
  for (const wall of walls) {
    if (wall.id.startsWith("curve-")) continue;
    if (Math.abs(wall.x1 - wall.x2) < 0.05) xs.add(Math.round(((wall.x1 + wall.x2) / 2) * 20) / 20);
    if (Math.abs(wall.z1 - wall.z2) < 0.05) zs.add(Math.round(((wall.z1 + wall.z2) / 2) * 20) / 20);
  }
  const xList = [...xs].sort((a, b) => a - b);
  const zList = [...zs].sort((a, b) => a - b);
  for (let i = 0; i < xList.length - 1; i++) {
    for (let j = 0; j < zList.length - 1; j++) {
      const x0 = xList[i]!;
      const x1 = xList[i + 1]!;
      const z0 = zList[j]!;
      const z1 = zList[j + 1]!;
      if (x <= x0 + 0.05 || x >= x1 - 0.05 || z <= z0 + 0.05 || z >= z1 - 0.05) continue;
      const covers = (ax: number, az: number, bx: number, bz: number) =>
        walls.some((wall) => distanceToSegment((ax + bx) / 2, (az + bz) / 2, wall) < 0.12);
      if (covers(x0, z0, x1, z0) && covers(x1, z0, x1, z1) && covers(x1, z1, x0, z1) && covers(x0, z1, x0, z0)) {
        return { x0, z0, x1, z1 };
      }
    }
  }
  return null;
}

export function surfaceHeight(type: string): number {
  if (/island|counter|desk/.test(type)) return 0.9;
  if (/shelf|bookcase|sideboard/.test(type)) return 1.05;
  if (/nightstand|console/.test(type)) return 0.56;
  if (/table|coffee/.test(type)) return 0.42;
  return 0.42;
}
