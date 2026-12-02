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
  score = 0;
  hits = 0;
  hurt = 0;
  blocks = 0;
  blocking = false;
  guardYaw = 0;
  /** 舉起格擋的伺服器模擬時間 */
  blockStart = 0;
  stamina = 1;
  crouching = false;
  /** 便利貼/咖啡的效果結束時間(伺服器模擬時間) */
  stickyEnd = 0;
  coffeeEnd = 0;
  /** 斷線保留中為 false */
  connected = true;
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
  score: "int32",
  hits: "uint16",
  hurt: "uint16",
  blocks: "uint16",
  blocking: "boolean",
  guardYaw: "float32",
  blockStart: "float64",
  stamina: "float32",
  crouching: "boolean",
  stickyEnd: "float64",
  coffeeEnd: "float64",
  connected: "boolean",
});

export class OfficeState extends Schema {
  players = new MapSchema<Player>();
  /** 伺服器模擬時間(秒),風場以此為時間軸 */
  time = 0;
}
defineTypes(OfficeState, {
  players: { map: Player },
  time: "float64",
});
