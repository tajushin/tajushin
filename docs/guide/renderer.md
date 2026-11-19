# Renderer を書く

型名ごとに、Node を HTML 文字列に描く関数を書き、`createHtmlRenderer` に渡す。
公開ページとプレビューで同じ Renderer を使う。基本ブロックセットの描き方は `basicBlockComponents` にまとまっている。

```ts
import { basicBlockComponents, blockComponent, commonMarginStyle } from "tajushin/blocks/html";
import { HTML_BLOCK_FORMAT, createHtmlRenderer, editableProp, html, propString, rawHtml, sanitizeText } from "tajushin/renderer";
import { page, quote } from "./definitions";

export const renderer = createHtmlRenderer({
  // slots には、子を描いた結果の HTML が slot 名ごとに入る。
  // ページは、ブロックを並べる要素に tajushin-slot を付け、全ブロック共通の余白を CSS の変数で渡す
  "demo:page": ({ props, slots }) =>
    html`<div class="tajushin-slot" style="${commonMarginStyle(props, page)}">${slots.main ?? ""}</div>`,

  ...basicBlockComponents,

  // カスタムブロック。blockComponent で作ると、基本ブロックと同じ余白・区画が付く（余白は marginProps() を持つときだけ）
  "demo:quote": blockComponent(quote, ({ props, ctx }) => {
    // 保存された HTML は、形式の許可リストに通してから出す（rawHtml で、エスケープしない HTML として差し込む）
    const text = rawHtml(sanitizeText(propString(props.text), HTML_BLOCK_FORMAT, ctx.mode));
    const kind = propString(props.kind) === "box" ? "box" : "plain";
    // 編集時は、その場で編集する要素に editableProp() を付ける。中身は値だけにする
    return html`<figure class="quote quote--${kind}">
      <blockquote${rawHtml(editableProp(ctx, "text"))}>${text}</blockquote>
      <figcaption${rawHtml(editableProp(ctx, "cite"))}>${propString(props.cite)}</figcaption>
    </figure>`;
  }),
});
```

`` html`…` `` は、差し込んだ値をエスケープして HTML を組み立てる（結果は `SafeHtml`）。`` html`…` `` の結果と `rawHtml()` で包んだ
文字列は、エスケープせずに差し込む。子を描いた結果（`slots`）も `SafeHtml` なので、そのまま差し込める。
描く関数は文字列か `SafeHtml` を返す。

守ること:

- **props の値のエスケープは描く関数の責任。** 文字列は `` html`…` `` に差し込む（か `escapeHtml` に通す）。
  URL は `safeUrl`、画像の URL（`img` の `src`）は `safeImageUrl` を通してから差し込む。
  リッチテキストは `sanitizeText(値, 形式, ctx.mode)`（形式は `HTML_BLOCK_FORMAT` など。[リッチテキストの形式](/guide/richtext#描き方で使う)）を
  通してから `rawHtml()` で差し込む。
- **その場で編集する要素には `editableProp(ctx, キー)` を付け、中身をその props の値だけにする。**
  編集 UI が中身を差し替えて編集するため、ほかの要素を混ぜない。`editableProp` は公開モードでは何も出さない。
- `ctx.mode` は `"publish"`（公開）か `"edit"`（プレビュー）。編集モードでは、本体が各 Node の前後に
  コメントのマーカー（`<!--tj:…-->`）を自動で出す。空のブロックも、編集モードでは選べるように要素を出しておく。
- 描き方を登録していない型は、公開モードでは何も出さず、編集モードでは目印を出す。
- 描き方には親の Node（`parent`。ルートには無い）も渡る。親の props や、兄弟の中の位置で描き分けるとき（タブのパネルが、
  タブの番号と見出しのレベルを知るときなど）に使う。

### 編集中だけの見え方

タブのどれを開いているかのように、保存する内容ではないが、編集画面で切り替えて描き直しても保ちたい状態は、
Preview Agent が持つ。描き方は `ctx.view` から読み、切り替える要素に印を付ける（どちらも `tajushin/renderer`）。

| 関数 | 内容 |
| --- | --- |
| `viewState(ctx, キー)` | キーの Node の状態（文字列）。公開モードと、まだ切り替えていないときは `undefined` |
| `viewSwitch(ctx, キー, 値)` | 押すとキーの Node の状態を値にする要素に付ける属性。編集モードでだけ出す |

`viewSwitch` を付けた要素を押すと、Agent が状態を変えて描き直し、その要素を描いた Node を選ぶ。
選んだ Node（パンくずで選んだものなど）が描かれていないときは、Agent が祖先の Node の `viewSwitch` を使って見えるようにする。
基本ブロックセットのタブは、タブの Node のキーに、開いているタブの番号を持たせている（`src/blocks/tabs/html.ts`）。

::: details demo/site/renderer.ts の全体
<<< @/../demo/site/renderer.ts
:::
