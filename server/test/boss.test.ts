import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BOSS_FIRST_DELAY,
  BOSS_GAP_MAX,
  BOSS_GAP_MIN,
  BOSS_INSPECT,
  BOSS_LOOK_MIN,
  BOSS_SEAT,
  BOSS_TOOLS,
  BOSS_WALK_SECONDS,
  BOSS_WARN,
  SEATS,
  SIM_DT,
} from "@crumple/shared";
import { OfficeRoom } from "../src/OfficeRoom";
import { OfficeState, Player } from "../src/state";

type Sent = { type: string; payload: any };

/** 不經過 Colyseus 網路層,直接驅動房間的模擬與老闆狀態機 */
function makeRoom() {
  const room = new OfficeRoom() as any;
  room.state = new OfficeState();
  const sent: Sent[] = [];
  room.broadcast = (type: string, payload: unknown) => {
    sent.push({ type, payload });
  };
  const addPlayer = (id: string, seat = -1): Player => {
    const pl = new Player();
    pl.id = id;
    pl.name = id;
    room.state.players.set(id, pl);
    if (seat >= 0) room.occupy(pl, seat);
    else {
      pl.x = 10;
      pl.y = 13;
    }
    return pl;
  };
  /** 往前推進模擬 seconds 秒(包含老闆狀態機) */
  const run = (seconds: number) => {
    const n = Math.round(seconds / SIM_DT);
    for (let i = 0; i < n; i++) room.step(SIM_DT);
  };
  const phase = (): string => room.state.bossPhase;
  const of = (type: string) => sent.filter((s) => s.type === type);
  return { room, sent, addPlayer, run, phase, of };
}

/** 讓某個彈道物剛好出現在老闆頭上 */
function dropOnBoss(room: any, thrower: string, id = 1000) {
  room.projectiles.push({
    id,
    thrower,
    item: "rubber",
    s: { x: BOSS_SEAT.x, y: BOSS_SEAT.y, z: 1.0, vx: 0, vy: 0, vz: 0, wm: 1, bounces: 0, skip: -1 },
    age: 0,
    reflected: false,
  });
}

let randomSpy: ReturnType<typeof vi.spyOn> | null = null;
const fixRandom = (v: number) => {
  randomSpy?.mockRestore();
  randomSpy = vi.spyOn(Math, "random").mockReturnValue(v);
};

beforeEach(() => {
  randomSpy = null;
});
afterEach(() => {
  randomSpy?.mockRestore();
  vi.restoreAllMocks();
});

