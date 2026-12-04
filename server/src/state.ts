import { MapSchema, Schema, defineTypes } from "@colyseus/schema";

export class Player extends Schema {
  id = "";
  name = "";
  x = 0;
  y = 0;
  facing = 0;
  /** 目前座位索引,-1 = 沒坐 */
  seat = -1;
  seated = false;
  /** 暈眩結束的伺服器模擬時間 */
  stunEnd = 0;
  stunTier = "";
  color = 0;
  skin = 0;
  hair = 0;
  hairColor = 0;
  acc = 0;
  outfit = 0;
  build = 0;
  blocking = false;
  guardYaw = 0;
  /** 舉起格擋的伺服器模擬時間 */
  blockStart = 0;
  stamina = 1;
  crouching = false;
  /** 衝刺體力(1 = 滿)與是否正在衝刺 */
  run = 1;
  sprinting = false;
  /** 便利貼/咖啡的效果結束時間(伺服器模擬時間) */
  stickyEnd = 0;
  coffeeEnd = 0;
  /** 斷線保留中為 false */
  connected = true;
  /** 登入時間:現實時間(毫秒時間戳)、當時的伺服器模擬時間,以及這次登入前的累計在線秒數 */
  loginAt = 0;
  joinTime = 0;
  totalBefore = 0;
  /** ---- 派對模式 ---- */
  /** 動物編號(-1 = 沒選,大廳用自訂外觀) */
  animal = -1;
  /** 隊伍 0 / 1(-1 = 不在隊伍) */
  team = -1;
  hp = 100;
  dead = false;
  /** 復活的伺服器模擬時間(dead 時有效) */
  respawnAt = 0;
  /** 無敵到什麼時候(復活後 1 秒) */
  invulnEnd = 0;
  kills = 0;
  deaths = 0;
}
defineTypes(Player, {
  id: "string",
  name: "string",
  x: "float32",
  y: "float32",
  facing: "float32",
  seat: "int8",
  seated: "boolean",
  stunEnd: "float64",
  stunTier: "string",
  color: "uint8",
  skin: "uint8",
  hair: "uint8",
  hairColor: "uint8",
  acc: "uint8",
  outfit: "uint8",
  build: "uint8",
  blocking: "boolean",
  guardYaw: "float32",
  blockStart: "float64",
  stamina: "float32",
  crouching: "boolean",
  run: "float32",
  sprinting: "boolean",
  stickyEnd: "float64",
  coffeeEnd: "float64",
  connected: "boolean",
  loginAt: "float64",
  joinTime: "float64",
  totalBefore: "float64",
  animal: "int8",
  team: "int8",
  hp: "int16",
  dead: "boolean",
  respawnAt: "float64",
  invulnEnd: "float64",
  kills: "uint16",
  deaths: "uint16",
});

export class OfficeState extends Schema {
  players = new MapSchema<Player>();
  /** 伺服器模擬時間(秒),風場以此為時間軸 */
  time = 0;
  /** 老闆階段(away / enter / work / warn / inspect / leave)、該階段開始與結束的模擬時間 */
  bossPhase = "away";
  bossStart = 0;
  bossEnd = 0;
  /** 抬頭巡視時先往哪一側轉頭(1 或 -1) */
  bossDir = 1;
}
defineTypes(OfficeState, {
  players: { map: Player },
  time: "float64",
  bossPhase: "string",
  bossStart: "float64",
  bossEnd: "float64",
  bossDir: "int8",
});

/** 派對房的狀態:房間設定 + 對戰進度 */
export class PartyState extends OfficeState {
  /** lobby(等人/選隊)、playing(倒數與對戰中)、ended(結算) */
  phase = "lobby";
  mode = "dm";
  map = 0;
  /** 遊戲秒數,0 = 不限時 */
  duration = 0;
  /** 玩家人數上限 2 / 4 / 6 */
  size = 2;
  hostId = "";
  /** 正式開打(倒數結束)與結束的伺服器模擬時間;endAt = 0 代表不限時 */
  goAt = 0;
  endAt = 0;
  /** 兩隊的擊殺數(死鬥)或領地能量(領地戰) */
  score0 = 0;
  score1 = 0;
  /** 勝利隊伍 0 / 1,2 = 平手,-1 = 尚未分出勝負 */
  winner = -1;
}
defineTypes(PartyState, {
  phase: "string",
  mode: "string",
  map: "uint8",
  duration: "uint16",
  size: "uint8",
  hostId: "string",
  goAt: "float64",
  endAt: "float64",
  score0: "float32",
  score1: "float32",
  winner: "int8",
});
