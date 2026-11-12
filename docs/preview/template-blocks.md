# テンプレート固有ブロック

テンプレートが持つブロック。本文の途中に置け、ほかのブロックは ↑↓ でその前後へ移れる。

| 操作 | できるか |
| --- | --- |
| 設定（props）を変える | できる（インスペクタ・その場での編集） |
| 移動する（↑↓） | できる。ほかのブロックもその前後へ移れる |
| 追加する | **できない**（パレットに出ない） |
| 削除する | **できない**（削除のボタンが無く、Delete キーも効かない） |

表示されるのは、**そのテンプレートでプレビューを開いたときだけ**。ほかのテンプレートや
[ページ全体](/preview/page) の方式、公開ページには出ない。

デモでは、3 つのテンプレートにそれぞれ 1 つずつ、画像枠を SVG で描いたカードのブロックを用意している。
初期の内容では、どれも本文の 2 つ目のブロックの後ろにある。

| テンプレート | `template` | ブロック | 設定 |
| --- | --- | --- | --- |
| [URL](/preview/template-url) | `notice` | お知らせカード（ほかのお知らせ） | 見出し・表示する件数 |
| [静的HTML](/preview/template-static) | `lp` | 特集カード（ほかの特集） | 見出し・列の数 |
| [動的](/preview/template-dynamic) | `campaign` | 商品カード（キャンペーン対象の商品） | 見出し・並び順 |

カードの中身（お知らせの題名・商品など）はテンプレートが決め、利用者は変えられない。
変えられるのは Definition の props にしたものだけ。

## 見分け方

編集画面では、テンプレート固有ブロックとそれ以外のブロックを次のように描き分ける。

| | 通常のブロック | テンプレート固有ブロック |
| --- | --- | --- |
| プレビューの覆い | なし | 薄い灰色と斜線を重ねる（その場で編集している間は外す） |
| 選択・ホバーの枠 | 青 | 紫 |
| 選択枠の名札のアイコン | 本文の入った四角 | ヘッダーと段組みのあるレイアウト |
| インスペクタの見出し | アイコン＋名前 | アイコン＋名前＋「テンプレート固有」の印 |

覆いも枠も、Preview Agent がプレビューの文書の一番手前に置く Shadow DOM の中に描き、
ブロックの位置に合わせて重ねているだけ。サイトの要素にはクラスも style も足さないので、
サイトの CSS と互いに干渉しない（`body > :last-child` のようなセレクタも狂わない）。
覆いはクリックを下へ通すので、選択やその場での編集はそのままできる。公開ページには何も出ない。

Editor は、どの型がテンプレート固有ブロックかを Definition の `template` から求めて、描画のメッセージで Agent に送る。
アイコンは `tajushin/preview` の `BLOCK_ICON`・`TEMPLATE_ICON`（`blockIcon(kind)`）で、サイトの UI でも使える。

## しくみ

```
Definition に template: "notice" を付ける
  ├─ Session … 追加・削除を拒否する
  ├─ Editor  … パレットに出さず、削除のボタンを出さない
  └─ Resolve … ほかのテンプレートのものを描画の木から外す
       ├─ Editor は mountEditor の template を渡す
       └─ 公開ページは template を渡さない（どれも描かない）
```

ページの内容（Root）は 4 つの方式で同じなので、3 つのテンプレートのブロックはどれもページの内容に入っている。
表示しないブロックは Editor の ↑↓ でも数えないので、1 回押すと必ず見た目の位置が 1 つ変わる。

## コード例

### Definition

`template` に、そのブロックを持つテンプレートの名前（英小文字・数字・`-`）を書く。
ほかは普通のブロックと同じで、`groups` で置ける Slot を決める。

```ts
import { defineType } from "tajushin/core";

export const noticeCards = defineType({
  type: "demo:notice-cards",
  version: 1,
  groups: ["block"], // ページの本文に置ける
  template: "notice", // テンプレート固有ブロックにする
  props: {
    title: { kind: "string", label: "見出し", default: "ほかのお知らせ", inline: true },
    count: {
      kind: "enum",
      label: "表示する件数",
      options: [
        { value: "1", label: "1 件" },
        { value: "2", label: "2 件" },
        { value: "3", label: "3 件" },
      ],
      default: "3",
    },
  },
  slots: {},
  editor: { label: "お知らせカード" },
});
```

