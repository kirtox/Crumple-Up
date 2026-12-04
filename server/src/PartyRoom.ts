import { Client } from "colyseus";
import {
  ARENAS,
  DM_UNLIMITED_KILL_TARGET,
  ITEMS,
  ITEM_DAMAGE,
  PARTY_COUNTDOWN,
  PARTY_DURATIONS,
  PARTY_MAX_HP,
  PARTY_RESPAWN_INVULN,
  PARTY_RESPAWN_SECONDS,
  PARTY_RESULT_SECONDS,
  PARTY_SIZES,
  PARTY_STUN_FACTOR,
  TERRITORY_ENERGY,
  TERRITORY_TARGET,
  damageFor,
  isAnimalId,
  isPartyMode,
  sanitizeLook,
  territoryAt,
  type AnimalMsg,
  type ArenaMap,
  type HitEvent,
  type PartyCreateOptions,
  type PartyMeta,
  type TeamMsg,
} from "@crumple/shared";
import { AoeInfo, OfficeRoom, Projectile } from "./OfficeRoom";
import { OfficeState, PartyState, Player } from "./state";

/** 破防(重物打穿格擋)時傷害打折 */
const BROKEN_DAMAGE_FACTOR = 0.5;

/**
 * 派對房:兩隊對戰(死鬥 / 領地戰)。
 * 房間流程 lobby(等人、選隊) -> playing(倒數 + 對戰) -> ended(結算,之後把大家送回大廳)。
 * 物理(彈道、格擋、衝刺)沿用大廳的實作;老闆、座位、風都關掉。
 */
export class PartyRoom extends OfficeRoom {
  protected useWind = false;
  protected allowSit = false;
  protected stunScale = PARTY_STUN_FACTOR;

  private arena: ArenaMap = ARENAS[0];
  private hostName = "";

  private get ps(): PartyState {
    return this.state as PartyState;
  }

  /** 依開房設定建立狀態(不合法的設定換成預設值),同時設定場地與人數上限 */
  protected createState(options?: unknown): OfficeState {
    const o = (options ?? {}) as PartyCreateOptions;
    const st = new PartyState();
    st.mode = isPartyMode(o.mode) ? o.mode : "dm";
    st.map = Number.isInteger(o.map) && (o.map as number) >= 0 && (o.map as number) < ARENAS.length ? (o.map as number) : 0;
    st.duration = PARTY_DURATIONS.includes(o.duration as number) ? (o.duration as number) : 300;
    st.size = PARTY_SIZES.includes(o.size as number) ? (o.size as number) : 2;
    this.arena = ARENAS[st.map];
    this.obstacles = this.arena.obstacles;
    this.bounds = this.arena.bounds;
    this.maxClients = st.size;
    this.hostName = String(o.name ?? "").replace(/[\r\n\t]/g, " ").trim().slice(0, 12);
    return st;
  }

  onCreate(options?: unknown): void {
    super.onCreate(options);
    this.onMessage("team", (client, msg: TeamMsg) => this.handleTeam(client, msg));
    this.onMessage("animal", (client, msg: AnimalMsg) => this.handleAnimal(client, msg));
    this.onMessage("start", (client) => this.handleStart(client));
    this.publish();
  }

  protected allowReconnect(): boolean {
    return false;
  }

  // ---- 房間列表 ---------------------------------------------------------

  /** 把房間設定與階段放進 metadata,大廳的房間列表靠它顯示 */
  private publish(): void {
    if (!this.listing) return;
    const st = this.ps;
    const host = st.players.get(st.hostId);
    if (host) this.hostName = host.name;
    const meta: PartyMeta = { hostName: this.hostName, mode: st.mode, duration: st.duration, size: st.size, map: st.map, phase: st.phase };
    this.setMetadata(meta).catch(() => {});
  }

  // ---- 加入 / 離開 ------------------------------------------------------

  private teamCount(team: number): number {
    let n = 0;
    this.state.players.forEach((p) => p.team === team && n++);
    return n;
  }

  private get teamCap(): number {
    return this.ps.size / 2;
  }

