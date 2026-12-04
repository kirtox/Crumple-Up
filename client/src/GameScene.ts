import Phaser from "phaser";
import type { Room } from "colyseus.js";
import {
  ARENAS,
  BOSS_DOOR,
  BOSS_DOOR_H,
  BOSS_DOOR_W,
  BOSS_FOV,
  BOSS_SWEEP,
  BOSS_SEAT,
  BOSS_TOOLS,
  EMOTES,
  EMOTE_SHOW,
  FANS,
  GUARD_HALF_ANGLE,
  GUARD_PERFECT_WINDOW,
  INVULN_AFTER_STUN,
  ITEMS,
  ITEM_IDS,
  OBSTACLES,
  SEAT_KINDS,
  SEAT_KIND_INFO,
  SIM_DT,
  STICKY_DURATION,
  TEAM_COLORS,
  WORLD_H,
  WORLD_W,
  burstAt,
  bossWalkPos,
  bossGaze,
  bossSees,
  fanAngle,
  inPartyDoor,
  predictTrajectory,
  stepProjectile,
  windAt,
  type BossHitEvent,
  type BossPhase,
  type BossThrowEvent,
  type EmoteEvent,
  type ExplodeEvent,
  type GuardEvent,
  type HitEvent,
  type ItemDef,
  type ItemId,
  type Look,
  type NoticeEvent,
  type Obstacle,
  type ProjEndEvent,
  type ProjState,
  type StunTier,
  type ThrowEvent,
} from "@crumple/shared";
import { CharacterView, lookKeyOf } from "./CharacterView";
import { isSettingsOpen, openSettings } from "./settings";
import { buildOffice } from "./Office";
import { buildArena } from "./Arena";
import { PartyLayer } from "./PartyLayer";
import { isPartyMenuOpen } from "./PartyMenu";
import { depthOf, poly, toScreen, toWorld } from "./iso";
import { createItemTextures, itemTexKey } from "./itemTextures";
import { ambient, isMuted, setMuted, sfx } from "./sfx";

const EMOJI_FONT = "Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif";
const UI_FONT = "Microsoft JhengHei, sans-serif";
const UI_DEPTH = 200000;
const CHARGE_MS = 1200;
const BASE_TITLE = "Crumple-Up";
/** 巡視的老闆長相:寬身、墨鏡、襯衫領帶 */
const BOSS_LOOK: Look = { color: 8, skin: 1, hair: 0, hairColor: 1, acc: 1, outfit: 0, build: 1 };

const COMIC: Record<StunTier, string[]> = {
  light: ["啪!", "咚!", "噗!"],
  medium: ["砰!", "哐啷!", "叩!"],
  heavy: ["轟!!", "啪嗞!!", "嗚哇!!"],
};
const SHAKE: Record<StunTier, [number, number]> = { light: [150, 0.003], medium: [300, 0.008], heavy: [500, 0.016] };

/** 螢幕上的咖啡漬(固定位置就夠了) */
const COFFEE_BLOBS: [number, number, number][] = [
  [200, 210, 95], [470, 150, 80], [780, 250, 110], [1050, 180, 90],
  [330, 430, 85], [620, 380, 105], [930, 440, 95], [1150, 340, 75],
  [140, 540, 70], [820, 540, 85], [520, 560, 70], [1060, 560, 80],
];
/** 便利貼:x, y, 半寬, 旋轉, 顏色。只擋中間視野,物品列與計分板留著 */
const STICKY_NOTES: [number, number, number, number, number][] = [
  [330, 250, 110, 0.2, 0xffe066],
  [650, 215, 115, -0.12, 0xffd43b],
  [950, 260, 110, 0.28, 0xffec99],
  [390, 450, 115, -0.28, 0xffd43b],
  [700, 440, 120, 0.1, 0xffe066],
  [960, 460, 105, -0.2, 0xffec99],
  [640, 330, 120, 0.05, 0xffe066],
];

function drawNote(g: Phaser.GameObjects.Graphics, x: number, y: number, size: number, rot: number, color: number, a: number): void {
  const cs = Math.cos(rot) * size;
  const sn = Math.sin(rot) * size;
  const pts = [
    { x: x - cs + sn, y: y - sn - cs },
    { x: x + cs + sn, y: y + sn - cs },
    { x: x + cs - sn, y: y + sn + cs },
    { x: x - cs - sn, y: y - sn + cs },
  ];
  g.fillStyle(0x000000, a * 0.25);
  g.fillPoints(pts.map((p) => ({ x: p.x + 5, y: p.y + 6 })), true);
  g.fillStyle(color, a);
  g.fillPoints(pts, true);
  g.lineStyle(3, 0xe67700, a * 0.6);
  for (let i = 0; i < 3; i++) {
    const k = -0.35 + i * 0.3;
    const ext = i === 2 ? 0.1 : 0.6;
    g.lineBetween(x - cs * 0.6 - sn * k, y - sn * 0.6 + cs * k, x + cs * ext - sn * k, y + sn * ext + cs * k);
  }
}

