# リッチテキストの形式

リッチテキストの props（`richText`）の値の形は、形式ごとに宣言で書く。宣言から次の 2 つを作るので、手で揃えなくてよい。

- 描き方が値を通す許可リスト（`tajushin/renderer`）。DOM を使わないので、サーバで描くときにも使える。
- プレビューでその場で編集する UI（`tajushin/richtext`）。ProseMirror のスキーマ・ツールバー・キー。

基本ブロックセットは標準の 4 つの形式を使う。サイトは、標準の装飾を選んで自分の形式を組んだり、自分の装飾を足したりできる。

## 標準の形式

| `format` | 値 | 装飾 | 揃え | Enter |
| --- | --- | --- | --- | --- |
| `"html-block"` | 段落（`<p>`）の並び | リンク・大きさ・背景色・文字の色・斜体・重要 | 段落ごと | 段落を分ける |
| `"html-inline"` | 段落の無い 1 つの文（見出しなど） | 背景色・文字の色・斜体・重要 | 行ごと | 編集を終える（Shift+Enter で改行） |
| `"html-list"` | リストの項目（`<li>`）の並び。`ul`・`ol` は描き方が包む | `html-block` と同じ | 項目ごと | 項目を分ける（Shift+Enter で改行） |
| `"html-dl"` | 説明リストの、用語（`<dt>`）と説明（`<dd>`）の組（`<div>`）の並び。`dl` は描き方が包む | `html-block` と同じ | 無し | 用語では説明へ移る・説明では説明を足す・空の説明では次の用語を足す |

