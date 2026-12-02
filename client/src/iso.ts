import type Phaser from "phaser";

/** 等角投影:螢幕 = (OX + (x - y) * TW/2, OY + (x + y) * TH/2 - z * Z_PX) */
export const TW = 56;
export const TH = 28;
export const Z_PX = 28;
export const OX = 544;
export const OY = 130;

export function toScreen(x: number, y: number, z = 0): { x: number; y: number } {
  return { x: OX + ((x - y) * TW) / 2, y: OY + ((x + y) * TH) / 2 - z * Z_PX };
}

export function toWorld(sx: number, sy: number): { x: number; y: number } {
  const a = (sx - OX) / (TW / 2); // x - y
  const b = (sy - OY) / (TH / 2); // x + y
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

export const depthOf = (x: number, y: number): number => (x + y) * 10;

export type P3 = [number, number, number];

export function poly(g: Phaser.GameObjects.Graphics, color: number, pts: P3[], alpha = 1): void {
  g.fillStyle(color, alpha);
  g.fillPoints(
    pts.map(([x, y, z]) => toScreen(x, y, z)),
    true,
  );
}

/** 在任意平面上畫橢圓:中心 c,兩條半軸向量 a、b(世界座標) */
export function ellipse3(
  g: Phaser.GameObjects.Graphics,
  color: number,
  c: P3,
  a: P3,
  b: P3,
  alpha = 1,
  n = 24,
): void {
  const pts: P3[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const cs = Math.cos(t);
    const sn = Math.sin(t);
    pts.push([c[0] + a[0] * cs + b[0] * sn, c[1] + a[1] * cs + b[1] * sn, c[2] + a[2] * cs + b[2] * sn]);
  }
  poly(g, color, pts, alpha);
}

/** 畫一個立方體(可見三面:頂、+y 面、+x 面) */
export function drawBox(
  g: Phaser.GameObjects.Graphics,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z0: number,
  z1: number,
  top: number,
  left: number,
  right: number,
): void {
  poly(g, left, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]);
  poly(g, right, [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);
  poly(g, top, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
}

export function shade(c: number, f: number): number {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * f));
  const b = Math.min(255, Math.round((c & 255) * f));
  return (r << 16) | (g << 8) | b;
}
