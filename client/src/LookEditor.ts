import Phaser from "phaser";
import { LOOK_COUNTS, randomLook, sanitizeLook, type Look } from "@crumple/shared";
import { CharacterView, HAIR_COLORS, OUTFIT_COLORS, SKINS, lookKeyOf } from "./CharacterView";

const LOOK_STORAGE_KEY = "crumple-look";

/** 讀取上次存的外觀;沒有或壞掉就隨機一個 */
export function loadSavedLook(): Look {
  try {
    return sanitizeLook(JSON.parse(localStorage.getItem(LOOK_STORAGE_KEY) ?? "null"));
  } catch {
    return randomLook();
  }
}

export function saveLook(look: Look): void {
  try {
    localStorage.setItem(LOOK_STORAGE_KEY, JSON.stringify(look));
  } catch {
    /* 無痕模式等無法儲存就略過 */
  }
}

const hex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

interface Row {
  key: keyof Look;
  label: string;
  /** 以色票選擇 */
  swatches?: number[];
  /** 以 ◀ ▶ 切換的名稱 */
  names?: string[];
}

const ROWS: Row[] = [
  { key: "color", label: "衣服顏色", swatches: OUTFIT_COLORS },
  { key: "outfit", label: "服裝", names: ["襯衫領帶", "連帽衫", "條紋衫", "識別證"] },
  { key: "skin", label: "膚色", swatches: SKINS },
  { key: "hair", label: "髮型", names: ["光頭呆毛", "短髮", "爆炸頭", "長髮", "包子頭", "龐克頭", "雙馬尾"] },
  { key: "hairColor", label: "髮色", swatches: HAIR_COLORS },
  { key: "acc", label: "配件", names: ["無", "圓框眼鏡", "墨鏡", "頭帶", "派對帽", "耳機"] },
  { key: "build", label: "體型", names: ["標準", "壯碩", "高瘦", "嬌小"] },
];

const PREVIEW_W = 220;
const PREVIEW_H = 250;

/** 預覽用的小場景:站著的角色,外觀變了就重建 */
class PreviewScene extends Phaser.Scene {
  private view: CharacterView | null = null;
  private getLook: () => Look = () => randomLook();

  init(data: { getLook: () => Look }): void {
    this.getLook = data.getLook;
  }

  update(time: number): void {
    const look = this.getLook();
    if (!this.view || this.view.lookKey !== lookKeyOf(look)) {
      this.view?.destroy();
      this.view = new CharacterView(this, "", look, false).setScale(1.8).setPosition(PREVIEW_W / 2, PREVIEW_H - 35);
    }
    this.view.update(time, {
      moving: false,
      seated: false,
      stunTier: "",
      stunLeft: 0,
      guard: false,
      guardYaw: 0,
      perfect: false,
      crouch: false,
      invul: false,
      connected: true,
      sticky: false,
      coffee: false,
    });
  }
}

/** 外觀編輯器:左邊即時預覽、右邊各項選項。登入畫面與遊戲中的設定視窗共用。 */
export class LookEditor {
  private look: Look;
  private game: Phaser.Game;
  private root: HTMLDivElement;
  private refreshers: (() => void)[] = [];

  constructor(parent: HTMLElement, initial: Look, private onChange?: (look: Look) => void) {
    this.look = { ...initial };
    this.root = document.createElement("div");
    this.root.className = "look-editor";
    parent.appendChild(this.root);

    const preview = document.createElement("div");
    preview.className = "look-preview";
    this.root.appendChild(preview);
    this.game = new Phaser.Game({
      type: Phaser.CANVAS,
      parent: preview,
      width: PREVIEW_W,
      height: PREVIEW_H,
      transparent: true,
      audio: { noAudio: true },
      scene: [],
    });
    this.game.scene.add("look-preview", PreviewScene, true, { getLook: () => this.look });

    const panel = document.createElement("div");
    panel.className = "look-panel";
    this.root.appendChild(panel);
    for (const row of ROWS) panel.appendChild(this.buildRow(row));

    const rnd = document.createElement("button");
    rnd.type = "button";
    rnd.className = "look-random";
    rnd.textContent = "🎲 隨機";
    rnd.addEventListener("click", () => this.set(randomLook()));
    panel.appendChild(rnd);
  }

  getLook(): Look {
    return { ...this.look };
  }

  destroy(): void {
    this.game.destroy(true);
    this.root.remove();
  }

  private set(look: Look): void {
    this.look = look;
    for (const f of this.refreshers) f();
    this.onChange?.(this.getLook());
  }

  private step(key: keyof Look, d: number): void {
    const n = LOOK_COUNTS[key];
    this.set({ ...this.look, [key]: (this.look[key] + d + n) % n });
  }

  private buildRow(row: Row): HTMLDivElement {
    const el = document.createElement("div");
    el.className = "look-row";
    const label = document.createElement("span");
    label.className = "look-label";
    label.textContent = row.label;
    el.appendChild(label);

    if (row.swatches) {
      const box = document.createElement("div");
      box.className = "look-swatches";
      const buttons = row.swatches.map((c, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "look-swatch";
        b.style.background = hex(c);
        b.title = `${row.label} ${i + 1}`;
        b.addEventListener("click", () => this.set({ ...this.look, [row.key]: i }));
        box.appendChild(b);
        return b;
      });
      this.refreshers.push(() => buttons.forEach((b, i) => b.classList.toggle("on", this.look[row.key] === i)));
      el.appendChild(box);
    } else {
      const prev = document.createElement("button");
      prev.type = "button";
      prev.textContent = "◀";
      prev.addEventListener("click", () => this.step(row.key, -1));
      const value = document.createElement("span");
      value.className = "look-value";
      const next = document.createElement("button");
      next.type = "button";
      next.textContent = "▶";
      next.addEventListener("click", () => this.step(row.key, 1));
      el.append(prev, value, next);
      this.refreshers.push(() => {
        value.textContent = row.names?.[this.look[row.key]] ?? String(this.look[row.key] + 1);
      });
    }
    this.refreshers[this.refreshers.length - 1]();
    return el;
  }
}
