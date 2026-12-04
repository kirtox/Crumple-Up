import Phaser from "phaser";
import { AC, BOSS_DESK, BOSS_DOOR, BOSS_DOOR_H, BOSS_DOOR_W, BOSS_SEAT, LOUNGE_ITEMS, LOUNGE_Y, PARTY_DOOR, SEATS, SEAT_KINDS, SEAT_KIND_INFO, WINDOW, WORLD_H, WORLD_W } from "@crumple/shared";
import { P3, TH, TW, depthOf, drawBox, ellipse3, poly, shade, toScreen } from "./iso";

const WALL_H = 3.6;
const FLOOR_LOUNGE_Y = Math.floor(LOUNGE_Y - 0.6); // 地板分區線(整數格)
const FONT = "Microsoft JhengHei, sans-serif";
const BACK_WALL_ANGLE = Math.atan2(TH, TW);

const CHAIR_COLORS = [0xff6b6b, 0x4dabf7, 0xffd43b, 0x51cf66, 0xcc5de8, 0xff922b, 0x20c997];
const FLOOR_BANDS: { y1: number; c: number }[] = [
  { y1: 4.2, c: 0x9fe3d8 },
  { y1: 7.6, c: 0xffe29a },
  { y1: 11, c: 0xffb5a7 },
  { y1: 99, c: 0xa5d8ff },
];

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type G = Phaser.GameObjects.Graphics;

/** 有深度排序的物件:以前緣中心點決定深度 */
function obj(scene: Phaser.Scene, dx: number, dy: number, draw: (g: G) => void): void {
  const g = scene.add.graphics().setDepth(depthOf(dx, dy));
  draw(g);
}

const wallY = (g: G, c: number, x0: number, x1: number, z0: number, z1: number, a = 1) =>
  poly(g, c, [[x0, 0, z0], [x1, 0, z0], [x1, 0, z1], [x0, 0, z1]], a);
const wallX = (g: G, c: number, y0: number, y1: number, z0: number, z1: number, a = 1) =>
  poly(g, c, [[0, y0, z0], [0, y1, z0], [0, y1, z1], [0, y0, z1]], a);

function line3(g: G, w: number, c: number, a: P3, b: P3, alpha = 1): void {
  const p = toScreen(...a);
  const q = toScreen(...b);
  g.lineStyle(w, c, alpha);
  g.lineBetween(p.x, p.y, q.x, q.y);
}

export function buildOffice(scene: Phaser.Scene): void {
  const bg = scene.add.graphics().setDepth(-10000);
  drawFloor(bg);
  drawWalls(bg);
  drawBackWall(scene, bg);
  drawLeftWall(bg);
  drawBunting(bg);

  SEATS.forEach((s, i) => buildWorkstation(scene, s.x, s.y, i));
  buildBossDesk(scene);
  SEATS.forEach((s, i) => drawSeatMarker(scene, s.x, s.y, i));
  buildLounge(scene);
  buildPartyDoor(scene);
}

/** 特殊座位的地板光圈與標記 */
function drawSeatMarker(scene: Phaser.Scene, sx: number, sy: number, index: number): void {
  const kind = SEAT_KINDS[index];
  if (kind === "normal") return;
  const info = SEAT_KIND_INFO[kind];
  const g = scene.add.graphics().setDepth(-9500);
  ellipse3(g, info.color, [sx, sy, 0], [0.95, 0, 0], [0, 0.95, 0], 0.28);
  ellipse3(g, info.color, [sx, sy, 0], [0.75, 0, 0], [0, 0.75, 0], 0.35);
  const p = toScreen(sx, sy - 1.05, 0);
  const label = kind === "window" ? "靠窗" : kind === "fan" ? "風扇" : "老闆位";
  scene.add
    .text(p.x, p.y, label, {
      fontSize: "13px",
      fontFamily: FONT,
      fontStyle: "bold",
      color: "#" + info.color.toString(16).padStart(6, "0"),
      stroke: "#000000",
      strokeThickness: 3,
    })
    .setOrigin(0.5)
    .setAlpha(0.9)
    .setDepth(-9400);
}

// ---------------------------------------------------------------- floor/wall

