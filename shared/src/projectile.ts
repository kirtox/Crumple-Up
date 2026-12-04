import type { ItemDef } from "./items";
import { OBSTACLES, Obstacle } from "./obstacles";
import { windAt } from "./wind";

export const GRAVITY = 9.8;
/** 固定時間步長,伺服器與客戶端相同,確保軌跡一致 */
export const SIM_DT = 1 / 60;
export const LAUNCH_PITCH = 0.6;
export const LAUNCH_HEIGHT = 1.3;
export const MIN_POWER_RATIO = 0.35;
/** 兩次投擲之間的最短間隔(秒);各物品另有自己的冷卻 */
export const THROW_COOLDOWN = 0.2;
/** 撞家具時,平行於表面的速度保留比例 */
const SURFACE_FRICTION = 0.85;
const MAX_GROUND_BOUNCES = 3;

export interface ProjState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** 風速倍率(座位類型影響) */
  wm: number;
  /** 已經彈跳(撞家具或落地反彈)的次數 */
  bounces: number;
  /** 忽略此座位的桌子與螢幕(投擲者自己的座位),-1 = 無 */
  skip: number;
}

/** power: 0..1 */
export function launchState(
  item: ItemDef,
  px: number,
  py: number,
  yaw: number,
  power: number,
  speedMul = 1,
  wm = 1,
  skip = -1,
): ProjState {
  const p = Math.min(1, Math.max(0, power));
  const speed = item.maxSpeed * speedMul * (MIN_POWER_RATIO + (1 - MIN_POWER_RATIO) * p);
  const horiz = speed * Math.cos(LAUNCH_PITCH);
  return {
    x: px + Math.cos(yaw) * 0.4,
    y: py + Math.sin(yaw) * 0.4,
    z: LAUNCH_HEIGHT,
    vx: Math.cos(yaw) * horiz,
    vy: Math.sin(yaw) * horiz,
    vz: speed * Math.sin(LAUNCH_PITCH),
    wm,
    bounces: 0,
    skip,
  };
}

/** 球體對長方體家具的碰撞:依上一步的位置判斷撞到哪個面,反彈並計數 */
function collideObstacles(p: ProjState, r: number, e: number, px: number, py: number, pz: number, obstacles: Obstacle[]): void {
  for (const o of obstacles) {
    if (o.seat !== undefined && o.seat === p.skip) continue;
    if (p.x <= o.x0 - r || p.x >= o.x1 + r || p.y <= o.y0 - r || p.y >= o.y1 + r) continue;
    if (p.z >= o.h + r || p.z <= -r) continue;

    // 0 = 頂, 1 = x0 面, 2 = x1 面, 3 = y0 面, 4 = y1 面
    let face = 0;
    let best = Infinity;
    const consider = (f: number, depth: number) => {
      if (depth < best) {
        best = depth;
        face = f;
      }
    };
    if (pz >= o.h + r) consider(0, o.h + r - p.z);
    if (px <= o.x0 - r) consider(1, p.x - (o.x0 - r));
    if (px >= o.x1 + r) consider(2, o.x1 + r - p.x);
    if (py <= o.y0 - r) consider(3, p.y - (o.y0 - r));
    if (py >= o.y1 + r) consider(4, o.y1 + r - p.y);

    switch (face) {
      case 1:
        p.x = o.x0 - r;
        p.vx = -Math.abs(p.vx) * e;
        p.vy *= SURFACE_FRICTION;
        p.vz *= SURFACE_FRICTION;
        break;
      case 2:
        p.x = o.x1 + r;
        p.vx = Math.abs(p.vx) * e;
        p.vy *= SURFACE_FRICTION;
        p.vz *= SURFACE_FRICTION;
        break;
      case 3:
        p.y = o.y0 - r;
        p.vy = -Math.abs(p.vy) * e;
        p.vx *= SURFACE_FRICTION;
        p.vz *= SURFACE_FRICTION;
        break;
      case 4:
        p.y = o.y1 + r;
        p.vy = Math.abs(p.vy) * e;
        p.vx *= SURFACE_FRICTION;
        p.vz *= SURFACE_FRICTION;
        break;
      default:
        p.z = o.h + r;
        p.vz = Math.abs(p.vz) * e;
        p.vx *= SURFACE_FRICTION;
        p.vy *= SURFACE_FRICTION;
        break;
    }
    p.bounces++;
  }
}

/**
 * 半隱式歐拉積分;t 為這一步開始時的模擬時間(用來取風)。
 * 包含家具碰撞反彈,以及滑鼠這類「落地也會彈」的物品。落地(z <= 0)代表結束。
 */
export function stepProjectile(p: ProjState, item: ItemDef, t: number, dt: number, noWind = false, obstacles: Obstacle[] = OBSTACLES): void {
  const k = item.drag;
  let wx = 0;
  let wy = 0;
  if (!noWind) {
    const w = windAt(p.x, p.y, t);
    wx = w.x * p.wm;
    wy = w.y * p.wm;
  }
  const px = p.x;
  const py = p.y;
  const pz = p.z;
  p.vx += k * (wx - p.vx) * dt;
  p.vy += k * (wy - p.vy) * dt;
  p.vz += (-GRAVITY - k * p.vz) * dt;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  p.z += p.vz * dt;

  collideObstacles(p, item.radius, item.bounce, px, py, pz, obstacles);

  if (p.z < 0 && item.groundBounce && p.bounces < MAX_GROUND_BOUNCES && p.vz < -1.2) {
    p.z = 0.02;
    p.vz = -p.vz * item.bounce;
    p.vx *= SURFACE_FRICTION;
    p.vy *= SURFACE_FRICTION;
    p.bounces++;
  }
}

export function speedOf(p: ProjState): number {
  return Math.hypot(p.vx, p.vy, p.vz);
}

/** 瞄準預覽:不含風,第一次彈跳或落地就停。每 `every` 步取一點。 */
export function predictTrajectory(
  item: ItemDef,
  px: number,
  py: number,
  yaw: number,
  power: number,
  speedMul = 1,
  skip = -1,
  every = 3,
  maxSteps = 54,
  obstacles: Obstacle[] = OBSTACLES,
): ProjState[] {
  const s = launchState(item, px, py, yaw, power, speedMul, 1, skip);
  const pts: ProjState[] = [{ ...s }];
  for (let i = 1; i <= maxSteps; i++) {
    stepProjectile(s, item, 0, SIM_DT, true, obstacles);
    if (s.z <= 0 || s.bounces > 0) {
      pts.push({ ...s, z: Math.max(0, s.z) });
      break;
    }
    if (i % every === 0) pts.push({ ...s });
  }
  return pts;
}
