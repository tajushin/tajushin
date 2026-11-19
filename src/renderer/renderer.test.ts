import { describe, expect, it } from "vitest";
import { Registry, defineType, resolve, type ResolvedNode, type RootSnapshot } from "../core/index";
import { createHtmlRenderer, escapeHtml, markerStart, renderPublished, safeUrl, viewState, viewSwitch } from "./index";

const tree: ResolvedNode = {
  key: "root",
  id: "root",
  type: "t:page",
  props: {},
  slots: {
    main: [
      { key: "a", id: "a", type: "t:text", props: { text: "<b>hi</b>" }, slots: {} },
      { key: "b", id: "b", type: "t:missing", props: {}, slots: {} },
    ],
  },
};

const renderer = createHtmlRenderer({
  "t:page": ({ slots }) => `<main>${slots.main}</main>`,
  "t:text": ({ props }) => `<p>${escapeHtml(String(props.text))}</p>`,
});

describe("createHtmlRenderer", () => {
  it("公開モードではマーカーを出さず、未登録の型は何も出さない", async () => {
    expect(await renderer.renderToString(tree, { mode: "publish" })).toBe("<main><p>&lt;b&gt;hi&lt;/b&gt;</p></main>");
  });

  it("編集モードでは各 Node をコメントのマーカーで囲む", async () => {
    const html = await renderer.renderToString(tree, { mode: "edit" });
    expect(html.startsWith("<!--tj:root--><main><!--tj:a--><p>")).toBe(true);
    expect(html).toContain("<!--/tj:a-->");
    expect(html).toContain("data-tajushin-unknown");
    expect(html.endsWith("</main><!--/tj:root-->")).toBe(true);
  });

  it("子の描き方には親の Node を渡す（ルートには渡さない）", async () => {
    const seen: string[] = [];
    const spy = createHtmlRenderer({
      "t:page": ({ slots, parent }) => `${parent?.key ?? "-"}${slots.main}`,
      "t:text": ({ node, parent }) => (seen.push(`${node.key}<${parent?.key}`), ""),
    });
    expect(await spy.renderToString(tree, { mode: "publish" })).toBe("-");
    expect(seen).toEqual(["a<root"]);
  });

  it("編集中だけの見え方の状態と、それを切り替える属性は、編集モードでだけ使う", () => {
    const view = new Map([["t", "1"]]);
    expect(viewState({ mode: "edit", view }, "t")).toBe("1");
    expect(viewState({ mode: "publish", view }, "t")).toBeUndefined();
    expect(viewSwitch({ mode: "edit" }, "t", "2")).toBe(' data-tajushin-view="t" data-tajushin-view-value="2"');
    expect(viewSwitch({ mode: "publish" }, "t", "2")).toBe("");
  });

  it("コメントを壊すキーは拒否する", () => {
    expect(() => markerStart("a-->b")).toThrow();
    expect(() => markerStart("a--b")).toThrow();
    expect(markerStart("0b6e1c7a-2f4d-4e8a-9c1b-3d5f7a9b1c2e")).toContain("tj:0b6e");
  });
});

describe("safeUrl", () => {
  it("許可したスキームと相対 URL は通す", () => {
    for (const url of ["https://example.com/", "/about", "./a", "list/", "#top", "?q=1", "mailto:a@example.com", "tel:0123"]) {
      expect(safeUrl(url)).toBe(url);
    }
  });

  it("危険なスキームは # にする（大文字・空白・改行が混ざっても）", () => {
    for (const url of ["javascript:alert(1)", "JavaScript:alert(1)", " javascript:alert(1)", "java\nscript:alert(1)", "data:text/html,x", "vbscript:x"]) {
      expect(safeUrl(url)).toBe("#");
    }
  });
});