function drawFloor(g: G): void {
  for (let i = 0; i < WORLD_W; i++) {
    for (let j = 0; j < WORLD_H; j++) {
      let c: number;
      if (j >= FLOOR_LOUNGE_Y) {
        c = shade(0xe0b988, i % 2 === 0 ? 1 : 0.94); // 木地板
      } else {
        const band = FLOOR_BANDS.find((b) => j + 0.5 < b.y1) ?? FLOOR_BANDS[3];
        c = shade(band.c, (i + j) % 2 === 0 ? 1 : 0.93); // 彩色方塊地毯
      }
      poly(g, c, [[i, j, 0], [i + 1, j, 0], [i + 1, j + 1, 0], [i, j + 1, 0]]);
    }
  }
  // 分區警示條
  for (let i = 0; i < WORLD_W * 2; i++) {
    poly(g, i % 2 === 0 ? 0xffd43b : 0x343a40, [
      [i / 2, FLOOR_LOUNGE_Y, 0],
      [i / 2 + 0.5, FLOOR_LOUNGE_Y, 0],
      [i / 2 + 0.5, FLOOR_LOUNGE_Y + 0.12, 0],
      [i / 2, FLOOR_LOUNGE_Y + 0.12, 0],
    ]);
  }
  // 休息區圓形大地毯
  ellipse3(g, 0xff8fab, [10, 16.3, 0], [4.6, 0, 0], [0, 1.65, 0]);
  ellipse3(g, 0xffd6e0, [10, 16.3, 0], [4.1, 0, 0], [0, 1.45, 0]);
  ellipse3(g, 0xffb3c6, [10, 16.3, 0], [3.4, 0, 0], [0, 1.2, 0]);
  ellipse3(g, 0xfff0f3, [10, 16.3, 0], [2.6, 0, 0], [0, 0.9, 0]);
}

function drawWalls(g: G): void {
  // 後牆 y=0、左牆 x=0
  wallY(g, 0xfff3dc, 0, WORLD_W, 0, WALL_H);
  wallX(g, 0xffe6c4, 0, WORLD_H, 0, WALL_H);
  // 下半部彩色護牆
  wallY(g, 0x38b6a4, 0, WORLD_W, 0, 0.9);
  wallX(g, 0x2f9e8f, 0, 12.2, 0, 0.9);
  // 休息區那面牆漆成珊瑚紅
  wallX(g, 0xff8787, 12.2, WORLD_H, 0, WALL_H);
  wallX(g, 0xfa5252, 12.2, WORLD_H, 0, 0.9);
  // 踢腳板與天花板收邊
  wallY(g, 0xffffff, 0, WORLD_W, 0.9, 0.98);
  wallX(g, 0xffffff, 0, WORLD_H, 0.9, 0.98);
  wallY(g, 0xe9ecef, 0, WORLD_W, WALL_H - 0.12, WALL_H);
  wallX(g, 0xe9ecef, 0, WORLD_H, WALL_H - 0.12, WALL_H);
}

