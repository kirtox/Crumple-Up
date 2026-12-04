import type { Room } from "colyseus.js";
import { LOOK_KEYS, type Look } from "@crumple/shared";
import { LookEditor, saveLook } from "./LookEditor";

let overlay: HTMLDivElement | null = null;
let editor: LookEditor | null = null;
let onKey: ((e: KeyboardEvent) => void) | null = null;
let current: Room | null = null;
let before: Look | null = null;

/** 設定視窗開著時,遊戲不處理按鍵 */
export function isSettingsOpen(): boolean {
  return overlay !== null;
}

export function openSettings(room: Room): void {
  if (overlay) return;
  const me = room.state.players.get(room.sessionId) as Record<string, number> | undefined;
  if (!me) return;
  current = room;
  before = Object.fromEntries(LOOK_KEYS.map((k) => [k, me[k]])) as unknown as Look;

  overlay = document.createElement("div");
  overlay.id = "settings";
  const box = document.createElement("div");
  box.className = "settings-box";
  const title = document.createElement("h2");
  title.textContent = "⚙ 人物設定";
  box.appendChild(title);
  editor = new LookEditor(box, before);
  const hint = document.createElement("div");
  hint.className = "settings-hint";
  hint.textContent = "按「完成」套用(遊戲不會暫停)。Esc / L 也可以關閉。";
  box.appendChild(hint);
  const done = document.createElement("button");
  done.type = "button";
  done.className = "settings-done";
  done.textContent = "完成";
  done.addEventListener("click", () => closeSettings(true));
  box.appendChild(done);
  overlay.appendChild(box);
  document.body.appendChild(overlay);

  onKey = (e) => {
    if (e.repeat) return;
    if (e.code === "Escape" || e.code === "KeyL") {
      e.preventDefault();
      closeSettings(true);
    }
  };
  window.addEventListener("keydown", onKey);
  // 放開所有按著的鍵、停止蓄力
  window.dispatchEvent(new Event("blur"));
}

/** 關閉設定視窗;apply 為 true 且外觀有改就送給伺服器並記住 */
export function closeSettings(apply: boolean): void {
  if (!overlay) return;
  const look = editor?.getLook();
  if (onKey) window.removeEventListener("keydown", onKey);
  editor?.destroy();
  overlay.remove();
  overlay = null;
  editor = null;
  onKey = null;
  if (apply && look && current && before && LOOK_KEYS.some((k) => look[k] !== before![k])) {
    current.send("look", { look });
    saveLook(look);
  }
  current = null;
  before = null;
}
