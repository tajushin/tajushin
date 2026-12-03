import { afterEach, describe, expect, it, vi } from "vitest";
import { MIN_FIT_SCALE, nextZoomLevel, previewEntries, zoomScale, type PreviewOption } from "./previews";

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
      { name: "pc", label: "PC", context: { device: "pc" }, rootClass: [], source: previews[0] },
      { name: "sp", label: "SP", width: 375, context: { device: "sp", now: "2026-12-01T00:00+09:00" }, rootClass: ["sp"], source: previews[1] },
    ]);
  });

  it("preview と previews は、どちらか一方だけを受け付ける", () => {
    const message = "preview か previews のどちらか一方";
    expect(() => previewEntries({}, DEVICES)).toThrow(message);
    expect(() => previewEntries({ preview: { url: "/" }, previews: [{ name: "a", label: "A", url: "/" }] }, DEVICES)).toThrow(message);
    expect(() => previewEntries({ previews: [] }, DEVICES)).toThrow("1 つ以上");
    // 呼び出し元の名前を、例外の文に出す
    expect(() => previewEntries({}, [], "mountPreview")).toThrow("mountPreview には");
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

describe("倍率（zoomScale・nextZoomLevel）", () => {
  it("幅に合わせると、枠より広いプレビューだけを枠の幅まで縮める（大きくはしない）", () => {
    expect(zoomScale("fit", 1120, 840)).toBe(0.75);
    expect(zoomScale("fit", 375, 1200)).toBe(1);
    // 幅を決めていないプレビューは、iframe が枠の幅になるので等倍
    expect(zoomScale("fit", undefined, 300)).toBe(1);
    // 端数の px は切り捨てる（縮めた幅が枠をはみ出して、横のスクロールバーが出ないように）
    expect(1120 * zoomScale("fit", 1120, 840.9)).toBeLessThanOrEqual(840.9);
  });

  it("幅に合わせても、MIN_FIT_SCALE より小さくはしない。枠の幅が測れなければ等倍", () => {
    expect(zoomScale("fit", 1120, 100)).toBe(MIN_FIT_SCALE);
    expect(MIN_FIT_SCALE).toBe(0.5);
    expect(zoomScale("fit", 1120, 0)).toBe(1);
  });

  it("倍率を決めたら、そのまま使う", () => {
    expect(zoomScale(1.5, 1120, 300)).toBe(1.5);
    expect(zoomScale(0.5, undefined, 300)).toBe(0.5);
  });

  it("縮小・拡大は、表の段を 1 つずつ動く。幅に合わせた半端な倍率からは、その次の段へ", () => {
    expect(nextZoomLevel(1, 1)).toBe(1.1);
    expect(nextZoomLevel(1, -1)).toBe(0.9);
    expect(nextZoomLevel(0.64, 1)).toBe(0.67);
    expect(nextZoomLevel(0.64, -1)).toBe(0.5);
    // 百分率で同じ段（0.666… は 67%）にいるなら、その段の隣へ
    expect(nextZoomLevel(2 / 3, 1)).toBe(0.75);
    expect(nextZoomLevel(2 / 3, -1)).toBe(0.5);
  });

  it("50〜200% の外へは動かない", () => {
    expect(nextZoomLevel(2, 1)).toBeNull();
    expect(nextZoomLevel(0.5, -1)).toBeNull();
    expect(nextZoomLevel(0.3, -1)).toBeNull();
    expect(nextZoomLevel(0.3, 1)).toBe(0.5);
  });
});