describe("renderPublished", () => {
  const page = defineType({
    type: "t:page",
    version: 1,
    groups: [],
    props: {},
    slots: { main: { kind: "blocks", accept: { groups: ["block"] } } },
    editor: { label: "ページ" },
  });
  const text = defineType({
    type: "t:text",
    version: 1,
    groups: ["block"],
    props: { text: { kind: "string", label: "本文", default: "" } },
    slots: {},
    editor: { label: "テキスト" },
  });
  const banner = defineType({ ...text, type: "t:banner", template: "notice", editor: { label: "帯" } });
  const registry = new Registry([page, text, banner]);
  const root = registry.createNode("t:page");
  root.slots!.main!.push(registry.createNode("t:text", { text: "<b>hi</b>" }), registry.createNode("t:banner", { text: "帯" }));
  const snapshot: RootSnapshot = { format: "tajushin/1", id: "home", kind: "page", revision: 1, node: root };
  const renderer = createHtmlRenderer({
    "t:page": ({ slots }) => `<main>${slots.main}</main>`,
    "t:text": ({ props }) => `<p>${escapeHtml(String(props.text))}</p>`,
    "t:banner": ({ props }) => `<aside>${escapeHtml(String(props.text))}</aside>`,
  });

  it("公開モードで描き、テンプレートを省くとテンプレート固有ブロックを描かない", async () => {
    expect(await renderPublished(snapshot, { registry, renderer })).toBe("<main><p>&lt;b&gt;hi&lt;/b&gt;</p></main>");
  });

  it("template を渡すと、そのテンプレートのブロックも描く", async () => {
    expect(await renderPublished(snapshot, { registry, renderer, template: "notice" })).toBe(
      "<main><p>&lt;b&gt;hi&lt;/b&gt;</p><aside>帯</aside></main>",
    );
  });
});

describe("表示条件", () => {
  const page = defineType({
    type: "t:page",
    version: 1,
    groups: [],
    props: {},
    slots: { main: { kind: "blocks", accept: { groups: ["block"] } } },
    editor: { label: "ページ" },
  });
  const text = defineType({
    type: "t:text",
    version: 1,
    groups: ["block"],
    props: { text: { kind: "string", label: "本文", default: "" } },
    slots: {},
    editor: { label: "テキスト" },
  });
  const registry = new Registry([page, text]);
  const root = registry.createNode("t:page");
  root.slots!.main!.push(
    { ...registry.createNode("t:text", { text: "PC" }), when: [{ kind: "core:device", in: ["pc"] }] },
    { ...registry.createNode("t:text", { text: "SP" }), when: [{ kind: "core:device", in: ["sp"] }] },
  );
  const snapshot: RootSnapshot = { format: "tajushin/1", id: "home", kind: "page", revision: 1, node: root };
  const renderer = createHtmlRenderer({
    "t:page": ({ slots }) => `<main>${slots.main}</main>`,
    "t:text": ({ props }) => `<p>${escapeHtml(String(props.text))}</p>`,
  });

  it("context で評価したら、満たすブロックだけを描く", async () => {
    expect(await renderPublished(snapshot, { registry, renderer, context: { device: "sp" } })).toBe("<main><p>SP</p></main>");
  });

  it("評価しなかった条件のブロックは、公開モードでは条件（JSON）を付けた <template> に入れて描く", async () => {
    const html = await renderPublished(snapshot, { registry, renderer });
    expect(html).toBe(
      "<main>" +
        '<template data-tajushin-when="[{&quot;kind&quot;:&quot;core:device&quot;,&quot;in&quot;:[&quot;pc&quot;]}]"><p>PC</p></template>' +
        '<template data-tajushin-when="[{&quot;kind&quot;:&quot;core:device&quot;,&quot;in&quot;:[&quot;sp&quot;]}]"><p>SP</p></template>' +
        "</main>",
    );
  });

  it("編集モードでは、条件にかかわらず <template> に入れずに描く", async () => {
    const html = await renderer.renderToString(resolve(root, { registry }), { mode: "edit" });
    expect(html).not.toContain("<template");
    expect(html).toContain("<p>PC</p>");
    expect(html).toContain("<p>SP</p>");
  });
});
