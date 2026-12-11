# tajushin とは

tajushin は、既存の Web サイトに後付けするビジュアル編集のライブラリ。サイトのページの一部（本文など）を、
ブロックを並べて作れるようにし、公開したときの見え方のまま編集できる画面を開く。

CMS ではない。ページの配信・保存先・編集できる人の管理はサイトが持ったままで、tajushin が受け持つのは次のものだけ。

- ページの内容の形（ブロックの木。JSON で保存する）
- 内容を描くしくみ（描き方はサイトが書く。HTML の文字列のほか、サイトの既存のコンポーネント（Vue・React・Svelte の部品）でも描ける。
  基本のブロックは tajushin が用意する）
- 編集画面（ブロックの追加・並べ替え・設定・その場での文字の編集・保存）

## 3 つの場所

tajushin は 3 つの場所で動く。どこでも、サイトの **Renderer**（ブロックを HTML に描く関数の表）を同じように使うので、
編集画面のプレビューは公開ページと同じ見え方になる。

::: info 図（NOW PRINTING）
![NOW PRINTING](/figures/now-printing.svg)

入れる図: 公開ページ・管理画面（Editor）・プレビュー iframe（Preview Agent）・保存先（Storage）の 4 つの箱。
Editor ⇄ Preview Agent は postMessage、Editor → Storage は読み書き、公開ページ ← Storage は読むだけ。
公開ページとプレビューが同じ Renderer とサイトの CSS を使うこと。
:::

| 場所 | 動くもの | すること |
| --- | --- | --- |
| 公開ページ | サイトのスクリプト（またはサーバ） | 保存した内容を、Renderer で公開モードの HTML に描く（[公開ページで描く](/guide/publish)） |
| 管理画面（[編集画面](/guide/editor)） | Editor（`mountEditor`） | 編集中の内容の正本を持つ。パレット・インスペクタ・保存 |
| プレビュー iframe | Preview Agent（`startPreviewAgent`） | Editor から内容を受け取り、Renderer で編集モードの HTML に描く。選択・その場での編集を Editor に伝える |

Editor とプレビューは postMessage だけでやり取りする。プレビューの中身（サイトのページかテンプレートか）は
`mountEditor` の `preview` で選ぶ（[プレビューの 4 つの方式](/preview/)）。

管理画面は、編集画面を開くページのこと。サイトの管理用のページでも、公開ページそのものでもよい
（デモとクイックスタートは、公開ページの「編集」のボタンから開く）。

## 内容の形

ページの内容は **Node** の木で、1 ページ分を 1 つの **Root** として保存する。Node は型（`type`）と設定の値（`props`）を持ち、
子は名前の付いた置き場所（`slots`）に並べる。木のいちばん上の Node（ルート）がページで、その `slots` にブロックが並ぶ。

::: info 図（NOW PRINTING）
![NOW PRINTING](/figures/now-printing.svg)

入れる図: 下の JSON を木にしたもの。ページ（ルート）› 本文の slot › 見出し・グリッド、グリッド › マス › テキスト。
`blocks` の slot（利用者が足し引きする）と `parts` の slot（グリッドのマスのように型が数を決める）の違いが見えるように。
:::

```json
{
  "format": "tajushin/1",
  "id": "home",
  "kind": "page",
  "revision": 3,
  "node": {
    "id": "n1",
    "type": "demo:page",
    "version": 1,
    "props": {},
    "slots": {
      "main": [
        { "id": "n2", "type": "tajushin:heading", "version": 1, "props": { "text": "ようこそ", "level": "h1" } },
        {
          "id": "n3",
          "type": "tajushin:grid",
          "version": 1,
          "props": { "columns": 2, "rows": 1 },
          "slots": {
            "cells": [
              { "id": "n4", "type": "tajushin:grid-cell", "version": 1, "props": {}, "slots": { "content": [] } },
              { "id": "n5", "type": "tajushin:grid-cell", "version": 1, "props": {}, "slots": { "content": [] } }
            ]
          }
        }
      ]
    }
  }
}
```

（props は一部だけを書いている。）型ごとに、持てる props と slots を **Definition** で決め、**Registry** に登録する。
保存した JSON を読むときも、編集するときも、Registry の Definition で値を検査する。

## 用語

### 場所と画面

| 用語 | 意味 |
| --- | --- |
| 公開ページ | 閲覧する人が見るページ。保存した内容を公開モードで描く |
| 管理画面 | 編集画面を開くページ。Editor を読み込む |
| 編集画面（Editor） | `mountEditor` で開く画面。ツールバー・パレット・プレビュー・インスペクタがある（[編集画面](/guide/editor)） |
| プレビュー | 編集画面の中央の iframe。サイトのページかテンプレートを読み込み、Preview Agent が内容を描く |
| Preview Agent | プレビューの中で動くスクリプト（`startPreviewAgent`）。描画・選択・その場での編集を受け持つ |
| テンプレート | プレビューに読み込む、公開ページとは別に用意した器のページ（[プレビューの 4 つの方式](/preview/)） |
| 公開モード・編集モード | Renderer の描き方の 2 通り（`ctx.mode` の `"publish"`・`"edit"`）。編集モードは、選べるように印を足して描く |

