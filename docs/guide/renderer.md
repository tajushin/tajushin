# Renderer を書く

型名ごとに、Node を HTML 文字列に描く関数を書き、`createHtmlRenderer` に渡す。
公開ページとプレビューで同じ Renderer を使う。基本ブロックセットの描き方は `basicBlockComponents` にまとまっている。
Vue・React・Svelte の部品で描くときは [Vue の部品で描く](/guide/vue)・[React の部品で描く](/guide/react)・[Svelte の部品で描く](/guide/svelte) を見る（基本ブロックの描き方と混ぜて使える。React と Svelte は experimental）。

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
- `ctx.context` は、描いているページの文脈（日時・端末など）。公開モードでは `renderPublished` に渡した `context`、
  編集モードでは見せているプレビューの `context`（[プレビューを切り替える](/guide/open-editor#プレビューを切り替える)）。
  同じブロックを、端末ごとに違うマークアップで描くときに読む。値が無ければ（保存するときに描くなど）分からないものとして描く。
  ブロックを出す・出さないは[表示条件](/guide/conditions)で決め、ここでは決めない（テンプレート固有ブロックも、型の `when` で決める。
  [端末で骨格の違うテンプレート](/preview/template-blocks#端末で骨格の違うテンプレート)）。
- 編集モードで、見せているプレビューに出ないブロック（[畳む](/guide/conditions#プレビューに出ないブロックを畳む)もの）は、
  描き方を呼ばずに本体が名札だけの行を描く（中の子も描かない）。描き方の側ですることは無い。
- 描き方を登録していない型は、公開モードでは何も出さず、編集モードでは目印を出す。
- プレビューの選択・ホバーの枠は、描いたもの全体（マーカーの間）を包む箱になる。描いたものが離れた箱に分かれ、包むと広すぎるとき
  （タブのパネル。タブの文字と中身の間に、ほかのタブの文字がある）は、枠にする要素に `nodeFrame(ctx)` を付ける（公開モードでは何も出さない）。
- 描き方には、親の Node（`parent`）と、親の Slot の中の位置（`index`。0 から）も渡る（ルートには無い）。
  親の props や位置で描き分けるとき（タブのパネルが、タブの番号と見出しのレベルを知るときなど）に使う。

### 編集中だけの見え方

タブのどれを開いているかのように、保存する内容ではないが、編集画面で描き直しても保ちたい見え方は、Preview Agent が持つ。
Agent は、Node が選ばれるたびに祖先をたどり、親ごとに「最後に中を選んだ子」を覚えて、描くたびに `ctx.view` で渡す。
「元に戻す」「やり直す」で変わった Node の祖先も同じように覚える（選択は変えずに、変わったところを見せる）。
描き方は `viewState(ctx, 親のキー, 初めに見せる子のキー)`（`tajushin/renderer`。公開モードと、まだ中を選んでいないときは `undefined`）で、
その子のキーを読む。3 つ目の引数は省けるが、渡すと Agent は、初めに見せている子を選んだときに描き直さずに済む。

子を 1 つだけ見せる描き方は、これでどの子を見せるかを決めればよい。基本ブロックセットのタブは、最後に中を選んだパネルを開く
（`src/blocks/tabs/html.ts`）。タブの文字を押すとパネルが選ばれるので開き、閉じたタブの中のブロックをパンくずなどで選んでも、
そのタブが開く。

::: details demo/site/renderer.ts の全体
<<< @/../demo/site/renderer.ts
:::
