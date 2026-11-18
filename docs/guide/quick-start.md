# クイックスタート

[基本ブロックセット](/guide/blocks)を使って、既存のページの 1 か所を tajushin で編集できるようにする最小の組み込み。
[インストール](/guide/installation)を済ませておく。保存先はブラウザの localStorage を使う（試すため）。

作るもの:

```
index.html       ページ。tajushin が描く場所と、「編集」のボタンを置く
site.css         サイトの CSS。基本ブロックセットの CSS を読み込む
definitions.ts   ページの型（Definition）と Registry
renderer.ts      描き方（Renderer）
main.ts          公開ページで描く・編集画面を開く・プレビューとして動く
```

## 1. ページ

tajushin が描く場所（`#content`）と、編集画面を置く場所（`#editor`）を用意する。
編集画面のプレビューには、同じページに `?tajushin=preview` を付けて読み込む（このとき `main.ts` はプレビューとして動く）。

```html
<!doctype html>
<html lang="ja">
  <head>
    <meta charset="UTF-8" />
    <script type="module" src="/main.ts"></script>
  </head>
  <body>
    <header>サイトのヘッダー <button id="edit" type="button">編集</button></header>
    <main id="content"></main>
    <div id="editor"></div>
  </body>
</html>
```

## 2. CSS

基本ブロックセットの CSS を、サイトの CSS の先頭で読み込む。色はサイトの色を渡す（[見た目を変える](/guide/blocks#見た目を変える)）。

```css
@import "tajushin/blocks/blocks.css";

:root {
  --tajushin-color-accent: #c2410c;
  --tajushin-color-background: #fff; /* ページの背景と同じ色（線に重ねる見出しが線を切る） */
}
```

## 3. Definition

ブロックは基本ブロックセットのものを使うので、サイトが書くのはページ（ルート）の型だけ。
ページには、全ブロック共通の余白の props（`commonMarginProps()`）を足す。

```ts
// definitions.ts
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

```ts
// renderer.ts
import { basicBlockComponents, commonMarginStyle } from "tajushin/blocks/html";
import { createHtmlRenderer, html } from "tajushin/renderer";
import { page } from "./definitions";

export const renderer = createHtmlRenderer({
  [page.type]: ({ props, slots }) =>
    html`<div class="tajushin-slot" style="${commonMarginStyle(props, page)}">${slots.main ?? ""}</div>`,
  ...basicBlockComponents,
});
```

## 5. 公開ページ・編集画面・プレビュー

```ts
// main.ts
import "./site.css";
import { basicBlockSet } from "tajushin/blocks";
import { enableBlocks } from "tajushin/blocks/client";
import { resolve, type RootSnapshot } from "tajushin/core";
import { createLocalStorageAdapter } from "tajushin/storage";
import { page, registry } from "./definitions";
import { renderer } from "./renderer";

const storage = createLocalStorageAdapter({ prefix: "mysite:" });
const content = document.querySelector<HTMLElement>("#content")!;

/** 保存した内容。無ければ、空のページを作って保存する（編集画面は、保存してある内容を開く） */
async function loadRoot(): Promise<RootSnapshot> {
  const saved = await storage.load("home");
  if (saved) return saved;
  const node = registry.createNode(page.type);
  await storage.save({ format: "tajushin/1", id: "home", kind: "page", revision: 0, node }, 0);
  return (await storage.load("home"))!;
}

if (new URLSearchParams(location.search).get("tajushin") === "preview") {
  // 編集画面のプレビュー iframe として開かれた。中身は編集画面から受け取って描く
  const [{ startPreviewAgent }, { createRichTextEditors }] = await Promise.all([import("tajushin/preview"), import("tajushin/richtext")]);
  startPreviewAgent({ container: content, renderer, editors: createRichTextEditors() });
} else {
  // 公開ページ。保存した内容を描き、ディスクロージャーの開閉などの動きを付ける
  const render = async (): Promise<void> => {
    const root = await loadRoot();
    content.innerHTML = await renderer.renderToString(resolve(root.node, { registry }), { mode: "publish" });
  };
  await render();
  enableBlocks(content);

  document.querySelector("#edit")!.addEventListener("click", async () => {
    const { mountEditor } = await import("tajushin/editor");
    await mountEditor({
      container: document.querySelector<HTMLElement>("#editor")!,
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
- [基本ブロックセット](/guide/blocks) … ブロックの一覧・CSS の上書き
- [カスタムブロック](/guide/custom-blocks) … サイトのブロックを足す・基本ブロックを元に作る
- [プレビューの読み込み方](/preview/) … テンプレートで開く
