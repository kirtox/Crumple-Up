import type { ItemEffect, ItemId, StunTier } from "./items";
import type { Look } from "./look";
import type { BossTool } from "./rules";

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

/** 按住 Shift 衝刺 */
export interface SprintMsg {
  on: boolean;
}

/** 派對房:開房設定(建立房間時的 options)與房間列表的 metadata */
export interface PartyCreateOptions {
  name?: string;
  animal?: number;
  mode?: string;
  duration?: number;
  size?: number;
  map?: number;
}

export interface PartyMeta {
  hostName: string;
  mode: string;
  duration: number;
  size: number;
  map: number;
  /** lobby = 等人中(可加入),playing / ended = 已開打 */
  phase: string;
}

/** 派對房:換隊伍(0 或 1) */
export interface TeamMsg {
  team: number;
}

/** 派對房:換動物(等人階段) */
export interface AnimalMsg {
  animal: number;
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
  /** 重物打穿了格擋 */
  broken: boolean;
  /** 被彈回的物品打中 */
  reflected: boolean;
  /** 命中附帶的效果(咖啡/便利貼/汽水) */
  effect?: ItemEffect;
  /** 派對模式:這一擊扣的血量、被打者剩餘血量、是否擊殺 */
  damage?: number;
  hp?: number;
  killed?: boolean;
}

/** 更換外觀(欄位不合法的會被伺服器隨機補上) */
export interface LookMsg {
  look: Partial<Look>;
}

export interface EmoteMsg {
  id: number;
}

/** 快捷訊息(頭上泡泡) */
export interface EmoteEvent {
  from: string;
  id: number;
}

/** 伺服器通知(顯示在左上角訊息欄) */
export interface NoticeEvent {
  text: string;
}

/** 老闆拿出工具丟向某人(必中):因為被砍到(hit),或抬頭時看到他在丟東西(seen) */
export interface BossThrowEvent {
  id: number;
  tool: BossTool;
  target: string;
  targetName: string;
  reason: "hit" | "seen";
  /** 飛行秒數 */
  flight: number;
}

/** 老闆的工具命中 */
export interface BossHitEvent {
  id: number;
  tool: BossTool;
  target: string;
  targetName: string;
  tier: StunTier;
  duration: number;
}
