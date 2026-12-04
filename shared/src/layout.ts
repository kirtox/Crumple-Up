import { BOSS_FOV, BOSS_INSPECT, BOSS_SWEEP } from "./rules";

export interface Vec2 {
  x: number;
  y: number;
}

/** 世界單位 = 1 公尺。x 軸往右下、y 軸往左下(等角視角)。 */
export const WORLD_W = 20;
export const WORLD_H = 18;
/** y >= 此值為休息區(純裝飾) */
export const LOUNGE_Y = 14.6;

export const PLAYER_RADIUS = 0.45;
export const PLAYER_HEIGHT = 1.7;
export const WALK_SPEED = 3.2;
export const SEAT_INTERACT_RANGE = 1.8;
export const MAX_PLAYERS = 20;

export const SEAT_COLS = 6;
export const SEAT_ROWS = 4;

/** 座位座標:人坐在桌子北側(y 較小),面向 +y(螢幕下方) */
export const SEATS: Vec2[] = (() => {
  const seats: Vec2[] = [];
  for (let row = 0; row < SEAT_ROWS; row++) {
    for (let col = 0; col < SEAT_COLS; col++) {
      seats.push({ x: 2.5 + col * 3, y: 2.5 + row * 3.4 });
    }
  }
  return seats;
})();

/** 玩家站在走道時的出生點(座位滿時) */
export const AISLE_SPAWN: Vec2 = { x: WORLD_W / 2, y: 14.3 };

/** 老闆的門(後牆 y=0 上)、座位與老闆桌;老闆坐在桌子北側面向 +y,和玩家一樣 */
export const BOSS_DOOR: Vec2 = { x: 18.8, y: 0.25 };
export const BOSS_DOOR_W = 1.2;
export const BOSS_DOOR_H = 2.4;
export const BOSS_SEAT: Vec2 = { x: 10, y: 0.8 };
export const BOSS_DESK = { x0: 8.8, y0: 1.25, x1: 11.2, y1: 2.05, h: 0.78 };

/** 老闆從門走到座位:p=0 在門口、p=1 在座位(先沿牆邊往內、再沿後牆往左) */
export function bossWalkPos(p: number): Vec2 {
  const q = Math.min(1, Math.max(0, p));
  const l1 = BOSS_SEAT.y - BOSS_DOOR.y;
  const l2 = BOSS_DOOR.x - BOSS_SEAT.x;
  const d = q * (l1 + l2);
  if (d <= l1) return { x: BOSS_DOOR.x, y: BOSS_DOOR.y + d };
  return { x: BOSS_DOOR.x - (d - l1), y: BOSS_SEAT.y };
}

/**
 * 抬頭巡視時老闆的視線方向(世界方位角):從正前方(+y)開始,先往 dir 那一側轉到 BOSS_SWEEP、
 * 回正、再往另一側轉、再回正,剛好在 BOSS_INSPECT 秒內掃完一輪。dir 為 1 或 -1。
 */
export function bossGaze(elapsed: number, dir: number): number {
  const p = Math.min(1, Math.max(0, elapsed / BOSS_INSPECT));
  return Math.PI / 2 + (dir < 0 ? -1 : 1) * BOSS_SWEEP * Math.sin(2 * Math.PI * p);
}

/** 世界座標 (x, y) 的人在不在老闆的視野(以 gaze 為中心、總寬 BOSS_FOV)裡 */
export function bossSees(gaze: number, x: number, y: number): boolean {
  const a = Math.atan2(y - BOSS_SEAT.y, x - BOSS_SEAT.x);
  let d = a - gaze;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  return Math.abs(d) <= BOSS_FOV / 2;
}

export type SeatKind = "normal" | "window" | "fan" | "boss";

export interface SeatKindInfo {
  name: string;
  desc: string;
  /** 乘在風速上:你丟出的東西受風影響的程度 */
  windMul: number;
  /** 乘在出手速度上 */
  speedMul: number;
  color: number;
}

export const SEAT_KIND_INFO: Record<SeatKind, SeatKindInfo> = {
  normal: { name: "一般座位", desc: "", windMul: 1, speedMul: 1, color: 0xffffff },
  window: { name: "靠窗座位", desc: "風大(丟出的東西更容易被吹偏)", windMul: 1.8, speedMul: 1, color: 0x4dabf7 },
  fan: { name: "風扇旁座位", desc: "風影響小,出手穩定", windMul: 0.4, speedMul: 1, color: 0x51cf66 },
  boss: { name: "老闆位", desc: "射程 +25%", windMul: 1, speedMul: 1.25, color: 0xffd43b },
};

/** 每個座位的類型:第 0 欄靠窗、5 與 11 號靠風扇、3 號是老闆位 */
export const SEAT_KINDS: SeatKind[] = SEATS.map((_, i) => {
  if (i === 3) return "boss";
  if (i % SEAT_COLS === 0) return "window";
  if (i === 5 || i === 11) return "fan";
  return "normal";
});
