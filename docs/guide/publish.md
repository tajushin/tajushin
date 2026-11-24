# 公開ページで描く

保存した内容（JSON）を HTML にするのは runtime（`tajushin/core`・`tajushin/renderer`・`tajushin/blocks`・
`tajushin/blocks/html`）で、DOM を使わない。同じ Definition と Renderer で、ブラウザでもサーバでも描ける。
どこで描くかは、サイトに合わせて選ぶ。

::: info 図（NOW PRINTING）
![NOW PRINTING](/figures/now-printing.svg)

入れる図: 3 つの描き方を横に並べた流れの図。ブラウザで描く（公開ページを開くたびにブラウザが JSON を HTML にする）・サーバで描く（リクエストごとにサーバが HTML にする）・保存するときに描く（編集画面で保存するときにブラウザが HTML にし、サーバは保存して出すだけ）。
それぞれ、いつ・どこで HTML になるかと、公開ページのブラウザが読むものが分かるように。
:::

| 描く場所 | 公開ページのブラウザが読むもの | 向いているとき |
| --- | --- | --- |
| [ブラウザ](#ブラウザで描く) | runtime・`tajushin/blocks/client`・保存した内容 | サーバに手を入れずに試す（デモ・クイックスタート） |
| [サーバ（SSR）](#サーバで描く) | `tajushin/blocks/client`・`tajushin/client`（同じファイル） | サーバで Node が動く。表示が速く、検索エンジンにも本文が見える |
| [保存するとき](#保存するときに描く) | `tajushin/blocks/client`・`tajushin/client`（同じファイル） | サーバが Node でない（PHP など）。編集できる人を信頼できる |

どの場合も、描いた HTML に動きを付けるのはブラウザ（[動きを付ける](#動きを付ける)）。
ブロックに[表示条件](/guide/conditions)（端末・期間）を付けるなら、描く場所によって、条件を評価する文脈（`context`）の渡し方と、
公開ページで `applyConditions` を呼ぶかが変わる。

## ブラウザで描く

保存した内容を `renderPublished` で公開ページの HTML にする（`resolve` してから、Renderer に公開モードで描かせる）。

```ts
import { renderPublished } from "tajushin/renderer";

const root = await loadRoot();
// 表示条件は、今の端末と日時で評価する（端末の見分け方はサイトが決める）
const context = { device: matchMedia("(max-width: 600px)").matches ? "sp" : "pc", now: new Date().toISOString() };
document.querySelector("#content")!.innerHTML = await renderPublished(root, { registry, renderer, context });
```

`registry` で表示しない Node を外す。`template` を省くと
[テンプレートのブロック](/preview/template-blocks)はどれも描かない。`context`（端末・今の日時）を渡すと、
[表示条件](/guide/conditions#ブラウザで描く)を満たさないブロックを描かない。

## サーバで描く

Node は import map を読まないので、配布物をサーバのプロジェクトに npm で入れる（[インストール](/guide/installation#サーバ-node-で読む)）。
配布物の `package.json` の `exports` で、ブラウザと同じ名前（`tajushin/core` など）で読める。

サイトの Definition と Renderer は、ブラウザに配るファイルをそのままサーバでも読む。Node はファイルの中の
`tajushin/core` を、そのファイルから上のフォルダの `node_modules` で探すので、配るファイルはサーバのプロジェクトの中に置く。

```
mysite/
  package.json
  node_modules/tajushin/   npm install で入れた配布物（サーバが読む）
  server.js
  public/                  ブラウザに配るもの
    definitions.js  renderer.js  main.js  site.css
    tajushin/0.1.0/        配布物の写し（ブラウザが import map で読む）
```

```js
// server.js（Node）
import { renderPublished } from "tajushin/renderer";
import { registry } from "./public/definitions.js";
import { renderer } from "./public/renderer.js";

/** 保存した内容（RootSnapshot）を、公開ページの本文の HTML にする */
export function renderContent(snapshot) {
  return renderPublished(snapshot, { registry, renderer });
}
```

ページには描いた本文を入れ、ブラウザでは動きを付けるだけにする（`tajushin-client.min.js` だけを読む。runtime も保存した内容も読まない）。
import map は、「編集」で編集画面を開くページにだけ要る。

```html
<link rel="stylesheet" href="/tajushin/0.1.0/tajushin.css" />
<link rel="stylesheet" href="/site.css" />
<!-- … -->
<main id="content"><!-- renderContent が返した HTML --></main>
<script type="module">
  import { enableBlocks } from "/tajushin/0.1.0/tajushin-client.min.js";
  enableBlocks(document.querySelector("#content"));
</script>
```

`definitions.js`・`renderer.js` はサーバでも読むので、読み込んだときに `document`・`window` などを使わない
（使うのは、ブラウザでだけ呼ぶ関数の中にする）。

[表示条件](/guide/conditions#サーバで描く)を使うなら、`renderPublished` に今の日時（分かれば端末も）を渡し、
評価しなかった条件は公開ページで `applyConditions`（同じ `tajushin-client.min.js` にある）で評価する。

## 保存するときに描く

サーバで JavaScript を動かせないときは、編集画面で保存するときにブラウザで HTML にして、JSON と一緒に送る。
サーバは受け取った HTML を保存し、公開ページに出すだけでよい。[Storage](/guide/storage#storage-を用意する) の `save` で描く。
PHP のサーバなら、ログイン・保存の API・断片の書き出しまでそろえた例（[tajushin.php](/guide/tajushin-php)）がある。

```js
// storage.js（ブラウザ。API の形は例）
import { renderPublished } from "tajushin/renderer";
import { registry } from "./definitions.js";
import { renderer } from "./renderer.js";

export const storage = {
  async load(id) {
    const res = await fetch(`/api/pages/${encodeURIComponent(id)}`);
    if (res.status === 404) return null;
    return (await res.json()).snapshot;
  },
  async save(snapshot, baseRevision) {
    // 公開ページの HTML も作って一緒に送る
    const html = await renderPublished(snapshot, { registry, renderer });
    const res = await fetch(`/api/pages/${encodeURIComponent(snapshot.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", "If-Match": String(baseRevision) },
      body: JSON.stringify({ snapshot, html }),
    });
    if (res.status === 409) return { ok: false, conflict: (await res.json()).snapshot };
    return { ok: true, revision: (await res.json()).revision };
  },
};
```

気をつけること:

- **サーバは送られてきた HTML を検査せずに出す。** リッチテキストのサニタイズなど、HTML の安全はブラウザの Renderer に
  任せることになる。保存の API を呼べる人（編集できる人）を信頼できるときだけ使う。信頼できないなら、サーバで描く。
- **保存したときの HTML のまま変わらない。** Renderer や Definition を直したとき、サイトの Renderer が時刻などで
  描き分けるときは、保存してある HTML が古くなる。描き直すには、ページを開いて保存し直すか、Node で JSON から描き直す。
- **[表示条件](/guide/conditions#保存するときに描く)は公開ページで評価する。** 条件のあるブロックは `<template>` に入り、
  公開ページで `applyConditions` が評価する。条件を満たさないブロックも HTML には残るので、公開前に見せてはいけない内容には使わない。

## 動きを付ける

開閉のような動きのあるブロックは、描いた HTML に動きを付けるスクリプトを公開ページで動かす。
Renderer は HTML の文字列を返すだけなので、描いた要素に直接ではなく、描く場所でイベントを受ける（描き直しても効く）。
サーバで描いた HTML にも、そのまま動きを付けられる（ハイドレーションは要らない）。
基本ブロックセットの動き（ディスクロージャーの開閉とタブの切り替え）は、`tajushin/blocks/client` の `enableBlocks` で付ける。
ディスクロージャーは、公開モードでは開閉のボタンを描き、`enableBlocks` がボタンの `aria-expanded` と
`tajushin-disclosure--open` を切り替え、`blocks.css` がそれに合わせて中身の `grid-template-rows` を `0fr` ↔ `1fr` に動かす。
タブは、パネルを見出し付きで縦に並べた HTML で描き、`enableBlocks` がタブにする（JavaScript が動かなくても中身が読める。
[基本ブロックセット](/guide/blocks#公開ページの動き)）。
プレビュー（編集モード）ではクリックがブロックの選択に使われるので、編集モードではディスクロージャーを開いた状態で描き、`enableBlocks` も呼ばない。

```ts
import { enableBlocks } from "tajushin/blocks/client";

const content = document.querySelector<HTMLElement>("#content")!;
content.innerHTML = await renderPublished(root, { registry, renderer, context }); // context は「ブラウザで描く」と同じ
enableBlocks(content);
```
