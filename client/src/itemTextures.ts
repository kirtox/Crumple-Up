import Phaser from "phaser";
import type { ItemId } from "@crumple/shared";

export const itemTexKey = (id: ItemId): string => `item-${id}`;

type G = Phaser.GameObjects.Graphics;

function ellipsePoly(g: G, cx: number, cy: number, rx: number, ry: number, rot: number, color: number): void {
  const pts: { x: number; y: number }[] = [];
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    pts.push({ x: cx + x * c - y * s, y: cy + x * s + y * c });
  }
  g.fillStyle(color, 1);
  g.fillPoints(pts, true);
}

function paperBall(g: G): void {
  const cx = 32;
  const cy = 34;
  // 不規則外輪廓(揉皺的感覺)
  const radii = [20, 17, 21, 18, 22, 17, 20, 18, 21, 17];
  const pts = radii.map((r, i) => {
    const a = (i / radii.length) * Math.PI * 2;
    return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r };
  });
  const shades = [0xf8f9fa, 0xe9ecef, 0xf1f3f5, 0xdee2e6, 0xf8f9fa];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    g.fillStyle(shades[i % shades.length], 1);
    g.fillTriangle(cx - 2 + (i % 3), cy - 2, a.x, a.y, b.x, b.y);
  }
  g.lineStyle(1.5, 0xadb5bd, 1);
  for (let i = 0; i < pts.length; i += 2) g.lineBetween(cx, cy, pts[i].x, pts[i].y);
  g.lineBetween(pts[1].x, pts[1].y, pts[4].x, pts[4].y);
  g.lineBetween(pts[6].x, pts[6].y, pts[9].x, pts[9].y);
  g.lineStyle(2, 0x868e96, 1);
  g.strokePoints(pts, true);
}

function mug(g: G): void {
  g.lineStyle(7, 0x228be6, 1); // 把手
  g.beginPath();
  g.arc(44, 36, 9, -Math.PI / 2, Math.PI / 2);
  g.strokePath();
  g.fillStyle(0x4dabf7, 1);
  g.fillRoundedRect(12, 16, 32, 36, 6);
  g.fillStyle(0x74c0fc, 1);
  g.fillRect(16, 22, 5, 24);
  g.fillStyle(0xffffff, 1); // 白色 logo 條
  g.fillRect(12, 32, 32, 6);
  g.fillStyle(0xe9ecef, 1);
  g.fillEllipse(28, 16, 32, 10);
  g.fillStyle(0x6f4e37, 1);
  g.fillEllipse(28, 16, 26, 7);
  g.fillStyle(0xffffff, 0.45);
  g.fillEllipse(23, 15, 8, 2.5);
}

function stapler(g: G): void {
  g.fillStyle(0x343a40, 1); // 底座
  g.fillRoundedRect(6, 38, 52, 11, 4);
  g.fillStyle(0x868e96, 1);
  g.fillRect(8, 40, 14, 4); // 釘砧
  g.fillStyle(0xe03131, 1); // 上蓋
  g.fillPoints(
    [
      { x: 6, y: 38 },
      { x: 8, y: 28 },
      { x: 50, y: 20 },
      { x: 58, y: 24 },
      { x: 58, y: 38 },
    ],
    true,
  );
  g.fillStyle(0xff8787, 1);
  g.fillPoints(
    [
      { x: 10, y: 30 },
      { x: 48, y: 23 },
      { x: 54, y: 26 },
      { x: 12, y: 33 },
    ],
    true,
  );
  g.fillStyle(0x212529, 1);
  g.fillCircle(55, 31, 3);
  g.lineStyle(1.5, 0x212529, 1);
  g.strokeRoundedRect(6, 38, 52, 11, 4);
}

function plant(g: G): void {
  const leaf = (rot: number, color: number, len: number) => ellipsePoly(g, 32 + Math.sin(rot) * len * 0.5, 30 - Math.cos(rot) * len * 0.5, 6, len * 0.5, rot, color);
  leaf(-0.9, 0x2f9e44, 22);
  leaf(0.9, 0x2f9e44, 22);
  leaf(-0.4, 0x51cf66, 26);
  leaf(0.4, 0x51cf66, 26);
  leaf(0, 0x69db7c, 28);
  g.fillStyle(0xe8590c, 1); // 花盆
  g.fillPoints(
    [
      { x: 18, y: 36 },
      { x: 46, y: 36 },
      { x: 42, y: 58 },
      { x: 22, y: 58 },
    ],
    true,
  );
  g.fillStyle(0xf76707, 1);
  g.fillRoundedRect(15, 32, 34, 8, 3);
  g.fillStyle(0x5c3a21, 1);
  g.fillEllipse(32, 33, 28, 4);
  g.fillStyle(0xffffff, 0.2);
  g.fillRect(22, 42, 4, 14);
}

function strokeLoop(g: G, cx: number, cy: number, rx: number, ry: number, rot: number, color: number, w: number): void {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  g.lineStyle(w, color, 1);
  g.beginPath();
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    const x = Math.cos(a) * rx;
    const y = Math.sin(a) * ry;
    const px = cx + x * c - y * s;
    const py = cy + x * s + y * c;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.strokePath();
}

