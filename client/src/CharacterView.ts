import Phaser from "phaser";
import type { Look, StunTier } from "@crumple/shared";
import { TH, TW, Z_PX } from "./iso";

export const OUTFIT_COLORS = [0xff6b6b, 0x4dabf7, 0x51cf66, 0xffd43b, 0xcc5de8, 0xff922b, 0x20c997, 0xf06595, 0x748ffc, 0xa9e34b];
const SKINS = [0xffe0bd, 0xf5c9a0, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a21];
const HAIR_COLORS = [0x2b1d12, 0x111111, 0x8a5a2b, 0xf2d16b, 0xc2410c, 0xadb5bd, 0x7048e8];
/** build: 寬(sx)、高(sy) */
const BUILDS: [number, number][] = [
  [1, 1],
  [1.28, 0.95],
  [0.85, 1.18],
  [0.9, 0.8],
];

const EMOJI_FONT = "Segoe UI Emoji, Apple Color Emoji, Noto Color Emoji, sans-serif";

type FaceMode = "normal" | "blink" | "spiral" | "x";

export interface ViewState {
  moving: boolean;
  seated: boolean;
  stunTier: StunTier | "";
  stunLeft: number;
  guard: boolean;
  guardYaw: number;
  /** 完美彈回判定窗口中 */
  perfect: boolean;
  crouch: boolean;
  /** 暈眩剛結束的無敵時間 */
  invul: boolean;
  connected: boolean;
  sticky: boolean;
  coffee: boolean;
}

function shade(c: number, f: number): number {
  const r = Math.min(255, Math.round(((c >> 16) & 255) * f));
  const g = Math.min(255, Math.round(((c >> 8) & 255) * f));
  const b = Math.min(255, Math.round((c & 255) * f));
  return (r << 16) | (g << 8) | b;
}

/** 圓胖搞笑角色。原點在腳底,以 squash & stretch 表現各種暈眩。 */
export class CharacterView extends Phaser.GameObjects.Container {
  wx = 0;
  wy = 0;

  private rig: Phaser.GameObjects.Container;
  private face: Phaser.GameObjects.Graphics;
  private eyewear: boolean;
  private accG: Phaser.GameObjects.Graphics;
  private stars: Phaser.GameObjects.Text[] = [];
  private mode: FaceMode | "" = "";
  private pop = { v: 0 };
  private kick = { v: 0 };
  private bsx: number;
  private bsy: number;
  private shield: Phaser.GameObjects.Container;
  private glow: Phaser.GameObjects.Graphics;
  private shieldFront: boolean | null = null;
  private nameText: Phaser.GameObjects.Text;
  private stickyG: Phaser.GameObjects.Graphics;
  private coffeeG: Phaser.GameObjects.Graphics;
  private hand: Phaser.GameObjects.Container;
  private handItem: Phaser.GameObjects.Image;
  private swing = { v: 1 };
  private swingDir = { x: 1, y: 0 };

