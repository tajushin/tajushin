# インストール

tajushin は、バンドラ（Vite・webpack など）を使わないサイトにも `<script type="module">` だけで組み込める。
リポジトリでビルドした配布物（`dist/tajushin/`）をサイトに置き、import map で `tajushin/core` などの名前を付けて読む。
npm のパッケージとしては、まだ公開していない。

## 必要なもの

| もの | 内容 |
| --- | --- |
| ブラウザ | import map・`:has()`・`@property` に対応したもの（Chrome・Edge 105 以降、Safari 16.4 以降、Firefox 128 以降）。`:has()`・`@property` は基本ブロックセットの CSS が使う |
| 配布物を作る環境 | Node.js（Vite 8 が動く版）。サイトの側には要らない |

## 手順

### 1. 配布物を作る

```sh
git clone <tajushin のリポジトリ> tajushin
cd tajushin
npm install
npm run build
```

`dist/` に次のものができる。サイトに置くのは `dist/tajushin/` だけ。

```
dist/
  tajushin/          配布物。サイトの /tajushin/ に置く
    core.js  renderer.js  blocks.js  editor.js  preview.js  richtext.js  storage.js
    blocks/          html.js・client.js・blocks.css（基本ブロックセットの CSS を 1 ファイルにまとめたもの）
    chunks/          入口どうしで共有するコード。入口のファイルが相対 URL で読む
    package.json     サーバ（Node）から読むときに使う（npm install で入れる）
    LICENSE・THIRD_PARTY_LICENSES.md
                     tajushin と、中に含めた ProseMirror などのライセンス
  index.html・site/・templates/ ほか
                     配布物を import map で読む、バンドラ無しのデモ。サイトには要らない（デモの使い方を参照）
```

どのファイルも ES モジュールで、圧縮してある（`.map` はデバッグ用）。ProseMirror（`tajushin/richtext` が使う）も
`richtext.js` の中に入っているので、ほかに入れるものは無い。そのライセンスは `THIRD_PARTY_LICENSES.md` にあるので、
写すときはフォルダごと（ライセンスのファイルも一緒に）写す。

### 2. サイトに置く

`dist/tajushin/` を、サイトの `/tajushin/` で配信される場所に、フォルダの中の構成を変えずに写す。
別の場所に置くときは、次の import map と CSS の URL をその場所に合わせる。

::: tip 更新するときは、版ごとのフォルダに置く
入口のファイル名（`core.js` など）は版が変わっても同じで、`chunks/` のファイル名はビルドごとに変わる。
同じ `/tajushin/` に上書きすると、ブラウザのキャッシュに残った古い入口が、もう無いチャンクを読みに行って失敗することがある。
`/tajushin/0.1.0/` のように版（`package.json` の `version`）ごとのフォルダに置き、import map と CSS の URL をそこに向けると、
版が混ざらない。同じ場所に上書きするなら、入口のファイルを長くキャッシュさせない。
:::

### 3. import map を書く

tajushin を使うページの `<head>` の、どの `<script type="module">` よりも前に書く。
これで、スクリプトから `import { Registry } from "tajushin/core"` のように、このドキュメントと同じ名前で読める。

```html
<script type="importmap">
  {
    "imports": {
      "tajushin/core": "/tajushin/core.js",
      "tajushin/renderer": "/tajushin/renderer.js",
      "tajushin/blocks": "/tajushin/blocks.js",
      "tajushin/blocks/html": "/tajushin/blocks/html.js",
      "tajushin/blocks/client": "/tajushin/blocks/client.js",
      "tajushin/editor": "/tajushin/editor.js",
      "tajushin/preview": "/tajushin/preview.js",
      "tajushin/richtext": "/tajushin/richtext.js",
      "tajushin/storage": "/tajushin/storage.js"
    }
  }
</script>
```

編集画面のプレビューに読み込むページにも、同じ import map が要る。

- サイトのページそのもの・URL で読み込むテンプレート（[ページ全体](/preview/page)・[テンプレート（URL）](/preview/template-url)）
  … そのページにも書く。
- HTML で渡すテンプレート（[静的HTML](/preview/template-static)・[動的](/preview/template-dynamic)）
  … 書かなくてよい。Editor が管理画面のページの import map を引き継ぐ。

### 4. CSS を読み込む

CSS には import map が効かないので、URL で読む。サイトの CSS より先に読み込む（サイトの CSS で上書きできるように）。

```html
<link rel="stylesheet" href="/tajushin/blocks/blocks.css" />
<link rel="stylesheet" href="/site.css" />
```

## 読み込むもの

入口は、公開ページとサーバで使う **runtime** と、編集するときだけ使う **editor** に分かれる。

### runtime（公開ページ・サーバ）