function drawBackWall(scene: Phaser.Scene, g: G): void {
  // 霓虹招牌
  wallY(g, 0x212529, 1.2, 6.4, 1.75, 3.0);
  const edge: [number, number][] = [[1.3, 1.85], [6.3, 1.85], [6.3, 2.9], [1.3, 2.9]];
  for (let i = 0; i < 4; i++) {
    const a = edge[i];
    const b = edge[(i + 1) % 4];
    line3(g, 3, 0xff4fa3, [a[0], 0, a[1]], [b[0], 0, b[1]]);
  }
  const sign = toScreen(3.85, 0, 2.38);
  scene.add
    .text(sign.x, sign.y, "CRUMPLE-UP", { fontSize: "22px", fontStyle: "bold", fontFamily: "Arial Black, Arial, sans-serif", color: "#ffd6f0", stroke: "#ff4fa3", strokeThickness: 3 })
    .setOrigin(0.5)
    .setRotation(BACK_WALL_ANGLE)
    .setDepth(-9000);

  // 海報 A:紙球
  wallY(g, 0x845ef7, 7.0, 8.3, 1.5, 2.8);
  wallY(g, 0xf3f0ff, 7.1, 8.2, 1.6, 2.7);
  ellipse3(g, 0xf8f9fa, [7.65, 0.02, 2.35], [0.28, 0, 0], [0, 0, 0.28]);
  ellipse3(g, 0xced4da, [7.72, 0.02, 2.3], [0.12, 0, 0], [0, 0, 0.1]);
  line3(g, 2, 0x845ef7, [7.25, 0.02, 1.85], [8.05, 0.02, 1.85]);
  line3(g, 2, 0x845ef7, [7.35, 0.02, 1.7], [7.95, 0.02, 1.7]);

  // 掛鐘
  ellipse3(g, 0x343a40, [12.6, 0.02, 2.5], [0.5, 0, 0], [0, 0, 0.5]);
  ellipse3(g, 0xffffff, [12.6, 0.02, 2.5], [0.42, 0, 0], [0, 0, 0.42]);
  line3(g, 2.5, 0x212529, [12.6, 0.03, 2.5], [12.6, 0.03, 2.8]);
  line3(g, 2.5, 0x212529, [12.6, 0.03, 2.5], [12.82, 0.03, 2.4]);

  // 白板 + 便利貼
  wallY(g, 0xadb5bd, 13.6, 17.8, 1.25, 2.95);
  wallY(g, 0xffffff, 13.7, 17.7, 1.35, 2.85);
  const notes = [0xffd43b, 0xff8787, 0x69db7c, 0x74c0fc, 0xffa94d, 0xda77f2];
  notes.forEach((c, i) => {
    const nx = 13.9 + (i % 3) * 0.45;
    const nz = 2.25 - Math.floor(i / 3) * 0.45;
    wallY(g, c, nx, nx + 0.36, nz, nz + 0.36);
  });
  line3(g, 2, 0x228be6, [15.4, 0.02, 2.6], [17.4, 0.02, 2.6]);
  line3(g, 2, 0xe03131, [15.4, 0.02, 2.3], [16.8, 0.02, 2.3]);
  line3(g, 2, 0x2f9e44, [15.4, 0.02, 2.0], [17.0, 0.02, 2.0]);
  const wb = toScreen(16.5, 0, 1.6);
  scene.add
    .text(wb.x, wb.y, "本週KPI: 命中率↑", { fontSize: "11px", fontFamily: FONT, color: "#c92a2a" })
    .setOrigin(0.5)
    .setRotation(BACK_WALL_ANGLE)
    .setDepth(-9000);
  wallY(g, 0x495057, 14.6, 17.0, 1.2, 1.28); // 板擦槽

  // 海報 B(往右挺開讓出老闆的門)
  wallY(g, 0xff922b, 11.0, 12.0, 1.5, 2.8);
  wallY(g, 0xfff4e6, 11.08, 11.92, 1.6, 2.7);
  const pb = toScreen(11.5, 0, 2.2);
  scene.add
    .text(pb.x, pb.y, "KEEP\nCALM &\nTHROW", { fontSize: "8px", fontStyle: "bold", fontFamily: "Arial, sans-serif", color: "#d9480f", align: "center" })
    .setOrigin(0.5)
    .setRotation(BACK_WALL_ANGLE)
    .setDepth(-9000);

  // 老闆進出的門(平時關著,老闆進出時 GameScene 會畫開門的樣子)
  {
    const x0 = BOSS_DOOR.x - BOSS_DOOR_W / 2;
    const x1 = BOSS_DOOR.x + BOSS_DOOR_W / 2;
    wallY(g, 0x5c3a21, x0 - 0.12, x1 + 0.12, 0, BOSS_DOOR_H + 0.12);
    wallY(g, 0xb9814a, x0, x1, 0, BOSS_DOOR_H);
    wallY(g, 0xa06a38, x0 + 0.12, x1 - 0.12, 0.15, 1.0);
    wallY(g, 0xa06a38, x0 + 0.12, x1 - 0.12, 1.2, BOSS_DOOR_H - 0.15);
    ellipse3(g, 0xffd43b, [x1 - 0.2, 0.02, 1.15], [0.07, 0, 0], [0, 0, 0.07]);
    wallY(g, 0x212529, BOSS_DOOR.x - 0.45, BOSS_DOOR.x + 0.45, BOSS_DOOR_H + 0.25, BOSS_DOOR_H + 0.55);
    const sign = toScreen(BOSS_DOOR.x, 0, BOSS_DOOR_H + 0.4);
    scene.add
      .text(sign.x, sign.y, "BOSS", { fontSize: "11px", fontStyle: "bold", fontFamily: "Arial Black, Arial, sans-serif", color: "#ffd43b" })
      .setOrigin(0.5)
      .setRotation(BACK_WALL_ANGLE)
      .setDepth(-9000);
  }

  // 冷氣出風口以外的牆面小物:冷氣上方裝飾條
  wallY(g, 0x74c0fc, AC.x - 1.4, AC.x + 1.4, 2.95, 3.05);
}

