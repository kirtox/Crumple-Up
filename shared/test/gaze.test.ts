import { describe, expect, it } from "vitest";
import { BOSS_FOV, BOSS_INSPECT, BOSS_SEAT, BOSS_SWEEP, SEATS, WORLD_H, WORLD_W, bossGaze, bossSees } from "../src";

const FRONT = Math.PI / 2;
const deg = (r: number) => (r * 180) / Math.PI;

describe("boss field of view", () => {
  it("is 120 degrees wide and he turns his head by less than the FOV", () => {
    expect(deg(BOSS_FOV)).toBeCloseTo(120);
    expect(BOSS_SWEEP).toBeGreaterThan(0);
    expect(BOSS_SWEEP).toBeLessThan(BOSS_FOV / 2 + 0.01);
  });
});

describe("bossGaze", () => {
  it("starts and ends facing straight ahead (+y)", () => {
    expect(bossGaze(0, 1)).toBeCloseTo(FRONT);
    expect(bossGaze(BOSS_INSPECT, 1)).toBeCloseTo(FRONT);
    expect(bossGaze(0, -1)).toBeCloseTo(FRONT);
  });

  it("turns to one side first, then the other, and passes through the front in the middle", () => {
    expect(bossGaze(BOSS_INSPECT / 4, 1)).toBeCloseTo(FRONT + BOSS_SWEEP);
    expect(bossGaze(BOSS_INSPECT / 2, 1)).toBeCloseTo(FRONT);
    expect(bossGaze((BOSS_INSPECT * 3) / 4, 1)).toBeCloseTo(FRONT - BOSS_SWEEP);
  });

  it("dir = -1 mirrors dir = 1", () => {
    for (const t of [0.3, 1, 1.7, 2.6, 3.9]) {
      expect(bossGaze(t, -1) - FRONT).toBeCloseTo(-(bossGaze(t, 1) - FRONT));
    }
  });

  it("never turns more than BOSS_SWEEP from the front", () => {
    for (let t = 0; t <= BOSS_INSPECT; t += 0.05) {
      expect(Math.abs(bossGaze(t, 1) - FRONT)).toBeLessThanOrEqual(BOSS_SWEEP + 1e-9);
    }
  });

  it("clamps elapsed time outside the inspection", () => {
    expect(bossGaze(-5, 1)).toBeCloseTo(bossGaze(0, 1));
    expect(bossGaze(99, 1)).toBeCloseTo(bossGaze(BOSS_INSPECT, 1));
  });
});

describe("bossSees", () => {
  const at = (angle: number, r = 5) => ({ x: BOSS_SEAT.x + Math.cos(angle) * r, y: BOSS_SEAT.y + Math.sin(angle) * r });

  it("sees what is straight ahead", () => {
    const p = at(FRONT);
    expect(bossSees(FRONT, p.x, p.y)).toBe(true);
  });

  it("sees up to 60 degrees to either side but not beyond", () => {
    for (const side of [-1, 1]) {
      const inside = at(FRONT + side * (BOSS_FOV / 2 - 0.02));
      const outside = at(FRONT + side * (BOSS_FOV / 2 + 0.02));
      expect(bossSees(FRONT, inside.x, inside.y)).toBe(true);
      expect(bossSees(FRONT, outside.x, outside.y)).toBe(false);
    }
  });

  it("does not see behind him", () => {
    const p = at(-FRONT);
    expect(bossSees(FRONT, p.x, p.y)).toBe(false);
  });

  it("handles angle wrap-around", () => {
    const p = at(Math.PI - 0.1);
    expect(bossSees(-Math.PI + 0.1, p.x, p.y)).toBe(true);
    expect(bossSees(Math.PI + 0.1, p.x, p.y)).toBe(true);
  });

  it("does not depend on distance", () => {
    const near = at(FRONT + 0.3, 1);
    const far = at(FRONT + 0.3, 15);
    expect(bossSees(FRONT, near.x, near.y)).toBe(true);
    expect(bossSees(FRONT, far.x, far.y)).toBe(true);
  });

  it("looking straight ahead misses the far corner seats of the first row", () => {
    expect(bossSees(FRONT, SEATS[0].x, SEATS[0].y)).toBe(false);
    expect(bossSees(FRONT, SEATS[5].x, SEATS[5].y)).toBe(false);
  });

  it("every seat is seen at some moment of the sweep (either direction)", () => {
    for (const dir of [1, -1]) {
      SEATS.forEach((s, i) => {
        let seen = false;
        for (let t = 0; t <= BOSS_INSPECT; t += 0.02) if (bossSees(bossGaze(t, dir), s.x, s.y)) seen = true;
        expect(seen, `seat ${i} dir ${dir}`).toBe(true);
      });
    }
  });

  it("the first and last seat of the first row are never seen at the same time", () => {
    for (let t = 0; t <= BOSS_INSPECT; t += 0.02) {
      const g = bossGaze(t, 1);
      expect(bossSees(g, SEATS[0].x, SEATS[0].y) && bossSees(g, SEATS[5].x, SEATS[5].y)).toBe(false);
    }
  });

  it("the sweep stays inside the world, so every seat lies within the room", () => {
    for (const s of SEATS) {
      expect(s.x).toBeLessThan(WORLD_W);
      expect(s.y).toBeLessThan(WORLD_H);
    }
  });
});
