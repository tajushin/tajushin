# 編集画面を開く

管理画面で Editor を開く処理と、プレビューの中で Preview Agent を起動する処理。

## Editor を開く

管理画面の「編集」のボタンなどから `mountEditor` を呼ぶ。Editor は渡した要素の中に Shadow DOM を作り、
ページ全体を覆って開く（画面の構成は[編集画面](/guide/editor)）。Editor は大きいので、開くときに動的 import するとよい。

```ts
async function openEditor(): Promise<void> {
  const { mountEditor } = await import("tajushin/editor");
  await mountEditor({
    container: document.querySelector<HTMLElement>("#tajushin-editor")!,
    registry,
    storage,
    rootId: "home",
    preview: { url: "/?tajushin=preview" }, // プレビューに読み込むもの（4 つの方式のどれか）
    onClose: ({ saved }) => {
      if (saved) void renderPage(); // 保存していれば公開ページを描き直す
    },
  });
}
```

| オプション | 内容 |
| --- | --- |
| `container` | Editor を置く要素 |
| `registry` | Definition を登録した Registry |
| `storage` | 読み書きする Storage |
| `rootId` | 編集するページの ID |
| `preview` | プレビュー iframe に読み込むもの。`{ url, origin? }` か `{ html, scripts?, stylesheets? }`（[4 つの方式](/preview/)）。`html` のときは、このページの import map も引き継ぐ |
| `assets` | 画像の保存先（`AssetDriver`）。公開する URL の頭と公開パスの決め方も持つ。省くと画像を選べない（[画像を扱う](/guide/storage#画像を扱う)） |
| `template` | プレビューに読み込むテンプレートの名前。そのテンプレートの[テンプレートのブロック](/preview/template-blocks)だけを表示する。テンプレートを使わないときは省く |
| `templateLabel` | パレットで、テンプレートが提供するブロックの見出しにする名前。省くとテンプレートの名前 |
| `blockSets` | パレットで見出しを付けてまとめるブロックセット（[パレットに見出しを付ける](/guide/custom-blocks#パレットに見出しを付ける)） |
| `paletteGroups` | パレットに出す型のグループ。既定は `["block"]` |
| `allowedCapabilities` | この編集画面で許す [capabilities](/guide/definition#capabilities)（`["raw-html"]` など）。許していないものを宣言した型は、追加・編集できない（移動・削除はできる）。リッチテキストの装飾・属性ごとの権限（[権限と、公開でだけ出す属性](/guide/richtext#権限と、公開でだけ出す属性)）もこれで判定する。編集する人の役割に合わせて渡す。省くと、すべて許す |
| `devices` | インスペクタの[表示条件](/guide/conditions#編集画面)で選べる端末（`{ value, label }` の配列）。既定は PC（`pc`）とスマートフォン（`sp`）。`[]` で端末の欄を出さない |
| `onClose` | 閉じたときに呼ぶ。`saved` は 1 度でも保存したか |

`mountEditor` は `{ close() }` を返す。`close()` は未保存の変更があれば確認のダイアログを出してから閉じ、
閉じたら `true` で解決する Promise を返す。

## 確認・お知らせのダイアログ

Editor の確認（未保存のまま閉じるときなど）は、`window.confirm()` ではなく `<dialog>` で出す。
同じものを `tajushin/editor` の `confirmDialog()`（確認）と `alertDialog()`（お知らせ）としてサイトからも使える。
`confirmDialog()` は続けるなら `true`、やめるなら `false` で解決する。

```ts
import { confirmDialog } from "tajushin/editor";

const reset = await confirmDialog({
  title: "初期の内容に戻しますか？",
  message: "保存した内容を消して、デモの初期の内容に戻します。この操作は取り消せません。",
  confirmLabel: "初期の内容に戻す",
  danger: true, // 続けるボタンを赤にし、最初のフォーカスをやめるボタンに置く
});
if (reset) {
  // …
}
```

| オプション | 内容 |
| --- | --- |
| `title` | 見出し。何を確かめているか |
| `message` | 本文。続けると何が起きるか |
| `confirmLabel`・`cancelLabel` | ボタンの文言。既定は「OK」「キャンセル」 |
| `danger` | 取り消せない操作。続けるボタンを赤にし、最初のフォーカスをやめるボタンに置く |
| `parent` | ダイアログを置く要素。既定は `document.body` |

`alertDialog()` は OK のボタンだけを出し、閉じたら解決する。`window.alert()` の代わりに使う。

```ts
import { alertDialog } from "tajushin/editor";

await alertDialog({ title: "編集画面を開けませんでした", message: err.message, error: true });
```

| オプション | 内容 |
| --- | --- |
| `title`・`message`・`parent` | `confirmDialog()` と同じ |
| `okLabel` | ボタンの文言。既定は「OK」 |
| `error` | エラーの知らせ。見出しを赤にする |

見た目はダイアログ自身の Shadow DOM の CSS で付けるので、置いた先のページの CSS とは干渉しない。
Esc・枠の外のクリックは、`confirmDialog()` では「やめる」、`alertDialog()` では閉じるとして扱う。
Storage にその `rootId` の内容が無いときは、例外を投げる。

## Preview Agent を起動する

プレビュー iframe の中で `startPreviewAgent` を呼ぶ。Agent は Editor から内容を受け取り、Renderer で描く。
その場での編集を使うなら、`tajushin/richtext` の編集 UI を足す。

```ts
import { renderer } from "./renderer";

/** container を省くと、data-tajushin-root を付けた要素に描く */
export async function startPreview(container?: HTMLElement): Promise<void> {
  // ProseMirror は大きいので、読み込みを待たずに描き始め、読み込めたらその場での編集を足す
  const richtext = import("tajushin/richtext");
  const { startPreviewAgent } = await import("tajushin/preview");
  const agent = startPreviewAgent({ container, renderer });
  for (const editor of (await richtext).createRichTextEditors()) agent.addEditor(editor);
}
```

| オプション | 内容 |
| --- | --- |
| `renderer` | 公開ページと同じ Renderer |
| `container` | 描く場所。省くと `data-tajushin-root` を付けた要素 |
| `parentOrigin` | Editor（管理画面）のオリジン。既定は同じオリジン |
| `editors` | その場で編集する UI。後から `agent.addEditor()` で足してもよい |
| `moveAnimation` | ↑↓ で並べ替えたときにブロックを滑らせて見せるか。`"auto"`（既定）は OS の「アニメーションを減らす」設定（`prefers-reduced-motion`）がオンなら動かさない。`"always"` は常に動かし、`"off"` は動かさない |
| `csp` | プレビューの文書に入れる Content-Security-Policy（`"script-src 'self'; object-src 'none'; base-uri 'none'"` など）。最初に描く前に `<head>` に meta で入れる。描いた HTML の `on*` 属性などを止める、[無害化](/guide/definition#capabilities)から漏れたものへの備え。入れた後はページのほかのスクリプト（インラインのものなど）にも効き、外せない。`frame-ancestors` など meta では効かない指示は、ページの応答のヘッダーで送る |

`createRichTextEditors()` は、`html-block`・`html-inline`・`html-list`・`html-dl`・装飾の無い文字（`string` の `inline: true`）の
5 つの編集 UI をまとめて作る。パレットの色を変えるなら `createRichTextEditors({ textColors, highlightColors })` を渡す。
サイトが宣言した形式は `createRichTextEditor(形式)` で足す（[リッチテキストの形式](/guide/richtext#形式を作る)）。

`startPreviewAgent` は iframe の外で呼ぶと例外を投げる。どのページ（テンプレート）からこの関数を呼ぶかは、
プレビューの方式ごとに違う。次は [プレビューの 4 つの方式](/preview/) を読む。
