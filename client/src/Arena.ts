import Phaser from "phaser";
import { TEAM_COLORS, TEAM_NAMES, TERRITORY_RADIUS, WORLD_H, WORLD_W, type ArenaMap } from "@crumple/shared";
import { depthOf, drawBox, ellipse3, poly, shade, toScreen } from "./iso";

type G = Phaser.GameObjects.Graphics;

const FONT = "Microsoft JhengHei, sans-serif";

/** 對戰場地:地板、邊界矮牆、掩體、兩隊的出生台與領地點(座標都來自 shared 的 ARENAS,伺服器用同一份) */
export function buildArena(scene: Phaser.Scene, arena: ArenaMap, showPoints: boolean): void {
  const bg = scene.add.graphics().setDepth(-10000);
  const { x0, y0, x1, y1 } = arena.bounds;
  // 場地的實際地板往外多半格(人的中心點被限制在 bounds 內)
  const fx0 = x0 - 0.5;
  const fy0 = y0 - 0.5;
  const fx1 = x1 + 0.5;
  const fy1 = y1 + 0.5;

  // 場地外的暗色地面
  for (let i = 0; i < WORLD_W; i++) {
    for (let j = 0; j < WORLD_H; j++) {
      poly(bg, shade(0x2a3042, (i + j) % 2 === 0 ? 1 : 0.92), [[i, j, 0], [i + 1, j, 0], [i + 1, j + 1, 0], [i, j + 1, 0]]);
    }
  }
  // 場地地板(棋盤格)
  for (let i = Math.floor(fx0); i < Math.ceil(fx1); i++) {
    for (let j = Math.floor(fy0); j < Math.ceil(fy1); j++) {
      const c = arena.floor[(i + j) % 2];
      const ax = Math.max(i, fx0);
      const ay = Math.max(j, fy0);
      const bx = Math.min(i + 1, fx1);
      const by = Math.min(j + 1, fy1);
      if (bx <= ax || by <= ay) continue;
      poly(bg, c, [[ax, ay, 0], [bx, ay, 0], [bx, by, 0], [ax, by, 0]]);
    }
  }
  // 中線與兩隊半場的淡淡顏色
  const mid = (x0 + x1) / 2;
  poly(bg, TEAM_COLORS[0], [[fx0, fy0, 0], [mid, fy0, 0], [mid, fy1, 0], [fx0, fy1, 0]], 0.1);
  poly(bg, TEAM_COLORS[1], [[mid, fy0, 0], [fx1, fy0, 0], [fx1, fy1, 0], [mid, fy1, 0]], 0.1);
  poly(bg, 0xffffff, [[mid - 0.05, fy0, 0], [mid + 0.05, fy0, 0], [mid + 0.05, fy1, 0], [mid - 0.05, fy1, 0]], 0.7);
  ellipse3(bg, 0xffffff, [mid, (y0 + y1) / 2, 0], [1.6, 0, 0], [0, 1.6, 0], 0.18);
  ellipse3(bg, arena.floor[0], [mid, (y0 + y1) / 2, 0], [1.4, 0, 0], [0, 1.4, 0], 1);

  // 後方(y 最小、x 最小)的邊界:畫在最底層
  drawBox(bg, fx0 - 0.4, fy0 - 0.4, fx1 + 0.4, fy0, 0, 0.9, 0xdee2e6, 0xadb5bd, 0xadb5bd);
  drawBox(bg, fx0 - 0.4, fy0, fx0, fy1 + 0.4, 0, 0.9, 0xdee2e6, 0xadb5bd, 0xadb5bd);
  poly(bg, 0x748ffc, [[fx0 - 0.4, fy0, 0.9], [fx1 + 0.4, fy0, 0.9], [fx1 + 0.4, fy0, 1.05], [fx0 - 0.4, fy0, 1.05]]);

  // 前方與右側的矮牆:依位置分段排序,才不會蓋住站在後面的人
  for (let x = fx0; x < fx1; x += 2) {
    const xe = Math.min(fx1, x + 2);
    const g = scene.add.graphics().setDepth(depthOf(xe, fy1 + 0.4));
    drawBox(g, x, fy1, xe, fy1 + 0.4, 0, 0.55, 0xdee2e6, 0xced4da, 0xadb5bd);
  }
  for (let y = fy0; y < fy1; y += 2) {
    const ye = Math.min(fy1, y + 2);
    const g = scene.add.graphics().setDepth(depthOf(fx1 + 0.4, ye));
    drawBox(g, fx1, y, fx1 + 0.4, ye, 0, 0.55, 0xdee2e6, 0xced4da, 0xadb5bd);
  }

  // 兩隊的出生台
  arena.spawns.forEach((list, team) => {
    for (const s of list) {
      ellipse3(bg, TEAM_COLORS[team], [s.x, s.y, 0], [0.55, 0, 0], [0, 0.55, 0], 0.32);
      ellipse3(bg, 0xffffff, [s.x, s.y, 0], [0.4, 0, 0], [0, 0.4, 0], 0.18);
    }
  });

  // 領地點:靶心 + 旗子。要丟進「對方」的那個才有能量
  arena.points.forEach((p, team) => {
    if (!showPoints) return;
    const c = TEAM_COLORS[team];
    const r = TERRITORY_RADIUS;
    ellipse3(bg, c, [p.x, p.y, 0.01], [r, 0, 0], [0, r, 0], 0.28);
    ellipse3(bg, 0xffffff, [p.x, p.y, 0.01], [r * 0.78, 0, 0], [0, r * 0.78, 0], 0.5);
    ellipse3(bg, c, [p.x, p.y, 0.01], [r * 0.6, 0, 0], [0, r * 0.6, 0], 0.55);
    ellipse3(bg, 0xffffff, [p.x, p.y, 0.01], [r * 0.38, 0, 0], [0, r * 0.38, 0], 0.7);
    ellipse3(bg, c, [p.x, p.y, 0.01], [r * 0.18, 0, 0], [0, r * 0.18, 0], 1);

    const flag = scene.add.graphics().setDepth(depthOf(p.x, p.y + r));
    const base = toScreen(p.x, p.y, 0);
    const top = toScreen(p.x, p.y, 2.4);
    flag.lineStyle(4, 0x495057, 1);
    flag.lineBetween(base.x, base.y, top.x, top.y);
    flag.fillStyle(c, 1);
    flag.fillTriangle(top.x, top.y, top.x + 34, top.y + 10, top.x, top.y + 20);
    flag.fillStyle(0xffffff, 1);
    flag.fillCircle(top.x, top.y, 3);
    scene.add
      .text(base.x, base.y + 16, `${TEAM_NAMES[team]}領地`, { fontSize: "12px", fontStyle: "bold", fontFamily: FONT, color: "#ffffff", stroke: "#000000", strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(-9000);
  });

  // 掩體:跟伺服器一樣的碰撞箱,能擋住人也能擋住飛行物
  const wood = [0xb9814a, 0xa06a38, 0x8a5a2d];
  for (const o of arena.obstacles) {
    const g = scene.add.graphics().setDepth(depthOf(o.x1, o.y1));
    const low = o.h < 1.2;
    const [top, left, right] = low ? [0xffd8a8, 0xe8a869, 0xd18a47] : wood;
    drawBox(g, o.x0, o.y0, o.x1, o.y1, 0, o.h, top, left, right);
    // 上緣的亮條,讓高度更好分辨
    poly(g, 0xffffff, [[o.x0, o.y1, o.h], [o.x1, o.y1, o.h], [o.x1, o.y1, o.h - 0.1], [o.x0, o.y1, o.h - 0.1]], 0.22);
    poly(g, 0xffffff, [[o.x1, o.y0, o.h], [o.x1, o.y1, o.h], [o.x1, o.y1, o.h - 0.1], [o.x1, o.y0, o.h - 0.1]], 0.12);
  }

  // 場地名稱(畫在後牆上方一點的地面外)
  const label = toScreen((x0 + x1) / 2, fy0 - 0.8, 1.2);
  scene.add
    .text(label.x, label.y, arena.name, { fontSize: "20px", fontStyle: "bold", fontFamily: FONT, color: "#ffffff", stroke: "#1c7ed6", strokeThickness: 5 })
    .setOrigin(0.5)
    .setDepth(-9000);
}
