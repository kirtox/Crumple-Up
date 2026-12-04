import { describe, expect, it, vi } from "vitest";
import {
  ARENAS,
  DM_UNLIMITED_KILL_TARGET,
  ITEMS,
  PARTY_COUNTDOWN,
  PARTY_MAX_HP,
  PARTY_RESPAWN_INVULN,
  PARTY_RESPAWN_SECONDS,
  PARTY_RESULT_SECONDS,
  PARTY_STUN_FACTOR,
  SIM_DT,
  TERRITORY_ENERGY,
  TERRITORY_TARGET,
  damageFor,
  stunFor,
  type ItemId,
  type PartyCreateOptions,
} from "@crumple/shared";
import { PartyRoom } from "../src/PartyRoom";
import { PartyState, Player } from "../src/state";

type Sent = { type: string; payload: any };

function makeParty(options: PartyCreateOptions = {}) {
  const room = new PartyRoom() as any;
  room.state = room.createState(options);
  const sent: Sent[] = [];
  room.broadcast = (type: string, payload: unknown) => sent.push({ type, payload });
  room.disconnect = vi.fn();
  const st = room.state as PartyState;
  const client = (id: string) => ({ sessionId: id }) as any;
  const join = (id: string, extra: Record<string, unknown> = {}): Player => {
    room.onJoin(client(id), { name: id, animal: 1, ...extra });
    return st.players.get(id) as Player;
  };
  const run = (seconds: number) => {
    const n = Math.round(seconds / SIM_DT);
    for (let i = 0; i < n; i++) room.step(SIM_DT);
  };
  const of = (type: string) => sent.filter((s) => s.type === type);
  let projId = 5000;
  /** 讓東西剛好出現在目標身上,下一步就會命中 */
  const hit = (thrower: string, target: string, item: ItemId = "mug") => {
    const t = st.players.get(target)!;
    room.projectiles.push({ id: projId++, thrower, item, s: { x: t.x, y: t.y, z: 1, vx: 0, vy: 0, vz: 0, wm: 1, bounces: 0, skip: -1 }, age: 0, reflected: false });
    run(SIM_DT);
  };
  /** 讓東西落在地上某一點 */
  const land = (thrower: string, x: number, y: number, item: ItemId = "mug") => {
    room.projectiles.push({ id: projId++, thrower, item, s: { x, y, z: 0.001, vx: 0, vy: 0, vz: 0, wm: 1, bounces: 0, skip: -1 }, age: 0, reflected: false });
    run(SIM_DT);
  };
  /** 房主開打並等倒數結束 */
  const start = () => {
    room.handleStart(client(st.hostId));
    run(PARTY_COUNTDOWN + 0.1);
  };
  /** 兩隊各一人(a 紅、b 藍) */
  const api = { room, st, sent, client, join, run, of, hit, land, start };
  const duel = () => {
    const a = join("a");
    const b = join("b");
    return { ...api, a, b };
  };
  return { ...api, duel };
}

describe("party room setup", () => {
  it("takes mode / time / size / map from the options", () => {
    const { st, room } = makeParty({ mode: "territory", duration: 600, size: 6, map: 2 });
    expect([st.mode, st.duration, st.size, st.map]).toEqual(["territory", 600, 6, 2]);
    expect(room.maxClients).toBe(6);
    expect(room.obstacles).toBe(ARENAS[2].obstacles);
  });

  it("accepts the unlimited duration", () => {
    expect(makeParty({ duration: 0 }).st.duration).toBe(0);
  });

  it("replaces invalid options with defaults", () => {
    const { st, room } = makeParty({ mode: "x", duration: 7, size: 5, map: 99 } as any);
    expect([st.mode, st.duration, st.size, st.map]).toEqual(["dm", 300, 2, 0]);
    expect(room.maxClients).toBe(2);
  });

  it("has no wind and no sitting", () => {
    const { room } = makeParty();
    expect(room.useWind).toBe(false);
    expect(room.allowSit).toBe(false);
    expect(room.allowReconnect()).toBe(false);
  });
});