/** 秒 -> 「3 時 20 分」「5 分」「12 秒」 */
function fmtDur(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}時${m}分` : m > 0 ? `${m}分` : `${s}秒`;
}

function fmtClock(ms: number): string {
  if (!(ms > 0)) return "--:--";
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export interface GameSceneData {
  room: Room<any>;
  /** lobby = 辦公室大廳;party = 派對房(對戰場地) */
  mode?: "lobby" | "party";
  /** 大廳:走進派對門時呼叫的回呼 */
  onOpenParty?: () => void;
  /** 派對:按下「離開」時呼叫的回呼 */
  onLeaveParty?: () => void;
}

interface ProjView {
  st: ProjState;
  t: number;
  item: ItemDef;
  img: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Graphics;
  landedAt: number;
  bounces: number;
  trail: { x: number; y: number; z: number }[];
}

export class GameScene extends Phaser.Scene {
  private room!: Room<any>;
  private views = new Map<string, CharacterView>();
  private projs = new Map<number, ProjView>();

  private offset = 0;
  private offsetInit = false;
  private lastServerTime = -1;

  private keys = new Set<string>();
  private lastMove = "0,0";
  private itemIndex = 0;
  private chargeStart: number | null = null;
  private guardHeld = false;
  private lastGuardSent = { t: 0, yaw: 0 };
  private showWind = true;
  private crouchHeld = false;
  private lastPeel = 0;
  private noteCount = 0;
  private trailG!: Phaser.GameObjects.Graphics;
  /** 各物品的冷卻結束時刻(performance.now 毫秒) */
  private cooldownUntil: Record<string, number> = {};
  /** 任何物品丟出後的共用短冷卻(與伺服器 THROW_COOLDOWN 一致) */
  private globalCdUntil = 0;

  private overlayG!: Phaser.GameObjects.Graphics;
  private gustText!: Phaser.GameObjects.Text;
  private kindText!: Phaser.GameObjects.Text;
  private kindShown = "";
  private emoteOpen = false;
  private emoteMenu!: Phaser.GameObjects.Text;
  private bossText!: Phaser.GameObjects.Text;
  private bossView: CharacterView | null = null;
  private lastBossPhase: BossPhase = "away";
  private doorG!: Phaser.GameObjects.Graphics;
  private gazeG!: Phaser.GameObjects.Graphics;
  private gazeDrawn = false;
  private doorOpen = false;

  private windG!: Phaser.GameObjects.Graphics;
  private fanG!: Phaser.GameObjects.Graphics;
  private aimG!: Phaser.GameObjects.Graphics;
  private guardG!: Phaser.GameObjects.Graphics;
  private hudG!: Phaser.GameObjects.Graphics;
  private slotIcons: Phaser.GameObjects.Image[] = [];
  private scoreText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;
  private feedText!: Phaser.GameObjects.Text;
  private feed: string[] = [];
  private scoreTimer = 0;
  private partyMode = false;
  private onOpenParty: (() => void) | undefined;
  private onLeaveParty: (() => void) | undefined;
  private party: PartyLayer | null = null;
  /** 目前場地的障礙物(辦公室家具 / 對戰場地掩體),拋出物要跟伺服器用同一組 */
  private obstacles: Obstacle[] = OBSTACLES;
  private sprintHeld = false;
  private doorArmed = true;
  private menuWasOpen = false;
  private releaseInputs: () => void = () => {};

  // 分頁在背景時的提醒
  private missed: string[] = [];
  private flashTimer: number | null = null;

  constructor() {
    super("office");
  }

  init(data: GameSceneData): void {
    this.room = data.room;
    this.partyMode = data.mode === "party";
    this.onOpenParty = data.onOpenParty;
    this.onLeaveParty = data.onLeaveParty;
    this.obstacles = OBSTACLES;
  }

  // ------------------------------------------------------------------ setup

  create(): void {
    createItemTextures(this);
    if (this.partyMode) {
      const arena = ARENAS[this.room.state.map] ?? ARENAS[0];
      this.obstacles = arena.obstacles;
      buildArena(this, arena, this.room.state.mode === "territory");
    } else {
      buildOffice(this);
    }

    this.windG = this.add.graphics().setDepth(-5000);
    this.guardG = this.add.graphics().setDepth(-3000);
    this.fanG = this.add.graphics();
    this.aimG = this.add.graphics().setDepth(UI_DEPTH - 1);
    this.overlayG = this.add.graphics().setDepth(UI_DEPTH - 2);
    this.trailG = this.add.graphics().setDepth(150000);
    this.hudG = this.add.graphics().setDepth(UI_DEPTH);

    this.gustText = this.add
      .text(640, 62, "", { fontSize: "30px", fontStyle: "bold", fontFamily: `${UI_FONT}, ${EMOJI_FONT}`, color: "#ffffff", stroke: "#1c7ed6", strokeThickness: 6 })
      .setOrigin(0.5)
      .setDepth(UI_DEPTH);
    this.kindText = this.add
      .text(640, 12, "", { fontSize: "15px", fontFamily: UI_FONT, color: "#ffffff", stroke: "#000000", strokeThickness: 4, align: "center" })
      .setOrigin(0.5, 0)
      .setDepth(UI_DEPTH);

    this.scoreText = this.add
      .text(1268, 12, "", { fontSize: "15px", fontFamily: UI_FONT, color: "#ffffff", align: "right", stroke: "#000000", strokeThickness: 3 })
      .setOrigin(1, 0)
      .setDepth(UI_DEPTH);
    this.feedText = this.add
      .text(12, 12, "", { fontSize: "14px", fontFamily: UI_FONT, color: "#ffe066", stroke: "#000000", strokeThickness: 3 })
      .setDepth(UI_DEPTH);
    this.statusText = this.add
      .text(640, 612, "", { fontSize: "18px", fontFamily: UI_FONT, color: "#ffffff", stroke: "#000000", strokeThickness: 4, align: "center" })
      .setOrigin(0.5, 1)
      .setDepth(UI_DEPTH);
    this.add
      .text(
        12,
        710,
        this.partyMode
          ? "WASD 走動 | Shift 衝刺 | Ctrl / C 蹲下(蹲著可躲彈道) | 1-9 / 滾輪 換物品 | T 快捷訊息 | M 靜音\n左鍵按住蓄力、放開丟出\n右鍵 / 空白鍵 舉板格擋(剛舉起瞬間擋到 = 彈回)"
          : "WASD 走動 | Shift 衝刺(有耐久度) | E 坐下 | Ctrl / C 蹲下(蹲著可躲彈道) | 1-9 / 滾輪 換物品 | V 風向 | T 快捷訊息 | L 人物設定 | M 靜音\n左鍵按住蓄力、放開丟出\n右鍵 / 空白鍵 舉板格擋(剛舉起瞬間擋到 = 彈回)",
        { fontSize: "13px", fontFamily: UI_FONT, color: "#dddddd", stroke: "#000000", strokeThickness: 3, wordWrap: { width: 330 } },
      )
      .setOrigin(0, 1)
      .setDepth(UI_DEPTH);

    ITEM_IDS.forEach((id, i) => {
      const img = this.add.image(this.slotX(i), 676, itemTexKey(id)).setDisplaySize(48, 48).setDepth(UI_DEPTH + 1);
      this.slotIcons.push(img);
      this.add
        .text(this.slotX(i) - 24, 648, String(i + 1), { fontSize: "12px", fontFamily: UI_FONT, color: "#ffffff", stroke: "#000000", strokeThickness: 3 })
        .setDepth(UI_DEPTH + 2);
      this.add
        .text(this.slotX(i), 706, ITEMS[id].name, { fontSize: "12px", fontFamily: UI_FONT, color: "#ffffff", stroke: "#000000", strokeThickness: 3 })
        .setOrigin(0.5, 1)
        .setDepth(UI_DEPTH + 2);
    });

    this.setupInput();

    this.room.onMessage("throw", (ev: ThrowEvent) => this.spawnProjectile(ev));
    this.room.onMessage("projEnd", (ev: ProjEndEvent) => this.removeProjectile(ev.id));
    this.room.onMessage("hit", (ev: HitEvent) => this.onHit(ev));
    this.room.onMessage("guard", (ev: GuardEvent) => this.onGuard(ev));
    this.room.onMessage("explode", (ev: ExplodeEvent) => this.onExplode(ev));
    this.room.onMessage("emote", (ev: EmoteEvent) => this.onEmote(ev));
    this.room.onMessage("notice", (ev: NoticeEvent) => this.pushFeed(ev.text));
    this.room.onMessage("bossThrow", (ev: BossThrowEvent) => this.onBossThrow(ev));
    this.room.onMessage("bossHit", (ev: BossHitEvent) => this.onBossHit(ev));
    this.doorG = this.add.graphics().setDepth(-8999);
    this.gazeG = this.add.graphics().setDepth(-4500);

    this.emoteMenu = this.add
      .text(12, 150, "", { fontSize: "16px", fontFamily: UI_FONT, color: "#ffffff", backgroundColor: "#000000aa", padding: { x: 10, y: 8 }, lineSpacing: 4 })
      .setDepth(UI_DEPTH + 3)
      .setVisible(false);
    this.bossText = this.add
      .text(640, 108, "", { fontSize: "30px", fontStyle: "bold", fontFamily: `${UI_FONT}, ${EMOJI_FONT}`, color: "#ffffff", stroke: "#c92a2a", strokeThickness: 6, align: "center" })
      .setOrigin(0.5, 0)
      .setDepth(UI_DEPTH);
    ambient.start();
    if (this.partyMode) this.party = new PartyLayer(this.room, (msg) => this.pushFeed(msg), () => this.onLeaveParty?.());
  }

  private slotX(i: number): number {
    return 640 + (i - (ITEM_IDS.length - 1) / 2) * 68;
  }

  private simTime(): number {
    return performance.now() / 1000 + this.offset;
  }

  private me(): any {
    return this.room.state.players.get(this.room.sessionId);
  }

  private mouseYaw(): number {
    const me = this.me();
    const ptr = this.input.activePointer;
    const w = toWorld(ptr.x, ptr.y);
    return me ? Math.atan2(w.y - me.y, w.x - me.x) : 0;
  }

  // ------------------------------------------------------------------ input

  private setupInput(): void {
    this.input.mouse?.disableContextMenu();

    const onKeyDown = (e: KeyboardEvent) => {
      if (isPartyMenuOpen()) return; // 派對選單開著時鍵盤給選單用
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      // 按著 Ctrl 時不要觸發瀏覽器組合鍵(存檔、搜尋等);Ctrl+W 無法阻止,請改用 C 蹲下
      if (e.ctrlKey && /^Key[A-Z]$/.test(e.code) && e.code !== "KeyR") e.preventDefault();
      if (e.repeat) return;
      if (isSettingsOpen()) return;
      if (e.code === "KeyL") {
        this.toggleEmoteMenu(false);
        openSettings(this.room);
        return;
      }
      this.tryPeel();
      this.keys.add(e.code);
      if (this.emoteOpen && (/^Digit[1-9]$/.test(e.code) || e.code === "Escape" || e.code === "KeyT")) {
        if (/^Digit[1-9]$/.test(e.code)) {
          const i = Number(e.code.slice(5)) - 1;
          if (i < EMOTES.length) this.room.send("emote", { id: i });
        }
        this.toggleEmoteMenu(false);
        return;
      }
      if (e.code === "KeyT") {
        this.toggleEmoteMenu(true);
        return;
      }
      if (e.code === "KeyM") {
        setMuted(!isMuted());
        this.pushFeed(isMuted() ? "🔇 音效已關閉(按 M 開啟)" : "🔊 音效已開啟");
        return;
      }
      if (e.code === "KeyE") {
        if (!this.partyMode) this.room.send("sit");
      } else if (e.code === "ShiftLeft" || e.code === "ShiftRight") this.setSprint(true);
      else if (e.code === "KeyV") this.showWind = !this.showWind;
      else if (e.code === "Space") this.startGuard();
      else if (e.code === "ControlLeft" || e.code === "ControlRight" || e.code === "KeyC") this.setCrouch(true);
      else if (/^Digit[1-9]$/.test(e.code)) {
        const i = Number(e.code.slice(5)) - 1;
        if (i < ITEM_IDS.length) this.itemIndex = i;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
      if (e.code === "Space") this.stopGuard();
      if ((e.code === "ShiftLeft" || e.code === "ShiftRight") && !this.keys.has("ShiftLeft") && !this.keys.has("ShiftRight")) this.setSprint(false);
      if (!this.keys.has("ControlLeft") && !this.keys.has("ControlRight") && !this.keys.has("KeyC")) this.setCrouch(false);
    };
    /** 失去焦點/分頁隱藏時,別讓角色停不下來或板子一直舉著 */
    const releaseAll = () => {
      this.keys.clear();
      this.chargeStart = null;
      this.stopGuard();
      this.setCrouch(false);
      this.setSprint(false);
      if (this.lastMove !== "0,0") {
        this.lastMove = "0,0";
        this.room.send("move", { dx: 0, dy: 0 });
      }
    };
    this.releaseInputs = releaseAll;
    const onVisibility = () => {
      if (document.hidden) releaseAll();
      else this.onBackToForeground();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releaseAll);
    document.addEventListener("visibilitychange", onVisibility);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseAll);
      document.removeEventListener("visibilitychange", onVisibility);
      this.party?.destroy();
      this.party = null;
      this.stopTitleFlash();
    });

    this.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      this.tryPeel();
      if (p.rightButtonDown()) this.startGuard();
      else if (p.leftButtonDown() && !this.guardHeld && !this.throwBlocked()) this.chargeStart = performance.now();
    });
    this.input.on("pointerup", (p: Phaser.Input.Pointer) => {
      if (p.rightButtonReleased()) {
        this.stopGuard();
        return;
      }
      if (!p.leftButtonReleased() || this.chargeStart === null) return;
      const power = Math.min(1, (performance.now() - this.chargeStart) / CHARGE_MS);
      this.chargeStart = null;
      const me = this.me();
      if (!me || !this.canThrow(me, this.simTime())) return;
      const id = ITEM_IDS[this.itemIndex];
      const nowMs = performance.now();
      if (this.throwBlocked()) return;
      this.cooldownUntil[id] = nowMs + Math.max(ITEMS[id].cooldown, 0.2) * 1000;
      this.globalCdUntil = nowMs + 200;
      this.room.send("throw", { item: id, yaw: this.mouseYaw(), power: Math.max(0.1, power) });
      sfx.throw();
    });
    this.input.on("wheel", (_p: unknown, _o: unknown, _dx: number, dy: number) => {
      this.itemIndex = (this.itemIndex + (dy > 0 ? 1 : -1) + ITEM_IDS.length) % ITEM_IDS.length;
    });
  }

  /** 能不能出手:大廳要坐在位子上;派對要在對戰進行中且沒被擊倒 */
  private canThrow(me: any, t: number): boolean {
    if (me.blocking || me.crouching || me.stunEnd > t) return false;
    if (this.partyMode) {
      const st = this.room.state;
      return st.phase === "playing" && t >= st.goAt && !me.dead;
    }
    return !!me.seated;
  }

  private setSprint(on: boolean): void {
    if (this.sprintHeld === on) return;
    this.sprintHeld = on;
    this.room.send("sprint", { on });
  }

  /** 走進派對門(大廳右側的拱門)就打開派對選單;走出去之後才會再次觸發 */
  private checkPartyDoor(): void {
    const me = this.me();
    if (!me || !this.onOpenParty) return;
    const inside = inPartyDoor(me.x, me.y);
    if (inside && this.doorArmed && !isPartyMenuOpen() && !isSettingsOpen()) {
      this.doorArmed = false;
      this.onOpenParty();
    } else if (!inside) this.doorArmed = true;
  }

  /** 目前選的物品還在冷卻中(不能蓄力、不能丟) */
  private itemCooling(): boolean {
    const nowMs = performance.now();
    return nowMs < this.globalCdUntil || nowMs < (this.cooldownUntil[ITEM_IDS[this.itemIndex]] ?? 0);
  }

  /** 不能踏出丟擲:物品冷卻中(老闆抬頭時可以丟,只是被看到會被抓) */
  private throwBlocked(): boolean {
    return this.itemCooling();
  }

  /** 老闆抬頭巡視中,我的位置在不在他的視野裡 */
  private inBossView(t: number): boolean {
    const st = this.room.state;
    const me = this.me();
    if (st.bossPhase !== "inspect" || !me) return false;
    return bossSees(bossGaze(t - st.bossStart, st.bossDir), me.x, me.y);
  }

  private toggleEmoteMenu(open: boolean): void {
    this.emoteOpen = open;
    this.emoteMenu.setVisible(open);
    if (open) this.emoteMenu.setText(["💬 快捷訊息(按數字送出,T / Esc 取消)", ...EMOTES.map((m, i) => `${i + 1}. ${m}`)].join("\n"));
  }

  private onEmote(ev: EmoteEvent): void {
    const text = EMOTES[ev.id];
    if (text === undefined) return;
    const name = this.room.state.players.get(ev.from)?.name ?? "?";
    this.pushFeed(`${name}:${text}`);
    this.views.get(ev.from)?.say(text, performance.now(), EMOTE_SHOW * 1000);
    if (!document.hidden) sfx.pop();
  }

  private startGuard(): void {
    if (this.guardHeld || this.me()?.crouching) return;
    this.guardHeld = true;
    this.chargeStart = null;
    const yaw = this.mouseYaw();
    this.lastGuardSent = { t: performance.now(), yaw };
    this.room.send("guard", { on: true, yaw });
  }

  /** 便利貼蓋住視線時,任意鍵或點擊都會撕掉一點 */
  private tryPeel(): void {
    const me = this.me();
    if (!me || me.stickyEnd <= this.simTime()) return;
    const now = performance.now();
    if (now - this.lastPeel < 60) return;
    this.lastPeel = now;
    this.room.send("peel");
  }

  private setCrouch(on: boolean): void {
    if (this.crouchHeld === on) return;
    this.crouchHeld = on;
    this.room.send("crouch", { on });
    if (on) this.stopGuard();
  }

  private stopGuard(): void {
    if (!this.guardHeld) return;
    this.guardHeld = false;
    this.room.send("guard", { on: false, yaw: 0 });
  }

  // ------------------------------------------------------------ environment

  private drawFans(t: number): void {
    const g = this.fanG;
    g.clear();
    for (const f of FANS) {
      const a = fanAngle(f, t);
      const base = toScreen(f.x, f.y, 0);
      const head = toScreen(f.x, f.y, 1.2);
      g.setDepth(depthOf(f.x, f.y));
      g.fillStyle(0x000000, 0.25);
      g.fillEllipse(base.x, base.y, 30, 12);
      g.fillStyle(0x495057, 1);
      g.fillEllipse(base.x, base.y - 2, 22, 9);
      g.lineStyle(4, 0x6c757d, 1);
      g.lineBetween(base.x, base.y, head.x, head.y);
      const tip = toScreen(f.x + Math.cos(a) * 0.5, f.y + Math.sin(a) * 0.5, 1.2);
      g.lineStyle(3, 0x339af0, 1);
      g.lineBetween(head.x, head.y, tip.x, tip.y);
      g.fillStyle(0xdee2e6, 1);
      g.fillCircle(tip.x, tip.y, 11);
      g.lineStyle(2, 0x495057, 1);
      g.strokeCircle(tip.x, tip.y, 11);
      const spin = t * 25;
      for (let i = 0; i < 3; i++) {
        const b = spin + (i * Math.PI * 2) / 3;
        g.lineBetween(tip.x, tip.y, tip.x + Math.cos(b) * 10, tip.y + Math.sin(b) * 5);
      }
    }
  }

  private drawWindField(t: number): void {
    const g = this.windG;
    g.clear();
    const burst = burstAt(t);
    if (!this.showWind && burst.phase !== "blow") return;
    for (let x = 1; x < WORLD_W; x += 2) {
      for (let y = 1; y < WORLD_H; y += 2) {
        const w = windAt(x, y, t);
        const mag = Math.hypot(w.x, w.y);
        if (mag < 0.4) continue;
        const a = toScreen(x, y, 0.05);
        const b = toScreen(x + w.x * 0.2, y + w.y * 0.2, 0.05);
        const alpha = Math.min(0.6, 0.18 + mag * 0.07);
        g.lineStyle(2, 0xffffff, alpha);
        g.lineBetween(a.x, a.y, b.x, b.y);
        const ang = Math.atan2(b.y - a.y, b.x - a.x);
        g.lineBetween(b.x, b.y, b.x - Math.cos(ang - 0.5) * 7, b.y - Math.sin(ang - 0.5) * 7);
        g.lineBetween(b.x, b.y, b.x - Math.cos(ang + 0.5) * 7, b.y - Math.sin(ang + 0.5) * 7);
      }
    }
  }

  // ------------------------------------------------------------ projectiles

  private spawnProjectile(ev: ThrowEvent): void {
    const item = ITEMS[ev.item];
    const img = this.add.image(0, 0, itemTexKey(ev.item)).setDisplaySize(22 + item.radius * 100, 22 + item.radius * 100);
    const shadow = this.add.graphics().setDepth(-2000);
    this.projs.set(ev.id, {
      st: { x: ev.x, y: ev.y, z: ev.z, vx: ev.vx, vy: ev.vy, vz: ev.vz, wm: ev.wm, bounces: 0, skip: ev.skip },
      t: ev.t,
      item,
      img,
      shadow,
      landedAt: 0,
      bounces: 0,
      trail: [],
    });

    // 丟的人出手動作 + 出手音效(依距離減弱;自己丟的已在送出時播過)
    const thrower = this.views.get(ev.thrower);
    if (thrower) {
      thrower.throwAnim(Math.atan2(ev.vy, ev.vx), itemTexKey(ev.item));
      const me = this.me();
      if (ev.thrower !== this.room.sessionId && me && !document.hidden) {
        const d = Math.hypot(me.x - thrower.wx, me.y - thrower.wy);
        sfx.throw(Math.max(0.25, 1 - d / 18));
      }
    }
  }

  private removeProjectile(id: number): void {
    const p = this.projs.get(id);
    if (!p) return;
    p.img.destroy();
    p.shadow.destroy();
    this.projs.delete(id);
  }

  private updateProjectiles(now: number): void {
    const tNow = this.simTime();
    this.trailG.clear();
    for (const [id, p] of this.projs) {
      let guard = 0;
      while (p.st.z > 0 && p.t + SIM_DT <= tNow && guard++ < 20) {
        stepProjectile(p.st, p.item, p.t, SIM_DT, this.partyMode, this.obstacles);
        p.t += SIM_DT;
      }
      if (p.st.bounces > p.bounces) {
        p.bounces = p.st.bounces;
        if (!document.hidden) sfx.bounce();
      }
      if (p.st.z <= 0) {
        if (!p.landedAt) p.landedAt = now;
        else if (now - p.landedAt > 1500) {
          this.removeProjectile(id);
          continue;
        }
      }
      const z = Math.max(0, p.st.z);
      const s = toScreen(p.st.x, p.st.y, z);
      p.img.setPosition(s.x, s.y).setDepth(depthOf(p.st.x, p.st.y) + 50);

      // 飛行中的拖尾,讓別人丟的東西看得到飛到哪
      if (p.st.z > 0) {
        const last = p.trail[p.trail.length - 1];
        if (!last || Math.hypot(last.x - p.st.x, last.y - p.st.y, last.z - p.st.z) > 0.12) {
          p.trail.push({ x: p.st.x, y: p.st.y, z: p.st.z });
          if (p.trail.length > 9) p.trail.shift();
        }
      } else if (p.trail.length > 0) p.trail.shift();
      p.trail.forEach((q, i) => {
        const k = (i + 1) / p.trail.length;
        const ts = toScreen(q.x, q.y, q.z);
        this.trailG.fillStyle(0xffffff, 0.12 + 0.35 * k);
        this.trailG.fillCircle(ts.x, ts.y, 2 + 5 * k);
      });
      if (p.st.z > 0) p.img.setAngle((now * 0.45 * (p.item.heavy ? 0.4 : 1)) % 360);
      const gs = toScreen(p.st.x, p.st.y, 0);
      p.shadow.clear();
      p.shadow.fillStyle(0x000000, Math.max(0.1, 0.35 - z * 0.08));
      p.shadow.fillEllipse(gs.x, gs.y, 22 + p.item.radius * 30, 9);
    }
  }

  // ---------------------------------------------------------------- events

  private onHit(ev: HitEvent): void {
    const item = ITEMS[ev.item];
    const isMe = ev.target === this.room.sessionId;

    const tag = ev.damage !== undefined ? ` -${ev.damage}` : "";
    this.pushFeed(`${ev.throwerName} 的${item.name}${ev.reflected ? "(彈回)" : ""} ${ev.broken ? "打穿擋板" : "砸中"} ${ev.targetName}${tag}${ev.killed ? " 💀 擊倒!" : ""}`);

    if (isMe && document.hidden) {
      this.alertWhileHidden(ev);
      return;
    }
    if (document.hidden) return;

    const view = this.views.get(ev.target);
    sfx.bonk(ev.tier);
    if (view) {
      view.hitPop();
      const pos = toScreen(view.wx, view.wy, 2.6);
      this.floatText(pos.x, pos.y, COMIC[ev.tier][Math.floor(Math.random() * 3)], 34, "#ff6b6b");
      if (ev.broken) this.floatText(pos.x, pos.y - 34, "擋板被打穿!", 20, "#ffa94d");
      if (ev.effect === "coffee") this.floatText(pos.x, pos.y - 34, "☕ 潑了一身咖啡!", 20, "#d9a066");
      else if (ev.effect === "sticky") this.floatText(pos.x, pos.y - 34, "📝 便利貼蓋臉!", 20, "#ffe066");
      if (ev.damage !== undefined) this.floatText(pos.x, pos.y - 70, `-${ev.damage}`, ev.killed ? 34 : 26, ev.killed ? "#ff3b3b" : "#ffa8a8");
    }

    if (isMe) {
      const [dur, intensity] = SHAKE[ev.tier];
      this.cameras.main.shake(dur, intensity);
      const banner = this.add
        .text(640, 130, `💥 ${ev.throwerName} 用${item.name}${ev.broken ? "砸穿了你的擋板" : "砸中你"}!`, {
          fontSize: "32px",
          fontFamily: `${UI_FONT}, ${EMOJI_FONT}`,
          color: "#fff3bf",
          stroke: "#c92a2a",
          strokeThickness: 7,
        })
        .setOrigin(0.5)
        .setDepth(UI_DEPTH + 10);
      this.tweens.add({ targets: banner, y: 90, alpha: 0, delay: 1400, duration: 900, onComplete: () => banner.destroy() });
    }
  }

  private onExplode(ev: ExplodeEvent): void {
    if (document.hidden) return;
    sfx.explode();
    const c = toScreen(ev.x, ev.y, 0);
    const g = this.add.graphics().setDepth(depthOf(ev.x, ev.y) + 60);
    const anim = { r: 0.3, a: 0.9 };
    this.tweens.add({
      targets: anim,
      r: ev.radius,
      a: 0,
      duration: 450,
      ease: "Cubic.Out",
      onUpdate: () => {
        g.clear();
        g.fillStyle(0xff8787, anim.a * 0.45);
        g.fillEllipse(c.x, c.y, anim.r * 79, anim.r * 40);
        g.lineStyle(4, 0xffffff, anim.a);
        g.strokeEllipse(c.x, c.y, anim.r * 79, anim.r * 40);
      },
      onComplete: () => g.destroy(),
    });
    this.floatText(c.x, c.y - 30, "嘢嘢嘢!!", 34, "#ffa8a8");
    const me = this.me();
    if (me && Math.hypot(me.x - ev.x, me.y - ev.y) < ev.radius * 2) this.cameras.main.shake(220, 0.006);
  }

  private onGuard(ev: GuardEvent): void {
    const item = ITEMS[ev.item as ItemId];
    const perfect = ev.kind === "perfect";
    this.pushFeed(perfect ? `${ev.blockerName} 完美彈回了 ${ev.throwerName} 的${item.name}!` : `${ev.blockerName} 擋下了 ${ev.throwerName} 的${item.name}`);
    if (document.hidden) return;

    (perfect ? sfx.perfect : sfx.block)();
    const view = this.views.get(ev.blocker);
    if (view) {
      view.guardKick();
      const pos = toScreen(view.wx, view.wy, 2.6);
      this.floatText(pos.x, pos.y, perfect ? "完美彈回!" : "擋!", perfect ? 30 : 24, perfect ? "#ffe066" : "#74c0fc");
    }
    if (perfect && ev.thrower === this.room.sessionId) {
      const tv = this.views.get(ev.thrower);
      if (tv) {
        const pos = toScreen(tv.wx, tv.wy, 2.6);
        this.floatText(pos.x, pos.y, "被彈回來了!", 22, "#ff8787");
      }
    }
  }

  /** 老闆:從門進來坐到老闆桌,低頭忙公事、隨機抬頭巡視,之後離開。上方公告提示目前狀態 */
  private drawBoss(now: number, t: number): void {
    const st = this.room.state;
    const phase: BossPhase = st.bossPhase;
    if (phase !== this.lastBossPhase) {
      if (!document.hidden) {
        if (phase === "enter") sfx.door();
        else if (phase === "warn") sfx.boss();
        else if (phase === "leave") sfx.bossLeave();
      }
      this.lastBossPhase = phase;
    }

    const open = phase === "enter" || phase === "leave";
    if (open !== this.doorOpen) {
      this.doorOpen = open;
      this.doorG.clear();
      if (open) {
        const x0 = BOSS_DOOR.x - BOSS_DOOR_W / 2;
        const x1 = BOSS_DOOR.x + BOSS_DOOR_W / 2;
        poly(this.doorG, 0x1a1208, [[x0, 0.03, 0], [x1, 0.03, 0], [x1, 0.03, BOSS_DOOR_H], [x0, 0.03, BOSS_DOOR_H]]);
        poly(this.doorG, 0xfff3bf, [[x0, 0.04, 0], [x1, 0.04, 0], [x1, 0.5, 0], [x0, 0.5, 0]], 0.35);
        poly(this.doorG, 0xb9814a, [[x0, 0.03, 0], [x0, 0.9, 0], [x0, 0.9, BOSS_DOOR_H], [x0, 0.03, BOSS_DOOR_H]]);
      }
    }

    if (phase === "away" || !phase) {
      if (this.bossView) {
        this.bossView.destroy();
        this.bossView = null;
      }
      if (this.bossText.text !== "") this.bossText.setText("");
      return;
    }

    if (!this.bossView) this.bossView = new CharacterView(this, "老闆", BOSS_LOOK, false);
    const dur = Math.max(0.001, st.bossEnd - st.bossStart);
    const p = Math.min(1, Math.max(0, (t - st.bossStart) / dur));
    const walking = phase === "enter" || phase === "leave";
    const pos = phase === "enter" ? bossWalkPos(p) : phase === "leave" ? bossWalkPos(1 - p) : BOSS_SEAT;
    const s = toScreen(pos.x, pos.y, 0);
    this.bossView.wx = pos.x;
    this.bossView.wy = pos.y;
    this.bossView.setPosition(s.x, s.y).setDepth(depthOf(pos.x, pos.y));
    this.bossView.setPose(phase === "work" ? "down" : phase === "warn" ? "stir" : phase === "inspect" ? "up" : "");
    const gaze = phase === "inspect" ? bossGaze(t - st.bossStart, st.bossDir) : Math.PI / 2;
    this.bossView.setGaze(-Math.sin(gaze - Math.PI / 2) / Math.sin(BOSS_SWEEP));
    this.drawGazeCone(phase === "inspect", gaze, t);
    this.bossView.update(now, {
      moving: walking,
      seated: !walking,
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

    const left = Math.max(0, st.bossEnd - t);
    const me = this.me();
    if (phase === "warn") {
      const seated = !!me && me.seated;
      this.bossText
        .setFontSize(30)
        .setText(
          seated
            ? `👔 老闆要抬頭了!  ${left.toFixed(1)}\n✅ 坐好了,保持住`
            : `👔 老闆要抬頭了!  ${left.toFixed(1)}\n⚠ 快回座位坐好(走近空位按 E),沒坐好會被老闆點名`,
        )
        .setColor(seated ? "#d8f5a2" : "#fff3bf")
        .setStroke(seated ? "#2b8a3e" : "#c92a2a", 6);
    } else if (phase === "inspect") {
      const seen = this.inBossView(t);
      this.bossText
        .setFontSize(30)
        .setText(
          seen
            ? `👔 老闆抬頭巡視中  ${left.toFixed(1)}\n👀 你在他的視線裡!不要丟東西`
            : `👔 老闆抬頭巡視中  ${left.toFixed(1)}\n他沒看到你,但丟東西的人在他視線裡會被抓`,
        )
        .setColor(seen ? "#fff3bf" : "#ffffff")
        .setStroke(seen ? "#c92a2a" : "#862e9c", 6);
    } else if (phase === "work") {
      this.bossText.setFontSize(22).setText("👔 老闆低頭忙公事 — 趁現在!(別砸到他,他會反擊)").setColor("#d8f5a2").setStroke("#2b8a3e", 5);
    } else {
      this.bossText.setFontSize(22).setText(phase === "enter" ? "🚪 老闆進辦公室了…" : "🚪 老闆離開辦公室了").setColor("#ffffff").setStroke("#862e9c", 5);
    }
  }

  /** 老闆抬頭巡視時,在地板上畫出他視線的扇形(總寬 120°),跟著轉頭左右掃 */
  private drawGazeCone(on: boolean, gaze: number, t: number): void {
    if (!on) {
      if (this.gazeDrawn) {
        this.gazeG.clear();
        this.gazeDrawn = false;
      }
      return;
    }
    const ox = BOSS_SEAT.x;
    const oy = BOSS_SEAT.y;
    const pts: [number, number, number][] = [[ox, oy, 0.03]];
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const a = gaze - BOSS_FOV / 2 + (BOSS_FOV * i) / steps;
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      let r = Infinity;
      if (dx > 1e-6) r = Math.min(r, (WORLD_W - ox) / dx);
      else if (dx < -1e-6) r = Math.min(r, -ox / dx);
      if (dy > 1e-6) r = Math.min(r, (WORLD_H - oy) / dy);
      else if (dy < -1e-6) r = Math.min(r, -oy / dy);
      pts.push([ox + dx * r, oy + dy * r, 0.03]);
    }
    this.gazeG.clear();
    const seen = this.inBossView(t);
    poly(this.gazeG, 0xff3b3b, pts, seen ? 0.34 : 0.22);
    this.gazeG.lineStyle(3, 0xff0000, seen ? 0.8 : 0.5);
    const o = toScreen(pts[0][0], pts[0][1], pts[0][2]);
    for (const e of [pts[1], pts[pts.length - 1]]) {
      const q = toScreen(e[0], e[1], e[2]);
      this.gazeG.lineBetween(o.x, o.y, q.x, q.y);
    }
    this.gazeDrawn = true;
  }

  /** 老闆被砸到,或抬頭時看到有人丟東西:拿金幣 / 鈔票 / 錢袋丟向那個人 */
  private onBossThrow(ev: BossThrowEvent): void {
    const tool = BOSS_TOOLS[ev.tool];
    this.bossView?.say(ev.reason === "seen" ? "我看到了!" : "敢砸老闆?!", performance.now(), 1800);
    this.pushFeed(`💢 老闆${ev.reason === "seen" ? "看到了," : ""}用${tool.name}丟向 ${ev.targetName}!`);
    if (document.hidden) return;
    sfx.cash();

    const icon = this.add.text(0, 0, tool.icon, { fontSize: "30px", fontFamily: EMOJI_FONT }).setOrigin(0.5).setDepth(UI_DEPTH - 3);
    const from = toScreen(BOSS_SEAT.x, BOSS_SEAT.y, 1.6);
    let last = toScreen(BOSS_SEAT.x, BOSS_SEAT.y, 1.6);
    this.tweens.addCounter({
      from: 0,
      to: 1,
      duration: ev.flight * 1000,
      onUpdate: (tw) => {
        const k = tw.getValue() ?? 0;
        const tv = this.views.get(ev.target);
        if (tv) last = toScreen(tv.wx, tv.wy, 1.6);
        icon.setPosition(from.x + (last.x - from.x) * k, from.y + (last.y - from.y) * k - Math.sin(Math.PI * k) * 90);
        icon.setAngle(k * 720);
      },
      onComplete: () => icon.destroy(),
    });
  }

  private onBossHit(ev: BossHitEvent): void {
    if (document.hidden) return;
    const tool = BOSS_TOOLS[ev.tool];
    const view = this.views.get(ev.target);
    sfx.bonk(ev.tier);
    if (view) {
      view.hitPop();
      const pos = toScreen(view.wx, view.wy, 2.6);
      this.floatText(pos.x, pos.y, `${tool.icon} ${COMIC[ev.tier][Math.floor(Math.random() * 3)]}`, 34, "#ffd43b");
    }
    if (ev.target === this.room.sessionId) {
      const [dur, intensity] = SHAKE[ev.tier];
      this.cameras.main.shake(dur, intensity);
      const banner = this.add
        .text(640, 150, `${tool.icon} 老闆的${tool.name}砸中你了!`, {
          fontSize: "32px",
          fontFamily: `${UI_FONT}, ${EMOJI_FONT}`,
          color: "#fff3bf",
          stroke: "#862e9c",
          strokeThickness: 7,
        })
        .setOrigin(0.5)
        .setDepth(UI_DEPTH + 10);
      this.tweens.add({ targets: banner, y: 110, alpha: 0, delay: 1400, duration: 900, onComplete: () => banner.destroy() });
    }
  }

  private pushFeed(line: string): void {
    this.feed.push(line);
    if (this.feed.length > 5) this.feed.shift();
    this.feedText.setText(this.feed.join("\n"));
  }

  private floatText(x: number, y: number, msg: string, size: number, color: string): void {
    const t = this.add
      .text(x, y, msg, { fontSize: `${size}px`, fontFamily: UI_FONT, fontStyle: "bold", color, stroke: "#000000", strokeThickness: 5 })
      .setOrigin(0.5)
      .setDepth(UI_DEPTH + 5);
    this.tweens.add({ targets: t, y: y - 50, alpha: 0, duration: 900, ease: "Cubic.Out", onComplete: () => t.destroy() });
  }

  // ------------------------------------------------- hidden-tab notification

  /** 分頁縮小/切到別處時被砸中:Phaser 畫面不會更新,改用標題閃爍、音效與系統通知 */
  private alertWhileHidden(ev: HitEvent): void {
    const item = ITEMS[ev.item];
    this.missed.push(`${ev.throwerName} 用${item.name}砸中你`);
    sfx.alert();
    this.startTitleFlash(`💥 被${ev.throwerName}砸中了!`);
    try {
      if ("Notification" in window && Notification.permission === "granted") {
        new Notification("Crumple-Up", { body: `${ev.throwerName} 用${item.name}砸中你!`, tag: "crumple-hit" });
      }
    } catch {
      /* 不支援系統通知的環境(例如非 https)就只用標題與音效 */
    }
  }

  private startTitleFlash(msg: string): void {
    document.title = msg;
    if (this.flashTimer !== null) return;
    let on = false;
    this.flashTimer = window.setInterval(() => {
      on = !on;
      document.title = on ? BASE_TITLE : msg;
    }, 900);
  }

  private stopTitleFlash(): void {
    if (this.flashTimer !== null) window.clearInterval(this.flashTimer);
    this.flashTimer = null;
    document.title = BASE_TITLE;
  }

  private onBackToForeground(): void {
    this.stopTitleFlash();
    if (this.missed.length === 0) return;
    const n = this.missed.length;
    const last = this.missed[n - 1];
    this.missed = [];
    const banner = this.add
      .text(640, 130, `你不在的時候被砸了 ${n} 次\n最後一次:${last}`, {
        fontSize: "28px",
        fontFamily: UI_FONT,
        color: "#fff3bf",
        stroke: "#c92a2a",
        strokeThickness: 6,
        align: "center",
      })
      .setOrigin(0.5)
      .setDepth(UI_DEPTH + 10);
    this.tweens.add({ targets: banner, alpha: 0, delay: 3000, duration: 800, onComplete: () => banner.destroy() });
  }

  // ---------------------------------------------------------------- update

  update(_time: number, delta: number): void {
    const now = performance.now();
    const dt = Math.min(delta / 1000, 0.1);
    const state = this.room.state;
    if (!state) return;

    // 剛連上時 state.time 可能還沒同步(undefined);不能拿來算時差,否則時鐘會永遠是 NaN
    if (Number.isFinite(state.time) && state.time !== this.lastServerTime) {
      this.lastServerTime = state.time;
      const off = state.time - now / 1000;
      this.offset = this.offsetInit ? this.offset + (off - this.offset) * 0.1 : off;
      this.offsetInit = true;
    }
    const t = this.simTime();

    this.sendMove();
    this.sendGuardYaw(now);
    this.syncPlayers(now, dt, t);
    this.updateProjectiles(now);
    this.drawGuardFans(t);
    this.drawAim(t);
    this.drawHud(t);
    this.drawStatusOverlay(t);

    if (isPartyMenuOpen()) {
      if (!this.menuWasOpen) {
        this.menuWasOpen = true;
        this.releaseInputs();
      }
    } else this.menuWasOpen = false;

    if (this.partyMode) {
      this.party?.update(t);
      return;
    }
    this.drawBoss(now, t);
    this.drawFans(t);
    this.drawWindField(t);
    this.drawGustBanner(t);
    this.updateKindText();
    this.checkPartyDoor();

    this.scoreTimer -= dt;
    if (this.scoreTimer <= 0) {
      this.scoreTimer = 0.25;
      this.updateLoginList(t);
    }
  }

  private sendMove(): void {
    const k = this.keys;
    const sx = (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) - (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0);
    const sy = (k.has("KeyS") || k.has("ArrowDown") ? 1 : 0) - (k.has("KeyW") || k.has("ArrowUp") ? 1 : 0);
    // 螢幕方向 -> 世界方向
    const dx = sy + sx;
    const dy = sy - sx;
    const key = `${Math.sign(dx)},${Math.sign(dy)}`;
    if (key === this.lastMove) return;
    this.lastMove = key;
    this.room.send("move", { dx, dy });
  }

  /** 舉板期間,板子朝向跟著滑鼠 */
  private sendGuardYaw(now: number): void {
    const me = this.me();
    if (!this.guardHeld || !me?.blocking) return;
    if (now - this.lastGuardSent.t < 80) return;
    const yaw = this.mouseYaw();
    if (Math.abs(yaw - this.lastGuardSent.yaw) < 0.04) return;
    this.lastGuardSent = { t: now, yaw };
    this.room.send("guard", { on: true, yaw });
  }

  private syncPlayers(now: number, dt: number, t: number): void {
    const players = this.room.state.players;
    const seen = new Set<string>();

    players.forEach((p: any, id: string) => {
      seen.add(id);
      let v = this.views.get(id);
      const look: Look = { color: p.color, skin: p.skin, hair: p.hair, hairColor: p.hairColor, acc: p.acc, outfit: p.outfit, build: p.build };
      const animal = this.partyMode ? p.animal : -1;
      if (v && v.lookKey !== lookKeyOf(look, animal)) {
        // 改了外觀:重建角色,保留目前的畫面位置
        const [ox, oy] = [v.wx, v.wy];
        v.destroy();
        v = new CharacterView(this, p.name, look, id === this.room.sessionId, animal);
        v.wx = ox;
        v.wy = oy;
        this.views.set(id, v);
      }
      if (!v) {
        v = new CharacterView(this, p.name, look, id === this.room.sessionId, animal);
        v.wx = p.x;
        v.wy = p.y;
        this.views.set(id, v);
      }
      const k = Math.min(1, dt * 14);
      const px = v.wx;
      const py = v.wy;
      v.wx += (p.x - v.wx) * k;
      v.wy += (p.y - v.wy) * k;
      const moving = Math.hypot(v.wx - px, v.wy - py) > 0.004;

      const s = toScreen(v.wx, v.wy, 0);
      v.setPosition(s.x, s.y).setDepth(depthOf(v.wx, v.wy));
      v.update(now, {
        moving,
        seated: p.seated,
        stunTier: p.stunTier,
        stunLeft: p.stunEnd - t,
        guard: p.blocking,
        guardYaw: p.guardYaw,
        perfect: p.blocking && t - p.blockStart <= GUARD_PERFECT_WINDOW,
        crouch: p.crouching,
        invul: (p.stunEnd > 0 && t >= p.stunEnd && t < p.stunEnd + INVULN_AFTER_STUN) || (this.partyMode && t < p.invulnEnd),
        connected: p.connected,
        sticky: p.stickyEnd > t,
        coffee: p.coffeeEnd > t,
      });
      if (this.partyMode) {
        v.setTeam(p.team >= 0 ? TEAM_COLORS[p.team] : -1);
        v.setHp(p.dead ? -1 : p.hp / 100);
        // 被擊倒:自己變成半透明的幽靈,其他人看不到
        if (p.dead) v.setAlpha(id === this.room.sessionId ? 0.25 : 0);
      }
    });

    for (const [id, v] of this.views) {
      if (!seen.has(id)) {
        v.destroy();
        this.views.delete(id);
      }
    }
  }

  /** 地面上的格擋扇形(給大家看得出誰在防守、朝哪裡) */
  private drawGuardFans(t: number): void {
    const g = this.guardG;
    g.clear();
    this.room.state.players.forEach((p: any, id: string) => {
      if (!p.blocking || p.stunEnd > t) return;
      const v = this.views.get(id);
      if (!v) return;
      const perfect = t - p.blockStart <= GUARD_PERFECT_WINDOW;
      const color = perfect ? 0xffe066 : id === this.room.sessionId ? 0x74c0fc : 0xffffff;
      const pts = [toScreen(v.wx, v.wy, 0.02)];
      const n = 14;
      for (let i = 0; i <= n; i++) {
        const a = p.guardYaw - GUARD_HALF_ANGLE + (2 * GUARD_HALF_ANGLE * i) / n;
        pts.push(toScreen(v.wx + Math.cos(a) * 1.7, v.wy + Math.sin(a) * 1.7, 0.02));
      }
      g.fillStyle(color, perfect ? 0.4 : 0.22);
      g.fillPoints(pts, true);
      g.lineStyle(2, color, 0.8);
      g.strokePoints(pts, true);
    });
  }

  /** 畫面下方的狀態提示 */
  private statusLine(me: any, t: number, item: ItemDef): string {
    if (!me) return "";
    if (this.partyMode) {
      const st = this.room.state;
      if (me.dead) return `💀 被擊倒了,${Math.max(0, Math.ceil(me.respawnAt - t))} 秒後復活`;
      if (st.phase === "lobby") return "🎉 派對等待中 — 選好隊伍,由房主按「開始」";
      if (st.phase === "ended") return "🏁 比賽結束";
      if (t < st.goAt) return "⏳ 準備…";
    }
    if (me.stunEnd > t) return "😵 暈眩中…";
    if (!this.partyMode && this.room.state.bossPhase === "inspect" && this.inBossView(t)) return "👀 你在老闆的視線裡,現在丟東西會被老闆反擊!";
    if (me.stickyEnd > t) return "📝 便利貼蓋住視線了!狂按任意鍵或點滑鼠撕掉";
    if (me.coffeeEnd > t) return "☕ 被咖啡潑到,手會抖,出手方向不準!";
    if (me.crouching) return "🥾 蹲下中(彈道會飛過頭頂,但不能丟東西或格擋)";
    if (me.blocking) return "🛡 格擋中(放開右鍵/空白鍵收板)";
    if (this.canThrow(me, t)) return `目前:${item.name}(${this.itemIndex + 1}) — 左鍵蓄力丟擲,右鍵/空白鍵格擋`;
    return "走到空位附近按 E 坐下才能丟東西(走動中也能舉板格擋)";
  }

  private drawAim(t: number): void {
    const g = this.aimG;
    g.clear();
    const me = this.me();
    const item = ITEMS[ITEM_IDS[this.itemIndex] as ItemId];
    this.statusText.setText(this.statusLine(me, t, item));

    if (!me || !this.canThrow(me, t) || this.chargeStart === null) return;
    if (this.throwBlocked()) {
      this.chargeStart = null;
      return;
    }

    const power = Math.min(1, (performance.now() - this.chargeStart) / CHARGE_MS);
    // 咖啡潑到:瞄準線與蓄力條晃動(伺服器出手時也會隨機偏移)
    const shaky = me.coffeeEnd > t;
    const nowMs = performance.now();
    const wobble = shaky ? Math.sin(nowMs * 0.013) * 0.14 + Math.sin(nowMs * 0.031) * 0.1 : 0;
    const yaw = this.mouseYaw() + wobble;

    // 短短的虛線(不含風、到第一次彈跳或落地就停)——落點不標示,風會影響結果
    const kind = SEAT_KIND_INFO[SEAT_KINDS[me.seat] ?? "normal"];
    const pts = predictTrajectory(item, me.x, me.y, yaw, Math.max(0.1, power), kind.speedMul, me.seat, 3, 54, this.obstacles);
    pts.forEach((p, i) => {
      const s = toScreen(p.x, p.y, p.z);
      g.fillStyle(0xffffff, 0.35 + 0.4 * (1 - i / pts.length));
      g.fillCircle(s.x, s.y, 3);
    });

    // 蓄力條
    const head = toScreen(me.x, me.y, 2.8);
    if (shaky) {
      head.x += Math.sin(nowMs * 0.05) * 4;
      head.y += Math.cos(nowMs * 0.043) * 3;
    }
    g.fillStyle(0x000000, 0.6);
    g.fillRect(head.x - 30, head.y - 6, 60, 10);
    g.fillStyle(power < 0.5 ? 0x51cf66 : power < 0.85 ? 0xffd43b : 0xff6b6b, 1);
    g.fillRect(head.x - 29, head.y - 5, 58 * power, 8);
  }

  /** 物品列 + 格擋體力條 */
  private drawHud(t: number): void {
    const g = this.hudG;
    g.clear();
    ITEM_IDS.forEach((id, i) => {
      const x = this.slotX(i);
      const sel = i === this.itemIndex;
      g.fillStyle(0x000000, sel ? 0.65 : 0.4);
      g.fillRoundedRect(x - 31, 644, 62, 62, 10);
      const cdLeft = (this.cooldownUntil[id] ?? 0) - performance.now();
      if (cdLeft > 0) {
        const frac = Math.min(1, cdLeft / (Math.max(ITEMS[id].cooldown, 0.2) * 1000));
        g.fillStyle(0xc92a2a, 0.55);
        g.fillRoundedRect(x - 31, 644 + 62 * (1 - frac), 62, 62 * frac, 8);
      }
      g.lineStyle(sel ? 4 : 2, sel ? 0xffd43b : 0xffffff, sel ? 1 : 0.35);
      g.strokeRoundedRect(x - 31, 644, 62, 62, 10);
      this.slotIcons[i].setAlpha(sel ? 1 : 0.6).setScale(sel ? 0.9 : 0.75);
    });

    const me = this.me();
    if (!me) return;
    const w = 220;
    const x0 = 640 - w / 2;
    const y0 = 624;
    const s = Math.max(0, Math.min(1, me.stamina));
    g.fillStyle(0x000000, 0.55);
    g.fillRoundedRect(x0 - 2, y0 - 2, w + 4, 12, 5);
    g.fillStyle(me.blocking ? 0x74c0fc : s < 0.2 ? 0xff6b6b : 0x51cf66, 1);
    g.fillRoundedRect(x0, y0, w * s, 8, 4);
    // 衝刺耐久度(满的時候不顯示)
    const r = Math.max(0, Math.min(1, me.run));
    if (r < 0.999 || me.sprinting) {
      g.fillStyle(0x000000, 0.55);
      g.fillRoundedRect(x0 - 2, y0 + 10, w + 4, 10, 5);
      g.fillStyle(me.sprinting ? 0xffa94d : r < 0.2 ? 0xff6b6b : 0xffd43b, 1);
      g.fillRoundedRect(x0, y0 + 12, w * r, 6, 3);
    }
    void t;
  }

  /** 突發陣風的預告與倒數 */
  private drawGustBanner(t: number): void {
    const b = burstAt(t);
    if (b.phase === "none") {
      if (this.gustText.text !== "") this.gustText.setText("");
      return;
    }
    // 世界角度 -> 螢幕方向箭頭
    const sx = Math.cos(b.angle) - Math.sin(b.angle);
    const sy = (Math.cos(b.angle) + Math.sin(b.angle)) * 0.5;
    const arrows = ["→", "↘", "↓", "↙", "←", "↖", "↑", "↗"];
    const idx = ((Math.round(Math.atan2(sy, sx) / (Math.PI / 4)) % 8) + 8) % 8;
    const arrow = arrows[idx];
    if (b.phase === "warn") {
      this.gustText.setText(`⚠ 陣風來襲 ${arrow}  ${b.timeLeft.toFixed(1)}`).setColor("#fff3bf").setStroke("#e8590c", 6);
    } else {
      this.gustText.setText(`💨 陣風中 ${arrow}  ${b.timeLeft.toFixed(1)}`).setColor("#ffffff").setStroke("#1c7ed6", 6);
    }
  }

  /** 這個玩家坐的位子類型提示 */
  private updateKindText(): void {
    const me = this.me();
    let msg = "";
    let color = "#ffffff";
    if (me?.seated) {
      const info = SEAT_KIND_INFO[SEAT_KINDS[me.seat] ?? "normal"];
      if (info.desc) {
        msg = `${info.name}:${info.desc}`;
        color = "#" + info.color.toString(16).padStart(6, "0");
      }
    }
    if (msg === this.kindShown) return;
    this.kindShown = msg;
    this.kindText.setText(msg).setColor(color);
  }

  /** 被咖啡潑到、被便利貼蓋住視野的畫面效果(只有自己看得到) */
  private drawStatusOverlay(t: number): void {
    const g = this.overlayG;
    g.clear();
    const me = this.me();
    if (!me) return;

    const coffeeLeft = me.coffeeEnd - t;
    if (coffeeLeft > 0) {
      const a = Math.min(1, coffeeLeft / 1.2) * 0.72;
      g.fillStyle(0x5c3b22, a);
      for (const [x, y, r] of COFFEE_BLOBS) {
        g.fillEllipse(x, y, r * 2, r * 1.5);
        g.fillCircle(x + r * 0.5, y + r * 0.9, r * 0.35);
        // 往下流的水痕
        g.fillRect(x - 4, y, 8, r * 1.1 + ((x * 7) % 40));
      }
    }

    // 便利貼:依剩餘時間決定還有幾張,撕掉(或時間到)時一張一張飛走
    const stickyLeft = me.stickyEnd - t;
    const per = STICKY_DURATION / STICKY_NOTES.length;
    const n = stickyLeft > 0 ? Math.min(STICKY_NOTES.length, Math.ceil(stickyLeft / per)) : 0;
    if (n < this.noteCount) {
      for (let i = n; i < this.noteCount; i++) this.tearNote(i);
      if (!document.hidden) sfx.peel();
    }
    this.noteCount = n;
    for (let i = 0; i < n; i++) {
      const [x, y, size, rot, c] = STICKY_NOTES[i];
      drawNote(g, x, y, size, rot, c, 0.97);
    }
  }

  /** 一張便利貼被撕掉的飛走動畫 */
  private tearNote(i: number): void {
    const [x, y, size, rot, c] = STICKY_NOTES[i];
    const g = this.add.graphics().setPosition(x, y).setDepth(UI_DEPTH - 1);
    drawNote(g, 0, 0, size, rot, c, 1);
    this.tweens.add({
      targets: g,
      x: x + (x < 640 ? -1 : 1) * 260,
      y: y - 180,
      angle: (x < 640 ? -1 : 1) * 60,
      alpha: 0,
      duration: 420,
      ease: "Cubic.Out",
      onComplete: () => g.destroy(),
    });
  }

  /** 大廳右上角:登入時間表(不比輸贏,只記錄誰什麼時候來、待了多久) */
  private updateLoginList(t: number): void {
    const rows: { name: string; loginAt: number; session: number; total: number; me: boolean; online: boolean }[] = [];
    let seated = 0;
    this.room.state.players.forEach((p: any, id: string) => {
      const session = t - p.joinTime;
      rows.push({ name: p.name, loginAt: p.loginAt, session, total: p.totalBefore + session, me: id === this.room.sessionId, online: p.connected });
      if (p.seated && p.connected) seated++;
    });
    ambient.setBusy(seated);
    rows.sort((a, b) => a.loginAt - b.loginAt);
    const lines = ["🕒 登入時間(登入 / 本次 / 累計)"];
    rows.slice(0, 12).forEach((r) => lines.push(`${r.me ? "★" : ""}${r.name}${r.online ? "" : "(斷線)"}  ${fmtClock(r.loginAt)}  ${fmtDur(r.session)} / ${fmtDur(r.total)}`));
    if (rows.length > 12) lines.push(`…還有 ${rows.length - 12} 人`);
    this.scoreText.setText(lines.join("\n"));
  }
}
