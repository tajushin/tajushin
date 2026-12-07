# 版と互換性

tajushin の版を上げたときに、何がそのまま使えるか。守ることは、契約のテスト（`src/contract/`）で確かめている。

## 版の付け方

版は `major.minor.patch` の形（semver）。

- **1.0 より前（今）は、minor を上げた版が壊す版。** 0.1.0 → 0.1.1 のような patch では、壊す変更をしない。
  壊す変更は、0.1.x → 0.2.0 のように minor を上げた版でだけ入れる。
- **1.0 からは semver どおり。** 壊す変更は、major を上げた版（1.x → 2.0.0）でだけ入れる。
- 壊す版では、何が変わり、どう移ればよいか（[書き出した HTML](#html) の書き出し直しが要るかも）をリリースノートに書く。
  リリースノートは、リポジトリと配布物の `CHANGELOG.md` にあり、GitHub の Releases にも同じものを置く。
- npm で入れるなら `^0.1.0` と書く。0.1.x の中でだけ上がり、0.2.0 には上がらない。
- 配布物を写して使うなら、版ごとのフォルダ（`/tajushin/0.1.0/`）に置く（[インストール](/guide/installation#_2-サイトに置く)）。

このページの「壊す版」は、1.0 より前は minor を、1.0 からは major を上げた版のこと。

## 守るもの

| もの | 守ること |
| --- | --- |
| [保存した内容](#data)（`RootSnapshot` の JSON） | どの版で保存したものも、後のすべての版で開ける。**壊す版でも守る** |
| [公開の API](#api)（`tajushin/core` などから import するもの） | 壊す版のほかでは、消したり意味を変えたりしない |
| [サイトが実装するもの](#implement)（`StorageAdapter`・`AssetDriver`・`Renderer` など） | 壊す版のほかでは、必須のメンバーを足したり、呼び方を変えたりしない |
| [書き出した HTML](#html)（公開モードで描いて置いた HTML） | 同じ系列（0.1.x）の中では、前の版が書き出した HTML を、後の版の CSS と `tajushin/client` でそのまま表示できる。壊す版では、書き出し直しが要ることがある |
| [編集画面とプレビュー](#preview) | 同じ版どうしでだけ動く |
| [experimental のもの](#experimental)（`tajushin/react`・`tajushin/svelte` など） | 壊す版を待たずに変えることがある（patch では変えない） |

## 保存した内容 {#data}

保存した内容（`RootSnapshot`）は何年も使い続けるものなので、いちばん強く守る。

- 形は `format`（今は `"tajushin/1"`）で表す。形を変えるときは `format` を上げ、開くとき（`Session`）と描くとき
  （`renderPublished`）に、tajushin が今の形に変える。古い形を読む道は消さない。
- 前の版の tajushin で後の版の形のデータを開こうとすると、開かずに例外を投げる（開いて保存し直すと、前の版が知らないものを
  落として壊すため）。そのため、`format` を上げるのは壊す版だけにする。
- Node の型が登録されていなくても（Definition を配っていない型）、Node が知らないキーを持っていても、そのまま残して保存し直す。
- ブロックの props の形は、型ごとの `version` で表す（[型を変えるとき](/guide/definition#version)）。基本ブロックセットの型
  （`tajushin:*`）も同じ規則に従い、古いデータの意味（描いた結果）を変えない。版を上げる変更は、古いデータを新しい形に変える仕組み
  （Migration）ができるまでしない。
- Storage は、受け取った `RootSnapshot` を、知らないキーも含めてそのまま保存し、`load` でそのまま返す（中身を作り直さない）。

## 公開の API {#api}

`tajushin/core` などの、import する名前（[読み込むもの](/guide/installation#読み込むもの)）から読める関数・クラス・型・オプション。

- 足すのは、どの版でもよい（関数・オプション・省いてよい引数）。
- 消す・名前を変える・意味を変える・必須の引数を足すのは、壊す版だけ。
- 対応する環境の下限（ブラウザ・Node.js・React 19.3 などのフレームワークの版）を上げるのも、壊す変更として扱う。
- 型だけの変更でも、それまで型の検査を通っていたサイトのコードが通らなくなるなら、壊す変更として扱う。
- 不具合は patch で直す。ドキュメントと違う振る舞いは守らないので、それに頼っていたコードは動かなくなることがある。

## サイトが実装するもの {#implement}

| 契約 | 用途 |
| --- | --- |
| `StorageAdapter`（`tajushin/storage`） | 保存先（[保存先と画像](/guide/storage)） |
| `AssetDriver`（`tajushin/storage`） | 画像の置き場所 |
| `Renderer`・`RenderHandle`・`NodeLocation`（`tajushin/renderer`） | 描き方（[Renderer を書く](/guide/renderer)） |

- 足すのは、省いてよいメンバーだけ（省けば、今までどおりに動く）。必須のメンバーを足す・呼ぶ時機や引数・返す値の意味を
  変えるのは、壊す版だけ。
- tajushin が渡すオブジェクト（`RenderContext` など）には、壊す版を待たずにキーを足すことがある。実装は、知らないキーを無視する。

## 書き出した HTML {#html}

[保存するときに描いた HTML](/guide/publish#保存するときに描く) や、サーバで描いて置いた HTML は、tajushin の版を上げても、
書き出し直すまで前の版のまま残る。公開ページは、その HTML を、上げた後の版の CSS（`tajushin.css`）と
`tajushin/client`・`tajushin/blocks/client` で表示する。

- 同じ系列（0.1.0 〜 0.1.x）の中では、前の版が書き出した HTML を、そのまま表示できるようにする。
- 壊す版で書き出し直しが要るときは、リリースノートに書く。そのときは、すべてのページを描き直して書き出す
  （ページを開いて保存し直すか、サーバで JSON から描き直す）。
- サイトの CSS・スクリプトが頼ってよいのは、ドキュメント（[基本ブロックセット](/guide/blocks)）に書いた class 名
  （`tajushin-block` など）と CSS の変数（`--tajushin-color-*` など）、表示条件の `<template data-tajushin-when>`。
  これらを変えるのは壊す版だけ。
- 編集モードの HTML（マーカーのコメント・編集のための属性）は書き出さないので、守らない。

## 編集画面とプレビュー {#preview}

編集画面（`mountEditor`）・見るだけのプレビュー（`mountPreview`。どちらも `tajushin/editor`）と、プレビューのページで動く
Preview Agent（`tajushin/preview`）は、同じ版にする。
2 つの間のメッセージは版ごとに変わり、違う版どうしでは動かない。

- 版が違うと、編集画面はツールバーに知らせを出し、プレビューには描かない。
- 管理画面のページとプレビューのページが、同じ版のフォルダ（`/tajushin/0.1.0/`）の配布物を読めばそろう。
  どちらかだけを置き直すときも、もう一方と同じ版にする。

## experimental のもの {#experimental}

次のものは experimental（試験的）で、壊す版を待たずに変えることがある（patch では変えない）。

- `tajushin/react`（[React の部品で描く](/guide/react)）と `tajushin/svelte`（[Svelte の部品で描く](/guide/svelte)）
- フレームワークの Adapter を作るための共通の部分（`tajushin/renderer` の `prepareFrameworkTree`・`createRenderHandle`・
  `parseHtmlPart`・`componentProps`・`attributesOf`・`syncAttributes`・`wantsMarkers`・`FrameworkNodeInfo`、`HtmlRenderer` の `renderPart`、
  `RenderContext` の `markers`）
- [見るだけのプレビュー](/guide/open-editor#見るだけのプレビュー)（`tajushin/editor` の `mountPreview`・`MountPreviewOptions`・`PreviewHandle` と、
  `startPreviewAgent` の `onViewStart`）
- [管理画面の枠の中で編集する](/guide/open-editor#管理画面の枠の中で編集する)（`tajushin/editor` の `mountEditor` の `placement`、
  `PreviewHandle` の `edit`・`PreviewEditOptions`）と、[ページに重ねて編集する](/guide/open-editor#ページに重ねて編集する)（`placement` の `"overlay"`）
- プレビューの文書に UI を置くときの、編集画面での見え方（`tajushin/preview` の `previewView`・`onPreviewView`・`PreviewView`）

## 契約のテスト {#tests}

この方針は `src/contract/contract.test.ts` で確かめている。落ちる変更は、壊す変更か、直すべき不具合。

- 0.1.0 で保存した内容の見本（`fixtures/tajushin-1.json`）を開き、そのまま保存し直せる。後の版の形は断る。
  見本は書き換えない（形を変えたら見本を足す）。
- 見本を公開モードで描いた HTML（`fixtures/tajushin-1.publish.html`）が変わると落ちる。前の HTML を同じ系列の CSS・
  `tajushin/client` でそのまま表示できるかを確かめ、できなければ壊す変更にする。
- `StorageAdapter`・`AssetDriver`・`Renderer`・`RenderHandle`・`NodeLocation` を、必須のメンバーだけで実装して使う
  （必須のメンバーを足すと、型の検査が落ちる）。
- 編集画面とプレビューのメッセージに版が入り、違う版の相手を見分ける。

## まだ無いもの

- 古いデータを新しい形に変える仕組み（`format` と、Definition の Migration）。今は形が 1 つ（`tajushin/1`）だけで、
  基本ブロックセットも版を上げる変更をしていない。
- リリースノートの置き場所（npm で出すときに決める）。
- 前の版が書き出した HTML を、後の版の CSS・`tajushin/client` で表示できるかを、自動で確かめる仕組み
  （今は、描く HTML が変わったことをテストで知らせるだけ）。
