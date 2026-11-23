import { afterEach, describe, expect, it, vi } from "vitest";
import { defineType, type ResolvedNode } from "../core/index";
import { html } from "../renderer/index";
import { createSvelteRenderer, svelteBlock } from "./index";
import Card from "./test/Card.svelte";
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
    vi.doUnmock("esm-env");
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

  it("renderToString は、ブラウザ向けのバンドルでは使えない（部品がブラウザ用にコンパイルされるため）", async () => {
    // esm-env の BROWSER は、バンドラの条件（browser）で決まる。ここでは読み込み直して、ブラウザ向けのときを作る
    vi.resetModules();
    vi.doMock("esm-env", () => ({ BROWSER: true, DEV: false, NODE: false }));
    const { createSvelteRenderer: create } = await import("./index");
    await expect(create({ blocks: [] }).renderToString(tree, { mode: "edit" })).rejects.toThrow("サーバでだけ");
  });
});
