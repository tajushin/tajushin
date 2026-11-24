# テンプレートのブロック

Definition に `template: "テンプレートの名前"` を付けたブロックは、そのテンプレートでプレビューを開いたときだけ表示する。
名前の配列（`template: ["list", "ranking"]`）を書くと、そのどれかのテンプレートで表示する。
パンくずのように、同じ形のブロックがいくつものテンプレートにあるとき、テンプレートごとに型を分けずに済む。2 種類ある。

| 種類 | Definition | 置くのは | 追加・削除 |
| --- | --- | --- | --- |
| [テンプレート固有ブロック](#テンプレート固有ブロック) | `template` | テンプレート（サイト）がページに置いておく | できない |
| [テンプレートが提供するブロック](#テンプレートが提供するブロック) | `template` と `addable: true` | 利用者がパレットから足す | できる |

## テンプレート固有ブロック

テンプレートが持つブロック。本文の途中に置け、ほかのブロックは ↑↓ でその前後へ移れる。

| 操作 | できるか |
| --- | --- |
| 設定（props）を変える | できる（インスペクタ・その場での編集） |
| 移動する（↑↓） | できる。Definition に `movable: false` を付けると**できない**（↑↓ が出ず、Alt+↑↓ も効かない）。どちらでも、ほかのブロックはその前後へ移れる |
| 追加する | **できない**（パレットに出ない） |
| 削除する | **できない**（削除のボタンが無く、Delete キーも効かない） |
| [表示条件](/guide/conditions)を付ける | **できない**（期間などで隠すと、削除できないはずのものを消せてしまうため）。テンプレートで決まる条件は、型に書ける（[端末で骨格の違うテンプレート](#端末で骨格の違うテンプレート)） |
| 中にブロックを置く | Definition に blocks の Slot を書けばできる（中のブロックは追加・削除できる） |

表示されるのは、**そのテンプレートでプレビューを開いたときだけ**。ほかのテンプレートや
[ページ全体](/preview/page) の方式、公開ページには出ない。

デモでは、3 つのテンプレートにそれぞれ 1 つずつ、画像枠を SVG で描いたカードのブロックを用意している。
テンプレートのページの初期の内容では、どれも本文の 2 つ目のブロックの後ろにある（テンプレートで開くボタンはこのページにだけあるので、ほかのページには置かない）。

| テンプレート | `template` | ブロック | 設定 |
| --- | --- | --- | --- |
| [URL](/preview/template-url) | `notice` | お知らせカード（ほかのお知らせ） | 見出し・表示する件数 |
| [静的HTML](/preview/template-static) | `lp` | 特集カード（ほかの特集） | 見出し・列の数。`movable: false` で動かせない |
| [動的](/preview/template-dynamic) | `campaign` | 商品カード（キャンペーン対象の商品） | 見出し・並び順 |

カードの中身（お知らせの題名・商品など）はテンプレートが決め、利用者は変えられない。
変えられるのは Definition の props にしたものだけ。お知らせカードは、カードの上（見出しとカードの間）に
利用者がブロックを置ける（[中にブロックを置く](#中にブロックを置く)）。

### 見分け方

編集画面では、テンプレート固有ブロックとそれ以外のブロックを次のように描き分ける。

::: info 図（NOW PRINTING）
![NOW PRINTING](/figures/now-printing.svg)

入れる図: テンプレート固有ブロックと通常のブロックを並べたスクリーンショット（[操作](/guide/editing#テンプレートのブロック)と同じもの）。
:::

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

### しくみ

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

### コード例

#### Definition

`template` に、そのブロックを持つテンプレートの名前（英小文字・数字・`-`）を書く。
ほかは普通のブロックと同じで、`groups` で置ける Slot を決める。

<<< @/../demo/site/template-blocks.ts#noticeCards

`TEMPLATES.notice` は `"notice"`。3 つのブロックで共通の「見出し」は `titleProp` で作っている。

#### 描き方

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

#### Editor を開く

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

#### 公開ページで描く

`renderPublished` は、`registry` で表示しない Node を外してから描く。`template` を省くと、
テンプレート固有ブロックはどれも描かない。

```ts
const html = await renderPublished(root, { registry, renderer });
```

テンプレートを使って公開するページなら、`renderPublished(root, { registry, renderer, template: "notice" })` のように渡す。

#### ページに置く

テンプレート固有ブロックは利用者が追加できないので、**サイトがページの内容に置いておく**。
デモでは、初期の内容を作るときと、この仕組みより前に保存したデータを読むときに、無いものを本文の途中に足している。
Session を通さずに足すので、Editor を開く前に行う。

<<< @/../demo/site/seed.ts#addTemplateBlocks

### 中にブロックを置く

テンプレート固有ブロックも、Definition に `kind: "blocks"` の Slot を書けば、利用者がその中にブロックを置ける。
テンプレート固有ブロックそのものは追加・削除できないが、中に置いたブロックは普通のブロックと同じく追加・削除・移動できる。
描き方は、ほかの入れ物と同じく Slot の HTML（`slots.〜`）を描き、編集時に空なら置き場所の目印を出す。

デモのお知らせカードは、`intro`（カードの上）の Slot を持つ。お知らせカードを選んでパレットのブロックを押すと、
カードの上に入る（中のブロックを選んで押せば、その後ろに入る）。プレビューの覆いは、中に置いたブロックの部分を外して掛ける。

### 端末で骨格の違うテンプレート

PC と SP で骨格の違うテンプレートを 1 つのページ（Root）で編集するときは、固有ブロックの並びを PC と SP で 1 本にし、
位置の違うもの・片方の端末にしか無いものは、端末ごとに別の型にする。その型の Definition に `when` で端末を書く。

```ts
export const spHeader = defineType({
  type: "site:list-sp-header",
  template: "list",
  when: [{ kind: "core:device", in: ["sp"] }], // SP のページにだけある
  // …
});
```

- その型の Node は、[表示条件](/guide/conditions)の `when` を付けたブロックと同じに扱われる。端末ごとのプレビュー（`previews`）では、
  ほかの端末のプレビューで名札だけの行に畳まれ（[プレビューに出ないブロックを畳む](/guide/conditions#プレビューに出ないブロックを畳む)）、
  公開ページでは、Resolve・`applyConditions` がその端末でだけ出す。描き方は端末を見て出し分けなくてよい。
- 型の条件は、利用者は変えられない（インスペクタには、変えられないものとして出る）。Node に付ける `when` は、今までどおり
  テンプレート固有ブロックには付けられない（型の条件はサイトのコードが決めるもので、利用者が期間などで隠すのとは違う）。
- `when` を書けるのは、テンプレートのブロック（`template` を書いた型）だけ。テンプレートが提供するブロック（`addable: true`）にも書け、
  利用者がその Node に付けた条件と両方を満たすときに出る。
- 同じ固有ブロックを、端末ごとに違うマークアップで描く（入れ物の違う PC と SP で共有する）なら、描き方が `ctx.context.device`
  を見て描き分ける（[Renderer を書く](/guide/renderer)）。出す・出さないは `when` で決め、描き方では決めない。

### 気をつけること

- 追加・削除の禁止は Session（Core）が検査する。Editor の UI を通さない Operation でも拒否される。
  ブロックを含む部分木（箱の中に置いたものなど）の追加・削除も拒否される。
- 移動はできるので、テンプレート固有ブロックを本文の先頭や末尾へ動かすこともできる。
- テンプレートの HTML のうち、描く場所（`data-tajushin-root`）の外に書いたもの（ヘッダーなど）は、
  ブロックではなくテンプレートの一部で、選ぶことも動かすこともできない。

## テンプレートが提供するブロック

`template` と一緒に `addable: true` を付けたブロック。テンプレートが、そのテンプレートで使えるカスタムブロックを提供する。

- そのテンプレートで開いたときだけ、パレットに出す。見出しは `mountEditor` の `templateLabel`（省くとテンプレートの名前）で、
  サイトのカスタムブロックの下、基本ブロックセットの上に出す（[パレットに見出しを付ける](/guide/custom-blocks#パレットに見出しを付ける)）。
- 利用者が追加・削除できる。設定の変更・移動も普通のブロックと同じ。
- 描くのは、テンプレート固有ブロックと同じく、そのテンプレートのときだけ（ほかのテンプレート・ページ全体・公開ページには出ない）。
- プレビューの覆い・紫の枠は付けない（テンプレートの部分ではなく、利用者が置いたブロックなので）。

デモでは、テンプレート（URL）の `notice` が「お知らせの帯」を提供する。パレットの「お知らせのテンプレート」の下に出る。

<<< @/../demo/site/template-blocks.ts#noticeBanner

::: details demo/site/template-blocks.ts の全体
<<< @/../demo/site/template-blocks.ts
:::

::: details demo/site/site.css のカードの部分
<<< @/../demo/site/site.css#cards{css}
:::
