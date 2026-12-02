import Phaser from "phaser";
import { AC, LOUNGE_Y, SEATS, SEAT_KINDS, SEAT_KIND_INFO, WINDOW, WORLD_H, WORLD_W } from "@crumple/shared";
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
  SEATS.forEach((s, i) => drawSeatMarker(scene, s.x, s.y, i));
  buildLounge(scene);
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

  // 海報 B
  wallY(g, 0xff922b, 18.1, 19.4, 1.5, 2.8);
  wallY(g, 0xfff4e6, 18.2, 19.3, 1.6, 2.7);
  const pb = toScreen(18.75, 0, 2.2);
  scene.add
    .text(pb.x, pb.y, "KEEP\nCALM &\nTHROW", { fontSize: "9px", fontStyle: "bold", fontFamily: "Arial, sans-serif", color: "#d9480f", align: "center" })
    .setOrigin(0.5)
    .setRotation(BACK_WALL_ANGLE)
    .setDepth(-9000);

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

  // 飛鏢靶(珊瑚牆)
  const rings = [0x212529, 0xf8f9fa, 0x2f9e44, 0xe03131, 0xf8f9fa, 0x212529];
  rings.forEach((c, i) => {
    const r = 0.55 - i * 0.09;
    ellipse3(g, c, [0, 15.7, 2.0], [0, r, 0], [0, 0, r]);
  });
  ellipse3(g, 0xe03131, [0, 15.7, 2.0], [0, 0.06, 0], [0, 0, 0.06]);

  // 海報(休息區)
  wallX(g, 0xffd43b, 13.0, 14.4, 1.5, 2.9);
  wallX(g, 0xfff9db, 13.1, 14.3, 1.6, 2.8);
  ellipse3(g, 0xff6b6b, [0, 13.7, 2.4], [0, 0.35, 0], [0, 0, 0.35]);
  line3(g, 3, 0xff6b6b, [0, 13.4, 2.0], [0, 14.0, 2.0]);

  // 牆上層板與書
  wallX(g, 0x8d5a2b, 16.9, 18, 1.5, 1.56);
  const books = [0xe03131, 0x228be6, 0xfab005, 0x40c057];
  books.forEach((c, i) => wallX(g, c, 17.0 + i * 0.22, 17.0 + i * 0.22 + 0.17, 1.56, 1.56 + 0.3 + (i % 2) * 0.08));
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