装飾は、次の形で値に書く。見た目の装飾は class で書き、見た目そのものは CSS で決める（[装飾の見た目を変える](#装飾の見た目を変える)）。

| 装飾 | 値の形 |
| --- | --- |
| 重要 | `<strong>`。ツールバーの名前は見た目（太字）ではなく意味で付ける |
| 斜体 | `<span class="tajushin-italic">` |
| 大きさ | `<span class="tajushin-size-small">`・`<span class="tajushin-size-large">`（標準の大きさは印を付けない） |
| 文字の色 | 役割は `<span class="tajushin-color-accent">`、パレットの色と色ピッカーの色は `<span style="color: #rrggbb">` |
| 背景色 | 役割は `<span class="tajushin-highlight-marker tajushin-highlight-half">`（色と塗る高さ）、パレットの色と色ピッカーの色は `<span style="background-image: linear-gradient(…)">` |
| リンク | `<a href="…">` |
| 行の揃え | `html-block` は `<p style="text-align: …">`、`html-list` は `<li style="text-align: …">`、`html-inline` は行ごとの `<span style="display: block; text-align: …">`（どの行も左詰めなら、行を `<br>` でつなぐだけ） |

斜体と下線に `<em>`・`<u>` は使わない。`<em>` は強勢を、`<u>` は誤字の印などの注記を表し、見た目の斜体・下線ではないため。
貼り付けた文章の `<b>`・`<i>`・`<em>`・`<u>` や、`rgb()` の色・`background-color` は、編集 UI が読み替える（値には宣言の形で書く）。

`html-list` では、項目の追加・削除・並べ替えもその場での編集の中で行う。Enter で項目を分け（足し）、
項目の先頭で Backspace を押すと前の項目とつながる（空の項目は消える）。Alt+↑・Alt+↓ か、ツールバーの ↑↓ で並べ替える。
項目を 1 つずつ Node にはしないので、項目ごとの設定は持てない。

`html-dl` も同じく、組・用語・説明の追加・削除・並べ替えをその場での編集の中で行う。用語の先頭で Backspace を押しても
前の組とはつながらず、空の用語なら組ごと消える。Alt+↑・Alt+↓ とツールバーの ↑↓ は、用語にカーソルがあれば組ごと、
説明にカーソルがあれば同じ組の中で動かす。用語が空の組は値に入らない（編集を終えて描き直すと、説明ごと消える）。

## 描き方で使う

描き方は、値を形式の許可リストに通してから差し込む。`mode` には描画の `ctx.mode` を渡す（省けない）。

```ts
import { HTML_BLOCK_FORMAT, editableProp, html, propString, rawHtml, sanitizeText } from "tajushin/renderer";

"demo:quote": ({ props, ctx }) =>
  html`<blockquote${rawHtml(editableProp(ctx, "text"))}>${rawHtml(sanitizeText(propString(props.text), HTML_BLOCK_FORMAT, ctx.mode))}</blockquote>`,
```

形式には許可リストが 2 つある。`format.allowList` は編集用で、[公開でだけ出す属性](#権限と、公開でだけ出す属性)を除く。
`format.publishAllowList` は公開用。`sanitizeText` は `mode` で選ぶ。`sanitizeHtml(値, 許可リスト)` を直接使うときに
公開用を選び忘れても、公開で計測が出ないだけで、編集画面のプレビューにスクリプトが入ることはない。
今までの `HTML_BLOCK`・`HTML_INLINE`・`HTML_LIST`・`HTML_DL` は、標準の形式の許可リストの別名として残っている。

## 装飾の見た目を変える

class で書く装飾の見た目は CSS 変数で決まる。基本ブロックセットの CSS（`tajushin.css`）に、標準の形式の分が入っている。

```css
.tajushin-size-large { font-size: var(--tajushin-size-large, 1.25em); }
.tajushin-color-accent { color: var(--tajushin-color-accent, #2563eb); }
.tajushin-highlight-marker { --tajushin-highlight: var(--tajushin-highlight-marker, #fff176); }
.tajushin-highlight-half { background-image: linear-gradient(transparent 50%, var(--tajushin-highlight, transparent) 50%); }
```

- **サイトごと**に変えるときは、サイトの CSS で変数を上書きする（`:root { --tajushin-size-large: 18px; }`）。
- **ページごと**に変えるときは、ページを包む要素で変数を上書きする。ページ（ルート）の型に `color` の props を持たせ、
  描き方が変数として出せば、編集画面のインスペクタでページごとに変えられる。
- 変えると、保存済みの本文にもそのまま効く（値には名前しか書いていないため）。
- class の装飾は、その CSS が無い所では出ない。サイト独自の CSS で描くなら、`textFormatCss(...形式)` の出力（か同じ規則）を
  自分の CSS に入れる。RSS・メールのように CSS を読まない出し先へ出すときは、書き出すときに style へ変換する。

色の候補は 3 種類ある。

| 種類 | 値の形 | サイト・ページの CSS で |
| --- | --- | --- |
| 役割（アクセント・控えめ・マーカー） | class | 変わる |
| パレットの色（赤・青・黄・緑 など） | style | 変わらない |
| 色ピッカーで選んだ色 | style | 変わらない |

文字の色の役割の変数は、基本ブロックセットの色（`--tajushin-color-accent`・`--tajushin-color-muted`）と同じ。
サイトのアクセントの色を変えると、本文の「アクセント」の色も変わる。ツールバーの役割の見本には、そのページで実際に効いている色が出る。
役割は、色味ではなく役割で名付ける（ページで色を変えても、名前が合うように）。

標準の形式のパレットは、`createRichTextEditors({ textColors, highlightColors })` で差し替えられる（標準の形式はどの色も許すので、
描き方の許可リストは変わらない）。既定は `DEFAULT_TEXT_COLORS`・`DEFAULT_HIGHLIGHT_COLORS`。

## 形式を作る

`defineTextFormat` で宣言する。描き方とプレビューの両方で、同じ宣言のオブジェクトを読む（名前だけ同じ別の宣言だと、
編集と描画で許すものが食い違う）。

```ts
// site/formats.ts
import { colorMark, defineTextFormat, italicMark, linkMark, sizeMark, strongMark, underlineMark } from "tajushin/renderer";

export const leadText = defineTextFormat({
  name: "site-lead",       // props の richText の format に書く名前
  structure: "inline",     // 値の形: "inline"・"paragraphs"・"list"・"dl"
  enter: "break",          // inline だけ。Enter で改行する（既定の "exit" は編集を終える）
  align: false,            // 行・段落・項目ごとの揃えを持つか（既定は false。dl には無い）
  placeholder: "リードを入力",
  marks: [                 // 使う装飾。並び順が入れ子の順（外側から）
    linkMark({ anchors: true, newTab: true }),
    sizeMark({ steps: [{ name: "small", label: "小" }, { label: "標準" }, { name: "large", label: "大" }] }),
    colorMark({ roles: [{ name: "accent", label: "アクセント", color: "#2563eb" }], colors: [{ label: "茶", color: "#c49122" }] }),
    underlineMark(),
    italicMark(),
    strongMark(),
  ],
});
```

```ts
// プレビュー: 標準の形式と、サイトの形式の編集 UI
import { createRichTextEditor, createRichTextEditors } from "tajushin/richtext";
startPreviewAgent({ renderer, editors: [...createRichTextEditors(), createRichTextEditor(leadText)] });
```

```ts
// 公開ページ・プレビューの CSS（class で書く装飾の既定の見た目）
import { textFormatCss } from "tajushin/renderer";
const css = textFormatCss(leadText);
```

色をリンクの文字に効かせるには、`linkMark` を色より前に置く（内側の色がリンクの色に勝つ）。
ツールバーは、装飾の並びではなく部品の種類ごとにまとめる。

### 標準の装飾

| 関数 | 値の形 | ツールバー |
| --- | --- | --- |
| `strongMark()` | `<strong>` | 「重要」（Ctrl+B） |
| `italicMark()` | `<span class="tajushin-italic">` | 「斜体」（Ctrl+I） |
| `underlineMark()` | `<span class="tajushin-underline">` | 「下線」（Ctrl+U） |
| `sizeMark({ steps })` | `<span class="tajushin-size-<名前>">` | 段階のボタン。`name` の無い段階が標準の大きさ（無ければ先頭に「標準」を足す） |
| `colorMark({ roles, colors, custom })` | 役割は class、パレットの色と色ピッカーの色は style | 役割とパレットの見本、色ピッカー（`custom: false` なら出さず、役割とパレットの色だけを許す） |
| `highlightMark({ roles, colors, custom, heights })` | 同上（役割は色と塗る高さの class） | 色と塗る高さ |
| `linkMark({ anchors, newTab, attributes, classes })` | `<a href="…">` | リンク先の入力欄。`anchors` でページ内の候補、`newTab` で「新しいタブで開く」、`attributes`・`classes` で追加の属性と class の入力欄 |
| `classMark({ name, label, choices })` | `<span class="…">`（`choices` の class） | 候補のボタン |

どの関数も `label` でツールバーの名前を変えられる。大きさの段階の `size`・色の役割の `color` は、CSS 変数の既定値。
標準と同じ名前（`small`・`large`・`accent` など）は既定値を省いて標準のものを使い、見た目は CSS 変数で変える。
同じ名前に違う既定値を宣言した形式を `textFormatCss` に渡すと、例外を投げる（名前はサイト全体で 1 つの見た目を指す）。

### 自分の装飾

標準の装飾で足りなければ、書き出す HTML を `TextMark` で宣言する。宣言から、許可リストと、編集 UI の読み込み・書き出しを作る。

```ts
import type { TextMark } from "tajushin/renderer";

// 注の番号の上付き
const sup: TextMark = { name: "sup", label: "上付き", tag: "sup", control: { kind: "toggle", glyph: "x²" } };
```

| 項目 | 意味 |
| --- | --- |
| `name` | 形式の中で一意な名前 |
| `label` | ツールバー・案内に出す名前 |
| `tag` | 書き出す要素（小文字） |
| `attributes` | 要素に付ける属性と、その検査（`check`）。`required`（無ければこの装飾ではない。この属性が無い・検査に通らない要素は、描くときにタグを外して中身だけ残す）・`label`（入力欄の名前）・`publishOnly`・`capabilities` も書ける |
| `styles` | style に書く CSS のプロパティと、その検査 |
| `classes` | class に書く名前の候補（装飾の属性ごと）。候補が 1 つなら常に付く |
| `control` | ツールバーの部品。`toggle`（付け外し）・`choice`（属性 1 つを候補から選ぶ）・`color`・`highlight`・`link` |
| `capabilities` | この装飾を付け外しできる人を絞る |
| `css` | class ごとの既定の見た目（`textFormatCss` が集める） |

検査（`check`）は、値を正規形にして返し、許さない値なら `null` を返す関数。`plainText`（改行の無い文字列）・`oneOf([…])` を使える。

`color`・`highlight` の部品で役割を使うときは、`classes.role` に役割と同じ並びで class を書く（背景色は `classes.height` にも、
高さと同じ並びで書く）。ツールバーの役割の見本の色は、class と同じ名前の CSS 変数の値（無ければ役割の `color`）。

装飾 1 つは要素 1 つで、属性・style・class は宣言の順に正規形で書く。そのため、書き出した値を許可リストに通しても変わらない。
`defineTextFormat` は、次の宣言を例外にする。

- `span` など、ほかの装飾と要素が同じ（か `span` を使う）のに、class・style・属性のどれも持たない装飾（見分けられない）。
- 同じ要素の同じ属性・同じ style のプロパティ・同じ class の名前を、2 つの装飾が使う。
- 構造が使う要素（`p`・`li`・`div`・`dt`・`dd`・`br`）や、`span` の `display`・`text-align` を使う。
- `on` で始まる属性に、`publishOnly` と、`capabilities` の `"script"` が無い。

`href`・`src` は、検査の前に必ず `safeUrl` を通す。`javascript:` の URL は宣言しても許されない。

構造（`structure`）は 4 つに限る。本文の中の見出し・表・入れ子のリストはブロックで表す。
任意の HTML は形式にしない（`raw-html` を宣言した型の `string` の props に持つ。[任意の HTML を出すブロック](/guide/definition#capabilities)）。

## 権限と、公開でだけ出す属性

既存の HTML から移すときの、計測の `onclick` のような属性を持てる。

```ts
import { linkMark, plainText } from "tajushin/renderer";

linkMark({
  classes: { variant: ["credit"] },
  attributes: {
    "data-track": { label: "計測の名前", check: plainText },
    onclick: { label: "onclick", check: plainText, publishOnly: true, capabilities: ["script"] },
  },
});
```

- **`publishOnly: true` の属性は、公開の描画でだけ出る。** その場での編集の表示と、編集モードの描画（`sanitizeText` の `"edit"`）には
  出さない。値には持ったまま書き戻す。そのため、こうした装飾を使う型でも、型の `capabilities` に `"script"` を書かなくてよい
  （プレビューがページ全体を無害化する対象にならない）。
- **`capabilities` は、`mountEditor` の `allowedCapabilities` で判定する。** 許されていない装飾はツールバーに出さず、
  付いている装飾は保つ（書式の取り消しでも外さない）。中の文字は編集できる。許されていない属性は、リンクのパネルに入力欄を出さず、値は保つ。
- **貼り付けでは、許されていない装飾・属性を読まない。** コピーは値と同じ形で書き出す（権限のある人のコピーでも `onclick` が落ちない）。
- **画面で隠すだけなので、保存の API でも検査する。**

```ts
import { STANDARD_TEXT_FORMATS, checkTextCapabilities } from "tajushin/renderer";

// 増えた、許されていない装飾・属性。空なら保存してよい（新しい Root は before に null）。
// allowed は、保存する人に許した capabilities（mountEditor の allowedCapabilities と同じもの）
const violations = checkTextCapabilities(before, after, { registry, formats: [...STANDARD_TEXT_FORMATS, leadText], allowedCapabilities: allowed });
```

Root 全体を（装飾・属性・値）の集合で比べるので、ブロックの複製や文の移動では増えたことにならない。消えたものは許す
（危ないものを減らす向きなので）。形式は Registry に登録しないので、使っている形式をすべて `formats` に渡す。

## 編集 UI に渡るもの

その場での編集 UI（`InlineEditorPlugin`）の `mount` には、値とクリックした位置のほかに、次が渡る。
自分で編集 UI を作るときにも使える。

| 項目 | 内容 |
| --- | --- |
| `target` | 編集している Node の `id`・`type` と、props のキー（`prop`） |
| `anchors()` | ページ内リンクの候補。描いたページの `id` を持つ要素と、それを含むブロックの名札。描き方が `id` を出していれば、どの Renderer でも使える |
| `capabilities` | 利用者に許した capabilities（`allowedCapabilities`）。`undefined` はすべて許す |

ページ内リンクの値は `href="#id"` で、指す先が消えても診断は出ない（リッチテキストの値は Core にとって中身の分からない値のため）。
その場で編集する props の形式に編集 UI が無いと、Preview Agent は console に警告を出す。
