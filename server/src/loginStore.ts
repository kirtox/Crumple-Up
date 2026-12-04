import fs from "fs";
import path from "path";

/** 每個暱稱的登入紀錄:累計在線秒數與最近一次登入的時間 */
export interface LoginRecord {
  totalSec: number;
  lastLogin: number;
}

/**
 * 登入時間紀錄(取代計分):以暱稱為單位累計,存成 JSON 檔,伺服器重開也還在。
 * 沒指定檔案時只存在記憶體(單元測試用)。
 */
export class LoginStore {
  private records = new Map<string, LoginRecord>();
  private dirty = false;

  constructor(private file: string | null = null) {
    this.load();
  }

  private load(): void {
    if (!this.file) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, "utf8")) as Record<string, Partial<LoginRecord>>;
      for (const [name, r] of Object.entries(raw)) {
        const totalSec = Number(r?.totalSec);
        const lastLogin = Number(r?.lastLogin);
        if (Number.isFinite(totalSec) && Number.isFinite(lastLogin)) this.records.set(name, { totalSec: Math.max(0, totalSec), lastLogin });
      }
    } catch {
      /* 檔案不存在或壞掉:從空的開始 */
    }
  }

  get(name: string): LoginRecord {
    return this.records.get(name) ?? { totalSec: 0, lastLogin: 0 };
  }

  /** 登入:記下最近一次登入的時間 */
  login(name: string, at: number): void {
    const r = this.get(name);
    this.records.set(name, { totalSec: r.totalSec, lastLogin: at });
    this.dirty = true;
  }

  /** 累加在線秒數 */
  addSeconds(name: string, sec: number): void {
    if (!(sec > 0)) return;
    const r = this.get(name);
    this.records.set(name, { totalSec: r.totalSec + sec, lastLogin: r.lastLogin });
    this.dirty = true;
  }

  /** 有變動才寫檔;先寫暫存檔再改名,避免寫到一半當機把檔案弄壞 */
  flush(): void {
    if (!this.file || !this.dirty) return;
    this.dirty = false;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(this.records), null, 1), "utf8");
      fs.renameSync(tmp, this.file);
    } catch (e) {
      console.warn("failed to save login times:", e);
    }
  }
}

/** 全伺服器共用的紀錄;預設只在記憶體,index.ts 會改成存檔 */
export let loginStore = new LoginStore(null);

export function useLoginFile(file: string | null): LoginStore {
  loginStore = new LoginStore(file);
  return loginStore;
}
