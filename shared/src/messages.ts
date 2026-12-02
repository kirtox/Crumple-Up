import type { ItemEffect, ItemId, StunTier } from "./items";

/** client -> server */
export interface MoveMsg {
  dx: number;
  dy: number;
}

export interface CrouchMsg {
  on: boolean;
}

export interface ThrowMsg {
  item: ItemId;
  yaw: number;
  /** 0..1 */
  power: number;
}

export interface GuardMsg {
  on: boolean;
  yaw: number;
}

/** server -> clients */
export interface ThrowEvent {
  id: number;
  thrower: string;
  item: ItemId;
  /** 發射時的伺服器模擬時間 */
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** 風速倍率與忽略的座位(用戶端重算彈道需要) */
  wm: number;
  skip: number;
}

export interface ProjEndEvent {
  id: number;
  x: number;
  y: number;
  hit: boolean;
}

/** 碳酸飲料爆開 */
export interface ExplodeEvent {
  x: number;
  y: number;
  z: number;
  radius: number;
  item: ItemId;
}

export interface HitEvent {
  thrower: string;
  throwerName: string;
  target: string;
  targetName: string;
  item: ItemId;
  tier: StunTier;
  duration: number;
  speed: number;
  gain: number;
  /** 重物打穿了格擋 */
  broken: boolean;
  /** 被彈回的物品打中 */
  reflected: boolean;
  /** 命中附帶的效果(咖啡/便利貼/汽水) */
  effect?: ItemEffect;
}
