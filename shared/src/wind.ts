import { Vec2, WORLD_H } from "./layout";

/**
 * 風場:所有風源疊加。純函式 windAt(x, y, t),伺服器與客戶端共用。
 * 單位:公尺/秒。方向為世界座標。
 */

export interface ConeSource {
  x: number;
  y: number;
  /** 風口朝向(弧度) */
  angle: number;
  range: number;
  halfAngle: number;
  strength: number;
}

export interface FanSource extends ConeSource {
  sweep: number;
  speed: number;
  phase: number;
}

/** 冷氣:牆上固定朝 +y 吹,強弱緩慢起伏 */
export const AC: ConeSource = { x: 10, y: 0.3, angle: Math.PI / 2, range: 11, halfAngle: 0.7, strength: 4 };

/** 電風扇:左右擺頭 */
export const FANS: FanSource[] = [
  { x: 18.5, y: 1.5, angle: (3 * Math.PI) / 4, sweep: 0.7, speed: 0.5, phase: 0, range: 9, halfAngle: 0.55, strength: 6 },
  { x: 1.5, y: WORLD_H - 1.5, angle: -Math.PI / 4, sweep: 0.7, speed: 0.4, phase: 2, range: 9, halfAngle: 0.55, strength: 6 },
];

/** 窗戶:左牆(x=0),陣風從 +x 方向灌入 */
export const WINDOW = { y0: 3, y1: 12, z0: 1.0, z1: 2.5, range: 11, strength: 6 };

export function fanAngle(f: FanSource, t: number): number {
  return f.angle + f.sweep * Math.sin(t * f.speed + f.phase);
}

function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

function smoothstep(e0: number, e1: number, v: number): number {
  const x = Math.min(1, Math.max(0, (v - e0) / (e1 - e0)));
  return x * x * (3 - 2 * x);
}

/** 錐形吹風:徑向擴散,距離與偏角越大越弱 */
function addCone(out: Vec2, x: number, y: number, s: ConeSource, angle: number, strength: number): void {
  const dx = x - s.x;
  const dy = y - s.y;
  const d = Math.hypot(dx, dy);
  if (d < 0.05 || d > s.range) return;
  const da = Math.abs(angleDiff(Math.atan2(dy, dx), angle));
  if (da >= s.halfAngle) return;
  const f = (1 - d / s.range) * Math.cos((da / s.halfAngle) * (Math.PI / 2)) * strength;
  out.x += (dx / d) * f;
  out.y += (dy / d) * f;
}

// ---- 突發陣風:全場同一方向,事先 2 秒預告。只依賴時間 t,伺服器與客戶端算出一樣的結果 ----

export const BURST_PERIOD = 26;
export const BURST_WARN = 2;
export const BURST_DURATION = 5;

function hash01(i: number, salt: number): number {
  let h = Math.imul(i + 1013904223, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export interface BurstInfo {
  phase: "none" | "warn" | "blow";
  /** 風吹向的世界角度(弧度) */
  angle: number;
  strength: number;
  /** 0..1 的強度包絡(warn 期間為 0) */
  env: number;
  /** warn:還有幾秒開始;blow:還剩幾秒 */
  timeLeft: number;
}

export function burstAt(t: number): BurstInfo {
  const i = Math.floor(t / BURST_PERIOD);
  const start = i * BURST_PERIOD + 5 + hash01(i, 1) * (BURST_PERIOD - BURST_DURATION - 8);
  const angle = hash01(i, 2) * Math.PI * 2;
  const strength = 6 + hash01(i, 3) * 4;
  if (t >= start - BURST_WARN && t < start) return { phase: "warn", angle, strength, env: 0, timeLeft: start - t };
  const e = t - start;
  if (e >= 0 && e < BURST_DURATION) {
    const env = smoothstep(0, 0.5, e) * (1 - smoothstep(BURST_DURATION - 1, BURST_DURATION, e));
    return { phase: "blow", angle, strength, env, timeLeft: BURST_DURATION - e };
  }
  return { phase: "none", angle, strength, env: 0, timeLeft: 0 };
}

/** 偽雜訊陣風 0..1 */
export function gust(t: number): number {
  const v = 0.5 + 0.35 * Math.sin(0.8 * t) + 0.25 * Math.sin(1.9 * t + 1.3) + 0.15 * Math.sin(4.1 * t + 2.1);
  return Math.min(1, Math.max(0, v));
}

export function windAt(x: number, y: number, t: number): Vec2 {
  const out: Vec2 = { x: 0, y: 0 };

  addCone(out, x, y, AC, AC.angle, AC.strength * (0.75 + 0.25 * Math.sin(t * 0.35)));

  for (const f of FANS) {
    addCone(out, x, y, f, fanAngle(f, t), f.strength);
  }

  // 窗戶陣風
  const fy = smoothstep(WINDOW.y0 - 1.5, WINDOW.y0 + 0.5, y) * (1 - smoothstep(WINDOW.y1 - 0.5, WINDOW.y1 + 1.5, y));
  const fx = Math.max(0, 1 - x / WINDOW.range);
  if (fy > 0 && fx > 0) {
    const a = 0.25 * Math.sin(0.5 * t + y * 0.3);
    const s = gust(t) * WINDOW.strength * fx * fy;
    out.x += Math.cos(a) * s;
    out.y += Math.sin(a) * s;
  }

  const b = burstAt(t);
  if (b.env > 0) {
    out.x += Math.cos(b.angle) * b.strength * b.env;
    out.y += Math.sin(b.angle) * b.strength * b.env;
  }

  return out;
}