### 内容

| 用語 | 意味 |
| --- | --- |
| Node | 内容の木の 1 つの節。`id`・`type`・`version`・`props`・`slots`（と表示条件の `when`）を持つ |
| Root（`RootSnapshot`） | 保存の単位。1 ページ分の Node の木と、ID（`rootId`）・版（`revision`）を持つ |
| ルート | Root の木のいちばん上の Node。ページの型で、全ブロック共通の設定（余白など）を持つ |
| ブロック | ページに並べる Node（見出し・テキスト・グリッドなど） |
| props | Node の設定の値。インスペクタに出る入力欄は props ごとに作る（画面では「設定」と呼ぶ） |
| slots | Node の子の置き場所。利用者が足し引きする `blocks` と、型が数を決める `parts`（グリッドのマスなど）がある |
| 表示条件 | ブロックを出す端末・期間（[表示条件](/guide/conditions)） |
| 共有の部品 | `kind` が `"shared"` の Root。いくつものページで使う部品のための種類で、ページから参照して使うしくみはまだ無い |

### サイトが書くもの

| 用語 | 意味 |
| --- | --- |
| 型・Definition | ブロックの種類と、その props・slots・編集画面での名前の定義（`defineType`。[Definition を書く](/guide/definition)） |
| Registry | 使う Definition を登録したもの。内容の検査・Node の作成に使う |
| Renderer・描き方 | 型ごとに Node を HTML に描く関数（型ごとの関数を描き方、その表を Renderer と呼ぶ。[Renderer を書く](/guide/renderer)） |
| Adapter | Vue・React・Svelte の部品を描き方に使う Renderer を作るもの（`tajushin/vue`・`tajushin/react`・`tajushin/svelte`。[Vue の部品で描く](/guide/vue)） |
| Storage | 内容の読み書きをする保存先（`load`・`save`。[保存先と画像](/guide/storage)） |
| ブロックセット | Definition・描き方・CSS をまとめた、ブロックの集まり。パレットでは見出しを付けて並べる |
| 基本ブロックセット | tajushin が用意するブロックセット（[基本ブロックセット](/guide/blocks)） |
| カスタムブロック | サイトが書くブロック。基本ブロックを元に作るものを派生のブロックと呼ぶ（[カスタムブロック](/guide/custom-blocks)） |
| 区画 | 基本ブロックの描き方のうち、派生のブロックで上書きできる部分（[区画](/guide/custom-blocks#区画)） |

### tajushin の中のもの

ふだんは意識しなくてよいが、説明の中に出てくることがある。

| 用語 | 意味 |
| --- | --- |
| Core | `tajushin/core`。内容の形・検査・編集の操作を受け持つ部分 |
| Session | Editor の中で、編集中の内容を持つもの。変更はすべて Session が検査してから適用する（Editor の UI を通さない変更も同じ） |
| Operation・Transaction | Session への変更の 1 つ（ブロックの追加・props の変更など）と、そのまとまり。「元に戻す」1 回で 1 つの Transaction が戻る |
| Resolve | 保存した内容から、描く木を作る処理。表示しないブロック（ほかのテンプレートのもの・条件を満たさないもの）を外す |

## このドキュメントの読み方

1. [デモを動かす](/guide/demo)（tajushin を後付けしたデモサイトで、編集画面を触る）
2. はじめる：[PHP のレンタルサーバで](/guide/tajushin-php)（zip を置く）か、[バンドラのあるサイトで](/guide/bundler)（`npm install tajushin`）。
   バンドラを使わないサイトは[インストール](/guide/installation)（import map）・[クイックスタート](/guide/quick-start)（最小の組み込み）
3. [使いどころ](/usecases/)（場面ごとに、何ができて、どの機能を使うか）
4. [組み込み](/guide/setup)（Definition・Renderer・保存先・公開ページで描く・編集画面を開く）
5. [編集画面](/guide/editor)（画面の構成・[操作](/guide/editing)・プレビューの読み込み方）

コード例の多くは TypeScript で書いている。バンドラを使わないサイトでの読み替え方は[コード例の読み方](/guide/installation#コード例の読み方)にある。

組み込みを AI エージェントに頼むときは、組み込みの手引き（`llms-full.txt`）を読ませる（[AI エージェントに頼むとき](/guide/installation#ai-エージェントに頼むとき)）。