describe("party lobby phase", () => {
  it("splits players into two balanced teams, host is the first one in", () => {
    const { st, join } = makeParty({ size: 4 });
    const ps = ["a", "b", "c", "d"].map((id) => join(id));
    expect(ps.map((p) => p.team)).toEqual([0, 1, 0, 1]);
    expect(st.hostId).toBe("a");
    expect(ps.every((p) => p.hp === PARTY_MAX_HP && p.animal === 1)).toBe(true);
  });

  it("falls back to animal 0 when the animal is invalid", () => {
    const { join } = makeParty();
    expect(join("a", { animal: 99 }).animal).toBe(0);
    expect(join("b", { animal: "cat" }).animal).toBe(0);
  });

  it("players can switch team while the other one has room", () => {
    const { room, client, join } = makeParty({ size: 4 });
    const a = join("a");
    join("b");
    room.handleTeam(client("a"), { team: 1 });
    expect(a.team).toBe(1);
    room.handleTeam(client("a"), { team: 0 });
    expect(a.team).toBe(0);
    room.handleTeam(client("a"), { team: 7 });
    expect(a.team).toBe(0);
  });

  it("cannot switch into a full team", () => {
    const { room, client, join } = makeParty({ size: 2 });
    const a = join("a");
    join("b");
    room.handleTeam(client("a"), { team: 1 });
    expect(a.team).toBe(0);
  });

  it("can change animal in the lobby", () => {
    const { room, client, join } = makeParty();
    const a = join("a");
    room.handleAnimal(client("a"), { animal: 4 });
    expect(a.animal).toBe(4);
    room.handleAnimal(client("a"), { animal: -3 });
    expect(a.animal).toBe(4);
  });

  it("only the host can start, and only with a player on each team", () => {
    const { room, st, client, join } = makeParty({ size: 4 });
    join("a");
    room.handleStart(client("a"));
    expect(st.phase).toBe("lobby");
    join("b");
    room.handleStart(client("b"));
    expect(st.phase).toBe("lobby");
    room.handleStart(client("a"));
    expect(st.phase).toBe("playing");
  });

  it("passes the host on when the host leaves", () => {
    const { room, st, join } = makeParty({ size: 4 });
    join("a");
    join("b");
    room.removePlayer("a");
    expect(st.hostId).toBe("b");
  });

  it("walking is allowed but throwing is not", () => {
    const { room, client, join, run, of } = makeParty();
    const a = join("a");
    join("b");
    const x = a.x;
    room.inputs.set("a", { dx: 0, dy: 1 });
    run(0.5);
    expect(a.y).toBeGreaterThan(ARENAS[0].spawns[0][0].y);
    expect(a.x).toBeCloseTo(x, 3);
    room.handleThrow(client("a"), { item: "mug", yaw: 0, power: 1 });
    expect(of("throw")).toHaveLength(0);
  });

  it("refuses new players once the match has started", () => {
    const { room, client, join, start } = makeParty({ size: 4 });
    join("a");
    join("b");
    start();
    expect(() => room.onJoin(client("c"), { name: "c" })).toThrow();
  });

  it("starts everyone at their team's spawn points", () => {
    const { st, join, room, client } = makeParty({ size: 4 });
    const ps = ["a", "b", "c", "d"].map((id) => join(id));
    room.handleStart(client(st.hostId));
    for (const p of ps) {
      const spawns = ARENAS[0].spawns[p.team];
      expect(spawns.some((s) => Math.hypot(s.x - p.x, s.y - p.y) < 0.01)).toBe(true);
    }
    // 同隊的人不會疊在一起
    expect(Math.hypot(ps[0].x - ps[2].x, ps[0].y - ps[2].y)).toBeGreaterThan(1);
  });
});

