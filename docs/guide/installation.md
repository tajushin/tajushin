# インストール

tajushin は、まだパッケージとして公開していない。いまはリポジトリを取得し、サイトのビルドから
リポジトリの `src/` を読み込んで使う。パッケージに分けたあとも、import する名前（`tajushin/core` など）は同じにする予定。

## 必要なもの

| もの | 内容 |
| --- | --- |
| Node.js | Vite 8 が動く版 |
| ビルド | Vite を想定している（alias で `tajushin/*` を `src/` に向ける）。ほかのバンドラでも、同じ alias を書けば使える |
| ブラウザ | `:has()` と `@property` に対応したもの（Chrome・Edge 105 以降、Safari 16.4 以降、Firefox 128 以降）。基本ブロックセットの CSS が使う |

## 手順

### 1. リポジトリを取得する

```sh
git clone <tajushin のリポジトリ> tajushin
cd tajushin
npm install
npm run dev      # デモが http://localhost:5173/ で開く（動くことを確かめる）
```

### 2. サイトに依存を足す

リッチテキストのその場の編集（`tajushin/richtext`）は ProseMirror を使う。サイトの側にも入れる。

```sh
npm install prosemirror-commands prosemirror-history prosemirror-keymap prosemirror-model prosemirror-state prosemirror-view
```

### 3. `tajushin/*` を読めるようにする

サイトの `vite.config.ts` に alias を足す（`../tajushin` は手順 1 で取得した場所）。
基本ブロックセットは、中のファイル・フォルダ（`tajushin/blocks/html`・`tajushin/blocks/blocks.css`・`tajushin/blocks/frame` など）も読めるようにする。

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
  build: { target: "esnext" }, // 例では top-level await を使う
});
```

TypeScript を使うなら、`tsconfig.json` の `paths` にも同じ向き先を書く。

```json
{
  "compilerOptions": {
    "moduleResolution": "Bundler",
    "paths": {
      "tajushin/blocks/*": ["../tajushin/src/blocks/*"],
      "tajushin/*": ["../tajushin/src/*/index.ts"]
    }
  }
}
```

## 読み込むもの

| import する名前 | 内容 | 使う場所 |
| --- | --- | --- |
| `tajushin/core` | Definition・Registry・Session・Resolve。DOM に依存しない | どこでも |
| `tajushin/renderer` | Renderer の契約と、HTML の文字列で描く `createHtmlRenderer`・`` html`…` ``・サニタイザ | 公開ページ・プレビュー・サーバ |
| `tajushin/blocks` | [基本ブロックセット](/guide/blocks)の Definition | どこでも |
| `tajushin/blocks/html` | 基本ブロックセットの描き方 | 公開ページ・プレビュー・サーバ |
| `tajushin/blocks/client` | 基本ブロックセットの、公開ページの動き（`enableBlocks`） | 公開ページ |
| `tajushin/blocks/blocks.css` | 基本ブロックセットの CSS | 公開ページ・プレビュー |
| `tajushin/editor` | 編集画面（`mountEditor`）と確認のダイアログ | 管理画面 |
| `tajushin/preview` | プレビュー iframe の中で動く Preview Agent（`startPreviewAgent`） | プレビュー |
| `tajushin/richtext` | プレビューでのその場の編集（ProseMirror） | プレビュー |
| `tajushin/storage` | 保存先（Storage・画像の保存先）の契約と localStorage 版 | 管理画面・公開ページ |

次は[クイックスタート](/guide/quick-start)で、基本ブロックセットを使った最小の組み込みを作る。
