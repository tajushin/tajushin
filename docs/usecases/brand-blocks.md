# サイトの部品だけを使ってもらう

ブランドの見出しやお知らせ枠をサイトのブロックにし、編集する人にはそれを並べてもらう。
編集の自由を、サイトのデザインの範囲の中に収める。

<!-- デモのページへのリンクは、デモと同じサーバで読むとき（npm run dev・npm run build の dist/）に開ける。ドキュメントは /docs/usecases/ の下にあるので、../../ で戻る -->

## よくある状況

- 編集できるようにしたら、担当者ごとに見出しの色や大きさが変わり、ブランドのガイドラインから外れていった。
- 制作会社として、納品したサイトをお客様が編集するとデザインが崩れるのが心配で、編集できる範囲を広げられない。
- デザインシステムに見出し・お知らせ枠などの部品が決まっているのに、編集画面では汎用の部品しか選べない。

## tajushin でできること

- **基本ブロックを元に、サイトの部品を作れる。** `extendType` で基本ブロックに props を足したり既定を変えたりし、
  描き方は上書きしたい部分（区画）だけを書く。中身の編集・余白・入れ子のしくみは基本ブロックのものをそのまま使う
  （[派生のブロックを作る](/guide/custom-blocks#派生のブロックを作る)）。
- **選べる値をデザインの範囲に絞れる。** 派生のブロックでは、選択肢を変えたり範囲を狭めたりでき、描き方の検査も合わせて変わる。
  「お知らせ・注意」のように、色ではなく種類で選んでもらえば、色そのものはサイトの CSS が決める。
- **パレットをサイトの部品から並べられる。** パレットは、ブロックセットごとに見出しを付けて並べる。サイトの部品を先頭に、
  基本ブロックセットを一番下に出す。使わない基本ブロックは外せる（[パレットに見出しを付ける](/guide/custom-blocks#パレットに見出しを付ける)・
  [基本ブロックを外す](/guide/blocks#基本ブロックを外す)）。
- **文字の色もブランドの色にできる。** その場での編集のツールバーの色の候補を、サイトの色に差し替えられる
  （[リッチテキストの形式](/guide/richtext#装飾の見た目を変える)）。

::: info 図（NOW PRINTING）
![NOW PRINTING](/figures/now-printing.svg)

入れる図: パレットの「サイトのブロック」（装飾見出し・お知らせ枠）と、その下の「基本ブロックセット」。お知らせ枠の種類（お知らせ・注意）をインスペクタで選んでいるところ。
:::

## 試す

<a href="../../" target="_self">デモのトップ</a>は、サイトの部品（基本ブロックの派生の「装飾見出し」「お知らせ枠」）を主にしたページ。
「ページの中で編集」で開くと、パレットの先頭に「サイトのブロック」の見出しでこの 2 つが出る。
お知らせ枠を足し、種類を「お知らせ」から「注意」に変えると、背景色と見出しの前の印が変わる（[デモサイトのブロック](/guide/demo#デモサイトのブロック)）。

## 組み込み方

デモのお知らせ枠は、枠線（`tajushin:frame`）の派生。種類の props を足し、`attrs` で種類のクラスを、`title` で見出しの前の印を足している。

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

サイトの部品をブロックセットにまとめ、`mountEditor` の `blockSets` に渡すと、パレットに見出しを付けて先頭に出る。

```ts
const acmeBlockSet: BlockSet = { name: "acme:blocks", label: "ACME のブロック", blocks: [accentHeading, callout] };

await mountEditor({
  // …
  blockSets: [acmeBlockSet, basicBlockSet],
});
```

全体は[カスタムブロック](/guide/custom-blocks)にある（デモのコードは `demo/site/callout/`・`demo/site/accent-heading/`）。

## 気をつけること

- **派生では、元の props を消せない。** 枠線の派生なら、線の種類・太さ・色の設定はインスペクタに残る。選ばせたくない設定があるなら、
  派生ではなく、自分の名前空間の型として書く（[ブロックを書く](/guide/custom-blocks#ブロックを書く)）。
- **ツールバーの色の候補を変えても、標準の形式はどの色も許す。** 許す色そのものを絞るなら、サイトの形式を作り、
  色の装飾を `colorMark({ custom: false })`（役割とパレットの色だけを許す）にする（[形式を作る](/guide/richtext#形式を作る)）。
- **見た目はサイトの CSS が持つ。** ブロックの CSS はサイトの CSS と一緒に置き、公開ページと編集画面のプレビューの両方で読み込む。
  片方だけで読むと、編集画面で見た見え方と公開ページがずれる。

## 使っている機能

- [カスタムブロック](/guide/custom-blocks)（[派生のブロックを作る](/guide/custom-blocks#派生のブロックを作る)・[区画](/guide/custom-blocks#区画)）
- [基本ブロックセット](/guide/blocks)（[見た目を変える](/guide/blocks#見た目を変える)・[基本ブロックを外す](/guide/blocks#基本ブロックを外す)）
- [リッチテキストの形式](/guide/richtext)

使いどころの一覧は[使いどころ](/usecases/)にある。組み込みを始めるなら[クイックスタート](/guide/quick-start)から。