describe("boss schedule", () => {
  it("starts away and stays away until the first delay", () => {
    const { addPlayer, run, phase } = makeRoom();
    addPlayer("a", 0);
    run(BOSS_FIRST_DELAY - 1);
    expect(phase()).toBe("away");
  });

  it("walks in after the first delay", () => {
    const { addPlayer, run, phase, of } = makeRoom();
    addPlayer("a", 0);
    run(BOSS_FIRST_DELAY + 0.5);
    expect(phase()).toBe("enter");
    expect(of("notice").length).toBeGreaterThan(0);
  });

  it("does not show up in an empty office", () => {
    const { room, run, phase } = makeRoom();
    run(BOSS_FIRST_DELAY + 5);
    expect(phase()).toBe("away");
    expect(room.state.players.size).toBe(0);
  });

  it("goes enter -> work after the walk, and work -> warn -> inspect", () => {
    fixRandom(0);
    const { addPlayer, run, phase, room } = makeRoom();
    addPlayer("a", 0);
    room.state.time = BOSS_FIRST_DELAY;
    run(0.1);
    expect(phase()).toBe("enter");
    run(BOSS_WALK_SECONDS);
    expect(phase()).toBe("work");
    // random=0 -> 最短抬頭間隔:5 秒 = 2 秒忙公事 + 3 秒預告
    run(BOSS_LOOK_MIN - BOSS_WARN);
    expect(phase()).toBe("warn");
    run(BOSS_WARN);
    expect(phase()).toBe("inspect");
  });

  it("never looks up sooner than 5 s after sitting down (including the 3 s warning)", () => {
    fixRandom(0);
    const { addPlayer, run, phase, room } = makeRoom();
    addPlayer("a", 0);
    room.state.time = BOSS_FIRST_DELAY;
    run(0.1);
    run(BOSS_WALK_SECONDS);
    const sitAt = room.state.time;
    while (phase() !== "inspect") run(0.05);
    expect(room.state.time - sitAt).toBeGreaterThanOrEqual(BOSS_LOOK_MIN - 0.1);
  });

  it("head-down time is at most the longest gap minus the warning", () => {
    fixRandom(0.999);
    const { addPlayer, run, phase, room } = makeRoom();
    addPlayer("a", 0);
    room.state.time = BOSS_FIRST_DELAY;
    run(0.1);
    run(BOSS_WALK_SECONDS);
    expect(phase()).toBe("work");
    expect(room.state.bossEnd - room.state.bossStart).toBeLessThanOrEqual(16 - BOSS_WARN + 0.01);
    expect(room.state.bossEnd - room.state.bossStart).toBeGreaterThan(BOSS_LOOK_MIN);
  });

  it("after an inspection the boss either leaves or goes back to work", () => {
    const stay = makeRoom();
    stay.addPlayer("a", 0);
    stay.room.setBossPhase("inspect", BOSS_INSPECT);
    fixRandom(0.9); // >= BOSS_LEAVE_CHANCE
    stay.run(BOSS_INSPECT + 0.1);
    expect(stay.phase()).toBe("work");

    const leave = makeRoom();
    leave.addPlayer("a", 0);
    leave.room.setBossPhase("inspect", BOSS_INSPECT);
    fixRandom(0.1); // < BOSS_LEAVE_CHANCE
    leave.run(BOSS_INSPECT + 0.1);
    expect(leave.phase()).toBe("leave");
  });

  it("walks out, then waits 70-110 s before coming back", () => {
    const short = makeRoom();
    short.addPlayer("a", 0);
    short.room.setBossPhase("leave", BOSS_WALK_SECONDS);
    fixRandom(0);
    short.run(BOSS_WALK_SECONDS + 0.1);
    expect(short.phase()).toBe("away");
    expect(short.room.nextBossAt - short.room.state.time).toBeCloseTo(BOSS_GAP_MIN, 0);
    short.run(BOSS_GAP_MIN - 2);
    expect(short.phase()).toBe("away");
    short.run(2.5);
    expect(short.phase()).toBe("enter");

    const long = makeRoom();
    long.addPlayer("a", 0);
    long.room.setBossPhase("leave", BOSS_WALK_SECONDS);
    fixRandom(0.999);
    long.run(BOSS_WALK_SECONDS + 0.1);
    expect(long.room.nextBossAt - long.room.state.time).toBeLessThanOrEqual(BOSS_GAP_MAX + 0.01);
    expect(long.room.nextBossAt - long.room.state.time).toBeGreaterThan(BOSS_GAP_MAX - 1);
  });
});

describe("inspection announcement (no scoring)", () => {
  function inspect(setup: (api: ReturnType<typeof makeRoom>) => void) {
    const api = makeRoom();
    setup(api);
    api.room.setBossPhase("warn", BOSS_WARN);
    api.run(BOSS_WARN + 0.05);
    expect(api.phase()).toBe("inspect");
    return api;
  }
  const notices = (of: (t: string) => Sent[]) => of("notice").map((n) => n.payload.text as string);

  it("names the standing players but only warns them", () => {
    const { of } = inspect(({ addPlayer }) => {
      addPlayer("sitter", 0);
      addPlayer("slacker");
    });
    const texts = notices(of);
    expect(texts.some((t) => t.includes("slacker"))).toBe(true);
    expect(texts.some((t) => t.includes("sitter"))).toBe(false);
    expect(texts.some((t) => /分/.test(t))).toBe(false);
  });

  it("is pleased when everyone is seated", () => {
    const { of } = inspect(({ addPlayer }) => {
      addPlayer("a", 0);
    });
    expect(notices(of).some((t) => t.includes("很滿意"))).toBe(true);
  });

  it("stunned players are not named even when standing", () => {
    const { of } = inspect(({ room, addPlayer }) => {
      addPlayer("a").stunEnd = room.state.time + 100;
    });
    expect(notices(of).some((t) => t.includes("沒在座位上"))).toBe(false);
  });

  it("disconnected players are not named", () => {
    const { of } = inspect(({ addPlayer }) => {
      addPlayer("a").connected = false;
    });
    expect(notices(of).some((t) => t.includes("沒在座位上"))).toBe(false);
  });

  it("announces only once per inspection", () => {
    const { of, run } = inspect(({ addPlayer }) => {
      addPlayer("slacker");
    });
    const before = notices(of).filter((t) => t.includes("slacker")).length;
    run(BOSS_INSPECT - 0.5);
    expect(notices(of).filter((t) => t.includes("slacker")).length).toBe(before);
  });
});