  /** 沒被佔用的出生點(同隊的人站過的先跳過) */
  private freeSpawn(team: number, except?: Player): { x: number; y: number } {
    const list = this.arena.spawns[team];
    for (const s of list) {
      let taken = false;
      this.state.players.forEach((p) => {
        if (p !== except && p.team === team && !p.dead && Math.hypot(p.x - s.x, p.y - s.y) < 0.6) taken = true;
      });
      if (!taken) return s;
    }
    return list[0];
  }

  private moveToSpawn(pl: Player): void {
    const s = this.freeSpawn(pl.team, pl);
    pl.x = s.x;
    pl.y = s.y;
    pl.facing = pl.team === 0 ? 0 : Math.PI;
  }

  onJoin(client: Client, options: { name?: string; animal?: number; look?: unknown }): void {
    const st = this.ps;
    if (st.phase !== "lobby") throw new Error("這場派對已經開打了");
    const pl = this.createPlayer(client, this.cleanName(options?.name));
    Object.assign(pl, sanitizeLook(options?.look));
    pl.animal = isAnimalId(options?.animal) ? options.animal : 0;
    pl.team = this.teamCount(0) <= this.teamCount(1) ? 0 : 1;
    pl.hp = PARTY_MAX_HP;
    this.moveToSpawn(pl);
    if (!st.players.has(st.hostId) || st.hostId === pl.id) st.hostId = pl.id;
    this.publish();
  }

  protected removePlayer(id: string): void {
    super.removePlayer(id);
    const st = this.ps;
    if (st.hostId === id) {
      let next = "";
      st.players.forEach((p, pid) => {
        if (!next) next = pid;
      });
      st.hostId = next;
    }
    this.publish();
  }

  // ---- 大廳階段的操作 ---------------------------------------------------

  private handleTeam(client: Client, msg: TeamMsg): void {
    const pl = this.state.players.get(client.sessionId);
    if (!pl || this.ps.phase !== "lobby" || !msg || (msg.team !== 0 && msg.team !== 1)) return;
    if (pl.team === msg.team || this.teamCount(msg.team) >= this.teamCap) return;
    pl.team = msg.team;
    this.moveToSpawn(pl);
  }

  private handleAnimal(client: Client, msg: AnimalMsg): void {
    const pl = this.state.players.get(client.sessionId);
    if (!pl || this.ps.phase !== "lobby" || !msg || !isAnimalId(msg.animal)) return;
    pl.animal = msg.animal;
  }

  /** 房主按開始:兩隊都至少要有一個人 */
  private handleStart(client: Client): void {
    const st = this.ps;
    if (st.phase !== "lobby" || client.sessionId !== st.hostId) return;
    if (this.teamCount(0) < 1 || this.teamCount(1) < 1) return;
    const t = st.time;
    st.phase = "playing";
    st.goAt = t + PARTY_COUNTDOWN;
    st.endAt = st.duration > 0 ? st.goAt + st.duration : 0;
    st.score0 = 0;
    st.score1 = 0;
    st.winner = -1;
    this.state.players.forEach((pl) => {
      pl.hp = PARTY_MAX_HP;
      pl.dead = false;
      pl.kills = 0;
      pl.deaths = 0;
      pl.invulnEnd = 0;
      pl.stunEnd = 0;
      pl.blocking = false;
      pl.crouching = false;
      this.inputs.set(pl.id, { dx: 0, dy: 0 });
      this.moveToSpawn(pl);
    });
    if (this.listing) this.lock().catch(() => {});
    this.publish();
  }

  // ---- OfficeRoom 的規則掛勾 --------------------------------------------

  protected canThrow(pl: Player): boolean {
    const st = this.ps;
    return st.phase === "playing" && st.time >= st.goAt && !pl.dead;
  }

  protected frozen(pl: Player): boolean {
    const st = this.ps;
    return pl.dead || st.phase === "ended" || (st.phase === "playing" && st.time < st.goAt);
  }

  /** 隊友與倒下的人打不到;開打前的倒數也不會被打到 */
  protected canHit(pr: Projectile, pl: Player): boolean {
    const st = this.ps;
    if (st.phase !== "playing" || st.time < st.goAt || pl.dead) return false;
    const thrower = this.state.players.get(pr.thrower);
    return !(thrower && thrower.team === pl.team);
  }

