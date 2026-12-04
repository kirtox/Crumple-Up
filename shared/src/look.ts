/** 角色外觀。各欄位為索引,實際顏色/形狀由客戶端對照。 */
export interface Look {
  /** 衣服主色 */
  color: number;
  skin: number;
  hair: number;
  hairColor: number;
  acc: number;
  outfit: number;
  build: number;
}

export const LOOK_COUNTS: Record<keyof Look, number> = {
  color: 10,
  skin: 6,
  hair: 7,
  hairColor: 7,
  acc: 6,
  outfit: 4,
  build: 4,
};

export const LOOK_KEYS = Object.keys(LOOK_COUNTS) as (keyof Look)[];

/** 遊戲中更換外觀的冷卻(秒),避免洗頻 */
export const LOOK_CHANGE_COOLDOWN = 1;

/**
 * 把任意輸入整理成合法的外觀:每個欄位必須是範圍內的整數,
 * 缺漏或不合法的欄位以隨機值補上。
 */
export function sanitizeLook(input: unknown): Look {
  const base = randomLook();
  if (typeof input !== "object" || input === null) return base;
  const src = input as Record<string, unknown>;
  for (const k of LOOK_KEYS) {
    const v = src[k];
    if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < LOOK_COUNTS[k]) base[k] = v;
  }
  return base;
}

export function randomLook(): Look {
  const r = (n: number) => Math.floor(Math.random() * n);
  return {
    color: r(LOOK_COUNTS.color),
    skin: r(LOOK_COUNTS.skin),
    hair: r(LOOK_COUNTS.hair),
    hairColor: r(LOOK_COUNTS.hairColor),
    acc: r(LOOK_COUNTS.acc),
    outfit: r(LOOK_COUNTS.outfit),
    build: r(LOOK_COUNTS.build),
  };
}
