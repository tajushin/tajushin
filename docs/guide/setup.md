# 組み込みの詳細

既存のサイトに tajushin を後付けするときに、サイトが用意するものと、その書き方をまとめる。
コード例はデモ（`demo/site/`）のものを元にしている。
最小の組み込みは[クイックスタート](/guide/quick-start)に、読み込めるようにする手順は[インストール](/guide/installation)にある。

## 全体像

tajushin は、ページの内容を **Node の木**（JSON）として保存し、それを**サイトの Renderer** で HTML に描く。
同じ Renderer を、公開ページと編集画面のプレビューの両方で使う。

| 場所 | 動くもの | すること |
| --- | --- | --- |
| 公開ページ | サイトのスクリプト（またはサーバ） | 保存した内容を、Renderer で公開モードの HTML に描く（[ブラウザ・サーバ・保存するとき](#公開ページで描く)） |
| 管理画面（編集画面） | Editor（`mountEditor`） | 編集中の内容の正本を持つ。パレット・インスペクタ・保存 |
| プレビュー iframe | Preview Agent（`startPreviewAgent`） | Editor から内容を受け取り、Renderer で編集モードの HTML に描く。選択・その場での編集を Editor に伝える |

Editor とプレビューは postMessage だけでやり取りする。プレビューの中身（サイトのページかテンプレートか）は
`mountEditor` の `preview` で選ぶ（[プレビューの 4 つの方式](/preview/)）。

サイトが用意するものは次のとおり。ブロックは tajushin の[基本ブロックセット](/guide/blocks)を使えるので、
Definition と Renderer でサイトが書くのは、ページ（ルート）の型と、サイトのカスタムブロックだけでよい。

| 用意するもの | 使うモジュール | デモのファイル |
| --- | --- | --- |
| [Definition](#definition-を書く)（ブロックの型） | `tajushin/core`・`tajushin/blocks` | `demo/site/definitions.ts` |
| [Renderer](#renderer-を書く)（型ごとの描き方） | `tajushin/renderer`・`tajushin/blocks/html` | `demo/site/renderer.ts` |
| ブロックの CSS | `tajushin/blocks/blocks.css` | `demo/site/site.css` |
| [Storage](#storage-を用意する)（保存先） | `tajushin/storage` | `demo/site/main.ts` |
| [画像の保存先](#画像を扱う)（画像を使うときだけ） | `tajushin/storage` | `demo/site/media.ts` |
| [Editor を開く処理](#editor-を開く) | `tajushin/editor` | `demo/site/main.ts` |
| [Preview Agent を起動する処理](#preview-agent-を起動する) | `tajushin/preview`・`tajushin/richtext` | `demo/site/preview.ts` |

## Definition を書く

型ごとに、props（値）と slots（子の置き場所）を `defineType` で定義し、`Registry` に登録する。
基本ブロックセットを使うなら、サイトが書くのはページ（ルート）の型と、カスタムブロックの型だけ。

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

### 任意の HTML を出すブロック（capabilities） {#capabilities}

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
  インスペクタ・その場の編集でも変えられない（移動と削除はできる）。編集画面で隠すだけなので、保存の API でも同じ権限を検査する。
- プレビューを管理画面と同じオリジンで動かす間は、とくに大事になる（[プレビューの 4 つの方式](/preview/)）。
  Preview Agent の `csp`（[Preview Agent を起動する](#preview-agent-を起動する)）も合わせて使うとよい。

### props の種類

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
| `group` | インスペクタでまとめて出す組の名前（「余白」など）。組でない props の後ろに、組の名前の見出しを付けて並べる |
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

`richText` の `format` には、`tajushin/richtext` が扱う次の 4 つを使える。

| `format` | 形式 | 使える装飾 | Enter |
| --- | --- | --- | --- |
| `"html-block"` | 段落のある本文 | 太字・斜体・大きさ・色・背景色・リンク・段落ごとの揃え | 段落を分ける |
| `"html-inline"` | 段落の無い 1 つの文（見出しなど） | 太字・斜体・色・背景色・行ごとの揃え | 編集を終える（Shift+Enter で改行） |
| `"html-list"` | リストの項目（`<li>`）の並び。`ul`・`ol` は Renderer が包む | `html-block` と同じ（揃えは項目ごと） | 項目を分ける（Shift+Enter で改行） |
| `"html-dl"` | 説明リストの、用語（`<dt>`）と説明（`<dd>`）の組（`<div>`）の並び。`dl` は Renderer が包む | `html-block` と同じ（揃えは無い） | 用語では説明へ移る・説明では説明を足す・空の説明では次の用語を足す |

`html-list` では、項目の追加・削除・並べ替えもその場の編集の中で行う。Enter で項目を分け（足し）、
項目の先頭で Backspace を押すと前の項目とつながる（空の項目は消える）。Alt+↑・Alt+↓ か、ツールバーの ↑↓ で並べ替える。
項目を 1 つずつ Node にはしないので、項目ごとの設定は持てない。

`html-dl` も同じく、組・用語・説明の追加・削除・並べ替えをその場の編集の中で行う。用語の先頭で Backspace を押しても
前の組とはつながらず、空の用語なら組ごと消える。Alt+↑・Alt+↓ とツールバーの ↑↓ は、用語にカーソルがあれば組ごと、
説明にカーソルがあれば同じ組の中で動かす。用語が空の組は値に入らない（編集を終えて描き直すと、説明ごと消える）。

行の揃え（左詰め・中央・右詰め）は、`html-block` では `<p style="text-align: …">` で持つ。
`html-inline` は見出しの中などに置くため `<p>` を使えないので、改行で区切った行ごとに
`<span style="display: block; text-align: …">` で包む。どの行も左詰めなら、これまでどおり行を `<br>` でつなぐだけにする。
`html-list` は `<li style="text-align: …">` で持つ。
どれも `sanitizeHtml` の `HTML_BLOCK`・`HTML_INLINE`・`HTML_LIST`・`HTML_DL` がそのまま通す。

Definition に `template: "テンプレートの名前"` を付けると、そのテンプレートでだけ表示する[テンプレートのブロック](/preview/template-blocks)になる。
同じ形のブロックをいくつものテンプレートで使うなら、`template: ["list", "ranking"]` のように名前の配列で書ける（どのテンプレートでも同じ型になる）。
そのままではテンプレート固有ブロック（利用者は追加・削除できない）で、`addable: true` も付けると、
テンプレートが提供する、利用者が追加・削除できるブロックになる。
テンプレート固有ブロックに `movable: false` を付けると、利用者は動かせなくなる（テンプレートの骨格の並びを保つとき）。

### 入れ物のブロック（グリッド） {#containers}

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

同じ型の入れ子の深さは、Definition の `maxNesting` で限る。自分を含めて、祖先にその型がいくつまであってよいかを書く
（`1` なら自分の中に自分を置けない、`2` なら 1 段だけ置ける）。追加・移動のときに Core が検査し、
グリッドを含むグリッドを別のグリッドへ移すような、部分木の中の入れ子も数える。
`extendType` で作った派生の型は、元の型と同じ型として数える（基本のグリッドと派生のグリッドを交互に重ねても、制限を超えない）。

::: details 基本ブロックセットのグリッドの Definition
<<< @/../src/blocks/grid/definition.ts
:::

### ほかの props も合わせて変える（adjust）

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

## Renderer を書く

型名ごとに、Node を HTML 文字列に描く関数を書き、`createHtmlRenderer` に渡す。
公開ページとプレビューで同じ Renderer を使う。基本ブロックセットの描き方は `basicBlockComponents` にまとまっている。

```ts
import { basicBlockComponents, blockComponent, commonMarginStyle } from "tajushin/blocks/html";
import { HTML_BLOCK, createHtmlRenderer, editableProp, html, propString, rawHtml, sanitizeHtml } from "tajushin/renderer";
import { page, quote } from "./definitions";

export const renderer = createHtmlRenderer({
  // slots には、子を描いた結果の HTML が slot 名ごとに入る。
  // ページは、ブロックを並べる要素に tajushin-slot を付け、全ブロック共通の余白を CSS の変数で渡す
  "demo:page": ({ props, slots }) =>
    html`<div class="tajushin-slot" style="${commonMarginStyle(props, page)}">${slots.main ?? ""}</div>`,

  ...basicBlockComponents,

  // カスタムブロック。blockComponent で作ると、基本ブロックと同じ余白・区画が付く（余白は marginProps() を持つときだけ）
  "demo:quote": blockComponent(quote, ({ props, ctx }) => {
    // 保存された HTML は、許したタグだけに絞ってから出す（rawHtml で、エスケープしない HTML として差し込む）
    const text = rawHtml(sanitizeHtml(propString(props.text), HTML_BLOCK));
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
  リッチテキストは `sanitizeHtml(値, HTML_BLOCK)`（`html-inline` なら `HTML_INLINE`）を通してから `rawHtml()` で差し込む。
- **その場で編集する要素には `editableProp(ctx, キー)` を付け、中身をその props の値だけにする。**
  編集 UI が中身を差し替えて編集するため、ほかの要素を混ぜない。`editableProp` は公開モードでは何も出さない。
- `ctx.mode` は `"publish"`（公開）か `"edit"`（プレビュー）。編集モードでは、本体が各 Node の前後に
  コメントのマーカー（`<!--tj:…-->`）を自動で出す。空のブロックも、編集モードでは選べるように要素を出しておく。
- 描き方を登録していない型は、公開モードでは何も出さず、編集モードでは目印を出す。

::: details demo/site/renderer.ts の全体
<<< @/../demo/site/renderer.ts
:::

## Storage を用意する

ページの内容（`RootSnapshot`）を読み書きする場所。`load` と `save` の 2 つを持つものを渡す。

```ts
interface StorageAdapter {
  /** 無ければ null */
  load(id: RootId): Promise<RootSnapshot | null>;
  /** baseRevision が保存されている版と違えば保存せず、保存されている版を返す（楽観ロック） */
  save(snapshot: RootSnapshot, baseRevision: number): Promise<SaveResult>;
}
```

デモはブラウザの localStorage に保存する `createLocalStorageAdapter` を使っている（開発・デモ用）。

```ts
import { createLocalStorageAdapter } from "tajushin/storage";

const storage = createLocalStorageAdapter({ prefix: "tajushin-demo:" });
```

サーバに保存するなら、同じ形のものを書く。たとえば次のようにする（API の形は例）。

```ts
import type { StorageAdapter } from "tajushin/storage";

export const storage: StorageAdapter = {
  async load(id) {
    const res = await fetch(`/api/pages/${encodeURIComponent(id)}`);
    if (res.status === 404) return null;
    return res.json();
  },
  async save(snapshot, baseRevision) {
    const res = await fetch(`/api/pages/${encodeURIComponent(snapshot.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-Match": String(baseRevision) },
      body: JSON.stringify(snapshot),
    });
    // 409 のときは、サーバにある版を返してもらう
    if (res.status === 409) return { ok: false, conflict: await res.json() };
    return { ok: true, revision: (await res.json()).revision };
  },
};
```

### 画像を扱う

`kind: "image"` の props の値は、画像を**公開する URL** の文字列。画像は次の流れで保存する。

1. 編集中にインスペクタで選んだ画像は、Editor がブラウザのメモリに置く。props の値には仮の URL（`blob:`）が入る。
   プレビューには中身も送るので、プレビューが別のオリジンでも映る。
2. 保存するとき、Editor はページの中で使っている画像だけについて公開する URL（`baseUrl` ＋ 公開パス）を決め、
   `AssetDriver` の `put(url, data)` を呼ぶ。
3. すべて置けたら、仮の URL を公開する URL に置き換えた内容を Storage に保存する。画像を置けなければ、内容も保存しない。

`AssetDriver` は `mountEditor` の `assets` に渡し、開いている間は変えない。保存先・公開する URL の頭・
公開パスの決め方を持つので、実際の保存処理も公開パスの決め方も、環境や開く画面ごとに差し替えられる。

```ts
interface AssetDriver {
  /** 公開する URL の頭（"/media/" や "https://cdn.example.com/img/"） */
  baseUrl: string;
  /** 公開パスの決め方。既定は "auto" */
  naming?: "auto" | "manual" | "either";
  /** data を、url で公開できるように保存する。保存できなければ reject する */
  put(url: string, data: Blob): Promise<void>;
}
```

| `naming` | 公開パス | インスペクタ |
| --- | --- | --- |
| `"auto"` | 中身の SHA-256 ＋ 拡張子（例: `/media/3a7b…e9.png`） | 公開パスの欄は出ない |
| `"manual"` | 編集する人が指定したもの（例: `/media/news/top.png`） | 公開パスの欄が出る。ファイル名を初めの値にする（英字が残らない名前では空）。空では保存できない |
| `"either"` | 指定すればそのもの、空欄なら自動 | 公開パスの欄が出る（初めは空欄） |

- 指定する公開パスは、英数字と `.` `_` `-` の名前を `/` で区切ったもの。拡張子を省くと、ファイルの種類から付ける。
- 公開パスは公開する（保存する）までに決め、保存した後は変えられない。
- 自動の公開パスは中身から決まるので、同じ URL には同じ中身しか来ない。指定した公開パスでは、
  すでに別の画像がある URL が来ることがある。上書きを許すかは `put` で決め、許さないなら reject する
  （理由がそのまま編集画面に出る）。Editor は送る前に、次の指定で保存を止める。
  - 1 回の保存の中で、中身の違う画像に同じ公開パスを指定した（中身が同じなら 1 回だけ送る）
  - ページのほかの画像（保存済み）が使っている公開パスを指定した

デモは公開パスを指定でき、空欄なら自動で決まる `"either"` で開く。画像は IndexedDB に、公開する URL のパスを
キーにして入れ、指定した公開パスにすでに別の画像があれば断る。サーバが無いので、`/media/` の URL は
Service Worker（`demo/public/media-sw.js`）が IndexedDB から返す。

```ts
await mountEditor({
  // …
  assets: createMediaDriver("either"),
});
```

<<< @/../demo/site/media.ts#mediaDriver

サーバにアップロードするなら、たとえば次のようにする（API の形は例）。サーバは `url` で配信できる場所に置く。

```ts
import type { AssetDriver, AssetNaming } from "tajushin/storage";

export function createAssetDriver(naming: AssetNaming): AssetDriver {
  return {
    baseUrl: "https://cdn.example.com/img/",
    naming,
    async put(url, data) {
      const res = await fetch(`/api/assets?url=${encodeURIComponent(url)}`, { method: "PUT", body: data });
      // 409: 指定した公開パスに、すでに別の画像がある
      if (res.status === 409) throw new Error(`${url} にはすでに別の画像があります`);
      if (!res.ok) throw new Error(`画像を保存できませんでした（${res.status}）`);
    },
  };
}
```

基本ブロックセットの画像のブロックの Definition と描き方は次のとおり。編集中の仮の URL（`blob:`）も描けるよう、
`src` は `safeUrl` ではなく `safeImageUrl` に通す。

<<< @/../src/blocks/image/definition.ts

<<< @/../src/blocks/image/html.ts

::: warning SVG を受けるとき
`accept` の既定は PNG・JPEG・GIF・WebP・AVIF で、SVG は入っていない。SVG はスクリプトを持てるので、受けるなら
配信する側で、直接開かれたときにスクリプトが動かないようにする（`Content-Security-Policy` を付ける・別のドメインから配信するなど）。
:::

### 初めの内容

`mountEditor` は、Storage にその `rootId` の内容が無いと開けない。`loadOrCreate` は、保存した内容を読み、
無ければ渡した関数が返す Node で作って保存する（作る間にほかのタブなどが先に保存していたら、そちらを返す）。

```ts
import { loadOrCreate } from "tajushin/storage";

function loadRoot() {
  return loadOrCreate(storage, "home", () => {
    const page = registry.createNode("demo:page"); // 既定値で Node を作る
    page.slots!.main!.push(registry.createNode("tajushin:heading", { text: "ようこそ", level: "h1" }));
    return page;
  });
}
```

共有の部品（`kind: "shared"`）を作るときは、4 つ目の引数に `"shared"` を渡す。

## 公開ページで描く

保存した内容（JSON）を HTML にするのは runtime（`tajushin/core`・`tajushin/renderer`・`tajushin/blocks`・
`tajushin/blocks/html`）で、DOM を使わない。同じ Definition と Renderer で、ブラウザでもサーバでも描ける。
どこで描くかは、サイトに合わせて選ぶ。

| 描く場所 | 公開ページのブラウザが読むもの | 向いているとき |
| --- | --- | --- |
| [ブラウザ](#ブラウザで描く) | runtime・`tajushin/blocks/client`・保存した内容 | サーバに手を入れずに試す（デモ・クイックスタート） |
| [サーバ（SSR）](#サーバで描く) | `tajushin/blocks/client`・`tajushin/client`（同じファイル） | サーバで Node が動く。表示が速く、検索エンジンにも本文が見える |
| [保存するとき](#保存するときに描く) | `tajushin/blocks/client`・`tajushin/client`（同じファイル） | サーバが Node でない（PHP など）。編集できる人を信頼できる |

どの場合も、描いた HTML に動きを付けるのはブラウザ（[動きを付ける](#動きを付ける)）。
ブロックに[表示条件](/guide/conditions)（端末・期間）を付けるなら、描く場所によって、条件を評価する文脈（`context`）の渡し方と、
公開ページで `applyConditions` を呼ぶかが変わる。

### ブラウザで描く

保存した内容を `renderPublished` で公開ページの HTML にする（`resolve` してから、Renderer に公開モードで描かせる）。

```ts
import { renderPublished } from "tajushin/renderer";

const root = await loadRoot();
// 表示条件は、今の端末と日時で評価する（端末の見分け方はサイトが決める）
const context = { device: matchMedia("(max-width: 600px)").matches ? "sp" : "pc", now: new Date().toISOString() };
document.querySelector("#content")!.innerHTML = await renderPublished(root, { registry, renderer, context });
```

`registry` で表示しない Node を外す。`template` を省くと
[テンプレートのブロック](/preview/template-blocks)はどれも描かない。`context`（端末・今の日時）を渡すと、
[表示条件](/guide/conditions#ブラウザで描く)を満たさないブロックを描かない。

### サーバで描く

Node は import map を読まないので、配布物をサーバのプロジェクトに npm で入れる（[インストール](/guide/installation#サーバ-node-で読む)）。
配布物の `package.json` の `exports` で、ブラウザと同じ名前（`tajushin/core` など）で読める。

サイトの Definition と Renderer は、ブラウザに配るファイルをそのままサーバでも読む。Node はファイルの中の
`tajushin/core` を、そのファイルから上のフォルダの `node_modules` で探すので、配るファイルはサーバのプロジェクトの中に置く。

```
mysite/
  package.json
  node_modules/tajushin/   npm install で入れた配布物（サーバが読む）
  server.js
  public/                  ブラウザに配るもの
    definitions.js  renderer.js  main.js  site.css
    tajushin/0.1.0/        配布物の写し（ブラウザが import map で読む）
```

```js
// server.js（Node）
import { renderPublished } from "tajushin/renderer";
import { registry } from "./public/definitions.js";
import { renderer } from "./public/renderer.js";

/** 保存した内容（RootSnapshot）を、公開ページの本文の HTML にする */
export function renderContent(snapshot) {
  return renderPublished(snapshot, { registry, renderer });
}
```

ページには描いた本文を入れ、ブラウザでは動きを付けるだけにする（`tajushin-client.min.js` だけを読む。runtime も保存した内容も読まない）。
import map は、「編集」で編集画面を開くページにだけ要る。

```html
<link rel="stylesheet" href="/tajushin/0.1.0/tajushin.css" />
<link rel="stylesheet" href="/site.css" />
<!-- … -->
<main id="content"><!-- renderContent が返した HTML --></main>
<script type="module">
  import { enableBlocks } from "/tajushin/0.1.0/tajushin-client.min.js";
  enableBlocks(document.querySelector("#content"));
</script>
```

`definitions.js`・`renderer.js` はサーバでも読むので、読み込んだときに `document`・`window` などを使わない
（使うのは、ブラウザでだけ呼ぶ関数の中にする）。

[表示条件](/guide/conditions#サーバで描く)を使うなら、`renderPublished` に今の日時（分かれば端末も）を渡し、
評価しなかった条件は公開ページで `applyConditions`（同じ `tajushin-client.min.js` にある）で評価する。

### 保存するときに描く

サーバで JavaScript を動かせないときは、編集画面で保存するときにブラウザで HTML にして、JSON と一緒に送る。
サーバは受け取った HTML を保存し、公開ページに出すだけでよい。[Storage](#storage-を用意する) の `save` で描く。

```js
// storage.js（ブラウザ。API の形は例）
import { renderPublished } from "tajushin/renderer";
import { registry } from "./definitions.js";
import { renderer } from "./renderer.js";

export const storage = {
  async load(id) {
    const res = await fetch(`/api/pages/${encodeURIComponent(id)}`);
    if (res.status === 404) return null;
    return (await res.json()).snapshot;
  },
  async save(snapshot, baseRevision) {
    // 公開ページの HTML も作って一緒に送る
    const html = await renderPublished(snapshot, { registry, renderer });
    const res = await fetch(`/api/pages/${encodeURIComponent(snapshot.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-Match": String(baseRevision) },
      body: JSON.stringify({ snapshot, html }),
    });
    if (res.status === 409) return { ok: false, conflict: (await res.json()).snapshot };
    return { ok: true, revision: (await res.json()).revision };
  },
};
```

気をつけること:

- **サーバは送られてきた HTML を検査せずに出す。** リッチテキストのサニタイズなど、HTML の安全はブラウザの Renderer に
  任せることになる。保存の API を呼べる人（編集できる人）を信頼できるときだけ使う。信頼できないなら、サーバで描く。
- **保存したときの HTML のまま変わらない。** Renderer や Definition を直したとき、サイトの Renderer が時刻などで
  描き分けるときは、保存してある HTML が古くなる。描き直すには、ページを開いて保存し直すか、Node で JSON から描き直す。
- **[表示条件](/guide/conditions#保存するときに描く)は公開ページで評価する。** 条件のあるブロックは `<template>` に入り、
  公開ページで `applyConditions` が評価する。条件を満たさないブロックも HTML には残るので、公開前に見せてはいけない内容には使わない。

### 動きを付ける

開閉のような動きのあるブロックは、描いた HTML に動きを付けるスクリプトを公開ページで動かす。
Renderer は HTML の文字列を返すだけなので、描いた要素に直接ではなく、描く場所でイベントを受ける（描き直しても効く）。
サーバで描いた HTML にも、そのまま動きを付けられる（ハイドレーションは要らない）。
基本ブロックセットの動き（ディスクロージャーの開閉）は、`tajushin/blocks/client` の `enableBlocks` で付ける。
ディスクロージャーは、公開モードでは開閉のボタンを描き、`enableBlocks` がボタンの `aria-expanded` と
`tajushin-disclosure--open` を切り替え、`blocks.css` がそれに合わせて中身の `grid-template-rows` を `0fr` ↔ `1fr` に動かす。
プレビュー（編集モード）ではクリックがブロックの選択に使われるので、編集モードでは開いた状態で描き、`enableBlocks` も呼ばない。

```ts
import { enableBlocks } from "tajushin/blocks/client";

const content = document.querySelector<HTMLElement>("#content")!;
content.innerHTML = await renderPublished(root, { registry, renderer, context }); // context は「ブラウザで描く」と同じ
enableBlocks(content);
```

## Editor を開く

管理画面の「編集」のボタンなどから `mountEditor` を呼ぶ。Editor は渡した要素の中に Shadow DOM を作り、
ページ全体を覆って開く。Editor は大きいので、開くときに動的 import するとよい。

```ts
async function openEditor(): Promise<void> {
  const { mountEditor } = await import("tajushin/editor");
  await mountEditor({
    container: document.querySelector<HTMLElement>("#tajushin-editor")!,
    registry,
    storage,
    rootId: "home",
    preview: { url: "/?tajushin=preview" }, // プレビューに読み込むもの（4 つの方式のどれか）
    onClose: ({ saved }) => {
      if (saved) void renderPage(); // 保存していれば公開ページを描き直す
    },
  });
}
```

| オプション | 内容 |
| --- | --- |
| `container` | Editor を置く要素 |
| `registry` | Definition を登録した Registry |
| `storage` | 読み書きする Storage |
| `rootId` | 編集するページの ID |
| `preview` | プレビュー iframe に読み込むもの。`{ url, origin? }` か `{ html, scripts?, stylesheets? }`（[4 つの方式](/preview/)）。`html` のときは、このページの import map も引き継ぐ |
| `assets` | 画像の保存先（`AssetDriver`）。公開する URL の頭と公開パスの決め方も持つ。省くと画像を選べない（[画像を扱う](#画像を扱う)） |
| `template` | プレビューに読み込むテンプレートの名前。そのテンプレートの[テンプレートのブロック](/preview/template-blocks)だけを表示する。テンプレートを使わないときは省く |
| `templateLabel` | パレットで、テンプレートが提供するブロックの見出しにする名前。省くとテンプレートの名前 |
| `blockSets` | パレットで見出しを付けてまとめるブロックセット（[パレットに見出しを付ける](/guide/custom-blocks#パレットに見出しを付ける)） |
| `paletteGroups` | パレットに出す型のグループ。既定は `["block"]` |
| `allowedCapabilities` | この編集画面で許す [capabilities](#capabilities)（`["raw-html"]` など）。許していないものを宣言した型は、追加・編集できない（移動・削除はできる）。編集する人の役割に合わせて渡す。省くと、すべて許す |
| `devices` | インスペクタの[表示条件](/guide/conditions#編集画面)で選べる端末（`{ value, label }` の配列）。既定は PC（`pc`）とスマートフォン（`sp`）。`[]` で端末の欄を出さない |
| `onClose` | 閉じたときに呼ぶ。`saved` は 1 度でも保存したか |

`mountEditor` は `{ close() }` を返す。`close()` は未保存の変更があれば確認のダイアログを出してから閉じ、
閉じたら `true` で解決する Promise を返す。

### 確認・お知らせのダイアログ

Editor の確認（未保存のまま閉じるときなど）は、`window.confirm()` ではなく `<dialog>` で出す。
同じものを `tajushin/editor` の `confirmDialog()`（確認）と `alertDialog()`（お知らせ）としてサイトからも使える。
`confirmDialog()` は続けるなら `true`、やめるなら `false` で解決する。

```ts
import { confirmDialog } from "tajushin/editor";

const reset = await confirmDialog({
  title: "初期の内容に戻しますか？",
  message: "保存した内容を消して、デモの初期の内容に戻します。この操作は取り消せません。",
  confirmLabel: "初期の内容に戻す",
  danger: true, // 続けるボタンを赤にし、最初のフォーカスをやめるボタンに置く
});
if (reset) {
  // …
}
```

| オプション | 内容 |
| --- | --- |
| `title` | 見出し。何を確かめているか |
| `message` | 本文。続けると何が起きるか |
| `confirmLabel`・`cancelLabel` | ボタンの文言。既定は「OK」「キャンセル」 |
| `danger` | 取り消せない操作。続けるボタンを赤にし、最初のフォーカスをやめるボタンに置く |
| `parent` | ダイアログを置く要素。既定は `document.body` |

`alertDialog()` は OK のボタンだけを出し、閉じたら解決する。`window.alert()` の代わりに使う。

```ts
import { alertDialog } from "tajushin/editor";

await alertDialog({ title: "編集画面を開けませんでした", message: err.message, error: true });
```

| オプション | 内容 |
| --- | --- |
| `title`・`message`・`parent` | `confirmDialog()` と同じ |
| `okLabel` | ボタンの文言。既定は「OK」 |
| `error` | エラーの知らせ。見出しを赤にする |

見た目はダイアログ自身の Shadow DOM の CSS で付けるので、置いた先のページの CSS とは干渉しない。
Esc・枠の外のクリックは、`confirmDialog()` では「やめる」、`alertDialog()` では閉じるとして扱う。
Storage にその `rootId` の内容が無いときは、例外を投げる。

## Preview Agent を起動する

プレビュー iframe の中で `startPreviewAgent` を呼ぶ。Agent は Editor から内容を受け取り、Renderer で描く。
その場での編集を使うなら、`tajushin/richtext` の編集 UI を足す。

```ts
import { renderer } from "./renderer";

/** container を省くと、data-tajushin-root を付けた要素に描く */
export async function startPreview(container?: HTMLElement): Promise<void> {
  // ProseMirror は大きいので、読み込みを待たずに描き始め、読み込めたらその場の編集を足す
  const richtext = import("tajushin/richtext");
  const { startPreviewAgent } = await import("tajushin/preview");
  const agent = startPreviewAgent({ container, renderer });
  for (const editor of (await richtext).createRichTextEditors()) agent.addEditor(editor);
}
```

| オプション | 内容 |
| --- | --- |
| `renderer` | 公開ページと同じ Renderer |
| `container` | 描く場所。省くと `data-tajushin-root` を付けた要素 |
| `parentOrigin` | Editor（管理画面）のオリジン。既定は同じオリジン |
| `editors` | その場で編集する UI。後から `agent.addEditor()` で足してもよい |
| `moveAnimation` | ↑↓ で並べ替えたときにブロックを滑らせて見せるか。`"auto"`（既定）は OS の「アニメーションを減らす」設定（`prefers-reduced-motion`）がオンなら動かさない。`"always"` は常に動かし、`"off"` は動かさない |
| `csp` | プレビューの文書に入れる Content-Security-Policy（`"script-src 'self'; object-src 'none'; base-uri 'none'"` など）。最初に描く前に `<head>` に meta で入れる。描いた HTML の `on*` 属性などを止める、[無害化](#capabilities)から漏れたものへの備え。入れた後はページのほかのスクリプト（インラインのものなど）にも効き、外せない。`frame-ancestors` など meta では効かない指示は、ページの応答のヘッダーで送る |

`createRichTextEditors()` は、`html-block`・`html-inline`・`html-list`・`html-dl`・装飾の無い文字（`string` の `inline: true`）の
5 つの編集 UI をまとめて作る。基本色を変えるなら `createRichTextEditors({ textColors, highlightColors })` を渡す。

`startPreviewAgent` は iframe の外で呼ぶと例外を投げる。どのページ（テンプレート）からこの関数を呼ぶかは、
プレビューの方式ごとに違う。次は [プレビューの 4 つの方式](/preview/) を読む。
