# Web アプリの文言と告知

既存の Web アプリ（SaaS の管理画面・会員向けの画面など）の中で、運用担当が文言やバナーを直す。
アプリのデザインと CSS のまま編集でき、開発者を通さずに済む。保存先はアプリの API を使う。

## よくある状況

- ログイン画面のお知らせ（メンテナンスの予告など）を出すたびに、開発チームにチケットを切ってリリースを待っている。
- 管理画面のヘルプ文や、アプリ内の告知枠の文言を、サポートや運用の担当が自分で直したい。
- 文言だけのために、アプリに CMS をつなぐのは重い。告知枠のデザインも、アプリの CSS と食い違わせたくない。

## tajushin でできること

- **アプリのデザインと CSS のまま編集できる。** プレビューは、アプリと同じ Renderer・同じ CSS で描く。
  告知枠だけを別のデザインで作り直す必要が無い。
- **フレームワークを問わない。** 編集画面は、要素を 1 つ渡して `mountEditor` を呼ぶだけで開く。Editor は渡した要素の中の
  Shadow DOM に描くので、アプリの CSS と互いに干渉しない。描くのは HTML の文字列なので、どのフレームワークの画面にも差し込める。
- **保存先・権限はアプリのものを使う。** 保存先（Storage）は `load` と `save` の 2 つを持つものを渡すだけで、アプリの API につなげる。
  同時に編集したときの食い違いは、版（`revision`）で検出する（楽観ロック）。

::: info 図（NOW PRINTING）
![NOW PRINTING](/figures/now-printing.svg)

入れる図: アプリのログイン画面（フォームの上にお知らせの枠）と、その枠を編集している編集画面。保存すると、アプリの API に送られる流れも。
:::

## 組み込み方

### 編集できる場所ごとに Root を分ける

ログイン画面のお知らせ・画面ごとのヘルプなど、編集できる場所ごとに Root の ID（`rootId`）を決める
（`"login-notice"`・`"help:billing"` など）。アプリは、その場所に保存した内容を描く。

```ts
const root = await storage.load("login-notice");
if (root) noticeElement.innerHTML = await renderPublished(root, { registry, renderer, context });
```

Node のサーバで画面を描くアプリなら、サーバで描いてもよい（[サーバで描く](/guide/publish#サーバで描く)）。

### 保存先をアプリの API にする

`StorageAdapter` の `load`・`save` を、アプリの API を呼ぶように書く。`save` は、保存されている版と `baseRevision` が違えば
保存せずに、保存されている版を返す（書き方の例は[保存先と画像](/guide/storage#storage-を用意する)）。

編集できる人の検査は、API で行う。tajushin はログインも権限も持たないので、API は保存のリクエストごとに、
その人がその Root を編集してよいかを確かめる。

### 編集する人の役割に合わせて開く

`mountEditor` の `allowedCapabilities` に、その人に許すもの（任意の HTML を出すブロックなど）を渡す。
許していないものを宣言した型は、追加も編集もできない（[capabilities](/guide/definition#capabilities)）。

```ts
const { mountEditor } = await import("tajushin/editor");
await mountEditor({
  container: document.querySelector<HTMLElement>("#tajushin-editor")!,
  registry,
  storage, // アプリの API を呼ぶ Storage
  rootId: "login-notice",
  preview: { url: "/login?tajushin=preview" },
  allowedCapabilities: user.isAdmin ? ["raw-html"] : [], // 役割に合わせる
  onClose: ({ saved }) => {
    if (saved) void renderNotice();
  },
});
```

### プレビューに何を読み込むか

- **ログイン画面のように、誰でも開ける画面** … その画面そのものを、`?tajushin=preview` 付きで読み込む（[ページ全体](/preview/page)）。
  画面のスクリプトは、プレビューかどうかで分岐して Preview Agent を起動する。
- **ログインの要る画面の一部（管理画面のヘルプなど）** … プレビューのためにアプリ全体を起動しなくてよいよう、その画面の骨格と CSS だけを
  持つテンプレートを用意して読み込む（[テンプレート（URL）](/preview/template-url)・[テンプレート（静的HTML）](/preview/template-static)）。

## 気をつけること

- **下書き・承認・公開予約の流れは、アプリの側で作る。** tajushin が受け持つのは、内容の形・描き方・編集画面まで。
  下書きと公開を分けるなら、Storage を下書きの保存先にし、公開はアプリの操作で行う。期間で出し分けるだけなら[表示条件](/usecases/scheduled)で足りる。
- **任意の HTML は、許す人を絞る。** 基本ブロックセットのテキストは許可リストで無害化して描くが、任意の HTML を出すブロックを
  サイトが足すなら、`allowedCapabilities` で許す人を絞り、プレビューには `startPreviewAgent` の `csp` を渡す
  （[Preview Agent を起動する](/guide/open-editor#preview-agent-を起動する)）。`allowedCapabilities` は編集画面で隠すだけなので、
  保存の API でも同じ権限を検査する。
- **プレビューを別のオリジンに置くなら、両方を合わせる。** `mountEditor` の `preview.origin` と `startPreviewAgent` の `parentOrigin`
  （[オリジン](/preview/#オリジン)）。

## 使っている機能

- [保存先と画像](/guide/storage)・[公開ページで描く](/guide/publish)
- [編集画面を開く](/guide/open-editor)（`allowedCapabilities`・`csp`）
- [プレビューの 4 つの方式](/preview/)

次は [商品やプランの説明](/usecases/product-page)。基本ブロックを組み合わせて、ページの中身を組む。
