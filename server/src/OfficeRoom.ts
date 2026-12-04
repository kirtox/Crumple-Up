import { Client, Room } from "colyseus";
import {
  AISLE_SPAWN,
  BOSS_FIRST_DELAY,
  BOSS_GAP_MAX,
  BOSS_GAP_MIN,
  BOSS_HEIGHT,
  BOSS_INSPECT,
  BOSS_LEAVE_CHANCE,
  BOSS_LOOK_MAX,
  BOSS_LOOK_MIN,
  BOSS_RADIUS,
  BOSS_SEAT,
  BOSS_TOOLS,
  BOSS_TOOL_IDS,
  BOSS_WALK_SECONDS,
  BOSS_WARN,
  BREAK_STUN_FACTOR,
  COFFEE_DURATION,
  COFFEE_AIM_JITTER,
  CROUCH_HEIGHT,
  CROUCH_RADIUS,
  CROUCH_WALK_FACTOR,
  EMOTES,
  EMOTE_COOLDOWN,
  FURN_RADIUS,
  GRAVITY,
  GUARD_DRAIN,
  GUARD_HALF_ANGLE,
  GUARD_MIN_STAMINA,
  GUARD_PERFECT_WINDOW,
  GUARD_REGEN,
  GUARD_RERAISE_DELAY,
  GUARD_START_COST,
  GUARD_WALK_FACTOR,
  INVULN_AFTER_STUN,
  ITEMS,
  LOOK_CHANGE_COOLDOWN,
  MAX_PLAYERS,
  OBSTACLES,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  RECONNECT_SECONDS,
  SEATS,
  SEAT_INTERACT_RANGE,
  SEAT_KINDS,
  SEAT_KIND_INFO,
  SIM_DT,
  SODA_RADIUS,
  SODA_STUN,
  SPRINT_DRAIN,
  SPRINT_REGEN,
  SPRINT_RESUME,
  SPRINT_SPEED_MULT,
  STICKY_DURATION,
  STICKY_PEEL,
  STICKY_PEEL_INTERVAL,
  THROW_COOLDOWN,
  WALK_SPEED,
  WORLD_H,
  WORLD_W,
  bossGaze,
  bossSees,
  isItemId,
  itemHitRadius,
  launchState,
  resolveCircle,
  sanitizeLook,
  speedOf,
  stepProjectile,
  stunFor,
  type BossHitEvent,
  type BossPhase,
  type BossThrowEvent,
  type BossTool,
  type CrouchMsg,
  type EmoteEvent,
  type EmoteMsg,
  type LookMsg,
  type ExplodeEvent,
  type GuardEvent,
  type GuardMsg,
  type HitEvent,
  type ItemId,
  type MoveMsg,
  type NoticeEvent,
  type Obstacle,
  type ProjEndEvent,
  type ProjState,
  type SprintMsg,
  type StunTier,
  type ThrowEvent,
  type ThrowMsg,
} from "@crumple/shared";
import { loginStore } from "./loginStore";
import { OfficeState, Player } from "./state";

const MAX_PROJ_AGE = 8;
/** 彈跳後速度慢到這個程度就當作停下來 */
const REST_SPEED = 0.35;
/** 登入時間每隔幾秒(模擬時間)存一次檔 */
const LOGIN_SAVE_INTERVAL = 30;

export interface Projectile {
  id: number;
  thrower: string;
  item: ItemId;
  s: ProjState;
  age: number;
  reflected: boolean;
}

/** 爆炸/範圍傷害的資訊 */
export interface AoeInfo {
  duration: number;
  tier: StunTier;
  /** 離爆心越遠越弱(1 = 正中) */
  falloff: number;
}

/** 老闆的反擊:飛行結束後必中 */
interface BossStrike {
  id: number;
  target: string;
  tool: BossTool;
  hitAt: number;
}

