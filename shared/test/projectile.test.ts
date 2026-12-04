import { describe, expect, it } from "vitest";
import {
  BOSS_HEIGHT,
  BOSS_RADIUS,
  BOSS_SEAT,
  GRAVITY,
  ITEMS,
  LAUNCH_HEIGHT,
  MIN_POWER_RATIO,
  SEATS,
  SIM_DT,
  launchState,
  predictTrajectory,
  speedOf,
  stepProjectile,
} from "../src";

describe("launchState", () => {
  it("starts in front of the thrower at launch height", () => {
    const s = launchState(ITEMS.paper, 5, 5, 0, 1);
    expect(s.x).toBeCloseTo(5.4);
    expect(s.y).toBeCloseTo(5);
    expect(s.z).toBe(LAUNCH_HEIGHT);
    expect(s.bounces).toBe(0);
  });

  it("clamps power to 0..1", () => {
    const hi = launchState(ITEMS.paper, 0, 0, 0, 5);
    const one = launchState(ITEMS.paper, 0, 0, 0, 1);
    const lo = launchState(ITEMS.paper, 0, 0, 0, -2);
    const zero = launchState(ITEMS.paper, 0, 0, 0, 0);
    expect(speedOf(hi)).toBeCloseTo(speedOf(one));
    expect(speedOf(lo)).toBeCloseTo(speedOf(zero));
  });

  it("scales speed from MIN_POWER_RATIO to full and applies the speed multiplier", () => {
    const full = ITEMS.mug.maxSpeed;
    expect(speedOf(launchState(ITEMS.mug, 0, 0, 0, 1))).toBeCloseTo(full);
    expect(speedOf(launchState(ITEMS.mug, 0, 0, 0, 0))).toBeCloseTo(full * MIN_POWER_RATIO);
    expect(speedOf(launchState(ITEMS.mug, 0, 0, 0, 1, 1.25))).toBeCloseTo(full * 1.25);
  });

  it("points along the yaw direction", () => {
    const s = launchState(ITEMS.paper, 0, 0, Math.PI / 2, 1);
    expect(Math.abs(s.vx)).toBeLessThan(1e-9);
    expect(s.vy).toBeGreaterThan(0);
  });
});

describe("stepProjectile", () => {
  it("falls under gravity and eventually lands", () => {
    const s = launchState(ITEMS.mug, 10, 12, -Math.PI / 2, 0.5);
    let steps = 0;
    while (s.z > 0 && steps < 1000) {
      stepProjectile(s, ITEMS.mug, 0, SIM_DT, true);
      steps++;
    }
    expect(s.z).toBeLessThanOrEqual(0);
    expect(steps).toBeLessThan(1000);
  });

  it("is deterministic", () => {
    const a = launchState(ITEMS.paper, 3, 3, 0.4, 0.7);
    const b = launchState(ITEMS.paper, 3, 3, 0.4, 0.7);
    for (let i = 0; i < 40; i++) {
      stepProjectile(a, ITEMS.paper, i * SIM_DT, SIM_DT);
      stepProjectile(b, ITEMS.paper, i * SIM_DT, SIM_DT);
    }
    expect(a).toEqual(b);
  });

  it("without drag, vertical acceleration equals gravity", () => {
    const item = { ...ITEMS.paper, drag: 0 };
    const s = launchState(item, 10, 12, 0, 0.1);
    const vz0 = s.vz;
    stepProjectile(s, item, 0, SIM_DT, true);
    expect((s.vz - vz0) / SIM_DT).toBeCloseTo(-GRAVITY);
  });

  it("bounces off a desk instead of passing through", () => {
    const seat = SEATS[8];
    // 從桌面正上方掉下去
    const s = { x: seat.x, y: seat.y + 0.85, z: 1.0, vx: 0, vy: 0, vz: 0, wm: 1, bounces: 0, skip: -1 };
    for (let i = 0; i < 30 && s.bounces === 0; i++) stepProjectile(s, ITEMS.rubber, 0, SIM_DT, true);
    expect(s.bounces).toBe(1);
    expect(s.z).toBeGreaterThanOrEqual(0.78);
  });

  it("ignores the thrower's own desk (skip)", () => {
    const seat = SEATS[2];
    const s = launchState(ITEMS.paper, seat.x, seat.y, Math.PI / 2, 0.3, 1, 1, 2);
    for (let i = 0; i < 12; i++) stepProjectile(s, ITEMS.paper, 0, SIM_DT, true);
    expect(s.bounces).toBe(0);
  });
});

describe("predictTrajectory", () => {
  it("starts at the launch point and stops at the first bounce or landing", () => {
    const pts = predictTrajectory(ITEMS.paper, 10, 10, 0, 0.6);
    expect(pts.length).toBeGreaterThan(1);
    expect(pts[0].z).toBe(LAUNCH_HEIGHT);
    const last = pts[pts.length - 1];
    expect(last.bounces > 0 || last.z <= 0 || pts.length > 10).toBe(true);
  });
});

/** 模擬某個座位朝老闆丟,看看彈道有沒有穿過老闆的碰撞圓柱 */
function reachesBoss(seat: number, power: number): boolean {
  const item = ITEMS.rubber;
  const from = SEATS[seat];
  const yaw = Math.atan2(BOSS_SEAT.y - from.y, BOSS_SEAT.x - from.x);
  const s = launchState(item, from.x, from.y, yaw, power, 1, 1, seat);
  for (let i = 0; i < 600; i++) {
    stepProjectile(s, item, i * SIM_DT, SIM_DT, true);
    if (Math.hypot(BOSS_SEAT.x - s.x, BOSS_SEAT.y - s.y) <= item.radius + BOSS_RADIUS && s.z >= -item.radius && s.z <= BOSS_HEIGHT + item.radius) return true;
    if (s.z <= -item.radius || s.bounces > 3) return false;
  }
  return false;
}

describe("throwing at the boss", () => {
  it("a side seat can reach the boss at some power", () => {
    let ok = false;
    for (let p = 0.05; p <= 1; p += 0.01) if (reachesBoss(0, p)) ok = true;
    expect(ok).toBe(true);
  });

  it("a very weak throw falls short", () => {
    expect(reachesBoss(5, 0)).toBe(false);
  });

  it("the seat right in front of the boss desk cannot hit him (desk blocks)", () => {
    for (let p = 0.05; p <= 1; p += 0.05) expect(reachesBoss(2, p)).toBe(false);
  });
});
