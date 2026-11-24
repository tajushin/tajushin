import { afterEach, describe, expect, it, vi } from "vitest";
import { defineType, type ResolvedNode } from "../core/index";
import { html } from "../renderer/index";
import { createSvelteRenderer, svelteBlock } from "./index";
import Card from "./test/Card.svelte";
import Device from "./test/Device.svelte";
import Head from "./test/Head.svelte";
import List from "./test/List.svelte";
import Page from "./test/Page.svelte";
import { card, list, page } from "./test/definitions";

// SSR（renderToString）で描いた結果を見る（テストは node で走るので、部品はサーバ用にコンパイルされる）。
// クライアントで描く（mount）ほうは、ブラウザで確かめる

const renderer = createSvelteRenderer({
  blocks: [svelteBlock(page, Page), svelteBlock(list, List), svelteBlock(card, Card)],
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
        // HTML の描き方の中に Svelte の部品
        node("b1", "t:box", {}, { content: [node("c2", "t:card", { title: "中", tone: "z" })] }),
      ],
    }),
  ],
});

/** Svelte が SSR の出力に入れるハイドレーションの目印（<!--[-1--> <!--]--> <!----> と、{@html} の中身のハッシュ）を除く */
const plain = (out: string): string => out.replace(/<!--(?:\[[-!]?\d*|\]|[a-z0-9]*)-->/g, "");

describe("tajushin/svelte（SSR）", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.doUnmock("svelte/server");
  });

  it("編集モードで畳む Node は、Svelte の部品で描く型でも行にし、中の子は描かない（HTML の描き方の中の部品も）", async () => {
    const collapsed = new Map([
      ["l1", { label: "並び", note: "SP のみ" }],
    ]);
    const out = plain(await renderer.renderToString(tree, { mode: "edit", collapsed }));
    expect(out).toContain("<!--tj:l1--><template data-tajushin-collapsed><div data-tajushin-collapsed");
    expect(out).toContain("SP のみ");
    expect(out).not.toContain("card");
    // HTML の描き方（t:box）の中の、Svelte の部品で描く型
    const inBox = plain(await renderer.renderToString(tree, { mode: "edit", collapsed: new Map([["c2", { label: "カード", note: "PC のみ" }]]) }));
    expect(inBox).toContain('<div class="box"');
    expect(inBox).toContain("<!--tj:c2--><template data-tajushin-collapsed><div data-tajushin-collapsed");
    expect(inBox).not.toContain("<h3>中</h3>");
    expect(inBox).toContain("card--b"); // 畳まないカードは部品で描く
  });

  it("部品は useTajushin().context で、描いているページの文脈（RenderContext.context）を読める", async () => {
    const withDevice = createSvelteRenderer({ blocks: [svelteBlock(page, Device)] });
    const root = node("root", "t:page");
    expect(plain(await withDevice.renderToString(root, { mode: "publish", context: { device: "sp" } }))).toBe('<main data-device="sp"></main>');
    expect(plain(await withDevice.renderToString(root, { mode: "publish" }))).toBe('<main data-device="undefined"></main>');
  });

  it("公開モードでは、検査した props と Slot の子を部品に渡し、HTML の描き方の中にも部品を描く。HTML の部分はそのまま入る", async () => {
    const out = plain(await renderer.renderToString(tree, { mode: "publish" }));
    expect(out).toBe(
      '<main><section class="list">' +
        '<article class="card card--b tajushin-block" style="--tajushin-margin-bottom: 2rem"><h3>無題</h3> <div><p>x</p></div></article>' +
        '<div class="box" title="a&amp;b &quot;c&quot;"><article class="card card--a tajushin-block"><h3>中</h3> <div></div></article></div>' +
        "</section></main>",
    );
  });

  it("編集モードでは、Svelte の部品の Node をマーカーで囲み、その場で編集する要素に属性を付ける。HTML の描き方の Node は描き方がマーカーを出す", async () => {
    const out = plain(await renderer.renderToString(tree, { mode: "edit" }));
    expect(out.startsWith("<!--tj:root--><main><!--tj:l1--><section")).toBe(true);
    expect(out).toContain('<!--tj:c1--><article class="card card--b tajushin-block"');
    expect(out).toContain('<h3 data-tj-prop="title" data-tajushin-placeholder="見出し">無題</h3>');
    expect(out).toContain('<!--tj:b1--><div class="box" title="a&amp;b &quot;c&quot;"><!--tj:c2--><article');
    expect(out).toContain("</article><!--/tj:c2--></div><!--/tj:b1-->");
    expect(out.endsWith("</section><!--/tj:l1--></main><!--/tj:root-->")).toBe(true);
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
    // 編集モードでは条件にかかわらず描く
    expect(await renderer.renderToString(conditional, { mode: "edit" })).toContain("隠す");
  });

  it("危ない出力（raw-html・script）を宣言した型は、Svelte の部品に割り当てられない", () => {
    const raw = defineType({ ...card, capabilities: ["raw-html"] });
    expect(() => createSvelteRenderer({ blocks: [svelteBlock(raw, Card)] })).toThrow("t:card: 危ない出力");
  });

  it("部品が <svelte:head> に入れたものは出力に入らず、同じ Renderer では一度だけ知らせる", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const withHead = createSvelteRenderer({ blocks: [svelteBlock(page, Page), svelteBlock(card, Head)] });
    const one = node("root", "t:page", {}, { main: [node("c1", "t:card", { title: "頭" })] });
    for (let i = 0; i < 2; i++) {
      const out = await withHead.renderToString(one, { mode: "publish" });
      expect(out).toContain("<p>頭</p>");
      expect(out).not.toContain("tj-test");
    }
    expect(warn).toHaveBeenCalledOnce();
  });

  it("renderToString がブラウザで失敗したら（部品がブラウザ用にコンパイルされている）、分かる言葉で知らせる。サーバでは元の例外のまま", async () => {
    // ブラウザ用にコンパイルした部品を svelte/server で描いたときの失敗を作る。モジュールを読み込み直す
    // （svelte/server だけが別のインスタンスになり、後のテストの部品と食い違う）ので、このファイルの最後に置く
    const failure = new TypeError("anchor.before is not a function");
    vi.resetModules();
    vi.doMock("svelte/server", () => ({
      render: () => {
        throw failure;
      },
    }));
    const { createSvelteRenderer: create } = await import("./index");
    await expect(create({ blocks: [] }).renderToString(tree, { mode: "edit" })).rejects.toBe(failure);
    vi.stubGlobal("document", {});
    await expect(create({ blocks: [] }).renderToString(tree, { mode: "edit" })).rejects.toThrow(
      expect.objectContaining({ message: expect.stringContaining("サーバでだけ"), cause: failure }),
    );
  });
});