/** 橡皮筋:兩個交疊的彩色圈 */
function rubber(g: G): void {
  strokeLoop(g, 27, 33, 19, 11, 0.55, 0xff922b, 6);
  strokeLoop(g, 37, 31, 19, 11, -0.55, 0xffd43b, 6);
  strokeLoop(g, 27, 33, 19, 11, 0.55, 0xffc078, 2);
  strokeLoop(g, 37, 31, 19, 11, -0.55, 0xfff3bf, 2);
}

/** 咖啡:外帶紙杯 */
function coffee(g: G): void {
  g.fillStyle(0xf8f9fa, 1);
  g.fillPoints([{ x: 20, y: 22 }, { x: 44, y: 22 }, { x: 40, y: 56 }, { x: 24, y: 56 }], true);
  g.fillStyle(0xc68642, 1); // 隔熱套
  g.fillPoints([{ x: 21.1, y: 31 }, { x: 42.9, y: 31 }, { x: 41.3, y: 45 }, { x: 22.7, y: 45 }], true);
  g.fillStyle(0xe0ac69, 1);
  g.fillRect(24, 33, 4, 10);
  g.fillStyle(0x343a40, 1); // 杯蓋
  g.fillRoundedRect(17, 15, 30, 8, 3);
  g.fillRoundedRect(26, 11, 12, 5, 2);
  g.fillStyle(0xffffff, 0.25);
  g.fillRect(20, 17, 8, 2);
  g.lineStyle(1.5, 0x343a40, 1);
  g.strokePoints([{ x: 20, y: 23 }, { x: 24, y: 56 }, { x: 40, y: 56 }, { x: 44, y: 23 }], false);
}

/** 便利貼 */
function sticky(g: G): void {
  g.fillStyle(0xffe066, 1);
  g.fillRect(11, 11, 42, 42);
  g.fillStyle(0xffd43b, 1);
  g.fillRect(11, 44, 42, 9);
  g.fillStyle(0xf2b705, 1);
  g.fillTriangle(53, 53, 41, 53, 53, 41);
  g.lineStyle(2, 0xe67700, 0.75);
  for (let i = 0; i < 3; i++) g.lineBetween(17, 22 + i * 7, 43 - (i === 2 ? 10 : 0), 22 + i * 7);
  g.fillStyle(0xe03131, 1);
  g.fillCircle(45, 20, 3);
  g.lineStyle(1.5, 0xc99a00, 1);
  g.strokeRect(11, 11, 42, 42);
}

/** 滑鼠 */
function mouse(g: G): void {
  g.lineStyle(2.5, 0x495057, 1); // 線
  g.beginPath();
  g.moveTo(32, 16);
  g.lineTo(32, 9);
  g.lineTo(40, 5);
  g.strokePath();
  g.fillStyle(0xdee2e6, 1);
  g.fillEllipse(32, 37, 30, 42);
  g.fillStyle(0xced4da, 1);
  g.fillEllipse(32, 29, 26, 22);
  g.lineStyle(2, 0x495057, 1);
  g.strokeEllipse(32, 37, 30, 42);
  g.lineBetween(32, 17, 32, 31);
  g.lineBetween(18, 31, 46, 31);
  g.fillStyle(0xff6b6b, 1);
  g.fillRoundedRect(29.5, 20, 5, 9, 2);
  g.fillStyle(0xffffff, 0.45);
  g.fillEllipse(24, 40, 5, 12);
}

/** 碳酸飲料罐 */
function soda(g: G): void {
  g.fillStyle(0xe03131, 1);
  g.fillRoundedRect(19, 14, 26, 42, 4);
  g.fillStyle(0xffffff, 1);
  g.fillRect(19, 29, 26, 11);
  g.lineStyle(3, 0xe03131, 1);
  g.beginPath();
  g.moveTo(19, 36);
  g.lineTo(26, 31);
  g.lineTo(33, 37);
  g.lineTo(40, 32);
  g.lineTo(45, 35);
  g.strokePath();
  g.fillStyle(0xced4da, 1);
  g.fillEllipse(32, 14, 26, 7);
  g.fillEllipse(32, 56, 26, 6);
  g.fillStyle(0x868e96, 1);
  g.fillEllipse(36, 13, 7, 3);
  g.fillStyle(0xffffff, 0.3);
  g.fillRect(23, 18, 3, 34);
  g.lineStyle(1.5, 0x7a1f1f, 1);
  g.strokeRoundedRect(19, 14, 26, 42, 4);
}

const PAINTERS: Record<ItemId, (g: G) => void> = { paper: paperBall, mug, stapler, plant, rubber, coffee, sticky, mouse, soda };

/** 以 Graphics 繪製物品圖並轉成貼圖(64x64) */
export function createItemTextures(scene: Phaser.Scene): void {
  for (const id of Object.keys(PAINTERS) as ItemId[]) {
    const key = itemTexKey(id);
    if (scene.textures.exists(key)) continue;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    PAINTERS[id](g);
    g.generateTexture(key, 64, 64);
    g.destroy();
  }
}
