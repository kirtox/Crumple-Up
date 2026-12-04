import type { Client, Room, RoomAvailable } from "colyseus.js";
import {
  ANIMALS,
  ARENAS,
  PARTY_DURATIONS,
  PARTY_MODES,
  PARTY_MODE_INFO,
  PARTY_SIZES,
  durationLabel,
  type Look,
  type PartyMeta,
  type PartyMode,
} from "@crumple/shared";

const ANIMAL_KEY = "crumple-animal";

let overlay: HTMLDivElement | null = null;
let onKey: ((e: KeyboardEvent) => void) | null = null;

/** 派對選單開著時,遊戲不處理按鍵 */
export function isPartyMenuOpen(): boolean {
  return overlay !== null;
}

export interface PartyMenuOptions {
  client: Client;
  /** 取得目前的暱稱與外觀(開房或加入時送給伺服器) */
  getIdentity: () => { name: string; look: Look };
  /** 成功進入派對房 */
  onEnter: (room: Room<any>) => void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** 一組單選的按鈕列 */
function segmented<T>(items: { label: string; value: T }[], initial: T, onChange: (v: T) => void): HTMLDivElement {
  const row = el("div", "pm-seg");
  const buttons = items.map((it) => {
    const b = el("button", "pm-opt", it.label);
    b.type = "button";
    b.addEventListener("click", () => {
      current = it.value;
      sync();
      onChange(it.value);
    });
    row.appendChild(b);
    return b;
  });
  let current = initial;
  const sync = () => buttons.forEach((b, i) => b.classList.toggle("on", items[i].value === current));
  sync();
  return row;
}

export function openPartyMenu(opts: PartyMenuOptions): void {
  if (overlay) return;
  const { client } = opts;
  let animal = Number(localStorage.getItem(ANIMAL_KEY));
  if (!Number.isInteger(animal) || animal < 0 || animal >= ANIMALS.length) animal = 0;
  let mode: PartyMode = "dm";
  let duration = 300;
  let size = 4;
  let map = 0;
  let busy = false;

  overlay = el("div");
  overlay.id = "party-menu";
  const box = el("div", "pm-box");
  overlay.appendChild(box);

  const head = el("div", "pm-head");
  head.appendChild(el("h2", undefined, "🎉 派對模式"));
  const close = el("button", "pm-close", "✕");
  close.type = "button";
  close.addEventListener("click", closePartyMenu);
  head.appendChild(close);
  box.appendChild(head);

  // ---- 動物 ----
  box.appendChild(el("div", "pm-title", "選擇你的動物"));
  const animalRow = segmented(
    ANIMALS.map((a) => ({ label: `${a.emoji} ${a.name}`, value: a.id })),
    animal,
    (v) => {
      animal = v;
      localStorage.setItem(ANIMAL_KEY, String(v));
    },
  );
  box.appendChild(animalRow);
  box.appendChild(el("div", "pm-hint", "每種動物之後會有不同的素質與能力(目前外觀不同、數值相同)"));

  // ---- 加入房間 ----
  const listHead = el("div", "pm-title");
  listHead.appendChild(document.createTextNode("加入等待中的房間"));
  const refresh = el("button", "pm-small", "重新整理");
  refresh.type = "button";
  listHead.appendChild(refresh);
  box.appendChild(listHead);
  const list = el("div", "pm-list");
  box.appendChild(list);

  // ---- 開新房間 ----
  box.appendChild(el("div", "pm-title", "開新房間"));
  const form = el("div", "pm-form");
  const modeDesc = el("div", "pm-hint");
  const mapDesc = el("div", "pm-hint");
  const showMode = () => {
    modeDesc.textContent = PARTY_MODE_INFO[mode].desc;
    mapDesc.textContent = `${ARENAS[map].name}:${ARENAS[map].desc}`;
  };
  const rows: [string, HTMLElement][] = [
    [
      "遊玩模式",
      segmented(
        PARTY_MODES.map((m) => ({ label: PARTY_MODE_INFO[m].name, value: m })),
        mode,
        (v) => {
          mode = v;
          showMode();
        },
      ),
    ],
    ["遊戲時間", segmented(PARTY_DURATIONS.map((d) => ({ label: durationLabel(d), value: d })), duration, (v) => (duration = v))],
    ["遊玩人數", segmented(PARTY_SIZES.map((n) => ({ label: `${n} 人`, value: n })), size, (v) => (size = v))],
    ["場地", segmented(ARENAS.map((a) => ({ label: a.name, value: a.id })), map, (v) => {
        map = v;
        showMode();
      }),
    ],
  ];
  for (const [label, control] of rows) {
    const r = el("div", "pm-row");
    r.appendChild(el("span", "pm-label", label));
    r.appendChild(control);
    form.appendChild(r);
  }
  form.appendChild(modeDesc);
  form.appendChild(mapDesc);
  showMode();
  form.appendChild(el("div", "pm-hint", "人數會平分成兩隊(2 人、每隊 1 人;4 人、每隊 2 人;6 人、每隊 3 人)"));
  box.appendChild(form);
  const create = el("button", "pm-go", "建立房間");
  create.type = "button";
  box.appendChild(create);
  const err = el("div", "pm-err");
  box.appendChild(err);

  const setBusy = (b: boolean) => {
    busy = b;
    overlay?.classList.toggle("busy", b);
  };

  const enter = async (make: () => Promise<Room<any>>) => {
    if (busy) return;
    setBusy(true);
    err.textContent = "";
    try {
      const room = await make();
      closePartyMenu();
      opts.onEnter(room);
    } catch (e) {
      err.textContent = `進入失敗:${(e as Error).message ?? e}`;
      setBusy(false);
      void loadRooms();
    }
  };

  create.addEventListener("click", () => {
    const { name, look } = opts.getIdentity();
    void enter(() => client.create("party", { name, look, animal, mode, duration, size, map }));
  });

  const loadRooms = async () => {
    list.replaceChildren(el("div", "pm-empty", "讀取中…"));
    let rooms: RoomAvailable<PartyMeta>[] = [];
    try {
      rooms = (await client.getAvailableRooms<PartyMeta>("party")) as RoomAvailable<PartyMeta>[];
    } catch {
      list.replaceChildren(el("div", "pm-empty", "讀不到房間列表"));
      return;
    }
    if (!overlay) return;
    const open = rooms.filter((r) => r.metadata?.phase === "lobby" && r.clients < r.maxClients);
    if (open.length === 0) {
      list.replaceChildren(el("div", "pm-empty", "目前沒有等待中的房間,自己開一間吧!"));
      return;
    }
    list.replaceChildren(
      ...open.map((r) => {
        const m = r.metadata as PartyMeta;
        const row = el("div", "pm-room");
        const info = PARTY_MODE_INFO[m.mode as PartyMode]?.name ?? m.mode;
        const arena = ARENAS[m.map]?.name ?? "";
        row.appendChild(el("span", "pm-room-name", `${m.hostName || "神秘人"} 的房間`));
        row.appendChild(el("span", "pm-room-info", `${info} · ${durationLabel(m.duration)} · ${arena} · ${r.clients}/${r.maxClients} 人`));
        const join = el("button", "pm-small", "加入");
        join.type = "button";
        join.addEventListener("click", () => {
          const { name, look } = opts.getIdentity();
          void enter(() => client.joinById(r.roomId, { name, look, animal }));
        });
        row.appendChild(join);
        return row;
      }),
    );
  };
  refresh.addEventListener("click", () => void loadRooms());

  document.body.appendChild(overlay);
  onKey = (e) => {
    if (e.code === "Escape") {
      e.preventDefault();
      closePartyMenu();
    }
  };
  window.addEventListener("keydown", onKey);
  // 放開所有按著的鍵、停止蓄力
  window.dispatchEvent(new Event("blur"));
  void loadRooms();
}

export function closePartyMenu(): void {
  if (!overlay) return;
  if (onKey) window.removeEventListener("keydown", onKey);
  overlay.remove();
  overlay = null;
  onKey = null;
}
