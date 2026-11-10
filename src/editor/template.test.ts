import { describe, expect, it } from "vitest";
import { addHeadTags, resolvePreviewSource } from "./template";

const add = { stylesheets: ["/site.css"], scripts: ["/entry.js?a=1&b=2"] };
const TAGS = '<link rel="stylesheet" href="/site.css"><script type="module" src="/entry.js?a=1&amp;b=2"></script>';

describe("addHeadTags", () => {
  it("<!doctype> の後ろに足す（テンプレート自身の <style> より前になる）", () => {
    expect(addHeadTags("<!doctype html><html><head><style>p{}</style></head></html>", add)).toBe(
      `<!doctype html>${TAGS}<html><head><style>p{}</style></head></html>`,
    );
    expect(addHeadTags("\n<!DOCTYPE html>\n<main data-tajushin-root></main>", add)).toBe(
      `\n<!DOCTYPE html>${TAGS}\n<main data-tajushin-root></main>`,
    );
  });

  it("<!doctype> が無ければ先頭に足す", () => {
    expect(addHeadTags("<main></main>", add)).toBe(`${TAGS}<main></main>`);
  });

  it("足すものが無ければそのまま返す", () => {
    expect(addHeadTags("<main></main>", {})).toBe("<main></main>");
  });

  it("属性値の \" を壊さない", () => {
    expect(addHeadTags("", { scripts: ['/x"><script>alert(1)</script>'] })).toBe(
      '<script type="module" src="/x&quot;&gt;&lt;script&gt;alert(1)&lt;/script&gt;"></script>',
    );
  });
});

describe("resolvePreviewSource", () => {
  const base = "https://admin.example.com/cms/edit";

  it("URL は base から解決し、オリジンを URL から求める", async () => {
    expect(await resolvePreviewSource({ url: "/preview?id=1" }, base)).toEqual({
      src: "https://admin.example.com/preview?id=1",
      origin: "https://admin.example.com",
    });
    expect(await resolvePreviewSource({ url: "https://preview.example.com/" }, base)).toMatchObject({
      origin: "https://preview.example.com",
    });
  });

  it("HTML は関数なら呼び、管理画面のオリジンの srcdoc にする", async () => {
    expect(await resolvePreviewSource({ html: async () => "<main></main>", ...add }, base)).toEqual({
      srcdoc: `${TAGS}<main></main>`,
      origin: "https://admin.example.com",
    });
  });
});
