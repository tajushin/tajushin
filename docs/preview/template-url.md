# テンプレート（URL）

編集用に用意したテンプレートのページを、URL でプレビューに読み込む方式。
テンプレートのページは、サイトの CSS と Preview Agent の入口を自分で読み込み、
内容を描く場所に `data-tajushin-root` を付けておく。

デモでは「編集: テンプレート（URL）」のボタンがこの方式で、`demo/templates/notice.html` を読み込む。

## しくみ

```
管理画面（/）
  └─ mountEditor({ preview: { url: "/templates/notice.html" } })
       └─ プレビュー iframe に /templates/notice.html を読み込む
            ├─ <link> でサイトの CSS を読み込む
            └─ <script> で Preview Agent の入口を読み込む
                 └─ Agent が data-tajushin-root の要素に描く
```

## コード例

### Editor を開く（管理画面の側）

```ts
await mountEditor({
  container: document.querySelector<HTMLElement>("#tajushin-editor")!,
  registry,
  storage,
  rootId: "home",
  preview: { url: "/templates/notice.html" },
  template: "notice", // このテンプレートのテンプレート固有ブロックを表示する
});
```

`template` は、このテンプレートが持つブロック（[テンプレート固有ブロック](/preview/template-blocks)）を表示するためのもの。
デモの notice テンプレートには「お知らせカード」がある。

### テンプレートのページ

```html
<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <title>お知らせ — サンプルサイト</title>
    <!-- サイトの CSS と、Preview Agent の入口を自分で読み込む -->
    <link rel="stylesheet" href="/site/site.css" />
    <script type="module" src="/site/preview-entry.ts"></script>
    <style>
      /* テンプレートだけの飾り */
      .notice-body { max-width: 640px; margin: 32px auto; padding: 32px; background: #fff; }
    </style>
  </head>
  <body>
    <header class="notice-header">
      <h1>サンプルサイトからのお知らせ</h1>
    </header>
    <!-- 中身を描く場所 -->
    <article class="notice-body" data-tajushin-root></article>
  </body>
</html>
```

### Preview Agent の入口

テンプレートが `<script>` で読み込むモジュール。iframe の中で読み込まれたときだけ Agent を起動する。

```ts
import { startPreview } from "./preview";

/** このスクリプトの URL（ビルド後はハッシュ付きのファイル名になるので、実行時に求める） */
export const PREVIEW_SCRIPT_URL = import.meta.url;

// 管理画面が URL を知るために読み込んだときは起動しない
if (window.parent !== window) {
  startPreview().catch((err: unknown) => console.error(err));
}
```

`startPreview()` に `container` を渡さないので、Agent は `data-tajushin-root` の要素に描く。
`PREVIEW_SCRIPT_URL` は、[静的HTML](/preview/template-static)・[動的](/preview/template-dynamic) の方式で
Editor にこの入口の URL を教えるためのもの。URL の方式だけなら要らない。

## ビルドするとき

テンプレートのページも Vite のビルドの入力に加える。こうすると、テンプレートの中の
`/site/site.css` と `/site/preview-entry.ts` が、ビルド後のハッシュ付きのファイル名に書き換わる。

```ts
// vite.config.ts
export default defineConfig({
  root: "demo",
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./demo/index.html", import.meta.url)),
        // URL で渡すテンプレートのページもビルドする
        notice: fileURLToPath(new URL("./demo/templates/notice.html", import.meta.url)),
      },
    },
  },
});
```

## 気をつけること

- テンプレートのページは、ふつうのページとして直接開くこともできる。そのときは入口のスクリプトが
  Agent を起動しないので、描く場所は空のまま。
- テンプレートの `<style>` はサイトの CSS の後ろに書くと、サイトの CSS を上書きできる。

::: details デモのファイル
<<< @/../demo/templates/notice.html

<<< @/../demo/site/preview-entry.ts
:::
