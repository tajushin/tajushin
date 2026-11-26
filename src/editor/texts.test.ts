import { afterEach, describe, expect, it, vi } from "vitest";
import { EDITOR_TEXTS, editorTexts } from "./texts";

describe("editorTexts", () => {
  afterEach(() => vi.restoreAllMocks());

  it("使い方を省くと保存（save）の文言、apply なら反映の文言にする", () => {
    expect(editorTexts(undefined, undefined)).toBe(EDITOR_TEXTS.save);
    expect(editorTexts("apply", undefined).save).toBe("反映");
    expect(editorTexts("apply", undefined).saved).toBe("反映しました（まだ保存していません）");
    expect(editorTexts("apply", undefined).saveFailed("通信の失敗")).toBe("反映できませんでした: 通信の失敗");
    // 反映では、ほかの場所での更新は起きないので、そうは言わない
    expect(editorTexts("apply", undefined).conflict).not.toContain("ほかの場所");
  });

  it("どちらの使い方でも、すべての文言がそろっている", () => {
    expect(Object.keys(EDITOR_TEXTS.apply).sort()).toEqual(Object.keys(EDITOR_TEXTS.save).sort());
  });

  it("texts は、使い方の既定を 1 つずつ上書きする（ほかは既定のまま）", () => {
    const texts = editorTexts("apply", { save: "本文を反映", saveFailed: (reason) => `だめでした（${reason}）` });
    expect(texts.save).toBe("本文を反映");
    expect(texts.saveFailed("x")).toBe("だめでした（x）");
    expect(texts.saveAndClose).toBe("反映して閉じる");
    // 既定は変わらない
    expect(EDITOR_TEXTS.apply.save).toBe("反映");
  });

  it("既定の文言は書き換えられない", () => {
    expect(Object.isFrozen(EDITOR_TEXTS)).toBe(true);
    expect(Object.isFrozen(EDITOR_TEXTS.save)).toBe(true);
    expect(Object.isFrozen(EDITOR_TEXTS.apply)).toBe(true);
  });

  it("使い方・文言の形が違えば例外を投げる", () => {
    expect(() => editorTexts("draft" as never, undefined)).toThrow("saveMode");
    expect(() => editorTexts("save", { save: "" })).toThrow("空でない文字列");
    expect(() => editorTexts("save", { dirty: 1 as never })).toThrow("空でない文字列");
    expect(() => editorTexts("save", { saveFailed: "失敗" as never })).toThrow("関数");
    expect(() => editorTexts("save", null as never)).toThrow("オブジェクト");
  });

  it("知らないキーは、コンソールに知らせて無視する", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const texts = editorTexts("save", { saveButton: "保存する" } as never);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("saveButton"));
    expect(texts).toEqual(EDITOR_TEXTS.save);
  });
});

describe("editorTexts（Object のプロパティの名前）", () => {
  afterEach(() => vi.restoreAllMocks());

  it("toString・constructor など、Object のプロパティの名前も知らないキーとして扱う", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const texts = editorTexts("save", { toString: () => "x", constructor: "保存" } as never);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(Object.hasOwn(texts, "toString")).toBe(false);
  });
});
