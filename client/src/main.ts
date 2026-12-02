import Phaser from "phaser";
import { Client, type Room } from "colyseus.js";
import { GameScene } from "./GameScene";
import { initAudio } from "./sfx";

const joinEl = document.getElementById("join") as HTMLDivElement;
const nameEl = document.getElementById("name") as HTMLInputElement;
const goEl = document.getElementById("go") as HTMLButtonElement;
const errEl = document.getElementById("err") as HTMLDivElement;

const TOKEN_KEY = "crumple-reconnect";
/** 伺服器保留位子的時間(RECONNECT_SECONDS = 30),客戶端重試略短於它 */
const RETRY_MS = 2000;
const RETRY_TIMES = 14;

nameEl.value = localStorage.getItem("crumple-name") ?? "";

const proto = location.protocol === "https:" ? "wss" : "ws";
const host = import.meta.env.DEV ? `${location.hostname}:2567` : location.host;
const client = new Client(`${proto}://${host}`);

let game: Phaser.Game | null = null;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function showForm(msg: string): void {
  joinEl.style.display = "flex";
  errEl.textContent = msg;
  goEl.disabled = false;
}

function startGame(room: Room): void {
  sessionStorage.setItem(TOKEN_KEY, room.reconnectionToken);
  joinEl.style.display = "none";
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    width: 1280,
    height: 720,
    backgroundColor: "#1b1f2a",
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    scene: [],
  });
  game.scene.add("office", GameScene, true, { room });
  room.onLeave((code) => {
    game?.destroy(true);
    game = null;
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
      startGame(room);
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
    startGame(await client.joinOrCreate("office", { name }));
  } catch (e) {
    errEl.textContent = `連線失敗:${(e as Error).message ?? e}`;
    goEl.disabled = false;
  }
}

goEl.addEventListener("click", join);
nameEl.addEventListener("keydown", (e) => e.key === "Enter" && join());
// 重新整理後自動回座時沒有點擊動作,等第一次互動再啟用音效
window.addEventListener("pointerdown", () => initAudio(), { once: true });
window.addEventListener("keydown", () => initAudio(), { once: true });

// 重新整理頁面:嘗試回到原本的角色
if (sessionStorage.getItem(TOKEN_KEY)) void reconnect(5, 700);