| import する名前 | 配布物のファイル | 内容 | 動く場所 |
| --- | --- | --- | --- |
| `tajushin/core` | `core.js` | Definition・Registry・Resolve（保存した JSON から描く木を作る）。編集の操作（Session）も入っている | ブラウザ・サーバ |
| `tajushin/renderer` | `renderer.js` | Renderer の契約と、HTML の文字列で描く `createHtmlRenderer`・`` html`…` ``・サニタイザ | ブラウザ・サーバ |
| `tajushin/blocks` | `blocks.js` | [基本ブロックセット](/guide/blocks)の Definition | ブラウザ・サーバ |
| `tajushin/blocks/html` | `blocks/html.js` | 基本ブロックセットの描き方 | ブラウザ・サーバ |
| `tajushin/blocks/client` | `blocks/client.js` | 描いた HTML に動きを付ける（`enableBlocks`） | ブラウザ |
| （CSS） | `blocks/blocks.css` | 基本ブロックセットの CSS | ブラウザ |

`tajushin/blocks/client` のほかは DOM を使わないので、サーバでも動く。サーバで HTML にするなら、公開ページの
ブラウザが読むのは `blocks/client.js` と `blocks/blocks.css` だけになる（[公開ページで描く](/guide/setup#公開ページで描く)）。

### editor（管理画面・プレビュー）

| import する名前 | 配布物のファイル | 内容 | 動く場所 |
| --- | --- | --- | --- |
| `tajushin/editor` | `editor.js` | 編集画面（`mountEditor`）と確認のダイアログ | 管理画面 |
| `tajushin/preview` | `preview.js` | プレビュー iframe の中で動く Preview Agent（`startPreviewAgent`） | プレビュー |
| `tajushin/richtext` | `richtext.js` | プレビューでのその場の編集（ProseMirror を含む） | プレビュー |
| `tajushin/storage` | `storage.js` | 保存先（Storage・画像の保存先）の契約と localStorage 版 | 管理画面（ブラウザで描く公開ページも、保存した内容を読むのに使う） |

ブラウザは、import したモジュールと、その先の `chunks/` だけを読み込む。editor は大きい
（`richtext.js` は ProseMirror を含めて gzip で約 73 kB）ので、「編集」を押したときなどに `import()` で読むと、
公開ページを見るだけの人は読み込まずに済む（[クイックスタート](/guide/quick-start)の例）。

## サーバ（Node）で読む

Node は import map を読まないので、サーバで描く（SSR）ときは、配布物をサーバのプロジェクトに npm で入れる。
配布物の `package.json` の `exports` で、ブラウザと同じ名前（`tajushin/core` など）で読める。

```sh
npm install <tajushin のリポジトリ>/dist/tajushin
```

フォルダを指すと、`node_modules/tajushin` はそのフォルダへのリンクになる。サーバへ配るときは、`dist/tajushin` で
`npm pack` して作った `.tgz` を `npm install` してもよい。サイトの Definition と Renderer は、ブラウザと同じファイルを
サーバでも読める。書き方は[サーバで描く](/guide/setup#サーバで描く)。

## コード例の読み方

このドキュメントのコード例の多くは TypeScript で書いている。バンドラを使わないサイトでは、型の注釈
（`: Promise<void>`・`<HTMLElement>`・`!`・`import type` など）を外し、相対の import に拡張子を付ける
（`./definitions` → `./definitions.js`。ブラウザは拡張子を補わない）。
`npm run build` が作るデモの `dist/site/` が、`demo/site/` の TypeScript をそのように直したもの。

## バンドラを使うサイト

Vite などのバンドラを使うサイトは、配布物を使わずにリポジトリの `src/` を読むこともできる
（デモの開発サーバはこの方法で動いている）。サイトの `vite.config.ts` に alias を足す（`../tajushin` はリポジトリの場所）。
この方法では、ブロックごとの入口（`tajushin/blocks/frame` など）も読める。

```ts
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const tajushin = (path: string) => fileURLToPath(new URL(`../tajushin/src/${path}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^tajushin\/blocks\/(.+)$/, replacement: `${tajushin("blocks/")}$1` },
      { find: /^tajushin\/([a-z-]+)$/, replacement: tajushin("$1/index.ts") },
    ],
  },
});
```

ProseMirror はサイトの側に入れる（`npm install prosemirror-commands prosemirror-history prosemirror-keymap prosemirror-model prosemirror-state prosemirror-view`）。
TypeScript を使うなら、`tsconfig.json` の `paths` にも同じ向き先を書く
（`"tajushin/blocks/*": ["../tajushin/src/blocks/*"]`・`"tajushin/*": ["../tajushin/src/*/index.ts"]`）。

次は[クイックスタート](/guide/quick-start)で、基本ブロックセットを使った最小の組み込みを作る。
