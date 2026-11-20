# 基本ブロックセット

tajushin が用意するブロックの集まり。サイトはそのまま使うことも、元にしてカスタムブロックや自分のブロックセットを作ることもできる。
今は HTML の文字列で描く版（`createHtmlRenderer` に渡す描き方）だけがある。

## ブロックの一覧

並びはパレットの順。どのブロックにも「余白」の設定（[余白](#余白)）がある。インスペクタで変えられるものは[操作](/guide/editing#インスペクタで設定を変える)にある。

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
| `tajushin:tabs` | タブ | 共通の区画 |
| `tajushin:tab-panel` | （タブのパネル。パレットには出ない） | `attrs` だけ（`wrap` は無い） |
| `tajushin:grid` | グリッド | 共通の区画 |
| `tajushin:grid-cell` | （グリッドのマス。パレットには出ない） | 共通の区画 |

区画は[派生のブロックを作る](/guide/custom-blocks#派生のブロックを作る)で使う。

## 読み込むもの

| 入口 | 中身 | 使う場所 |
| --- | --- | --- |
| `tajushin/blocks` | Definition（`basicBlocks` と各ブロック）、余白の props（`marginProps`・`commonMarginProps`） | 管理画面・公開ページ。Core にだけ依存する |
| `tajushin/blocks/html` | 描き方（`basicBlockComponents` と各ブロックの `〜Component`）、`blockComponent`・`commonMarginStyle` | 公開ページ・プレビュー |
| `tajushin/blocks/client` | 公開ページの動き（`enableBlocks`） | 公開ページ |
| `tajushin/blocks/blocks.css` | CSS。配布物では `tajushin.css`（import map が効かないので URL で読む） | 公開ページ・プレビュー |
| `tajushin/blocks/<ブロック>` | 1 つのブロックの Definition と描き方（`tajushin/blocks/frame` など）。`/definition`・`/html` で片方だけも読める。配布物には無い（中身は上の入口から読める） | バンドラで `src/` を読むとき、使うブロックだけを読む |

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

基本ブロックはどれも `"block"` グループにあり、パレットに出る（グリッドのマスとタブのパネルは除く）。入れ物（枠線・ディスクロージャー・タブのパネル・グリッドのマス）も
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

サイトの CSS より先に読み込む（サイトの CSS で上書きできるように）。バンドラを使わないなら、配布物の
`tajushin.css` を `<link>` で読む（[インストール](/guide/installation#_4-css-を読み込む)）。

```html
<link rel="stylesheet" href="/tajushin/0.1.0/tajushin.css" />
```

Vite で `src/` を読むなら、サイトの CSS の先頭で `@import` するか、スクリプトで import する。

```css
@import "tajushin/blocks/blocks.css";
```

### 公開ページの動き

ディスクロージャーの開閉とタブの切り替えは、公開ページで `enableBlocks` を呼ぶと動く。描く場所の要素で受けるので、描き直しても効く
（描き直して足されたタブも、`enableBlocks` がタブにする。DOM を差分で更新するライブラリで描き直し、タブにした印のクラスが外れたときも、タブにし直す）。
プレビュー（編集モード）では呼ばない（クリックはブロックの選択に使う。編集モードではディスクロージャーを開いて描き、
タブは Preview Agent が切り替える）。

```ts
import { enableBlocks } from "tajushin/blocks/client";
import { renderPublished } from "tajushin/renderer";

// context（端末・今の日時）は表示条件の評価に使う（公開ページで描くの「ブラウザで描く」）
document.querySelector("#content")!.innerHTML = await renderPublished(root, { registry, renderer, context });
enableBlocks(document.querySelector("#content")!);
```

<<< @/../src/blocks/disclosure/client.ts

タブは、JavaScript が動かないときやサーバで描いたときにも中身が読めるよう、パネルを見出し付きで縦に並べた HTML で描く。
`enableBlocks` が付くと、WAI-ARIA の tabs のやり方でタブにする。

- タブの並びに `role="tablist"`、タブに `role="tab"` と `aria-selected`・`aria-controls`、パネルに `role="tabpanel"` と
  `aria-labelledby` を付け、開いていないパネルは `hidden` にする。フォーカスは開いているタブにだけ止まる。
- ←→ で前後のタブ（端では反対の端）、Home・End で最初と最後のタブへ移り、移ったタブを開く（Alt などの修飾キーが付いていれば、ブラウザに任せる）。
- 狭い画面（600px 以下）で「縦に積む」タブは、タブにせず、見出しのボタン（`aria-expanded`）で切り替えるアコーディオンにする。
  開くのは 1 つだけで、開いているパネルの見出しは閉じられないので `aria-disabled="true"` を付ける（WAI-ARIA の accordion のやり方）。
  幅が変わって境目をまたぐと、開いているものを保ったまま、タブとアコーディオンを切り替える。
  `innerHTML` で描き直して同じタブがまた足されたときも、開いていたパネルを開く（パネルの id で見分ける）。
- タブとして見せている間は `tajushin-tabs--tabbed`、付け終えたら `tajushin-tabs--ready` が付く。

### その場での編集

見出し・テキスト・リスト・キャプション・ボタンのラベル・線や開閉の見出しは、プレビューでその場で編集する。
Preview Agent に `tajushin/richtext` の `createRichTextEditors()` を足す（[Preview Agent を起動する](/guide/open-editor#preview-agent-を起動する)）。

### 編集画面のパレット

`mountEditor` の `blockSets` に `basicBlockSet` を渡すと、パレットで基本ブロックセットのブロックに見出しを付け、
サイトのブロック（カスタムブロック）の下に出す（[パレットに見出しを付ける](/guide/custom-blocks#パレットに見出しを付ける)）。

```ts
import { basicBlockSet } from "tajushin/blocks";

await mountEditor({ /* … */ blockSets: [basicBlockSet] });
```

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
- ディスクロージャーの開閉のアニメーションの長さは `--tajushin-disclosure-duration`、狭い画面のタブ（縦に積む）の開閉は
  `--tajushin-tabs-duration`（どちらも既定 0.3s）。
  OS の「アニメーションを減らす」に従わせるなら、`@media (prefers-reduced-motion: reduce)` の中で `0s` にする。
- 区切り線と枠線の線の種類・太さ・色と余白は、描き方が CSS の変数（`--tajushin-divider-style`・`-width`・`-color`、
  `--tajushin-frame-style`・`-width`・`-color`・`-padding`・`-radius`）で渡し、`.tajushin-divider`・`.tajushin-frame` がそれを使う。
  見出しがあるときは、区切り線は見出しを線（`<hr>`）の名前に、枠線は `role="group"` と `aria-labelledby` で見出しを枠の名前にする。
- 線に重ねる見出しの背景は、`--tajushin-frame-title-background`・`--tajushin-divider-title-background` で個別に変えられる。
- 編集時に空の要素に出す目印（「（空の見出し）」など）は、描き方が `data-tajushin-placeholder` 属性で文言を渡し、
  `[data-tajushin-placeholder]:empty::before` が出す。カスタムブロックも `editable(ctx, キー, 文言)`（`tajushin/blocks/html`）で同じ目印を出せる。

## 基本ブロックを外す

使わないブロックは、配列から除く。グリッド（`grid`）とマス（`gridCell`）は一緒に外す。
マスだけを外すと、グリッドがマスを作れないので、`Registry` が例外を投げる。

```ts
import { basicBlocks, disclosure, grid, gridCell } from "tajushin/blocks";

const blocks = basicBlocks.filter((def) => ![disclosure, grid, gridCell].includes(def));
new Registry([page, ...blocks]);
```

描き方の表（`basicBlockComponents`）は、そのままでよい（使わない型の描き方は呼ばれない）。


## カスタムブロック

サイトのブロックを足す・基本ブロックを元にしたブロック（派生のブロック）を作る・自分のブロックセットを作るのは、
[カスタムブロック](/guide/custom-blocks)にある。
