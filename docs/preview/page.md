# ページ全体

サイトのページそのものをプレビューに読み込む方式。ページのヘッダーやナビゲーションはそのままで、
tajushin が描く場所（デモでは `#content`）の中身だけを Preview Agent が差し替える。
公開したときの見え方のまま編集できる。

デモでは「ページの中で編集」と「全画面で編集」のボタンがこの方式（2 つの違いは編集画面の置き方だけ）。

## しくみ

同じページを、URL のクエリで 2 通りに動かす。

| URL | 動き |
| --- | --- |
| `/` | 公開ページ。保存した内容を公開モードで描き、「編集」のボタンで Editor を開く |
| `/?tajushin=preview` | プレビュー。公開モードの描画はせず、Preview Agent を起動する |

```
管理画面（/）
  └─ mountEditor({ preview: { url: "/?tajushin=preview" } })
       └─ プレビュー iframe に /?tajushin=preview を読み込む
            └─ ページのスクリプトが Preview Agent を起動する
                 └─ Agent が #content に描く（まわりはサイトのまま）
```

## コード例

### Editor を開く（管理画面の側）

```ts
const { mountEditor } = await import("tajushin/editor");
await mountEditor({
  container: document.querySelector<HTMLElement>("#tajushin-editor")!,
  registry,
  storage,
  rootId: "home",
  preview: { url: "/?tajushin=preview" },
  onClose: ({ saved }) => {
    if (saved) void renderPage();
  },
});
```

### ページのスクリプト（プレビューの側）

ページのいつものスクリプトの中で、プレビューとして開かれたかどうかで分ける。
プレビューのときは、編集画面に要らないもの（「編集」のボタンなど）を取り除き、描く場所を `container` で渡して
Preview Agent を起動する。描く場所を渡すので、`data-tajushin-root` は要らない。

```ts
const content = document.querySelector<HTMLElement>("#content")!;
const isPreview = new URLSearchParams(location.search).get("tajushin") === "preview";

if (isPreview) {
  // プレビューでは押しても動かない、編集のボタンなどのデモの操作（data-demo-control を付けたもの）を出さない
  for (const control of document.querySelectorAll("[data-demo-control]")) control.remove();
  const { startPreview } = await import("./preview");
  await startPreview(content); // startPreviewAgent({ container: content, renderer }) を呼ぶ
} else {
  await renderPage(); // 公開モードで描く
  // 「編集」のボタンに openEditor を付ける…
}
```

`startPreview` は [組み込みの流れ](/guide/open-editor#preview-agent-を起動する) のもの（デモの `demo/site/preview.ts`）。

### ページの HTML

描く場所を 1 つ空けておく。サイトの CSS とスクリプトは、ふだんのページのまま読み込む。

```html
<header class="site-header">…</header>

<!-- tajushin が描く場所 -->
<main class="content" id="content"></main>

<!-- tajushin の Editor を置く場所 -->
<div id="tajushin-editor"></div>

<script type="module" src="./site/main.ts"></script>
```

## 気をつけること

- プレビューのときに、公開モードの描画（保存した内容を読んで `#content` に描く処理）を走らせない。
  Agent の描画と競合する。
- プレビューの中では、リンクの遷移やフォームの送信は Agent が止める。ページの中のほかのスクリプト
  （メニューの開閉など）は動くので、プレビューで邪魔になるものはプレビューのときだけ止める。
- 別のオリジンのページを読み込むなら、`preview: { url, origin }` と `startPreviewAgent({ parentOrigin })` を合わせる。

::: details デモのファイル
<<< @/../demo/index.html

<<< @/../demo/site/preview.ts
:::
