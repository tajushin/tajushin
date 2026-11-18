import { basicBlockComponents, commonMarginStyle } from "tajushin/blocks/html";
import { createHtmlRenderer, html } from "tajushin/renderer";
import { accentHeadingComponent } from "./accent-heading/html";
import { calloutComponent } from "./callout/html";
import { page } from "./definitions";
import { templateBlockComponents } from "./template-blocks";

// サイトが用意する Renderer。公開画面とプレビューで同じものを使う。
// ブロックの描き方は基本ブロックセットのもの（tajushin/blocks/html）。サイトが書くのは、ページとカスタムブロックの描き方だけ。
// このファイル（と、ここから読み込む描き方）を保存すると、HMR で公開画面とプレビューの両方が描き直される

export const renderer = createHtmlRenderer({
  // ページ。本文の要素に tajushin-slot（ブロックを縦に並べる入れ物）を付け、全ブロック共通の余白を CSS の変数で渡す
  [page.type]: ({ props, slots }) =>
    html`<div class="tajushin-slot" style="${commonMarginStyle(props, page)}">${slots.main ?? ""}</div>`,

  ...basicBlockComponents,

  // 基本ブロックの派生（装飾見出し・お知らせ枠）
  "demo:accent-heading": accentHeadingComponent,
  "demo:callout": calloutComponent,

  // テンプレートのブロック（そのテンプレートで開いたときだけ描かれる）
  ...templateBlockComponents,
});
