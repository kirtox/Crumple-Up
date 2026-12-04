import { describe, expect, it } from "vitest";
import {
  BOSS_DESK,
  BOSS_DOOR,
  BOSS_SEAT,
  FURN_RADIUS,
  OBSTACLES,
  SEATS,
  SEAT_COLS,
  SEAT_KINDS,
  SEAT_ROWS,
  WORLD_H,
  WORLD_W,
  bossWalkPos,
  resolveCircle,
} from "../src";

describe("bossWalkPos", () => {
  it("starts at the door and ends at the boss seat", () => {
    expect(bossWalkPos(0)).toEqual({ x: BOSS_DOOR.x, y: BOSS_DOOR.y });
    expect(bossWalkPos(1)).toEqual({ x: BOSS_SEAT.x, y: BOSS_SEAT.y });
  });

  it("clamps p outside 0..1", () => {
    expect(bossWalkPos(-3)).toEqual(bossWalkPos(0));
    expect(bossWalkPos(7)).toEqual(bossWalkPos(1));
  });

  it("walks along the side wall first, then along the back wall", () => {
    const corner = { x: BOSS_DOOR.x, y: BOSS_SEAT.y };
    const l1 = BOSS_SEAT.y - BOSS_DOOR.y;
    const l2 = BOSS_DOOR.x - BOSS_SEAT.x;
    const pCorner = l1 / (l1 + l2);

    const early = bossWalkPos(pCorner / 2);
    expect(early.x).toBe(BOSS_DOOR.x);
    expect(early.y).toBeGreaterThan(BOSS_DOOR.y);
    expect(early.y).toBeLessThan(corner.y);

    const at = bossWalkPos(pCorner);
    expect(at.x).toBeCloseTo(corner.x);
    expect(at.y).toBeCloseTo(corner.y);

    const late = bossWalkPos((pCorner + 1) / 2);
    expect(late.y).toBe(BOSS_SEAT.y);
    expect(late.x).toBeLessThan(BOSS_DOOR.x);
    expect(late.x).toBeGreaterThan(BOSS_SEAT.x);
  });

  it("moves at a constant speed", () => {
    const n = 40;
    let prev = bossWalkPos(0);
    const steps: number[] = [];
    for (let i = 1; i <= n; i++) {
      const cur = bossWalkPos(i / n);
      steps.push(Math.hypot(cur.x - prev.x, cur.y - prev.y));
      prev = cur;
    }
    // 轉角那一步會略短,其他步長都一樣
    const max = Math.max(...steps);
    const regular = steps.filter((s) => Math.abs(s - max) < 1e-9);
    expect(regular.length).toBeGreaterThanOrEqual(n - 2);
    expect(Math.min(...steps)).toBeGreaterThan(0);
  });

  it("never enters the boss desk", () => {
    for (let i = 0; i <= 100; i++) {
      const p = bossWalkPos(i / 100);
      const inside = p.x > BOSS_DESK.x0 && p.x < BOSS_DESK.x1 && p.y > BOSS_DESK.y0 && p.y < BOSS_DESK.y1;
      expect(inside).toBe(false);
    }
  });
});

describe("layout", () => {
  it("has a full seat grid inside the world", () => {
    expect(SEATS).toHaveLength(SEAT_COLS * SEAT_ROWS);
    for (const s of SEATS) {
      expect(s.x).toBeGreaterThan(0);
      expect(s.x).toBeLessThan(WORLD_W);
      expect(s.y).toBeGreaterThan(0);
      expect(s.y).toBeLessThan(WORLD_H);
    }
  });

  it("assigns exactly one boss seat kind", () => {
    expect(SEAT_KINDS).toHaveLength(SEATS.length);
    expect(SEAT_KINDS.filter((k) => k === "boss")).toHaveLength(1);
  });

  it("puts the boss desk in front of the boss seat, behind the first row", () => {
    expect(BOSS_DESK.y0).toBeGreaterThan(BOSS_SEAT.y);
    expect(BOSS_DESK.x0).toBeLessThan(BOSS_SEAT.x);
    expect(BOSS_DESK.x1).toBeGreaterThan(BOSS_SEAT.x);
    const firstRowY = SEATS[0].y;
    expect(BOSS_DESK.y1).toBeLessThan(firstRowY + 0.45);
  });
});

describe("obstacles", () => {
  it("includes the boss desk", () => {
    expect(OBSTACLES.some((o) => o.x0 === BOSS_DESK.x0 && o.y0 === BOSS_DESK.y0 && o.x1 === BOSS_DESK.x1 && o.y1 === BOSS_DESK.y1 && o.h === BOSS_DESK.h)).toBe(true);
  });

  it("pushes a circle out of the boss desk", () => {
    const cx = (BOSS_DESK.x0 + BOSS_DESK.x1) / 2;
    const cy = (BOSS_DESK.y0 + BOSS_DESK.y1) / 2;
    const r = resolveCircle(cx, cy, FURN_RADIUS);
    const inside = r.x > BOSS_DESK.x0 && r.x < BOSS_DESK.x1 && r.y > BOSS_DESK.y0 && r.y < BOSS_DESK.y1;
    expect(inside).toBe(false);
  });

  it("leaves a free circle untouched", () => {
    expect(resolveCircle(10, 13, FURN_RADIUS)).toEqual({ x: 10, y: 13 });
  });

  it("keeps the boss seat itself walkable", () => {
    const r = resolveCircle(BOSS_SEAT.x, BOSS_SEAT.y, FURN_RADIUS);
    expect(r.x).toBeCloseTo(BOSS_SEAT.x);
    expect(r.y).toBeCloseTo(BOSS_SEAT.y);
  });
});
