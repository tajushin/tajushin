# tajushin
Framework-agnostic visual editing for existing web applications.

**既存のサイトに後付けするビジュアル編集。** サイトの Renderer と CSS をそのまま使い、ページの内容をプレビューの中で直接編集する。
編集できるのはサイトが型（Definition）で決めたブロックだけで、保存する内容は型に沿った JSON になる。
バンドラもフレームワークも要らず、既存のページの 1 区画から組み込める（`docs/guide/quick-start.md`）。

![デモサイトを「ページの中で編集」で開き、見出しを書き換え、お知らせ枠を足して保存するまで](docs/public/demo/editing-readme.webp)

**既存のコンポーネントで描ける。** Vue 3・React・Svelte 5 で作ったサイトなら、その部品をそのままブロックの描き方にできる。
部品はパレットに並び、プレビューの中で選ぶ・props を変える・その場で文字を直す・並べ替えるができる。基本ブロックと混ぜて置け、
同じ内容をどのフレームワークでも描ける（`docs/guide/vue.md`・`react.md`・`svelte.md`。React と Svelte は experimental。
Adapter はまだ配布物に入れておらず、リポジトリの `src/` から読む）。
例は、同じ LP を 3 つのフレームワークで作り、Definition と CSS を共通にしたもの（`demo/vue-lp/`・`demo/react-lp/`・`demo/svelte-lp/`。開発サーバでだけ開ける）。

tajushin が担うのは、画面の構成（Composition）と編集画面まで。コンテンツの管理（保存先・版の履歴・認証・権限・
公開の流れ・URL と階層）は持たない。それは別のリポジトリで作る予定の CMS が担い、tajushin とは保存の契約
（`RootSnapshot`・`StorageAdapter`・`AssetDriver`）でつなぐ。

設計は `DESIGN_PLAN.md`（コンセプト）と `CORE_DESIGN.md`（Core の設計）にある。
使い方は `docs/`（VitePress）にあり、ビルドしたものをデモの `/docs/`（`npm run dev` なら http://localhost:5173/docs/ ）で読める。
初めて読むなら、しくみと用語をまとめた「tajushin とは」（`docs/guide/overview.md`）から。
入れ方は 3 通り。PHP のレンタルサーバなら GitHub の Releases の `tajushin-php-<版>.zip`（`tajushin.php` を 1 つ置く例。
`docs/guide/tajushin-php.md`）、バンドラのあるサイトなら `npm install tajushin`（`docs/guide/bundler.md`）、
バンドラを使わないサイトなら Releases の `tajushin-<版>.zip` の配布物を置き、import map で読み込む（`docs/guide/installation.md`）。

## 開発

```sh
npm install
npm --prefix tools/vue-tsc install   # Vue の部品（.vue）の型検査に使う vue-tsc（npm run check が使う）
npm --prefix tools/svelte-check install   # Svelte の部品（.svelte）の型検査に使う svelte-check（npm run check が使う）
npm run dev      # http://localhost:5173/
```

デモの「既存サイト」が開く。トップはサイトのカスタムブロックを主にしたページで、上のメニューの「基本ブロック」に
基本ブロックをひととおり並べたページ、「テンプレート」に同じ内容を骨格の違うページ（テンプレート）で編集するページがある。
右上の「ページの中で編集」（見ているページに重ねる）か「全画面で編集」（画面全体を覆う）のボタンで tajushin の編集画面が開き、
ブロック（見出し・テキスト・リスト・画像・ボタン・区切り線・枠線・ディスクロージャー・タブ・グリッドなど）を
追加・選択・編集・並べ替え・削除して保存できる。ブロックには、表示する端末と期間の条件（表示条件）も付けられる。ブロックは tajushin が用意する**基本ブロックセット**（`src/blocks/`）で、
デモのサイトは、それを元にしたカスタムブロック（装飾見出し・お知らせ枠）と、テンプレートごとのブロックを足している。
開発サーバでは、`/vue-lp/`（`demo/vue-lp/`）・`/react-lp/`（`demo/react-lp/`）・`/svelte-lp/`（`demo/svelte-lp/`）も開ける。メニューには出さず、GitHub Pages にも出さない。
同じ LP を Vue 3・React・Svelte 5 で作り、`tajushin/vue`・`tajushin/react`・`tajushin/svelte`（React と Svelte は experimental）で編集するページで、
フレームワークの部品のカード（特長・料金・お客様の声）がパレットに出る。Definition・初期の内容・CSS は 3 つで共通（`demo/lp/`）。
テンプレートのページには、テンプレートごとに編集画面を開くボタンがある。
ボタンはプレビューに何を使うかの違いで、どれでも同じページの内容（Root）を編集する。

