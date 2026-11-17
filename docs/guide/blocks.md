# 基本ブロックセット

tajushin が用意するブロックの集まり。サイトはそのまま使うことも、元にしてカスタムブロックや自分のブロックセットを作ることもできる。
今は HTML の文字列で描く版（`createHtmlRenderer` に渡す描き方）だけがある。

## ブロックの一覧

並びはパレットの順。どのブロックにも「余白」の設定（[余白](#余白)）がある。props の内容は[デモの使い方](/guide/demo)にある。

| 型 | パレットの名前 | 区画（上書きできる部分） |
| --- | --- | --- |
| `tajushin:heading` | 見出し | 共通の区画・`content` |
| `tajushin:text` | テキスト | 共通の区画 |
| `tajushin:list` | リスト | 共通の区画 |
| `tajushin:image` | 画像 | 共通の区画・`image`・`caption` |
| `tajushin:button` | ボタン | 共通の区画・`label` |
| `tajushin:divider` | 区切り線 | 共通の区画・`title` |
| `tajushin:frame` | 枠線 | 共通の区画・`title`・`content` |
| `tajushin:disclosure` | ディスクロージャー | 共通の区画・`title`・`icon`・`content` |
| `tajushin:grid` | グリッド | 共通の区画 |
| `tajushin:grid-cell` | （グリッドのマス。パレットには出ない） | 共通の区画 |

区画は[派生のブロックを作る](#派生のブロックを作る)で使う。

## 読み込むもの

| 入口 | 中身 | 使う場所 |
| --- | --- | --- |
| `tajushin/blocks` | Definition（`basicBlocks` と各ブロック）、余白の props（`marginProps`・`commonMarginProps`） | 管理画面・公開ページ。Core にだけ依存する |
| `tajushin/blocks/html` | 描き方（`basicBlockComponents` と各ブロックの `〜Component`）、`blockComponent`・`commonMarginStyle` | 公開ページ・プレビュー |
| `tajushin/blocks/client` | 公開ページの動き（`enableBlocks`） | 公開ページ |
| `tajushin/blocks/blocks.css` | CSS | 公開ページ・プレビュー |
| `tajushin/blocks/<ブロック>` | 1 つのブロックの Definition と描き方（`tajushin/blocks/frame` など）。`/definition`・`/html` で片方だけも読める | ローカルでビルドするとき、使うブロックだけを読む |

ブロックは 1 つのフォルダ（`src/blocks/<ブロック>/`）に、Definition（`definition.ts`）・描き方（`html.ts`）・CSS・
公開ページの動き（あれば `client.ts`）をまとめている。

## そのまま使う

### Definition

ページ（ルート）の型はサイトが書き、基本ブロックセットの Definition と一緒に Registry に渡す。
ページには、全ブロック共通の余白の props（`commonMarginProps()`）を足す。

```ts
import { Registry, defineType } from "tajushin/core";
import { basicBlocks, commonMarginProps } from "tajushin/blocks";

export const page = defineType({
  type: "acme:page",
  version: 1,
  groups: [],
  props: commonMarginProps(),
  slots: { main: { kind: "blocks", accept: { groups: ["block"] }, label: "本文" } },
  editor: { label: "ページ" },
});

export const registry = new Registry([page, ...basicBlocks]);
```

基本ブロックはどれも `"block"` グループにあり、パレットに出る。入れ物（枠線・ディスクロージャー・グリッドのマス）も
`"block"` グループの型を置けるので、サイトのカスタムブロックも `"block"` グループにすれば中に置ける。

### Renderer

ページの描き方はサイトが書き、基本ブロックセットの描き方と一緒に `createHtmlRenderer` に渡す。
ページは、ブロックを並べる要素に `tajushin-slot` クラスを付け、全ブロック共通の余白を `commonMarginStyle(props, page)` で渡す
（ページの Definition を渡すと、その定義で値を検査する。共通の余白の範囲を変えたときのため）。

```ts
import { basicBlockComponents, commonMarginStyle } from "tajushin/blocks/html";
import { createHtmlRenderer, html } from "tajushin/renderer";
import { page } from "./definitions";

export const renderer = createHtmlRenderer({
  "acme:page": ({ props, slots }) =>
    html`<div class="tajushin-slot" style="${commonMarginStyle(props, page)}">${slots.main ?? ""}</div>`,
  ...basicBlockComponents,
});
```

### CSS

サイトの CSS より先に読み込む（サイトの CSS で上書きできるように）。Vite なら、サイトの CSS の先頭で `@import` するか、
スクリプトで import する。

```css
@import "tajushin/blocks/blocks.css";
```

### 公開ページの動き

ディスクロージャーの開閉は、公開ページで `enableBlocks` を呼ぶと動く。描く場所の要素で受けるので、描き直しても効く。
プレビュー（編集モード）では呼ばない（クリックはブロックの選択に使う。編集モードではディスクロージャーを開いて描く）。

```ts
import { enableBlocks } from "tajushin/blocks/client";

document.querySelector("#content")!.innerHTML = await renderer.renderToString(tree, { mode: "publish" });
enableBlocks(document.querySelector("#content")!);
```

<<< @/../src/blocks/disclosure/client.ts

### その場の編集

見出し・テキスト・リスト・キャプション・ボタンのラベル・線や開閉の見出しは、プレビューでその場で編集する。
Preview Agent に `tajushin/richtext` の `createRichTextEditors()` を足す（[Preview Agent を起動する](/guide/setup#preview-agent-を起動する)）。

## 余白

どのブロックも、上下左右の余白の props（`marginProps()`。単位は rem）を持つ。値が無い辺は、全ブロック共通の値（ページの props）を使う。
見出しの上だけは、型ごとの既定（1.5rem）を使う。

- 描き方は、ブロックの一番外側の要素に `tajushin-block` クラスと、値のある辺の CSS の変数（`--tajushin-margin-*`）を付ける。
  共通の値はページの要素の `--tajushin-common-margin-*` で、中のブロックへ受け継がれる。
- ページが `commonMarginProps()` を持たなければ、共通の値は既定（上 0・下 1.5rem・左右 0）になり、
  インスペクタの「全ブロックをこの余白に揃える」は出ない。
- `tajushin-slot` の中は縦並びの flex で、上下の余白は足し算になる。先頭のブロックの上の余白は 0 にする。
- 画面の幅が 600px 以下では、左右の余白を 0 にする。

## 見た目を変える

色は次の CSS の変数で決まる。既定は `:where(:root)`（詳細度 0）に書いてあるので、サイトは `:root` で自分の色を渡す。

| 変数 | 使うところ | 既定 |
| --- | --- | --- |
| `--tajushin-color-muted` | 薄い文字（キャプション・編集時の目印） | `#6b7280` |
| `--tajushin-color-line` | 線（ディスクロージャーの線、区切り線と枠線の CSS の既定、編集時の枠） | `#d1d5db` |
| `--tajushin-color-accent` | 強調（ボタン、フォーカスの枠） | `#2563eb` |
| `--tajushin-color-on-accent` | 強調の色の上の文字（メインのボタンの文字） | `#fff` |
| `--tajushin-color-background` | 線に重ねる見出しの背景（線を切る。ページの背景と同じ色にする） | `#fff` |

```css
/* デモのサイトの CSS */
:root {
  --tajushin-color-muted: var(--site-muted);
  --tajushin-color-line: var(--site-line);
  --tajushin-color-accent: var(--site-accent);
  --tajushin-color-on-accent: #fff;
  --tajushin-color-background: var(--site-bg);
}
```

ほかは、クラス（`tajushin-` で始まる）に CSS を足して変える。セレクタはどれもクラス 1〜2 個の低い詳細度にしてあるので、
同じ詳細度で後から書けば上書きできる。設定の値（線の太さ・グリッドの列の幅など）は描き方が style の CSS の変数で渡す。

- 狭い画面の切り替え（600px）はメディアクエリに書いてあり、変数では変えられない。変えるなら、サイトの CSS で上書きする。
- ディスクロージャーの開閉のアニメーションの長さは `--tajushin-disclosure-duration`（既定 0.3s）。
  OS の「アニメーションを減らす」に従わせるなら、`@media (prefers-reduced-motion: reduce)` の中で `0s` にする。
- 線に重ねる見出しの背景は、`--tajushin-frame-title-background`・`--tajushin-divider-title-background` で個別に変えられる。
- 編集時に空の要素に出す目印（「（空の見出し）」など）は、描き方が `data-tajushin-placeholder` 属性で文言を渡し、
  `[data-tajushin-placeholder]:empty::before` が出す。カスタムブロックも `editable(ctx, キー, 文言)`（`tajushin/blocks/html`）で同じ目印を出せる。

## カスタムブロックを足す

自分の名前空間（`acme:` など）の型を `defineType` で書き、配列に足す。配列の位置がパレットの順になる。
`tajushin:` は基本ブロックセットの名前空間なので、カスタムブロックには使わない。

描き方は `blockComponent(def, render, regions)` で作ると、基本ブロックと同じ余白（Definition に `marginProps()` があるとき）と、
共通の区画（`attrs`・`wrap`）が付く。HTML は `` html`…` `` で組み立てると、差し込んだ値がエスケープされる。

```ts
import { defineType } from "tajushin/core";
import { marginProps } from "tajushin/blocks";
import { blockComponent } from "tajushin/blocks/html";
import { html, propString } from "tajushin/renderer";

export const quote = defineType({
  type: "acme:quote",
  version: 1,
  groups: ["block"],
  props: {
    text: { kind: "string", label: "引用", default: "", multiline: true },
    cite: { kind: "string", label: "出典", default: "" },
    ...marginProps(),
  },
  slots: {},
  editor: { label: "引用" },
});

export const quoteComponent = blockComponent(quote, ({ props }) =>
  html`<blockquote class="acme-quote"><p>${propString(props.text)}</p><cite>${propString(props.cite)}</cite></blockquote>`,
);

// Registry と Renderer に足す
new Registry([page, ...basicBlocks, quote]);
createHtmlRenderer({ "acme:page": …, ...basicBlockComponents, "acme:quote": quoteComponent });
```

## 基本ブロックを外す

使わないブロックは、配列から除く。グリッド（`grid`）とマス（`gridCell`）は一緒に外す。
マスだけを外すと、グリッドがマスを作れないので、`Registry` が例外を投げる。

```ts
import { basicBlocks, disclosure, grid, gridCell } from "tajushin/blocks";

const blocks = basicBlocks.filter((def) => ![disclosure, grid, gridCell].includes(def));
new Registry([page, ...blocks]);
```

描き方の表（`basicBlockComponents`）は、そのままでよい（使わない型の描き方は呼ばれない）。

## 派生のブロックを作る

基本ブロックを元に、props を足したり既定を変えたりした型を作れる。Definition は `extendType`、描き方は
そのブロックの `〜Component` に、作った Definition と上書きする区画を渡す。

```ts
import { extendType } from "tajushin/core";
import { frame } from "tajushin/blocks";
import { frameComponent } from "tajushin/blocks/html";

export const callout = extendType(frame, {
  type: "acme:callout",
  props: { tone: { kind: "enum", label: "種類", options: [/* … */], default: "info" } },
  editor: { label: "お知らせ枠" },
});

export const calloutComponent = frameComponent(callout, {
  attrs: ({ props }) => ({ class: `acme-callout acme-callout--${props.tone}` }),
  title: (args, base) => html`<span class="acme-callout__mark"></span>${base}`,
});
```

`extendType(base, ext)`:

- `type` は必須。props・slots は元のものに足す（同じキーなら置き換える）。元の props は消せない
  （描き方・グリッドのマスの数・リストの種類の変換が、props の名前に頼っているため）。
- 足した props は、インスペクタで元の props の後ろに並ぶ。置き換えた props は元の位置のまま。
- `version` を省くと、別の型名なら 1（新しい型の版の始まり）、同じ型名なら元の版になる。
- `adjust`・`maxNesting` など、書かなかったものは元のものを使う。結果は `defineType` と同じく検査する。

描き方（`〜Component(def, regions)`）:

- 値の検査（範囲・選択肢）には、渡した Definition を使う。派生で範囲を狭めたり選択肢を変えたりしても、描き方と食い違わない。
- 描き方が使う props の種類を変えると（数値を文字列にしたなど）、描き方を作るときに例外を投げる。
- 区画は、上書きしたものだけが変わる。上書きしない区画は元の描き方のまま。

### 区画

区画の関数は `(args, base) => HTML` の形で、`base` は元の描き方が作ったその区画の HTML、返した HTML が区画の位置に入る。
`base` を包む・前後に足すことはできるが、`base` の中は変えない（その場で編集する要素や、中のブロックのマーカーを含むため）。

| 区画 | ブロック | `base` | 返した HTML が入る場所 |
| --- | --- | --- | --- |
| `attrs` | 全ブロック | （関数は属性の表を返す） | 一番外の要素に属性を足す。`class`・`style` は元の値の後ろに足し、ほかは置き換える |
| `wrap` | 全ブロック | ブロック全体 | ブロックの位置。包んだ一番外の要素がブロックになる（余白の `tajushin-block` が付く） |
| `content` | 見出し | 見出しの文字の要素 | `h1`〜`h6` の中 |
| `image` | 画像 | `img`（編集時、画像が無ければ「画像を選んでください」の枠） | `figure` の中 |
| `caption` | 画像 | `figcaption`（公開時、空なら空） | `figure` の中、画像の後ろ |
| `label` | ボタン | ラベルの要素 | リンク（`a`）の中 |
| `title` | 区切り線・枠線 | 見出しの文字の要素 | 線に重ねる見出しの入れ物（`tajushin-line-title`）の中 |
| `title` | ディスクロージャー | 見出しの文字の要素 | 開閉のボタンの中、印の前 |
| `icon` | ディスクロージャー | 開閉の印の要素 | 開閉のボタンの中、見出しの後ろ |
| `content` | 枠線・ディスクロージャー | 中のブロックの HTML（編集時、空なら「中身なし」の目印） | 枠の中・開いたときに見える部分の中 |

- 公開時に何も出さないブロック（文字の無い見出し、画像の無い画像など）は、区画も呼ばない。
- テキストとリストは、要素そのものがその場で編集する要素なので、共通の区画だけを持つ。
- 区画は公開する API なので、名前と `base` の中身は変えないようにする。

### 例: デモのお知らせ枠

デモの「お知らせ枠」（`demo:callout`）は枠線の派生。種類（お知らせ・注意）の props を足し、線の色と角丸の既定を変え、
`attrs` で種類のクラスを、`title` で見出しの前の印を足している。

::: code-group
<<< @/../demo/site/callout/definition.ts
<<< @/../demo/site/callout/html.ts
<<< @/../demo/site/callout/callout.css
:::

## 丸ごと差し替える

基本ブロックと同じ型名（`tajushin:button` など）で自分の Definition と描き方を登録すると、そのブロックを丸ごと差し替えられる
（基本ブロックセットの配列からは除く）。保存済みの内容はその型名のまま読まれるので、props の互換は差し替えた側で保つ。
互換を保てないなら、別の型名の派生にする。

## 自分のブロックセットを作る

ブロックセットは「Definition の配列・描き方の表・CSS・公開ページの動き」の組。基本ブロックセットを元にするなら、
配列と表を足し引きしたものを、自分のモジュールから出せばよい。

```ts
// acme-blocks.ts
export const acmeBlocks = [...basicBlocks.filter((def) => def !== disclosure), callout, quote];
export const acmeBlockComponents = { ...basicBlockComponents, "acme:callout": calloutComponent, "acme:quote": quoteComponent };
```