describe("party countdown", () => {
  it("freezes everyone and blocks throws until it ends", () => {
    const { room, st, client, join, run, of } = makeParty();
    const a = join("a");
    join("b");
    room.handleStart(client("a"));
    expect(st.phase).toBe("playing");
    const y = a.y;
    room.inputs.set("a", { dx: 0, dy: 1 });
    room.handleThrow(client("a"), { item: "mug", yaw: 0, power: 1 });
    run(PARTY_COUNTDOWN - 0.5);
    expect(a.y).toBe(y);
    expect(of("throw")).toHaveLength(0);
    run(1);
    room.handleThrow(client("a"), { item: "mug", yaw: 0, power: 1 });
    expect(of("throw")).toHaveLength(1);
    expect(a.y).toBeGreaterThan(y);
  });

  it("sets the end time from the duration (0 = unlimited)", () => {
    const timed = makeParty({ duration: 180 });
    timed.join("a");
    timed.join("b");
    timed.room.handleStart(timed.client("a"));
    expect(timed.st.endAt).toBeCloseTo(timed.st.goAt + 180, 5);

    const open = makeParty({ duration: 0 });
    open.join("a");
    open.join("b");
    open.room.handleStart(open.client("a"));
    expect(open.st.endAt).toBe(0);
  });
});

describe("party damage and death", () => {
  it("a hit takes off hp by the item's damage and reports it", () => {
    const { a, b, hit, of, start } = makeParty().duel();
    start();
    hit("a", "b", "stapler");
    const ev = of("hit")[0].payload;
    expect(ev.damage).toBe(damageFor(ITEMS.stapler, ev.speed));
    expect(b.hp).toBe(PARTY_MAX_HP - ev.damage);
    expect(ev.hp).toBe(b.hp);
    expect(a.hp).toBe(PARTY_MAX_HP);
  });

  it("heavier items hurt more", () => {
    const run = (item: ItemId) => {
      const d = makeParty().duel();
      d.start();
      d.hit("a", "b", item);
      return PARTY_MAX_HP - d.b.hp;
    };
    expect(run("plant")).toBeGreaterThan(run("stapler"));
    expect(run("stapler")).toBeGreaterThan(run("paper"));
  });

  it("does not hurt teammates", () => {
    const p = makeParty({ size: 4 });
    p.join("a");
    p.join("b");
    const c = p.join("c"); // 與 a 同隊
    p.join("d");
    p.start();
    p.hit("a", "c", "plant");
    expect(c.hp).toBe(PARTY_MAX_HP);
    expect(p.of("hit")).toHaveLength(0);
  });

  it("hp <= 0 means dead: counts a kill and a death", () => {
    const { a, b, hit, of, st, start } = makeParty().duel();
    start();
    b.hp = 3;
    hit("a", "b", "mug");
    expect(b.hp).toBe(0);
    expect(b.dead).toBe(true);
    expect(b.deaths).toBe(1);
    expect(a.kills).toBe(1);
    expect(of("hit")[0].payload.killed).toBe(true);
    expect(st.score0).toBe(1);
    expect(st.score1).toBe(0);
  });

  it("a dead player cannot be hit, move or throw", () => {
    const { room, client, a, b, hit, run, of, start } = makeParty().duel();
    start();
    b.hp = 1;
    hit("a", "b");
    const hits = of("hit").length;
    hit("a", "b");
    expect(of("hit")).toHaveLength(hits);
    const pos = [b.x, b.y];
    room.inputs.set("b", { dx: 1, dy: 0 });
    run(1);
    expect([b.x, b.y]).toEqual(pos);
    room.handleThrow(client("b"), { item: "mug", yaw: Math.PI, power: 1 });
    expect(of("throw")).toHaveLength(0);
    expect(a.hp).toBe(PARTY_MAX_HP);
  });

  it("respawns after 10 s at the team spawn with full hp and 1 s of invulnerability", () => {
    const { b, hit, run, of, start } = makeParty().duel();
    start();
    b.hp = 1;
    hit("a", "b");
    run(PARTY_RESPAWN_SECONDS - 0.5);
    expect(b.dead).toBe(true);
    run(0.6);
    expect(b.dead).toBe(false);
    expect(b.hp).toBe(PARTY_MAX_HP);
    const spawns = ARENAS[0].spawns[b.team];
    expect(spawns.some((s) => Math.hypot(s.x - b.x, s.y - b.y) < 0.01)).toBe(true);
    // 無敵中:彈道直接穿過
    const before = of("hit").length;
    hit("a", "b", "stapler");
    expect(of("hit")).toHaveLength(before);
    expect(b.hp).toBe(PARTY_MAX_HP);
    run(PARTY_RESPAWN_INVULN + 0.2);
    hit("a", "b", "stapler");
    expect(b.hp).toBeLessThan(PARTY_MAX_HP);
  });

  it("a hit only stuns briefly in party mode", () => {
    const { b, hit, of, start } = makeParty().duel();
    start();
    hit("a", "b", "plant");
    const ev = of("hit")[0].payload;
    expect(ev.duration).toBeCloseTo(stunFor(ITEMS.plant, ev.speed).duration * PARTY_STUN_FACTOR, 5);
    expect(b.stunEnd).toBeGreaterThan(0);
  });

  it("soda splash damages everyone in range except teammates, scaled by distance", () => {
    const p = makeParty({ size: 4 });
    const a = p.join("a");
    const b = p.join("b");
    const c = p.join("c");
    const d = p.join("d");
    p.start();
    b.x = 10;
    b.y = 9;
    d.x = 10.8;
    d.y = 9;
    c.x = 10.4;
    c.y = 9.4; // a 的隊友
    a.x = 2;
    a.y = 2;
    p.hit("a", "b", "soda");
    expect(b.hp).toBeLessThan(PARTY_MAX_HP);
    expect(d.hp).toBeLessThan(PARTY_MAX_HP);
    expect(b.hp).toBeLessThanOrEqual(d.hp);
    expect(c.hp).toBe(PARTY_MAX_HP);
  });
});

