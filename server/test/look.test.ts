import { describe, expect, it } from "vitest";
import { LOOK_CHANGE_COOLDOWN, LOOK_COUNTS, LOOK_KEYS, SIM_DT, type Look } from "@crumple/shared";
import { OfficeRoom } from "../src/OfficeRoom";
import { OfficeState, Player } from "../src/state";

function makeRoom() {
  const room = new OfficeRoom() as any;
  room.state = new OfficeState();
  room.broadcast = () => {};
  const client = (id: string) => ({ sessionId: id }) as any;
  const run = (seconds: number) => {
    const n = Math.round(seconds / SIM_DT);
    for (let i = 0; i < n; i++) room.step(SIM_DT);
  };
  const lookOf = (id: string): Look => {
    const p = room.state.players.get(id) as any;
    return Object.fromEntries(LOOK_KEYS.map((k) => [k, p[k]])) as unknown as Look;
  };
  return { room, client, run, lookOf };
}

const WANTED: Look = { color: 2, skin: 3, hair: 5, hairColor: 1, acc: 4, outfit: 2, build: 1 };

describe("加入時的外觀", () => {
  it("使用玩家選的外觀", () => {
    const { room, client, lookOf } = makeRoom();
    room.onJoin(client("a"), { name: "A", look: WANTED });
    expect(lookOf("a")).toEqual(WANTED);
  });

  it("沒給外觀時隨機,且在範圍內", () => {
    const { room, client, lookOf } = makeRoom();
    room.onJoin(client("a"), { name: "A" });
    const l = lookOf("a");
    for (const k of LOOK_KEYS) expect(l[k]).toBeLessThan(LOOK_COUNTS[k]);
  });

  it("惡意外觀(超出範圍、非數字)被整理成合法值", () => {
    const { room, client, lookOf } = makeRoom();
    room.onJoin(client("a"), { name: "A", look: { color: 999, skin: -4, hair: "x", hairColor: 1e9, acc: {}, outfit: NaN, build: 2 } });
    const l = lookOf("a");
    for (const k of LOOK_KEYS) {
      expect(Number.isInteger(l[k])).toBe(true);
      expect(l[k]).toBeGreaterThanOrEqual(0);
      expect(l[k]).toBeLessThan(LOOK_COUNTS[k]);
    }
    expect(l.build).toBe(2);
  });
});

describe("遊戲中更換外觀", () => {
  it("可以更換,而且不影響位置、座位", () => {
    const { room, client, lookOf } = makeRoom();
    room.onJoin(client("a"), { name: "A", look: { ...WANTED, color: 0 } });
    const pl = room.state.players.get("a") as Player;
    const { x, y, seat } = pl;
    room.handleLook(client("a"), { look: WANTED });
    expect(lookOf("a")).toEqual(WANTED);
    expect([pl.x, pl.y, pl.seat]).toEqual([x, y, seat]);
  });

  it("冷卻中的更換會被忽略,冷卻過後可再換", () => {
    const { room, client, run, lookOf } = makeRoom();
    room.onJoin(client("a"), { name: "A", look: WANTED });
    room.handleLook(client("a"), { look: { ...WANTED, hair: 0 } });
    expect(lookOf("a").hair).toBe(0);
    room.handleLook(client("a"), { look: { ...WANTED, hair: 1 } });
    expect(lookOf("a").hair).toBe(0);
    run(LOOK_CHANGE_COOLDOWN + 0.1);
    room.handleLook(client("a"), { look: { ...WANTED, hair: 1 } });
    expect(lookOf("a").hair).toBe(1);
  });

  it("每位玩家的冷卻各自計算", () => {
    const { room, client, lookOf } = makeRoom();
    room.onJoin(client("a"), { name: "A", look: WANTED });
    room.onJoin(client("b"), { name: "B", look: WANTED });
    room.handleLook(client("a"), { look: { ...WANTED, acc: 0 } });
    room.handleLook(client("b"), { look: { ...WANTED, acc: 1 } });
    expect(lookOf("a").acc).toBe(0);
    expect(lookOf("b").acc).toBe(1);
  });

  it("壞訊息不會當機,也不會改到外觀以外的資料", () => {
    const { room, client, lookOf } = makeRoom();
    room.onJoin(client("a"), { name: "A", look: WANTED });
    for (const bad of [undefined, null, 5, "x", {}, { look: null }, { look: 7 }]) {
      expect(() => room.handleLook(client("a"), bad)).not.toThrow();
    }
    const pl = room.state.players.get("a") as Player;
    expect(pl.name).toBe("A");
    for (const k of LOOK_KEYS) expect(lookOf("a")[k]).toBeLessThan(LOOK_COUNTS[k]);
  });

  it("不存在的玩家送訊息會被忽略", () => {
    const { room, client } = makeRoom();
    expect(() => room.handleLook(client("ghost"), { look: WANTED })).not.toThrow();
  });
});
