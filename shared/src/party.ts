import type { ItemDef, ItemId } from "./items";
import { Obstacle, box } from "./obstacles";
import type { Vec2 } from "./layout";

/** 派對模式:大廳走進派對門(或按右側的派對鈕)進入,可開新房間或加入已開的房間 */

export type PartyMode = "dm" | "territory";
export const PARTY_MODES: PartyMode[] = ["dm", "territory"];
export const PARTY_MODE_INFO: Record<PartyMode, { name: string; desc: string }> = {
  dm: { name: "死鬥", desc: "時間內擊殺對方人數最多的那隊獲勝" },
  territory: { name: "領地戰", desc: "把東西丟進對方的領地點累積能量,先填滿的那隊獲勝" },
};
export function isPartyMode(v: unknown): v is PartyMode {
  return v === "dm" || v === "territory";
}

/** 遊戲時間(秒),0 = 不限時 */
export const PARTY_DURATIONS = [180, 300, 600, 0];
export const PARTY_SIZES = [2, 4, 6];
export const durationLabel = (sec: number): string => (sec <= 0 ? "不限時" : `${sec / 60} 分鐘`);

/** 生命、復活與無敵 */
export const PARTY_MAX_HP = 100;
export const PARTY_RESPAWN_SECONDS = 10;
export const PARTY_RESPAWN_INVULN = 1;
/** 開打前的倒數秒數(期間不能動) */
export const PARTY_COUNTDOWN = 3;
/** 派對模式的暈眩時間倍率(被砸到只是短暫硬直,主要靠血量分勝負) */
export const PARTY_STUN_FACTOR = 0.4;
/** 不限時的死鬥:先達到這個擊殺數就獲勝 */
export const DM_UNLIMITED_KILL_TARGET = 20;
/** 領地戰:能量滿了就獲勝 */
export const TERRITORY_TARGET = 100;
/** 領地點的判定半徑:東西落在這個範圍內才算 */
export const TERRITORY_RADIUS = 1.2;
/** 結算畫面停留幾秒後,房間會把大家送回大廳 */
export const PARTY_RESULT_SECONDS = 12;

/** 各投擲物的基本傷害(滿速命中)與丟進領地點的能量 */
export const ITEM_DAMAGE: Record<ItemId, number> = {
  rubber: 2,
  paper: 5,
  sticky: 3,
  mouse: 9,
  soda: 12,
  coffee: 14,
  mug: 15,
  stapler: 22,
  plant: 60,
};
export const TERRITORY_ENERGY: Record<ItemId, number> = {
  rubber: 0.5,
  paper: 1,
  sticky: 1,
  mouse: 2,
  soda: 3,
  coffee: 3,
  mug: 3,
  stapler: 4,
  plant: 10,
};

/** 命中傷害:基本傷害 x 撞擊速度比(用力丟的比較痛,0.4 ~ 1.1 倍) */
export function damageFor(item: ItemDef, speed: number): number {
  const f = Math.min(1.1, Math.max(0.4, 0.4 + (0.6 * speed) / item.maxSpeed));
  return Math.max(1, Math.round(ITEM_DAMAGE[item.id] * f));
}

/** 隊伍顏色 */
export const TEAM_COLORS = [0xff6b6b, 0x4dabf7];
export const TEAM_NAMES = ["紅隊", "藍隊"];

/** 可選的動物(外觀暫時一樣的數值,各自的素質與能力之後再設計) */
export interface AnimalDef {
  id: number;
  name: string;
  emoji: string;
  /** 身體主色、肚皮/臉的淺色、深色(耳朵、鼻子) */
  fur: number;
  belly: number;
  dark: number;
}
export const ANIMALS: AnimalDef[] = [
  { id: 0, name: "貓咪", emoji: "🐱", fur: 0xffa94d, belly: 0xffe8cc, dark: 0xd9480f },
  { id: 1, name: "小狗", emoji: "🐶", fur: 0xd2a679, belly: 0xfff4e6, dark: 0x6f4522 },
  { id: 2, name: "熊熊", emoji: "🐻", fur: 0x9c6b3f, belly: 0xe8c9a0, dark: 0x4a2f17 },
  { id: 3, name: "兔兔", emoji: "🐰", fur: 0xf1f3f5, belly: 0xffd6e0, dark: 0xff8fab },
  { id: 4, name: "熊貓", emoji: "🐼", fur: 0xffffff, belly: 0xf1f3f5, dark: 0x212529 },
  { id: 5, name: "小鴨", emoji: "🦆", fur: 0xffe066, belly: 0xfff3bf, dark: 0xff922b },
];
export const isAnimalId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < ANIMALS.length;