describe("death match", () => {
  it("timed: the team with more kills wins when time runs out", () => {
    const { st, b, hit, run, start } = makeParty({ duration: 180 }).duel();
    start();
    b.hp = 1;
    hit("a", "b");
    run(180);
    expect(st.phase).toBe("ended");
    expect(st.winner).toBe(0);
  });

  it("timed: equal kills is a draw", () => {
    const { st, run, start } = makeParty({ duration: 180 }).duel();
    start();
    run(180);
    expect(st.phase).toBe("ended");
    expect(st.winner).toBe(2);
  });

  it("does not end early in a timed match", () => {
    const { st, b, hit, run, start } = makeParty({ duration: 180 }).duel();
    start();
    b.hp = 1;
    hit("a", "b");
    run(60);
    expect(st.phase).toBe("playing");
  });

  it("unlimited: the first team to the kill target wins", () => {
    const { st, a, b, hit, run, start } = makeParty({ duration: 0 }).duel();
    start();
    for (let i = 0; i < DM_UNLIMITED_KILL_TARGET; i++) {
      expect(st.phase).toBe("playing");
      b.hp = 1;
      hit("a", "b");
      run(PARTY_RESPAWN_SECONDS + PARTY_RESPAWN_INVULN + 0.2);
    }
    expect(st.score0).toBe(DM_UNLIMITED_KILL_TARGET);
    expect(a.kills).toBe(DM_UNLIMITED_KILL_TARGET);
    expect(st.winner).toBe(0);
    expect(st.phase).toBe("ended");
  });

  it("the other team wins when one team has nobody left", () => {
    const { room, st, run, start } = makeParty({ duration: 0 }).duel();
    start();
    room.removePlayer("b");
    run(0.1);
    expect(st.phase).toBe("ended");
    expect(st.winner).toBe(0);
  });
});

