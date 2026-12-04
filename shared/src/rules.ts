/** 暈眩結束後的無敵時間(秒) */
export const INVULN_AFTER_STUN = 1.0;

/** 蹲下:被擊中的高度與半徑變小,移動變慢 */
export const CROUCH_HEIGHT = 1.0;
export const CROUCH_RADIUS = 0.35;
export const CROUCH_WALK_FACTOR = 0.5;

/** 角色與家具碰撞用的半徑 */
export const FURN_RADIUS = 0.35;

/** 斷線後保留角色(位置與狀態)的秒數 */
export const RECONNECT_SECONDS = 30;

/** 碳酸飲料爆炸 */
export const SODA_RADIUS = 1.8;
export const SODA_STUN = 1.4;

/** 咖啡 / 便利貼 的畫面干擾秒數 */
export const COFFEE_DURATION = 6;
export const STICKY_DURATION = 7;
/** 每按一次鍵(或點一下)撕掉便利貼縮短的秒數,以及伺服器接受的最小間隔 */
export const STICKY_PEEL = 0.6;
export const STICKY_PEEL_INTERVAL = 0.06;
/** 咖啡潑到時,出手方向的隨機偏移上限(弧度) */
export const COFFEE_AIM_JITTER = 0.3;

/** 快捷訊息(用編號傳送,伺服器只接受這份清單裡的) */
export const EMOTES = ["哈!這你都躲不掉?", "抱歉,手滑了…", "老闆來了!", "好球!", "救命啊!", "今天又要加班了"];
export const EMOTE_COOLDOWN = 1.2;
/** 對話泡泡顯示秒數 */
export const EMOTE_SHOW = 3.5;

/**
 * 老闆:從門走進來坐到老闆桌 -> 低頭忙公事(可以丟東西,但砝到他會被反擊)
 * -> 隨機抬頭巡視(預告、檢查坐没坐好、巡視期間不能丟東西)-> 有機率離開
 */
export type BossPhase = "away" | "enter" | "work" | "warn" | "inspect" | "leave";
/** 第一次出現的模擬時間,以及離開後再次出現的間隔 */
export const BOSS_FIRST_DELAY = 45;
export const BOSS_GAP_MIN = 70;
export const BOSS_GAP_MAX = 110;
/** 從門口走到座位(或反過來)的秒數 */
export const BOSS_WALK_SECONDS = 4;
/** 老闆低頭到下次抬頭的間隔(含預告的 BOSS_WARN 秒),最快 5 秒 */
export const BOSS_LOOK_MIN = 5;
export const BOSS_LOOK_MAX = 16;
export const BOSS_WARN = 3;
export const BOSS_INSPECT = 4;
/** 每次巡視結束後老闆離開辦公室的機率 */
export const BOSS_LEAVE_CHANCE = 0.35;
/** 老闆本人的被擊中判定(坐著時) */
export const BOSS_RADIUS = 0.45;
export const BOSS_HEIGHT = 1.4;
/** 抬頭巡視時視線的範圍(視野 120°)、左右轉頭的最大角度(弧度) */
export const BOSS_FOV = (Math.PI * 2) / 3;
export const BOSS_SWEEP = (50 * Math.PI) / 180;

/** 老闆砝到他時用來反擊的工具:必中(無視格擋與無敵),飛行秒數、曈眩秒數和等級 */
export type BossTool = "coin" | "bill" | "bag";
export const BOSS_TOOL_IDS: BossTool[] = ["coin", "bill", "bag"];
export const BOSS_TOOLS: Record<BossTool, { name: string; icon: string; flight: number; stun: number; tier: "light" | "medium" | "heavy" }> = {
  coin: { name: "金幣", icon: "🪙", flight: 0.6, stun: 1.0, tier: "light" },
  bill: { name: "鈔票", icon: "💵", flight: 0.8, stun: 1.8, tier: "medium" },
  bag: { name: "錢袋", icon: "💰", flight: 1.0, stun: 3.0, tier: "heavy" },
};

/** 衝刺(按住 Shift):走路速度倍率、每秒消耗/回復的體力(1 = 滿),耗盡後要回到 SPRINT_RESUME 才能再衝 */
export const SPRINT_SPEED_MULT = 1.6;
export const SPRINT_DRAIN = 0.25;
export const SPRINT_REGEN = 1 / 6;
export const SPRINT_RESUME = 0.2;
