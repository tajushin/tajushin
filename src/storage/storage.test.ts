import { describe, expect, it } from "vitest";
import type { Node } from "../core/index";
import { createLocalStorageAdapter, loadOrCreate, type KeyValueStore } from "./index";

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
