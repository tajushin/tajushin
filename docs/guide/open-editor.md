# 編集画面を開く

管理画面で Editor を開く処理と、プレビューの中で Preview Agent を起動する処理。

## Editor を開く

管理画面の「編集」のボタンなどから `mountEditor` を呼ぶ。Editor は渡した要素の中に Shadow DOM を作り、
ページ全体を覆って開く（画面の構成は[編集画面](/guide/editor)。管理画面の枠の中に置くなら[管理画面の枠の中で編集する](#管理画面の枠の中で編集する)）。
Editor は大きいので、開くときに動的 import するとよい。

**編集画面は、HTTPS か `localhost` のページで開く。** HTTP のページ（secure context ではないページ）では、`mountEditor` は開かずに例外を投げる
（「tajushin の編集画面は、HTTPS か localhost のページでだけ開けます」）。編集画面はパスワードや編集の内容を送る場所なので、HTTPS を前提にしている
（画像の公開パスを中身から決める SHA-256 にも、secure context でしか使えないブラウザの機能を使う）。開発中に、別のマシンや `localhost` 以外の名前（`http://192.168.…`）で開くときも同じ。
公開ページで描くだけなら、HTTP でもよい。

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
| `preview` | プレビュー iframe に読み込むもの。`{ url, origin? }` か `{ html, scripts?, stylesheets? }`（[4 つの方式](/preview/)）。`html` のときは、このページの import map も引き継ぐ。`previews` とどちらか一方を渡す |
| `previews` | 切り替えて見せるプレビュー（季節やイベントの期間の見え方・端末ごとのページなど）。`preview` とどちらか一方を渡す（[プレビューを切り替える](#プレビューを切り替える)） |
| `assets` | 画像の保存先（`AssetDriver`）。公開する URL の頭と公開パスの決め方も持つ。省くと画像を選べない（[画像を扱う](/guide/storage#画像を扱う)） |
| `template` | プレビューに読み込むテンプレートの名前。そのテンプレートの[テンプレートのブロック](/preview/template-blocks)だけを表示する。テンプレートを使わないときは省く |
| `templateLabel` | パレットで、テンプレートが提供するブロックの見出しにする名前。省くとテンプレートの名前 |
| `blockSets` | パレットで見出しを付けてまとめるブロックセット（[パレットに見出しを付ける](/guide/custom-blocks#パレットに見出しを付ける)） |
| `paletteGroups` | パレットに出す型のグループ。既定は `["block"]` |
| `allowedCapabilities` | この編集画面で許す [capabilities](/guide/definition#capabilities)（`["raw-html"]` など）。許していないものを宣言した型は、追加・編集できない（移動・削除はできる）。リッチテキストの装飾・属性ごとの権限（[権限と、公開でだけ出す属性](/guide/richtext#権限と、公開でだけ出す属性)）もこれで判定する。編集する人の役割に合わせて渡す。省くと、すべて許す |
| `devices` | インスペクタの[表示条件](/guide/conditions#編集画面)で選べる端末（`{ value, label }` の配列）。既定は PC（`pc`）とスマートフォン（`sp`）。`[]` で端末の欄を出さない |
| `saveMode` | 「保存」が何をするか。`"save"`（既定）は Storage に保存する。`"apply"` は本文を呼び出し元に返すだけ（反映）で、保存は呼び出し元が後で行う（[保存の使い方と文言](#保存の使い方と文言)） |
| `texts` | 保存まわりの文言の差し替え（[保存の使い方と文言](#保存の使い方と文言)） |
| `placement` | 置き方。`"dialog"`（既定）はページ全体を覆う。`"inline"` は `container` の中に置く（[枠の中に置く](#枠の中に置く)）。`"overlay"` は、ページと同じ大きさ・同じスクロール位置のプレビューを重ね、道具をその上のドロワーにする（[ページに重ねて編集する](#ページに重ねて編集する)） |
| `onClose` | 閉じたときに呼ぶ。`saved` は 1 度でも保存（`"apply"` では反映）したか |

TypeScript で、`mountEditor` の設定の一部を受け取って包む関数を書くときは、`MountEditorOptions` を `Omit` などで崩さずに、
`MountEditorBaseOptions`（プレビューのほかの設定）と `MountEditorPreviews`（`preview` か `previews` のどちらか一方）を組み合わせる。
`MountEditorOptions` はプレビューの渡し方が 2 通りの型の合併なので、`Omit` で包むと、どちらの形かが分からなくなり、型の検査が通らない。

```ts
import type { MountEditorBaseOptions, MountEditorPreviews } from "tajushin/editor";

function openEditor(options: Omit<MountEditorBaseOptions, "container"> & MountEditorPreviews) {
  return mountEditor({ ...options, container: document.querySelector<HTMLElement>("#tajushin-editor")! });
}
```

`mountEditor` は、開いた Editor を操作するもの（`EditorHandle`）を返す。

| 返すもの | 内容 |
| --- | --- |
| `close()` | 閉じる。未保存の変更があれば確認のダイアログ（保存して閉じる・破棄して閉じる・編集を続ける）を出してから閉じる。閉じたら `true`、閉じなかったら（編集を続けた・保存できなかった）`false` で解決する |
| `save()` | 保存する（`"apply"` では反映する）。ツールバーの「保存」と同じ。できたら `true`、できなければ `false` で解決する（理由はツールバーに出る）。変更が無ければ保存せずに `true`。保存している途中なら、終わるのを待ってから確かめ直す。閉じた後は何もせずに `true` |
| `dirty` | 保存（`"apply"` では反映）していない変更があるか。閉じた後は `false` |

`save()`・`dirty` は、管理画面の保存と組み合わせるときに使う（[管理画面の保存と組み合わせる](#管理画面の保存と組み合わせる)）。

## 保存の使い方と文言

`saveMode` で、編集画面の「保存」が何をするかを選ぶ。

| `saveMode` | 「保存」 | 向いているとき |
| --- | --- | --- |
| `"save"`（既定） | Storage に保存する（サイトの保存の API など） | 本文だけを保存する。保存したら公開ページに出る |
| `"apply"` | 本文を呼び出し元に返すだけ（反映）。保存は呼び出し元が後で行う | 本文と、ページの設定（URL・メタ情報など）を、管理画面の保存でまとめて送る（[保存先を呼び出し元のフォームにする](/guide/storage#保存先を呼び出し元のフォームにする)） |

`"apply"` では、ボタン・知らせ・閉じるときの確認が「反映」の言い方になる。版がぶつかったとき（Storage の `save` が `{ ok: false }` を
返したとき）も、「ほかの場所で更新された」とは言わない（呼び出し元のメモリでは、ほかの場所での更新は起きない）。
それ以外（画像を先に置く・保存できなければ内容を残す・Ctrl+S）は同じ。

保存まわりの文言は、`texts` で 1 つずつ差し替えられる。省いたものは `saveMode` の既定（`EDITOR_TEXTS`）のまま。

```ts
import { EDITOR_TEXTS, mountEditor } from "tajushin/editor";

await mountEditor({
  // …
  saveMode: "apply",
  texts: {
    save: "本文を反映",
    saved: "本文を反映しました。ページの「保存する」で保存してください",
    saveFailed: (reason) => `本文を反映できませんでした（${reason}）`,
  },
});
```

| キー | `"save"` の既定 | `"apply"` の既定 |
| --- | --- | --- |
| `save` | 保存（ボタン） | 反映 |
| `dirty` | 未保存の変更があります（ツールバーの印） | 反映していない変更があります |
| `saved` | 保存しました | 反映しました（まだ保存していません） |
| `saveFailed` | 保存できませんでした: 理由 | 反映できませんでした: 理由 |
| `assetsFailed` | 画像を保存できませんでした: 理由 | （同じ） |
| `conflict` | ほかの場所で更新されたため保存できませんでした。閉じて開き直してください。 | 反映できませんでした。閉じて開き直してください。 |
| `busy` | 保存が終わってから閉じてください | 反映が終わってから閉じてください |
| `closeTitle` | 保存していない変更があります（閉じるときの確認の見出し） | 反映していない変更があります |
| `closeMessage` | 保存せずに閉じると、変更は失われます。 | 反映せずに閉じると、変更は失われます。 |
| `saveAndClose` | 保存して閉じる | 反映して閉じる |
| `discardAndClose` | 破棄して閉じる | （同じ） |
| `keepEditing` | 編集を続ける | （同じ） |

- 理由を差し込む文言（`saveFailed`・`assetsFailed`）は、理由（例外のメッセージ）を受けて文言を返す関数にする。ほかは空でない文字列。
  形が違えば `mountEditor` が例外を投げる。知らないキーは、書き違いに気付けるようコンソールに知らせる。
- 既定は `EDITOR_TEXTS.save`・`EDITOR_TEXTS.apply` で読める。
- 差し替えられるのは保存まわりの文言だけ。パレット・インスペクタなど、ほかの場所の文言は変えられない。

## プレビューを切り替える

季節やイベントの期間だけ出すブロック（年末年始の営業のお知らせ・夏のセールの案内など）を前もって入れておくなら、
`preview` の代わりに `previews` で、日時（`now`）の違うプレビューを渡す。その期間の見え方を確かめながら編集できる。
ツールバーに切り替えのボタン（`label`）が出て、押すとそのプレビューを見せる。

```ts
const base = { html: template, scripts: [previewScriptUrl], stylesheets: ["/css/site.css"] };
await mountEditor({
  // …
  previews: [
    { ...base, name: "today", label: "今日", context: { now: new Date().toISOString() } },
    { ...base, name: "year-end", label: "年末年始（12/28）", context: { now: "2026-12-28T00:00+09:00" } },
    { ...base, name: "summer-sale", label: "夏のセール（8/1）", context: { now: "2027-08-01T00:00+09:00" } },
  ],
});
```

PC と SP で入れ物や CSS が違うサイトでは、端末ごとのプレビューにも使う。同じテンプレートを端末ごとの class で描き分けるなら、
`bodyClass`・`rootClass` を足す。日時と組み合わせてもよい（`{ device: "sp", now: "2026-12-28T00:00+09:00" }` など）。

```ts
await mountEditor({
  // …
  previews: [
    { ...base, name: "pc", label: "PC", bodyClass: "pc", rootClass: "pc", context: { device: "pc" } },
    { ...base, name: "sp", label: "SP", width: 375, bodyClass: "sp", rootClass: "sp", context: { device: "sp" } },
  ],
});
```

| キー | 内容 |
| --- | --- |
| `name` | プレビューの名前。重ならないものにする |
| `label` | 切り替えのボタンに出す名前 |
| `url`・`origin` か `html`・`scripts`・`stylesheets` | 読み込むもの。`preview` と同じ（[4 つの方式](/preview/)） |
| `width` | iframe の幅（px）。省くと枠の幅いっぱい。枠より広ければ、初めは枠の幅に収まるまで縮めて見せる（50% まで。[倍率](/guide/editor#倍率)） |
| `context` | 表示条件を評価する文脈（`{ now: "2026-12-28T00:00+09:00" }`・`{ device: "sp" }` など。`resolve` に渡すものと同じ形）。描き方に `ctx.context` で渡る（[Renderer を書く](/guide/renderer)）。JSON の値に限る。省くと渡さない |
| `bodyClass` | `<body>` に足す class（空白で区切って複数）。`html` で読み込むときだけ。プレビューの文書を作るときに足すので、サイトの CSS と JS は初めからその class で動く |
| `rootClass` | 中身を描く場所（`data-tajushin-root` の要素か、`startPreviewAgent` の `container`）に足す class。Preview Agent が描く前に足す |

- 先頭のプレビューを初めに見せる。ほかのプレビューは、初めて見せるときに読み込む（`html` の関数もそのときに呼ぶ）。
  一度読み込んだものは隠しても残すので、切り替えるたびに読み込み直さず、プレビューごとのスクロールの位置も残る。
- 切り替えても、取り消しの履歴・選んでいるブロック・未保存の変更はそのまま。選んでいるブロックがあれば、
  切り替えた先でそのブロックの辺りまでスクロールする。その場で書き換えている途中なら、そこまでの変更を確定してから切り替える。
- `context` のあるプレビューでは、その文脈で表示条件を満たさないブロックを、名札だけの行に畳む
  （「今日」のプレビューでは、まだ始まっていない年末年始のお知らせが、名札と期間だけの行になる。
  [プレビューに出ないブロックを畳む](/guide/conditions#プレビューに出ないブロックを畳む)）。
  `context.device` が `devices` にあれば、パレットで「その端末だけに出す」ブロックを足せる
  （[今のプレビューの端末だけに出すブロックを足す](/guide/conditions#今のプレビューの端末だけに出すブロックを足す)）。
- `bodyClass`・`rootClass` は省くと足さない。テンプレートにもとからある class は残し、その後ろに足す。
  プレビューどうしで共通のものは、上の `base` のように 1 つのオブジェクトにまとめて広げる。
- `url` で読み込むページの `<body>` は、ページを描くサーバが URL（`?device=sp` など）を見て class を付ける（Editor は手を入れない）。
- 公開ページでは、`<body>` と描く場所の class はサイトが自分のページに付ける。
- `devices`（インスペクタで選べる端末）とは別のもの。`devices` を `[]` にしても切り替えられる。
  `context.device` が `devices` に無ければ、名前の書き違いに気付けるようコンソールに知らせる。
- プレビューが 1 つなら `preview` でよい。`preview` でも `bodyClass`・`rootClass` は使える。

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
| `onViewStart` | [見るだけのプレビュー](#見るだけのプレビュー)（`mountPreview`）として描き始める前に 1 度呼ぶ（引数は描く場所）。公開ページと同じ動き（`enableBlocks`）を付けるのに使う。片付ける関数を返せば、`destroy()` で呼ぶ。例外を投げても描画は続ける。Editor に開かれたときは呼ばない |
| `csp` | プレビューの文書に入れる Content-Security-Policy（`"script-src 'self'; object-src 'none'; base-uri 'none'"` など）。最初に描く前に `<head>` に meta で入れる。描いた HTML の `on*` 属性などを止める、[無害化](/guide/definition#capabilities)から漏れたものへの備え。入れた後はページのほかのスクリプト（インラインのものなど）にも効き、外せない。`frame-ancestors` など meta では効かない指示は、ページの応答のヘッダーで送る |

`createRichTextEditors()` は、`html-block`・`html-inline`・`html-list`・`html-dl`・装飾の無い文字（`string` の `inline: true`）の
5 つの編集 UI をまとめて作る。パレットの色を変えるなら `createRichTextEditors({ textColors, highlightColors })` を渡す。
サイトが宣言した形式は `createRichTextEditor(形式)` で足す（[リッチテキストの形式](/guide/richtext#形式を作る)）。

`startPreviewAgent` は iframe の外で呼ぶと例外を投げる。どのページ（テンプレート）からこの関数を呼ぶかは、
プレビューの方式ごとに違う。次は [プレビューの 4 つの方式](/preview/) を読む。

## 見るだけのプレビュー

管理画面に、Editor を開かずにプレビューだけを出す（本文とメタ情報を一緒に直す画面で、本文の見え方を常に見せるなど）。
`mountPreview` は、Editor のプレビューと同じページを iframe に読み込み、渡した内容を**公開したときの見え方**で描く。
サイトの CSS・入れ物・[無害化](/guide/definition#capabilities)は、Editor のプレビューと同じになる。

```ts
import { mountPreview } from "tajushin/editor";

const preview = mountPreview({
  container: document.querySelector<HTMLElement>("#body-preview")!, // 大きさ（高さ）はサイトの CSS で決める
  registry,
  previews: [
    { name: "pc", label: "PC", url: "/preview?target=PC", width: 1120, context: { device: "pc" } },
    { name: "sp", label: "SP", url: "/preview?target=SP", width: 375, context: { device: "sp" } },
  ],
});
preview.show(body); // 描く（本文が変わるたびに呼ぶ）
document.querySelector("#show-sp")!.addEventListener("click", () => preview.select("sp"));
```

| オプション | 内容 |
| --- | --- |
| `container` | 置く場所。中に Shadow DOM を作り、iframe をこの要素の大きさに合わせる |
| `registry` | Definition を登録した Registry |
| `preview`・`previews` | `mountEditor` と同じ形（同じ設定を渡せる）。どちらか一方を渡す |
| `template` | `mountEditor` と同じ |
| `zoom` | 倍率。`"fit"`（既定）は、`width` のあるプレビューが枠より広ければ、枠の幅に収まるまで縮める（50% まで）。数（`0.75` など）ならその倍率 |
| `onError` | 読み込めない・版が違う・描けないときに呼ぶ。省くとコンソールに出す |

| 返すものの関数 | 内容 |
| --- | --- |
| `show(snapshot)` | 描く。何度呼んでもよく、呼ぶたびに最後に渡したものを描き直す。読み込み中なら、読み込めたときに描く。読み込みに失敗していたら、読み込み直す |
| `select(name)` | 見せるプレビューを切り替える（`previews` の `name`）。2 度目からは読み込み直さない（読み込みに失敗していたら、読み込み直す） |
| `setZoom(zoom)` | 見せているプレビューの倍率を変える |
| `edit(options)` | 同じ枠で Editor を開く（[管理画面の枠の中で編集する](#管理画面の枠の中で編集する)）。`EditorHandle` で解決する |
| `destroy()` | 片付ける。`edit()` で開いた Editor も、確認なしに片付ける（`onClose` は呼ばない） |

- 表示条件は、見せているプレビューの `context` で評価する。`context` に `now` が無ければ、`show` を呼んだときの日時を使う。
  評価できない条件のブロック（`context` に `device` が無いなど）は出さない。期間の始まり・終わりを過ぎても描き直さないので、
  要るなら `show` を呼び直す。
- 切り替え・倍率のボタンは出さない。管理画面のボタンから `select`・`setZoom` を呼ぶ。切り替えるたびに `mountPreview` を
  呼び直さない（隠したプレビューの iframe は残る）。PC と SP を並べて同時に見せるなら、`mountPreview` を 2 つ置く。
- プレビューのページは Editor のものと同じでよい。Preview Agent は、Editor から開かれたか `mountPreview` から開かれたかを、
  受け取るメッセージで見分ける。開閉・タブを動かすには、`startPreviewAgent` の `onViewStart` で `enableBlocks` を呼ぶ。

  ```ts
  import { enableBlocks } from "tajushin/blocks/client";

  startPreviewAgent({ renderer, onViewStart: (root) => enableBlocks(root) });
  ```

- クリックはサイトのまま動く（タブ・開閉）。リンクの遷移とフォームの送信だけ止める。枠・名札・選択は出さない。
- `renderPublished` の結果を自分で iframe や要素に入れると、無害化が効かない（任意の HTML を出す型のブロックが、そのまま動く）。
  管理画面でプレビューを出すときは、`mountPreview` を使う。

## 管理画面の枠の中で編集する

本文とページの設定（URL・メタ情報など）を 1 つの画面で直す管理画面では、Editor をページ全体に覆わせず、管理画面の枠の中で開ける。
[見るだけのプレビュー](#見るだけのプレビュー)を出している枠なら、その `edit()` を呼ぶ。枠には初めは本文の見え方が出ていて、
「編集」で同じ枠が Editor になり、閉じると見え方に戻る。

```ts
import { alertDialog, mountPreview, type EditorHandle } from "tajushin/editor";
import { createMemoryStorageAdapter } from "tajushin/storage";

const preview = mountPreview({ container: bodyFrame, registry, previews }); // 大きさ（高さ）はサイトの CSS で決める
preview.show(form.body);

// 本文は管理画面の「保存する」でまとめて送るので、Editor では反映にする（保存先を呼び出し元のフォームにする）
const storage = createMemoryStorageAdapter({ initial: form.body, onSave: (snapshot) => { form.body = snapshot; } });
let editor: EditorHandle | null = null;

editButton.addEventListener("click", async () => {
  editButton.disabled = true;
  try {
    editor = await preview.edit({
      storage,
      rootId: "body",
      saveMode: "apply",
      onClose: () => {
        editor = null;
        editButton.disabled = false;
      },
    });
  } catch (err) {
    editButton.disabled = false;
    await alertDialog({ title: "編集画面を開けませんでした", message: String(err), error: true });
  }
});
```

`edit()` の設定は、`mountEditor` の設定から、`mountPreview` に渡したもの（`container`・`registry`・`template`・`preview` か `previews`）と
`placement` を除いたもの（型は `PreviewEditOptions`）。

- 見せているプレビュー（`select` で選んだもの）を、その倍率で開く。Editor の中で切り替えたり倍率を変えたりしても、
  見るだけのプレビューには戻さない（管理画面の切り替えのボタンとずれない）。
- Editor は自分のプレビューを読み込み、描けるまでは見るだけのプレビューを見せておく。描けたら入れ替え、Editor にフォーカスを移す
  （それまでに管理画面のほかの欄へフォーカスを移していたら、そのままにする）。描けなかったとき・プレビューの版が違うとき・
  描けないまま 5 秒たったときも入れ替える（理由は Editor のツールバーに出る）。
- `edit()` は、Editor を開けたら（`storage` から本文を読めたら）解決する。描けるのは待たない。読めなければ、入れ替えずに reject する。
- 閉じたら見るだけのプレビューに戻してから `onClose` を呼ぶ。1 度でも反映（保存）していれば、`storage` から読み直して描く。
  `show` を呼び直さなくてよい（`onClose` の中で `show` を呼べば、そちらを描く）。
- 開いている間の `show`・`select`・`setZoom` は、隠れている見るだけのプレビューに効く（閉じたときに見える）。
- 開いている間にもう 1 度 `edit()` を呼ぶと reject する。
- 見るだけのプレビューは HTTP のページでも出せるが、`edit()` は `mountEditor` と同じく HTTPS か `localhost` のページでだけ開く。

`placement` と `edit()` は experimental（[互換性](/guide/compatibility#experimental)）。

### 管理画面の保存と組み合わせる

管理画面の「保存する」は、Editor を開いていれば、先に `editor.save()` を待つ。反映していない本文があれば反映し、
`form.body` に入ってから送れる。`false` なら送らない（反映できなかった理由は、Editor のツールバーに出ている）。

```ts
saveButton.addEventListener("click", async () => {
  if (editor && !(await editor.save())) return;
  await submit(form); // 本文とページの設定を、1 回の API 呼び出しで送る
});
```

- 「保存する」で Editor を閉じるかは、管理画面が決める（閉じるなら `editor.close()`）。
- 本文は、Editor の「反映」か `save()` でだけ管理画面に返る（変更のたびには返さない）。管理画面で未保存の印を出すなら、
  `storage` の `onSave` と `editor.dirty` を見る。

### 枠の中に置く

見るだけのプレビューを使わずに、Editor だけを枠に置くなら、`mountEditor` に `placement: "inline"` を渡す。
`container` の中に置き、大きさ（高さ）はサイトの CSS で決める。

| | `"dialog"`（既定） | `"inline"` |
| --- | --- | --- |
| 置く場所 | ページ全体を覆う | `container` の中 |
| 後ろのページ | 操作もスクロールもできない。Tab も Editor の中だけを回る | 操作もスクロールもできる。Tab で Editor の外へ出られる |
| Ctrl+Z・Ctrl+Y・Ctrl+S | ページのどこで押しても Editor が受ける（入力欄の中を除く） | Editor の中にフォーカスがあるときだけ受ける |
| Esc | ドロワーを閉じる。開いていなければ Editor を閉じる | ドロワーを閉じるだけ。Editor は「閉じる」と `close()` でだけ閉じる |
| 読み上げ | ダイアログ | 領域（`role="region"`） |

- パレット・インスペクタをドロワーにする幅と、倍率の操作を出さない幅は、画面ではなく Editor の幅で決める（[狭い画面](/guide/editor#狭い画面)）。
  枠が狭ければ、広い画面でもドロワーになる。
- 閉じたら、`onClose` を呼んだ後に、開く前にフォーカスのあった要素へフォーカスを戻す。開いている間「編集」のボタンを無効にしておき、
  `onClose` で戻してよい。`onClose` がほかへフォーカスを移していれば、そのままにする。
  - 開く前にフォーカスのあった要素は、`mountEditor` を呼んだときに覚える。ボタンを無効にするのは、`mountEditor` を呼んだ後にする。
    先に無効にしてから（`import()` などを）待つと、その間にフォーカスがボタンから外れ、閉じたときに戻せない。
  - `onClose` の中で、その場で（同期に）押せるようにする。フレームワークの状態を変えて描き直させるだけでは、
    フォーカスを戻すときにまだ無効のことがある。
- 1 つのページで Editor を 2 つ同時に開かない。

## ページに重ねて編集する

公開しているページを、見ているまま直すなら、`mountEditor` に `placement: "overlay"` を渡す。プレビューをウィンドウと同じ大きさで、
ページと同じスクロール位置に描き、ツールバー・パレット・インスペクタをその上に重ねる。プレビューには、そのページ自身を使う
（[ページ全体](/preview/page)）。ページの幅が変わらないので、レイアウトの切り替わり（メディアクエリ）も公開ページと同じになる。

```ts
editButton.addEventListener("click", () =>
  mountEditor({
    container: document.querySelector("#tajushin-editor"),
    registry,
    storage,
    rootId: "home",
    preview: { url: `${location.pathname}?tajushin=preview` },
    placement: "overlay",
    onClose: ({ saved }) => {
      if (saved) renderPage(); // 保存したら公開ページを描き直す
    },
  }),
);
```

| | `"dialog"`（既定） | `"overlay"` |
| --- | --- | --- |
| プレビュー | ツールバーの下、パレットとインスペクタの間 | ウィンドウ全体。幅を決めていないプレビューは、ページと同じ幅で描く |
| ツールバー | 上の 1 段 | 上に重ねる。下にぶら下げた ▲ の取っ手で畳むと、tajushin のアイコンの取っ手だけが上に残る（この取っ手はドラッグか ← → で左右に動かせる） |
| パレット・インスペクタ | 広ければ横に並べる。狭いときはドロワー（ツールバーのボタンで開け閉めする） | 幅によらず、いつもドロワー。ツールバーの下にぶら下げた取っ手（左端の「ブロックを追加」、右端の「設定」）で開け閉めする。取っ手はドロワーの外の端に付き、ドロワーと一緒に動く（開いている間は ◀・▶）。画面が広い（960px より広い）ときは両方を同時に開ける。幕を出さないので、開いたままプレビューのブロックを選べる |
| 開くとき | すぐ見せる | プレビューが描けて、ページと同じ位置までスクロールしてから見せる（それまでは、ページがそのまま見えている） |
| 閉じるとき | — | プレビューで見ていた位置へページをスクロールさせてから、`onClose` を呼ぶ |

- 後ろのページを止めること・キー・Esc・フォーカス・読み上げは `"dialog"` と同じ。
- スクロールを合わせるのは、初めに見せるプレビューで、幅を決めていないもの。SP など幅を決めたプレビューに切り替えても、
  その位置はページに戻さない。
- 位置はピクセルで合わせる。編集画面のプレビューは、畳んだ行・名札・編集のために開いて描くブロック（ディスクロージャーなど）の分だけ
  公開ページと高さが違うことがあり、少しずれる。`onClose` でページを描き直したときも、中身の高さが変われば位置がずれる。
- テンプレートをプレビューにしても開けるが、スクロールはページの位置のまま合わせる（骨格が違うので、同じ場所にはならない）。

デモの「ページの中で編集」がこの置き方（`demo/site/main.ts`。LP は `demo/lp/host.ts`）。`placement` の `"overlay"` は experimental（[互換性](/guide/compatibility#experimental)）。
