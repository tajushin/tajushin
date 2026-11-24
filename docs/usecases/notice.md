# 静的なサイトのお知らせ欄

手作りの自社サイトや静的なサイトに、お知らせ欄だけを編集できる場所を足す。
CMS に乗り換えず、ページのほかの部分には手を入れない。バンドラも要らない。

## よくある状況

- 自社サイトのトップのお知らせを 1 行直すのに、毎回制作会社や詳しい人に頼んでいる。
- キャンペーンの告知を出すたびに HTML を書き換えてアップロードしており、閉じタグの抜けでレイアウトが崩れたことがある。
- お知らせのためだけに CMS を入れるのは大げさで、今のサイトのデザインを CMS のテーマに作り直す余裕も無い。

## tajushin でできること

- **ページの 1 か所だけを後付けで編集できる。** お知らせ欄の要素を tajushin が描く場所にし、ページのほかの部分（ヘッダー・ナビゲーション・
  手で書いた本文）はそのまま残す。
- **サイトの CSS のまま編集できる。** 編集画面のプレビューには、そのページそのものを読み込む。お知らせ欄のまわりのデザインも見ながら、
  公開したときの見え方のまま書き換えられる。
- **バンドラも Node も要らない。** 配布物を置き、import map とスクリプトを `<script type="module">` で読むだけ。
  静的なファイルを返すサーバならどれでも動く。

::: info 図（NOW PRINTING）
![NOW PRINTING](/figures/now-printing.svg)

入れる図: 自社サイトのトップ（ヘッダー・メインビジュアル・お知らせ欄）と、お知らせ欄だけを選んで編集している編集画面を並べたもの。
お知らせ欄の外は選べないことが分かるように。
:::

## 組み込み方

最小の組み込みは[クイックスタート](/guide/quick-start)と同じ。今のページに足すのは、次のものだけ。

```html
<head>
  <!-- …もとの head… -->
  <script type="importmap">…</script> <!-- [!code ++] -->
  <link rel="stylesheet" href="/tajushin/0.1.0/tajushin.css" /> <!-- [!code ++] -->
  <link rel="stylesheet" href="/css/site.css" />
  <script type="module" src="/news.js"></script> <!-- [!code ++] -->
</head>
<body>
  <!-- …ヘッダー・メインビジュアル… -->
  <section class="news">
    <h2>お知らせ</h2>
    <ul><li>手で書いていたお知らせ</li></ul> <!-- [!code --] -->
    <div id="news"></div> <!-- [!code ++] -->
  </section>
  <div id="editor"></div> <!-- [!code ++] -->
</body>
```

- import map は[インストール](/guide/installation#_3-import-map-を書く)と同じもの。`tajushin.css` はサイトの CSS より先に読む（サイトの CSS で上書きできるように）。
- `news.js` は[クイックスタート](/guide/quick-start#_2-スクリプト)の `main.js` と同じ形で、描く場所を `#news` に、
  ページの ID（`rootId`）を `"news"` にする。
- 編集できる場所を増やすときは、場所ごとに描く要素と Root（`rootId`）を分ける。

お知らせ欄で使わないブロックは、Registry に渡す配列から除くと、パレットにも出ない（[基本ブロックを外す](/guide/blocks#基本ブロックを外す)）。
見出し・テキスト・リスト・ボタンだけにしておくと、編集する人が迷わない。

```js
import { basicBlocks, button, heading, list, text } from "tajushin/blocks";

const blocks = basicBlocks.filter((def) => [heading, text, list, button].includes(def));
// news はお知らせ欄（ルート）の型。クイックスタートの page と同じ形で書く
const registry = new Registry([news, ...blocks]);
```

## 保存先を決める

クイックスタートはブラウザの localStorage に保存する（試すため）。ほかの人が見る公開ページにするには、保存先をサーバにする。
サーバで何が動くかで選ぶ。

| サーバ | 保存先と描き方 | 公開ページ |
| --- | --- | --- |
| 保存の API を足せる（PHP など）が、Node は動かない | 保存するときに HTML も作って送り、サーバは JSON と HTML を保存する（[保存するときに描く](/guide/publish#保存するときに描く)）。PHP なら [tajushin.php の例](/guide/tajushin-php)をそのまま使える | 保存した HTML をページに差し込む（PHP なら `readfile`。`include` は HTML の中の `<?php` を動かしてしまう）。`tajushin-client.min.js`（約 3 kB）だけを読む |
| 保存の API を足せる（描くのはブラウザに任せる） | JSON だけを保存する（[Storage を用意する](/guide/storage#storage-を用意する)） | ブラウザで JSON を読んで描く（[ブラウザで描く](/guide/publish#ブラウザで描く)）。約 23 kB を読み、検索エンジンには本文が見えにくい |
| Node が動く | JSON だけを保存する | リクエストごとにサーバで描く（[サーバで描く](/guide/publish#サーバで描く)） |

ファイルを置くだけのホスティングで、保存の API を足せないときは、保存先が無いので使えない
（ほかのサービスの API を保存先にするなら、同じ形の Storage を書けばよい）。

## 気をつけること

- **編集できる人の検査は、保存の API で行う。** 「編集」のボタンを隠すだけでは守れない。tajushin はログインも権限も持たない。
- **ボタンを置く場所はサイトが決める。** 公開ページに置かず、管理用のページから開いてもよい（そのときもプレビューには公開ページを
  `?tajushin=preview` 付きで読み込む。[ページ全体](/preview/page)）。
- **お知らせの一覧や過去の記事の管理は、tajushin の外。** 1 つの欄の中身を編集するもので、記事を 1 件ずつ増やして一覧にするものではない。
  記事を数多く管理するなら、ブログや CMS の領域（[向かないこと](/#向かないこと)）。

## 使っている機能

- [クイックスタート](/guide/quick-start)・[インストール](/guide/installation)
- [保存先と画像](/guide/storage)・[公開ページで描く](/guide/publish)
- [基本ブロックセット](/guide/blocks)
- [プレビューの方式: ページ全体](/preview/page)

次は [Web アプリの文言と告知](/usecases/web-app)。保存先をアプリの API にし、編集する人の役割に合わせて編集画面を開く。
