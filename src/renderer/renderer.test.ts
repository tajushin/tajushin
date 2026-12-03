import { describe, expect, expectTypeOf, it } from "vitest";
import { Registry, defineType, resolve, type ResolvedNode, type RootSnapshot } from "../core/index";
import {
  HTML_BLOCK_FORMAT,
  attributesHtml,
  componentProps,
  createHtmlRenderer,
  editablePropAttrs,
  escapeHtml,
  markerStart,
  nodeFrameAttrs,
  renderPublished,
  resolvePublished,
  safeUrl,
  sanitizeText,
  syncAttributes,
  viewState,
} from "./index";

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

  it("公開モードでも markers を入れると、各 Node をマーカーで囲む（見るだけのプレビューの無害化に使う）", async () => {
    const html = await renderer.renderToString(tree, { mode: "publish", markers: true });
    expect(html).toBe("<!--tj:root--><main><!--tj:a--><p>&lt;b&gt;hi&lt;/b&gt;</p><!--/tj:a--><!--tj:b--><!--/tj:b--></main><!--/tj:root-->");
  });

  it("公開モードの markers では、評価しなかった表示条件の <template> をマーカーの内側に入れる", async () => {
    const when = [{ kind: "core:device", in: ["pc"] }];
    const conditional: ResolvedNode = { ...tree, slots: { main: [{ ...tree.slots.main![0]!, when }] } };
    const html = await renderer.renderToString(conditional, { mode: "publish", markers: true });
    expect(html).toContain("<!--tj:a--><template data-tajushin-when=");
    expect(html).toContain("</template><!--/tj:a-->");
  });

  it("子の描き方には親の Node と Slot の中の位置を渡す（ルートには渡さない）", async () => {
    const seen: string[] = [];
    const spy = createHtmlRenderer({
      "t:page": ({ slots, parent, index }) => `${parent?.key ?? "-"}${index ?? "-"}${slots.main}`,
      "t:text": ({ node, parent, index }) => (seen.push(`${node.key}<${parent?.key}#${index}`), ""),
      "t:missing": ({ node, parent, index }) => (seen.push(`${node.key}<${parent?.key}#${index}`), ""),
    });
    expect(await spy.renderToString(tree, { mode: "publish" })).toBe("--");
    expect(seen).toEqual(["a<root#0", "b<root#1"]);
  });

  it("編集中だけの見え方は、編集モードでだけ読む", () => {
    const view = new Map([["t", "c"]]);
    expect(viewState({ mode: "edit", view }, "t")).toBe("c");
    expect(viewState({ mode: "publish", view }, "t")).toBeUndefined();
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

  it("resolvePublished は、renderPublished が描く木を返す", () => {
    expect(resolvePublished(snapshot, { registry }).slots.main!.map((n) => n.type)).toEqual(["t:text"]);
    expect(resolvePublished(snapshot, { registry, template: "notice" }).slots.main!.map((n) => n.type)).toEqual(["t:text", "t:banner"]);
    expect(() => resolvePublished({ ...snapshot, format: "tajushin/99" } as never, { registry })).toThrow();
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

  it("context は描き方にも RenderContext.context で渡す（省けば渡さない）", async () => {
    const seen = createHtmlRenderer({
      "t:page": ({ ctx }) => `<main data-device="${escapeHtml(String(ctx.context?.device))}"></main>`,
      "t:text": () => "",
    });
    expect(await renderPublished(snapshot, { registry, renderer: seen, context: { device: "sp" } })).toBe('<main data-device="sp"></main>');
    expect(await renderPublished(snapshot, { registry, renderer: seen })).toBe('<main data-device="undefined"></main>');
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

  it("編集モードで畳む Node は、描き方を呼ばずに名札と印の行を描く（公開モードでは畳まない）", async () => {
    const tree = resolve(root, { registry });
    const pc = tree.slots.main![0]!.key;
    const collapsed = new Map([[pc, { label: "テキスト", note: "PC <のみ>" }]]);
    const html = await renderer.renderToString(tree, { mode: "edit", collapsed });
    expect(html).toContain(`<!--tj:${pc}--><template data-tajushin-collapsed><div data-tajushin-collapsed style="`);
    expect(html).toContain("テキスト</span>");
    expect(html).toContain("PC &lt;のみ&gt;</span></div></template><!--/tj:");
    expect(html).not.toContain("<p>PC</p>");
    expect(html).toContain("<p>SP</p>");
    expect(await renderer.renderToString(tree, { mode: "publish", collapsed })).toContain("<p>PC</p>");
  });

  it("編集モードでは、条件にかかわらず <template> に入れずに描く", async () => {
    const html = await renderer.renderToString(resolve(root, { registry }), { mode: "edit" });
    expect(html).not.toContain("<template");
    expect(html).toContain("<p>PC</p>");
    expect(html).toContain("<p>SP</p>");
  });
});

describe("renderPart（フレームワークの木に、HTML の描き方の部分を混ぜる）", () => {
  const leaf = (key: string, type: string, props: ResolvedNode["props"] = {}): ResolvedNode => ({ key, id: key, type, props, slots: {} });
  const html = createHtmlRenderer({
    "t:grid": ({ slots, parent, index }) => `<div class="grid" data-at="${parent?.key ?? "-"}#${index ?? "-"}">${slots.cells}</div>`,
    "t:cell": ({ slots }) => `<div class="cell">${slots.content}</div>`,
    // Slot が 2 つ。2 つ目の Slot は 1 つ目を描き終えてから描くので、後ろのマスの穴が先に入る
    "t:two": ({ slots }) => `<div class="two">${slots.a}${slots.b}</div>`,
    "t:text": ({ props }) => `<p>${escapeHtml(String(props.text))}</p>`,
  });
  const grid: ResolvedNode = {
    key: "g",
    id: "g",
    type: "t:grid",
    props: {},
    slots: {
      cells: [
        { ...leaf("c1", "t:two"), slots: { a: [leaf("t1", "t:text", { text: "<!--x-->" })], b: [leaf("v1", "vue:card")] } },
        { ...leaf("c2", "t:cell"), slots: { content: [leaf("v2", "vue:card")] } },
      ],
    },
  };
  const framework = (node: ResolvedNode): boolean => node.type.startsWith("vue:");
  const shown = (pieces: (string | { key: string })[]): string => pieces.map((p) => (typeof p === "string" ? p : `[${p.key}]`)).join("");

  it("フレームワークの型の子孫は描かずに穴を入れ、穴は HTML の中の順に並べる。ルートには親と位置を渡す", async () => {
    const part = await html.renderPart(grid, { mode: "publish" }, { framework, place: { parent: leaf("root", "vue:page"), index: 2 } });
    expect(shown(part.split())).toBe(
      '<div class="grid" data-at="root#2"><div class="two"><p>&lt;!--x--&gt;</p>[v1]</div><div class="cell">[v2]</div></div>',
    );
  });

  it("編集モードでは HTML の描き方の Node だけをマーカーで囲む（穴の Node のマーカーは、フレームワークの側が出す）", async () => {
    const part = await html.renderPart(grid, { mode: "edit" }, { framework });
    expect(part.html.startsWith('<!--tj:g--><div class="grid" data-at="-#-">')).toBe(true);
    expect(part.html).toContain("<!--tj:c2-->");
    expect(part.html).not.toContain("<!--tj:v1-->");
    expect(shown(part.split())).toContain('<div class="cell">[v2]</div><!--/tj:c2-->');
  });

  it("穴に見せかけたコメントは穴にしない（穴の印は描くたびに変わる）", async () => {
    const a = await html.renderPart(grid, { mode: "publish" }, { framework });
    const b = await html.renderPart(grid, { mode: "publish" }, { framework });
    const comment = /<!--(tj-hole:[^>]*)-->/.exec(a.html)![1]!;
    expect(a.holeOf(comment)).toBe("v1");
    expect(b.holeOf(comment)).toBeNull();
    expect(a.holeOf("tj-hole:v1")).toBeNull();
  });
});

describe("フレームワークの部品が使う補助", () => {
  const card = defineType({
    type: "t:card",
    version: 1,
    groups: ["block"],
    props: {
      title: { kind: "string", label: "見出し", default: "無題" },
      count: { kind: "number", label: "数", default: 3, min: 1, max: 5 },
      tone: { kind: "enum", label: "色", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], default: "a" },
      body: { kind: "richText", label: "本文", format: "html-block", default: "" },
    },
    slots: {},
    editor: { label: "カード" },
  });

  it("componentProps は、定義に合わない値と無い値を既定にし、リッチテキストを形式の許可リストに通す", () => {
    const body = '<p>a<script>x()</script><strong onclick="y()">b</strong></p>';
    const props = componentProps(card, { count: 9, tone: "b", body }, { mode: "publish" });
    expect(props).toEqual({ title: "無題", count: 3, tone: "b", body: sanitizeText(body, HTML_BLOCK_FORMAT, "publish") });
    expect(props.body).not.toMatch(/script|onclick/);
    expectTypeOf(props.tone).toEqualTypeOf<"a" | "b">();
    expectTypeOf(props.count).toEqualTypeOf<number>();
    expectTypeOf(props.title).toEqualTypeOf<string>();
  });

  it("componentProps は、URL と画像をスクリプトの動かない URL に絞る", () => {
    const linked = defineType({
      ...card,
      type: "t:linked",
      props: { href: { kind: "url", label: "リンク先", default: "#" }, photo: { kind: "image", label: "写真", default: "" } },
    });
    expect(componentProps(linked, { href: "javascript:alert(1)", photo: "javascript:alert(1)" }, { mode: "publish" })).toEqual({ href: "#", photo: "" });
    expect(componentProps(linked, { href: "/a?b", photo: "/p.png" }, { mode: "publish" })).toEqual({ href: "/a?b", photo: "/p.png" });
  });

  it("componentProps は、リッチテキストの形式が無ければ例外を投げる", () => {
    const odd = defineType({ ...card, type: "t:odd", props: { body: { kind: "richText", label: "本文", format: "t:none", default: "" } } });
    expect(() => componentProps(odd, {}, { mode: "edit" })).toThrow('"t:none"');
  });

  it("attributesHtml は値をエスケープし、空の値は名前だけにする。開始タグに書けない名前は例外を投げる", () => {
    expect(attributesHtml({ "data-a": 'x"<y', "data-b": "" })).toBe(' data-a="x&quot;&lt;y" data-b');
    expect(() => attributesHtml({ "x onmouseover=alert(1) y": "" })).toThrow("属性の名前");
  });

  it("その場で編集する要素と Node の枠の属性は、編集モードでだけ表で返す", () => {
    expect(editablePropAttrs({ mode: "edit" }, "title")).toEqual({ "data-tj-prop": "title" });
    expect(editablePropAttrs({ mode: "edit" }, "title", "見出し")).toEqual({ "data-tj-prop": "title", "data-tajushin-placeholder": "見出し" });
    expect(editablePropAttrs({ mode: "publish" }, "title", "見出し")).toEqual({});
    expect(nodeFrameAttrs({ mode: "edit" })).toEqual({ "data-tj-frame": "" });
    expect(nodeFrameAttrs({ mode: "publish" })).toEqual({});
  });
});

describe("syncAttributes", () => {
  /** 属性の読み書きだけを持つ要素（テストは DOM の無い node で走る） */
  const element = () => {
    const attrs = new Map<string, string>();
    return {
      attrs,
      getAttribute: (name: string) => attrs.get(name) ?? null,
      setAttribute: (name: string, value: string) => void attrs.set(name, value),
      setAttributeNS: (_ns: string, name: string, value: string) => void attrs.set(name, value),
      removeAttribute: (name: string) => void attrs.delete(name),
    };
  };
  const attr = (name: string, value: string) => ({ name, value, ns: null });

  it("前に付けた属性と比べて、外れた属性を外し、変わった属性だけを付け直す", () => {
    const el = element();
    const target = el as unknown as Element;
    syncAttributes(target, [attr("class", "disc"), attr("aria-expanded", "false"), attr("title", "a")]);
    // 描いた後で、動き（開閉）が属性を変えた
    el.attrs.set("aria-expanded", "true");
    el.attrs.set("class", "disc disc--open");
    // 描いたものが同じなら、描き直しても動きが変えた属性は戻さない。描いたものが変わった属性は付け直し、外れた属性は外す
    syncAttributes(target, [attr("class", "disc"), attr("aria-expanded", "false"), attr("title", "b")]);
    expect(Object.fromEntries(el.attrs)).toEqual({ class: "disc disc--open", "aria-expanded": "true", title: "b" });
    syncAttributes(target, [attr("class", "disc"), attr("aria-expanded", "false")]);
    expect(el.attrs.has("title")).toBe(false);
  });
});
