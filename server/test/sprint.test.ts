import { describe, expect, it } from "vitest";
import { SIM_DT, SPRINT_DRAIN, SPRINT_REGEN, SPRINT_RESUME, SPRINT_SPEED_MULT, WALK_SPEED } from "@crumple/shared";
import { OfficeRoom } from "../src/OfficeRoom";
import { LoginStore } from "../src/loginStore";
import { OfficeState, Player } from "../src/state";

function makeRoom() {
  const room = new OfficeRoom() as any;
  room.state = new OfficeState();
  room.broadcast = () => {};
  room.nextBossAt = 1e9;
  const client = (id: string) => ({ sessionId: id }) as any;
  const join = (id: string, name = id): Player => {
    room.onJoin(client(id), { name });
    const p = room.state.players.get(id) as Player;
    p.seated = false;
    p.seat = -1;
    p.x = 6;
    p.y = 14;
    return p;
  };
  const run = (seconds: number) => {
    const n = Math.round(seconds / SIM_DT);
    for (let i = 0; i < n; i++) room.step(SIM_DT);
  };
  return { room, client, join, run };
}

describe("sprint (hold Shift)", () => {
  it("is faster than walking", () => {
    const walk = makeRoom();
    const a = walk.join("a");
    walk.room.inputs.set("a", { dx: 1, dy: 0 });
    walk.run(1);
    const dashed = makeRoom();
    const b = dashed.join("b");
    dashed.room.handleSprint(dashed.client("b"), { on: true });
    dashed.room.inputs.set("b", { dx: 1, dy: 0 });
    dashed.run(1);
    expect(a.x - 6).toBeCloseTo(WALK_SPEED, 1);
    expect(b.x - 6).toBeCloseTo(WALK_SPEED * SPRINT_SPEED_MULT, 1);
    expect(b.sprinting).toBe(true);
  });

  it("drains stamina while sprinting and moving", () => {
    const { room, client, join, run } = makeRoom();
    const a = join("a");
    room.handleSprint(client("a"), { on: true });
    room.inputs.set("a", { dx: 1, dy: 0 });
    run(1);
    expect(a.run).toBeCloseTo(1 - SPRINT_DRAIN, 1);
  });

  it("does not drain while standing still", () => {
    const { room, client, join, run } = makeRoom();
    const a = join("a");
    room.handleSprint(client("a"), { on: true });
    run(2);
    expect(a.run).toBe(1);
    expect(a.sprinting).toBe(false);
  });

  it("releasing shift recovers slowly", () => {
    const { room, client, join, run } = makeRoom();
    const a = join("a");
    room.handleSprint(client("a"), { on: true });
    room.inputs.set("a", { dx: 1, dy: 0 });
    run(2);
    const low = a.run;
    room.handleSprint(client("a"), { on: false });
    run(1);
    expect(a.sprinting).toBe(false);
    expect(a.run - low).toBeCloseTo(SPRINT_REGEN, 1);
    expect(SPRINT_REGEN).toBeLessThan(SPRINT_DRAIN);
  });

  it("runs out, falls back to walking, and stays locked until it recovers a bit", () => {
    const { room, client, join, run } = makeRoom();
    const a = join("a");
    room.inputs.set("a", { dx: 0, dy: 1 });
    room.handleSprint(client("a"), { on: true });
    run(1 / SPRINT_DRAIN + 0.05);
    expect(a.run).toBeLessThan(0.05);
    expect(a.sprinting).toBe(false);
    // 還按著 Shift,但體力太低,不會又衝起來
    run(0.3);
    expect(a.run).toBeLessThan(SPRINT_RESUME);
    expect(a.sprinting).toBe(false);
    // 回到門檻以上才能再衝
    run((SPRINT_RESUME - a.run) / SPRINT_REGEN + 0.3);
    expect(a.sprinting).toBe(true);
  });

  it("cannot sprint while crouching or guarding", () => {
    const { room, client, join, run } = makeRoom();
    const a = join("a");
    room.handleSprint(client("a"), { on: true });
    room.inputs.set("a", { dx: 1, dy: 0 });
    room.handleCrouch(client("a"), { on: true });
    run(0.5);
    expect(a.sprinting).toBe(false);
    room.handleCrouch(client("a"), { on: false });
    run(0.2);
    expect(a.sprinting).toBe(true);
  });
});

describe("login time (replaces the score)", () => {
  it("records the login time and the player has no score", () => {
    const { join } = makeRoom();
    const before = Date.now();
    const a = join("a", "Amy");
    expect(a.loginAt).toBeGreaterThanOrEqual(before);
    expect(a.joinTime).toBe(0);
    expect((a as any).score).toBeUndefined();
  });

  it("accumulates online seconds per nickname", () => {
    const store = new LoginStore(null);
    store.login("Amy", 1000);
    store.addSeconds("Amy", 30);
    store.addSeconds("Amy", 12.5);
    store.addSeconds("Amy", -5);
    expect(store.get("Amy")).toEqual({ totalSec: 42.5, lastLogin: 1000 });
    expect(store.get("nobody")).toEqual({ totalSec: 0, lastLogin: 0 });
  });

  it("the next login picks up the previous total", () => {
    const { room, client, run } = makeRoom();
    const name = `Tester${Math.random().toString(36).slice(2)}`;
    room.onJoin(client("a"), { name });
    run(5);
    room.onDispose();
    room.onJoin(client("b"), { name });
    expect(room.state.players.get("b").totalBefore).toBeGreaterThanOrEqual(5 - 0.1);
  });
});
