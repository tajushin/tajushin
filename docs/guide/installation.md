# インストール

tajushin は、バンドラ（Vite・webpack など）を使わないサイトにも `<script type="module">` だけで組み込める。
配布物（`tajushin/` のフォルダ）をサイトに置き、import map で `tajushin/core` などの名前を付けて読む。
このページは、その手順。

| サイト | 入れ方 |
| --- | --- |
| バンドラを使わない | GitHub の Releases の `tajushin-<版>.zip` を置く（このページ） |
| PHP のレンタルサーバ | Releases の `tajushin-php-<版>.zip`（配布物も入った例）を置く（[PHP のサーバで使う](/guide/tajushin-php)） |
| バンドラを使う | `npm install tajushin`（[バンドラのあるサイトで使う](/guide/bundler)） |

## 必要なもの

| もの | 内容 |
| --- | --- |
| ブラウザ | import map・`:has()`・`@property` に対応したもの（Chrome・Edge 105 以降、Safari 16.4 以降、Firefox 128 以降）。`:has()`・`@property` は基本ブロックセットの CSS が使う |
| 配布物を作る環境 | ソースから作るときだけ。Node.js（Vite 8 が動く版）。サイトの側には要らない |

## 手順

### 1. 配布物を手に入れる

[GitHub の Releases](https://github.com/tajushin/tajushin/releases) から、使う版の `tajushin-<版>.zip` を落として展開する。
中の `tajushin/` のフォルダが配布物。npm から入れた `node_modules/tajushin/` も、中身は同じ。

::: details ソースから作る
リポジトリを clone してビルドすると、`dist/tajushin/` に同じ配布物ができる。

```sh
git clone https://github.com/tajushin/tajushin.git
cd tajushin
npm install
npm run build
```

`dist/tajushin/` が配布物。ほかに、配布物を import map で読むバンドラ無しのデモ（`index.html`・`site/` など。
[デモの使い方](/guide/demo)）と、写して使う例（`quick-start/`・`tajushin-php/`）もできるが、サイトには要らない。
:::

配布物の中身は次のとおり。

```
tajushin/                    配布物。サイトの版ごとのフォルダ（/tajushin/0.1.0/ など）に置く
  tajushin.min.js            runtime: 保存した JSON を HTML にする（core・renderer・blocks・blocks/html・storage）
  tajushin-client.min.js     公開ページで表示条件を評価し、動きを付ける（client・blocks/client）
  tajushin-editor.min.js     編集画面と Preview Agent（editor・preview）
  tajushin-richtext.min.js   プレビューで文字をその場で編集する UI（richtext。ProseMirror を含む）
  tajushin.css               基本ブロックセットの CSS
  types/                     型（.d.ts）。TypeScript で使うときに読む（TypeScript で使う）
  package.json               サーバ（Node）や TypeScript から読むときに使う。版と、作ったコミットも入る
  README.md                  npm のページに出る案内
  LICENSE・THIRD_PARTY_LICENSES.md
                             tajushin と、中に含めた ProseMirror などのライセンス
  llms-full.txt              AI エージェントが読む、この版の組み込みの手引き（AI エージェントに頼むとき）
  CHANGELOG.md               版ごとの変更の記録。版を上げるときに、何が変わり、どう移ればよいかを読む
```

JS は役割ごとの 4 つの ES モジュールで、圧縮してある（`.map` はデバッグ用）。ProseMirror も `tajushin-richtext.min.js` の
中に入っているので、ほかに入れるものは無い。そのライセンスは `THIRD_PARTY_LICENSES.md` にあるので、
写すときはフォルダごと（ライセンスのファイルも一緒に）写す。

### 2. サイトに置く

配布物（`tajushin/`）の中身を、版（`tajushin/package.json` の `version`）ごとのフォルダに、構成を変えずに写す。
写した配布物がどの版かは `package.json` の `version` で、どのコミットから作ったかは `build.commit` で分かる。
JS・CSS の先頭のコメント（`/*! tajushin 0.1.0 (15c837661f6c) | MIT License */`）にも入っている。
コミットに `-dirty` が付いていたら（`build.dirty` が `true`）、コミットしていない変更を含んで作ったもの。
このドキュメントの例では `/tajushin/0.1.0/` に置いている。

::: warning 版ごとのフォルダに置き、URL にクエリを付けない
- **ファイル名は版が変わっても同じ。** 同じフォルダに上書きすると、ブラウザのキャッシュに残った古いファイルと
  新しいファイルが混ざり、編集画面の読み込みが失敗したり、正しく動かなかったりする。版を上げるときは
  新しいフォルダに置き、import map と CSS の URL をそこに向け直す。
- **`tajushin-editor.min.js`・`tajushin-richtext.min.js` は、同じフォルダの `tajushin.min.js` などを相対 URL
  （`./tajushin.min.js`）で読む。** import map の URL はそれと同じにする。キャッシュ対策のクエリ（`?v=3`）を
  付けたり、ファイルを別々のホストに置いたりすると、ブラウザは別のモジュールとして 2 回読み込む。
  読み込みが無駄になるうえ、`Registry` や `SafeHtml` などのクラスが 2 つずつになり、正しく動く保証が無くなる。
  キャッシュ対策はフォルダ名で行う。
:::

### 3. import map を書く

tajushin を使うページの `<head>` の、どの `<script type="module">` よりも前に書く。
これで、スクリプトから `import { Registry } from "tajushin/core"` のように、このドキュメントと同じ名前で読める。
名前ごとに書くが、行き先は 4 つのファイルで、同じ URL に向けた名前はブラウザが 1 つのモジュールとして 1 回だけ読む。

```html
<script type="importmap">
  {
    "imports": {
      "tajushin/core": "/tajushin/0.1.0/tajushin.min.js",
      "tajushin/renderer": "/tajushin/0.1.0/tajushin.min.js",
      "tajushin/blocks": "/tajushin/0.1.0/tajushin.min.js",
      "tajushin/blocks/html": "/tajushin/0.1.0/tajushin.min.js",
      "tajushin/storage": "/tajushin/0.1.0/tajushin.min.js",
      "tajushin/client": "/tajushin/0.1.0/tajushin-client.min.js",
      "tajushin/blocks/client": "/tajushin/0.1.0/tajushin-client.min.js",
      "tajushin/editor": "/tajushin/0.1.0/tajushin-editor.min.js",
      "tajushin/preview": "/tajushin/0.1.0/tajushin-editor.min.js",
      "tajushin/richtext": "/tajushin/0.1.0/tajushin-richtext.min.js"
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
<link rel="stylesheet" href="/tajushin/0.1.0/tajushin.css" />
<link rel="stylesheet" href="/site.css" />
```

## 読み込むもの

| import する名前 | ファイル | 内容 |
| --- | --- | --- |
| `tajushin/core` | `tajushin.min.js` | Definition・Registry・Resolve（保存した JSON から描く木を作る）。編集の操作（Session）も入っている |
| `tajushin/renderer` | `tajushin.min.js` | Renderer の契約と、HTML の文字列で描く `createHtmlRenderer`・`` html`…` ``・サニタイザ。保存した内容を公開ページの HTML にする `renderPublished` |
| `tajushin/blocks` | `tajushin.min.js` | [基本ブロックセット](/guide/blocks)の Definition |
| `tajushin/blocks/html` | `tajushin.min.js` | 基本ブロックセットの描き方 |
| `tajushin/storage` | `tajushin.min.js` | 保存先（Storage・画像の保存先）の契約と localStorage 版。無ければ作って保存する `loadOrCreate` |
| `tajushin/client` | `tajushin-client.min.js` | 描いた HTML に残った[表示条件](/guide/conditions)を評価する（`applyConditions`） |
| `tajushin/blocks/client` | `tajushin-client.min.js` | 描いた HTML に動きを付ける（`enableBlocks`） |
| `tajushin/editor` | `tajushin-editor.min.js` | 編集画面（`mountEditor`）と確認のダイアログ |
| `tajushin/preview` | `tajushin-editor.min.js` | プレビュー iframe の中で動く Preview Agent（`startPreviewAgent`） |
| `tajushin/richtext` | `tajushin-richtext.min.js` | プレビューで文字をその場で編集する UI（ProseMirror を含む） |
| （CSS） | `tajushin.css` | 基本ブロックセットの CSS |

ブラウザは import したファイルと、そのファイルが読むファイルだけを読み込む。ページごとに読む JS は次のとおり
（大きさは gzip。どのページも、ほかに `tajushin.css` の約 2.7 kB を読む）。

| ページ | 読むファイル | 大きさ |
| --- | --- | --- |
| 公開ページ（[ブラウザで描く](/guide/publish#ブラウザで描く)） | `tajushin.min.js`・`tajushin-client.min.js` | 約 26 kB |
| 公開ページ（[サーバで描く](/guide/publish#サーバで描く)） | `tajushin-client.min.js` だけ | 約 3 kB |
| 管理画面（編集画面） | `tajushin.min.js`・`tajushin-client.min.js`・`tajushin-editor.min.js` | 約 49 kB |
| プレビュー | 上の 3 つと `tajushin-richtext.min.js` | 約 123 kB |

`tajushin.min.js` は DOM を使わないので、サーバでも動く。`tajushin-client.min.js` はほかのファイルを読まない。
`tajushin.min.js` は `tajushin-client.min.js` を読む（表示条件の評価に、公開ページと同じ関数を使うため）。
`tajushin-editor.min.js` は `tajushin.min.js` を、`tajushin-richtext.min.js` はその 2 つを読む。
編集画面とプレビューの JS は、「編集」を押したときなどに `import()` で読むと、公開ページを見るだけの人は読み込まずに済む
（[クイックスタート](/guide/quick-start)の例）。プレビューは、管理画面で読み込み済みの `tajushin-editor.min.js` で
先に描き始め、ProseMirror を含む `tajushin-richtext.min.js` が読めたら、その場での編集を足せる。

## サーバ（Node）で読む

Node は import map を読まないので、サーバで描く（SSR）ときは、サーバのプロジェクトに npm で入れる。
`package.json` の `exports` で、ブラウザと同じ名前（`tajushin/core` など）で読める。

```sh
npm install tajushin
```

ブラウザに置いた配布物と同じ版を入れる（`npm install tajushin@0.1.0`）。手元の配布物のフォルダを指して
`npm install ./vendor/tajushin` としてもよい。サイトの Definition と Renderer は、ブラウザと同じファイルを
サーバでも読める。書き方は[サーバで描く](/guide/publish#サーバで描く)。

## TypeScript で使う

配布物には型（`types/` の `.d.ts`）が入っている。配布物の `package.json` の `exports` が、import する名前ごとに型を指すので、
パッケージとして入れれば、`import { Registry } from "tajushin/core"` と書くだけで型が付く。
`tsconfig.json` の `moduleResolution` は、`Bundler`（Vite のひな形の既定）でも `NodeNext` でもよい。

```sh
npm install --save-dev tajushin@0.1.0   # ブラウザに置いた配布物と同じ版
```

配布物をサイトのリポジトリに写して使う（`vendor/tajushin/` など）ときも、サイトの `package.json` の `dependencies` に
`"tajushin": "file:./vendor/tajushin"` と書いて `npm install` すれば、同じように読める（バンドラの alias も要らない）。

バンドラの alias で読むまま型だけを付けるなら、`tsconfig.json` の `paths` で型を指す。`tajushin/blocks/html`・
`tajushin/blocks/client` はフォルダの中のファイルなので、別に書く（ほかの名前より先に当たる）。

```json
{
  "compilerOptions": {
    "paths": {
      "tajushin/*": ["./vendor/tajushin/types/*/index.d.ts"],
      "tajushin/blocks/html": ["./vendor/tajushin/types/blocks/html.d.ts"],
      "tajushin/blocks/client": ["./vendor/tajushin/types/blocks/client.d.ts"]
    }
  }
}
```

`tajushin/richtext` の型は ProseMirror の型を参照する。`tajushin/richtext` を使うなら、ProseMirror のパッケージ
（`prosemirror-model`・`prosemirror-state`・`prosemirror-view`。tajushin の任意の peerDependencies）も開発用に入れるか、
`skipLibCheck: true`（Vite のひな形の既定）にする。ほかの名前の型は、ほかのパッケージの型を参照しない。

`npm run build:lib` は、配布物だけを置いたプロジェクト（`Bundler` と `NodeNext`）で、import する名前ごとに型が付くかを確かめる
（`scripts/package-types-check.ts`）。型が付かなければ、ビルドが失敗する。

## AI エージェントに頼むとき

組み込みを AI エージェントに頼むときは、組み込みの手引き（`llms-full.txt`）を読ませる。始める前に決めること・
読むページ（このドキュメントのパスと見出し）・間違えやすいところ（気を付けること）を、1 つの Markdown にまとめたもの。

| 置き場所 | 中身 |
| --- | --- |
| 配布物の `llms-full.txt`（`/tajushin/0.1.0/llms-full.txt` など） | その配布物の版の手引き |
| ドキュメントの `/docs/llms-full.txt` | このドキュメントと同じ版の手引き |
| ドキュメントの `/docs/llms.txt` | 手引きとドキュメントのページへの案内（[llms.txt](https://llmstxt.org/) の形） |

サイトに配布物を置いてあるなら、配布物の中の `llms-full.txt` を読ませる。ドキュメントのものは、置いた配布物より新しい版のことがある。

## コード例の読み方

このドキュメントのコード例の多くは TypeScript で書いている。バンドラを使わないサイトでは、型の注釈
（`: Promise<void>`・`<HTMLElement>`・`!`・`import type` など）を外し、相対の import に拡張子を付ける
（`./definitions` → `./definitions.js`。ブラウザは拡張子を補わない）。
`npm run build` が作るデモの `dist/site/` が、`demo/site/` の TypeScript をそのように直したもの。

## バンドラで src を読む

バンドラを使うサイトは、ふつうは npm から入れる（[バンドラのあるサイトで使う](/guide/bundler)）。
Vue・React・Svelte の Adapter（まだ npm のパッケージに入れていない）を使うときなどは、リポジトリの `src/` を読むこともできる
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
