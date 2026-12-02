let ctx: AudioContext | null = null;

/** 需在使用者互動(點擊)後呼叫 */
export function initAudio(): void {
  try {
    ctx ??= new AudioContext();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0): void {
  if (!ctx) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  throw: (vol = 1) => tone(500, 0.18, "triangle", 0.12 * vol, 160),
  peel: () => tone(1500, 0.07, "square", 0.07, 500),
  /** 被砸中:越重越低沉 */
  bonk: (tier: "light" | "medium" | "heavy") => {
    const f = tier === "light" ? 320 : tier === "medium" ? 220 : 140;
    tone(f, 0.25, "square", 0.18, f / 3);
    if (tier === "heavy") tone(90, 0.45, "sawtooth", 0.15, 40, 0.05);
  },
  block: () => tone(700, 0.1, "square", 0.14, 400),
  bounce: () => tone(260, 0.09, "triangle", 0.12, 140),
  explode: () => {
    tone(180, 0.35, "sawtooth", 0.2, 40);
    tone(900, 0.2, "square", 0.1, 200, 0.02);
  },
  perfect: () => {
    tone(880, 0.12, "triangle", 0.18, 1320);
    tone(1320, 0.2, "triangle", 0.18, 1760, 0.08);
  },
  /** 分頁在背景時被砸中的提示音 */
  alert: () => {
    tone(880, 0.15, "square", 0.2);
    tone(660, 0.15, "square", 0.2, undefined, 0.18);
    tone(880, 0.25, "square", 0.2, undefined, 0.36);
  },
};
