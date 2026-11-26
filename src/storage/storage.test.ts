import { describe, expect, it, vi } from "vitest";
import type { Node } from "../core/index";
import type { RootSnapshot } from "../core/index";
import { createLocalStorageAdapter, createMemoryStorageAdapter, loadOrCreate, type KeyValueStore } from "./index";

function memoryStore(): KeyValueStore {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

const page = (text: string): Node => ({ id: "p", type: "t:page", version: 1, props: { text } });

describe("loadOrCreate", () => {
  it("無ければ create() の Node で作って保存し、保存した版を返す", async () => {
    const storage = createLocalStorageAdapter({ store: memoryStore() });
    const snapshot = await loadOrCreate(storage, "home", () => page("new"));
    expect(snapshot).toEqual({ format: "tajushin/1", id: "home", kind: "page", revision: 1, node: page("new") });
    expect(await storage.load("home")).toEqual(snapshot);
  });

  it("保存してあれば、それを返し create() を呼ばない", async () => {
    const storage = createLocalStorageAdapter({ store: memoryStore() });
    await loadOrCreate(storage, "home", () => page("first"));
    const snapshot = await loadOrCreate(storage, "home", () => {
      throw new Error("呼ばれない");
    });
    expect(snapshot.node.props.text).toBe("first");
  });

  it("作る間にほかで保存されていたら、そちらを返す", async () => {
    const storage = createLocalStorageAdapter({ store: memoryStore() });
    const other = await loadOrCreate(storage, "home", () => page("other"));
    // load では無かったが、save するまでに先を越された
    const racing = { ...storage, load: async () => null };
    expect(await loadOrCreate(racing, "home", () => page("mine"))).toEqual(other);
  });
});

describe("createMemoryStorageAdapter", () => {
  const snapshot = (text: string, revision: number): RootSnapshot => ({ format: "tajushin/1", id: "home", kind: "page", revision, node: page(text) });

  it("初めの内容を読み、保存するたびに版を 1 つ上げて、保存した内容で onSave を呼ぶ", async () => {
    const saved: RootSnapshot[] = [];
    // 管理画面が前に保存した本文（版はこの Storage の中の数で、ページの版とは別）
    const storage = createMemoryStorageAdapter({ initial: snapshot("first", 3), onSave: (s) => void saved.push(s) });
    expect(await storage.load("home")).toEqual(snapshot("first", 3));
    expect(await storage.load("other")).toBeNull();

    expect(await storage.save(snapshot("second", 3), 3)).toEqual({ ok: true, revision: 4 });
    expect(await storage.save(snapshot("third", 4), 4)).toEqual({ ok: true, revision: 5 });
    expect(saved).toEqual([snapshot("second", 4), snapshot("third", 5)]);
    expect(await storage.load("home")).toEqual(snapshot("third", 5));
  });

  it("知らないキーも、そのまま保存して返す", async () => {
    const withExtra = { ...snapshot("x", 0), extra: { a: 1 } } as RootSnapshot;
    const storage = createMemoryStorageAdapter();
    await storage.save(withExtra, 0);
    expect(await storage.load("home")).toEqual({ ...withExtra, revision: 1 });
  });

  it("渡した内容・返した内容を書き換えても、保存した内容は変わらない", async () => {
    const initial = snapshot("first", 1);
    const storage = createMemoryStorageAdapter({ initial });
    initial.node.props.text = "changed";
    const loaded = (await storage.load("home"))!;
    loaded.node.props.text = "changed";
    expect((await storage.load("home"))!.node.props.text).toBe("first");
  });

  it("版が違えば保存せず、保存してある内容を返す", async () => {
    const onSave = vi.fn();
    const storage = createMemoryStorageAdapter({ initial: snapshot("first", 2), onSave });
    expect(await storage.save(snapshot("stale", 1), 1)).toEqual({ ok: false, conflict: snapshot("first", 2) });
    expect(onSave).not.toHaveBeenCalled();
  });

  it("onSave が例外を投げたら reject し、保存しなかったことにする", async () => {
    const storage = createMemoryStorageAdapter({
      initial: snapshot("first", 1),
      onSave: () => {
        throw new Error("フォームに入れられない");
      },
    });
    await expect(storage.save(snapshot("second", 1), 1)).rejects.toThrow("フォームに入れられない");
    expect(await storage.load("home")).toEqual(snapshot("first", 1));
  });

  it("onSave が返した Promise が reject したら、保存しなかったことにする", async () => {
    const storage = createMemoryStorageAdapter({
      initial: snapshot("first", 1),
      onSave: async () => {
        throw new Error("検査に通らない");
      },
    });
    await expect(storage.save(snapshot("second", 1), 1)).rejects.toThrow("検査に通らない");
    expect(await storage.load("home")).toEqual(snapshot("first", 1));
  });

  it("新しいページは loadOrCreate で作る（作った内容でも onSave を呼ぶ）", async () => {
    const onSave = vi.fn();
    const storage = createMemoryStorageAdapter({ onSave });
    const created = await loadOrCreate(storage, "home", () => page("new"));
    expect(created).toEqual(snapshot("new", 1));
    expect(onSave).toHaveBeenCalledWith(snapshot("new", 1));
  });
});