| ボタン | プレビュー | `mountEditor` の `preview` |
|---|---|---|
| ページの中で編集・全画面で編集 | サイトのページそのもの（そのページに `?tajushin=preview` を付けたもの）。描く場所だけを差し替える | `{ url }` |
| お知らせのテンプレートで編集 | テンプレートのページ `demo/templates/notice.html` | `{ url }` |
| 特集のテンプレートで編集 | `demo/layouts.html` の `<template id="tajushin-template">` の HTML | `{ html: 文字列 }` |
| キャンペーンのテンプレートで編集 | 開くときに `demo/site/main.ts` の関数が作る HTML | `{ html: 関数 }` |

テキストの本文はプレビューの中でその場で（ProseMirror で）編集する。ブロックを選んでから文字をもう一度
クリックするか Enter で編集が始まり、Esc かほかの場所のクリックで終わる。重要（Ctrl+B。太字で表示）・斜体（Ctrl+I）・
リンク（Ctrl+K）・段落内の改行（Shift+Enter）のほか、ツールバーで文字の大きさ（小・中・大）・文字の色・
背景色（塗る高さは細線・太線・半分・全体）を付けられる。色は役割（サイトの色に合わせて変わる）・パレットの色・カラーピッカーで選ぶ。
色のパネルは、選んでいる色をもう一度押すか、色と高さ以外の場所を押すと閉じる。
書式の取り消し（Ctrl+\）で重要・斜体・大きさ・色・背景色を外せる（リンクは残る）。
保存先はブラウザの localStorage（ページごとに別々）。右上の「初期の内容に戻す」で、すべてのページ（Vue・React・Svelte の LP も）の内容と画像が消える。

| コマンド | 内容 |
|---|---|
| `npm run dev` | 開発サーバ（HMR）。起動の前にドキュメントをビルドする |
| `npm run check` | 型検査と単体テスト |
| `npm run typecheck` | 型検査。Core が DOM に依存していないことも `tsconfig.core.json` で検査する。Vue の LP の `.vue` は vue-tsc（`tools/vue-tsc/`）で、Svelte の LP と `tajushin/svelte` の `.svelte` は svelte-check（`tools/svelte-check/`）で検査する |
| `npm test` | 単体テスト（Vitest） |
| `npm run build` | `dist/` に、配布物（`dist/tajushin/`）と、それを import map で読むバンドラ無しのデモを作る（ドキュメントも `dist/docs/` に入る）。Vue・React・Svelte の LP も（`npm run build:lp`）。写して使う例（`examples/`）も、配布物と一緒に `dist/quick-start/`・`dist/tajushin-php/` に出す |
| `npm run build:site` | `npm run build` のうち、LP と写して使う例を除いたもの（配布物・デモ・ドキュメント）。GitHub Pages に出すもの（`.github/workflows/pages.yml`）。デモと LP は相対の URL で書いてあり、どこに置いても動く。ドキュメントだけは置く場所を知る必要があるので、サイトの一番上でないなら `TAJUSHIN_SITE_BASE`（`/tajushin/` など）で渡す |
| `npm run build:lp` | Vue・React・Svelte の LP を Vite でバンドルして `dist/vue-lp/`・`dist/react-lp/`・`dist/svelte-lp/` に出す。`npm run build:site` の後に流す（build:site は `dist/` の中を作り直す）。Pages には出さないが、E2E の build モードがバンドルした Adapter を確かめるために使う |
| `npm run build:lib` | 配布物（`dist/tajushin/`）だけを作る。バンドラを使わないサイトが `<script type="module">` と import map で読む、役割ごとの 4 つの ES モジュール（runtime・client・editor・richtext）と CSS、型（`types/`） |
| `npm run preview` | `npm run build` で作った `dist/` を http://localhost:4173/ で配信する |
| `npm run docs:dev` | 使い方のドキュメント（VitePress）の開発サーバ |
| `npm run docs:build` | ドキュメントを `demo/public/docs/` にビルドする（デモの `/docs/` で読める）。`dev`・`build` が自動で実行する |

