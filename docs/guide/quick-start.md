# クイックスタート

[基本ブロックセット](/guide/blocks)を使って、既存のページの 1 か所を tajushin で編集できるようにする最小の組み込み。
バンドラは使わず、ブラウザがそのまま読む JavaScript で書く。
[インストール](/guide/installation)を済ませ、配布物をサイトの `/tajushin/0.1.0/`（版ごとのフォルダ）に置いておく。保存先はブラウザの localStorage を使う（試すため）。

作るもの（サイトのルートに置く）:

```
index.html       ページ。import map・CSS・スクリプトを読み込み、tajushin が描く場所と「編集」のボタンを置く
site.css         サイトの CSS
definitions.js   ページの型（Definition）と Registry
renderer.js      描き方（Renderer）
main.js          公開ページで描く・編集画面を開く・プレビューとして動く
tajushin/0.1.0/  配布物（dist/tajushin/ の中身を写したもの）
```

どれも静的なファイルなので、静的なファイルを返すサーバならどれでも動く（`python3 -m http.server` など。
`file://` で開くと ES モジュールを読めない）。

## 1. ページ

`<head>` に import map を書き（[インストール](/guide/installation#_3-import-map-を書く)と同じもの）、CSS とスクリプトを読み込む。
tajushin が描く場所（`#content`）と、編集画面を置く場所（`#editor`）を用意する。
編集画面のプレビューには、同じページに `?tajushin=preview` を付けて読み込む（このとき `main.js` はプレビューとして動く）。

```html
<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <script type="importmap">
      {
        "imports": {
          "tajushin/core": "/tajushin/0.1.0/tajushin.min.js",
          "tajushin/renderer": "/tajushin/0.1.0/tajushin.min.js",
          "tajushin/blocks": "/tajushin/0.1.0/tajushin.min.js",
          "tajushin/blocks/html": "/tajushin/0.1.0/tajushin.min.js",
          "tajushin/storage": "/tajushin/0.1.0/tajushin.min.js",
          "tajushin/blocks/client": "/tajushin/0.1.0/tajushin-client.min.js",
          "tajushin/editor": "/tajushin/0.1.0/tajushin-editor.min.js",
          "tajushin/preview": "/tajushin/0.1.0/tajushin-editor.min.js",
          "tajushin/richtext": "/tajushin/0.1.0/tajushin-richtext.min.js"
        }
      }
    </script>
    <link rel="stylesheet" href="/tajushin/0.1.0/tajushin.css" />
    <link rel="stylesheet" href="/site.css" />
    <script type="module" src="/main.js"></script>
  </head>
  <body>
    <header>サイトのヘッダー <button id="edit" type="button">編集</button></header>
    <main id="content"></main>
    <div id="editor"></div>
  </body>
</html>
```

## 2. CSS

基本ブロックセットの CSS（`/tajushin/0.1.0/tajushin.css`）は、ページで先に読み込んである。
サイトの CSS では、色にサイトの色を渡す（[見た目を変える](/guide/blocks#見た目を変える)）。

```css
/* site.css */
:root {
  --tajushin-color-accent: #c2410c;
  --tajushin-color-background: #fff; /* ページの背景と同じ色（線に重ねる見出しが線を切る） */
}
```

## 3. Definition

ブロックは基本ブロックセットのものを使うので、サイトが書くのはページ（ルート）の型だけ。
ページには、全ブロック共通の余白の props（`commonMarginProps()`）を足す。

```js
// definitions.js
import { Registry, defineType } from "tajushin/core";
import { basicBlocks, commonMarginProps } from "tajushin/blocks";

export const page = defineType({
  type: "mysite:page", // 名前空間はサイトのもの（"tajushin:" は基本ブロックセットが使う）
  version: 1,
  groups: [],
  props: commonMarginProps(),
  slots: { main: { kind: "blocks", accept: { groups: ["block"] }, label: "本文" } },
  editor: { label: "ページ" },
});

export const registry = new Registry([page, ...basicBlocks]);
```

## 4. Renderer

ページの描き方だけを書き、基本ブロックセットの描き方と一緒に渡す。ページは、ブロックを並べる要素に `tajushin-slot` を付ける。
サイトのファイルを読むときは、拡張子まで書く（`./definitions.js`）。

```js
// renderer.js
import { basicBlockComponents, commonMarginStyle } from "tajushin/blocks/html";
import { createHtmlRenderer, html } from "tajushin/renderer";
import { page } from "./definitions.js";

export const renderer = createHtmlRenderer({
  [page.type]: ({ props, slots }) =>
    html`<div class="tajushin-slot" style="${commonMarginStyle(props, page)}">${slots.main ?? ""}</div>`,
  ...basicBlockComponents,
});
```

## 5. 公開ページ・編集画面・プレビュー

編集画面（`tajushin/editor`）と、プレビューで使うもの（`tajushin/preview`・`tajushin/richtext`）は、
要るときに `import()` で読む。公開ページを見るだけの人は、これらを読み込まない。

```js
// main.js
import { basicBlockSet } from "tajushin/blocks";
import { enableBlocks } from "tajushin/blocks/client";
import { resolve } from "tajushin/core";
import { createLocalStorageAdapter } from "tajushin/storage";
import { page, registry } from "./definitions.js";
import { renderer } from "./renderer.js";

const storage = createLocalStorageAdapter({ prefix: "mysite:" });
const content = document.querySelector("#content");

/** 保存した内容。無ければ、空のページを作って保存する（編集画面は、保存してある内容を開く） */
async function loadRoot() {
  const saved = await storage.load("home");
  if (saved) return saved;
  const node = registry.createNode(page.type);
  await storage.save({ format: "tajushin/1", id: "home", kind: "page", revision: 0, node }, 0);
  return await storage.load("home");
}

if (new URLSearchParams(location.search).get("tajushin") === "preview") {
  // 編集画面のプレビュー iframe として開かれた。中身は編集画面から受け取って描く
  const [{ startPreviewAgent }, { createRichTextEditors }] = await Promise.all([import("tajushin/preview"), import("tajushin/richtext")]);
  startPreviewAgent({ container: content, renderer, editors: createRichTextEditors() });
} else {
  // 公開ページ。保存した内容を描き、ディスクロージャーの開閉などの動きを付ける
  const render = async () => {
    const root = await loadRoot();
    content.innerHTML = await renderer.renderToString(resolve(root.node, { registry }), { mode: "publish" });
  };
  await render();
  enableBlocks(content);

  document.querySelector("#edit").addEventListener("click", async () => {
    const { mountEditor } = await import("tajushin/editor");
    await mountEditor({
      container: document.querySelector("#editor"),
      registry,
      storage,
      rootId: "home",
      preview: { url: "/?tajushin=preview" },
      blockSets: [basicBlockSet], // パレットに「基本ブロックセット」の見出しを付ける
      onClose: ({ saved }) => {
        if (saved) void render();
      },
    });
  });
}
```

「編集」を押すと編集画面が開く。左のパレットからブロックを足し、プレビューで選んで文字をもう一度クリックすると、
その場で書き換えられる。保存して閉じると、公開ページが描き直される。

## 次に読むもの

- [組み込みの詳細](/guide/setup) … それぞれの部品の書き方と、サーバに保存する Storage・画像の保存先
- [公開ページで描く](/guide/setup#公開ページで描く) … サーバで描く（SSR）・保存するときに描く
- [基本ブロックセット](/guide/blocks) … ブロックの一覧・CSS の上書き
- [カスタムブロック](/guide/custom-blocks) … サイトのブロックを足す・基本ブロックを元に作る
- [プレビューの読み込み方](/preview/) … テンプレートで開く
- [デモの使い方](/guide/demo) … `npm run build` が作る、バンドラ無しのデモ（`dist/`）
