import { Client, Room } from "colyseus";
import {
  AISLE_SPAWN,
  BREAK_STUN_FACTOR,
  COFFEE_DURATION,
  COFFEE_AIM_JITTER,
  CROUCH_HEIGHT,
  CROUCH_RADIUS,
  CROUCH_WALK_FACTOR,
  FURN_RADIUS,
  GRAVITY,
  GUARD_DRAIN,
  GUARD_HALF_ANGLE,
  GUARD_MIN_STAMINA,
  GUARD_PERFECT_SCORE,
  GUARD_PERFECT_WINDOW,
  GUARD_REGEN,
  GUARD_RERAISE_DELAY,
  GUARD_SCORE,
  GUARD_START_COST,
  GUARD_WALK_FACTOR,
  INVULN_AFTER_STUN,
  ITEMS,
  MAX_PLAYERS,
  PLAYER_HEIGHT,
  PLAYER_RADIUS,
  RECONNECT_SECONDS,
  REFLECT_BONUS,
  SEATS,
  SEAT_INTERACT_RANGE,
  SEAT_KINDS,
  SEAT_KIND_INFO,
  SIM_DT,
  SODA_RADIUS,
  SODA_STUN,
  STICKY_DURATION,
  STICKY_PEEL,
  STICKY_PEEL_INTERVAL,
  THROW_COOLDOWN,
  WALK_SPEED,
  WORLD_H,
  WORLD_W,
  isItemId,
  launchState,
  randomLook,
  resolveCircle,
  speedOf,
  stepProjectile,
  stunFor,
  type CrouchMsg,
  type ExplodeEvent,
  type GuardEvent,
  type GuardMsg,
  type HitEvent,
  type ItemId,
  type MoveMsg,
  type ProjEndEvent,
  type ProjState,
  type StunTier,
  type ThrowEvent,
  type ThrowMsg,
} from "@crumple/shared";
import { OfficeState, Player } from "./state";

const MAX_PROJ_AGE = 8;
/** 彈跳後速度慢到這個程度就當作停下來 */
const REST_SPEED = 0.35;