### 版

配布物の版は、ルートの `package.json` の `version`。配布物の `package.json` の `version` と、各ファイル（JS・CSS）の
先頭のコメント（`/*! tajushin 0.1.0 (コミット) | MIT License */`）に入る。作ったコミットも、配布物の `package.json` の
`build`（`commit`・`dirty`）と先頭のコメントに入る。コミットしていない変更を含んで作ると `dirty` が `true` になり、
コメントのコミットに `-dirty` が付くので、配る配布物はコミットしてから作る。

0.x の間は、公開 API（import する名前・その形・保存の形式）を変えたら 2 桁目を、直しだけなら 3 桁目を上げる。
何を守るか（保存した内容はずっと読める、書き出した HTML は同じ系列の中で守る、編集画面とプレビューは同じ版だけ、など）は
`docs/guide/compatibility.md`（版と互換性）に書き、`src/contract/` のテストで確かめている。
上げたら `src/version.ts` の `VERSION` も同じにし（違えばテストが落ちる）、`npm run build` で作り直す。
AI エージェントが読む組み込みの手引き（`docs/public/llms-full.txt`）も、その版で変わったことに照らして読み直し、
先頭の「この手引きの版」を同じにする（違えば `src/docs/llms.test.ts` が落ちる。手引きで入口を添えた API の名前
（`` `validValue`（`tajushin/core`） `` の形）・示したドキュメントのページと見出しも、そのテストが確かめる。入口を添えていない名前は確かめない）。
公開するときは、`CHANGELOG.md` の「未公開」の節の見出しを版と日付（`## 0.1.1 — 2027-01-10` の形）にし、次の変更のために、
上に空の「未公開」の節を足してコミットする。そのコミットに版のタグ（`v0.1.1`）を付けて push すると、
`.github/workflows/release.yml` が検査を通して配布物を作り、GitHub の Release を下書きで作る。本文は CHANGELOG のその版の節で、
npm に出す tgz・配布物の zip・配布物を入れた PHP の例の zip を添付する。下書きの中身を確かめてから公開する。
npm には、Trusted Publishing を設定した後（リポジトリの変数 `NPM_TRUSTED_PUBLISHING` を `true` にした後）は、同じ workflow が出す。
最初の版（0.1.0）は、Trusted Publishing を設定できないので、Release に添付した tgz を手元から `npm publish` で出す（手順は workflow の冒頭）。

### HMR

- `demo/site/renderer.ts`（サイトの Renderer）と、そこから読み込む描き方（`src/blocks/*/html.ts`・
  `demo/site/callout/html.ts` など）、CSS（`demo/site/site.css`・`src/blocks/**/*.css` など）を保存すると、
  公開ページと編集画面のプレビューの両方が描き直される。編集中の内容（未保存のものも）は残る。
- それ以外（`src/` の本体、Definition の `demo/site/definitions.ts`・`src/blocks/*/definition.ts` など）を保存すると、
  ページ全体が再読み込みされ、未保存の編集内容は失われる。

## 構成

