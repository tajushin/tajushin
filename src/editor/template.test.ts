import { describe, expect, it } from "vitest";
import { addHeadTags, inheritedFromPage, resolvePreviewSource } from "./template";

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

  it("import map をいちばん先に足す（module スクリプトより前に無いと使われない）", () => {
    const map = '{ "imports": { "tajushin/core": "/tajushin/core.js" } }';
    expect(addHeadTags("<!doctype html><main></main>", { ...add, importMaps: [map] })).toBe(
      `<!doctype html><script type="importmap">{"imports":{"tajushin/core":"/tajushin/core.js"}}</script>${TAGS}<main></main>`,
    );
  });

  it("JSON として読めない import map は足さず、</script> で閉じられないようにする", () => {
    expect(addHeadTags("", { importMaps: ["{ broken"] })).toBe("");
    expect(addHeadTags("", { importMaps: ['{"imports":{"x":"/</script><script>alert(1)</script>"}}'] })).toBe(
      '<script type="importmap">{"imports":{"x":"/\\u003c/script>\\u003cscript>alert(1)\\u003c/script>"}}</script>',
    );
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

  it("HTML には管理画面のページの import map を引き継ぎ、URL のページには足さない", async () => {
    const page = { importMaps: ['{"imports":{"tajushin/preview":"/tajushin/preview.js"}}'] };
    expect(await resolvePreviewSource({ html: "<main></main>" }, base, page)).toMatchObject({
      srcdoc: `<script type="importmap">${page.importMaps[0]}</script><main></main>`,
    });
    expect(await resolvePreviewSource({ url: "/preview" }, base, page)).toEqual({
      src: "https://admin.example.com/preview",
      origin: "https://admin.example.com",
    });
  });

  it("nonce があれば、足す <script>（import map と module スクリプト）に付ける（srcdoc は CSP を引き継ぐ）", async () => {
    const page = { importMaps: ["{}"], nonce: 'a"b' };
    expect(await resolvePreviewSource({ html: "<main></main>", scripts: ["/entry.js"], stylesheets: ["/site.css"] }, base, page)).toMatchObject({
      srcdoc:
        '<script type="importmap" nonce="a&quot;b">{}</script><link rel="stylesheet" href="/site.css">' +
        '<script type="module" src="/entry.js" nonce="a&quot;b"></script><main></main>',
    });
  });
});

describe("inheritedFromPage", () => {
  it("type の大文字・小文字を区別せずに import map を集め、nonce はプロパティから読む", () => {
    const scripts = [
      { type: " ImportMap ", textContent: '{"imports":{}}', nonce: "" },
      { type: "module", textContent: "", nonce: "n0nce" },
      { type: "", textContent: "x()", nonce: "" },
    ];
    expect(inheritedFromPage({ scripts } as unknown as Document)).toEqual({ importMaps: ['{"imports":{}}'], nonce: "n0nce" });
    expect(inheritedFromPage({ scripts: [] } as unknown as Document)).toEqual({ importMaps: [], nonce: undefined });
  });
});
