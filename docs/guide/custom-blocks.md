# カスタムブロック

サイトのブロック（カスタムブロック）を足す・基本ブロックを元に作る・ブロックセットにまとめる方法。
基本ブロックセットそのものの使い方は[基本ブロックセット](/guide/blocks)にある。

## ブロックを書く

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
  同じ型名で props を足すだけなら、版は上げない（[型を変えるとき](/guide/definition#version)）。
- `adjust`・`maxNesting` など、書かなかったものは元のものを使う。結果は `defineType` と同じく検査する。
- 結果の `baseType` に派生元の型名が入る。入れ子の数（`maxNesting`）は、派生元と派生の型を合わせて数える。

描き方（`〜Component(def, regions)`）:

- 値の検査（範囲・選択肢）には、渡した Definition を使う。派生で範囲を狭めたり選択肢を変えたりしても、描き方と食い違わない。
- 描き方が使う props の種類を変えると（数値を文字列にしたなど）、描き方を作るときに例外を投げる。
- 区画は、上書きしたものだけが変わる。上書きしない区画は元の描き方のまま。

### 区画

区画の関数は `(args, base) => HTML` の形で、`base` は元の描き方が作ったその区画の HTML、返した HTML が区画の位置に入る。
`base` を包む・前後に足すことはできるが、`base` の中は変えない（その場で編集する要素や、中のブロックのマーカーを含むため）。

| 区画 | ブロック | `base` | 返した HTML が入る場所 |
| --- | --- | --- | --- |
| `attrs` | 全ブロック | （関数は属性の表を返す） | 一番外の要素に属性を足す。`class`・`style` は元の値の後ろに足し、ほかは置き換える（タブのパネルは、公開時も編集時もパネルの入れ物 `tajushin-tabs__section` に足す） |
| `wrap` | 全ブロック（タブのパネルを除く） | ブロック全体 | ブロックの位置。包んだ一番外の要素がブロックになる（余白の `tajushin-block` が付く）。タブのパネルは、タブの切り替えと CSS がパネルの入れ物をタブの直の子として探すので、包めない |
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

### 例: デモの装飾見出し

デモの「装飾見出し」（`demo:accent-heading`）は見出しの派生。線の色（`accent`）と、見出しの上の小さな文字（`eyebrow`）の props を足し、
`attrs` で装飾のクラスと線の色（CSS の変数）を、`content` で見出しの文字の前に小さな文字を足している。
小さな文字もその場で編集できるよう、`editable(ctx, キー, 文言)` を付けて描く（編集時は空でも出す）。

::: code-group
<<< @/../demo/site/accent-heading/definition.ts
<<< @/../demo/site/accent-heading/html.ts
<<< @/../demo/site/accent-heading/accent-heading.css
:::

## 丸ごと差し替える

基本ブロックと同じ型名（`tajushin:button` など）で自分の Definition と描き方を登録すると、そのブロックを丸ごと差し替えられる
（基本ブロックセットの配列からは除く）。保存済みの内容はその型名のまま読まれるので、props の互換は差し替えた側で保つ
（[型を変えるとき](/guide/definition#version)の、版を上げない変更にとどめる）。
互換を保てないなら、別の型名の派生にする。

## ブロックセットにまとめる

ブロックセットは「Definition の配列・描き方の表・CSS・公開ページの動き」の組。基本ブロックセットを元にするなら、
配列と表を足し引きしたものを、自分のモジュールから出せばよい。

```ts
// acme-blocks.ts
export const acmeBlocks = [...basicBlocks.filter((def) => def !== disclosure), callout, quote];
export const acmeBlockComponents = { ...basicBlockComponents, "acme:callout": calloutComponent, "acme:quote": quoteComponent };
```

### パレットに見出しを付ける

編集画面のパレットは、ブロックセットごとに見出しを付けたツリーで出す。`mountEditor` の `blockSets` に、
ブロックセット（`BlockSet`。名前・見出し・並べる順の Definition）を渡す。

```ts
import type { BlockSet } from "tajushin/core";
import { basicBlockSet } from "tajushin/blocks";

export const acmeBlockSet: BlockSet = { name: "acme:blocks", label: "ACME のブロック", blocks: [accentHeading, callout, quote] };

await mountEditor({
  // …
  blockSets: [acmeBlockSet, basicBlockSet],
});
```

パレットには、次の順に出す。

1. どのブロックセットにも入っていないブロック（見出しは「カスタムブロック」。`blockSets` を省いたときは「ブロック」）
2. `blockSets` のブロックセット（渡した順）
3. テンプレートが提供するブロック（見出しは `mountEditor` の `templateLabel`、省くとテンプレートの名前。
   [テンプレートのブロック](/preview/template-blocks#テンプレートが提供するブロック)）
4. 土台のブロックセット（`base: true`。基本ブロックセットの `basicBlockSet` など）

ブロックセットは見出しを付けて並べるためのもので、Registry には Definition を別に登録する
（`new Registry([page, ...acmeBlockSet.blocks, ...basicBlocks])`）。