/** 大廳右側的派對門:走進這個範圍就會打開派對選單(門的柱子畫在 x ≈ 19.3) */
export const PARTY_DOOR = { x: 19.3, y0: 14.3, y1: 16.1, trigger: 18.7 };
export const inPartyDoor = (x: number, y: number): boolean => x >= PARTY_DOOR.trigger && y >= PARTY_DOOR.y0 && y <= PARTY_DOOR.y1;

/** ---- 對戰場地 ---- */

export interface ArenaMap {
  id: number;
  name: string;
  desc: string;
  /** 可走動範圍(人的中心點不能超出) */
  bounds: { x0: number; y0: number; x1: number; y1: number };
  /** 兩隊的出生點(復活也回到這裡) */
  spawns: [Vec2[], Vec2[]];
  /** 兩隊各自的領地點(在自己這一半;要丟進「對方」的領地點才得能量) */
  points: [Vec2, Vec2];
  obstacles: Obstacle[];
  /** 地板顏色 */
  floor: [number, number];
}

const column = (x: number, ys: number[]): Vec2[] => ys.map((y) => ({ x, y }));

export const ARENAS: ArenaMap[] = [
  {
    id: 0,
    name: "開放廣場",
    desc: "寬敞的場地,中間有幾道矮牆可以躲",
    bounds: { x0: 1, y0: 3, x1: 19, y1: 15 },
    spawns: [column(2.6, [5.5, 9, 12.5]), column(17.4, [5.5, 9, 12.5])],
    points: [{ x: 5.2, y: 9 }, { x: 14.8, y: 9 }],
    obstacles: [box(9.2, 8.1, 10.8, 9.9, 1.6), box(8.8, 4.6, 11.2, 5.8, 1.5), box(8.8, 12.2, 11.2, 13.4, 1.5)],
    floor: [0xa5d8ff, 0x91c8f5],
  },
  {
    id: 1,
    name: "長廊",
    desc: "又長又窄,柱子後面最適合伏擊",
    bounds: { x0: 1, y0: 5.5, x1: 19, y1: 12.5 },
    spawns: [column(2.4, [7, 9, 11]), column(17.6, [7, 9, 11])],
    points: [{ x: 4.6, y: 9 }, { x: 15.4, y: 9 }],
    obstacles: [box(7.3, 6.5, 8.5, 7.7, 1.6), box(7.3, 10.3, 8.5, 11.5, 1.6), box(11.5, 6.5, 12.7, 7.7, 1.6), box(11.5, 10.3, 12.7, 11.5, 1.6), box(9.4, 8.6, 10.6, 9.4, 0.9)],
    floor: [0xffe29a, 0xffd777],
  },
  {
    id: 2,
    name: "擂台",
    desc: "小小的擂台,四根柱子,近身肉搏",
    bounds: { x0: 3, y0: 3, x1: 17, y1: 15 },
    spawns: [column(4.3, [5.5, 9, 12.5]), column(15.7, [5.5, 9, 12.5])],
    points: [{ x: 6.4, y: 9 }, { x: 13.6, y: 9 }],
    obstacles: [box(7.9, 5.4, 9.0, 6.5, 1.6), box(7.9, 11.5, 9.0, 12.6, 1.6), box(11.0, 5.4, 12.1, 6.5, 1.6), box(11.0, 11.5, 12.1, 12.6, 1.6), box(9.3, 8.5, 10.7, 9.5, 0.9)],
    floor: [0xb2f2bb, 0x9be3a6],
  },
];

/** 一個點是不是在某隊「對方」的領地點範圍內:回傳被丟中的領地所屬隊伍(0/1),沒有則 -1 */
export function territoryAt(map: ArenaMap, x: number, y: number): number {
  for (let team = 0; team < 2; team++) {
    const p = map.points[team];
    if (Math.hypot(p.x - x, p.y - y) <= TERRITORY_RADIUS) return team;
  }
  return -1;
}
