# テンプレート（静的HTML）

テンプレートの HTML を文字列で渡す方式。Editor はその HTML を、管理画面と同じオリジンの `srcdoc` で
プレビュー iframe に読み込む。サイトの CSS と Preview Agent の入口は、`stylesheets`・`scripts` で URL を渡し、
Editor に HTML の `<head>` へ足してもらう。

デモでは「編集: テンプレート（静的HTML）」のボタンがこの方式で、`demo/index.html` の
`<template id="tajushin-template">` の中身を渡す。

## しくみ

```
管理画面（/）
  └─ mountEditor({ preview: { html, stylesheets, scripts } })
       └─ html（<template> の中身）の先頭に <link>・<script> を足す
            └─ srcdoc でプレビュー iframe に読み込む
                 └─ 足した <script> が Preview Agent を起動する
                      └─ Agent が data-tajushin-root の要素に描く
```

## コード例

### テンプレートの HTML

`<template>` の中身はページには描かれず、中の `<style>` もページには効かない。
内容を描く場所に `data-tajushin-root` を付ける。

```html
<template id="tajushin-template">
  <style>
    .lp-hero { padding: 48px 24px; background: linear-gradient(135deg, #1d2433, #3b4a6b); color: #fff; }
  </style>
  <section class="lp-hero">
    <p>特集ページ</p>
  </section>
  <main class="content" data-tajushin-root></main>
</template>
```

### Editor を開く

```ts
import siteCssUrl from "./site.css?url";

async function openEditor(): Promise<void> {
  const [{ mountEditor }, { PREVIEW_SCRIPT_URL }] = await Promise.all([
    import("tajushin/editor"),
    import("./preview-entry"), // 入口の URL を知るために読み込む（管理画面では Agent を起動しない）
  ]);
  await mountEditor({
    container: document.querySelector<HTMLElement>("#tajushin-editor")!,
    registry,
    storage,
    rootId: "home",
    preview: {
      html: document.querySelector<HTMLTemplateElement>("#tajushin-template")!.innerHTML,
      stylesheets: [siteCssUrl], // サイトの CSS
      scripts: [PREVIEW_SCRIPT_URL], // Preview Agent の入口
    },
    template: "lp", // このテンプレートのテンプレート固有ブロックを表示する
  });
}
```

`preview-entry.ts` は [テンプレート（URL）](/preview/template-url#preview-agent-の入口) と同じもの。
`import.meta.url` で自分の URL を公開し、iframe の外では Agent を起動しない。

### ビルドでファイル名が変わるものの URL

サイトの CSS と Preview Agent の入口は、ビルドするとハッシュ付きのファイル名になる。
HTML の文字列には書けないので、実行時に求めて渡す。

| 渡すもの | 求め方 | 開発時 | ビルド後 |
| --- | --- | --- | --- |
| サイトの CSS | `import siteCssUrl from "./site.css?url"` | `/site/site.css` | `/assets/site-XXXX.css` |
| Preview Agent の入口 | 入口のモジュールの `import.meta.url` | `…/site/preview-entry.ts` | `…/assets/preview-entry-XXXX.js` |

## 足されるタグの位置

Editor は `<link>` と `<script type="module">` を HTML の先頭（`<!doctype>` があればその後ろ）に足す。
テンプレート自身の `<style>` より前に入るので、**サイトの CSS はテンプレートの CSS で上書きできる**。

HTML に自分で `<script>` や `<link>` を書いてあれば、`scripts`・`stylesheets` は要らない。

## 気をつけること

- `srcdoc` の文書は管理画面のオリジンを引き継ぐ。別のオリジンでは動かせない。
- `srcdoc` の文書の相対 URL は管理画面のページの URL を基準に解決される。画像などの URL は絶対パスで書くとよい。
- `html` は Editor を開くときに読む。開いたあとに `<template>` を書き換えても、開いているプレビューは変わらない。

::: details デモのファイル
<<< @/../demo/index.html
:::