  constructor(scene: Phaser.Scene, name: string, look: Look, isMe: boolean) {
    super(scene, 0, 0);
    [this.bsx, this.bsy] = BUILDS[look.build % BUILDS.length];
    const color = OUTFIT_COLORS[look.color % OUTFIT_COLORS.length];
    const skin = SKINS[look.skin % SKINS.length];
    const hc = HAIR_COLORS[look.hairColor % HAIR_COLORS.length];

    const shadow = scene.add.graphics();
    shadow.fillStyle(0x000000, 0.28);
    shadow.fillEllipse(0, 0, 42 * this.bsx, 16);

    const hairBack = scene.add.graphics();
    this.drawHairBack(hairBack, look.hair, hc);

    const body = scene.add.graphics();
    this.drawBody(body, look.outfit, color);

    const head = scene.add.graphics();
    head.fillStyle(skin, 1);
    head.fillCircle(0, -48, 18);
    head.fillStyle(shade(skin, 0.93), 1); // 耳朵
    head.fillCircle(-18, -47, 4);
    head.fillCircle(18, -47, 4);
    head.fillStyle(0xff8787, 0.35); // 腮紅
    head.fillCircle(-12, -42, 4);
    head.fillCircle(12, -42, 4);

    const hairFront = scene.add.graphics();
    this.drawHairFront(hairFront, look.hair, hc);

    this.face = scene.add.graphics();

    this.accG = scene.add.graphics();
    this.drawAccessory(this.accG, look.acc);
    this.eyewear = look.acc === 1 || look.acc === 2;

    this.rig = scene.add.container(0, 0, [hairBack, body, head, hairFront, this.face, this.accG]);

    // 被咖啡潭到的污漬、貼在頭上的便利貼
    this.coffeeG = scene.add.graphics().setVisible(false);
    this.coffeeG.fillStyle(0x6f4e37, 0.8);
    this.coffeeG.fillEllipse(-6, -26, 12, 9);
    this.coffeeG.fillEllipse(7, -18, 9, 12);
    this.coffeeG.fillCircle(-9, -12, 3);
    this.coffeeG.fillCircle(11, -30, 2.5);
    this.coffeeG.fillStyle(0x6f4e37, 0.8);
    this.coffeeG.fillRect(-4, -14, 2, 10);
    this.stickyG = scene.add.graphics().setVisible(false);
    this.stickyG.fillStyle(0xffe066, 1);
    this.stickyG.fillRect(-9, -58, 18, 16);
    this.stickyG.fillStyle(0xf2b705, 1);
    this.stickyG.fillRect(-9, -46, 18, 4);
    this.stickyG.lineStyle(1.5, 0xe67700, 0.8);
    this.stickyG.lineBetween(-6, -54, 6, -54);
    this.stickyG.lineBetween(-6, -50, 3, -50);
    this.rig.add([this.coffeeG, this.stickyG]);

    // 丟東西的手:拿著物品往後引、再往前丟出
    const handG = scene.add.graphics();
    handG.fillStyle(skin, 1);
    handG.fillCircle(0, 0, 6);
    handG.lineStyle(1.5, shade(skin, 0.6), 1);
    handG.strokeCircle(0, 0, 6);
    this.handItem = scene.add.image(0, -9, "__DEFAULT").setDisplaySize(24, 24);
    this.hand = scene.add.container(0, -30, [this.handItem, handG]).setVisible(false);
    this.rig.add(this.hand);

    const nameText = scene.add
      .text(0, -98 * this.bsy - 6, (isMe ? "▼ " : "") + name, {
        fontSize: "14px",
        fontFamily: "Microsoft JhengHei, sans-serif",
        color: isMe ? "#ffe066" : "#ffffff",
        stroke: "#000000",
        strokeThickness: 4,
      })
      .setOrigin(0.5, 1);
    this.nameText = nameText;

    for (let i = 0; i < 4; i++) {
      this.stars.push(scene.add.text(0, 0, "⭐", { fontSize: "14px", fontFamily: EMOJI_FONT }).setOrigin(0.5).setVisible(false));
    }

    // 格擋用的資料夾板
    const board = scene.add.graphics();
    board.fillStyle(0x8d5a2b, 1);
    board.fillRoundedRect(-15, -19, 30, 38, 4);
    board.fillStyle(0xffffff, 1);
    board.fillRect(-11, -13, 22, 29);
    board.fillStyle(0x868e96, 1);
    board.fillRoundedRect(-7, -22, 14, 8, 2);
    board.lineStyle(1.5, 0x74c0fc, 1);
    for (let i = 0; i < 4; i++) board.lineBetween(-8, -7 + i * 6, 8, -7 + i * 6);
    this.glow = scene.add.graphics();
    this.glow.lineStyle(4, 0xffe066, 1);
    this.glow.strokeRoundedRect(-18, -22, 36, 44, 7);
    this.shield = scene.add.container(0, 0, [board, this.glow]).setVisible(false);

    this.add([shadow, this.rig, this.shield, ...this.stars, nameText]);
    scene.add.existing(this);
    this.setFace("normal");
  }

  // ---------------------------------------------------------------- drawing

