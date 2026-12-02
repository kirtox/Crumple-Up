/** 暈眩結束後的無敵時間(秒) */
export const INVULN_AFTER_STUN = 1.0;

/** 蹲下:被擊中的高度與半徑變小,移動變慢 */
export const CROUCH_HEIGHT = 1.0;
export const CROUCH_RADIUS = 0.35;
export const CROUCH_WALK_FACTOR = 0.5;

/** 角色與家具碰撞用的半徑 */
export const FURN_RADIUS = 0.35;

/** 斷線後保留角色(分數與位置)的秒數 */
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
