import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { createRenderer, defineAsyncComponent, defineComponent, h, nextTick, ref, type Component, type ExtractPropTypes } from "vue";
import { marginProps } from "../blocks/index";
import { defineType, type ResolvedNode } from "../core/index";
import { html } from "../renderer/index";
import { createVueRenderer, useTajushin, vueBlock, vueProps } from "./index";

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

const Card = defineComponent({
  props: { title: { type: String, required: true }, tone: { type: String, required: true }, body: { type: String, required: true } },
  setup(props) {
    const tj = useTajushin();
    return () =>
      h("article", { class: `card card--${props.tone}` }, [h("h3", tj.editable("title", "見出し"), props.title), h("div", { innerHTML: props.body })]);
  },
});
const List = defineComponent({ setup: (_, { slots }) => () => h("section", { class: "list" }, slots.items?.()) });
const Page = defineComponent({ setup: (_, { slots }) => () => h("main", slots.main?.()) });

const renderer = createVueRenderer({
  blocks: [vueBlock(page, Page), vueBlock(list, List), vueBlock(card, Card)],
  html: { "t:box": ({ slots }) => html`<div class="box">${slots.content ?? ""}</div>` },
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
        // HTML の描き方の中に Vue の部品
        node("b1", "t:box", {}, { content: [node("c2", "t:card", { title: "中", tone: "z" })] }),
      ],
    }),
  ],
});

/** Vue の断片の目印（<!--[--> <!--]-->）を除く */
const plain = (out: string): string => out.replace(/<!--\[-->|<!--\]-->/g, "");

