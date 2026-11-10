import { describe, expect, it } from "vitest";
import type { ResolvedNode } from "../core/index";
import { isOwnEdit } from "./index";

const leaf = (key: string, text: string): ResolvedNode => ({ key, id: key, type: "t:text", props: { text }, slots: {} });
const page = (...children: ResolvedNode[]): ResolvedNode => ({
  key: "root",
  id: "root",
  type: "t:page",
  props: {},
  slots: { main: children },
});

describe("isOwnEdit", () => {
  const editing = { key: "a", prop: "text", sent: new Set(["<p>x</p>", "<p>xy</p>", "<p>xyz</p>"]) };

  it("編集中の props が送った値のどれかに変わっただけなら true（送った順に戻らなくてもよい）", () => {
    const before = page(leaf("a", "<p>x</p>"), leaf("b", "b"));
    expect(isOwnEdit(before, page(leaf("a", "<p>xyz</p>"), leaf("b", "b")), editing)).toBe(true);
    expect(isOwnEdit(before, page(leaf("a", "<p>xy</p>"), leaf("b", "b")), editing)).toBe(true);
  });

  it("送っていない値・ほかの変更があれば false", () => {
    const before = page(leaf("a", "<p>x</p>"), leaf("b", "b"));
    expect(isOwnEdit(before, page(leaf("a", "<p>other</p>"), leaf("b", "b")), editing)).toBe(false);
    expect(isOwnEdit(before, page(leaf("a", "<p>xy</p>"), leaf("b", "changed")), editing)).toBe(false);
    expect(isOwnEdit(before, page(leaf("b", "b"), leaf("a", "<p>xy</p>")), editing)).toBe(false);
    expect(isOwnEdit(before, page(leaf("b", "b")), editing)).toBe(false);
  });
});