function buildLounge(scene: Phaser.Scene): void {
  // 沙發(靠左牆)
  obj(scene, 1, 17.4, (g) => {
    const c = 0x20c997;
    drawBox(g, 0.3, 15.0, 1.7, 17.4, 0, 0.45, shade(c, 1.1), shade(c, 0.85), shade(c, 0.7));
    drawBox(g, 0.3, 15.0, 0.75, 17.4, 0.45, 1.0, shade(c, 1.05), shade(c, 0.8), shade(c, 0.65));
    drawBox(g, 0.3, 15.0, 1.7, 15.3, 0.45, 0.72, shade(c, 0.95), shade(c, 0.75), shade(c, 0.6));
    drawBox(g, 0.3, 17.1, 1.7, 17.4, 0.45, 0.72, shade(c, 0.95), shade(c, 0.75), shade(c, 0.6));
    drawBox(g, 0.85, 15.35, 1.5, 16.0, 0.45, 0.52, 0xffd43b, 0xe0b82e, 0xc9a227); // 抱枕
    drawBox(g, 0.85, 16.5, 1.5, 17.05, 0.45, 0.52, 0xff8fab, 0xe0718f, 0xc9627f);
  });
  // 茶几 + 馬克杯
  obj(scene, 3.2, 16.8, (g) => {
    drawBox(g, 2.6, 15.8, 3.8, 16.8, 0, 0.42, 0xf1d9b5, 0xd9b98c, 0xc9a574);
    drawBox(g, 3.0, 16.1, 3.2, 16.3, 0.42, 0.55, 0xffffff, 0xe9ecef, 0xced4da);
    drawBox(g, 3.3, 16.35, 3.65, 16.6, 0.42, 0.46, 0xff6b6b, 0xe03131, 0xc92a2a);
  });
  // 豆袋沙發
  beanbag(scene, 5.4, 16.9, 0xff6b9a);
  beanbag(scene, 6.7, 15.6, 0xffd43b);
  beanbag(scene, 7.4, 17.3, 0x4dabf7);

  // 桌球桌
  obj(scene, 13, 17.1, (g) => {
    const legs: [number, number][] = [[11.1, 15.4], [14.7, 15.4], [11.1, 16.8], [14.7, 16.8]];
    for (const [lx, ly] of legs) drawBox(g, lx, ly, lx + 0.14, ly + 0.14, 0, 0.7, 0x343a40, 0x2b3035, 0x212529);
    drawBox(g, 11.0, 15.3, 14.9, 16.95, 0.68, 0.78, 0x1c7ed6, 0x1864ab, 0x155a9a);
    poly(g, 0xffffff, [[11.1, 15.4, 0.785], [14.8, 15.4, 0.785], [14.8, 15.43, 0.785], [11.1, 15.43, 0.785]]);
    poly(g, 0xffffff, [[11.1, 16.82, 0.785], [14.8, 16.82, 0.785], [14.8, 16.85, 0.785], [11.1, 16.85, 0.785]]);
    // 網子
    poly(g, 0xf8f9fa, [[12.95, 15.3, 0.78], [12.95, 16.95, 0.78], [12.95, 16.95, 1.0], [12.95, 15.3, 1.0]], 0.55);
    line3(g, 2, 0xffffff, [12.95, 15.3, 1.0], [12.95, 16.95, 1.0]);
    const b = toScreen(13.8, 16.1, 0.82);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(b.x, b.y, 3);
    g.lineStyle(1, 0x868e96, 1);
    g.strokeCircle(b.x, b.y, 3);
  });

  // 茶水間:吧台 + 咖啡機
  obj(scene, 18, 16.0, (g) => {
    drawBox(g, 16.4, 15.1, 19.6, 16.0, 0, 0.95, 0xf8f9fa, 0xffd43b, 0xe0b82e);
    drawBox(g, 16.4, 15.1, 19.6, 16.0, 0.9, 0.98, 0x495057, 0x343a40, 0x2b3035);
    for (let i = 0; i < 3; i++) {
      const x0 = 16.55 + i * 1.0;
      poly(g, 0xffe066, [[x0, 16.0, 0.12], [x0 + 0.85, 16.0, 0.12], [x0 + 0.85, 16.0, 0.8], [x0, 16.0, 0.8]]);
      line3(g, 2, 0x868e96, [x0 + 0.65, 16.01, 0.55], [x0 + 0.65, 16.01, 0.7]);
    }
    // 咖啡機
    drawBox(g, 16.7, 15.3, 17.4, 15.8, 0.98, 1.6, 0x868e96, 0x495057, 0x343a40);
    poly(g, 0xff6b6b, [[17.0, 15.81, 1.3], [17.1, 15.81, 1.3], [17.1, 15.81, 1.4], [17.0, 15.81, 1.4]]);
    drawBox(g, 17.0, 15.5, 17.12, 15.62, 0.98, 1.08, 0xffffff, 0xe9ecef, 0xced4da);
    // 水果盤
    const f = toScreen(18.8, 15.55, 1.0);
    g.fillStyle(0xff6b6b, 1);
    g.fillCircle(f.x - 5, f.y - 3, 5);
    g.fillStyle(0xffd43b, 1);
    g.fillCircle(f.x + 3, f.y - 3, 5);
    g.fillStyle(0x51cf66, 1);
    g.fillCircle(f.x - 1, f.y - 8, 5);
  });
  // 冰箱
  obj(scene, 19.4, 17.6, (g) => {
    drawBox(g, 18.5, 16.7, 19.5, 17.6, 0, 2.0, 0xe9ecef, 0xced4da, 0xadb5bd);
    line3(g, 2, 0x868e96, [18.5, 17.6, 1.15], [19.5, 17.6, 1.15]);
    line3(g, 4, 0x495057, [18.65, 17.61, 1.3], [18.65, 17.61, 1.8]);
    line3(g, 4, 0x495057, [18.65, 17.61, 0.5], [18.65, 17.61, 1.0]);
    fridgeMagnets(g);
  });
  // 販賣機
  obj(scene, 17.4, 17.6, (g) => {
    drawBox(g, 16.3, 16.7, 17.5, 17.6, 0, 1.9, 0xff6b6b, 0xe03131, 0xc92a2a);
    poly(g, 0x1b1f2a, [[16.45, 17.6, 0.85], [17.05, 17.6, 0.85], [17.05, 17.6, 1.75], [16.45, 17.6, 1.75]]);
    const colors = [0xffd43b, 0x51cf66, 0x4dabf7, 0xff922b, 0xcc5de8];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        poly(g, colors[(r * 3 + c) % colors.length], [
          [16.5 + c * 0.18, 17.6, 1.1 + r * 0.22],
          [16.6 + c * 0.18, 17.6, 1.1 + r * 0.22],
          [16.6 + c * 0.18, 17.6, 1.22 + r * 0.22],
          [16.5 + c * 0.18, 17.6, 1.22 + r * 0.22],
        ]);
      }
    }
    poly(g, 0x868e96, [[17.15, 17.6, 1.0], [17.4, 17.6, 1.0], [17.4, 17.6, 1.4], [17.15, 17.6, 1.4]]);
  });

  // 大型盆栽與落地燈
  bigPlant(scene, 0.8, 13.4, 1.15);
  bigPlant(scene, 19.2, 14.5, 1.0);
  bigPlant(scene, 9.8, 17.6, 0.9);
  obj(scene, 2.4, 14.9, (g) => {
    const b = toScreen(2.4, 14.9, 0);
    g.fillStyle(0x343a40, 1);
    g.fillEllipse(b.x, b.y, 18, 8);
    const t = toScreen(2.4, 14.9, 1.9);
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

/** 冰箱上的小磁鐵(純裝飾) */
function fridgeMagnets(g: G): void {
  poly(g, 0xffd43b, [[19.0, 17.61, 1.5], [19.3, 17.61, 1.5], [19.3, 17.61, 1.75], [19.0, 17.61, 1.75]]);
  poly(g, 0xff6b6b, [[19.05, 17.61, 1.0], [19.25, 17.61, 1.0], [19.25, 17.61, 1.2], [19.05, 17.61, 1.2]]);
}
