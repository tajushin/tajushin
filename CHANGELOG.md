# 変更の記録

tajushin の版ごとの変更。新しい版が上。
版の付け方と、版を上げても何が守られるかは、[版と互換性](docs/guide/compatibility.md)にある。

このファイルは配布物（`dist/tajushin/`）にも入れる。各版の節は、GitHub の Releases にも写す。

<!-- 書き方は CONTRIBUTING.md の「変更の記録」 -->

## 未公開

## 0.1.0 — 2026-12-12

最初に公開する版。
既存のサイトの Renderer と CSS のまま、ページの一部（お知らせ欄・本文・紹介の欄など）を、公開ページと同じ見た目のプレビューの中で編集できるようにする。
始め方は、ドキュメントの[PHP のレンタルサーバで](https://tajushin.github.io/tajushin/docs/guide/tajushin-php.html)と
[バンドラのあるサイトで](https://tajushin.github.io/tajushin/docs/guide/bundler.html)にある。

0.1.x の間は、使い方を壊す変更をしない。保存した内容は、後のすべての版で開ける
（[版と互換性](https://tajushin.github.io/tajushin/docs/guide/compatibility.html)）。

### 配り方

- npm の `tajushin`（`npm install tajushin`）。バンドラ（Vite・webpack など）のあるサイト向け
- `tajushin-0.1.0.zip`（GitHub の Releases に添付）。バンドラの無いサイトに写して、import map で読む
- `tajushin-php-0.1.0.zip`（GitHub の Releases に添付）。PHP のレンタルサーバに `tajushin.php` を 1 つ置き、
  ログイン・編集画面・保存の API をまかなう例。配布物も入っている。PHP 8.3 以上

### 入っているもの

- 編集画面（`tajushin/editor` の `mountEditor`）。パレットからブロックを足し、並べ替え・削除し、インスペクタで設定を変える。
  元に戻す・やり直すがあり、ほかのタブなどで先に保存されていたら、上書きせずに開き直すよう案内する。
  HTTPS か localhost のページでだけ開く
- プレビュー。サイトの Renderer と CSS で描く。器は、サイトのページそのもの・URL のテンプレート・静的な HTML・開くときに作る HTML の 4 通り。
  倍率を変えられ、表示条件ごとのプレビュー（「年末年始」「SP」など）を切り替えられる
- 文字をその場で編集する（`tajushin/richtext`。ProseMirror を含む）。重要（太字）・斜体・色・背景色・リンク。形式と装飾は、サイトが宣言で足せる
- 基本ブロックセット（`tajushin/blocks`）。見出し・テキスト・リスト・画像・ボタン・区切り線・枠線・ディスクロージャー・タブ・グリッド
- ブロックの型（`tajushin/core` の `defineType`）。基本ブロックの派生・テンプレートのブロック・カスタムブロックを作れる
- 表示条件（端末・期間）。公開ページでは `tajushin/client` で評価する
- 保存先（`StorageAdapter`）と画像の置き場所（`AssetDriver`）の約束と、localStorage・メモリに置く保存先（`tajushin/storage`）
- 保存した内容（`RootSnapshot`）を HTML にする描き方（`tajushin/renderer`）。DOM に依存しないので、サーバ（Node）でも描ける
- AI エージェントにサイトを対応させてもらうときに読ませる手引き（`llms-full.txt`）

### experimental のもの

壊す版を待たずに変えることがある（patch では変えない）。一覧は[版と互換性](https://tajushin.github.io/tajushin/docs/guide/compatibility.html#experimental)にある。

- `mountEditor` の `placement`（管理画面の枠の中に置く `"inline"`、ページに重ねる `"overlay"`）
- 見るだけのプレビュー（`tajushin/editor` の `mountPreview`）
- プレビューの見え方を UI に渡す `previewView`・`onPreviewView`（`tajushin/preview`）
- フレームワークの Adapter を作るための共通の部分（`tajushin/renderer` の `prepareFrameworkTree` など）

### まだ入っていないもの

- Vue 3・React・Svelte 5 の Adapter（`tajushin/vue`・`tajushin/react`・`tajushin/svelte`）は、npm のパッケージにも zip にも入っていない。
  使うなら、バンドラでリポジトリの `src/` を読む（React と Svelte は experimental）
