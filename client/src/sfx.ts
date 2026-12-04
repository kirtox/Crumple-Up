let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let ambientWanted = false;
let ambientRunning = false;
/** 目前坐著的人數:越多人,鍵盤聲越密 */
let busy = 0;

/** 需在使用者互動(點擊)後呼叫 */
export function initAudio(): void {
  try {
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 1;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    if (ambientWanted) startAmbient();
  } catch {
    ctx = null;
    master = null;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  if (master) master.gain.value = m ? 0 : 1;
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0): void {
  if (!ctx || !master) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

// ---------------------------------------------------------------- ambient

let noiseBuf: AudioBuffer | null = null;
function whiteNoise(): AudioBuffer {
  if (!ctx) throw new Error("no audio");
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

/** 空調的低頻嗡嗡聲:褐噪音循環播放 */
function startHum(): void {
  if (!ctx || !master) return;
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    d[i] = last * 3.5;
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 260;
  const g = ctx.createGain();
  g.gain.value = 0.07;
  src.connect(lp).connect(g).connect(master);
  src.start();
}

function click(vol: number): void {
  if (!ctx || !master) return;
  const src = ctx.createBufferSource();
  src.buffer = whiteNoise();
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 1800 + Math.random() * 2400;
  bp.Q.value = 2;
  const g = ctx.createGain();
  const t0 = ctx.currentTime;
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.03);
  src.connect(bp).connect(g).connect(master);
  src.start(t0, Math.random() * 0.5);
  src.stop(t0 + 0.04);
}

function keyboardLoop(): void {
  if (!ctx) return;
  if (!document.hidden && !muted && busy > 0) {
    // 偶爾連打一小串
    const burst = Math.random() < 0.35 ? 3 + Math.floor(Math.random() * 5) : 1;
    for (let i = 0; i < burst; i++) setTimeout(() => click(0.035 + Math.random() * 0.02), i * (60 + Math.random() * 60));
  }
  setTimeout(keyboardLoop, (500 + Math.random() * 1100) / (1 + busy * 0.35));
}

function copier(): void {
  tone(130, 1.3, "sawtooth", 0.025, 210);
  for (let i = 0; i < 4; i++) tone(95, 0.12, "sawtooth", 0.05, 60, 0.2 + i * 0.32);
  tone(1000, 0.1, "sine", 0.04, undefined, 1.6);
}

function copierLoop(): void {
  if (!ctx) return;
  setTimeout(() => {
    if (!document.hidden && !muted) copier();
    copierLoop();
  }, 25000 + Math.random() * 25000);
}

function startAmbient(): void {
  if (ambientRunning || !ctx) return;
  ambientRunning = true;
  startHum();
  keyboardLoop();
  copierLoop();
}

/** 辦公室環境音:空調聲、鍵盤聲、偶爾的影印機。進入遊戲時呼叫一次 */
export const ambient = {
  start(): void {
    ambientWanted = true;
    startAmbient();
  },
  setBusy(n: number): void {
    busy = n;
  },
};

// -------------------------------------------------------------------- sfx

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
  /** 快捷訊息的泡泡聲 */
  pop: () => tone(650, 0.09, "sine", 0.1, 1000),
  /** 老闆登場:低沉的兩聲 */
  boss: () => {
    tone(330, 0.22, "square", 0.16);
    tone(247, 0.4, "square", 0.16, undefined, 0.26);
  },
  /** 老闆走了 */
  bossLeave: () => tone(500, 0.25, "triangle", 0.1, 800),
  /** 開門 */
  door: () => {
    tone(160, 0.18, "square", 0.1, 90);
    tone(220, 0.12, "triangle", 0.08, 330, 0.16);
  },
  /** 老闆丟出錢 */
  cash: () => {
    tone(1200, 0.08, "triangle", 0.14, 1800);
    tone(1800, 0.16, "triangle", 0.14, 2400, 0.08);
  },
  /** 分頁在背景時被砸中的提示音 */
  alert: () => {
    tone(880, 0.15, "square", 0.2);
    tone(660, 0.15, "square", 0.2, undefined, 0.18);
    tone(880, 0.25, "square", 0.2, undefined, 0.36);
  },
};