function drawLeftWall(g: G): void {
  const { y0, y1, z0, z1 } = WINDOW;
  // 窗框、天空與城市天際線
  wallX(g, 0xffffff, y0 - 0.15, y1 + 0.15, z0 - 0.15, z1 + 0.15);
  wallX(g, 0x74c0fc, y0, y1, z0, z1);
  wallX(g, 0xa5d8ff, y0, y1, z0 + (z1 - z0) * 0.5, z1);
  wallX(g, 0xd0ebff, y0, y1, z0 + (z1 - z0) * 0.8, z1);
  ellipse3(g, 0xfff3bf, [0, y0 + 1.6, z1 - 0.4], [0, 0.35, 0], [0, 0, 0.35]);
  ellipse3(g, 0xffffff, [0, y1 - 2.4, z1 - 0.55], [0, 0.8, 0], [0, 0, 0.17], 0.9);
  ellipse3(g, 0xffffff, [0, y1 - 3.2, z1 - 0.45], [0, 0.5, 0], [0, 0, 0.12], 0.9);
  const heights = [0.7, 1.1, 0.55, 0.95, 0.8, 1.2, 0.6, 0.9, 0.75];
  heights.forEach((h, i) => {
    const by = y0 + i;
    wallX(g, i % 2 === 0 ? 0x748ffc : 0x5c7cfa, by, by + 0.92, z0, z0 + h);
    for (let k = 0; k < Math.floor(h / 0.28); k++) {
      wallX(g, 0xffec99, by + 0.18, by + 0.32, z0 + 0.12 + k * 0.28, z0 + 0.24 + k * 0.28);
      wallX(g, 0xffec99, by + 0.56, by + 0.7, z0 + 0.12 + k * 0.28, z0 + 0.24 + k * 0.28);
    }
  });
  // 窗框十字
  for (let y = y0 + 3; y < y1; y += 3) line3(g, 4, 0xffffff, [0, y, z0], [0, y, z1]);
  line3(g, 4, 0xffffff, [0, y0, (z0 + z1) / 2], [0, y1, (z0 + z1) / 2]);
  // 窗簾(兩側)
  wallX(g, 0xff8fab, y0 - 0.45, y0 + 0.55, z0 - 0.2, z1 + 0.3);
  wallX(g, 0xff8fab, y1 - 0.55, y1 + 0.45, z0 - 0.2, z1 + 0.3);
  for (const base of [y0 - 0.45, y1 - 0.55]) {
    for (let k = 1; k < 4; k++) line3(g, 2, 0xe64980, [0, base + k * 0.25, z0 - 0.2], [0, base + k * 0.25, z1 + 0.3], 0.6);
  }
  // 窗簾桿
  line3(g, 4, 0x5c3a21, [0, y0 - 0.6, z1 + 0.32], [0, y1 + 0.6, z1 + 0.32]);

  // 飛鎢靶(珊瑚牆,掛在大型家電的上方)
  const rings = [0x212529, 0xf8f9fa, 0x2f9e44, 0xe03131, 0xf8f9fa, 0x212529];
  rings.forEach((c, i) => {
    const r = 0.5 - i * 0.08;
    ellipse3(g, c, [0, 15.7, 2.85], [0, r, 0], [0, 0, r]);
  });
  ellipse3(g, 0xe03131, [0, 15.7, 2.85], [0, 0.06, 0], [0, 0, 0.06]);

  // 海報(休息區)
  wallX(g, 0xffd43b, 13.1, 14.4, 2.15, 3.3);
  wallX(g, 0xfff9db, 13.2, 14.3, 2.25, 3.2);
  ellipse3(g, 0xff6b6b, [0, 13.75, 2.85], [0, 0.32, 0], [0, 0, 0.32]);
  line3(g, 3, 0xff6b6b, [0, 13.45, 2.5], [0, 14.05, 2.5]);

  // 牆上層板與書(在咖啡機上方)
  wallX(g, 0x8d5a2b, 16.9, 18, 2.2, 2.26);
  const books = [0xe03131, 0x228be6, 0xfab005, 0x40c057];
  books.forEach((c, i) => wallX(g, c, 17.0 + i * 0.22, 17.0 + i * 0.22 + 0.17, 2.26, 2.26 + 0.3 + (i % 2) * 0.08));
}

function drawBunting(g: G): void {
  const colors = [0xff6b6b, 0xffd43b, 0x51cf66, 0x4dabf7, 0xcc5de8];
  const zTop = (x: number) => 3.45 - 0.22 * Math.sin(((x % 6.7) / 6.7) * Math.PI);
  const n = 38;
  for (let i = 0; i < n; i++) {
    const x0 = 0.5 + (i * 19) / n;
    const x1 = x0 + 0.38;
    poly(g, colors[i % colors.length], [[x0, 0.04, zTop(x0)], [x1, 0.04, zTop(x1)], [(x0 + x1) / 2, 0.04, zTop(x0) - 0.42]]);
  }
}

// ------------------------------------------------------------------ desks

/** 老闆的皮椅和大桌(位置與碰撞箱要和 shared/layout.ts 的 BOSS_DESK 一致) */
function buildBossDesk(scene: Phaser.Scene): void {
  const { x: sx, y: sy } = BOSS_SEAT;
  const d = BOSS_DESK;

  obj(scene, sx, sy - 0.01, (g) => {
    drawBox(g, sx - 0.4, sy - 0.4, sx + 0.4, sy + 0.4, 0, 0.5, 0x495057, 0x343a40, 0x2b3035);
    drawBox(g, sx - 0.4, sy - 0.5, sx + 0.4, sy - 0.38, 0.5, 1.6, 0x5c636a, 0x343a40, 0x2b3035);
  });

  obj(scene, sx, d.y1, (g) => {
    drawBox(g, d.x0, d.y0, d.x1, d.y1, 0, d.h, 0x8d5a2b, 0x6f4522, 0x5c3a21);
    drawBox(g, d.x0, d.y0, d.x1, d.y1, d.h - 0.06, d.h + 0.02, 0xa86f3a, 0x8d5a2b, 0x74481f);
    // 筆電(背面朝鏡頭)、文件堆、金色名牌
    drawBox(g, sx - 0.4, sy + 0.7, sx + 0.4, sy + 0.78, 0.8, 0.95, 0x343a40, 0x2b3035, 0x212529);
    drawBox(g, sx + 0.65, sy + 0.55, sx + 1.0, sy + 0.9, 0.8, 0.98, 0xf8f9fa, 0xdee2e6, 0xced4da);
    drawBox(g, sx - 1.0, sy + 0.5, sx - 0.7, sy + 0.8, 0.8, 0.86, 0xffec99, 0xe0c878, 0xc9b25f);
    drawBox(g, sx - 0.4, d.y1 - 0.16, sx + 0.4, d.y1 - 0.04, d.h - 0.05, d.h + 0.1, 0xffd43b, 0xe0b82e, 0xc9a227);
  });
}

