export type ItemId = "paper" | "mug" | "stapler" | "plant" | "rubber" | "coffee" | "sticky" | "mouse" | "soda";
export type StunTier = "light" | "medium" | "heavy";
/** 命中後的額外效果 */
export type ItemEffect = "coffee" | "sticky" | "soda";

export interface ItemDef {
  id: ItemId;
  name: string;
  /** 公斤,用來算撞擊動能 */
  mass: number;
  /** 碰撞半徑(公尺):撞家具用;命中人的判定範圍見 itemHitRadius */
  radius: number;
  /** 空氣阻力係數 k:a = k * (風速 - 物體速度),越大越容易被風吹 */
  drag: number;
  /** 蓄力滿時的出手速度(公尺/秒),由質量決定:越重越慢、越輕越快(見 throwSpeedFor) */
  maxSpeed: number;
  /** 重物:格擋會被打穿 */
  heavy: boolean;
  /** 撞到家具/地板的反彈係數 */
  bounce: number;
  /** 落地也會彈(滑鼠) */
  groundBounce: boolean;
  /** 此物品的投擲冷卻(秒) */
  cooldown: number;
  effect?: ItemEffect;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  paper: { id: "paper", name: "紙球", mass: 0.05, radius: 0.15, drag: 0.6, maxSpeed: throwSpeedFor(0.05), heavy: false, bounce: 0.3, groundBounce: false, cooldown: 0.6 },
  mug: { id: "mug", name: "馬克杯", mass: 0.35, radius: 0.2, drag: 0.12, maxSpeed: throwSpeedFor(0.35), heavy: false, bounce: 0.35, groundBounce: false, cooldown: 1.5 },
  stapler: { id: "stapler", name: "釘書機", mass: 0.6, radius: 0.2, drag: 0.06, maxSpeed: throwSpeedFor(0.6), heavy: false, bounce: 0.25, groundBounce: false, cooldown: 2 },
  plant: { id: "plant", name: "盆栽", mass: 2.5, radius: 0.35, drag: 0.03, maxSpeed: throwSpeedFor(2.5), heavy: true, bounce: 0.15, groundBounce: false, cooldown: 4 },
  rubber: { id: "rubber", name: "橡皮筋", mass: 0.01, radius: 0.1, drag: 0.05, maxSpeed: throwSpeedFor(0.01), heavy: false, bounce: 0.4, groundBounce: false, cooldown: 0.25 },
  coffee: { id: "coffee", name: "咖啡", mass: 0.4, radius: 0.2, drag: 0.1, maxSpeed: throwSpeedFor(0.4), heavy: false, bounce: 0.2, groundBounce: false, cooldown: 3, effect: "coffee" },
  sticky: { id: "sticky", name: "便利貼", mass: 0.02, radius: 0.18, drag: 0.9, maxSpeed: throwSpeedFor(0.02), heavy: false, bounce: 0.1, groundBounce: false, cooldown: 2, effect: "sticky" },
  mouse: { id: "mouse", name: "滑鼠", mass: 0.12, radius: 0.17, drag: 0.08, maxSpeed: throwSpeedFor(0.12), heavy: false, bounce: 0.85, groundBounce: true, cooldown: 1.5 },
  soda: { id: "soda", name: "碳酸飲料", mass: 0.35, radius: 0.2, drag: 0.1, maxSpeed: throwSpeedFor(0.35), heavy: false, bounce: 0, groundBounce: false, cooldown: 5, effect: "soda" },
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

/**
 * 質量 -> 滿力出手速度:越重越慢、射程越短,越輕越快、射程越遠。
 * 平滑的遞減曲線:極輕的約 16.5 m/s,0.6 kg 約 10.7 m/s,2.5 kg 約 6.4 m/s,永遠不低於 3 m/s。
 */
export function throwSpeedFor(mass: number): number {
  const m = Math.max(0, mass);
  return Math.round((3 + 14 / (1 + Math.pow(m / 0.6, 0.8))) * 100) / 100;
}

/** 命中判定的範圍倍率:物體越大,影響(命中)範圍越大,越容易打中 */
export const ITEM_HIT_SCALE = 1.6;

/** 物品的命中判定半徑(再加上目標的半徑就是實際能打到的距離) */
export function itemHitRadius(item: ItemDef): number {
  return item.radius * ITEM_HIT_SCALE;
}

export function isItemId(v: unknown): v is ItemId {
  return typeof v === "string" && Object.prototype.hasOwnProperty.call(ITEMS, v);
}

/** 依撞擊動能決定暈眩等級與時間(秒) */
export function stunFor(item: ItemDef, impactSpeed: number): { tier: StunTier; duration: number; energy: number } {
  const energy = 0.5 * item.mass * impactSpeed * impactSpeed;
  const duration = 0.4 + 3.5 * Math.min(1, energy / 60);
  const tier: StunTier = duration < 0.9 ? "light" : duration < 2.4 ? "medium" : "heavy";
  return { tier, duration, energy };
}
