import type { RootId, RootSnapshot } from "../core/index";

// CORE_DESIGN.md 11 章

export type SaveResult = { ok: true; revision: number } | { ok: false; conflict: RootSnapshot };

export interface StorageAdapter {
  /** 無ければ null */
  load(id: RootId): Promise<RootSnapshot | null>;
  /** baseRevision が保存されている版と違えば保存せず、保存されている版を返す（楽観ロック） */
  save(snapshot: RootSnapshot, baseRevision: number): Promise<SaveResult>;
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