```
src/            tajushin 本体（"tajushin/<名前>" で import する）
  core/         Node・Definition・Registry・Session（Operation と undo）・Resolve・表示条件。DOM に依存しない
  renderer/     Renderer の契約と、HTML 文字列で描く Adapter（編集時はコメントのマーカーを出す。公開時は評価しなかった表示条件のブロックを <template> に入れる）。
                フレームワークの Adapter に共通の層（描く前の材料をそろえる prepareFrameworkTree・mount の寿命の createRenderHandle・属性を合わせる syncAttributes など）も置く
  client/       公開ページで、描いた HTML に残った表示条件を評価する（applyConditions）。評価の関数は core/condition.ts
  editor/       管理画面に組み込む Editor（Shadow DOM の中に UI を作る）
  preview/      プレビュー iframe の中で動く Preview Agent と、親とのメッセージ。Part 編集 UI の契約もここ
  richtext/     リッチテキストと文字列を ProseMirror でその場で編集する Part 編集 UI
  storage/      Storage・AssetDriver（画像の保存先）の契約と localStorage 版
  vue/          "tajushin/vue" Vue 3 の Adapter（Vue の部品で描く Renderer。基本ブロックの HTML の描き方を混ぜて描ける）
  react/        "tajushin/react" React（19.3 以上）の Adapter（experimental）。Node の範囲は Fragment ref で Preview Agent に知らせる
  svelte/       "tajushin/svelte" Svelte 5 の Adapter（experimental）。木は Adapter の部品（*.svelte）が描く。Slot は snippet で渡す
  blocks/       基本ブロックセット。1 ブロック 1 フォルダ（definition.ts・html.ts・CSS・client.ts）
    index.ts    "tajushin/blocks"        Definition（描き方・DOM に依存しない）
    html.ts     "tajushin/blocks/html"   HTML の描き方（区画を上書きして派生のブロックを作れる）
    client.ts   "tajushin/blocks/client" 公開ページの動き（ディスクロージャーの開閉・タブの切り替え）
    blocks.css  "tajushin/blocks/blocks.css"
  contract/     契約のテスト（docs/guide/compatibility.md）。0.1.0 で保存した内容の見本と、それを公開モードで描いた HTML
  docs/         ドキュメントがコードと合っているかのテスト。今は、AI エージェントが読む手引き（docs/public/llms-full.txt）の版・
                入口を添えた API の名前・示したページと見出し（llms.test.ts）
  version.ts    tajushin の版（package.json の version と同じにする）。編集画面とプレビューは、これで同じ版どうしかを見分ける
docs/           使い方のドキュメント（VitePress の default テーマ）
  public/figures/now-printing.svg  まだ図を入れていない場所の仮の絵（「NOW PRINTING」で探せる）
  public/llms-full.txt  AI エージェントが読む組み込みの手引き（読むページの案内と、気を付けること）。配布物にも入れる
  public/llms.txt  手引きとドキュメントのページへの案内（llms.txt の形）
scripts/build-lib.ts  配布物（dist/tajushin/）のビルド。役割ごとの ES モジュールと、まとめた CSS と、型。割り当てが崩れたら失敗する
scripts/package-types-check.ts  配布物の型の検査。配布物だけを置いたプロジェクトで、import する名前ごとに型が付くか
tsconfig.types.json  配布物の型（dist/tajushin/types/）を書き出す設定
scripts/package-layout.ts  配布物のファイル（ビルドする順）と、そこに入る入口・読んでよいファイル
scripts/build-demo.ts  デモを、配布物を import map で読むバンドラ無しの静的サイトにして dist/ に出す
scripts/build-lp.ts  Vue・React・Svelte の LP（demo/vue-lp/・demo/react-lp/・demo/svelte-lp/）を Vite でバンドルして dist/ に出す
tools/vue-tsc/  .vue の型検査（vue-tsc は TypeScript 7 では動かないので、TypeScript 6 と一緒にここに分けて入れる）
tools/svelte-check/  .svelte の型検査（svelte-check も TypeScript 7 では動かないので、同じく TypeScript 6 と一緒に分けて入れる）
demo/           「既存サイト」役のデモ。Vite の開発サーバの root で、npm run build で dist/ の静的なサイトになる
  index.html    サイトのトップ。どのページも ?tajushin=preview を付けるとプレビュー iframe として動く
  blocks.html   基本ブロックをひととおり並べたページ
  layouts.html  同じ内容をテンプレートで編集するページ（特集のテンプレートの HTML も持つ）
  templates/    URL で渡すテンプレートのページ
  site/         サイトが用意するもの（ページの Definition・Renderer・CSS・起動処理）
    callout/    基本ブロック（枠線）の派生のブロック「お知らせ枠」
    accent-heading/  基本ブロック（見出し）の派生のブロック「装飾見出し」
    preview-entry.ts  テンプレートの中で Preview Agent を起動する入口
    template-blocks.ts  テンプレートのブロック（テンプレートごとのカードと、お知らせのテンプレートが提供する「お知らせの帯」）
    media.ts    画像の保存先（IndexedDB に入れる AssetDriver）
  lp/           Vue・React・Svelte の LP が共通に使う Definition・初期の内容・CSS と、tajushin を後付けする部分（host.ts）
  vue-lp/       Vue 3 で作った LP。カード（特長・料金・お客様の声）とカードの並びは Vue の部品で、tajushin/vue で描く
  react-lp/     同じ LP を React で作ったもの。tajushin/react で描く
  svelte-lp/    同じ LP を Svelte 5 で作ったもの。tajushin/svelte で描く
  public/media-sw.js  IndexedDB の画像を、デモのサイトの media/ の下の URL で返す Service Worker（サーバの代わり）
  public/docs/  docs/ をビルドした HTML。git の管理外で、npm run dev・build・docs:build が作る
docker/e2e-app/  E2E（e2e/）の dev モードが相乗りする、デモの開発サーバ（node のコンテナで Vite を動かし、前に Caddy を置いて HTTPS で開く）
docker/rental-server/  tajushin.php の例を、レンタルサーバに近い環境（Caddy で TLS を終え、`.htaccess` を読む Apache ＋ PHP-FPM 8.5）で動かす Docker の構成
e2e/            デモの E2E（Playwright）。e2e-cli.sh が Docker の中で動かす（e2e/README.md）
examples/       写して使う例。開発サーバの外で、配布物を読んで動く
  quick-start/  バンドラ無しの 2 ファイル（ドキュメントのクイックスタート）。npm run build で dist/quick-start/ にも出す
  tajushin-php/ PHP のサーバで、保存するときに静的な HTML（断片）を書き出す例。tajushin.php 1 つがログイン・編集画面・保存の API になる。
                設定（config.php）と保存した内容（data/）は公開ディレクトリ（public/）の外。npm run build で dist/tajushin-php/ にも出す
```

