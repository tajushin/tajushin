import { describe, expect, it } from "vitest";
import { addHeadTags, resolvePreviewSource } from "./template";

const add = { stylesheets: ["/site.css"], scripts: ["/entry.js?a=1&b=2"] };
const TAGS = '<link rel="stylesheet" href="/site.css"><script type="module" src="/entry.js?a=1&#38;b=2"></script>';

describe("addHeadTags", () => {
  it("</head> の直前に足す", () => {
    expect(addHeadTags("<html><head><title>t</title></HEAD><body></body></html>", add)).toBe(
      `<html><head><title>t</title>${TAGS}</HEAD><body></body></html>`,
    );
  });

  it("<head> が無ければ <body> の前、それも無ければ <!doctype> の後ろに足す", () => {
    expect(addHeadTags("<!doctype html><body class=x><p>a</p></body>", add)).toBe(
      `<!doctype html>${TAGS}<body class=x><p>a</p></body>`,
    );
    expect(addHeadTags("<!DOCTYPE html>\n<main data-tajushin-root></main>", add)).toBe(
      `<!DOCTYPE html>${TAGS}\n<main data-tajushin-root></main>`,
    );
    expect(addHeadTags("<main></main>", add)).toBe(`${TAGS}<main></main>`);
  });

  it("足すものが無ければそのまま返す", () => {
    expect(addHeadTags("<main></main>", {})).toBe("<main></main>");
  });

  it("属性値の \" を壊さない", () => {
    expect(addHeadTags("", { scripts: ['/x"><script>alert(1)</script>'] })).toBe(
      '<script type="module" src="/x&#34;&#62;&#60;script&#62;alert(1)&#60;/script&#62;"></script>',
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
