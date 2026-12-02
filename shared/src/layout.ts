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

export type SeatKind = "normal" | "window" | "fan" | "boss";

export interface SeatKindInfo {
  name: string;
  desc: string;
  /** 乘在風速上:你丟出的東西受風影響的程度 */
  windMul: number;
  /** 乘在出手速度上 */
  speedMul: number;
  /** 命中得分倍率 */
  scoreMul: number;
  color: number;
}

export const SEAT_KIND_INFO: Record<SeatKind, SeatKindInfo> = {
  normal: { name: "一般座位", desc: "", windMul: 1, speedMul: 1, scoreMul: 1, color: 0xffffff },
  window: { name: "靠窗座位", desc: "風大(丟出的東西更容易被吹偏),命中得分 +30%", windMul: 1.8, speedMul: 1, scoreMul: 1.3, color: 0x4dabf7 },
  fan: { name: "風扇旁座位", desc: "風影響小,出手穩定", windMul: 0.4, speedMul: 1, scoreMul: 1, color: 0x51cf66 },
  boss: { name: "老闆位", desc: "射程 +25%", windMul: 1, speedMul: 1.25, scoreMul: 1, color: 0xffd43b },
};

/** 每個座位的類型:第 0 欄靠窗、5 與 11 號靠風扇、3 號是老闆位 */
export const SEAT_KINDS: SeatKind[] = SEATS.map((_, i) => {
  if (i === 3) return "boss";
  if (i % SEAT_COLS === 0) return "window";
  if (i === 5 || i === 11) return "fan";
  return "normal";
});