function buildWorkstation(scene: Phaser.Scene, sx: number, sy: number, index: number): void {
  const r = rng(index * 7919 + 13);
  const chairColor = CHAIR_COLORS[Math.floor(r() * CHAIR_COLORS.length)];

  obj(scene, sx, sy - 0.01, (g) => {
    drawBox(g, sx - 0.35, sy - 0.35, sx + 0.35, sy + 0.35, 0, 0.45, chairColor, shade(chairColor, 0.8), shade(chairColor, 0.65));
    drawBox(g, sx - 0.35, sy - 0.4, sx + 0.35, sy - 0.3, 0.45, 1.05, shade(chairColor, 1.1), shade(chairColor, 0.8), shade(chairColor, 0.65));
  });

  obj(scene, sx, sy + 1.25, (g) => {
    // 桌面(白橡木)與桌腳
    drawBox(g, sx - 0.9, sy + 0.45, sx + 0.9, sy + 1.25, 0, 0.78, 0xf1d9b5, 0xd9b98c, 0xc9a574);
    drawBox(g, sx - 0.9, sy + 0.45, sx + 0.9, sy + 1.25, 0.72, 0.8, 0xffe8c2, 0xe9cb9c, 0xd9b585);
    // 鍵盤
    drawBox(g, sx - 0.3, sy + 0.55, sx + 0.3, sy + 0.78, 0.8, 0.84, 0xdee2e6, 0xadb5bd, 0x9aa1a8);
    // 螢幕(背面朝向鏡頭):黑邊 + 發光 logo
    drawBox(g, sx - 0.4, sy + 0.92, sx + 0.4, sy + 1.0, 0.84, 0.92, 0x343a40, 0x343a40, 0x2b3035);
    drawBox(g, sx - 0.4, sy + 0.95, sx + 0.4, sy + 1.04, 0.92, 1.42, 0x495057, 0x343a40, 0x2b3035);
    ellipse3(g, 0xe9ecef, [sx, sy + 1.05, 1.18], [0.07, 0, 0], [0, 0, 0.07]);

    // 桌上小物
    const px = sx + 0.62;
    const py = sy + 0.85;
    switch (Math.floor(r() * 6)) {
      case 0: // 馬克杯
        drawBox(g, px - 0.08, py - 0.08, px + 0.08, py + 0.08, 0.8, 0.98, 0xffffff, 0xe9ecef, 0xced4da);
        break;
      case 1: { // 小盆栽
        drawBox(g, px - 0.1, py - 0.1, px + 0.1, py + 0.1, 0.8, 0.95, 0xe8590c, 0xd9480f, 0xc2410c);
        const s = toScreen(px, py, 1.05);
        g.fillStyle(0x51cf66, 1);
        g.fillEllipse(s.x, s.y - 3, 20, 14);
        g.fillStyle(0x2f9e44, 1);
        g.fillEllipse(s.x + 4, s.y - 7, 12, 10);
        break;
      }
      case 2: { // 玩偶
        const s = toScreen(px, py, 0.95);
        g.fillStyle(0xf783ac, 1);
        g.fillEllipse(s.x, s.y, 18, 16);
        g.fillCircle(s.x - 6, s.y - 9, 4);
        g.fillCircle(s.x + 6, s.y - 9, 4);
        break;
      }
      case 3: // 便利貼
        poly(g, 0xffd43b, [[px - 0.12, py - 0.1, 0.81], [px + 0.12, py - 0.1, 0.81], [px + 0.12, py + 0.1, 0.81], [px - 0.12, py + 0.1, 0.81]]);
        poly(g, 0xff8787, [[px - 0.05, py - 0.05, 0.815], [px + 0.19, py - 0.05, 0.815], [px + 0.19, py + 0.15, 0.815], [px - 0.05, py + 0.15, 0.815]]);
        break;
      case 4: { // 桌燈
        drawBox(g, px - 0.1, py - 0.1, px + 0.1, py + 0.1, 0.8, 0.84, 0x495057, 0x343a40, 0x2b3035);
        const a = toScreen(px, py, 0.84);
        const b = toScreen(px, py, 1.3);
        g.lineStyle(3, 0x495057, 1);
        g.lineBetween(a.x, a.y, b.x, b.y);
        g.fillStyle(0xfab005, 1);
        g.fillEllipse(b.x - 3, b.y, 16, 9);
        break;
      }
    }
  });
}

// ----------------------------------------------------------------- lounge

