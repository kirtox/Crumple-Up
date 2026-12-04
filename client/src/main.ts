import Phaser from "phaser";
import { Client, type Room } from "colyseus.js";
import { GameScene } from "./GameScene";
import { initAudio } from "./sfx";
import { LookEditor, loadSavedLook, saveLook } from "./LookEditor";
import type { Look } from "@crumple/shared";
import { closeSettings } from "./settings";
import { closePartyMenu, openPartyMenu } from "./PartyMenu";

const joinEl = document.getElementById("join") as HTMLDivElement;
const lookSlot = document.getElementById("look-slot") as HTMLDivElement;
const nameEl = document.getElementById("name") as HTMLInputElement;
const goEl = document.getElementById("go") as HTMLButtonElement;
const errEl = document.getElementById("err") as HTMLDivElement;
const partyBtn = document.getElementById("party-btn") as HTMLButtonElement;

const TOKEN_KEY = "crumple-reconnect";
/** 伺服器保留位子的時間(RECONNECT_SECONDS = 30),客戶端重試略短於它 */
const RETRY_MS = 2000;
const RETRY_TIMES = 14;

nameEl.value = localStorage.getItem("crumple-name") ?? "";

const proto = location.protocol === "https:" ? "wss" : "ws";
const host = import.meta.env.DEV ? `${location.hostname}:2567` : location.host;
const client = new Client(`${proto}://${host}`);

let game: Phaser.Game | null = null;
/** 這個分頁登入用的暱稱(同一個瀏覽器開多個分頁時 localStorage 會被彼此覆蓋) */
let myName = nameEl.value;
let lookEditor: LookEditor | null = null;

function ensureLookEditor(): void {
  if (!lookEditor) lookEditor = new LookEditor(lookSlot, loadSavedLook());
}
ensureLookEditor();

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function showForm(msg: string): void {
  joinEl.style.display = "flex";
  ensureLookEditor();
  errEl.textContent = msg;
  goEl.disabled = false;
}

/** 目前由哪個房間在驅動畫面(換房間時,舊房間的 onLeave 要被忽略) */
let activeRoom: Room | null = null;

function teardownGame(): void {
  if (!game) return;
  try {
    game.scene.stop("office"); // 讓場景收尾(移除鍵盤、DOM 疊層)
  } catch {
    /* 已經停了 */
  }
  game.destroy(true);
  game = null;
}

function identity(): { name: string; look: Look } {
  return { name: myName, look: loadSavedLook() };
}

function openMenu(): void {
  openPartyMenu({ client, getIdentity: identity, onEnter: (room) => void enterParty(room) });
}

/** 進派對房:等第一份狀態(場地資料)到了再開場景,同時離開大廳 */
async function enterParty(room: Room): Promise<void> {
  try {
    await Promise.race([
      new Promise<void>((res) => (room.state?.phase ? res() : room.onStateChange.once(() => res()))),
      new Promise<void>((_, rej) => setTimeout(() => rej(new Error("timeout")), 8000)),
    ]);
  } catch {
    void room.leave(true);
    return;
  }
  startGame(room, "party");
}

/** 派對結束或被踢出後,回到辦公室大廳 */
async function returnToLobby(msg: string): Promise<void> {
  showForm(msg);
  goEl.disabled = true;
  try {
    const { name, look } = identity();
    startGame(await client.joinOrCreate("office", { name, look }), "lobby");
  } catch (e) {
    showForm(`回到大廳失敗:${(e as Error).message ?? e}`);
  }
}

function startGame(room: Room, mode: "lobby" | "party"): void {
  const prev = activeRoom;
  activeRoom = room;
  teardownGame();
  if (prev) void prev.leave(true);
  if (mode === "lobby") sessionStorage.setItem(TOKEN_KEY, room.reconnectionToken);
  else sessionStorage.removeItem(TOKEN_KEY);
  joinEl.style.display = "none";
  partyBtn.style.display = mode === "lobby" ? "block" : "none";
  lookEditor?.destroy();
  lookEditor = null;
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    width: 1280,
    height: 720,
    backgroundColor: "#1b1f2a",
    audio: { noAudio: true },    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [],
  });
  game.scene.add("office", GameScene, true, { room, mode, onOpenParty: openMenu, onLeaveParty: () => void room.leave(true) });
  room.onLeave((code) => {
    if (activeRoom !== room) return;
    activeRoom = null;
    closeSettings(false);
    closePartyMenu();
    partyBtn.style.display = "none";
    teardownGame();
    if (mode === "party") {
      void returnToLobby(code === 1000 ? "派對結束了,回到大廳" : "與派對房的連線中斷了,回到大廳");
      return;
    }
    if (code === 1000) {
      sessionStorage.removeItem(TOKEN_KEY);
      showForm("你已離開辦公室");
    } else {
      void reconnect(RETRY_TIMES, RETRY_MS);
    }
  });
}

/** 用保留的 token 回到原本的角色(分數、位置都還在);失敗就回到登入畫面 */
async function reconnect(times: number, intervalMs: number): Promise<boolean> {
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (!token) return false;
  joinEl.style.display = "flex";
  goEl.disabled = true;
  for (let i = 0; i < times; i++) {
    errEl.textContent = `連線中斷,重新連線中… (${i + 1}/${times})`;
    try {
      const room = await client.reconnect(token);
      startGame(room, "lobby");
      return true;
    } catch (e) {
      // 房間已被伺服器清掉(例如伺服器重啟):再試也沒用,直接回登入畫面
      if (/disposed|not found|invalid/i.test(String((e as Error)?.message ?? e))) break;
      await sleep(intervalMs);
    }
  }
  sessionStorage.removeItem(TOKEN_KEY);
  showForm("與伺服器的連線中斷了,請重新加入");
  return false;
}

async function join(): Promise<void> {
  goEl.disabled = true;
  errEl.textContent = "";
  try {
    // 在使用者點擊的當下初始化音效、詢問系統通知(分頁在背景時被砸中用)
    initAudio();
    if ("Notification" in window && Notification.permission === "default") void Notification.requestPermission();
  } catch {
    /* 不支援就略過 */
  }
  try {
    const name = nameEl.value.trim();
    localStorage.setItem("crumple-name", name);
    myName = name;
    const look = lookEditor?.getLook() ?? loadSavedLook();
    saveLook(look);
    startGame(await client.joinOrCreate("office", { name, look }), "lobby");
  } catch (e) {
    errEl.textContent = `連線失敗:${(e as Error).message ?? e}`;
    goEl.disabled = false;
  }
}

goEl.addEventListener("click", join);
partyBtn.addEventListener("click", openMenu);
nameEl.addEventListener("keydown", (e) => e.key === "Enter" && join());
// 重新整理後自動回座時沒有點擊動作,等第一次互動再啟用音效
window.addEventListener("pointerdown", () => initAudio(), { once: true });
window.addEventListener("keydown", () => initAudio(), { once: true });

// 重新整理頁面:嘗試回到原本的角色
if (sessionStorage.getItem(TOKEN_KEY)) void reconnect(5, 700);
