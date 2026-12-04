import { describe, expect, it } from "vitest";
import {
  BOSS_GAP_MAX,
  BOSS_GAP_MIN,
  BOSS_INSPECT,
  BOSS_LEAVE_CHANCE,
  BOSS_LOOK_MAX,
  BOSS_LOOK_MIN,
  BOSS_TOOLS,
  BOSS_TOOL_IDS,
  BOSS_WARN,
  ITEMS,
  ITEM_IDS,
  isItemId,
  stunFor,
} from "../src";

describe("boss rules", () => {
  it("looks up at least 5 s apart, and the warning fits inside that gap", () => {
    expect(BOSS_LOOK_MIN).toBeGreaterThanOrEqual(5);
    expect(BOSS_LOOK_MAX).toBeGreaterThan(BOSS_LOOK_MIN);
    expect(BOSS_LOOK_MIN).toBeGreaterThan(BOSS_WARN);
  });

  it("warns for 3 s and inspects for 4 s", () => {
    expect(BOSS_WARN).toBe(3);
    expect(BOSS_INSPECT).toBe(4);
  });

  it("comes back 70-110 s after leaving", () => {
    expect(BOSS_GAP_MIN).toBe(70);
    expect(BOSS_GAP_MAX).toBe(110);
  });

  it("has a leave chance strictly between 0 and 1", () => {
    expect(BOSS_LEAVE_CHANCE).toBeGreaterThan(0);
    expect(BOSS_LEAVE_CHANCE).toBeLessThan(1);
  });

  it("has coin, bill and bag with increasing flight and stun", () => {
    expect(BOSS_TOOL_IDS).toEqual(["coin", "bill", "bag"]);
    const [coin, bill, bag] = BOSS_TOOL_IDS.map((id) => BOSS_TOOLS[id]);
    expect(coin.stun).toBeLessThan(bill.stun);
    expect(bill.stun).toBeLessThan(bag.stun);
    expect(coin.flight).toBeLessThan(bill.flight);
    expect(bill.flight).toBeLessThan(bag.flight);
    expect([coin.tier, bill.tier, bag.tier]).toEqual(["light", "medium", "heavy"]);
    for (const id of BOSS_TOOL_IDS) expect(BOSS_TOOLS[id].icon.length).toBeGreaterThan(0);
  });
});

describe("items", () => {
  it("isItemId accepts only known items", () => {
    for (const id of ITEM_IDS) expect(isItemId(id)).toBe(true);
    expect(isItemId("banana")).toBe(false);
    expect(isItemId(undefined)).toBe(false);
    expect(isItemId(3)).toBe(false);
    expect(isItemId("toString")).toBe(false);
    expect(isItemId("__proto__")).toBe(false);
  });

  it("keeps each definition's id consistent with its key", () => {
    for (const id of ITEM_IDS) expect(ITEMS[id].id).toBe(id);
  });

  it("stunFor scales with impact speed and is capped", () => {
    const slow = stunFor(ITEMS.paper, 3);
    const fast = stunFor(ITEMS.paper, 14);
    expect(fast.duration).toBeGreaterThan(slow.duration);
    expect(slow.duration).toBeGreaterThanOrEqual(0.4);
    expect(stunFor(ITEMS.plant, 1000).duration).toBeCloseTo(3.9);
  });

  it("stunFor maps duration to the tier thresholds", () => {
    expect(stunFor(ITEMS.paper, 1).tier).toBe("light");
    expect(stunFor(ITEMS.mug, 12).tier).toBe("medium");
    expect(stunFor(ITEMS.plant, 8).tier).toBe("heavy");
  });
});