export const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class OfficeRoom extends Room<OfficeState> {
  maxClients = MAX_PLAYERS;

  private seatOwner: (string | null)[] = SEATS.map(() => null);
  protected inputs = new Map<string, MoveMsg>();
  private nextThrowAt = new Map<string, number>();
  private nextBlockAt = new Map<string, number>();
  private nextPeelAt = new Map<string, number>();
  private nextEmoteAt = new Map<string, number>();
  private nextLookAt = new Map<string, number>();
  /** 想衝刺(按住 Shift)的人、體力耗盡被鎖住(要回到 SPRINT_RESUME 才能再衝)的人 */
  private sprintWanted = new Set<string>();
  private sprintLocked = new Set<string>();
  /** 每個人的登入時間已經累計到哪個模擬時間 */
  private loginCommitted = new Map<string, number>();
  private nextLoginSaveAt = LOGIN_SAVE_INTERVAL;
  /** 下一次老闆出現的模擬時間 */
  private nextBossAt = BOSS_FIRST_DELAY;
  private strikes: BossStrike[] = [];
  private nextStrikeId = 1;
  protected projectiles: Projectile[] = [];
  protected nextProjId = 1;
  private joinCount = 0;
  private acc = 0;

  /** ---- 給派對房覆寫的設定 ---- */
  /** 家具(碰撞與彈道) */
  protected obstacles: Obstacle[] = OBSTACLES;
  /** 是否有風 */
  protected useWind = true;
  /** 人可以走動的範圍(中心點) */
  protected bounds = { x0: 0.5, y0: 0.5, x1: WORLD_W - 0.5, y1: WORLD_H - 0.5 };
  /** 命中的暈眩時間倍率 */
  protected stunScale = 1;
  /** 能不能找位子坐下 */
  protected allowSit = true;

  protected createState(_options?: unknown): OfficeState {
    return new OfficeState();
  }

  onCreate(options?: unknown): void {
    this.setState(this.createState(options));
    this.setPatchRate(33);

    this.onMessage("move", (client, msg: MoveMsg) => {
      if (!msg || !finite(msg.dx) || !finite(msg.dy)) return;
      const len = Math.hypot(msg.dx, msg.dy);
      if (len < 0.01) this.inputs.set(client.sessionId, { dx: 0, dy: 0 });
      else this.inputs.set(client.sessionId, { dx: msg.dx / len, dy: msg.dy / len });
    });

    this.onMessage("sit", (client) => {
      const pl = this.state.players.get(client.sessionId);
      if (pl && this.allowSit) this.trySit(pl);
    });

    this.onMessage("throw", (client, msg: ThrowMsg) => this.handleThrow(client, msg));
    this.onMessage("guard", (client, msg: GuardMsg) => this.handleGuard(client, msg));
    this.onMessage("crouch", (client, msg: CrouchMsg) => this.handleCrouch(client, msg));
    this.onMessage("sprint", (client, msg: SprintMsg) => this.handleSprint(client, msg));
    this.onMessage("peel", (client) => this.handlePeel(client));
    this.onMessage("emote", (client, msg: EmoteMsg) => this.handleEmote(client, msg));
    this.onMessage("look", (client, msg: LookMsg) => this.handleLook(client, msg));

    this.setSimulationInterval((deltaMs) => {
      this.acc += Math.min(deltaMs / 1000, 0.1);
      while (this.acc >= SIM_DT) {
        this.step(SIM_DT);
        this.acc -= SIM_DT;
      }
    }, 1000 / 60);
  }

  /** 整理暱稱:去掉換行、最多 12 字,空的就給「路人N」 */
  protected cleanName(raw: unknown): string {
    return String(raw ?? "").replace(/[\r\n\t]/g, " ").trim().slice(0, 12) || `路人${++this.joinCount}`;
  }

  /** 建立玩家並記下登入時間 */
  protected createPlayer(client: Client, name: string): Player {
    const pl = new Player();
    pl.id = client.sessionId;
    pl.name = name;
    const now = Date.now();
    pl.loginAt = now;
    pl.joinTime = this.state.time;
    pl.totalBefore = loginStore.get(name).totalSec;
    loginStore.login(name, now);
    this.loginCommitted.set(pl.id, this.state.time);
    this.state.players.set(client.sessionId, pl);
    return pl;
  }

  onJoin(client: Client, options: { name?: string; look?: unknown }): void {
    const pl = this.createPlayer(client, this.cleanName(options?.name));
    Object.assign(pl, sanitizeLook(options?.look));

    const free: number[] = [];
    this.seatOwner.forEach((o, i) => o === null && free.push(i));
    if (free.length > 0) {
      this.occupy(pl, free[Math.floor(Math.random() * free.length)]);
    } else {
      pl.x = AISLE_SPAWN.x;
      pl.y = AISLE_SPAWN.y;
    }
  }

  async onLeave(client: Client, consented: boolean): Promise<void> {
    const pl = this.state.players.get(client.sessionId);
    if (pl && !consented && this.allowReconnect()) {
      // 非主動離開(重新整理、網路斷線):保留角色與位置一段時間
      pl.connected = false;
      pl.crouching = false;
      this.inputs.set(client.sessionId, { dx: 0, dy: 0 });
      if (pl.blocking) this.dropGuard(pl);
      try {
        await this.allowReconnection(client, RECONNECT_SECONDS);
        pl.connected = true;
        return;
      } catch {
        /* 時間到了還沒回來 */
      }
    }
    if (pl) {
      this.commitLogin(pl);
      loginStore.flush();
      this.releaseSeat(pl);
    }
    this.removePlayer(client.sessionId);
  }

  onDispose(): void {
    this.state.players.forEach((pl) => this.commitLogin(pl));
    loginStore.flush();
  }

  /** 斷線能不能保留角色(派對房不保留) */
  protected allowReconnect(): boolean {
    return true;
  }

  protected removePlayer(id: string): void {
    this.state.players.delete(id);
    this.inputs.delete(id);
    this.sprintWanted.delete(id);
    this.sprintLocked.delete(id);
    this.loginCommitted.delete(id);
    for (const key of this.nextThrowAt.keys()) if (key.startsWith(`${id}:`)) this.nextThrowAt.delete(key);
    this.nextBlockAt.delete(id);
    this.nextPeelAt.delete(id);
    this.nextEmoteAt.delete(id);
    this.nextLookAt.delete(id);
  }

  /** 把這個人到目前為止的在線秒數加進累計紀錄 */
  private commitLogin(pl: Player): void {
    const from = this.loginCommitted.get(pl.id);
    if (from === undefined) return;
    loginStore.addSeconds(pl.name, this.state.time - from);
    this.loginCommitted.set(pl.id, this.state.time);
  }

  // ---- seats -------------------------------------------------------------

  private occupy(pl: Player, seat: number): void {
    this.seatOwner[seat] = pl.id;
    pl.seat = seat;
    pl.seated = true;
    pl.x = SEATS[seat].x;
    pl.y = SEATS[seat].y;
    pl.facing = Math.PI / 2;
  }

  private releaseSeat(pl: Player): void {
    if (pl.seat >= 0 && this.seatOwner[pl.seat] === pl.id) this.seatOwner[pl.seat] = null;
    pl.seat = -1;
    pl.seated = false;
  }

  protected isStunned(pl: Player): boolean {
    return pl.stunEnd > this.state.time;
  }

  /** 無敵:暈眩結束後的短暫無敵(派對房還有復活後的無敵),彈道會直接穿過 */
  protected isInvulnerable(pl: Player): boolean {
    const t = this.state.time;
    if (t < pl.invulnEnd) return true;
    return pl.stunEnd > 0 && t >= pl.stunEnd && t < pl.stunEnd + INVULN_AFTER_STUN;
  }

  private trySit(pl: Player): void {
    if (pl.seated || this.isStunned(pl)) return;
    let best = -1;
    let bestD = SEAT_INTERACT_RANGE;
    SEATS.forEach((s, i) => {
      if (this.seatOwner[i] !== null) return;
      const d = Math.hypot(s.x - pl.x, s.y - pl.y);
      if (d <= bestD) {
        best = i;
        bestD = d;
      }
    });
    if (best >= 0) this.occupy(pl, best);
  }

  // ---- throwing ----------------------------------------------------------

  /** 這個人現在能不能丟東西(大廳要坐在位子上,派對房要在對戰中而且活著) */
  protected canThrow(pl: Player): boolean {
    return pl.seated;
  }

  /** 暫時動不了(派對房:死亡或開打前倒數) */
  protected frozen(_pl: Player): boolean {
    return false;
  }

  /** 這個彈道物能不能打到這個人(派對房:不能打隊友、死人) */
  protected canHit(_pr: Projectile, _pl: Player): boolean {
    return true;
  }

  private handleThrow(client: Client, msg: ThrowMsg): void {
    const pl = this.state.players.get(client.sessionId);
    if (!pl || !this.canThrow(pl) || pl.blocking || pl.crouching || this.isStunned(pl)) return;
    if (!msg || !isItemId(msg.item) || !finite(msg.yaw) || !finite(msg.power)) return;
    const t = this.state.time;
    const item = ITEMS[msg.item];
    const itemKey = `${client.sessionId}:${item.id}`;
    if (t < (this.nextThrowAt.get(client.sessionId) ?? 0) || t < (this.nextThrowAt.get(itemKey) ?? 0)) return;
    this.nextThrowAt.set(client.sessionId, t + THROW_COOLDOWN);
    this.nextThrowAt.set(itemKey, t + item.cooldown);

    pl.facing = msg.yaw;
    const kind = SEAT_KIND_INFO[SEAT_KINDS[pl.seat] ?? "normal"];
    // 被咖啡潑到:出手方向隨機偏移
    const yaw = pl.coffeeEnd > t ? msg.yaw + (Math.random() * 2 - 1) * COFFEE_AIM_JITTER : msg.yaw;
    const s = launchState(item, pl.x, pl.y, yaw, clamp(msg.power, 0.05, 1), kind.speedMul, this.useWind ? kind.windMul : 0, pl.seat);
    const proj: Projectile = { id: this.nextProjId++, thrower: pl.id, item: item.id, s, age: 0, reflected: false };
    this.projectiles.push(proj);

    const ev: ThrowEvent = { id: proj.id, thrower: pl.id, item: item.id, t, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, wm: s.wm, skip: s.skip };
    this.broadcast("throw", ev);
    this.checkSeenThrowing(pl);
  }

  /** 老闆抬頭巡視時,丟東西的人如果在他的視野裡就被抓到:老闆反擊(必中) */
  private checkSeenThrowing(pl: Player): void {
    const st = this.state;
    if (st.bossPhase !== "inspect") return;
    if (!bossSees(bossGaze(st.time - st.bossStart, st.bossDir), pl.x, pl.y)) return;
    if (!this.bossRetaliate(pl.id, "seen")) return;
    this.notice(`老闆看到 ${pl.name} 在丟東西!`);
  }

  // ---- social ------------------------------------------------------------

  protected notice(text: string): void {
    const ev: NoticeEvent = { text };
    this.broadcast("notice", ev);
  }

  private handleEmote(client: Client, msg: EmoteMsg): void {
    const pl = this.state.players.get(client.sessionId);
    if (!pl || !msg || !Number.isInteger(msg.id) || msg.id < 0 || msg.id >= EMOTES.length) return;
    const t = this.state.time;
    if (t < (this.nextEmoteAt.get(pl.id) ?? 0)) return;
    this.nextEmoteAt.set(pl.id, t + EMOTE_COOLDOWN);
    const ev: EmoteEvent = { from: pl.id, id: msg.id };
    this.broadcast("emote", ev);
  }

  /** 遊戲中更換外觀:純外觀,不影響碰撞或任何數值;有冷卻避免洗頻 */
  private handleLook(client: Client, msg: LookMsg): void {
    const pl = this.state.players.get(client.sessionId);
    if (!pl || !msg || typeof msg.look !== "object" || msg.look === null) return;
    const t = this.state.time;
    if (t < (this.nextLookAt.get(pl.id) ?? 0)) return;
    this.nextLookAt.set(pl.id, t + LOOK_CHANGE_COOLDOWN);
    Object.assign(pl, sanitizeLook(msg.look));
  }

  private setBossPhase(phase: BossPhase, seconds: number): void {
    const st = this.state;
    st.bossPhase = phase;
    st.bossStart = st.time;
    st.bossEnd = st.time + seconds;
  }

  /** 低頭忙公事的秒數:從現在到下次抬頭至少 BOSS_LOOK_MIN 秒(含預告) */
  private bossWorkSeconds(): number {
    const gap = BOSS_LOOK_MIN + Math.random() * (BOSS_LOOK_MAX - BOSS_LOOK_MIN);
    return Math.max(0.5, gap - BOSS_WARN);
  }

  /** 老闆低頭中(忙公事或預告抬頭)才會被東西砸到 */
  private bossHeadDown(): boolean {
    return this.state.bossPhase === "work" || this.state.bossPhase === "warn";
  }

  /**
   * 老闆:away -> enter(走進來) -> work(低頭,可以丟東西) -> warn(預告) -> inspect(抬頭巡視)
   *   -> 一定機率 leave(離開)、否則回到 work;離開後 70~110 秒再出現
   */
  private stepBoss(): void {
    const st = this.state;
    const t = st.time;
    this.stepStrikes(t);

    if (st.bossPhase === "away") {
      if (t >= this.nextBossAt && st.players.size > 0) {
        this.setBossPhase("enter", BOSS_WALK_SECONDS);
        this.notice("🚪 老闆走進辦公室了…");
      }
      return;
    }
    if (t < st.bossEnd) return;

    switch (st.bossPhase) {
      case "enter":
        this.setBossPhase("work", this.bossWorkSeconds());
        this.notice("老闆坐下來低頭忙公事,趁現在!(別砸到他,他會反擊)");
        break;
      case "work":
        this.setBossPhase("warn", BOSS_WARN);
        break;
      case "warn": {
        this.setBossPhase("inspect", BOSS_INSPECT);
        st.bossDir = Math.random() < 0.5 ? 1 : -1;
        const standing: string[] = [];
        st.players.forEach((pl) => {
          if (pl.connected && !this.isStunned(pl) && !pl.seated) standing.push(pl.name);
        });
        this.notice(
          standing.length > 0
            ? `老闆看到 ${standing.slice(0, 4).join("、")}${standing.length > 4 ? " 等人" : ""} 沒在座位上!`
            : "大家都坐好了,老闆很滿意",
        );
        break;
      }
      case "inspect":
        if (Math.random() < BOSS_LEAVE_CHANCE) {
          this.setBossPhase("leave", BOSS_WALK_SECONDS);
          this.notice("老闆起身離開辦公室了");
        } else {
          this.setBossPhase("work", this.bossWorkSeconds());
          this.notice("老闆又低頭忙公事了");
        }
        break;
      default: {
        // leave:走出門之後,隔一段時間才會再進來
        const gap = BOSS_GAP_MIN + Math.random() * (BOSS_GAP_MAX - BOSS_GAP_MIN);
        this.nextBossAt = t + gap;
        this.setBossPhase("away", gap);
        break;
      }
    }
  }

  /** 老闆被砸到:隨機挑一種工具丟向砸他的人(必中;同一個人還在飛行中不會重複丟,不同人可以同時被丟) */
  private bossRetaliate(targetId: string, reason: "hit" | "seen"): boolean {
    const target = this.state.players.get(targetId);
    if (!target || this.strikes.some((s) => s.target === targetId)) return false;
    const tool = BOSS_TOOL_IDS[Math.floor(Math.random() * BOSS_TOOL_IDS.length)];
    const id = this.nextStrikeId++;
    const flight = BOSS_TOOLS[tool].flight;
    this.strikes.push({ id, target: targetId, tool, hitAt: this.state.time + flight });
    const ev: BossThrowEvent = { id, tool, target: targetId, targetName: target.name, reason, flight };
    this.broadcast("bossThrow", ev);
    return true;
  }

  private stepStrikes(t: number): void {
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      if (t < s.hitAt) continue;
      this.strikes.splice(i, 1);
      const target = this.state.players.get(s.target);
      if (!target) continue;
      // 必中:不管有沒有舉板、是否在無敵時間
      const def = BOSS_TOOLS[s.tool];
      const until = t + def.stun;
      if (until > target.stunEnd) {
        target.stunEnd = until;
        target.stunTier = def.tier;
      }
      if (target.blocking) this.dropGuard(target);
      const ev: BossHitEvent = { id: s.id, tool: s.tool, target: target.id, targetName: target.name, tier: def.tier, duration: def.stun };
      this.broadcast("bossHit", ev);
    }
  }

  // ---- crouch / sprint ---------------------------------------------------

  /** 狂按鍵撕便利貼:每次縮短效果時間 */
  private handlePeel(client: Client): void {
    const pl = this.state.players.get(client.sessionId);
    const t = this.state.time;
    if (!pl || pl.stickyEnd <= t) return;
    if (t < (this.nextPeelAt.get(client.sessionId) ?? 0)) return;
    this.nextPeelAt.set(client.sessionId, t + STICKY_PEEL_INTERVAL);
    pl.stickyEnd = Math.max(t, pl.stickyEnd - STICKY_PEEL);
  }

  private handleCrouch(client: Client, msg: CrouchMsg): void {
    const pl = this.state.players.get(client.sessionId);
    if (!pl || !msg) return;
    pl.crouching = !!msg.on;
    if (pl.crouching && pl.blocking) this.dropGuard(pl);
  }

  /** 按住 Shift 想衝刺;真正有沒有在衝由 stepPlayers 依體力決定 */
  private handleSprint(client: Client, msg: SprintMsg): void {
    if (!this.state.players.has(client.sessionId) || !msg) return;
    if (msg.on) this.sprintWanted.add(client.sessionId);
    else this.sprintWanted.delete(client.sessionId);
  }

  // ---- guard -------------------------------------------------------------

  private handleGuard(client: Client, msg: GuardMsg): void {
    const pl = this.state.players.get(client.sessionId);
    if (!pl || !msg || !finite(msg.yaw)) return;
    if (!msg.on) {
      if (pl.blocking) this.dropGuard(pl);
      return;
    }
    pl.guardYaw = msg.yaw;
    if (pl.blocking || pl.crouching || this.isStunned(pl) || this.frozen(pl)) return;
    const t = this.state.time;
    if (pl.stamina < GUARD_MIN_STAMINA || t < (this.nextBlockAt.get(pl.id) ?? 0)) return;
    pl.stamina -= GUARD_START_COST;
    pl.blocking = true;
    pl.blockStart = t;
  }

  protected dropGuard(pl: Player): void {
    pl.blocking = false;
    this.nextBlockAt.set(pl.id, this.state.time + GUARD_RERAISE_DELAY);
  }

  /** "none":沒擋到 / "break":重物打穿 / "handled":已格擋或彈回(彈道已處理) */
  private tryGuard(pr: Projectile, v: Player, index: number): "none" | "break" | "handled" {
    if (!v.blocking || this.isStunned(v)) return "none";
    if (Math.hypot(pr.s.vx, pr.s.vy) < 0.01) return "none";
    const incoming = Math.atan2(-pr.s.vy, -pr.s.vx);
    let d = Math.abs(incoming - v.guardYaw) % (2 * Math.PI);
    if (d > Math.PI) d = 2 * Math.PI - d;
    if (d > GUARD_HALF_ANGLE) return "none";

    const item = ITEMS[pr.item];
    if (item.heavy) {
      v.stamina = 0;
      this.dropGuard(v);
      return "break";
    }

    const thrower = this.state.players.get(pr.thrower);
    const perfect = !pr.reflected && !!thrower && this.state.time - v.blockStart <= GUARD_PERFECT_WINDOW;

    const ev: GuardEvent = {
      kind: perfect ? "perfect" : "block",
      blocker: v.id,
      blockerName: v.name,
      thrower: pr.thrower,
      throwerName: thrower?.name ?? "?",
      item: item.id,
      x: v.x,
      y: v.y,
    };
    this.broadcast("guard", ev);
    this.endProjectile(index, false);
    if (perfect && thrower) this.reflect(pr, v, thrower);
    return "handled";
  }

  /** 彈回:算出飛向原投擲者胸口的初速(忽略風阻,風會讓它稍微偏) */
  private reflect(pr: Projectile, from: Player, to: Player): void {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const d = Math.max(0.5, Math.hypot(dx, dy));
    const T = clamp(d / 12, 0.3, 1.2);
    const z0 = pr.s.z;
    const hs = d / T;
    const s: ProjState = {
      x: pr.s.x,
      y: pr.s.y,
      z: z0,
      vx: (dx / d) * hs,
      vy: (dy / d) * hs,
      vz: (1.0 - z0 + 0.5 * GRAVITY * T * T) / T,
      wm: 1,
      bounces: 0,
      skip: -1,
    };
    const np: Projectile = { id: this.nextProjId++, thrower: from.id, item: pr.item, s, age: 0, reflected: true };
    this.projectiles.push(np);
    const ev: ThrowEvent = {
      id: np.id,
      thrower: from.id,
      item: pr.item,
      t: this.state.time,
      x: s.x,
      y: s.y,
      z: s.z,
      vx: s.vx,
      vy: s.vy,
      vz: s.vz,
      wm: s.wm,
      skip: s.skip,
    };
    this.broadcast("throw", ev);
  }

  // ---- simulation --------------------------------------------------------

  protected step(dt: number): void {
    this.stepPlayers(dt);
    this.stepProjectiles(dt);
    this.state.time += dt;
    this.stepRules();
    if (this.state.time >= this.nextLoginSaveAt) {
      this.nextLoginSaveAt = this.state.time + LOGIN_SAVE_INTERVAL;
      this.state.players.forEach((pl) => this.commitLogin(pl));
      loginStore.flush();
    }
  }

  /** 每一步結束時的規則判定:大廳是老闆巡視,派對房是對戰的勝負與復活 */
  protected stepRules(): void {
    this.stepBoss();
  }

  private stepPlayers(dt: number): void {
    this.state.players.forEach((pl, id) => {
      if (pl.blocking) {
        pl.stamina -= GUARD_DRAIN * dt;
        if (pl.stamina <= 0 || this.isStunned(pl)) {
          pl.stamina = Math.max(0, pl.stamina);
          this.dropGuard(pl);
        }
      } else if (pl.stamina < 1) {
        pl.stamina = Math.min(1, pl.stamina + GUARD_REGEN * dt);
      }

      const inp = this.inputs.get(id);
      const frozen = this.frozen(pl);
      const moving = !!inp && (inp.dx !== 0 || inp.dy !== 0) && !this.isStunned(pl) && !frozen;
      this.stepSprint(pl, moving, dt);
      if (!moving || !inp) return;

      const speed = WALK_SPEED * (pl.sprinting ? SPRINT_SPEED_MULT : 1) * (pl.blocking ? GUARD_WALK_FACTOR : 1) * (pl.crouching ? CROUCH_WALK_FACTOR : 1);
      const b = this.bounds;
      const nx = clamp(pl.x + inp.dx * speed * dt, b.x0, b.x1);
      const ny = clamp(pl.y + inp.dy * speed * dt, b.y0, b.y1);
      // 家具會擋住人(沿著邊緣滑動)
      const r = resolveCircle(nx, ny, FURN_RADIUS, this.obstacles);
      const fx = clamp(r.x, b.x0, b.x1);
      const fy = clamp(r.y, b.y0, b.y1);
      if (Math.hypot(fx - pl.x, fy - pl.y) < 1e-4) return;
      if (pl.seated) this.releaseSeat(pl);
      pl.x = fx;
      pl.y = fy;
      pl.facing = Math.atan2(inp.dy, inp.dx);
    });
  }

  /** 衝刺:按住 Shift 且在移動時消耗體力;放開(或耗盡)後緩慢恢復,耗盡要回到 SPRINT_RESUME 才能再衝 */
  private stepSprint(pl: Player, moving: boolean, dt: number): void {
    const id = pl.id;
    const can = moving && this.sprintWanted.has(id) && !this.sprintLocked.has(id) && !pl.blocking && !pl.crouching && pl.run > 0;
    if (can) {
      pl.sprinting = true;
      pl.run = Math.max(0, pl.run - SPRINT_DRAIN * dt);
      if (pl.run <= 0) {
        pl.sprinting = false;
        this.sprintLocked.add(id);
      }
      return;
    }
    if (pl.sprinting) pl.sprinting = false;
    if (pl.run < 1) pl.run = Math.min(1, pl.run + SPRINT_REGEN * dt);
    if (this.sprintLocked.has(id) && pl.run >= SPRINT_RESUME) this.sprintLocked.delete(id);
  }

  private stepProjectiles(dt: number): void {
    const t = this.state.time;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      const item = ITEMS[pr.item];
      const hitR = itemHitRadius(item);
      const bouncesBefore = pr.s.bounces;
      stepProjectile(pr.s, item, t, dt, !this.useWind, this.obstacles);
      pr.age += dt;
      const bounced = pr.s.bounces > bouncesBefore;

      // 碰到家具反彈後的物品仍然是同一個彈道物,打到人照樣算命中
      const victims: Player[] = [];
      this.state.players.forEach((pl, id) => {
        if (victims.length > 0 || id === pr.thrower || this.isInvulnerable(pl) || !this.canHit(pr, pl)) return;
        const reach = hitR + (pl.crouching ? CROUCH_RADIUS : PLAYER_RADIUS);
        const height = pl.crouching ? CROUCH_HEIGHT : PLAYER_HEIGHT;
        if (Math.hypot(pl.x - pr.s.x, pl.y - pr.s.y) > reach) return;
        if (pr.s.z < -hitR || pr.s.z > height + hitR) return;
        victims.push(pl);
      });

      if (victims.length === 0 && this.hitsBoss(pr, hitR)) {
        // 砍到低頭的老闆:汽水照樣爆開,老闆會反擊丟的人
        if (item.effect === "soda") this.explode(pr, i);
        else this.endProjectile(i, true);
        this.bossRetaliate(pr.thrower, "hit");
        continue;
      }

      if (item.effect === "soda" && (victims.length > 0 || bounced || pr.s.z <= 0)) {
        this.explode(pr, i);
        continue;
      }

      if (victims.length > 0) {
        const guard = this.tryGuard(pr, victims[0], i);
        if (guard === "handled") continue;
        this.applyHit(pr, victims[0], guard === "break");
        this.endProjectile(i, true);
      } else if (pr.s.z <= 0 || pr.age > MAX_PROJ_AGE || (pr.s.bounces > 0 && speedOf(pr.s) < REST_SPEED)) {
        this.onLanded(pr);
        this.endProjectile(i, false);
      } else if (pr.s.x < 0 || pr.s.x > WORLD_W || pr.s.y < 0 || pr.s.y > WORLD_H) {
        this.endProjectile(i, false);
      }
    }
  }

  /** 彈道物落地或停住(沒打到人):派對房的領地戰在這裡判定有沒有丟進領地點 */
  protected onLanded(_pr: Projectile): void {}

  protected endProjectile(index: number, hit: boolean): void {
    const pr = this.projectiles[index];
    this.projectiles.splice(index, 1);
    const ev: ProjEndEvent = { id: pr.id, x: pr.s.x, y: pr.s.y, hit };
    this.broadcast("projEnd", ev);
  }

  private hitsBoss(pr: Projectile, radius: number): boolean {
    if (!this.bossHeadDown()) return false;
    if (Math.hypot(BOSS_SEAT.x - pr.s.x, BOSS_SEAT.y - pr.s.y) > radius + BOSS_RADIUS) return false;
    return pr.s.z >= -radius && pr.s.z <= BOSS_HEIGHT + radius;
  }

  /** 碳酸飲料:碰到人、家具或地板就爆開,範圍內的人都會被震暈(無法格擋) */
  private explode(pr: Projectile, index: number): void {
    const x = pr.s.x;
    const y = pr.s.y;
    const z = Math.max(0.1, pr.s.z);
    this.endProjectile(index, true);
    const ev: ExplodeEvent = { x, y, z, radius: SODA_RADIUS, item: pr.item };
    this.broadcast("explode", ev);
    this.onLanded(pr);

    this.state.players.forEach((pl, id) => {
      if (id === pr.thrower || this.isInvulnerable(pl) || !this.canHit(pr, pl)) return;
      const d = Math.hypot(pl.x - x, pl.y - y);
      if (d > SODA_RADIUS) return;
      const falloff = 1 - 0.5 * (d / SODA_RADIUS);
      const tier: StunTier = d < SODA_RADIUS * 0.5 ? "medium" : "light";
      this.applyHit(pr, pl, false, { duration: SODA_STUN * falloff, tier, falloff });
    });
  }

  /** 命中後的額外處理(派對房在這裡扣血、判定死亡);可以修改要廣播的事件 */
  protected afterHit(_ev: HitEvent, _pr: Projectile, _target: Player, _broken: boolean, _aoe?: AoeInfo): void {}

  private applyHit(pr: Projectile, target: Player, broken: boolean, aoe?: AoeInfo): void {
    const item = ITEMS[pr.item];
    const speed = aoe ? 0 : speedOf(pr.s);
    const stun = aoe ? { tier: aoe.tier, duration: aoe.duration } : stunFor(item, speed);
    const duration = (broken ? stun.duration * BREAK_STUN_FACTOR : stun.duration) * this.stunScale;
    const tier = broken && stun.tier === "heavy" ? "medium" : stun.tier;

    const now = this.state.time;
    const until = now + duration;
    if (until > target.stunEnd) {
      target.stunEnd = until;
      target.stunTier = tier;
    }
    if (target.blocking) this.dropGuard(target);
    if (item.effect === "coffee") target.coffeeEnd = now + COFFEE_DURATION;
    if (item.effect === "sticky") target.stickyEnd = now + STICKY_DURATION;

    const thrower = this.state.players.get(pr.thrower);
    const ev: HitEvent = {
      thrower: pr.thrower,
      throwerName: thrower?.name ?? "?",
      target: target.id,
      targetName: target.name,
      item: item.id,
      tier,
      duration,
      speed,
      broken,
      reflected: pr.reflected,
      effect: item.effect,
    };
    this.afterHit(ev, pr, target, broken, aoe);
    this.broadcast("hit", ev);
  }
}
