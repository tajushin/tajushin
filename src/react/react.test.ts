import { afterEach, describe, expect, it, vi } from "vitest";
import { createElement as h, type ReactNode } from "react";
import { marginProps } from "../blocks/index";
import { defineType, type ResolvedNode } from "../core/index";
import { html } from "../renderer/index";
import { createReactRenderer, reactBlock, styleObject, useTajushin, type ReactBlockProps } from "./index";

// SSR（renderToString）で描いた結果を見る。クライアントで描く（mount）ほうは、ブラウザで確かめる

const card = defineType({
  type: "t:card",
  version: 1,
  groups: ["block"],
  props: {
    title: { kind: "string", label: "見出し", default: "無題", inline: true },
    tone: { kind: "enum", label: "色", options: [{ value: "a", label: "A" }, { value: "b", label: "B" }], default: "a" },
    body: { kind: "richText", label: "本文", format: "html-block", default: "" },
    ...marginProps(),
  },
  slots: {},
  editor: { label: "カード" },
});
const list = defineType({
  type: "t:list",
  version: 1,
  groups: ["block"],
  props: {},
  slots: { items: { kind: "blocks", accept: { groups: ["block"] } } },
  editor: { label: "並び" },
});
const page = defineType({
  type: "t:page",
  version: 1,
  groups: [],
  props: {},
  slots: { main: { kind: "blocks", accept: { groups: ["block"] } } },
  editor: { label: "ページ" },
});

function Card({ title, tone, body }: ReactBlockProps<typeof card>): ReactNode {
  const tj = useTajushin();
  return h(
    "article",
    { ...tj.block, className: ["card", `card--${tone}`, tj.block.className].filter(Boolean).join(" ") },
    h("h3", tj.editable("title", "見出し"), title),
    h("div", { dangerouslySetInnerHTML: { __html: body } }),
  );
}
const List = ({ slots }: ReactBlockProps<typeof list>): ReactNode => h("section", { className: "list" }, slots.items);
const Page = ({ slots }: ReactBlockProps<typeof page>): ReactNode => h("main", null, slots.main);

const renderer = createReactRenderer({
  blocks: [reactBlock(page, Page), reactBlock(list, List), reactBlock(card, Card)],
  html: { "t:box": ({ slots }) => html`<div class="box" title="a&amp;b &quot;c&quot;">${slots.content ?? ""}</div>` },
});

const node = (key: string, type: string, props: ResolvedNode["props"] = {}, slots: ResolvedNode["slots"] = {}): ResolvedNode => ({
  key,
  id: key,
  type,
  props,
  slots,
});
const tree = node("root", "t:page", {}, {
  main: [
    node("l1", "t:list", {}, {
      items: [
        node("c1", "t:card", { tone: "b", body: '<p>x<script>y()</script></p>', marginBottom: 2 }),
        // HTML の描き方の中に React の部品
        node("b1", "t:box", {}, { content: [node("c2", "t:card", { title: "中", tone: "z" })] }),
      ],
    }),
  ],
});