function beanbag(scene: Phaser.Scene, x: number, y: number, color: number): void {
  obj(scene, x, y + 0.4, (g) => {
    const s = toScreen(x, y, 0);
    g.fillStyle(0x000000, 0.2);
    g.fillEllipse(s.x, s.y + 2, 62, 24);
    g.fillStyle(shade(color, 0.78), 1);
    g.fillEllipse(s.x, s.y - 9, 58, 38);
    g.fillStyle(color, 1);
    g.fillEllipse(s.x, s.y - 17, 50, 28);
    g.fillStyle(0xffffff, 0.3);
    g.fillEllipse(s.x - 9, s.y - 21, 18, 8);
  });
}

function bigPlant(scene: Phaser.Scene, x: number, y: number, size = 1): void {
  obj(scene, x, y + 0.3, (g) => {
    drawBox(g, x - 0.3, y - 0.3, x + 0.3, y + 0.3, 0, 0.6, 0x5c3a21, 0xe8590c, 0xc2410c);
    const base = toScreen(x, y, 0.6);
    const leaf = (ang: number, len: number, color: number) => {
      const tx = base.x + Math.sin(ang) * len;
      const ty = base.y - Math.cos(ang) * len;
      const mx = base.x + Math.sin(ang) * len * 0.5;
      const my = base.y - Math.cos(ang) * len * 0.5;
      const nx = Math.cos(ang) * len * 0.2;
      const ny = Math.sin(ang) * len * 0.2;
      g.fillStyle(color, 1);
      g.fillPoints(
        [
          { x: base.x, y: base.y },
          { x: mx - nx, y: my - ny },
          { x: tx, y: ty },
          { x: mx + nx, y: my + ny },
        ],
        true,
      );
    };
    const L = 54 * size;
    leaf(-1.2, L * 0.7, 0x2f9e44);
    leaf(1.2, L * 0.7, 0x2f9e44);
    leaf(-0.7, L * 0.95, 0x40c057);
    leaf(0.7, L * 0.95, 0x40c057);
    leaf(-0.25, L, 0x51cf66);
    leaf(0.3, L * 1.05, 0x69db7c);
  });
}

/** 地板上的陣列物都要跟 shared/obstacles.ts 的 LOUNGE_ITEMS 一致(碰撞箱就是那些位置) */
const xFace = (g: G, c: number, x: number, y0: number, y1: number, z0: number, z1: number, a = 1) =>
  poly(g, c, [[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], a);
const yFace = (g: G, c: number, y: number, x0: number, x1: number, z0: number, z1: number, a = 1) =>
  poly(g, c, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], a);

