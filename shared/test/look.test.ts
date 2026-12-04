import { afterEach, describe, expect, it, vi } from "vitest";
import { LOOK_COUNTS, LOOK_KEYS, randomLook, sanitizeLook, type Look } from "../src";

const inRange = (l: Look) => LOOK_KEYS.every((k) => Number.isInteger(l[k]) && l[k] >= 0 && l[k] < LOOK_COUNTS[k]);

afterEach(() => vi.restoreAllMocks());

describe("randomLook", () => {
  it("每個欄位都在範圍內", () => {
    for (let i = 0; i < 200; i++) expect(inRange(randomLook())).toBe(true);
  });
});

describe("sanitizeLook", () => {
  it("合法的外觀原樣保留", () => {
    const look: Look = { color: 3, skin: 2, hair: 6, hairColor: 4, acc: 5, outfit: 1, build: 3 };
    expect(sanitizeLook(look)).toEqual(look);
  });

  it("邊界值(0 與最大索引)合法", () => {
    const lo = Object.fromEntries(LOOK_KEYS.map((k) => [k, 0]));
    const hi = Object.fromEntries(LOOK_KEYS.map((k) => [k, LOOK_COUNTS[k] - 1]));
    expect(sanitizeLook(lo)).toEqual(lo);
    expect(sanitizeLook(hi)).toEqual(hi);
  });

  it("不合法的欄位(負數、超出、小數、非數字、NaN)改以隨機值補上", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const bad = { color: -1, skin: LOOK_COUNTS.skin, hair: 1.5, hairColor: "3", acc: NaN, outfit: null, build: Infinity };
    const out = sanitizeLook(bad);
    expect(inRange(out)).toBe(true);
    expect(out).toEqual({ color: 0, skin: 0, hair: 0, hairColor: 0, acc: 0, outfit: 0, build: 0 });
  });

  it("缺漏的欄位補隨機值,有給的保留", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(sanitizeLook({ hair: 4 })).toMatchObject({ hair: 4, color: 0, skin: 0 });
  });

  it.each([undefined, null, 5, "x", true, []])("非物件輸入(%j)也回傳合法外觀", (v) => {
    expect(inRange(sanitizeLook(v))).toBe(true);
  });

  it("輸出只含外觀欄位,多餘欄位被丟掉", () => {
    const out = sanitizeLook({ color: 1, extra: 99, name: "x" });
    expect(Object.keys(out).sort()).toEqual([...LOOK_KEYS].sort());
    expect(out.color).toBe(1);
  });
});