  private drawBody(g: Phaser.GameObjects.Graphics, outfit: number, color: number): void {
    g.fillStyle(0x343a40, 1); // 鞋
    g.fillEllipse(-8, -1, 13, 6);
    g.fillEllipse(8, -1, 13, 6);
    g.fillStyle(color, 1);
    g.fillRoundedRect(-16, -36, 32, 36, 12);
    const dark = shade(color, 0.72);
    switch (outfit % 4) {
      case 0: // 襯衫領帶
        g.fillStyle(0xffffff, 0.92);
        g.fillTriangle(-7, -36, 7, -36, 0, -23);
        g.fillStyle(0xe03131, 1);
        g.fillTriangle(-2.5, -34, 2.5, -34, 0, -17);
        g.fillTriangle(-3, -24, 3, -24, 0, -12);
        break;
      case 1: // 連帽衫
        g.fillStyle(dark, 1);
        g.fillEllipse(0, -35, 28, 9);
        g.fillRoundedRect(-10, -14, 20, 9, 3);
        g.lineStyle(2, 0xffffff, 0.9);
        g.lineBetween(-4, -33, -4, -22);
        g.lineBetween(4, -33, 4, -22);
        break;
      case 2: // 條紋
        g.fillStyle(dark, 0.75);
        for (let i = 0; i < 4; i++) g.fillRect(-15, -30 + i * 8, 30, 3.5);
        break;
      default: // 識別證掛繩
        g.fillStyle(0xffffff, 0.9);
        g.fillTriangle(-6, -36, 6, -36, 0, -28);
        g.lineStyle(2, 0x1c7ed6, 1);
        g.lineBetween(-6, -35, 0, -17);
        g.lineBetween(6, -35, 0, -17);
        g.fillStyle(0xffffff, 1);
        g.fillRoundedRect(-6, -18, 12, 14, 2);
        g.fillStyle(0x1c7ed6, 1);
        g.fillRect(-4, -16, 8, 3);
        g.fillStyle(0xadb5bd, 1);
        g.fillRect(-4, -10, 8, 1.5);
        g.fillRect(-4, -7, 6, 1.5);
        break;
    }
  }

  private drawHairBack(g: Phaser.GameObjects.Graphics, hair: number, hc: number): void {
    g.fillStyle(hc, 1);
    switch (hair % 7) {
      case 2: // 爆炸頭
        g.fillCircle(0, -56, 27);
        break;
      case 3: // 長髮
        g.fillRoundedRect(-21, -66, 42, 54, 16);
        break;
      case 6: // 雙馬尾
        g.fillCircle(-23, -44, 8);
        g.fillCircle(23, -44, 8);
        g.fillStyle(0xff6b6b, 1);
        g.fillCircle(-20, -52, 3);
        g.fillCircle(20, -52, 3);
        break;
    }
  }

  private drawHairFront(g: Phaser.GameObjects.Graphics, hair: number, hc: number): void {
    g.fillStyle(hc, 1);
    switch (hair % 7) {
      case 0: // 禿頭 + 呆毛
        g.fillTriangle(-9, -62, -3, -80, 2, -63);
        g.fillTriangle(0, -64, 6, -82, 11, -62);
        break;
      case 1: // 短髮
        g.fillEllipse(0, -61, 37, 15);
        break;
      case 2: // 爆炸頭
        g.fillEllipse(0, -63, 34, 11);
        break;
      case 3: // 長髮瀏海
        g.fillEllipse(0, -61, 38, 15);
        g.fillTriangle(-4, -56, 8, -56, 3, -48);
        break;
      case 4: // 包子頭
        g.fillEllipse(0, -61, 37, 15);
        g.fillCircle(0, -75, 9);
        break;
      case 5: // 龐克雞冠頭
        g.fillTriangle(-5, -64, 0, -88, 5, -64);
        g.fillTriangle(-12, -62, -8, -80, -2, -65);
        g.fillTriangle(2, -65, 8, -80, 12, -62);
        break;
      case 6: // 雙馬尾瀏海
        g.fillEllipse(0, -61, 37, 15);
        break;
    }
  }

  private drawAccessory(g: Phaser.GameObjects.Graphics, acc: number): void {
    const ey = -50;
    switch (acc % 6) {
      case 1: // 圓框眼鏡
        g.fillStyle(0xffffff, 0.25);
        g.fillCircle(-7, ey, 7.5);
        g.fillCircle(7, ey, 7.5);
        g.lineStyle(2, 0x343a40, 1);
        g.strokeCircle(-7, ey, 7.5);
        g.strokeCircle(7, ey, 7.5);
        g.lineBetween(-0.5, ey, 0.5, ey);
        g.lineBetween(-14.5, ey, -18, ey - 2);
        g.lineBetween(14.5, ey, 18, ey - 2);
        break;
      case 2: // 墨鏡
        g.fillStyle(0x111111, 1);
        g.fillRoundedRect(-15, ey - 5, 13, 10, 3);
        g.fillRoundedRect(2, ey - 5, 13, 10, 3);
        g.fillRect(-2, ey - 3, 4, 2);
        g.fillStyle(0xffffff, 0.35);
        g.fillRect(-12, ey - 3, 4, 2);
        g.fillRect(5, ey - 3, 4, 2);
        break;
      case 3: // 頭帶
        g.fillStyle(0xe03131, 1);
        g.fillRect(-15, -62, 30, 5);
        g.fillTriangle(15, -62, 24, -66, 22, -58);
        g.fillTriangle(15, -57, 24, -58, 21, -50);
        break;
      case 4: // 派對帽
        g.fillStyle(0xf06595, 1);
        g.fillTriangle(-11, -63, 11, -63, 0, -92);
        g.fillStyle(0xffd43b, 1);
        g.fillRect(-9, -68, 18, 3);
        g.fillCircle(0, -92, 4);
        break;
      case 5: // 耳機
        g.lineStyle(4, 0x343a40, 1);
        g.beginPath();
        g.arc(0, -48, 20, Math.PI, Math.PI * 2);
        g.strokePath();
        g.fillStyle(0xff922b, 1);
        g.fillRoundedRect(-25, -55, 8, 15, 3);
        g.fillRoundedRect(17, -55, 8, 15, 3);
        break;
    }
  }