function buildLounge(scene: Phaser.Scene): void {
  const L = LOUNGE_ITEMS;

  // ---- 靠左牆的大型家電(正面朝 +x,畢竟走道在它們右邊)----
  // 冰箱
  {
    const f = L.fridge;
    obj(scene, f.x1, f.y1, (g) => {
      drawBox(g, f.x0, f.y0, f.x1, f.y1, 0, f.h, 0xe9ecef, 0xced4da, 0xdee2e6);
      xFace(g, 0xadb5bd, f.x1, f.y0, f.y1, 1.33, 1.37); // 冷凍庫與冷藏室的縫
      line3(g, 4, 0x495057, [f.x1, f.y0 + 0.12, 1.45], [f.x1, f.y0 + 0.12, 1.85]);
      line3(g, 4, 0x495057, [f.x1, f.y0 + 0.12, 0.55], [f.x1, f.y0 + 0.12, 1.15]);
      xFace(g, 0xffd43b, f.x1, f.y0 + 0.4, f.y0 + 0.65, 1.5, 1.75); // 磁鐵
      xFace(g, 0xff6b6b, f.x1, f.y0 + 0.5, f.y0 + 0.7, 0.9, 1.1);
    });
  }
  // 飲料販賣機
  {
    const v = L.vending;
    obj(scene, v.x1, v.y1, (g) => {
      drawBox(g, v.x0, v.y0, v.x1, v.y1, 0, v.h, 0xff8787, 0xe03131, 0xff6b6b);
      xFace(g, 0x1b1f2a, v.x1, v.y0 + 0.1, v.y0 + 0.72, 0.8, 1.7);
      const colors = [0xffd43b, 0x51cf66, 0x4dabf7, 0xff922b, 0xcc5de8];
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          const y = v.y0 + 0.17 + c * 0.18;
          const z = 1.05 + r * 0.22;
          xFace(g, colors[(r * 3 + c) % colors.length], v.x1, y, y + 0.1, z, z + 0.12);
        }
      }
      xFace(g, 0x868e96, v.x1, v.y0 + 0.82, v.y0 + 1.0, 1.0, 1.4); // 投幣口
      xFace(g, 0x212529, v.x1, v.y0 + 0.2, v.y0 + 0.9, 0.12, 0.45); // 取物口
    });
  }
  // 吧台 + 咖啡機 + 水果盤
  {
    const c = L.counter;
    const m = L.coffee;
    obj(scene, c.x1, c.y1, (g) => {
      drawBox(g, c.x0, c.y0, c.x1, c.y1, 0, c.h - 0.08, 0xf8f9fa, 0xffd43b, 0xf8f9fa);
      drawBox(g, c.x0, c.y0, c.x1, c.y1, c.h - 0.08, c.h, 0x495057, 0x343a40, 0x2b3035);
      for (let i = 0; i < 3; i++) {
        const y = c.y0 + 0.08 + i * 0.5;
        xFace(g, 0xffe066, c.x1, y, y + 0.42, 0.1, 0.8);
        line3(g, 2, 0x868e96, [c.x1, y + 0.08, 0.55], [c.x1, y + 0.08, 0.7]);
      }
      // 咖啡機(上轉在吧台上,面朝 +x)
      drawBox(g, m.x0, m.y0, m.x1, m.y1, c.h, m.h, 0x868e96, 0x495057, 0x6c757d);
      xFace(g, 0x212529, m.x1, m.y0 + 0.08, m.y1 - 0.08, 1.15, 1.45);
      xFace(g, 0xff6b6b, m.x1, m.y0 + 0.1, m.y0 + 0.22, 1.5, 1.56);
      drawBox(g, m.x1 - 0.12, m.y0 + 0.22, m.x1, m.y0 + 0.36, c.h, c.h + 0.1, 0xffffff, 0xe9ecef, 0xced4da);
      // 水果盤
      const fr = toScreen(0.6, c.y0 + 0.3, c.h);
      g.fillStyle(0xff6b6b, 1);
      g.fillCircle(fr.x - 5, fr.y - 3, 5);
      g.fillStyle(0xffd43b, 1);
      g.fillCircle(fr.x + 3, fr.y - 3, 5);
      g.fillStyle(0x51cf66, 1);
      g.fillCircle(fr.x - 1, fr.y - 8, 5);
    });
  }

  // ---- 最前緣一排:沙發、茶几、豆袋、桌球桌 ----
  // 茶几 + 馬克杯(在沙發前面,先畫)
  {
    const t = L.teaTable;
    obj(scene, t.x1, t.y1, (g) => {
      drawBox(g, t.x0, t.y0, t.x1, t.y1, 0, t.h, 0xf1d9b5, 0xd9b98c, 0xc9a574);
      drawBox(g, t.x0 + 0.15, t.y0 + 0.12, t.x0 + 0.35, t.y0 + 0.32, t.h, 0.55, 0xffffff, 0xe9ecef, 0xced4da);
      drawBox(g, t.x0 + 0.55, t.y0 + 0.2, t.x0 + 0.85, t.y0 + 0.42, t.h, 0.46, 0xff6b6b, 0xe03131, 0xc92a2a);
    });
  }
  // 沙發:靠背朝鏡頭(沙發面朝大廳中間),所以靠最前邊的那一側是靠背
  {
    const s = L.sofa;
    obj(scene, s.x1, s.y1, (g) => {
      const c = 0x20c997;
      const backY = s.y1 - 0.4;
      drawBox(g, s.x0, s.y0, s.x1, backY, 0, 0.45, shade(c, 1.1), shade(c, 0.85), shade(c, 0.7)); // 座墊
      drawBox(g, s.x0, s.y0, s.x0 + 0.3, backY, 0.45, 0.72, shade(c, 0.95), shade(c, 0.75), shade(c, 0.6)); // 扶手
      drawBox(g, s.x1 - 0.3, s.y0, s.x1, backY, 0.45, 0.72, shade(c, 0.95), shade(c, 0.75), shade(c, 0.6));
      drawBox(g, s.x0 + 0.5, s.y0 + 0.15, s.x0 + 0.9, s.y0 + 0.5, 0.45, 0.56, 0xffd43b, 0xe0b82e, 0xc9a227); // 抱枕
      drawBox(g, s.x1 - 0.9, s.y0 + 0.15, s.x1 - 0.5, s.y0 + 0.5, 0.45, 0.56, 0xff8fab, 0xe0718f, 0xc9627f);
      drawBox(g, s.x0, backY, s.x1, s.y1, 0, s.h, shade(c, 1.05), shade(c, 0.8), shade(c, 0.65)); // 椅背
    });
  }
  // 豆袋
  const bagColors = [0xff6b9a, 0xffd43b, 0x4dabf7];
  L.beanbags.forEach((b, i) => beanbag(scene, b.x, b.y, bagColors[i % bagColors.length]));

  // 桌球桌
  {
    const p = L.poolTable;
    obj(scene, p.x1, p.y1, (g) => {
      const legs: [number, number][] = [[p.x0 + 0.1, p.y0 + 0.1], [p.x1 - 0.24, p.y0 + 0.1], [p.x0 + 0.1, p.y1 - 0.24], [p.x1 - 0.24, p.y1 - 0.24]];
      for (const [lx, ly] of legs) drawBox(g, lx, ly, lx + 0.14, ly + 0.14, 0, 0.7, 0x343a40, 0x2b3035, 0x212529);
      drawBox(g, p.x0, p.y0, p.x1, p.y1, 0.62, p.h, 0x1c7ed6, 0x1864ab, 0x155a9a);
      const mx = (p.x0 + p.x1) / 2;
      poly(g, 0xffffff, [[p.x0 + 0.1, p.y0 + 0.1, p.h + 0.005], [p.x1 - 0.1, p.y0 + 0.1, p.h + 0.005], [p.x1 - 0.1, p.y0 + 0.13, p.h + 0.005], [p.x0 + 0.1, p.y0 + 0.13, p.h + 0.005]]);
      poly(g, 0xffffff, [[p.x0 + 0.1, p.y1 - 0.13, p.h + 0.005], [p.x1 - 0.1, p.y1 - 0.13, p.h + 0.005], [p.x1 - 0.1, p.y1 - 0.1, p.h + 0.005], [p.x0 + 0.1, p.y1 - 0.1, p.h + 0.005]]);
      // 網子
      poly(g, 0xf8f9fa, [[mx, p.y0, p.h], [mx, p.y1, p.h], [mx, p.y1, 1.0], [mx, p.y0, 1.0]], 0.55);
      line3(g, 2, 0xffffff, [mx, p.y0, 1.0], [mx, p.y1, 1.0]);
      const b = toScreen(p.x1 - 1.1, (p.y0 + p.y1) / 2, p.h + 0.04);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(b.x, b.y, 3);
      g.lineStyle(1, 0x868e96, 1);
      g.strokeCircle(b.x, b.y, 3);
    });
  }

  // 大型盆栃與落地燈
  bigPlant(scene, L.plantWall.x, L.plantWall.y, 1.15);
  bigPlant(scene, L.plantFront.x, L.plantFront.y, 0.9);
  obj(scene, L.lamp.x, L.lamp.y, (g) => {
    const b = toScreen(L.lamp.x, L.lamp.y, 0);
    g.fillStyle(0x343a40, 1);
    g.fillEllipse(b.x, b.y, 18, 8);
    const t = toScreen(L.lamp.x, L.lamp.y, 1.9);
    g.lineStyle(3, 0x495057, 1);
    g.lineBetween(b.x, b.y, t.x, t.y);
    g.fillStyle(0xffe066, 1);
    g.fillPoints(
      [
        { x: t.x - 10, y: t.y },
        { x: t.x + 10, y: t.y },
        { x: t.x + 6, y: t.y - 14 },
        { x: t.x - 6, y: t.y - 14 },
      ],
      true,
    );
  });
}