`demo/` と `examples/` の分け方: 開発サーバで動かし、ビルドしてそのまま置くデモのサイトは `demo/` に置く。
使う人が写して使う例で、開発サーバの外で動くものは `examples/` に置く
（SSR の例は `examples/ssr/` にする予定）。

### プレビューに読み込むもの

`mountEditor` の `preview` で決める。

- `{ url, origin? }` … そのページを読み込む。ページ自身が Preview Agent を起動する
  （デモでは `<script type="module" src="/site/preview-entry.ts">`）。
- `{ html, scripts?, stylesheets? }` … HTML を管理画面と同じオリジンの `srcdoc` で読み込む。
  `html` は文字列か、文字列（の Promise）を返す関数で、関数は開くときに 1 回呼ぶ。
  `scripts`・`stylesheets` の URL は `<head>` に足す。Preview Agent の入口とサイトの CSS をここで渡す
  （デモでは `import.meta.url` から実行時に求めている）。管理画面のページに import map があれば、それも引き継ぐ。

どちらでも、中身を描く場所の要素に `data-tajushin-root` を付けておく
（`startPreviewAgent` に `container` を渡したときは要らない）。

テンプレートで開くときは `mountEditor` の `template` にテンプレートの名前を渡す。Definition に同じ名前の
`template` を付けた型（テンプレート固有ブロック）は、そのテンプレートでだけ表示され、設定の変更と移動はできるが
追加・削除はできない（`movable: false` を付けると移動もできない）。デモの 3 つのテンプレートには、画像枠を SVG で描いたカードのブロックが 1 つずつある
（`demo/site/template-blocks.ts`）。

プレビューはデモでは同じオリジン（同じページに `?tajushin=preview` を付けたもの）で動かしている。
Editor とプレビューのやり取りは postMessage だけで行うので、別オリジンにするときは
`mountEditor` の `preview` の URL と `startPreviewAgent` の `parentOrigin` を変えればよい。
HTML で渡すテンプレート（`srcdoc`）は常に管理画面と同じオリジンになる。

### その場で編集できる props

プレビューで選んだブロックの文字をもう一度クリックする（または Enter キーを押す）と、その場で編集できる。
どの props をその場で編集するかは Definition で決め、Renderer はその要素に `editableProp(ctx, キー)` を付けて描く。
`tajushin/richtext` の `createRichTextEditors()` を Preview Agent に足すと、次の形式を編集できる。