describe("throwing while the boss is around", () => {
  const throwAt = (room: any, id: string) =>
    room.handleThrow({ sessionId: id }, { item: "rubber", yaw: Math.PI / 2, power: 0.5 });

  it("is allowed while the boss has his head down", () => {
    const { room, addPlayer, of } = makeRoom();
    addPlayer("a", 0);
    room.setBossPhase("work", 10);
    throwAt(room, "a");
    expect(of("throw")).toHaveLength(1);
  });

  it("is allowed during the warning", () => {
    const { room, addPlayer, of } = makeRoom();
    addPlayer("a", 0);
    room.setBossPhase("warn", BOSS_WARN);
    throwAt(room, "a");
    expect(of("throw")).toHaveLength(1);
  });

  it("is allowed while the boss is looking up, as long as he does not see you", () => {
    const { room, addPlayer, of } = makeRoom();
    const a = addPlayer("a", 0); // 左上角,老闆一開始正對前方時看不到
    room.setBossPhase("inspect", BOSS_INSPECT);
    room.state.bossDir = 1;
    throwAt(room, "a");
    expect(of("throw")).toHaveLength(1);
    expect(of("bossThrow")).toHaveLength(0);
    expect(a.stunEnd).toBe(0);
  });

  it("works again after the inspection ends", () => {
    fixRandom(0.9);
    const { room, addPlayer, run, of } = makeRoom();
    addPlayer("a", 0);
    room.setBossPhase("inspect", BOSS_INSPECT);
    run(BOSS_INSPECT + 0.1);
    throwAt(room, "a");
    expect(of("throw")).toHaveLength(1);
  });
});

describe("throwing while the boss looks up", () => {
  const throwAt = (room: any, id: string) =>
    room.handleThrow({ sessionId: id }, { item: "rubber", yaw: Math.PI / 2, power: 0.5 });

  /** 老闆抬頭巡視到 elapsed 秒,往 dir 那一側先轉 */
  function inspecting(elapsed: number, dir: 1 | -1) {
    const api = makeRoom();
    api.room.setBossPhase("inspect", BOSS_INSPECT);
    api.room.state.bossDir = dir;
    api.room.state.time = elapsed;
    return api;
  }

  it("catches a thrower in his field of view: guaranteed strike, no points involved", () => {
    fixRandom(0);
    const { room, addPlayer, run, of } = inspecting(1, 1); // dir=1,1 秒時轉到最左,seat 0 在視野裡
    const a = addPlayer("a", 0);
    throwAt(room, "a");
    expect(of("throw")).toHaveLength(1);
    const strikes = of("bossThrow");
    expect(strikes).toHaveLength(1);
    expect(strikes[0].payload).toMatchObject({ target: "a", reason: "seen" });
    expect(of("notice").some((n) => n.payload.text.includes("a"))).toBe(true);

    run(BOSS_TOOLS.coin.flight + 0.1);
    expect(of("bossHit")).toHaveLength(1);
    expect(a.stunEnd).toBeGreaterThan(room.state.time);
  });

  it("does not catch a thrower outside his field of view", () => {
    const { room, addPlayer, of } = inspecting(1, -1); // 轉到最右,seat 0 在視野外
    addPlayer("a", 0);
    throwAt(room, "a");
    expect(of("throw")).toHaveLength(1);
    expect(of("bossThrow")).toHaveLength(0);
  });

  it("the head turns: the same seat is safe at first and caught later", () => {
    const first = inspecting(0, 1); // 剛抬頭,正對前方(視野 ±60°),seat 0 在 77° 外
    first.addPlayer("a", 0);
    throwAt(first.room, "a");
    expect(first.of("bossThrow")).toHaveLength(0);

    const later = inspecting(1, 1);
    later.addPlayer("a", 0);
    throwAt(later.room, "a");
    expect(later.of("bossThrow")).toHaveLength(1);
  });

  it("the other side is covered in the second half of the sweep", () => {
    const early = inspecting(1, 1);
    early.addPlayer("a", 5); // 右上角
    throwAt(early.room, "a");
    expect(early.of("bossThrow")).toHaveLength(0);

    const late = inspecting(3, 1);
    late.addPlayer("a", 5);
    throwAt(late.room, "a");
    expect(late.of("bossThrow")).toHaveLength(1);
  });

  it("catches several thrown-at-once people independently", () => {
    fixRandom(0.5);
    const { room, addPlayer, of } = inspecting(1, 1);
    addPlayer("a", 0);
    addPlayer("b", 6);
    throwAt(room, "a");
    throwAt(room, "b");
    expect(of("bossThrow").map((s) => s.payload.target).sort()).toEqual(["a", "b"]);
  });

  it("does not strike twice while his strike is still in flight", () => {
    fixRandom(0.99); // bag,飛得最久
    const { room, addPlayer, run, of } = inspecting(1, 1);
    addPlayer("a", 0);
    throwAt(room, "a");
    run(0.3); // 超過冷卻,但錢袋還在飛
    throwAt(room, "a");
    expect(of("bossThrow")).toHaveLength(1);
  });

  it("does not catch anyone when the boss is not looking up", () => {
    for (const phase of ["work", "warn", "enter", "leave", "away"] as const) {
      const { room, addPlayer, of } = makeRoom();
      addPlayer("a", 0);
      room.state.bossPhase = phase;
      room.state.bossEnd = 1e9;
      room.nextBossAt = 1e9;
      throwAt(room, "a");
      expect(of("bossThrow"), phase).toHaveLength(0);
    }
  });

  it("picks the sweep direction at random each inspection", () => {
    const dirs = new Set<number>();
    for (const r of [0.1, 0.9]) {
      fixRandom(r);
      const api = makeRoom();
      api.addPlayer("a", 0);
      api.room.setBossPhase("warn", BOSS_WARN);
      api.run(BOSS_WARN + 0.05);
      expect(api.phase()).toBe("inspect");
      dirs.add(api.room.state.bossDir);
    }
    expect([...dirs].sort()).toEqual([-1, 1]);
  });
});