/** 派對門:大廳右側的拱門,走進去(或按畫面右側的派對鈕)就能進入派對模式 */
function buildPartyDoor(scene: Phaser.Scene): void {
  const d = PARTY_DOOR;
  const x0 = d.x - 0.15;
  const x1 = d.x + 0.15;
  // 地上的光圈與地毯(踩到就會進去)
  const bg = scene.add.graphics().setDepth(-9400);
  ellipse3(bg, 0xcc5de8, [d.x - 0.2, (d.y0 + d.y1) / 2, 0], [1.0, 0, 0], [0, 1.0, 0], 0.22);
  poly(bg, 0xf783ac, [[d.trigger, d.y0, 0.01], [d.x + 0.5, d.y0, 0.01], [d.x + 0.5, d.y1, 0.01], [d.trigger, d.y1, 0.01]], 0.35);
  obj(scene, x1, d.y1 + 0.2, (g) => {
    const post = (y: number) => drawBox(g, x0, y, x1, y + 0.3, 0, 2.5, 0xff6b9a, 0xe64980, 0xc2255c);
    post(d.y0 - 0.2);
    drawBox(g, x0, d.y0 - 0.2, x1, d.y1 + 0.2, 2.5, 2.9, 0xffd43b, 0xfab005, 0xe67700);
    // 門框上的彩色燈泡
    const bulbs = [0xff6b6b, 0x4dabf7, 0x51cf66, 0xffd43b, 0xcc5de8];
    for (let i = 0; i < 6; i++) {
      const p = toScreen(x1, d.y0 + 0.05 + i * 0.3, 2.9);
      g.fillStyle(bulbs[i % bulbs.length], 1);
      g.fillCircle(p.x, p.y - 4, 4);
    }
    post(d.y1 - 0.1);
    // 紗幕
    xFace(g, 0xf3d9fa, x1, d.y0 + 0.1, d.y1 - 0.1, 0.1, 2.5, 0.35);
  });
  const sign = toScreen(x1, (d.y0 + d.y1) / 2, 2.7);
  scene.add
    .text(sign.x, sign.y, "🎉 PARTY", { fontSize: "13px", fontStyle: "bold", fontFamily: `Arial Black, Arial, ${FONT}, sans-serif`, color: "#7048e8" })
    .setOrigin(0.5)
    .setRotation(-BACK_WALL_ANGLE)
    .setDepth(depthOf(x1, d.y1 + 0.2) + 1);
}
