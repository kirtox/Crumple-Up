/** 格擋(舉資料夾板)參數 */
export const GUARD_HALF_ANGLE = Math.PI / 3; // 正前方 120°
export const GUARD_PERFECT_WINDOW = 0.3; // 舉起後這段時間內擋到 = 完美彈回(秒)
export const GUARD_MIN_STAMINA = 0.2;
export const GUARD_START_COST = 0.12;
export const GUARD_DRAIN = 0.4; // 每秒消耗(滿體力約 2.5 秒)
export const GUARD_REGEN = 0.25; // 每秒回復
export const GUARD_RERAISE_DELAY = 0.35;
export const GUARD_WALK_FACTOR = 0.5;
export const GUARD_SCORE = 3;
export const GUARD_PERFECT_SCORE = 8;
export const REFLECT_BONUS = 1.5;
/** 重物打穿格擋時,暈眩時間倍率 */
export const BREAK_STUN_FACTOR = 0.5;

export type GuardKind = "block" | "perfect";

export interface GuardEvent {
  kind: GuardKind;
  blocker: string;
  blockerName: string;
  thrower: string;
  throwerName: string;
  item: string;
  gain: number;
  x: number;
  y: number;
}
