export type ItemId = "paper" | "mug" | "stapler" | "plant" | "rubber" | "coffee" | "sticky" | "mouse" | "soda";
export type StunTier = "light" | "medium" | "heavy";
/** 命中後的額外效果 */
export type ItemEffect = "coffee" | "sticky" | "soda";

export interface ItemDef {
  id: ItemId;
  name: string;
  /** 公斤,用來算撞擊動能 */
  mass: number;
  /** 碰撞半徑(公尺) */
  radius: number;
  /** 空氣阻力係數 k:a = k * (風速 - 物體速度),越大越容易被風吹 */
  drag: number;
  /** 蓄力滿時的出手速度(公尺/秒) */
  maxSpeed: number;
  /** 命中得分倍率 */
  scoreMult: number;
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
  paper: { id: "paper", name: "紙球", mass: 0.05, radius: 0.15, drag: 0.6, maxSpeed: 14, scoreMult: 1, heavy: false, bounce: 0.3, groundBounce: false, cooldown: 0.6 },
  mug: { id: "mug", name: "馬克杯", mass: 0.35, radius: 0.2, drag: 0.12, maxSpeed: 13, scoreMult: 1.5, heavy: false, bounce: 0.35, groundBounce: false, cooldown: 1.5 },
  stapler: { id: "stapler", name: "釘書機", mass: 0.6, radius: 0.2, drag: 0.06, maxSpeed: 11, scoreMult: 2, heavy: false, bounce: 0.25, groundBounce: false, cooldown: 2 },
  plant: { id: "plant", name: "盆栽", mass: 2.5, radius: 0.35, drag: 0.03, maxSpeed: 8, scoreMult: 3, heavy: true, bounce: 0.15, groundBounce: false, cooldown: 4 },
  rubber: { id: "rubber", name: "橡皮筋", mass: 0.01, radius: 0.1, drag: 0.05, maxSpeed: 16, scoreMult: 0.6, heavy: false, bounce: 0.4, groundBounce: false, cooldown: 0.25 },
  coffee: { id: "coffee", name: "咖啡", mass: 0.4, radius: 0.2, drag: 0.1, maxSpeed: 12, scoreMult: 1.5, heavy: false, bounce: 0.2, groundBounce: false, cooldown: 3, effect: "coffee" },
  sticky: { id: "sticky", name: "便利貼", mass: 0.02, radius: 0.18, drag: 0.9, maxSpeed: 12, scoreMult: 1, heavy: false, bounce: 0.1, groundBounce: false, cooldown: 2, effect: "sticky" },
  mouse: { id: "mouse", name: "滑鼠", mass: 0.12, radius: 0.17, drag: 0.08, maxSpeed: 13, scoreMult: 1.2, heavy: false, bounce: 0.85, groundBounce: true, cooldown: 1.5 },
  soda: { id: "soda", name: "碳酸飲料", mass: 0.35, radius: 0.2, drag: 0.1, maxSpeed: 12, scoreMult: 1.5, heavy: false, bounce: 0, groundBounce: false, cooldown: 5, effect: "soda" },
};

export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];

export function isItemId(v: unknown): v is ItemId {
  return typeof v === "string" && v in ITEMS;
}

/** 依撞擊動能決定暈眩等級與時間(秒) */
export function stunFor(item: ItemDef, impactSpeed: number): { tier: StunTier; duration: number; energy: number } {
  const energy = 0.5 * item.mass * impactSpeed * impactSpeed;
  const duration = 0.4 + 3.5 * Math.min(1, energy / 60);
  const tier: StunTier = duration < 0.9 ? "light" : duration < 2.4 ? "medium" : "heavy";
  return { tier, duration, energy };
}
