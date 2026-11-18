import { describe, expect, it } from "vitest";
import { Registry, defineType, extendType, resolve, type Node } from "../core/index";
import { createHtmlRenderer, html, type RenderContext } from "../renderer/index";
import * as frameFolder from "tajushin/blocks/frame";
import { basicBlocks, commonMarginProps, frame, grid, gridCell, heading, list, text } from "./index";
import {
  addAttributes,
  basicBlockComponents,
  blockComponent,
  commonMarginStyle,
  frameComponent,
  gridComponent,
  headingComponent,
  textComponent,
} from "./html";

const page = defineType({
  type: "t:page",
  version: 1,
  groups: [],
  props: commonMarginProps(),
  slots: { main: { kind: "blocks", accept: { groups: ["block"] } } },
  editor: { label: "ページ" },
});
const registry = new Registry([page, ...basicBlocks]);
const publish: RenderContext = { mode: "publish" };
const edit: RenderContext = { mode: "edit" };

/** ページに blocks を並べて描く */
async function renderPage(blocks: Node[], ctx: RenderContext, components = basicBlockComponents): Promise<string> {
  const root = registry.createNode("t:page");
  root.slots!.main = blocks;
  const renderer = createHtmlRenderer({ "t:page": ({ slots }) => slots.main ?? "", ...components });
  return renderer.renderToString(resolve(root, { registry }), ctx);
}

describe("基本ブロックセット", () => {
  it("どの型も、既定の props で公開・編集の両方を描ける", async () => {
    const blocks = basicBlocks.filter((def) => def.groups.includes("block")).map((def) => registry.createNode(def.type));
    for (const ctx of [publish, edit]) {
      const out = await renderPage(blocks, ctx);
      expect(out).not.toContain("描き方が登録されていない型");
    }
    expect(await renderPage(blocks, edit)).toContain('class="tajushin-grid__cell tajushin-grid__cell--empty"');
  });

  it("余白は、値のある辺と型ごとの既定の辺だけ CSS の変数にし、一番外の要素に tajushin-block を付ける", async () => {
    const out = await renderPage([registry.createNode(heading.type, { text: "見出し", level: "h2", marginBottom: 2 })], publish);
    expect(out).toBe(
      '<h2 class="tajushin-heading tajushin-block" style="--tajushin-margin-top: 1.5rem; --tajushin-margin-bottom: 2rem">' +
        '<span class="tajushin-heading__text">見出し</span></h2>',
    );
    // 範囲の外の値は使わない（共通の値に任せる）
    expect(await renderPage([registry.createNode(text.type, { marginBottom: 99 })], publish)).toContain(
      '<div class="tajushin-text tajushin-block"><p>',
    );
  });

  it("全ブロック共通の余白は、ページの props（無ければ既定）を CSS の変数にする。ページの Definition を渡せばその範囲で検査する", () => {
    expect(commonMarginStyle({ blockMarginBottom: 3 })).toBe(
      "--tajushin-common-margin-top: 0rem; --tajushin-common-margin-bottom: 3rem; --tajushin-common-margin-left: 0rem; --tajushin-common-margin-right: 0rem",
    );
    const common = commonMarginProps();
    const bottom = common.blockMarginBottom;
    if (bottom?.kind !== "number") throw new Error("blockMarginBottom が無い");
    const wide = defineType({ ...page, props: { ...common, blockMarginBottom: { ...bottom, max: 8 } } });
    expect(commonMarginStyle({ blockMarginBottom: 6 })).toContain("--tajushin-common-margin-bottom: 1.5rem");
    expect(commonMarginStyle({ blockMarginBottom: 6 }, wide)).toContain("--tajushin-common-margin-bottom: 6rem");
  });

  it("共通の値を使う辺の既定を変えた派生は、ページが共通の値を渡さないときにその既定を使う", async () => {
    const roomy = extendType(text, { type: "t:roomy", props: { marginBottom: { ...text.props.marginBottom, default: 3 } } });
    const props = { text: "<p>x</p>" };
    const out = await textComponent(roomy)({ node: { key: "k", id: "k", type: roomy.type, props, slots: {} }, props, slots: {}, ctx: publish });
    expect(String(out)).toContain('style="--tajushin-margin-bottom: var(--tajushin-common-margin-bottom, 3rem)"');
  });

  it("リストの種類の変換は DOM を使わない（項目 ↔ 用語。説明が消えるときは確かめる）", () => {
    expect(list.adjust!({ marker: "ul" }, { marker: "dl", items: '<li style="text-align: center">A<br>a</li><li>B</li>' })).toEqual({
      set: { entries: "<div><dt>A<br>a</dt></div><div><dt>B</dt></div>", items: "" },
    });
    const back = list.adjust!({ marker: "dl", entries: "<div><dt>A</dt><dd>x</dd><dd> </dd></div><div><dt>B</dt></div>" }, { marker: "ol" });
    expect(back).toEqual({ set: { items: "<li>A</li><li>B</li>", entries: "" }, confirm: "説明（1 件）が消え、用語が項目になります。" });
  });

  it("派生で列の数の上限を上げたグリッドは、幅の props の無い列を 1fr にする", async () => {
    const wide = extendType(grid, { type: "t:wide-grid", props: { columns: { ...grid.props.columns, max: 6 } } });
    const out = await gridComponent(wide)({ node: { key: "k", id: "k", type: wide.type, props: {}, slots: {} }, props: { columns: 6 }, slots: {}, ctx: publish });
    expect(String(out).match(/minmax\(0, 1fr\)/g)).toHaveLength(6);
  });

  it("派生で列の数の上限を上げたグリッドは、マスもその数まで作る", () => {
    const wide = extendType(grid, { type: "t:wide-grid", props: { columns: { ...grid.props.columns, max: 6 } } });
    const reg = new Registry([...basicBlocks, wide]);
    expect(reg.createNode(wide.type, { columns: 6, rows: 10 }).slots!.cells).toHaveLength(60);
  });

  it("ブロックのフォルダから、Definition と描き方を読み込める", () => {
    expect(frameFolder.frame).toBe(frame);
    expect(typeof frameFolder.frameComponent).toBe("function");
  });

  it("マス（fill の子）を外すと、Registry が例外を投げる", () => {
    expect(() => new Registry([page, ...basicBlocks.filter((def) => def !== gridCell)])).toThrow("tajushin:grid-cell");
  });
});

