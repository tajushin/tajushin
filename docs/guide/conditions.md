# 表示条件

ブロックに、どの端末で・いつからいつまで表示するかの条件を付けられる。
編集する人はインスペクタの「表示条件」で選び、公開ページでは条件を満たすブロックだけを表示する。
編集画面では、条件にかかわらずすべてのブロックを表示する（隠すと、選ぶことも直すこともできないため）。
日時や端末の違うプレビュー（年末年始の日時で見るプレビューなど）では、そのプレビューに出ないブロックを、名札だけの行に畳んで表示する。

::: warning 表示条件は秘匿には使えない
条件を満たさないブロックを隠すのは見た目の出し分けで、描き方によっては内容が公開ページの HTML に残る
（[保存するときに描く](#保存するときに描く)・[サーバで描く](#サーバで描く)で端末や日時を渡さないとき）。
解禁前の告知や価格など、公開前に見せてはいけないものは、リクエストごとにサーバで日時を渡して描くか、
期間の始まりの時刻に描き直すまで HTML に入れない（[描き直す時刻を求める](#描き直す時刻を求める)）。
:::

## 条件の形

条件は Node の `when` に配列で持つ（props ではない）。すべての条件を満たすときだけ描く。

```json
{
  "id": "…",
  "type": "tajushin:text",
  "version": 1,
  "props": { "text": "<p>年末年始の営業のお知らせ</p>" },
  "when": [
    { "kind": "core:device", "in": ["sp"] },
    { "kind": "core:period", "start": "2026-12-01T00:00+09:00", "end": "2027-01-05T00:00+09:00" }
  ]
}
```

| 種類 | 値 | 満たすとき |
| --- | --- | --- |
| `core:device` | `in`: 端末の名前の配列（1 つ以上） | 端末が `in` のどれか |
| `core:period` | `start`・`end`: 時差つきの日時（ISO 8601。どちらかは省ける） | `start` 以後で、`end` より前 |

- 端末の名前（`"pc"`・`"sp"` など）と、どの画面をどの端末とみなすかは、サイトが決める。
- 日時には必ず時差（`+09:00`・`Z`）を付ける。付けないと、評価する場所（サーバ・閲覧するブラウザ）の時刻帯で意味が変わる。
- 条件を付けられるのは、ブロックを置く場所（`blocks` の Slot）のブロックだけ。ページ（ルート）と、グリッドのマスのように
  親が数と位置を決めるもの（`parts` の Slot の子）には付けられない（Session が拒否する）。
  [テンプレート固有ブロック](/preview/template-blocks#テンプレート固有ブロック)にも付けられない（削除できないものを、期間などで隠せないように）。
  テンプレートで決まる条件は、型の Definition に `when` で書ける（[端末で骨格の違うテンプレート](/preview/template-blocks#端末で骨格の違うテンプレート)）。
- 値の正しくない条件は Session が拒否する。保存したデータが崩れていたときは、満たさないものとして扱う（表示しない）。

## 編集画面

インスペクタの「表示条件」（見出しを押して開く。初めは閉じている）で、表示する端末（チェックボックス）と、表示する期間（開始・終了の日時）を選ぶ。
端末をすべて選ぶと端末の条件が外れ、期間の両方を空にすると期間の条件が外れる。期間は編集する人のブラウザの時刻帯で入力し、
時差つきで保存する。プレビューでは、条件のあるブロックの右上に「表示条件」の印が付く（選んでいるブロックは名札に付く）。

選べる端末は `mountEditor` の `devices` で決める。名前は、公開ページで描くときに渡す端末（`context.device`）と揃える。
端末ごとのプレビューを `previews` で渡すときも、その `context.device` を同じ名前にする
（[プレビューを切り替える](/guide/open-editor#プレビューを切り替える)）。

```ts
await mountEditor({
  // …
  devices: [
    { value: "pc", label: "PC" },
    { value: "sp", label: "スマートフォン" },
  ], // 既定と同じ。[] にすると端末の欄を出さない（期間の欄は出す）
});
```

### プレビューに出ないブロックを畳む

`previews` のプレビューに `context` があれば、編集画面はその文脈で条件を評価し、満たさないブロックを、中身を描かずに
名札と印（「12/1 から」「スマートフォンのみ」など、満たさなかった条件）の細い行で表示する。
季節やイベントのブロック（年末年始のお知らせ・夏のセールの案内など）を前もって入れておいても、日時のプレビューごとに、
その時に出るブロックだけを見て編集できる。1 つのページに PC 用と SP 用のブロックを並べたときも、それぞれのプレビューで同じようにできる。

- 畳んだ行も、選ぶ・並べ替える・消す・インスペクタで直す・前後にブロックを入れることができる。中のブロックは描かないので、
  直すときは、そのブロックが出るプレビューに切り替えるか、畳むのをやめる。
- 文脈に値の無い条件は評価せず、畳まない（`now` を渡していないプレビューでは、期間の条件のあるブロックを今までどおり印を付けて表示する）。
  季節やイベントの期間の見え方を確かめるなら、`now` を入れたプレビューを足す（`{ now: "2026-12-28T00:00+09:00" }` など。
  [プレビューを切り替える](/guide/open-editor#プレビューを切り替える)）。
- 値の崩れた条件のブロックは、公開ページに出ないので畳む（「表示条件の値が正しくありません」）。
- ツールバーの「出ないブロックを畳む」（倍率の右の、目のアイコン）を外すと、すべてをそのまま描く（条件の付け忘れを探すときなど）。外したままプレビューを切り替えられる。
- 畳んだ行は、編集画面のプレビューにだけ描く。行の要素はサイトの DOM の中に入るので、置き場所（グリッド・横並び）によっては、
  行の幅や高さがサイトのレイアウトに従う。表の行のブロックは表の幅いっぱいの行に、文の中のブロック（`<p>` の中など）は文の中の箱に畳む。

### 今のプレビューの端末だけに出すブロックを足す

見せているプレビューの `context.device` が `devices` にあれば、パレットの上に「スマートフォンだけに出す」のような切り替えが出る。
入れてからブロックを足すと、そのブロックに端末の条件（`{ kind: "core:device", in: ["sp"] }`）が付く。
SP のプレビューを見ながら SP 用のブロックを足すときに、足すたびにインスペクタで端末を選ばずに済む。

- 条件を付けて足すまでが 1 つの変更なので、「元に戻す」1 回でブロックごと取り消せる。
- 切り替えは保存しない。プレビューを切り替えると外れる（切り替えた先の端末の条件を、気付かずに付けないように）。
- 付くのは端末の条件だけ。期間やサイト独自の条件は、足した後でインスペクタやサイトのコードで付ける。
- 型の表示条件で、その端末には出ない型（[テンプレートのブロック](/preview/template-blocks#端末で骨格の違うテンプレート)）は、
  端末の条件を付けずに足し、ツールバーで知らせる（付けると、どの端末にも出ないブロックになるため）。
  インスペクタで、型の条件と重ならない端末だけを選んだときも、「どの端末にも出ません」と知らせる。

## 公開ページで評価する

条件は `resolve`（`renderPublished` も同じ）に渡す文脈 `context` で評価する。`now` は時差つきの日時
（`new Date().toISOString()` など）にする。形が違えば例外を投げる。文脈に値のある条件だけを評価し、
満たさないブロックを描かない。値の無い条件は評価せずに残し、HTML の Renderer（`createHtmlRenderer`）は、
そのブロックを `<template data-tajushin-when="…">` に入れて描く。`<template>` の中身は表示されないので、
公開ページで `tajushin/client` の `applyConditions` を呼んで評価する。

| 描く場所 | `context` に渡すもの | 公開ページで `applyConditions` |
| --- | --- | --- |
| [ブラウザで描く](#ブラウザで描く) | 端末・今の日時 | 要らない |
| [サーバで描く](#サーバで描く)（リクエストごと） | 今の日時。端末は分かれば | 端末を渡さなかったら要る |
| [保存するときに描く](#保存するときに描く)・キャッシュする HTML | 渡さない | 要る |

### ブラウザで描く

端末と今の日時を渡せば、条件はすべて評価され、`<template>` は出ない。
端末の見分け方はサイトが決める（デモは基本ブロックセットの CSS と同じ 600px を境にしている）。
端末の境目をまたいだら描き直す。

<<< @/../demo/site/main.ts#conditions

```ts
// 端末の境目をまたいだら、表示条件を評価し直して描き直す
spQuery.addEventListener("change", () => void renderPage());
```

### サーバで描く

リクエストごとに描くなら、今の日時を渡す。端末は、リクエストから分かる（端末ごとに URL が違うなど）ときだけ渡す。
渡さなかった端末の条件は残るので、公開ページで `applyConditions` に端末を渡す。

```js
// server.js（Node）
export function renderContent(snapshot) {
  return renderPublished(snapshot, { registry, renderer, context: { now: new Date().toISOString() } });
}
```

```html
<script type="module">
  import { applyConditions, enableBlocks } from "/tajushin/0.1.0/tajushin-client.min.js";
  const content = document.querySelector("#content");
  applyConditions(content, { context: { device: matchMedia("(max-width: 600px)").matches ? "sp" : "pc" } });
  enableBlocks(content);
</script>
```

描いた HTML を CDN などでキャッシュするなら、日時も渡さずに公開ページで評価するか、キャッシュの有効期限を
[次に表示が変わる時刻](#描き直す時刻を求める)までにする。

### 保存するときに描く

保存するときに描く HTML は、描いた時刻と閲覧する時刻が違うので、`context` を渡さない。条件のあるブロックはすべて
`<template>` に入るので、公開ページで `applyConditions` を呼ぶ（`now` を省くと、閲覧した時刻で評価する）。

```html
<script type="module">
  import { applyConditions, enableBlocks } from "/tajushin/0.1.0/tajushin-client.min.js";
  const content = document.querySelector("#content");
  applyConditions(content, { context: { device: matchMedia("(max-width: 600px)").matches ? "sp" : "pc" } });
  enableBlocks(content);
</script>
```

`tajushin-client.min.js` は `tajushin/client`（`applyConditions`）と `tajushin/blocks/client`（`enableBlocks`）の両方の
ファイルなので、URL で読むときは 1 つの `import` にまとめられる。

### applyConditions

```ts
import { applyConditions } from "tajushin/client";

applyConditions(root, { context, conditions });
```

| 引数 | 内容 |
| --- | --- |
| `root` | 描いた HTML を入れた要素 |
| `context` | 評価する文脈。`device`（端末の名前）・`now`（時差つきの日時。省くと今の日時）と、サイト独自の条件が使う値 |
| `conditions` | [サイト独自の条件](#サイト独自の条件)の種類 |

- 満たせば `<template>` を中身に置き換え、満たさなければ消す。入れ子の条件も続けて評価する。
  どのブロックを出すかは、同じ文脈でサーバが評価したときと同じになる（`<template>` は残らない）。
  ただし、子の数で描き分ける部品（中身が無ければ入れ物を描かない、など）は `<template>` のある状態で描かれるので、
  子がすべて消えると空の入れ物が残る。同じ HTML にしたいなら、サーバで `context` を渡して評価する。
- 評価できない条件（`device` を渡していない端末の条件・`conditions` に無い種類）のブロックも出さず、コンソールに知らせる。
- JavaScript が動かなければ、条件のあるブロックは出ない。
- 端末はこのときに 1 度だけ決まる。幅を変えても出し分けし直さない（`<template>` が残らないので、呼び直しても戻らない）。
- 中身を描き直したら、もう一度呼ぶ。

## 描き直す時刻を求める

期間の始まり・終わりを過ぎても、保存するときに描いた HTML や、キャッシュしたサーバの HTML は変わらない。
`nextConditionChange` は、ページの中の条件で、指定した日時より後に表示が最初に変わりうる時刻を返す（無ければ `null`）。
描き直しの予約やキャッシュの有効期限に使う。予約の仕組み（スケジューラ）は tajushin には無いので、サーバ・CMS の側で用意する。

```ts
import { nextConditionChange } from "tajushin/core";

const at = nextConditionChange(snapshot.node, { registry, after: new Date().toISOString() });
// "2026-11-30T15:00:00.000Z"（日本時間の 12/1 0:00）。この時刻に描き直す・キャッシュを切る
```

## サイト独自の条件

条件の種類は Registry に足せる。名前は `"名前空間:名前"` の形にする（`core:` は本体が使う）。

```ts
import type { ConditionKind } from "tajushin/core";

/** 会員にだけ表示する。{ kind: "site:member" } */
export const memberCondition: ConditionKind = {
  kind: "site:member",
  label: "会員",
  check: () => null, // 値の検査。正しくなければ理由を返す
  // 文脈に値が無ければ undefined（評価しない）
  evaluate: (_condition, context) => (typeof context.member === "boolean" ? context.member : undefined),
};

registry.registerConditions(memberCondition);
```

公開ページで評価するときは、`applyConditions` の `conditions` に同じ種類を渡し、`context` に値を入れる。
登録していない種類の条件は、捨てずにそのまま保存し、評価しない。
インスペクタには端末と期間の欄しか無いので、サイト独自の条件は、サイトのコードで `setWhen` の Operation を使って付ける
（インスペクタは「サイト独自の条件も付いています」と出し、端末・期間を変えても残す）。