  // ----------------------------------------------------------------- effects

  /** 被擊中的瞬間擠壓彈跳 */
  hitPop(): void {
    this.pop.v = 1;
    this.scene.tweens.add({ targets: this.pop, v: 0, duration: 450, ease: "Elastic.Out" });
  }

  /** 擋下的瞬間板子震一下 */
  guardKick(): void {
    this.kick.v = 1;
    this.scene.tweens.add({ targets: this.kick, v: 0, duration: 300, ease: "Back.Out" });
  }

  /** 丟出的動作:yaw 是世界方位角,texKey 是手上拿的物品貼圖 */
  throwAnim(yaw: number, texKey: string): void {
    const sx = Math.cos(yaw) - Math.sin(yaw);
    const sy = (Math.cos(yaw) + Math.sin(yaw)) * 0.5;
    const len = Math.hypot(sx, sy) || 1;
    this.swingDir = { x: sx / len, y: sy / len };
    this.handItem.setTexture(texKey).setDisplaySize(24, 24);
    this.scene.tweens.killTweensOf(this.swing);
    this.swing.v = 0;
    this.scene.tweens.add({ targets: this.swing, v: 1, duration: 460, ease: "Linear" });
  }

  /** 回傳 [身體水平偏移, 傾斜角度] 並更新手的位置 */
  private updateSwing(): [number, number] {
    const p = this.swing.v;
    if (p >= 1) {
      this.hand.setVisible(false);
      return [0, 0];
    }
    const d = this.swingDir;
    const WIND = 0.3;
    let reach: number;
    let held = true;
    if (p < WIND) {
      reach = -8 * (p / WIND); // 往後引
    } else {
      const q = (p - WIND) / (1 - WIND);
      const out = 1 - Math.pow(1 - Math.min(1, q * 2.2), 3);
      reach = -8 + 38 * out;
      held = q < 0.12; // 前送的前段才拿著物品,之後就放手了
      if (q > 0.7) reach *= 1 - (q - 0.7) / 0.3;
    }
    this.hand.setVisible(true).setPosition(d.x * reach, -30 + d.y * reach * 0.8 - 6 * Math.sin(p * Math.PI));
    this.handItem.setVisible(held);
    const lean = Math.sin(p * Math.PI);
    return [d.x * 6 * lean, d.x * 14 * lean];
  }

  update(now: number, s: ViewState): void {
    let mode: FaceMode = "normal";
    let sx = 1;
    let sy = 1;
    let ang = 0;
    let ry = s.seated ? 8 : 0;
    let starCount = 0;

    if (s.stunLeft > 0) {
      switch (s.stunTier) {
        case "light":
          mode = "blink";
          ang = Math.sin(now * 0.03) * 6;
          starCount = 2;
          break;
        case "medium":
          mode = "spiral";
          ang = Math.sin(now * 0.012) * 14;
          starCount = 3;
          break;
        default:
          mode = "x";
          sx = 1.3;
          sy = 0.62;
          ang = Math.sin(now * 0.01) * 3;
          starCount = 4;
          break;
      }
    } else if (s.moving) {
      const w = Math.sin(now * 0.014);
      ry = -Math.abs(w) * 5;
      ang = w * 4;
    } else {
      sy = 1 + Math.sin(now * 0.004) * 0.015;
    }

    this.setFace(mode);
    const [leanX, leanAng] = this.updateSwing();
    if (s.crouch) sy *= 0.72;
    this.coffeeG.setVisible(s.coffee);
    this.stickyG.setVisible(s.sticky);
    this.nameText.y = -98 * this.bsy * (s.crouch ? 0.75 : 1) - 6 + ry;
    this.setAlpha(!s.connected ? 0.4 : s.invul ? (Math.sin(now * 0.04) > 0 ? 0.35 : 1) : 1);
    this.accG.setVisible(!(this.eyewear && (mode === "spiral" || mode === "x")));
    this.rig.setScale(this.bsx * sx * (1 + 0.4 * this.pop.v), this.bsy * sy * (1 - 0.4 * this.pop.v));
    this.rig.setAngle(ang + leanAng);
    this.rig.x = leanX;
    this.rig.y = ry;

    for (let i = 0; i < this.stars.length; i++) {
      const star = this.stars[i];
      if (i >= starCount) {
        star.setVisible(false);
        continue;
      }
      const a = now * 0.006 + (i * Math.PI * 2) / starCount;
      star.setVisible(true).setPosition(Math.cos(a) * 24, -78 * this.bsy * sy + ry + Math.sin(a) * 6);
    }

    this.updateShield(s, ry);
  }