| props の定義 | 形式 | 使える装飾 | Renderer で通すもの | Enter |
| --- | --- | --- | --- | --- |
| `richText`・`format: "html-block"` | 段落のある本文（テキスト） | 重要・斜体・大きさ・色・背景色・リンク・段落ごとの揃え | `sanitizeText(値, HTML_BLOCK_FORMAT, ctx.mode)` | 段落を分ける |
| `richText`・`format: "html-inline"` | 段落の無い 1 つの文（見出し） | 重要・斜体・色・背景色・行ごとの揃え | `sanitizeText(値, HTML_INLINE_FORMAT, ctx.mode)` | 編集を終える（Shift+Enter で改行） |
| `richText`・`format: "html-list"` | リストの項目 | `html-block` と同じ（揃えは項目ごと） | `sanitizeText(値, HTML_LIST_FORMAT, ctx.mode)` | 項目を分ける |
| `richText`・`format: "html-dl"` | 説明リストの用語と説明 | `html-block` と同じ（揃えは無い） | `sanitizeText(値, HTML_DL_FORMAT, ctx.mode)` | 説明へ移る・説明を足す |
| `string`・`inline: true` | 装飾の無い文字（ボタンのラベル） | なし | `escapeHtml(値)` | 編集を終える |

形式は `tajushin/renderer` の `defineTextFormat` で宣言し、描き方の許可リストとその場での編集の両方をそこから作る。
サイトは自分の形式や装飾を足せる。見た目の装飾は class で書き、見た目は CSS 変数で変える
（`docs/guide/richtext.md`・`CORE_DESIGN.md` 13.1）。

## 今後の予定

最初は国内の利用者に向ける（ドキュメントは日本語）。CMS のようなものができ始めたら、英語のドキュメントなど、
世界向けのものを足す。

- **フレームワークとの連携** … アダプタを用意し、サイトの既存のコンポーネントをブロックの描き方に使えるようにする。
  Vue 3・React・Svelte 5 の Adapter（`tajushin/vue`・`tajushin/react`・`tajushin/svelte`）はできた（配布物にはまだ入れていない）。
  React と Svelte の Adapter は experimental（試験的）で、使い方（API）は今後の版で変わることがある。
  フレームワークに依らない部分（Preview Agent のクライアントでの描画・props の検査・属性の補助・穴を開けて描く HTML の部分）は
  共通にしてある。基本ブロックセットは、HTML の文字列で描く版をフレームワークの木に組み直して使う。
- **htmx で断片を読み込む例（先の予定）** … tajushin.php（`examples/tajushin-php/`）が書き出した断片を、静的な HTML のページから htmx（`hx-get`）で読み込む。
  プレビューのときは htmx の読み込みを止める（Preview Agent の描画とぶつかるため）。
- **ブロックエディタ（構想）** … 独自のブロックを画面の上で作る道具。ブロックの定義を JSON で保存し、
  読み込むときに登録する。まずは既存のブロックを元にした派生ブロックから。AI に作らせたブロックを確かめて直す場所にもなる
  （`DESIGN_PLAN.md` 14 章）。
- **ProseMirror に依存しない、その場での編集（先の予定）** … `tajushin/richtext` の中身を自前の編集部品に入れ替える。
  保存するのは HTML の文字列で、ProseMirror を使うのは `src/richtext/` だけなので、保存した内容の移行は要らない。
  先に、その場での編集の振る舞いのテストと、IME で確かめる手順を用意する。そのうえで、装飾の無い文字（`string`・`inline: true`）→
  見出し（`html-inline`）→ 本文（`html-block`）の順に入れ替える。

## 後回しにしているもの

基本ブロックセットのうち、次のものはまだ作っていない。

- 表（テーブル）
- 埋め込み（動画・地図）
- HTML を直接書くブロック

## 貢献

外からの貢献は DCO（Developer Certificate of Origin）で受ける。各コミットに `Signed-off-by` を付ける（`git commit -s`）。
名前は実名でなくてよく、GitHub のユーザー名などでよい。詳しくは `CONTRIBUTING.md`。
脆弱性は Issue に書かず、`SECURITY.md` のとおりに非公開で知らせてほしい。

## ライセンス

MIT License（`LICENSE`）。

ただし、ロゴ本体（シンボル・ワードマーク・横組みと縦組みのロゴ。`brand/` と `docs/public/brand/` にあるもの）は MIT License の外にある。
使ってよい範囲は `brand/LICENSE.md` に書いた。tajushin を指すためなら、形を変えずに自由に使ってよい。
編集画面のアイコン（`brand/svg/app/`）は MIT License。ロゴ本体は配布物（npm のパッケージ）には入れていない。
