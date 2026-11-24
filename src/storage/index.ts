import type { Node, RootId, RootSnapshot } from "../core/index";

// CORE_DESIGN.md 11 章

export type SaveResult = { ok: true; revision: number } | { ok: false; conflict: RootSnapshot };

export interface StorageAdapter {
  /** 無ければ null */
  load(id: RootId): Promise<RootSnapshot | null>;
  /**
   * baseRevision が保存されている版と違えば保存せず、保存されている版を返す（楽観ロック）。
   * 保存できなければ（通信の失敗・ログインが切れたなど）reject する。Editor はその理由を知らせ、内容は保存していないものとして残す
   */
  save(snapshot: RootSnapshot, baseRevision: number): Promise<SaveResult>;
}

/**
 * 保存した内容を読む。無ければ create() が返す Node で作って保存し、それを返す（mountEditor は保存してある内容しか開けない）。
 * 作る間にほかのタブなどが先に保存していたら、そちらを返す
 */
export async function loadOrCreate(
  storage: StorageAdapter,
  id: RootId,
  create: () => Node,
  kind: RootSnapshot["kind"] = "page",
): Promise<RootSnapshot> {
  const saved = await storage.load(id);
  if (saved) return saved;
  const snapshot: RootSnapshot = { format: "tajushin/1", id, kind, revision: 0, node: create() };
  const result = await storage.save(snapshot, 0);
  return result.ok ? { ...snapshot, revision: result.revision } : result.conflict;
}

/** localStorage と同じ形の入れ物 */
export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface LocalStorageAdapter extends StorageAdapter {
  remove(id: RootId): Promise<void>;
}

/** ブラウザの localStorage に保存する Storage。開発・デモ用 */
export function createLocalStorageAdapter(
  options: { prefix?: string; store?: KeyValueStore } = {},
): LocalStorageAdapter {
  const prefix = options.prefix ?? "tajushin:";
  const store = options.store ?? globalThis.localStorage;

  async function load(id: RootId): Promise<RootSnapshot | null> {
    const raw = store.getItem(prefix + id);
    return raw === null ? null : (JSON.parse(raw) as RootSnapshot);
  }

  return {
    load,
    async save(snapshot, baseRevision) {
      const current = await load(snapshot.id);
      if (current && current.revision !== baseRevision) return { ok: false, conflict: current };
      const revision = (current?.revision ?? 0) + 1;
      store.setItem(prefix + snapshot.id, JSON.stringify({ ...snapshot, revision }));
      return { ok: true, revision };
    },
    async remove(id) {
      store.removeItem(prefix + id);
    },
  };
}

/**
 * 公開パス（公開する URL の baseUrl より後ろ）の決め方。
 *   "auto"   … 中身の SHA-256 と拡張子から自動で決める（同じ URL は常に同じ中身）
 *   "manual" … 編集する人がインスペクタで指定する（ファイル名を初めの値にする）
 *   "either" … 指定すればその名前、空欄なら自動で決める
 */
export type AssetNaming = "auto" | "manual" | "either";

/**
 * 画像などのファイル（アセット）の保存先。Editor を開くとき（mountEditor の assets）に渡し、開いている間は変えない。
 * Editor は編集中に選んだファイルをメモリに置いておき、保存するときに、公開する URL を決めてから put() を呼ぶ。
 * 保存先（サーバへのアップロード・オブジェクトストレージ・IndexedDB など）と、公開パスの決め方は環境ごとに差し替える
 */
export interface AssetDriver {
  /** 公開する URL の頭（"/media/" や "https://cdn.example.com/img/"）。公開パスはこの後ろに付く */
  baseUrl: string;
  /** 公開パスの決め方。既定は "auto" */
  naming?: AssetNaming;
  /**
   * data を、url で公開できるように保存する。保存できなければ reject する（Editor はページの内容も保存しない）。
   * 自動で決めた url には同じ中身しか来ない。指定した公開パスでは、すでに別の中身があることもあるので、
   * 上書きを許すかは Driver が決める
   */
  put(url: string, data: Blob): Promise<void>;
}
