import { describe, expect, it } from "vitest";
import { addBodyClass, addHeadTags, classTokens, inheritedFromPage, resolvePreviewSource } from "./template";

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

  it("bodyClass を <body> に足してから、<head> のタグを足す", async () => {
    expect(await resolvePreviewSource({ html: "<!doctype html><body><main></main></body>", bodyClass: " sp  wide ", ...add }, base)).toMatchObject({
      srcdoc: `<!doctype html>${TAGS}<body class="sp wide"><main></main></body>`,
    });
    // 空白だけなら足さない
    expect(await resolvePreviewSource({ html: "<main></main>", bodyClass: " " }, base)).toMatchObject({ srcdoc: "<main></main>" });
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

describe("classTokens", () => {
  it("空白で区切り、空の名前を除く。省けば空", () => {
    expect(classTokens(" a\tb\n c ")).toEqual(["a", "b", "c"]);
    expect(classTokens("")).toEqual([]);
    expect(classTokens(undefined)).toEqual([]);
  });
});

describe("addBodyClass", () => {
  const sp = (html: string): string => addBodyClass(html, ["sp"]);

  it("書いてある <body> に class を足す（大文字のタグ・ほかの属性もそのまま）", () => {
    expect(sp("<!doctype html><html><head><title>t</title></head><body>x</body></html>")).toBe(
      '<!doctype html><html><head><title>t</title></head><body class="sp">x</body></html>',
    );
    expect(sp("<BODY id=page data-x='1'>")).toBe(`<BODY class="sp" id=page data-x='1'>`);
  });

  it("<body> の class は残し、その後ろに足す（引用符の形にかかわらず、二重引用符で囲み直す）", () => {
    expect(sp('<body class="a b">')).toBe('<body class="a b sp">');
    expect(sp("<body id=x CLASS='a \"q\"' class=ignored>")).toBe('<body id=x class="a &quot;q&quot; sp" class=ignored>');
    expect(sp("<body class=a>")).toBe('<body class="a sp">');
    expect(sp("<body class>")).toBe('<body class="sp">');
    expect(sp('<body class="a&amp;b ">')).toBe('<body class="a&amp;b sp">');
    expect(addBodyClass("<body>", ['a"b', "c"])).toBe('<body class="a&quot;b c">');
  });

  it("<body> を書いていなければ、ブラウザが <body> を始める位置に <body class> を置く", () => {
    expect(sp("<!DOCTYPE html>\n<main data-tajushin-root></main>")).toBe('<!DOCTYPE html>\n<body class="sp"><main data-tajushin-root></main>');
    // <head> に入る要素（属性・中身の中の "<body>" や ">" も）は読み飛ばす
    expect(
      sp(
        '<html lang="ja"><head><meta charset="utf-8"><meta content="<body>"><title>a<b</title><link rel=stylesheet href=/x.css>' +
          '<style>body>main{}</style><script>if (a<b) document.write("<body>")</script><!-- <body> --></head>\n  <header>',
      ),
    ).toBe(
      '<html lang="ja"><head><meta charset="utf-8"><meta content="<body>"><title>a<b</title><link rel=stylesheet href=/x.css>' +
        '<style>body>main{}</style><script>if (a<b) document.write("<body>")</script><!-- <body> --></head>\n  <body class="sp"><header>',
    );
    // 空白でない文字は <body> に入る
    expect(sp("<title>a</title>\n  Hello")).toBe('<title>a</title>\n  <body class="sp">Hello');
    // 中身が無ければ文書の終わり（ブラウザもそこで <body> を作る）
    expect(sp("")).toBe('<body class="sp">');
    expect(sp("<!doctype html><head><title>a</title></head>")).toBe('<!doctype html><head><title>a</title></head><body class="sp">');
  });

  it("<head> の <noscript> と <template> の中身は読み飛ばし、</head> の後ろの <noscript> では <body> を始める", () => {
    expect(sp('<head><noscript><img src="p.gif"></noscript></head><main>')).toBe(
      '<head><noscript><img src="p.gif"></noscript></head><body class="sp"><main>',
    );
    expect(sp("</head><noscript>JS を有効に</noscript>")).toBe('</head><body class="sp"><noscript>JS を有効に</noscript>');
    expect(sp("<template><body><template><p>x</p></template><script></template></script></template><main>")).toBe(
      '<template><body><template><p>x</p></template><script></template></script></template><body class="sp"><main>',
    );
  });

  it("</body>・</br> などの終了タグも <body> を始める。ほかの終了タグは捨てられるので読み飛ばす", () => {
    expect(sp("<title>a</title></p></div><p>x")).toBe('<title>a</title></p></div><body class="sp"><p>x');
    expect(sp("<title>a</title></br>")).toBe('<title>a</title><body class="sp"></br>');
  });

  it("閉じないまま文書が終わるもの（コメント・タグ・<script>）は、その前に置く（中に入らないように）", () => {
    expect(sp("<title>a</title><!-- x")).toBe('<title>a</title><body class="sp"><!-- x');
    expect(sp('<title>a</title><meta content="x')).toBe('<title>a</title><body class="sp"><meta content="x');
    expect(sp("<script>x")).toBe('<body class="sp"><script>x');
  });

  it("<frameset> の文書には <body> が無いので、そのまま返す", () => {
    expect(sp("<head></head><frameset><frame src=a></frameset>")).toBe("<head></head><frameset><frame src=a></frameset>");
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
