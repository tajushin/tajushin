# 組み込みの流れ

既存のサイトに tajushin を後付けするときに、サイトが用意するものと、それを書くページの一覧。
コード例はデモ（`demo/site/`）のものを元にしている。
しくみと用語は[tajushin とは](/guide/overview)に、最小の組み込みは[クイックスタート](/guide/quick-start)に、
読み込めるようにする手順は[インストール](/guide/installation)にある。

::: tip コード例の読み方
コード例の多くは TypeScript で書いている。バンドラを使わないサイトでは、型の注釈を外し、相対の import に拡張子を付けて読む
（[コード例の読み方](/guide/installation#コード例の読み方)）。
:::

## 用意するもの

ブロックは tajushin の[基本ブロックセット](/guide/blocks)を使えるので、
Definition と Renderer でサイトが書くのは、ページ（ルート）の型と、サイトのカスタムブロックだけでよい。
上から順に書くと、最後に編集画面が開く。

| 順 | 用意するもの | 使うモジュール | デモのファイル |
| --- | --- | --- | --- |
| 1 | [Definition](/guide/definition)（ブロックの型） | `tajushin/core`・`tajushin/blocks` | `demo/site/definitions.ts` |
| 2 | [Renderer](/guide/renderer)（型ごとの描き方） | `tajushin/renderer`・`tajushin/blocks/html` | `demo/site/renderer.ts` |
| 3 | ブロックの CSS（[基本ブロックセット](/guide/blocks#css)） | `tajushin/blocks/blocks.css` | `demo/site/site.css` |
| 4 | [Storage](/guide/storage)（保存先）と初めの内容 | `tajushin/storage` | `demo/site/main.ts` |
| 5 | [画像の保存先](/guide/storage#画像を扱う)（画像を使うときだけ） | `tajushin/storage` | `demo/site/media.ts` |
| 6 | [公開ページで描く処理](/guide/publish) | `tajushin/renderer`・`tajushin/blocks/client` | `demo/site/main.ts` |
| 7 | [Editor を開く処理](/guide/open-editor#editor-を開く) | `tajushin/editor` | `demo/site/main.ts` |
| 8 | [Preview Agent を起動する処理](/guide/open-editor#preview-agent-を起動する) | `tajushin/preview`・`tajushin/richtext` | `demo/site/preview.ts` |

Preview Agent を、どのページ（サイトのページそのものか、テンプレートか）で起動するかは、
プレビューの方式ごとに違う（[プレビューの 4 つの方式](/preview/)）。

必要になったら読むもの:

- [表示条件](/guide/conditions) … 端末・期間でブロックを出し分ける
- [保存の使い方と文言](/guide/open-editor#保存の使い方と文言) … 本文とページの設定を、管理画面の保存でまとめて送る（反映）
- [見るだけのプレビュー](/guide/open-editor#見るだけのプレビュー) … 管理画面に、Editor を開かずにプレビューを出す
- [リッチテキストの形式](/guide/richtext) … 本文の装飾を足す・形式を作る
- [カスタムブロック](/guide/custom-blocks) … サイトのブロックを足す・基本ブロックを元に作る