describe("territory battle", () => {
  const points = ARENAS[0].points;

  it("an item landing on the enemy point gives energy to the thrower's team", () => {
    const { st, land, start } = makeParty({ mode: "territory" }).duel();
    start();
    land("a", points[1].x, points[1].y, "mug");
    expect(st.score0).toBe(TERRITORY_ENERGY.mug);
    expect(st.score1).toBe(0);
    land("b", points[0].x + 0.3, points[0].y, "stapler");
    expect(st.score1).toBe(TERRITORY_ENERGY.stapler);
  });

  it("the item type changes how much energy you get", () => {
    const { st, land, start } = makeParty({ mode: "territory" }).duel();
    start();
    land("a", points[1].x, points[1].y, "paper");
    const paper = st.score0;
    land("a", points[1].x, points[1].y, "plant");
    expect(st.score0 - paper).toBe(TERRITORY_ENERGY.plant);
    expect(TERRITORY_ENERGY.plant).toBeGreaterThan(TERRITORY_ENERGY.paper);
  });

  it("your own point and the open floor give nothing", () => {
    const { st, land, start } = makeParty({ mode: "territory" }).duel();
    start();
    land("a", points[0].x, points[0].y);
    land("a", 10, 4);
    land("a", points[1].x + 3, points[1].y);
    expect(st.score0).toBe(0);
  });

  it("kills do not count as energy", () => {
    const { st, b, hit, start } = makeParty({ mode: "territory" }).duel();
    start();
    b.hp = 1;
    hit("a", "b");
    expect(b.dead).toBe(true);
    expect(st.score0).toBe(0);
  });

  it("a full energy bar wins", () => {
    const { st, land, run, start } = makeParty({ mode: "territory", duration: 0 }).duel();
    start();
    st.score0 = TERRITORY_TARGET - 1;
    land("a", points[1].x, points[1].y, "plant");
    run(0.1);
    expect(st.score0).toBe(TERRITORY_TARGET);
    expect(st.phase).toBe("ended");
    expect(st.winner).toBe(0);
  });

  it("when time runs out the team with more energy wins", () => {
    const { st, land, run, start } = makeParty({ mode: "territory", duration: 180 }).duel();
    start();
    land("b", points[0].x, points[0].y, "mug");
    run(180);
    expect(st.winner).toBe(1);
  });

  it("nothing counts before the countdown ends", () => {
    const { st, land, room, client, run } = makeParty({ mode: "territory" }).duel();
    room.handleStart(client("a"));
    run(1);
    land("a", points[1].x, points[1].y);
    expect(st.score0).toBe(0);
  });
});

describe("match end", () => {
  it("shows the result, then sends everyone back", () => {
    const { room, st, hit, b, run, client, of, start } = makeParty({ duration: 180 }).duel();
    start();
    b.hp = 1;
    hit("a", "b");
    run(180);
    expect(st.phase).toBe("ended");
    expect(room.disconnect).not.toHaveBeenCalled();
    room.handleThrow(client("a"), { item: "mug", yaw: 0, power: 1 });
    expect(of("throw")).toHaveLength(0);
    run(PARTY_RESULT_SECONDS + 0.2);
    expect(room.disconnect).toHaveBeenCalled();
  });

  it("the boss never shows up in a party room", () => {
    const { st, run, start } = makeParty({ duration: 0 }).duel();
    start();
    run(120);
    expect(st.bossPhase).toBe("away");
  });
});

describe("sprint in the party room", () => {
  it("holding shift is faster than walking", () => {
    const walk = makeParty().duel();
    walk.start();
    walk.room.inputs.set("a", { dx: 0, dy: 1 });
    walk.run(1);
    const sprint = makeParty().duel();
    sprint.start();
    sprint.room.handleSprint(sprint.client("a"), { on: true });
    sprint.room.inputs.set("a", { dx: 0, dy: 1 });
    sprint.run(1);
    expect(sprint.a.y - ARENAS[0].spawns[0][0].y).toBeGreaterThan((walk.a.y - ARENAS[0].spawns[0][0].y) * 1.3);
  });
});