interface Projectile {
  id: number;
  thrower: string;
  item: ItemId;
  s: ProjState;
  age: number;
  reflected: boolean;
  /** 投擲者座位類型的得分倍率 */
  scoreMul: number;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class OfficeRoom extends Room<OfficeState> {
  maxClients = MAX_PLAYERS;

  private seatOwner: (string | null)[] = SEATS.map(() => null);
  private inputs = new Map<string, MoveMsg>();
  private nextThrowAt = new Map<string, number>();
  private nextBlockAt = new Map<string, number>();
  private nextPeelAt = new Map<string, number>();
  private projectiles: Projectile[] = [];
  private nextProjId = 1;
  private joinCount = 0;
  private acc = 0;

  onCreate(): void {
    this.setState(new OfficeState());
    this.setPatchRate(33);

    this.onMessage("move", (client, msg: MoveMsg) => {
      if (!msg || !finite(msg.dx) || !finite(msg.dy)) return;
      const len = Math.hypot(msg.dx, msg.dy);
      if (len < 0.01) this.inputs.set(client.sessionId, { dx: 0, dy: 0 });
      else this.inputs.set(client.sessionId, { dx: msg.dx / len, dy: msg.dy / len });
    });

    this.onMessage("sit", (client) => {
      const pl = this.state.players.get(client.sessionId);
      if (pl) this.trySit(pl);
    });

    this.onMessage("throw", (client, msg: ThrowMsg) => this.handleThrow(client, msg));
    this.onMessage("guard", (client, msg: GuardMsg) => this.handleGuard(client, msg));
    this.onMessage("crouch", (client, msg: CrouchMsg) => this.handleCrouch(client, msg));
    this.onMessage("peel", (client) => this.handlePeel(client));

    this.setSimulationInterval((deltaMs) => {
      this.acc += Math.min(deltaMs / 1000, 0.1);
      while (this.acc >= SIM_DT) {
        this.step(SIM_DT);
        this.acc -= SIM_DT;
      }
    }, 1000 / 60);
  }

  onJoin(client: Client, options: { name?: string }): void {
    const pl = new Player();
    pl.id = client.sessionId;
    pl.name = String(options?.name ?? "").replace(/[\r\n\t]/g, " ").trim().slice(0, 12) || `路人${++this.joinCount}`;
    Object.assign(pl, randomLook());
    this.state.players.set(client.sessionId, pl);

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
    if (pl && !consented) {
      // 非主動離開(重新整理、網路斷線):保留角色、分數與位置一段時間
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
    if (pl) this.releaseSeat(pl);
    this.state.players.delete(client.sessionId);
    this.inputs.delete(client.sessionId);
    for (const key of this.nextThrowAt.keys()) if (key.startsWith(`${client.sessionId}:`)) this.nextThrowAt.delete(key);
    this.nextBlockAt.delete(client.sessionId);
    this.nextPeelAt.delete(client.sessionId);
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

  private isStunned(pl: Player): boolean {
    return pl.stunEnd > this.state.time;
  }

  /** 曈眩結束後的短暫無敵:彈道會直接穿過 */
  private isInvulnerable(pl: Player): boolean {
    const t = this.state.time;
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

  private handleThrow(client: Client, msg: ThrowMsg): void {
    const pl = this.state.players.get(client.sessionId);
    if (!pl || !pl.seated || pl.blocking || pl.crouching || this.isStunned(pl)) return;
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
    const s = launchState(item, pl.x, pl.y, yaw, clamp(msg.power, 0.05, 1), kind.speedMul, kind.windMul, pl.seat);
    const proj: Projectile = { id: this.nextProjId++, thrower: pl.id, item: item.id, s, age: 0, reflected: false, scoreMul: kind.scoreMul };
    this.projectiles.push(proj);

    const ev: ThrowEvent = { id: proj.id, thrower: pl.id, item: item.id, t, x: s.x, y: s.y, z: s.z, vx: s.vx, vy: s.vy, vz: s.vz, wm: s.wm, skip: s.skip };
    this.broadcast("throw", ev);
  }

  // ---- crouch ------------------------------------------------------------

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

  // ---- guard -------------------------------------------------------------

  private handleGuard(client: Client, msg: GuardMsg): void {
    const pl = this.state.players.get(client.sessionId);
    if (!pl || !msg || !finite(msg.yaw)) return;
    if (!msg.on) {
      if (pl.blocking) this.dropGuard(pl);
      return;
    }
    pl.guardYaw = msg.yaw;
    if (pl.blocking || pl.crouching || this.isStunned(pl)) return;
    const t = this.state.time;
    if (pl.stamina < GUARD_MIN_STAMINA || t < (this.nextBlockAt.get(pl.id) ?? 0)) return;
    pl.stamina -= GUARD_START_COST;
    pl.blocking = true;
    pl.blockStart = t;
  }

  private dropGuard(pl: Player): void {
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
    const gain = perfect ? GUARD_PERFECT_SCORE : GUARD_SCORE;
    v.score += gain;
    v.blocks++;

    const ev: GuardEvent = {
      kind: perfect ? "perfect" : "block",
      blocker: v.id,
      blockerName: v.name,
      thrower: pr.thrower,
      throwerName: thrower?.name ?? "?",
      item: item.id,
      gain,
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
    const np: Projectile = { id: this.nextProjId++, thrower: from.id, item: pr.item, s, age: 0, reflected: true, scoreMul: 1 };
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

  private step(dt: number): void {
    this.stepPlayers(dt);
    this.stepProjectiles(dt);
    this.state.time += dt;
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
      if (!inp || (inp.dx === 0 && inp.dy === 0) || this.isStunned(pl)) return;
      const speed = WALK_SPEED * (pl.blocking ? GUARD_WALK_FACTOR : 1) * (pl.crouching ? CROUCH_WALK_FACTOR : 1);
      const nx = clamp(pl.x + inp.dx * speed * dt, 0.5, WORLD_W - 0.5);
      const ny = clamp(pl.y + inp.dy * speed * dt, 0.5, WORLD_H - 0.5);
      // 家具會擋住人(沿著邊緣滑動)
      const r = resolveCircle(nx, ny, FURN_RADIUS);
      const fx = clamp(r.x, 0.5, WORLD_W - 0.5);
      const fy = clamp(r.y, 0.5, WORLD_H - 0.5);
      if (Math.hypot(fx - pl.x, fy - pl.y) < 1e-4) return;
      if (pl.seated) this.releaseSeat(pl);
      pl.x = fx;
      pl.y = fy;
      pl.facing = Math.atan2(inp.dy, inp.dx);
    });
  }

  private stepProjectiles(dt: number): void {
    const t = this.state.time;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      const item = ITEMS[pr.item];
      const bouncesBefore = pr.s.bounces;
      stepProjectile(pr.s, item, t, dt);
      pr.age += dt;
      const bounced = pr.s.bounces > bouncesBefore;

      // 碰到家具反彈後的物品仍然是同一個彈道物,打到人照樣算命中
      const victims: Player[] = [];
      this.state.players.forEach((pl, id) => {
        if (victims.length > 0 || id === pr.thrower || this.isInvulnerable(pl)) return;
        const reach = item.radius + (pl.crouching ? CROUCH_RADIUS : PLAYER_RADIUS);
        const height = pl.crouching ? CROUCH_HEIGHT : PLAYER_HEIGHT;
        if (Math.hypot(pl.x - pr.s.x, pl.y - pr.s.y) > reach) return;
        if (pr.s.z < -item.radius || pr.s.z > height + item.radius) return;
        victims.push(pl);
      });

      if (item.effect === "soda" && (victims.length > 0 || bounced || pr.s.z <= 0)) {
        this.explode(pr, i);
        continue;
      }

      if (victims.length > 0) {
        const guard = this.tryGuard(pr, victims[0], i);
        if (guard === "handled") continue;
        this.applyHit(pr, victims[0], guard === "break");
        this.endProjectile(i, true);
      } else if (
        pr.s.z <= 0 ||
        pr.age > MAX_PROJ_AGE ||
        (pr.s.bounces > 0 && speedOf(pr.s) < REST_SPEED) ||
        pr.s.x < 0 || pr.s.x > WORLD_W || pr.s.y < 0 || pr.s.y > WORLD_H
      ) {
        this.endProjectile(i, false);
      }
    }
  }

  private endProjectile(index: number, hit: boolean): void {
    const pr = this.projectiles[index];
    this.projectiles.splice(index, 1);
    const ev: ProjEndEvent = { id: pr.id, x: pr.s.x, y: pr.s.y, hit };
    this.broadcast("projEnd", ev);
  }

  /** 碳酸飲料:碰到人、家具或地板就爆開,範圍內的人都會被震暈(無法格擋) */
  private explode(pr: Projectile, index: number): void {
    const x = pr.s.x;
    const y = pr.s.y;
    const z = Math.max(0.1, pr.s.z);
    this.endProjectile(index, true);
    const ev: ExplodeEvent = { x, y, z, radius: SODA_RADIUS, item: pr.item };
    this.broadcast("explode", ev);

    this.state.players.forEach((pl, id) => {
      if (id === pr.thrower || this.isInvulnerable(pl)) return;
      const d = Math.hypot(pl.x - x, pl.y - y);
      if (d > SODA_RADIUS) return;
      const falloff = 1 - 0.5 * (d / SODA_RADIUS);
      const tier: StunTier = d < SODA_RADIUS * 0.5 ? "medium" : "light";
      this.applyHit(pr, pl, false, { duration: SODA_STUN * falloff, tier });
    });
  }

  private applyHit(pr: Projectile, target: Player, broken: boolean, aoe?: { duration: number; tier: StunTier }): void {
    const item = ITEMS[pr.item];
    const speed = aoe ? 0 : speedOf(pr.s);
    const stun = aoe ? { tier: aoe.tier, duration: aoe.duration } : stunFor(item, speed);
    const duration = broken ? stun.duration * BREAK_STUN_FACTOR : stun.duration;
    const tier = broken && stun.tier === "heavy" ? "medium" : stun.tier;

    const now = this.state.time;
    const until = now + duration;
    if (until > target.stunEnd) {
      target.stunEnd = until;
      target.stunTier = tier;
    }
    target.hurt++;
    if (target.blocking) this.dropGuard(target);
    if (item.effect === "coffee") target.coffeeEnd = now + COFFEE_DURATION;
    if (item.effect === "sticky") target.stickyEnd = now + STICKY_DURATION;

    const thrower = this.state.players.get(pr.thrower);
    const dist = thrower ? Math.hypot(thrower.x - target.x, thrower.y - target.y) : 0;
    const base = aoe ? 3 : 5 + dist;
    const gain = Math.round(base * item.scoreMult * (pr.reflected ? REFLECT_BONUS : 1) * pr.scoreMul);
    if (thrower) {
      thrower.score += gain;
      thrower.hits++;
    }

    const ev: HitEvent = {
      thrower: pr.thrower,
      throwerName: thrower?.name ?? "?",
      target: target.id,
      targetName: target.name,
      item: item.id,
      tier,
      duration,
      speed,
      gain,
      broken,
      reflected: pr.reflected,
      effect: item.effect,
    };
    this.broadcast("hit", ev);
  }
}
