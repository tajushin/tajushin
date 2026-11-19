# クイックスタート

[基本ブロックセット](/guide/blocks)を使って、既存のページの 1 か所を tajushin で編集できるようにする最小の組み込み。
バンドラは使わず、ブラウザがそのまま読む JavaScript で書く。
[インストール](/guide/installation)を済ませ、配布物をサイトの `/tajushin/0.1.0/`（版ごとのフォルダ）に置いておく。保存先はブラウザの localStorage を使う（試すため）。

作るもの（サイトのルートに置く）:

```
index.html       ページ。import map・CSS・スクリプトを読み込み、tajushin が描く場所と「編集」のボタンを置く
main.js          ページの型と描き方を決め、公開ページで描く・編集画面を開く・プレビューとして動く
tajushin/0.1.0/  配布物（dist/tajushin/ の中身を写したもの）
```

どれも静的なファイルなので、静的なファイルを返すサーバならどれでも動く（`npx http-server`・`php -S`・
`python3 -m http.server` など）。HTML のファイルをダブルクリックして開く（`file://` で開く）と、ブラウザが ES モジュールを読まないので動かない。

:::: tip 先に動かして見る
このページの `index.html`・`main.js` は、リポジトリの `examples/quick-start/` にある。
リポジトリで `npm run build` すると、配布物と一緒に `dist/quick-start/` に出るので、そのまま開ける
（どれも `http://localhost:8000/` で開く）。

::: code-group

```sh [Node.js]
npx http-server dist/quick-start -p 8000 -c-1   # -c-1 はキャッシュを切る（ビルドし直したファイルをすぐ読む）
```

```sh [PHP]
php -S localhost:8000 -t dist/quick-start
```

```sh [Python]
python3 -m http.server -d dist/quick-start 8000
```

:::

::::

## 1. ページ

`<head>` に import map を書き（[インストール](/guide/installation#_3-import-map-を書く)と同じもの）、基本ブロックセットの CSS とスクリプトを読み込む。
tajushin が描く場所（`#content`）と、編集画面を置く場所（`#editor`）を用意する。
編集画面のプレビューには、同じページに `?tajushin=preview` を付けて読み込む（このとき `main.js` はプレビューとして動く）。
`main.js` とプレビューの URL はページからの相対で書いてあるので、`index.html` と `main.js` はサイトのどのフォルダに置いてもよい
（配布物は `/tajushin/0.1.0/` に置く）。

<<< @/../examples/quick-start/index.html

## 2. スクリプト

`main.js` には、上から順に次のものを書く。

1. **Definition**（型の定義。持てる設定（props）・中に置けるもの（slots）・編集画面での名前を決める）…
   ブロックは基本ブロックセットのものを使うので、サイトが書くのはページ（ルート）の型だけ。
   ページには、全ブロック共通の余白の props（`commonMarginProps()`）を足す。
2. **Renderer**（保存した内容（JSON）を HTML にする描き方）…
   ページの描き方だけを書き、基本ブロックセットの描き方と一緒に渡す。ページは、ブロックを並べる要素に `tajushin-slot` を付ける。
3. **公開ページ・編集画面・プレビュー** … 保存した内容が無ければ、見出しと文章を 1 つずつ置いたページを作って保存する
   （編集画面は、保存してある内容を開く）。編集画面（`tajushin/editor`）と、プレビューで使うもの（`tajushin/preview`・
   `tajushin/richtext`）は、要るときに `import()` で読む。公開ページを見るだけの人は、これらを読み込まない。

<<< @/../examples/quick-start/main.js

::: info 図（NOW PRINTING）
![NOW PRINTING](/figures/now-printing.svg)

入れる図: 出来上がりのスクリーンショット 2 枚。公開ページ（「ようこそ」の見出しと文章、「編集」のボタン）と、「編集」を押して開いた編集画面。
:::

開くと「ようこそ」の見出しと文章が描かれる。「編集」を押すと編集画面が開く。左のパレットからブロックを足し、
プレビューで選んで文字をもう一度クリックすると、その場で書き換えられる。保存して閉じると、公開ページが描き直される。

ブロックの色（ボタンの色など）をサイトに合わせるには、サイトの CSS を `tajushin.css` の後に読み込み、
CSS の変数で渡す（[見た目を変える](/guide/blocks#見た目を変える)）。

## ファイルを分けるとき

サイトが大きくなったら、Definition（`definitions.js`）・Renderer（`renderer.js`）を
別のファイルにし、`main.js` からは `import { registry } from "./definitions.js"` のように読む
（拡張子まで書く。ブラウザは拡張子を補わない）。
[サーバで描く](/guide/publish#サーバで描く)ときは、Definition と Renderer をサーバでも読むので、分けておく必要がある。

## 次に読むもの

- [組み込みの流れ](/guide/setup) … サイトが用意するものと、それぞれの書き方のページ
- [保存先と画像](/guide/storage) … サーバに保存する Storage・画像の保存先
- [公開ページで描く](/guide/publish) … サーバで描く（SSR）・保存するときに描く
- [編集画面](/guide/editor)・[操作](/guide/editing) … パレット・プレビュー・インスペクタに何が出るか、どう操作するか
- [表示条件](/guide/conditions) … 端末・期間でブロックを出し分ける
- [基本ブロックセット](/guide/blocks) … ブロックの一覧・CSS の上書き
- [カスタムブロック](/guide/custom-blocks) … サイトのブロックを足す・基本ブロックを元に作る
- [プレビューの読み込み方](/preview/) … テンプレートで開く
- [デモの使い方](/guide/demo) … `npm run build` が作る、バンドラ無しのデモ（`dist/`）
