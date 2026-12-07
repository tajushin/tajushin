# プレビューの 4 つの方式

[編集画面](/guide/editor)の中央のプレビュー（iframe）に何を読み込むかは、`mountEditor` の `preview` で選ぶ。
どの方式でも編集する内容（Root）は同じで、違うのは**内容のまわりに何が見えるか**だけ。

| 方式 | `preview` | プレビューに見えるもの | 向いている場面 |
| --- | --- | --- | --- |
| [ページ全体](/preview/page) | `{ url }`（サイトのページ） | サイトのページそのもの。描く場所だけを差し替える | ヘッダー・ナビゲーションも含めた実際の見え方で編集したい |
| [テンプレート（URL）](/preview/template-url) | `{ url }`（テンプレートのページ） | 編集用に用意したページ | 公開ページとは別の器を、ファイルとして置ける |
| [テンプレート（静的HTML）](/preview/template-static) | `{ html: 文字列 }` | 渡した HTML | 器の HTML がページの中や JS の中にある |
| [テンプレート（動的）](/preview/template-dynamic) | `{ html: 関数 }` | 開くときに作った HTML | 器を API から取る・条件で作り分ける |

季節やイベントの期間の見え方を確かめたいときや、PC と SP で入れ物や CSS が違うときは、`preview` の代わりに `previews` で、
日時や端末の違うプレビュー（どの方式でもよい）を渡し、編集画面のツールバーで切り替える（[プレビューを切り替える](/guide/open-editor#プレビューを切り替える)）。

## どの方式でも要ること

プレビューのページ（テンプレート）には、次の 3 つがそろっている必要がある。

1. **Preview Agent を起動するスクリプト** … `startPreviewAgent` を呼ぶもの（[Preview Agent を起動する](/guide/open-editor#preview-agent-を起動する)）。
2. **内容を描く場所** … その要素に `data-tajushin-root` を付ける。`startPreviewAgent` に `container` を渡すなら要らない。
3. **サイトの CSS** … 公開ページと同じ見た目にするため。

これらを誰が用意するかが、方式によって違う。

| 方式 | Preview Agent のスクリプト | サイトの CSS | 描く場所 |
| --- | --- | --- | --- |
| ページ全体 | ページ自身（いつものスクリプトがプレビューかどうかで分岐する） | ページ自身 | `container` で渡す |
| テンプレート（URL） | テンプレートのページが `<script>` で読み込む | テンプレートのページが `<link>` で読み込む | `data-tajushin-root` |
| テンプレート（静的HTML） | `scripts` で渡し、Editor が `<head>` に足す | `stylesheets` で渡し、Editor が `<head>` に足す | `data-tajushin-root` |
| テンプレート（動的） | 同上 | 同上 | `data-tajushin-root` |

## テンプレートのブロック

テンプレートは、そのテンプレートでだけ表示するブロックを持てる。テンプレートが置き、利用者は追加・削除できない
テンプレート固有ブロックと、利用者がパレットから足せる、テンプレートが提供するブロックの 2 種類がある。
`mountEditor` の `template` にテンプレートの名前を渡すと表示される。詳しくは [テンプレートのブロック](/preview/template-blocks)。

## オリジン

- `{ url }` の方式は、その URL のページを読み込む。デモでは管理画面と同じオリジンで動かしている。
  別のオリジンにするなら、`mountEditor` の `preview.origin`（既定は URL から求める）と、
  `startPreviewAgent` の `parentOrigin`（既定は同じオリジン）を合わせる。
- `{ html }` の方式は、HTML を `srcdoc` で読み込むので、常に管理画面と同じオリジンになる。

Editor とプレビューは postMessage だけでやり取りし、相手のオリジンとウィンドウを確かめてから受け取る。

## デモでの切り替え

デモでは、ヘッダーの「ページの中で編集」「全画面で編集」（ページ全体）と、テンプレートのページ（`demo/layouts.html`）のテンプレートごとの 3 つのボタンで方式を選ぶ。`demo/site/main.ts` の `previewSource` が、
ボタンごとに `preview` に渡すものを返している。

<<< @/../demo/site/main.ts#previewSource
