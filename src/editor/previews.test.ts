import { afterEach, describe, expect, it, vi } from "vitest";
import { previewEntries, type PreviewOption } from "./previews";

const DEVICES = ["pc", "sp"];

describe("previewEntries", () => {
  afterEach(() => vi.restoreAllMocks());

  it("preview（1 つだけ）は、名前と文脈の無いプレビュー 1 つにする", () => {
    const preview = { url: "/preview", rootClass: "a  b" };
    expect(previewEntries({ preview }, DEVICES)).toEqual([{ label: "プレビュー", rootClass: ["a", "b"], source: preview }]);
  });

  it("previews は渡した順に並べ、幅・文脈・中身を描く場所の class を持つ", () => {
    const previews: PreviewOption[] = [
      { name: "pc", label: "PC", url: "/p?d=pc", context: { device: "pc" } },
      { name: "sp", label: "SP", html: "<main></main>", bodyClass: "sp", rootClass: "sp", width: 375, context: { device: "sp", now: "2026-12-01T00:00+09:00" } },
    ];
    expect(previewEntries({ previews }, DEVICES)).toEqual([
      { label: "PC", context: { device: "pc" }, rootClass: [], source: previews[0] },
      { label: "SP", width: 375, context: { device: "sp", now: "2026-12-01T00:00+09:00" }, rootClass: ["sp"], source: previews[1] },
    ]);
  });

  it("preview と previews は、どちらか一方だけを受け付ける", () => {
    const message = "preview か previews のどちらか一方";
    expect(() => previewEntries({}, DEVICES)).toThrow(message);
    expect(() => previewEntries({ preview: { url: "/" }, previews: [{ name: "a", label: "A", url: "/" }] }, DEVICES)).toThrow(message);
    expect(() => previewEntries({ previews: [] }, DEVICES)).toThrow("1 つ以上");
  });

  it("名前は空でなく、重ならないものにする", () => {
    expect(() => previewEntries({ previews: [{ name: "", label: "A", url: "/" }] }, DEVICES)).toThrow("空でない文字列");
    expect(() =>
      previewEntries({ previews: [{ name: "a", label: "A", url: "/" }, { name: "a", label: "B", url: "/" }] }, DEVICES),
    ).toThrow("重なっています: a");
  });

  it("幅は正の数、class は文字列にする", () => {
    for (const width of [0, -1, Number.NaN, Infinity, "375" as unknown as number]) {
      expect(() => previewEntries({ previews: [{ name: "a", label: "A", url: "/", width }] }, DEVICES)).toThrow("正の数");
    }
    const bad = ["x"] as unknown as string;
    expect(() => previewEntries({ preview: { html: "", bodyClass: bad } }, DEVICES)).toThrow("bodyClass には文字列");
    expect(() => previewEntries({ preview: { url: "/", rootClass: bad } }, DEVICES)).toThrow("rootClass には文字列");
  });

  it("文脈は JSON の値だけを持つオブジェクトにし、now は時差つきの日時にする", () => {
    const withContext = (context: unknown): PreviewOption[] => [{ name: "a", label: "A", url: "/", context: context as PreviewOption["context"] }];
    expect(() => previewEntries({ previews: withContext({ member: true, tags: ["x"], nested: { n: 1 } }) }, DEVICES)).not.toThrow();
    for (const bad of [[], "pc", { at: new Date() }, { f: () => 1 }, { n: Number.NaN }]) {
      expect(() => previewEntries({ previews: withContext(bad) }, DEVICES)).toThrow("JSON の値だけ");
    }
    expect(() => previewEntries({ previews: withContext({ now: "2026-12-01T00:00" }) }, DEVICES)).toThrow("context.now");
  });

  it("文脈の device が devices に無ければ、コンソールに知らせる（devices が空なら知らせない）", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const previews: PreviewOption[] = [{ name: "tab", label: "タブレット", url: "/", context: { device: "tablet" } }];
    previewEntries({ previews }, DEVICES);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]![0]).toContain("タブレット");
    previewEntries({ previews }, []);
    expect(warn).toHaveBeenCalledOnce();
  });
});
