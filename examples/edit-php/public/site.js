// site.js — ページの型（Definition）と描き方（Renderer）。編集画面（editor.js）とプレビュー（page.js）が読む。
// 公開ページは、保存のときに書き出した HTML を読むだけなので、これを読まない
import { basicBlocks, commonMarginProps } from "tajushin/blocks";
import { basicBlockComponents, commonMarginStyle } from "tajushin/blocks/html";
import { Registry, defineType } from "tajushin/core";
import { createHtmlRenderer, html } from "tajushin/renderer";

/** ページ（ルート）の型。本文（main）に基本ブロックを並べる */
export const page = defineType({
  type: "shop:page",
  version: 1,
  groups: [],
  props: commonMarginProps(),
  slots: { main: { kind: "blocks", accept: { groups: ["block"] }, label: "本文" } },
  editor: { label: "ページ" },
});

export const registry = new Registry([page, ...basicBlocks]);

export const renderer = createHtmlRenderer({
  [page.type]: ({ props, slots }) =>
    html`<div class="tajushin-slot" style="${commonMarginStyle(props, page)}">${slots.main ?? ""}</div>`,
  ...basicBlockComponents,
});

/** まだ保存していないページを初めて開いたときの内容 */
export function createFirstPage() {
  const node = registry.createNode(page.type);
  node.slots.main.push(
    registry.createNode("tajushin:heading", { text: "お知らせ", level: "h2" }),
    registry.createNode("tajushin:text", { text: "<p>ここに書いた内容が、保存するとトップページに出ます。</p>" }),
  );
  return node;
}