  protected afterHit(ev: HitEvent, pr: Projectile, target: Player, broken: boolean, aoe?: AoeInfo): void {
    const item = ITEMS[pr.item];
    let dmg = aoe ? Math.max(1, Math.round(ITEM_DAMAGE[item.id] * aoe.falloff)) : damageFor(item, ev.speed);
    if (broken) dmg = Math.max(1, Math.round(dmg * BROKEN_DAMAGE_FACTOR));
    target.hp = Math.max(0, target.hp - dmg);
    ev.damage = dmg;
    ev.hp = target.hp;
    if (target.hp > 0) return;
    ev.killed = true;
    this.kill(target, this.state.players.get(pr.thrower));
  }

  private kill(target: Player, killer: Player | undefined): void {
    const st = this.ps;
    target.dead = true;
    target.deaths++;
    target.respawnAt = st.time + PARTY_RESPAWN_SECONDS;
    target.crouching = false;
    target.sprinting = false;
    if (target.blocking) this.dropGuard(target);
    this.inputs.set(target.id, { dx: 0, dy: 0 });
    if (killer && killer.team !== target.team) {
      killer.kills++;
      if (st.mode === "dm") {
        if (killer.team === 0) st.score0++;
        else st.score1++;
      }
    }
  }

  /** 領地戰:東西落在「對方」的領地點裡,替丟的人那一隊加能量 */
  protected onLanded(pr: Projectile): void {
    const st = this.ps;
    if (st.mode !== "territory" || st.phase !== "playing" || st.time < st.goAt) return;
    const thrower = this.state.players.get(pr.thrower);
    if (!thrower) return;
    const owner = territoryAt(this.arena, pr.s.x, pr.s.y);
    if (owner < 0 || owner === thrower.team) return;
    const gain = TERRITORY_ENERGY[pr.item];
    if (thrower.team === 0) st.score0 = Math.min(TERRITORY_TARGET, st.score0 + gain);
    else st.score1 = Math.min(TERRITORY_TARGET, st.score1 + gain);
  }

  // ---- 每一步的規則 -----------------------------------------------------

  protected stepRules(): void {
    const st = this.ps;
    const t = st.time;
    if (st.phase === "ended") {
      // endAt 在結算階段表示「房間關閉的時間」
      if (t >= st.endAt) this.disconnect();
      return;
    }
    if (st.phase !== "playing") return;

    this.state.players.forEach((pl) => {
      if (pl.dead && t >= pl.respawnAt) this.respawn(pl);
    });
    this.checkWinner();
  }

  private respawn(pl: Player): void {
    const t = this.state.time;
    pl.dead = false;
    pl.hp = PARTY_MAX_HP;
    pl.stunEnd = 0;
    pl.stickyEnd = 0;
    pl.coffeeEnd = 0;
    pl.invulnEnd = t + PARTY_RESPAWN_INVULN;
    this.moveToSpawn(pl);
  }

  private checkWinner(): void {
    const st = this.ps;
    const t = st.time;
    // 有一隊的人全跑光了:另一隊直接獲勝
    const c0 = this.teamCount(0);
    const c1 = this.teamCount(1);
    if (c0 === 0 || c1 === 0) {
      if (c0 + c1 > 0) this.endMatch(c0 === 0 ? 1 : 0);
      return;
    }
    const target = st.mode === "territory" ? TERRITORY_TARGET : st.duration > 0 ? Infinity : DM_UNLIMITED_KILL_TARGET;
    if (st.score0 >= target || st.score1 >= target) {
      this.endMatch(st.score0 === st.score1 ? 2 : st.score0 > st.score1 ? 0 : 1);
      return;
    }
    if (st.endAt > 0 && t >= st.endAt) {
      this.endMatch(st.score0 === st.score1 ? 2 : st.score0 > st.score1 ? 0 : 1);
    }
  }

  private endMatch(winner: number): void {
    const st = this.ps;
    st.phase = "ended";
    st.winner = winner;
    st.endAt = st.time + PARTY_RESULT_SECONDS;
    this.state.players.forEach((pl) => {
      if (pl.blocking) this.dropGuard(pl);
      pl.crouching = false;
      pl.sprinting = false;
      this.inputs.set(pl.id, { dx: 0, dy: 0 });
    });
    this.publish();
  }
}
