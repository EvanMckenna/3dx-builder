import { describe, expect, it } from "vitest";
import { clipWallOutsideRect, curveWalls, enclosedFloors, roomEdges } from "./rooms";

describe("room walls", () => {
  it("removes the stretch of an old wall that runs through a new room", () => {
    const kept = clipWallOutsideRect(
      { id: "old", x1: 0, z1: -3, x2: 0, z2: 3 },
      { x0: -1.5, z0: -1, x1: 1.5, z1: 1 },
    );
    expect(kept.length).toBe(2);
    expect(kept.every((wall) => Math.abs((wall.z1 + wall.z2) / 2) > 1)).toBe(true);
  });

  it("builds a smooth curve with overlapping chords", () => {
    const walls = curveWalls({ x: -2, z: 0 }, { x: 2, z: 0 }, { x: 0, z: 1.4 }, "t");
    expect(walls.length).toBe(48);
    const mid = walls[14]!;
    expect((mid.z1 + mid.z2) / 2).toBeGreaterThan(0.6);
  });

  it("lays a floor only inside a closed room", () => {
    const floors = enclosedFloors(roomEdges({ x0: -2, z0: -1.5, x1: 2, z1: 1.5 }, "r"), 8, 8);
    expect(floors.length).toBeGreaterThan(0);
    const area = floors.reduce((sum, floor) => sum + floor.w * floor.d, 0);
    expect(area).toBeGreaterThan(6);
    expect(area).toBeLessThan(14);
  });
});