describe("tajushin/react（SSR）", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("編集モードで畳む Node は、React の部品で描く型でも行にし、中の子は描かない（HTML の描き方の中の部品も）", async () => {
    const collapsed = new Map([
      ["l1", { label: "並び", note: "SP のみ" }],
    ]);
    const out = (await renderer.renderToString(tree, { mode: "edit", collapsed }));
    expect(out).toContain("<!--tj:l1--><template data-tajushin-collapsed><div data-tajushin-collapsed");
    expect(out).toContain("SP のみ");
    expect(out).not.toContain("card");
    // HTML の描き方（t:box）の中の、React の部品で描く型
    const inBox = (await renderer.renderToString(tree, { mode: "edit", collapsed: new Map([["c2", { label: "カード", note: "PC のみ" }]]) }));
    expect(inBox).toContain('<div class="box"');
    expect(inBox).toContain("<!--tj:c2--><template data-tajushin-collapsed><div data-tajushin-collapsed");
    expect(inBox).not.toContain("<h3>中</h3>");
    expect(inBox).toContain("card--b"); // 畳まないカードは部品で描く
  });

  it("部品は useTajushin().context で、描いているページの文脈（RenderContext.context）を読める", async () => {
    const Device = (): ReactNode => h("main", { "data-device": String(useTajushin().context?.device) });
    const withDevice = createReactRenderer({ blocks: [reactBlock(page, Device)] });
    const root = node("root", "t:page");
    expect(await withDevice.renderToString(root, { mode: "publish", context: { device: "sp" } })).toBe('<main data-device="sp"></main>');
    expect(await withDevice.renderToString(root, { mode: "publish" })).toBe('<main data-device="undefined"></main>');
  });

  it("公開モードでは、検査した props と Slot の子を部品に渡し、HTML の描き方の中にも部品を描く。HTML の部分はそのまま入る", async () => {
    const out = await renderer.renderToString(tree, { mode: "publish" });
    expect(out).toBe(
      '<main><section class="list">' +
        '<article class="card card--b tajushin-block" style="--tajushin-margin-bottom:2rem"><h3>無題</h3><div><p>x</p></div></article>' +
        '<div class="box" title="a&amp;b &quot;c&quot;"><article class="card card--a tajushin-block"><h3>中</h3><div></div></article></div>' +
        "</section></main>",
    );
  });

  it("編集モードでは、React の部品の Node の前後にマーカーのコメントを出し（仮の要素を置き換える）、HTML の描き方の Node は描き方がマーカーを出す", async () => {
    const out = await renderer.renderToString(tree, { mode: "edit" });
    expect(out.startsWith("<!--tj:root--><main><!--tj:l1--><section")).toBe(true);
    expect(out).toContain('<!--tj:c1--><article class="card card--b tajushin-block"');
    expect(out).toContain('<h3 data-tj-prop="title" data-tajushin-placeholder="見出し">無題</h3>');
    expect(out).toContain('<!--tj:b1--><div class="box" title="a&amp;b &quot;c&quot;"><!--tj:c2--><article');
    expect(out).toContain("</article><!--/tj:c2--></div><!--/tj:b1-->");
    expect(out.endsWith("</section><!--/tj:l1--></main><!--/tj:root-->")).toBe(true);
    expect(out).not.toContain("tj-mark");
    expect(out).not.toContain("tj-raw");
  });

  it("公開モードでは、評価しなかった表示条件のあるブロックを描かない", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const conditional = node("root", "t:page", {}, {
      main: [{ ...node("c1", "t:card", { title: "隠す" }), when: [{ kind: "core:device", in: ["sp"] }] }, node("c2", "t:card", { title: "出す" })],
    });
    const out = await renderer.renderToString(conditional, { mode: "publish" });
    expect(out).not.toContain("隠す");
    expect(out).toContain("出す");
    expect(warn).toHaveBeenCalledOnce();
  });

  it("部品に渡すときにほかの意味で使う名前（slots・key・ref・Vue の ref_key・onVnode〜など）は、Definition の props に使えない", () => {
    for (const name of ["slots", "key", "class", "ref_key", "onVnodeMounted"]) {
      expect(() => defineType({ ...card, type: "t:bad", props: { [name]: { kind: "string", label: "x", default: "" } } })).toThrow(`"${name}"`);
    }
  });

  it("描いた内容が仮の要素に見せかけても、置き換えない（仮の要素には描くたびに変わる印がある）", async () => {
    const forged = createReactRenderer({
      blocks: [reactBlock(page, Page)],
      html: { "t:raw": () => '<p><tj-raw data-i="0"></tj-raw><tj-raw data-n="0000000000000000" data-i="0"></tj-raw></p>' },
    });
    const out = await forged.renderToString(node("root", "t:page", {}, { main: [node("r1", "t:raw")] }), { mode: "edit" });
    expect(out).toContain('<p><tj-raw data-i="0"></tj-raw><tj-raw data-n="0000000000000000" data-i="0"></tj-raw></p>');
    expect(out.match(/<!--tj:root-->/g)).toHaveLength(1);
  });

  it("styleObject は、CSS の変数の名前の大文字・小文字を保ち、ほかの名前は camelCase にする", () => {
    expect(styleObject("--accentColor: red; font-size: 2px; --tajushin-margin-top: 1rem")).toEqual({
      "--accentColor": "red",
      fontSize: "2px",
      "--tajushin-margin-top": "1rem",
    });
  });
});
