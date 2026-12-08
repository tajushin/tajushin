# tajushin

既存の Web サイトに後付けするビジュアル編集のライブラリ。
今のサイトの HTML と CSS のまま、ページの一部（お知らせ欄・本文・紹介の欄など）を、公開ページと同じ見た目のプレビューの中で編集できるようにする。

- ドキュメント: https://tajushin.github.io/tajushin/docs/
- デモ: https://tajushin.github.io/tajushin/?tour
- リポジトリ: https://github.com/tajushin/tajushin

## 入れる

```sh
npm install tajushin
```

バンドラ（Vite・webpack など）を使わないサイトには、GitHub の Releases の `tajushin-<版>.zip` を置いて、import map で読み込む。
PHP のレンタルサーバなら、Releases の `tajushin-php-<版>.zip`（`tajushin.php` を 1 つ置く例。配布物も入っている）から始められる。
PHP の例は、このパッケージには入れていない（公開ディレクトリに写したときに、例の `tajushin.php` まで公開されないように）。
手順はドキュメントの「はじめる」にある。

## 入口

| import する名前 | 中身 |
| --- | --- |
| `tajushin/core` | ブロックの型（`defineType`）と、型を並べる `Registry` |
| `tajushin/renderer` | 保存した内容（JSON）を HTML にする描き方。サーバ（Node）でも動く |
| `tajushin/blocks`・`tajushin/blocks/html` | 基本ブロックセット（見出し・テキスト・画像・グリッドなど）の型と描き方 |
| `tajushin/storage` | 保存先（`StorageAdapter`）と画像の置き場所（`AssetDriver`）の約束と、localStorage などの実装 |
| `tajushin/client`・`tajushin/blocks/client` | 公開ページで、表示条件の評価と、開閉などの動きを付ける |
| `tajushin/editor`・`tajushin/preview` | 編集画面と、プレビューの中で動く部分 |
| `tajushin/richtext` | プレビューの中で文章をその場で編集する部分（ProseMirror を含む） |
| `tajushin/tajushin.css` | 基本ブロックセットの CSS |

`llms-full.txt` は、AI エージェントにサイトを tajushin に対応させてもらうときに読ませる、この版の手引き。

## 版

0.x の間は、minor を上げた版（0.1.x → 0.2.0）でだけ、使い方を壊す変更をする。
保存した内容（`RootSnapshot`）は、どの版で保存したものも後の版で開ける。変更の記録は `CHANGELOG.md` にある。

## ライセンス

MIT License（`LICENSE`）。中に含めたパッケージ（ProseMirror など）のライセンスは `THIRD_PARTY_LICENSES.md` にある。
ロゴは MIT License の対象に含めない（リポジトリの `brand/`）。