describe("tajushin/vue（SSR）", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("編集モードで畳む Node は、Vue の部品で描く型でも行にし、中の子は描かない（HTML の描き方の中の部品も）", async () => {
    const collapsed = new Map([
      ["l1", { label: "並び", note: "SP のみ" }],
    ]);
    const out = plain(await renderer.renderToString(tree, { mode: "edit", collapsed }));
    expect(out).toContain("<!--tj:l1--><template data-tajushin-collapsed><div data-tajushin-collapsed");
    expect(out).toContain("SP のみ");
    expect(out).not.toContain("card");
    // HTML の描き方（t:box）の中の、Vue の部品で描く型
    const inBox = plain(await renderer.renderToString(tree, { mode: "edit", collapsed: new Map([["c2", { label: "カード", note: "PC のみ" }]]) }));
    expect(inBox).toContain('<div class="box"');
    expect(inBox).toContain("<!--tj:c2--><template data-tajushin-collapsed><div data-tajushin-collapsed");
    expect(inBox).not.toContain("<h3>中</h3>");
    expect(inBox).toContain("card--b"); // 畳まないカードは部品で描く
  });

  it("部品は useTajushin().context で、描いているページの文脈（RenderContext.context）を読める", async () => {
    const Device = defineComponent({
      setup() {
        const tj = useTajushin();
        return () => h("main", { "data-device": String(tj.context?.device) });
      },
    });
    const withDevice = createVueRenderer({ blocks: [vueBlock(page, Device)] });
    const root = node("root", "t:page");
    expect(plain(await withDevice.renderToString(root, { mode: "publish", context: { device: "sp" } }))).toBe('<main data-device="sp"></main>');
    expect(plain(await withDevice.renderToString(root, { mode: "edit" }))).toBe('<!--tj:root--><main data-device="undefined"></main><!--/tj:root-->');
  });

  it("公開モードでは、検査した props を部品に渡し、余白の属性を一番外の要素に付け、HTML の描き方の中にも部品を描く", async () => {
    const out = plain(await renderer.renderToString(tree, { mode: "publish" }));
    expect(out).toBe(
      "<main><section class=\"list\">" +
        '<article class="card card--b tajushin-block" style="--tajushin-margin-bottom:2rem;"><h3>無題</h3><div><p>x</p></div></article>' +
        '<div class="box"><article class="card card--a tajushin-block"><h3>中</h3><div></div></article></div>' +
        "</section></main>",
    );
  });

  it("部品が宣言していない props は渡さない（HTML の属性として出さない）", async () => {
    const out = await renderer.renderToString(tree, { mode: "publish" });
    expect(out).not.toMatch(/margin-?bottom="|marginBottom=/i);
  });

  it("編集モードでは、Vue の部品の Node をマーカーで囲み、その場で編集する要素に属性を付ける。HTML の描き方の Node は描き方がマーカーを出す", async () => {
    const out = plain(await renderer.renderToString(tree, { mode: "edit" }));
    expect(out.startsWith("<!--tj:root--><main><!--tj:l1--><section")).toBe(true);
    expect(out).toContain('<!--tj:c1--><article class="card card--b tajushin-block"');
    expect(out).toContain('<h3 data-tj-prop="title" data-tajushin-placeholder="見出し">無題</h3>');
    expect(out).toContain('<!--tj:b1--><div class="box"><!--tj:c2--><article');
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

  it("部品が mixins・extends で宣言した props も渡す", async () => {
    const Mixed: Component = {
      extends: { props: { title: String } },
      mixins: [{ props: { tone: String } }],
      render: (ctx: Record<string, unknown>) => h("p", `${String(ctx.title)}/${String(ctx.tone)}`),
    };
    const out = await createVueRenderer({ blocks: [vueBlock(page, Page), vueBlock(card, Mixed)] }).renderToString(
      node("root", "t:page", {}, { main: [node("c1", "t:card", { title: "題", tone: "b" })] }),
      { mode: "publish" },
    );
    expect(plain(out)).toContain(">題/b</p>");
  });

  it("宣言を読めない遅れて読み込む部品は、知らせたうえで props をすべて渡す。vueBlock の props に名前を書けば、それだけを渡す", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const one = node("root", "t:page", {}, { main: [node("c1", "t:card", { title: "遅れて" })] });
    const all = createVueRenderer({ blocks: [vueBlock(page, Page), vueBlock(card, defineAsyncComponent(async () => Card))] });
    expect(await all.renderToString(one, { mode: "publish" })).toContain("<h3>遅れて</h3>");
    expect(warn).toHaveBeenCalledOnce();
    warn.mockClear();
    const named = createVueRenderer({
      blocks: [vueBlock(page, Page), vueBlock(card, defineAsyncComponent(async () => Card), { props: ["title", "tone", "body"] })],
    });
    const out = await named.renderToString(one, { mode: "publish" });
    expect(out).toContain("<h3>遅れて</h3>");
    expect(out).not.toMatch(/margin-?top=/i);
    expect(warn).not.toHaveBeenCalled();
  });

  it("vueProps は、Definition から部品の props の宣言と型を作る", () => {
    const props = vueProps(card);
    expect(props.title).toEqual({ type: String, required: true });
    expect(props.marginTop).toEqual({ type: Number, required: true });
    expectTypeOf<ExtractPropTypes<typeof props>["tone"]>().toEqualTypeOf<"a" | "b">();
    expectTypeOf<ExtractPropTypes<typeof props>["marginTop"]>().toEqualTypeOf<number>();
  });
});

describe("tajushin/vue（Content）", () => {
  // DOM を使わずに部品を動かす Vue の描き方（何も作らない）。Content がいつ木を描き直すかだけを見る
  const { createApp } = createRenderer<object, object>({
    createElement: () => ({}),
    createText: () => ({}),
    createComment: () => ({}),
    setText() {},
    setElementText() {},
    insert() {},
    remove() {},
    patchProp() {},
    parentNode: () => null,
    nextSibling: () => null,
  });
  /** 描き方の非同期の準備（prepare）と、Vue の描き直しを待つ */
  const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await nextTick();
    }
  };

  it("中身の同じ context を描くたびに作り直して渡しても、木を描き直さない。中身が変われば描き直す", async () => {
    let renders = 0;
    const Device = defineComponent({
      setup() {
        const tj = useTajushin();
        return () => (renders++, h("main", String(tj.context?.device)));
      },
    });
    const withDevice = createVueRenderer({ blocks: [vueBlock(page, Device)] });
    const tick = ref(0);
    const device = ref("sp");
    const root = node("root", "t:page"); // 木は同じもの（木が変われば描き直すのが正しい）
    const Parent = defineComponent({
      // 親が描き直すたびに、context は中身の同じ新しいオブジェクトになる
      setup: () => () => (tick.value, h(withDevice.Content, { tree: root, context: { device: device.value } })),
    });
    createApp(Parent).mount({});
    await settle();
    const first = renders;
    expect(first).toBeGreaterThan(0);
    tick.value++;
    await settle();
    tick.value++;
    await settle();
    expect(renders).toBe(first);
    device.value = "pc";
    await settle();
    expect(renders).toBeGreaterThan(first);
  });
});
