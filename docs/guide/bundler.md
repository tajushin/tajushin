# バンドラのあるサイトで使う（npm）

Vite・webpack などのバンドラで作っているサイトは、npm から入れる。import する名前（`tajushin/core` など）は、
このドキュメントのほかのページと同じ。import map は要らない。

バンドラを使わないサイトは[インストール](/guide/installation)（Releases の zip を置いて import map で読む）を、
PHP のレンタルサーバなら[PHP のサーバで使う](/guide/tajushin-php)を読む。

## 入れる

```sh
npm install tajushin
```

中身は、バンドラを使わないサイトに置く配布物（[インストール](/guide/installation)の `tajushin/`）と同じ。
役割ごとの 4 つの ES モジュール・基本ブロックセットの CSS・型（`.d.ts`）・組み込みの手引き（`llms-full.txt`）が入っている。
ProseMirror は中に含めてあるので、ほかに入れるものは無い。

## 読み込む

スクリプトから、ほかのページと同じ名前で import する。基本ブロックセットの CSS は、スクリプトから import する
（サイトの CSS より先に読み込む）。

```ts
import "tajushin/tajushin.css";
import { Registry, defineType } from "tajushin/core";
import { basicBlocks } from "tajushin/blocks";
import { basicBlockComponents } from "tajushin/blocks/html";
import { createHtmlRenderer, renderPublished } from "tajushin/renderer";
import { createLocalStorageAdapter, loadOrCreate } from "tajushin/storage";
```

組み込みの中身（Definition・Renderer・公開ページで描く・編集画面を開く・プレビュー）は、バンドラを使わないときと同じ。
[クイックスタート](/guide/quick-start)の `main.js` は、import map の代わりに上の CSS の import を足せば、そのまま動く。
続きは[組み込みの流れ](/guide/setup)にある。

編集画面とプレビューの JS（`tajushin/editor`・`tajushin/preview`・`tajushin/richtext`）は、「編集」を押したときなどに
`import()` で読むと、公開ページを見るだけの人は読み込まずに済む（バンドラが別のファイルに分ける）。

::: warning 編集画面は HTTPS か localhost で開く
編集画面は、HTTPS か `localhost` のページでだけ開く（[編集画面を開く](/guide/open-editor#editor-を開く)）。
開発サーバを LAN の IP アドレスで開くと、編集画面は開かない。
:::

## TypeScript

型はパッケージに入っているので、import するだけで付く。`tsconfig.json` の `moduleResolution` は、`Bundler`
（Vite のひな形の既定）でも `NodeNext` でもよい。

`tajushin/richtext` の型は ProseMirror の型を参照する。`skipLibCheck: true`（Vite のひな形の既定）なら何もしなくてよい。
切っているなら、ProseMirror のパッケージ（`prosemirror-model`・`prosemirror-state`・`prosemirror-view`）も開発用に入れる。

## サーバ（Node）で描く

`tajushin/renderer`・`tajushin/core`・`tajushin/blocks/html` は DOM を使わないので、サーバでも動く。
保存した内容を、サーバで公開ページの HTML にできる（[サーバで描く](/guide/publish#サーバで描く)）。

## Vue・React・Svelte の部品で描く

Vue・React・Svelte の Adapter（`tajushin/vue` など）は、まだこのパッケージに入れていない。
使い方は [Vue の部品で描く](/guide/vue) にあり、今はリポジトリの `src/` から読む（[インストール](/guide/installation#バンドラで-src-を読む)）。
