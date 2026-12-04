import { BOSS_DESK, SEATS } from "./layout";

/** 矩形家具(世界座標,公尺)。h = 高度。人會被擋住,彈道也會撞上去。 */
export interface Obstacle {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  h: number;
  /** 屬於哪個座位的桌子/螢幕(該座位的人丟東西時不會撞到自己的桌子) */
  seat?: number;
}

export const box = (x0: number, y0: number, x1: number, y1: number, h: number, seat?: number): Obstacle => ({ x0, y0, x1, y1, h, seat });
export const around = (x: number, y: number, r: number, h: number): Obstacle => box(x - r, y - r, x + r, y + r, h);

/**
 * 休息區的大型物件:大型家電(冰箱、販賣機、吧台+咖啡機)全部靠在左牆(x=0)一排,
 * 沙發、茶几、豆袋、桌球桌沿著最前緣排,中間 y 14.2~16.2 留成一整條走道。
 * 位置與尺寸由 client/Office.ts 直接取用。
 */
export const LOUNGE_ITEMS = {
  fridge: box(0.02, 14.2, 0.92, 15.1, 2.0),
  vending: box(0.02, 15.2, 0.92, 16.3, 1.9),
  counter: box(0.02, 16.4, 0.92, 17.9, 0.98),
  coffee: box(0.12, 16.85, 0.62, 17.5, 1.6),
  sofa: box(2.2, 16.9, 4.6, 17.9, 1.0),
  teaTable: box(2.9, 16.2, 3.9, 16.7, 0.42),
  poolTable: box(11.0, 16.2, 14.9, 17.9, 0.78),
  plantWall: { x: 0.6, y: 13.55 },
  plantFront: { x: 9.6, y: 17.5 },
  lamp: { x: 1.6, y: 17.6 },
  beanbags: [
    { x: 5.7, y: 17.0 },
    { x: 7.0, y: 17.3 },
    { x: 8.1, y: 16.8 },
  ],
};

/** 位置與尺寸需和 client/Office.ts 的繪製一致 */
export const OBSTACLES: Obstacle[] = (() => {
  const list: Obstacle[] = [];
  SEATS.forEach((s, i) => {
    list.push(box(s.x - 0.9, s.y + 0.45, s.x + 0.9, s.y + 1.25, 0.78, i)); // 桌面
    list.push(box(s.x - 0.4, s.y + 0.92, s.x + 0.4, s.y + 1.04, 1.42, i)); // 螢幕
  });

  list.push(box(BOSS_DESK.x0, BOSS_DESK.y0, BOSS_DESK.x1, BOSS_DESK.y1, BOSS_DESK.h)); // 老闆桌
  const L = LOUNGE_ITEMS;
  list.push(L.fridge, L.vending, L.counter, L.coffee, L.sofa, L.teaTable, L.poolTable);
  for (const b of L.beanbags) list.push(around(b.x, b.y, 0.5, 0.6));
  list.push(around(L.plantWall.x, L.plantWall.y, 0.3, 1.4)); // 大盆栽
  list.push(around(L.plantFront.x, L.plantFront.y, 0.3, 1.2));
  list.push(around(L.lamp.x, L.lamp.y, 0.12, 1.9)); // 落地燈
  return list;
})();

/** 圓形(人)與所有家具的碰撞,回傳推出後的位置 */
export function resolveCircle(x: number, y: number, r: number, obstacles: Obstacle[] = OBSTACLES): { x: number; y: number } {
  for (let pass = 0; pass < 2; pass++) {
    for (const o of obstacles) {
      const cx = Math.min(o.x1, Math.max(o.x0, x));
      const cy = Math.min(o.y1, Math.max(o.y0, y));
      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy);
      if (d >= r) continue;
      if (d > 1e-6) {
        x = cx + (dx / d) * r;
        y = cy + (dy / d) * r;
      } else {
        // 圓心在家具裡面:往最近的邊推出去
        const left = x - o.x0;
        const right = o.x1 - x;
        const up = y - o.y0;
        const down = o.y1 - y;
        const m = Math.min(left, right, up, down);
        if (m === left) x = o.x0 - r;
        else if (m === right) x = o.x1 + r;
        else if (m === up) y = o.y0 - r;
        else y = o.y1 + r;
      }
    }
  }
  return { x, y };
}
