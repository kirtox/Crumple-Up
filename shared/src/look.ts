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
