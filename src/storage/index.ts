import type { Node, RootId, RootSnapshot } from "../core/index";
import { cloneJson } from "../core/json";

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

export interface MemoryStorageOptions {
  /** 初めの内容（管理画面が読み込んだ本文）。無ければ空で始める（新しいページは loadOrCreate で作る） */
  initial?: RootSnapshot | null;
  /**
   * 保存（mountEditor の saveMode: "apply" では反映）できたら、保存した内容で呼ぶ。管理画面は、受け取った RootSnapshot を
   * フォームの値にし、管理画面の保存でそのまま送る。例外を投げたら（Promise を返して reject したら）、保存できなかったことになる
   * （Editor は理由を知らせる）
   */
  onSave?: (snapshot: RootSnapshot) => void | Promise<void>;
}

/**
 * 呼び出し元のメモリに置く Storage（CORE_DESIGN.md 13.2.4）。本文とページの設定（URL・メタ情報など）を、管理画面の保存で
 * まとめて送るときに、mountEditor の saveMode: "apply" と組み合わせて使う。
 * 版は、この Storage の中だけの数（保存するたびに 1 つ上げる）。ページの版（管理画面の楽観ロック）とは別のもので、
 * 呼び出し元は気にしなくてよい（RootSnapshot の revision も、ほかのキーと同じくそのまま保存し、次に開くときに initial で渡す）
 */
export function createMemoryStorageAdapter(options: MemoryStorageOptions = {}): StorageAdapter {
  const items = new Map<RootId, RootSnapshot>();
  if (options.initial) items.set(options.initial.id, cloneJson(options.initial));
  return {
    async load(id) {
      const current = items.get(id);
      return current ? cloneJson(current) : null;
    },
    async save(snapshot, baseRevision) {
      const current = items.get(snapshot.id);
      if (current && current.revision !== baseRevision) return { ok: false, conflict: cloneJson(current) };
      const revision = (current?.revision ?? 0) + 1;
      const saved: RootSnapshot = { ...cloneJson(snapshot), revision };
      // 呼び出し元が受け取れなければ（例外を投げたら）、保存しなかったことにする
      await options.onSave?.(cloneJson(saved));
      items.set(snapshot.id, saved);
      return { ok: true, revision };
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
