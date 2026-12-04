import type { Room } from "colyseus.js";
import {
  ANIMALS,
  ARENAS,
  DM_UNLIMITED_KILL_TARGET,
  PARTY_MAX_HP,
  PARTY_MODE_INFO,
  TEAM_COLORS,
  TEAM_NAMES,
  TERRITORY_TARGET,
  durationLabel,
  type PartyMode,
} from "@crumple/shared";

const hex = (c: number): string => `#${c.toString(16).padStart(6, "0")}`;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const mmss = (sec: number): string => {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

interface TeamBox {
  box: HTMLDivElement;
  score: HTMLSpanElement;
  fill: HTMLDivElement;
  track: HTMLDivElement;
}

/** 派對模式的 HTML 疊層:比分、計時、倒數/復活橫幅、等待室面板、結算畫面 */
export class PartyLayer {
  private root = el("div");
  private teams: TeamBox[] = [];
  private modeLine = el("div", "pt-mode");
  private timer = el("div", "pt-timer");
  private meLine = el("div", "pt-me");
  private banner = el("div", "pt-banner");
  private panel = el("div", "pt-panel");
  private result = el("div", "pt-result");
  private closeLine: HTMLElement | null = null;
  private panelSig = "";
  private resultSig = "";
  private lastPhase = "";
  private cache = new Map<HTMLElement, string>();

  constructor(
    private room: Room<any>,
    private say: (msg: string) => void,
    private onLeave: () => void,
  ) {
    this.root.id = "party-hud";
    const bar = el("div", "pt-bar");
    const mid = el("div", "pt-midbox");
    mid.append(this.modeLine, this.timer, this.meLine);
    for (let team = 0; team < 2; team++) {
      const box = el("div", "pt-team");
      box.style.borderColor = hex(TEAM_COLORS[team]);
      const name = el("span", "pt-team-name", TEAM_NAMES[team]);
      name.style.color = hex(TEAM_COLORS[team]);
      const score = el("span", "pt-score", "0");
      const track = el("div", "pt-track");
      const fill = el("div", "pt-fill");
      fill.style.background = hex(TEAM_COLORS[team]);
      track.appendChild(fill);
      const top = el("div", "pt-team-top");
      top.append(name, score);
      box.append(top, track);
      this.teams.push({ box, score, fill, track });
    }
    bar.append(this.teams[0].box, mid, this.teams[1].box);
    const leave = el("button", "pt-leave", "離開派對");
    leave.type = "button";
    leave.addEventListener("click", () => this.onLeave());
    this.root.append(bar, this.banner, this.panel, this.result, leave);
    document.body.appendChild(this.root);
  }

  destroy(): void {
    this.root.remove();
  }

  private setText(e: HTMLElement, text: string): void {
    if (this.cache.get(e) === text) return;
    this.cache.set(e, text);
    e.textContent = text;
  }

  update(t: number): void {
    const st = this.room.state;
    if (!st || !st.phase) return;
    const me = st.players.get(this.room.sessionId);
    const phase: string = st.phase;
    const mode = st.mode as PartyMode;
    const terr = mode === "territory";

    if (phase !== this.lastPhase) {
      if (phase === "playing") this.say("🎮 比賽開始!");
      else if (phase === "ended") this.say("🏁 比賽結束");
      this.lastPhase = phase;
    }

    // ---- 比分 ----
    const scores = [st.score0, st.score1];
    const showBar = terr || st.duration === 0;
    const target = terr ? TERRITORY_TARGET : DM_UNLIMITED_KILL_TARGET;
    for (let i = 0; i < 2; i++) {
      this.setText(this.teams[i].score, terr ? `${Math.floor(scores[i])}%` : String(scores[i]));
      this.teams[i].track.style.display = showBar ? "block" : "none";
      this.teams[i].fill.style.width = `${Math.min(100, (scores[i] / target) * 100)}%`;
    }

    // ---- 中間資訊 ----
    const arena = ARENAS[st.map]?.name ?? "";
    this.setText(this.modeLine, `${PARTY_MODE_INFO[mode]?.name ?? ""} · ${arena}`);
    let timer = "";
    if (phase === "lobby") timer = "等待中";
    else if (phase === "ended") timer = "比賽結束";
    else if (t < st.goAt) timer = "準備";
    else timer = st.duration > 0 && st.endAt > 0 ? mmss(st.endAt - t) : `不限時(先到 ${target}${terr ? "%" : " 殺"})`;
    this.setText(this.timer, timer);
    this.setText(this.meLine, me && phase !== "lobby" ? `❤ ${Math.max(0, Math.ceil(me.hp))}/${PARTY_MAX_HP}   ⚔ ${me.kills}   💀 ${me.deaths}` : "");

    // ---- 橫幅 ----
    let banner = "";
    let big = false;
    if (phase === "playing") {
      if (t < st.goAt) {
        banner = String(Math.ceil(st.goAt - t));
        big = true;
      } else if (t - st.goAt < 1) {
        banner = "開打!";
        big = true;
      } else if (me?.dead) {
        banner = `💀 你被擊倒了\n${Math.max(1, Math.ceil(me.respawnAt - t))} 秒後復活`;
      }
    }
    this.setText(this.banner, banner);
    this.banner.style.display = banner ? "block" : "none";
    this.banner.classList.toggle("big", big);

    // 復活後的無敵提示
    this.root.classList.toggle("invuln", !!me && phase === "playing" && !me.dead && t < me.invulnEnd);

    this.syncPanel(phase === "lobby");
    this.syncResult(phase === "ended", t);
  }

  /** 等待室:選隊伍、選動物、房主開始 */
  private syncPanel(show: boolean): void {
    this.panel.style.display = show ? "block" : "none";
    if (!show) {
      this.panelSig = "";
      return;
    }
    const st = this.room.state;
    const players: { id: string; name: string; team: number; animal: number }[] = [];
    st.players.forEach((p: any, id: string) => players.push({ id, name: p.name, team: p.team, animal: p.animal }));
    players.sort((a, b) => (a.id < b.id ? -1 : 1));
    const sig = JSON.stringify([players, st.hostId, st.size, st.mode, st.duration, st.map]);
    if (sig === this.panelSig) return;
    this.panelSig = sig;

    const meId = this.room.sessionId;
    const mine = players.find((p) => p.id === meId);
    const cap = st.size / 2;
    const p = this.panel;
    p.replaceChildren();
    p.appendChild(el("h3", undefined, "🎉 派對等待室"));
    p.appendChild(
      el("div", "pt-sum", `${PARTY_MODE_INFO[st.mode as PartyMode]?.name} · ${durationLabel(st.duration)} · ${ARENAS[st.map]?.name} · ${st.size} 人`),
    );

    const cols = el("div", "pt-cols");
    for (let team = 0; team < 2; team++) {
      const members = players.filter((q) => q.team === team);
      const col = el("div", "pt-col");
      col.style.borderColor = hex(TEAM_COLORS[team]);
      const h = el("div", "pt-col-head", `${TEAM_NAMES[team]} ${members.length}/${cap}`);
      h.style.color = hex(TEAM_COLORS[team]);
      col.appendChild(h);
      for (const m of members) {
        const line = `${ANIMALS[m.animal]?.emoji ?? "🙂"} ${m.name}${m.id === st.hostId ? " 👑" : ""}${m.id === meId ? "(你)" : ""}`;
        col.appendChild(el("div", "pt-member", line));
      }
      if (mine?.team !== team && members.length < cap) {
        const b = el("button", "pt-btn", `加入${TEAM_NAMES[team]}`);
        b.type = "button";
        b.addEventListener("click", () => this.room.send("team", { team }));
        col.appendChild(b);
      }
      cols.appendChild(col);
    }
    p.appendChild(cols);

    p.appendChild(el("div", "pt-sub", "我的動物"));
    const row = el("div", "pt-animals");
    for (const a of ANIMALS) {
      const b = el("button", "pt-animal", a.emoji);
      b.type = "button";
      b.title = a.name;
      b.classList.toggle("on", mine?.animal === a.id);
      b.addEventListener("click", () => this.room.send("animal", { animal: a.id }));
      row.appendChild(b);
    }
    p.appendChild(row);

    const n0 = players.filter((q) => q.team === 0).length;
    const n1 = players.filter((q) => q.team === 1).length;
    if (meId === st.hostId) {
      const go = el("button", "pt-go", "開始比賽");
      go.type = "button";
      const ok = n0 >= 1 && n1 >= 1;
      go.disabled = !ok;
      go.addEventListener("click", () => this.room.send("start"));
      p.appendChild(go);
      if (!ok) p.appendChild(el("div", "pt-sub", "每隊至少要有 1 人"));
    } else {
      p.appendChild(el("div", "pt-sub", "等房主開始比賽…"));
    }
  }

  /** 結算畫面 */
  private syncResult(show: boolean, t: number): void {
    this.result.style.display = show ? "block" : "none";
    if (!show) {
      this.resultSig = "";
      this.closeLine = null;
      return;
    }
    const st = this.room.state;
    const rows: { name: string; team: number; animal: number; kills: number; deaths: number }[] = [];
    st.players.forEach((p: any) => rows.push({ name: p.name, team: p.team, animal: p.animal, kills: p.kills, deaths: p.deaths }));
    rows.sort((a, b) => a.team - b.team || b.kills - a.kills);
    const sig = JSON.stringify([rows, st.winner, st.score0, st.score1]);
    if (sig !== this.resultSig) {
      this.resultSig = sig;
      const r = this.result;
      r.replaceChildren();
      const w: number = st.winner;
      const title = el("h2", undefined, w === 2 || w < 0 ? "🤝 平手" : `🏆 ${TEAM_NAMES[w]}獲勝!`);
      if (w === 0 || w === 1) title.style.color = hex(TEAM_COLORS[w]);
      r.appendChild(title);
      const terr = st.mode === "territory";
      r.appendChild(
        el("div", "pt-final", `${TEAM_NAMES[0]} ${terr ? Math.floor(st.score0) + "%" : st.score0}  :  ${terr ? Math.floor(st.score1) + "%" : st.score1} ${TEAM_NAMES[1]}`),
      );
      const table = el("div", "pt-table");
      for (const row of rows) {
        const line = el("div", "pt-trow");
        line.style.borderLeftColor = hex(TEAM_COLORS[row.team] ?? 0x888888);
        line.append(
          el("span", undefined, `${ANIMALS[row.animal]?.emoji ?? "🙂"} ${row.name}`),
          el("span", undefined, `⚔ ${row.kills}   💀 ${row.deaths}`),
        );
        table.appendChild(line);
      }
      r.appendChild(table);
      this.closeLine = el("div", "pt-sub");
      r.appendChild(this.closeLine);
      const back = el("button", "pt-go", "返回大廳");
      back.type = "button";
      back.addEventListener("click", () => this.onLeave());
      r.appendChild(back);
      this.cache.delete(this.closeLine);
    }
    if (this.closeLine && st.endAt > 0) this.setText(this.closeLine, `房間將在 ${Math.max(0, Math.ceil(st.endAt - t))} 秒後關閉`);
  }
}
