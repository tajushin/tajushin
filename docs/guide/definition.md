# Definition を書く

型ごとに、props（値）と slots（子の置き場所）を `defineType` で定義し、`Registry` に登録する。
基本ブロックセットを使うなら、サイトが書くのはページ（ルート）の型と、カスタムブロックの型だけ。
保存する内容（Node の木）の形は[内容の形](/guide/overview#内容の形)にある。

```ts
import { Registry, defineType } from "tajushin/core";
import { basicBlocks, commonMarginProps, marginProps } from "tajushin/blocks";

// ページ。全ブロック共通の余白を持ち、本文の slot に "block" グループの型を置ける
export const page = defineType({
  type: "demo:page", // "名前空間:名前"。"core:" は本体が予約、"tajushin:" は基本ブロックセットが使う
  version: 1,
  groups: [],
  props: commonMarginProps(),
  slots: {
    main: { kind: "blocks", accept: { groups: ["block"] }, label: "本文" },
  },
  editor: { label: "ページ" },
});

// カスタムブロック（引用）
export const quote = defineType({
  type: "demo:quote",
  version: 1,
  groups: ["block"], // パレットに出し、page の main や基本ブロックの入れ物に置ける
  props: {
    text: { kind: "richText", format: "html-block", label: "引用", default: "<p>引用</p>" },
    cite: { kind: "string", label: "出典", default: "", inline: true },
    kind: {
      kind: "enum",
      label: "見た目",
      options: [
        { value: "plain", label: "線だけ" },
        { value: "box", label: "囲む" },
      ],
      default: "plain",
    },
    ...marginProps(), // 基本ブロックと同じ余白の設定（上下左右）
  },
  slots: {},
  editor: { label: "引用" },
});

// 配列の順がパレットの順になる
export const registry = new Registry([page, ...basicBlocks, quote]);
```

基本ブロックを元にした型（派生のブロック）は `extendType` で作る（[派生のブロックを作る](/guide/custom-blocks#派生のブロックを作る)）。

## 任意の HTML を出すブロック（capabilities） {#capabilities}

任意の HTML やスクリプトを出しうる型は、Definition の `capabilities` で宣言する（`"raw-html"`・`"script"`）。

```ts
const freeHtml = defineType({
  type: "site:free-html",
  version: 1,
  groups: ["block"],
  capabilities: ["raw-html"],
  props: { html: { kind: "string", label: "HTML", multiline: true, default: "" } },
  slots: {},
  editor: { label: "任意 HTML" },
});
```

- **プレビューで無害化する。** その型のブロックがあるページでは、プレビューに入れる前に、ページ全体から `on*` 属性・
  `javascript:` の URL・`srcdoc`・`script`・`base`・`meta` を外し、その型のブロックの中の `iframe` などの埋め込みを目印に置き換える。
  公開ページでは何もしない（計測の `onclick` などはそのまま出る）。
- **編集できる人を絞る。** `mountEditor` の `allowedCapabilities` に無いものを宣言した型は、パレットに出ず、
  インスペクタ・その場での編集でも変えられない（移動と削除はできる）。編集画面で隠すだけなので、保存の API でも同じ権限を検査する。
- プレビューを管理画面と同じオリジンで動かす間は、とくに大事になる（[プレビューの 4 つの方式](/preview/)）。
  Preview Agent の `csp`（[Preview Agent を起動する](/guide/open-editor#preview-agent-を起動する)）も合わせて使うとよい。
- **フレームワークの部品で描くとき。** Vue・React の部品で描くと、プレビューはその型のあるページを文字列で描いてから無害化する。
  Svelte の部品には割り当てられない（`createSvelteRenderer` が例外を投げる。ブラウザ用にコンパイルした部品は文字列に描けないため。
  [Svelte の部品で描く](/guide/svelte#サーバとブラウザ)）。HTML の描き方で描く。

## props の種類

props の名前に `slots`・`key`・`ref`・`class`・`style`（と、Vue が自分で扱う `ref_for`・`ref_key`・`onVnode` で始まる名前）は使えない（Vue・React・Svelte の部品に渡すときに、ほかの意味で使うため。`defineType` が例外を投げる）。

| `kind` | 値 | インスペクタ | その場での編集 |
| --- | --- | --- | --- |
| `string` | 文字列 | 1 行の入力欄（`multiline: true` で複数行） | `inline: true` のとき、装飾の無い文字として |
| `boolean` | `true` か `false` | チェックボックス（`label` がチェックボックスの文言になる） | なし |
| `url` | URL の文字列 | 1 行の入力欄（相対 URL も可） | なし |
| `number` | `min`〜`max` の数値 | 数値の入力欄（`slider: true` で、今の値とスライダーを横に並べる。`select: true` で `min`〜`max` の選択肢。`step` で刻み、`unit` で値の後ろに出す単位） | なし |
| `enum` | `options` の `value` のどれか | 選択肢 | なし |
| `richText` | `format` で決まる形式の文字列 | なし（案内だけ） | `format` に合う編集 UI で |
| `color` | `#rrggbb` の色 | 色を選ぶ入力欄と、今の色の値 | なし |
| `image` | 画像の URL（空文字は画像なし） | サムネイルと「画像を選ぶ…」「外す」（`accept` で選べる種類を変えられる） | なし |

どの `kind` にも、次の 3 つを付けられる。

| キー | 意味 |
| --- | --- |
| `hint` | インスペクタで入力欄の下に出す説明 |
| `visibleWhen` | 入力欄を出す条件。キーはほかの props で、`{ in: [値, …] }`（どれかに等しい）・`{ min: 数 }`（数値でそれ以上）を書く。すべて満たすときだけ出す。隠れている間も値は残る |
| `group` | インスペクタでまとめて出す組の名前（「余白」など）。組でない props の後ろに、組の名前の見出しを付けて並べる。組は見出しで開け閉めでき、初めは閉じている（開け閉めは、別のブロックを選んでも組の名前ごとに保つ） |
| `hidden` | `true` にすると、インスペクタに入力欄を出さない（移行データの属性など、編集画面では直さないが落とせない値）。値の検査・保持・保存はほかの props と同じ |

数値の props には、値が無くてよいこと（`optional: true`）と、そのときに使う値（`inherit`）も書ける。

- `optional: true` … `Registry.createNode` は値を入れない。値が無いときは `inherit`（あれば）か `default` を使う。
  値を消す（`setProps` の `unset`）と既定に戻る。組の中にあれば、インスペクタに「既定に戻す」が付く。
- `inherit: "キー"` … 値が無いときに使う、ルートの Node（ページ）の props。全ブロック共通の値に使う。
  組の中にあれば、インスペクタに「全ブロックをこの〇〇に揃える」が付く（この Node の値をルートの値にし、全 Node の値を消す）。
  書かなければ `default` が型ごとの既定になる。

```ts
// 基本ブロックセットの余白（marginProps()）。値が無ければページの blockMarginBottom を使う
marginBottom: {
  kind: "number", label: "下", default: 1.5, min: 0, max: 4, step: 0.25, unit: "rem", slider: true,
  group: "余白", optional: true, inherit: "blockMarginBottom",
},
```

```ts
// 列の数が 3 以上のときだけ出す
rows3: { kind: "number", label: "3列目の行の高さ", default: 0, min: 0, max: 400, visibleWhen: { columns: { min: 3 } } },
```

数値の props には、その数値を使わない状態に切り替える真偽値の props を `toggle` で指せる（`select: true` の数値には使えない）。
インスペクタは、見出しの下にチェックボックス（`toggle.label`）を置き、その下に値と数値の入力欄を置く。
チェック中は数値の入力欄だけを無効にし、値の代わりに `toggle.text` を出す。指された真偽値の props は単独の入力欄を出さない。

```ts
// 3 列目の幅。「残りの幅を分ける」にチェックがあれば（fr3 が true なら）1fr、無ければスライダーの %
percent3: {
  kind: "number",
  label: "3列目の幅",
  default: 50,
  min: 5,
  max: 100,
  unit: "%",
  slider: true,
  visibleWhen: { columns: { min: 3 } },
  toggle: { prop: "fr3", label: "残りの幅を分ける", text: "1fr" },
},
fr3: { kind: "boolean", label: "3列目を 1fr にする", default: true, visibleWhen: { columns: { min: 3 } } },
```

```
3列目の幅
[x] 残りの幅を分ける
   1fr  =========●-------（無効）
```

`select: true` は、列の数のような範囲の狭い整数に使う。数値の入力欄では、「10」を打つ途中の「1」も値として入るため、
子の数がその値で決まる Node（[入れ物のブロック](#containers)）では途中の値で子が消えてしまう。

`richText` の `format` には、標準の 4 つの形式か、サイトが宣言した形式の名前を書く（[リッチテキストの形式](/guide/richtext)）。

| `format` | 形式 | 使える装飾 | Enter |
| --- | --- | --- | --- |
| `"html-block"` | 段落のある本文 | 重要・斜体・大きさ・色・背景色・リンク・段落ごとの揃え | 段落を分ける |
| `"html-inline"` | 段落の無い 1 つの文（見出しなど） | 重要・斜体・色・背景色・行ごとの揃え | 編集を終える（Shift+Enter で改行） |
| `"html-list"` | リストの項目（`<li>`）の並び。`ul`・`ol` は Renderer が包む | `html-block` と同じ（揃えは項目ごと） | 項目を分ける（Shift+Enter で改行） |
| `"html-dl"` | 説明リストの、用語（`<dt>`）と説明（`<dd>`）の組（`<div>`）の並び。`dl` は Renderer が包む | `html-block` と同じ（揃えは無い） | 用語では説明へ移る・説明では説明を足す・空の説明では次の用語を足す |

値の形（装飾ごとの要素と class）と、見た目の変え方は[リッチテキストの形式](/guide/richtext#標準の形式)にまとめてある。

Definition に `template: "テンプレートの名前"` を付けると、そのテンプレートでだけ表示する[テンプレートのブロック](/preview/template-blocks)になる。
同じ形のブロックをいくつものテンプレートで使うなら、`template: ["list", "ranking"]` のように名前の配列で書ける（どのテンプレートでも同じ型になる）。
そのままではテンプレート固有ブロック（利用者は追加・削除できない）で、`addable: true` も付けると、
テンプレートが提供する、利用者が追加・削除できるブロックになる。
テンプレート固有ブロックに `movable: false` を付けると、利用者は動かせなくなる（テンプレートの骨格の並びを保つとき）。
テンプレートのブロックには、`when: [{ kind: "core:device", in: ["sp"] }]` のように、型で決まる[表示条件](/guide/conditions)を書ける
（片方の端末にしか無い固有ブロック。[端末で骨格の違うテンプレート](/preview/template-blocks#端末で骨格の違うテンプレート)）。

## 入れ物のブロック（グリッド） {#containers}

子を持つブロックは、slots に置き場所を書く。置き場所には 2 種類ある。

| `kind` | 置けるもの | 利用者の操作 |
| --- | --- | --- |
| `"blocks"` | `accept` に合うブロック。`max` で数を限る | 追加・削除・並べ替え |
| `"parts"` | 親が決めた Node（グリッドのマスなど） | 追加・削除・並べ替えはしない。選んで中に置くことはできる |

基本ブロックセットのグリッド（`tajushin:grid`）は、マス（`tajushin:grid-cell`）を `parts` の slot に持ち、マスがブロックを 1 つ（`max: 1`）持つ。
マスの数は `fill` で props から決める。

```ts
slots: {
  cells: {
    kind: "parts",
    accept: { types: ["tajushin:grid-cell"] },
    fill: {
      type: "tajushin:grid-cell",
      // props に合うマスの数
      count: (props) => props.columns * props.rows,
      // props を変えたとき、index 番目のマスを何番目に置くか（null なら消す）。行と列の位置を保つ
      place(index, prev, next) {
        const row = Math.floor(index / prev.columns);
        const col = index % prev.columns;
        return row < next.rows && col < next.columns ? row * next.columns + col : null;
      },
    },
  },
},
```

- `Registry.createNode` は、既定の props に合う数のマスを作って入れる。
- props を変えると、Editor は `Session.planProps` で、props の変更とマスの足し引き・並べ替えを 1 つの Transaction にする
  （「元に戻す」1 回で戻る）。消えるマスにブロックが入っていれば、適用する前に確かめる。
- `place` を省くと同じ位置に置く（数が減ったら後ろから消える）。
- `fill.type` の型が Registry に登録されていないと、`Registry` が例外を投げる（マスを作れないため）。
  `registry.register(...)` で後から足すときは、マスの型を一緒に渡すか、先に登録しておく。
- マスの数の上限は、`count` が使う props（列・行の数）の `max` で決まる。Slot の `max` は書かない
  （派生のグリッドが列の上限を上げても、マスの数が揃うように）。

同じ型の入れ子の深さは、Definition の `maxNesting` で限れる（基本ブロックセットのグリッドは限っていない）。
自分を含めて、祖先にその型がいくつまであってよいかを書く（`1` なら自分の中に自分を置けない、`2` なら 1 段だけ置ける）。
追加・移動のときに Core が検査し、その型を含む部分木を別の場所へ移すときは、部分木の中の入れ子も数える。
`extendType` で作った派生の型は、元の型と同じ型として数える（派生のグリッドに `maxNesting: 2` を付けると、祖先にある基本のグリッドも合わせて数える）。
検査するのは制限を付けた型を置くときだけなので、基本のグリッドは制限なく置ける。重ねる段を限りたいときは、
制限を付けた派生のグリッドだけをパレットに出す（[サイトの部品だけを使ってもらう](/usecases/brand-blocks)）。

::: details 基本ブロックセットのグリッドの Definition
<<< @/../src/blocks/grid/definition.ts
:::

## ほかの props も合わせて変える（adjust）

props を変えるときに、ほかの props も一緒に変えたいなら、Definition に `adjust(prev, next)` を書く。
`set` に一緒に変える props を、消える内容があるなら `confirm` に確かめる文言を返す。
`Session.planProps` が、元の変更と `set` を 1 つの `setProps` にまとめ（「元に戻す」1 回で戻る）、
Editor は `confirm` があれば確認のダイアログを出してから適用する。

```ts
// 基本ブロックセットのリスト。種類を説明（dl）にしたら項目を用語へ、説明から変えたら用語を項目へ写す
adjust(prev, next) {
  const wasDl = prev.marker === "dl";
  const isDl = next.marker === "dl";
  if (wasDl === isDl) return null;
  if (isDl) return { set: { entries: itemsToEntries(String(next.items ?? "")), items: "" } };
  const { items, dropped } = entriesToItems(String(prev.entries ?? ""));
  const set = { items, entries: "" };
  return dropped > 0 ? { set, confirm: `説明（${dropped} 件）が消え、用語が項目になります。` } : { set };
},
```

`default` は props の定義に合っている必要がある（合わないと `defineType` が例外を投げる）。
パレットには、既定で `groups` に `"block"` を持つ型が出る（`mountEditor` の `paletteGroups` で変えられる）。

::: details demo/site/definitions.ts の全体
<<< @/../demo/site/definitions.ts
:::

## 型を変えるとき（version） {#version}

Definition の `version` は、保存した内容の形の版。古いデータを、変えた後の Definition でそのまま同じ意味に読めない変更をしたときだけ上げる。
props を足すなど、古いデータをそのまま読める変更では上げない。

| | 変更 |
| --- | --- |
| 上げない | 既定値のある props を足す・enum の選択肢を足す・値や slot の数の範囲（`min`・`max`）を広げる・空でよい slot を足す・描き方（HTML・CSS）や `editor` だけを変える |
| 上げる | props の名前や形を変える・props を消す・enum の選択肢を減らす・値や slot の数の範囲を狭める・空では困る slot（`min` が 1 以上、`fill` で子を作る）を足す・既定値を変える |

- 見るのは、古いデータを読み込めるかではなく、**意味（描いた結果）が変わらないか**。足す props の既定値は、その props が無かったころの描き方と同じにする
  （基本ブロックのボタンに後から足した配置 `align` は、既定値が「指定なし」（`auto`。周りの文字寄せに従う）で、それまでの見た目と同じ。
  `left` を既定にして左寄せの CSS を付けると、周りが中央寄せのページで古いボタンが左に寄ってしまう）。
- 足す前に保存したデータには、その props が無い。描き方は、値が無いときに既定値と同じに描くようにする
  （`tajushin/core` の `validValue(spec, value)` を通すと、無い値・合わない値が既定値になる。基本ブロックの描き方は、選択肢や数値をこれで読む）。
- 既定値を変えると、その props を足す前に保存したデータ（値が無い）の描いた結果が変わる。`optional` の数値の props は値を書き込まないので、値の無いすべてのデータが変わる。
- 版を上げたときに古いデータを新しい形に変える仕組み（Migration）は、まだ無い。今は上げる変更を避け、互換を保てない形にしたいなら別の型名の型にする
  （[丸ごと差し替える](/guide/custom-blocks#丸ごと差し替える)）。
- tajushin 自身の版を上げたときに、保存した内容・書き出した HTML などの何を守るかは、[版と互換性](/guide/compatibility)に書いてある。