describe("hitting the boss", () => {
  it("makes him retaliate against the thrower with a guaranteed hit", () => {
    fixRandom(0); // coin
    const { room, addPlayer, run, of } = makeRoom();
    const a = addPlayer("a", 0);
    room.setBossPhase("work", 60);
    dropOnBoss(room, "a");
    run(SIM_DT * 2);

    const throws = of("bossThrow");
    expect(throws).toHaveLength(1);
    expect(throws[0].payload).toMatchObject({ target: "a", tool: "coin", targetName: "a", flight: BOSS_TOOLS.coin.flight });
    expect(of("projEnd")).toHaveLength(1);
    expect(of("bossHit")).toHaveLength(0);

    run(BOSS_TOOLS.coin.flight + 0.1);
    const hits = of("bossHit");
    expect(hits).toHaveLength(1);
    expect(hits[0].payload).toMatchObject({ target: "a", tool: "coin", tier: "light", duration: BOSS_TOOLS.coin.stun });
    expect(a.stunEnd).toBeGreaterThan(room.state.time);
    expect(a.stunTier).toBe("light");
  });

  it("picks coin, bill or bag at random, each with its own stun", () => {
    const cases: [number, "coin" | "bill" | "bag"][] = [
      [0.0, "coin"],
      [0.5, "bill"],
      [0.99, "bag"],
    ];
    for (const [r, tool] of cases) {
      fixRandom(r);
      const { room, addPlayer, run, of } = makeRoom();
      const a = addPlayer("a", 0);
      room.setBossPhase("work", 60);
      dropOnBoss(room, "a");
      run(SIM_DT * 2 + BOSS_TOOLS[tool].flight + 0.1);
      expect(of("bossThrow")[0].payload.tool).toBe(tool);
      expect(of("bossHit")[0].payload.tier).toBe(BOSS_TOOLS[tool].tier);
      expect(a.stunTier).toBe(BOSS_TOOLS[tool].tier);
      expect(a.stunEnd - room.state.time).toBeGreaterThan(BOSS_TOOLS[tool].stun - 0.2);
    }
  });

  it("targets several throwers at once", () => {
    fixRandom(0.5);
    const { room, addPlayer, run, of } = makeRoom();
    const a = addPlayer("a", 0);
    const b = addPlayer("b", 1);
    const c = addPlayer("c", 4);
    room.setBossPhase("work", 60);
    dropOnBoss(room, "a", 1000);
    dropOnBoss(room, "b", 1001);
    dropOnBoss(room, "c", 1002);
    run(SIM_DT * 2);
    expect(of("bossThrow").map((s) => s.payload.target).sort()).toEqual(["a", "b", "c"]);
    run(BOSS_TOOLS.bill.flight + 0.1);
    expect(of("bossHit")).toHaveLength(3);
    for (const p of [a, b, c]) expect(p.stunEnd).toBeGreaterThan(room.state.time);
  });

  it("does not stack a second strike on someone who already has one in flight", () => {
    fixRandom(0.99);
    const { room, addPlayer, run, of } = makeRoom();
    addPlayer("a", 0);
    room.setBossPhase("work", 60);
    dropOnBoss(room, "a", 1000);
    dropOnBoss(room, "a", 1001);
    run(SIM_DT * 2);
    expect(of("bossThrow")).toHaveLength(1);
  });

  it("ignores blocking: a guarding player is still hit and drops the guard", () => {
    fixRandom(0);
    const { room, addPlayer, run, of } = makeRoom();
    const a = addPlayer("a", 0);
    a.blocking = true;
    a.blockStart = 0;
    room.setBossPhase("work", 60);
    dropOnBoss(room, "a");
    run(SIM_DT * 2 + BOSS_TOOLS.coin.flight + 0.1);
    expect(of("bossHit")).toHaveLength(1);
    expect(a.blocking).toBe(false);
    expect(a.stunEnd).toBeGreaterThan(room.state.time);
  });

  it("ignores post-stun invulnerability", () => {
    fixRandom(0);
    const { room, addPlayer, run, of } = makeRoom();
    const a = addPlayer("a", 0);
    room.state.time = 10;
    a.stunEnd = 9.5; // 剛暈完,還在無敵時間
    room.setBossPhase("work", 60);
    dropOnBoss(room, "a");
    run(SIM_DT * 2 + BOSS_TOOLS.coin.flight + 0.1);
    expect(of("bossHit")).toHaveLength(1);
    expect(a.stunEnd).toBeGreaterThan(room.state.time);
  });

  it("keeps the longer stun if the player is already stunned for longer", () => {
    fixRandom(0);
    const { room, addPlayer, run } = makeRoom();
    const a = addPlayer("a", 0);
    a.stunEnd = 100;
    a.stunTier = "heavy";
    room.setBossPhase("work", 200);
    dropOnBoss(room, "a");
    run(SIM_DT * 2 + BOSS_TOOLS.coin.flight + 0.1);
    expect(a.stunEnd).toBe(100);
    expect(a.stunTier).toBe("heavy");
  });

  it("also works during the warning, because his head is still down", () => {
    fixRandom(0);
    const { room, addPlayer, run, of } = makeRoom();
    addPlayer("a", 0);
    room.setBossPhase("warn", BOSS_WARN);
    dropOnBoss(room, "a");
    run(SIM_DT * 2);
    expect(of("bossThrow")).toHaveLength(1);
  });

  it("passes straight through when he is looking up, away, walking or leaving", () => {
    for (const phase of ["inspect", "away", "enter", "leave"] as const) {
      const { room, addPlayer, run, of } = makeRoom();
      addPlayer("a", 0);
      room.state.bossPhase = phase;
      room.state.bossEnd = 1e9;
      dropOnBoss(room, "a");
      room.nextBossAt = 1e9;
      run(SIM_DT * 2);
      expect(of("bossThrow"), phase).toHaveLength(0);
      expect(of("projEnd"), phase).toHaveLength(0);
    }
  });

  it("a soda hitting him still explodes and he still retaliates", () => {
    fixRandom(0);
    const { room, addPlayer, run, of } = makeRoom();
    addPlayer("a", 0);
    room.setBossPhase("work", 60);
    dropOnBoss(room, "a");
    room.projectiles[0].item = "soda";
    run(SIM_DT * 2);
    expect(of("explode")).toHaveLength(1);
    expect(of("bossThrow")).toHaveLength(1);
  });

  it("does not retaliate against someone who left before the hit lands", () => {
    fixRandom(0);
    const { room, addPlayer, run, of } = makeRoom();
    addPlayer("a", 0);
    room.setBossPhase("work", 60);
    dropOnBoss(room, "a");
    run(SIM_DT * 2);
    room.state.players.delete("a");
    run(BOSS_TOOLS.coin.flight + 0.1);
    expect(of("bossHit")).toHaveLength(0);
    expect(room.strikes).toHaveLength(0);
  });

  it("a real throw from a side seat can reach him at some power (integration)", () => {
    fixRandom(0.5);
    const { room, addPlayer, run, of } = makeRoom();
    addPlayer("a", 0);
    room.setBossPhase("work", 600);
    const from = SEATS[0];
    const yaw = Math.atan2(BOSS_SEAT.y - from.y, BOSS_SEAT.x - from.x);
    for (let p = 0.05; p <= 0.4 && of("bossThrow").length === 0; p += 0.03) {
      room.handleThrow({ sessionId: "a" }, { item: "rubber", yaw, power: p });
      run(1.5);
    }
    expect(of("bossThrow").length).toBeGreaterThan(0);
  });
});