  private updateShield(s: ViewState, ry: number): void {
    if (!s.guard || s.stunLeft > 0) {
      this.shield.setVisible(false);
      this.shieldFront = null;
      return;
    }
    const c = Math.cos(s.guardYaw);
    const sn = Math.sin(s.guardYaw);
    const reach = 0.7 - 0.12 * this.kick.v;
    const px = ((c - sn) * TW) / 2 * reach;
    const py = ((c + sn) * TH) / 2 * reach - 0.95 * Z_PX * this.bsy + ry;
    const face = Math.abs(c + sn) / Math.SQRT2; // 板面朝向鏡頭的程度
    this.shield.setVisible(true);
    this.shield.setPosition(px, py);
    this.shield.setScale((0.3 + 0.7 * face) * (1 + 0.15 * this.kick.v), 1 + 0.15 * this.kick.v);
    this.glow.setVisible(s.perfect);

    const front = c + sn >= 0; // 朝向螢幕下方 = 在身體前面
    if (front !== this.shieldFront) {
      this.shieldFront = front;
      if (front) this.bringToTop(this.shield);
      else this.moveTo(this.shield, 1);
      // 星星與名字需維持最上層
      for (const st of this.stars) this.bringToTop(st);
    }
  }

  private setFace(mode: FaceMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    const g = this.face;
    g.clear();
    const ey = -50;

    const spiral = (cx: number) => {
      g.lineStyle(1.5, 0x222222, 1);
      g.beginPath();
      for (let i = 0; i <= 24; i++) {
        const a = i * 0.55;
        const r = 0.24 * i;
        const px = cx + Math.cos(a) * r;
        const py = ey + Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.strokePath();
    };

    switch (mode) {
      case "normal":
        g.fillStyle(0xffffff, 1);
        g.fillCircle(-7, ey, 5.5);
        g.fillCircle(7, ey, 5.5);
        g.fillStyle(0x222222, 1);
        g.fillCircle(-7, ey + 1, 2.4);
        g.fillCircle(7, ey + 1, 2.4);
        g.lineStyle(2, 0x7a2e2e, 1);
        g.beginPath();
        g.arc(0, ey + 7, 6, 0.15, Math.PI - 0.15);
        g.strokePath();
        break;
      case "blink":
        g.lineStyle(2.5, 0x222222, 1);
        g.lineBetween(-11, ey, -3, ey);
        g.lineBetween(3, ey, 11, ey);
        g.fillStyle(0x7a2e2e, 1);
        g.fillEllipse(0, ey + 11, 7, 6);
        break;
      case "spiral":
        g.fillStyle(0xffffff, 1);
        g.fillCircle(-7, ey, 6.5);
        g.fillCircle(7, ey, 6.5);
        spiral(-7);
        spiral(7);
        g.lineStyle(2, 0x7a2e2e, 1);
        g.beginPath();
        g.moveTo(-6, ey + 11);
        g.lineTo(-2, ey + 9);
        g.lineTo(2, ey + 12);
        g.lineTo(6, ey + 10);
        g.strokePath();
        break;
      case "x":
        g.lineStyle(2.5, 0x222222, 1);
        for (const cx of [-7, 7]) {
          g.lineBetween(cx - 4, ey - 4, cx + 4, ey + 4);
          g.lineBetween(cx - 4, ey + 4, cx + 4, ey - 4);
        }
        g.fillStyle(0x5a1f1f, 1);
        g.fillEllipse(0, ey + 11, 11, 9);
        g.fillStyle(0xff8fa3, 1);
        g.fillEllipse(0, ey + 14, 6, 5);
        break;
    }
  }
}
