import { describe, expect, it } from "vitest";
import {
  FURN_RADIUS,
  ITEMS,
  ITEM_HIT_SCALE,
  ITEM_IDS,
  LOUNGE_ITEMS,
  OBSTACLES,
  itemHitRadius,
  resolveCircle,
  throwSpeedFor,
} from "../src";

describe("throw physics by item", () => {
  it("heavier items fly slower and shorter", () => {
    const byMass = [...ITEM_IDS].map((id) => ITEMS[id]).sort((a, b) => a.mass - b.mass);
    for (let i = 1; i < byMass.length; i++) {
      expect(byMass[i].maxSpeed).toBeLessThanOrEqual(byMass[i - 1].maxSpeed);
    }
    expect(ITEMS.plant.maxSpeed).toBeLessThan(ITEMS.stapler.maxSpeed);
    expect(ITEMS.stapler.maxSpeed).toBeLessThan(ITEMS.paper.maxSpeed);
  });

  it("the speed comes from the mass only", () => {
    for (const id of ITEM_IDS) expect(ITEMS[id].maxSpeed).toBe(throwSpeedFor(ITEMS[id].mass));
  });

  it("is always positive and decreasing in mass", () => {
    let prev = Infinity;
    for (const m of [0.01, 0.1, 0.3, 0.6, 1, 2, 5]) {
      const v = throwSpeedFor(m);
      expect(v).toBeGreaterThan(0);
      expect(v).toBeLessThan(prev);
      prev = v;
    }
  });

  it("the hit range grows with the item's size", () => {
    for (const id of ITEM_IDS) expect(itemHitRadius(ITEMS[id])).toBeCloseTo(ITEMS[id].radius * ITEM_HIT_SCALE, 10);
    const bySize = [...ITEM_IDS].map((id) => ITEMS[id]).sort((a, b) => a.radius - b.radius);
    for (let i = 1; i < bySize.length; i++) {
      expect(itemHitRadius(bySize[i])).toBeGreaterThanOrEqual(itemHitRadius(bySize[i - 1]));
    }
    expect(itemHitRadius(ITEMS.plant)).toBeGreaterThan(itemHitRadius(ITEMS.paper));
  });
});

describe("lounge layout", () => {
  const free = (x: number, y: number) => {
    const p = resolveCircle(x, y, FURN_RADIUS);
    return Math.hypot(p.x - x, p.y - y) < 1e-6;
  };

  it("the big appliances are all against the left wall", () => {
    for (const o of [LOUNGE_ITEMS.fridge, LOUNGE_ITEMS.vending, LOUNGE_ITEMS.counter, LOUNGE_ITEMS.coffee]) {
      expect(o.x0).toBeLessThanOrEqual(0.15);
    }
  });

  it("everything else sits on the front edge, so the middle is open", () => {
    for (const o of [LOUNGE_ITEMS.sofa, LOUNGE_ITEMS.teaTable, LOUNGE_ITEMS.poolTable]) {
      expect(o.y1).toBeGreaterThanOrEqual(16.6);
      expect(o.y0).toBeGreaterThanOrEqual(16.1);
    }
    for (const b of LOUNGE_ITEMS.beanbags) expect(b.y).toBeGreaterThanOrEqual(16.5);
  });

  it("the walking lane in front of the appliances is clear all the way across", () => {
    for (let x = 1.5; x <= 19; x += 0.25) {
      for (const y of [14.6, 15.2, 15.8]) expect(free(x, y), `(${x}, ${y})`).toBe(true);
    }
  });

  it("the lane from the desks down to the lounge is not blocked either", () => {
    for (let y = 14.3; y <= 15.8; y += 0.25) {
      for (const x of [1.6, 6, 9.5, 15, 18.5]) expect(free(x, y), `(${x}, ${y})`).toBe(true);
    }
  });

  it("is still part of the collision list", () => {
    expect(OBSTACLES).toContain(LOUNGE_ITEMS.fridge);
    expect(OBSTACLES).toContain(LOUNGE_ITEMS.poolTable);
  });
});
