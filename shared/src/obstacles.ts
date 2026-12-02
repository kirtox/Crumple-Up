import { SEATS } from "./layout";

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

const box = (x0: number, y0: number, x1: number, y1: number, h: number, seat?: number): Obstacle => ({ x0, y0, x1, y1, h, seat });
const around = (x: number, y: number, r: number, h: number): Obstacle => box(x - r, y - r, x + r, y + r, h);

/** 位置與尺寸需和 client/Office.ts 的繪製一致 */
export const OBSTACLES: Obstacle[] = (() => {
  const list: Obstacle[] = [];
  SEATS.forEach((s, i) => {
    list.push(box(s.x - 0.9, s.y + 0.45, s.x + 0.9, s.y + 1.25, 0.78, i)); // 桌面
    list.push(box(s.x - 0.4, s.y + 0.92, s.x + 0.4, s.y + 1.04, 1.42, i)); // 螢幕
  });

  list.push(box(0.3, 15.0, 1.7, 17.4, 1.0)); // 沙發
  list.push(box(2.6, 15.8, 3.8, 16.8, 0.42)); // 茶几
  list.push(around(5.4, 16.9, 0.5, 0.6)); // 豆袋
  list.push(around(6.7, 15.6, 0.5, 0.6));
  list.push(around(7.4, 17.3, 0.5, 0.6));
  list.push(box(11.0, 15.3, 14.9, 16.95, 0.78)); // 桌球桌
  list.push(box(16.4, 15.1, 19.6, 16.0, 0.98)); // 吧台
  list.push(box(16.7, 15.3, 17.4, 15.8, 1.6)); // 咖啡機
  list.push(box(18.5, 16.7, 19.5, 17.6, 2.0)); // 冰箱
  list.push(box(16.3, 16.7, 17.5, 17.6, 1.9)); // 販賣機
  list.push(around(0.8, 13.4, 0.3, 1.4)); // 大盆栽
  list.push(around(19.2, 14.5, 0.3, 1.3));
  list.push(around(9.8, 17.6, 0.3, 1.2));
  list.push(around(2.4, 14.9, 0.12, 1.9)); // 落地燈
  return list;
})();

/** 圓形(人)與所有家具的碰撞,回傳推出後的位置 */
export function resolveCircle(x: number, y: number, r: number): { x: number; y: number } {
  for (let pass = 0; pass < 2; pass++) {
    for (const o of OBSTACLES) {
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