describe("区画の上書き", () => {
  it("attrs は一番外の要素に足し、wrap で包んだ外側にブロックの余白が付く", async () => {
    const component = textComponent(text, {
      attrs: () => ({ class: "note", "data-kind": "a&b", hidden: true, title: null }),
      wrap: (_args, base) => html`<section class="outer">${base}</section>`,
    });
    const out = await renderPage([registry.createNode(text.type, { text: "<p>x</p>" })], publish, {
      ...basicBlockComponents,
      [text.type]: component,
    });
    expect(out).toBe('<section class="outer tajushin-block"><div class="tajushin-text note" data-kind="a&amp;b" hidden><p>x</p></div></section>');
  });

  it("区画の base は元の描き方が作ったもの。編集時は、その場で編集する要素が base に入る", async () => {
    const component = headingComponent(heading, { content: (_args, base) => html`<i>#</i>${base}` });
    const out = await renderPage([registry.createNode(heading.type, { text: "A" })], edit, { [heading.type]: component });
    expect(out).toContain('<h2 class="tajushin-heading tajushin-block" style="--tajushin-margin-top: 1.5rem"><i>#</i><span class="tajushin-heading__text" data-tj-prop="text" data-tajushin-placeholder="（空の見出し）">A</span></h2>');
  });

  it("派生の型は、自分の Definition の範囲・選択肢で値を検査する", async () => {
    const thin = extendType(frame, {
      type: "t:thin-frame",
      props: { lineWidth: { ...frame.props.lineWidth, max: 2, default: 2 } },
    });
    const reg = new Registry([page, ...basicBlocks, thin]);
    const root = reg.createNode("t:page");
    root.slots!.main = [{ ...reg.createNode(thin.type), props: { ...reg.createNode(thin.type).props, lineWidth: 8 } }];
    const renderer = createHtmlRenderer({ "t:page": ({ slots }) => slots.main ?? "", [thin.type]: frameComponent(thin) });
    // 8 は枠線（1〜10）の範囲だが、派生（1〜2）の範囲の外なので、派生の既定（2）で描く
    expect(await renderer.renderToString(resolve(root, { registry: reg }), publish)).toContain("--tajushin-frame-width: 2px");
  });

  it("描き方が使う props の種類を変えた派生は、描き方を作るときに例外を投げる", () => {
    const broken = extendType(frame, { type: "t:broken", props: { padding: { kind: "string", label: "余白", default: "" } } });
    expect(() => frameComponent(broken)).toThrow('"padding"');
  });

  it("カスタムブロックも blockComponent で描けば、余白の props があるときだけ余白が付く", async () => {
    const plain = defineType({ type: "t:plain", version: 1, groups: ["block"], props: {}, slots: {}, editor: { label: "素" } });
    const component = blockComponent(plain, () => html`<p>plain</p>`);
    expect(String(await component({ node: { key: "k", id: "k", type: "t:plain", props: {}, slots: {} }, props: {}, slots: {}, ctx: publish }))).toBe(
      "<p>plain</p>",
    );
  });
});

describe("addAttributes", () => {
  it("class・style は後ろに足し、ほかの属性は置き換える。先頭が要素でなければそのまま", () => {
    expect(addAttributes('<div class="a" style="x: 1" id="o">t</div>', { class: "b", style: "y: 2", id: "n" })).toBe(
      '<div class="a b" style="x: 1; y: 2" id="n">t</div>',
    );
    expect(addAttributes("text <b>", { class: "b" })).toBe("text <b>");
    expect(() => addAttributes("<div>", { "on click": "x" })).toThrow("属性の名前");
  });

  it("ほかの属性の値の中の文字を、属性と取り違えない", () => {
    expect(addAttributes('<section aria-label="x style onfocus=alert(1) y">', { style: "--m: 1rem" })).toBe(
      '<section aria-label="x style onfocus=alert(1) y" style="--m: 1rem">',
    );
  });

  it("引用符の違い・大文字の名前・前のコメントがあっても、元の属性に足す", () => {
    expect(addAttributes("<!-- c --><div class='a \"q\"' CLASS2=x Style=x:1>", { class: "b", style: "y: 2" })).toBe(
      '<!-- c --><div class="a &quot;q&quot; b" CLASS2="x" Style="x:1; y: 2">',
    );
  });
});