### 描き方

ほかのブロックと同じく Renderer に描き方を登録する。デモでは、カードの画像枠を画像の代わりに SVG で描いている。
絵柄は `currentColor` で塗るので、色はカードごとに CSS 変数 `--card-tone` で変えられる。

```ts
function cardImage(): string {
  return `<svg class="card-image" viewBox="0 0 160 90" role="img" aria-label="画像">
    <rect x="6" y="6" width="148" height="78" rx="4" fill="none" stroke="currentColor"
          stroke-width="1.5" stroke-dasharray="5 4" opacity="0.5" />
    <circle cx="60" cy="34" r="8" fill="currentColor" opacity="0.5" />
    <path d="M38 68 L62 46 L76 58 L94 38 L122 68 Z" fill="currentColor" opacity="0.8" />
  </svg>`;
}

export const renderer = createHtmlRenderer({
  // …ほかの型…
  "demo:notice-cards": ({ props, ctx }) => {
    const count = Number(propString(props.count, "3")) || 3;
    const items = NOTICES.slice(0, count)
      .map(
        (n) => `<li><a class="card" href="#" style="--card-tone: ${escapeHtml(n.tone)}">
          ${cardImage()}
          <span class="card-body">
            <span class="card-meta">${escapeHtml(n.meta)}</span>
            <span class="card-title">${escapeHtml(n.title)}</span>
          </span>
        </a></li>`,
      )
      .join("");
    // 見出しはその場で編集できる
    return `<section class="cards">
      <h2 class="cards-title"${editableProp(ctx, "title")}>${escapeHtml(propString(props.title))}</h2>
      <ul class="card-list">${items}</ul>
    </section>`;
  },
});
```

### Editor を開く

`mountEditor` の `template` に、プレビューに読み込むテンプレートの名前を渡す。
そのテンプレートのテンプレート固有ブロックだけが表示され、編集できる。

```ts
await mountEditor({
  container,
  registry,
  storage,
  rootId: "home",
  preview: { url: "/templates/notice.html" },
  template: "notice",
});
```

[ページ全体](/preview/page) の方式のようにテンプレートを使わないときは、`template` を省く。

### 公開ページで描く

`resolve` に `registry` を渡すと、表示しない Node を外す。`template` を省くと、
テンプレート固有ブロックはどれも描かない。

```ts
const html = await renderer.renderToString(resolve(root.node, { registry }), { mode: "publish" });
```

テンプレートを使って公開するページなら、`resolve(root.node, { registry, template: "notice" })` のように渡す。

### ページに置く

テンプレート固有ブロックは利用者が追加できないので、**サイトがページの内容に置いておく**。
デモでは、初期の内容を作るときと、この仕組みより前に保存したデータを読むときに、無いものを本文の途中に足している。
Session を通さずに足すので、Editor を開く前に行う。

```ts
import { templateBlocks } from "./template-blocks";

export function addTemplateBlocks(registry: Registry, snapshot: RootSnapshot): boolean {
  const main = ((snapshot.node.slots ??= {}).main ??= []);
  const missing = templateBlocks.filter((def) => !main.some((node) => node.type === def.type));
  main.splice(Math.min(2, main.length), 0, ...missing.map((def) => registry.createNode(def.type)));
  return missing.length > 0;
}
```

## 気をつけること

- 追加・削除の禁止は Session（Core）が検査する。Editor の UI を通さない Operation でも拒否される。
  ブロックを含む部分木（箱の中に置いたものなど）の追加・削除も拒否される。
- 移動はできるので、テンプレート固有ブロックを本文の先頭や末尾へ動かすこともできる。
- テンプレートの HTML のうち、描く場所（`data-tajushin-root`）の外に書いたもの（ヘッダーなど）は、
  ブロックではなくテンプレートの一部で、選ぶことも動かすこともできない。

::: details demo/site/template-blocks.ts の全体
<<< @/../demo/site/template-blocks.ts
:::

::: details demo/site/site.css のカードの部分
<<< @/../demo/site/site.css#cards{css}
:::
