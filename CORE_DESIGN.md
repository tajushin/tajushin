# tajushin — 本体（Core）設計

`DESIGN_PLAN.md` の 3〜5 章（アーキテクチャ・Compositionモデル・コンテンツ階層）を、
実装できる粒度に具体化する文書。
`core.d.ts` は Definition の一例であり、この文書の対象ではない。

## 0. 決定事項

| 項目 | 決定 |
|---|---|
| Renderer | JavaScript に限る。PHP 等で描画したい場合は「JSON を受けて HTML を返す API」を呼ぶ Renderer（Remote HTML Renderer）で対応する |
| 同時編集 | 今は実装しない。後から構造の共同編集（14 章の L2）を足せるよう、操作とデータの規則だけ先に守る |
| Composition Root の粒度 | ページ単位。端末差（PC / SP）は Root の中で表す |
| 既存 HTML からの移行 | 目的に含める。任意 HTML のような Definition も定義できる。使うかどうかは利用者が決める |
| プレビューのオリジン | 同じオリジンでも動く。別オリジンを推奨する（10.2） |
| React の対象版 | 19.3 以上。編集時の DOM 範囲の取得に Fragment ref を使う（9.3.1） |

## 1. 用語

| 用語 | 意味 |
|---|---|
| Node | Composition を構成する要素 1 つ。`DESIGN_PLAN.md` の Instance に当たる |
| Definition | Node の型。props・slots・制約・版・Migration・編集 UI のヒントを持つ |
| Registry | Definition を登録・検索する場所 |
| Slot | Node が子 Node を持つ名前付きの場所 |
| Block | Block Slot に置かれた Node。自由な追加・移動・入れ子の対象 |
| Part | Part Slot に置かれた Node。親の Definition が決めた位置での編集対象 |
| Composition Root（Root） | 保存・版・変更管理の単位。`page` と `shared` の 2 種 |
| Reference | 別の Root を指す関係。Ownership（親子）と区別する |
| Scope | ある Root からどの Root を参照できるかの規則 |
| Catalog | Root を Organization / Service / Page などの階層に並べる層。Composition の外にある |
| Operation / Transaction | Root を変更する唯一の手段。シリアライズ可能 |
| Resolve | Root を描画できる木（Resolved Tree）に変換する処理 |

## 2. 全体構成

```
利用者が用意するもの
  Definitions ……… 型の定義（core.d.ts の内容はここ）
  Renderer ……… Resolved Tree → HTML / DOM（Adapter 経由）
  Storage Adapter … Root の読み書き

tajushin 本体
  Core ……………… Registry・Node モデル・検証・Operation・Migration・Resolve
  Editor ………… 管理画面に組み込む編集 UI。Core の Session を持つ
  Preview Agent … プレビュー iframe 内で動く。描画・マーカー走査・Overlay・インライン編集
  Importer ……… 既存 HTML → Node

依存の向き
  Editor → Core ← Preview Agent（Agent は Resolved Tree と Renderer だけ知る）
  Core は DOM・UI フレームワーク・Storage 実装を知らない
```

## 3. Node

### 3.1 形

```ts
type NodeId = string;     // 全体で一意。クライアントで生成する（UUIDv7 など）
type TypeName = string;   // "acme:heading" のように名前空間つき。"core:" は本体が予約、"tajushin:" は基本ブロックセット（4.7）が使う
type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

interface Node {
  id: NodeId;
  type: TypeName;
  version: number;                   // この Node が従う Definition の版
  props: { [key: string]: Json };    // 中身の意味は Definition と Renderer が決める
  slots?: { [slot: string]: Node[] };
  when?: Condition[];                // 表示条件（AND）。7 章
}
```

- Core は props の**意味**を知らない。`tag`・`class`・`align` などの描画の概念は Core に置かない。
  必要なら Definition が props として定義する。
- 子は名前付き Slot に分けて持つ。役割の違う子を 1 つの配列に混ぜない。
  既存コンポーネントの props（`title`・`children` など）にも、HTML の並び順にも対応付けられる。
- 値は JSON に限る。関数・Date・undefined は持たない。

### 3.2 Block と Part

Block か Part かは Node の型ではなく、**置かれた Slot の種類**で決まる。

| | Block Slot | Part Slot |
|---|---|---|
| 置けるもの | 指定したグループに属する型（例: `block` グループ全部） | 指定した型 |
| Editor の操作 | 追加・削除・移動・並べ替え・別の Slot への DnD | Definition が許す範囲での追加・削除・並べ替え。親の外へは出さない |
| 例 | ページ本文、LAYOUT の中身 | FAQ の項目、見出しのタイトル |

同じ Definition でも置かれた場所で Block にも Part にもなれる（例: 画像が単独の Block にも、カードの中の Part にもなる）。

Part Slot の子の数を props で決めたいとき（グリッドのマスなど）は、SlotSpec の `fill` に子の型・数・並べ方を書く。
`Registry.createNode` が既定の props に合う数の子を作り、`Session.planProps` が props の変更に合わせた
insert・remove・move を作る（適用はしない。消える子は利用者に確かめられるよう返す）。
子の数と props の食い違いは不変条件にはしない（取り込んだデータ・同時編集のマージで崩れうるため）。
Renderer は食い違っていても描けるようにする。

### 3.3 ID

- `NodeId` は Root を越えて一意にする。複製・貼り付けでは新しい ID を振り直し、
  複製した部分木の中を指す nodeRef（4.2）も付け替える。
- HTML の `id` 属性（ページ内リンクの着地点）は Node ID とは別物で、必要なら Definition の props とする。
- ページ内リンクは Node ID を指す（nodeRef）。HTML の id への変換は Resolve 時に行う。

## 4. Definition と Registry

### 4.1 Definition の形（API の叩き台）

```ts
const faq = defineType({
  type: "acme:faq",
  version: 2,
  groups: ["block"],                       // Block Slot の受け入れ判定に使う
  traits: [commonSettings],                // 共通設定の部品（4.3）
  props: {
    collapsible: t.boolean({ default: false }),
    jsonLd: t.enum(["auto", "none", "custom"], { default: "auto" }),
  },
  slots: {
    items: { kind: "parts", accept: ["acme:faq-item"], min: 1, max: 20 },
  },
  capabilities: [],                        // "raw-html" "script" など（10.4）
  migrate: {
    1: (node) => ({ ...node, props: { ...node.props, jsonLd: "auto" } }),   // v1 → v2
  },
  editor: { label: "FAQ", icon: "faq" },
  import: { match: (el, ctx) => null },    // Importer 用（12 章）。任意
});
```

- 宣言部分（props・slots・groups・capabilities・editor）はデータとして読める形にする。
  Editor はここから入力 UI を組み立て、Core は検証に使う。
- TS の Node 型は Definition から推論する。`core.d.ts` のような型は、手書きせず生成・推論で得る方向にする。
- 宣言で書けない検証は `validate(node) => Diagnostic[]` で足せる。

### 4.2 props の値の型

| 型 | 用途 |
|---|---|
| string / number / boolean / enum / list / object / json | 一般の値 |
| url / color / length など | 形式つきの文字列。検証は実行時 |
| richText(format) | リッチテキスト。Core にとっては 1 つの不透明な値。`format`（例: `"html-inline"`）で Part 編集 UI と Renderer が解釈する |
| nodeRef | 同じ Root の Node を指す（目次・ページ内リンク）。Core が索引を持ち、指す先が消えたら診断を出す |
| rootRef | 別の Root を指す（ページへのリンク）。URL への変換は Resolve 時に Catalog に問い合わせる |
| image | 画像を公開する URL の文字列。編集中に選んだ画像の扱いは 11.1 |

nodeRef と rootRef は**リンク**であり、描画の中身を取り込まない。中身を取り込む参照は `core:ref` Node（5.2）。

### 4.3 Trait

複数の Definition に共通する props や条件をまとめた部品。
`core.d.ts` の `CommonSettings`（elementId・addClasses・attrs・displayPeriod・device）は、
Core に組み込まず Trait として提供する。

### 4.4 Registry

- `type` で Definition を引く。同じ `type` の二重登録はエラー。
- まとめて登録するとき（constructor）、型どうしの参照を確かめる。`fill` の子の型が無ければエラー（子を作れないため）。
- **未知の型の Node は捨てない。** そのまま保持・保存し、Editor では「不明な型」として表示し、編集はさせない。
  Definition の配布が遅れた環境や、版の違うクライアントが混在しても、データが失われない。

### 4.5 Migration

- `migrate[n]` は v n → v n+1 の変換。Core が順に適用する。
- 純粋・決定的な関数とする。同じ入力からは常に同じ出力。ID は変えない。
- 適用するのは Root を開いたとき（Session）と Resolve の前。保存時に新しい版で書き戻す。
- 型を変える移行（1 つの型を 2 つに分けるなど）のために、別の型の Node を返すことも許す。

### 4.6 テンプレートのブロック

Definition に `template: "<テンプレートの名前>"` を付けた型。そのテンプレートでだけ表示するブロックで、本文の途中にも置ける。
`addable: true` が無ければテンプレート固有ブロック、あればテンプレートが提供するブロック（利用者が追加・削除できる。
Editor はそのテンプレートで開いたときだけパレットに出す。追加・削除の制限が無いほかは、表示の規則は同じ）。

テンプレート固有ブロック:

- 利用者は追加・削除できない。Session が、その型を含む部分木の insert・remove を拒否する（hard）。
  props の変更と move はできる。ページを作るときなどに、Session を通さずにサイトが置く。
- Resolve に `{ registry, template }` を渡すと、ほかのテンプレートのテンプレート固有ブロックを木から外す
  （表示条件の評価の一種。`template` を省くと、どれも外す）。Editor は `mountEditor` の `template` を渡す。
- Editor は表示していない Node を並べ替えで数えない。↑↓ の 1 回で見た目の位置が必ず 1 つ変わる。
- プレビューでは、覆い・枠の色・名札のアイコンで通常のブロックと見分けられるように描く。
  どれも Overlay の層（Shadow DOM）に重ねて描き、サイトの DOM には触らない。
- blocks の Slot を持てる。中のブロックは普通のブロックと同じく追加・削除・移動できる（insert・remove が拒否するのは、
  テンプレート固有ブロックを含む部分木だけ）。覆いは中のブロックの部分を外して掛ける。

### 4.7 基本ブロックセットと派生

本体は、そのまま使える Block の Definition と描き方の集まり（基本ブロックセット、`src/blocks/`）を用意する。
ページ（ルート）の型は含めない（ルートはサイトごとに違う）。

- 1 つの Block を 1 つのフォルダに置く: Definition（`definition.ts`。Core だけに依存）・HTML の描き方（`html.ts`）・
  CSS・公開ページの動き（`client.ts`）。入口は Definition（`tajushin/blocks`）・描き方（`tajushin/blocks/html`）・
  動き（`tajushin/blocks/client`）・CSS（`tajushin/blocks/blocks.css`）に分ける。管理画面とサーバは Definition だけを読み、
  描き方を保存したときの HMR が Definition の再読み込みにならない。
- セットは「Definition の配列・描き方の表・CSS・動き」の組で、専用の型は作らない。足し引きは配列と表で行う。
- 派生: `extendType(base, ext)` で Definition を作る（props・slots は足す・置き換えるだけで、消せない）。
  描き方は各 Block の `〜Component(def, regions)` に、派生の Definition と、上書きする**区画**（名前の付いた描き方の部分）を渡す。
  区画は元の描き方の HTML（`base`）を受け取り、包む・前後に足すことはできるが中は変えない
  （その場で編集する要素・子のマーカーを含むため）。値の検査には派生の Definition を使う。
  派生の Definition は派生元の型名（`baseType`）を持ち、入れ子の制限（`maxNesting`）は派生元と合わせて数える。
- 全 Block 共通の設定（余白）は Trait（4.3）に当たる。props は `marginProps()`、全 Block 共通の値はルートの props
  （`commonMarginProps()`。`inherit` で指す）。ルートの型がその props を持たなければ、型ごとの既定を使う。
- Editor のパレットは、ブロックセット（`BlockSet`: 名前・見出し・並べる順の Definition・`base`）ごとに見出しを付けたツリーにする。
  順は、どのセットにも無いブロック → `mountEditor` の `blockSets`（渡した順）→ テンプレートが提供するブロック →
  土台のセット（`base: true`。基本ブロックセット）。ブロックセットは並べるためのもので、Registry への登録とは別。
- Definition には描き方の都合を入れない。Vue・React などの Adapter（9.2）を作るときは、同じ Definition と CSS
  （マークアップとクラス名の約束）を使い、描き方だけをフレームワークごとに用意する。区画の名前は、フレームワークの
  名前付きスロットなどと揃える。

## 5. Composition Root

### 5.1 形

```ts
interface RootSnapshot {
  format: "tajushin/1";
  id: RootId;
  kind: "page" | "shared";
  revision: number;       // 保存ごとに増える。楽観ロックに使う
  node: Node;             // ルート Node。型は利用者の Definition（例: "acme:page"）
}
```

- ページ固有の情報（head に入れるもの、`</body>` 直前の script など）は、
  ルート Node の Definition の props / slots として利用者が定義する。Core はページの形を仮定しない。
- 端末差は Root の中で表す（7 章）。
- Root が知らないこと: URL・階層上の位置・公開状態。これらは Catalog と Storage の側にある。
  階層を再編成しても Root の ID と中身は変わらない。

### 5.2 Ownership と Reference

- **Ownership**: Root の中の Node はちょうど 1 つの親を持つ。Root の中は常に木。
- **Reference**: `core:ref` Node が別の Root（`shared`）を指す。

```ts
{ id: "n_…", type: "core:ref", version: 1, props: { target: "root_…" } }
```

- `core:ref` を Slot に置けるかは、参照先の Root のルート Node の型で判定する。
- 循環は Reference にしか生じないので、Reference をたどって検査する（挿入時と Resolve 時）。
  深さの上限も設ける。
- 同じ Shared を 1 ページに 2 回置くと、同じ Node ID が 2 回現れる。
  描画上はインスタンスキー（8 章）で区別する。

### 5.3 Scope と Catalog

- Catalog は Root を階層（Organization / Service / Page など）に配置する。階層の種類と深さは利用者が決める。
- Scope は「Root A から Shared B を参照できるか」の判定関数。
  初期の規則は `DESIGN_PLAN.md` のとおり「最上位の Shared 領域にあるものだけ参照できる」とし、関数で差し替えられるようにする。

## 6. 検証

検証を 2 段に分ける。

| 種類 | 内容 | 破ったとき |
|---|---|---|
| 不変条件（hard） | ID の一意性、Slot が存在する、受け入れる型である、木である、max を超えない、同じ型の入れ子が maxNesting を超えない、JSON である | その Operation を拒否する |
| 制約（soft） | min、必須の props、値の形式、リンク切れ、Definition 独自の validate | 診断（Diagnostic）として報告する。保存はできる。公開を止めるかは利用者が決める |

soft を拒否にしない理由は 3 つある。

1. 既存 HTML から取り込んだデータは、最初から完全ではない。
2. 編集の途中では、一時的に制約を満たさない状態が必要になる。
3. 将来の同時編集では、マージの結果として制約が崩れることがある。

```ts
interface Diagnostic {
  nodeId: NodeId; path?: string;   // props のキーや Slot 名
  severity: "error" | "warning";
  code: string; message: string;
}
```

## 7. 表示条件（端末・期間）

Root をページ単位にしたため、端末差は Node の表示条件で表す。

```ts
interface Condition { kind: string; [param: string]: Json }
// 例: { kind: "core:device", in: ["sp"] }
//     { kind: "core:period", start: "2026-12-01T00:00+09:00" }
```

- 条件の種類は Registry に登録する（評価関数つき）。端末と期間は本体が標準で提供する。
- 評価は Resolve で行う。描画の文脈に値があれば評価する。
  値がなければ（CDN にキャッシュする HTML で端末が決まらない、など）評価せず、
  条件を Resolved Tree に残して Renderer に任せる（CSS や属性で出し分ける）。
- 端末ごとに props の値だけを変える仕組み（props の上書き）は今は持たない。必要なら Node を 2 つ置く。

## 8. Operation

### 8.1 種類

```ts
type Op =
  | { op: "insert"; parent: NodeId; slot: string; after: NodeId | null; node: Node }
  | { op: "remove"; id: NodeId }
  | { op: "move";   id: NodeId; parent: NodeId; slot: string; after: NodeId | null }
  | { op: "setProps"; id: NodeId; set?: { [key: string]: Json }; unset?: string[] }
  | { op: "setWhen";  id: NodeId; when: Condition[] | null }
  | { op: "replace";  id: NodeId; node: Node };   // 型の変換など。ID は保つ

interface Transaction {
  ops: Op[];
  meta?: { label?: string; author?: string; at?: string };
}
```

- 対象は**常に Node ID で指す**。配列の添字やパスでは指さない。
- 位置は「この Node の後ろ」（`after`）で指す。`null` は先頭。
- props の変更はキー単位。props 全体を差し替えない。
- 祖先を子孫の中へ動かす move は拒否する（循環になる）。

### 8.2 適用

```ts
const session = core.open(snapshot);        // Migration を適用して開く
const r = session.apply(tx);
// 成功: { ok: true, inverse: Transaction, changed: NodeId[], diagnostics }
// 失敗: { ok: false, error }               // 全体を巻き戻す（Transaction は原子的）
session.snapshot();                          // 保存用の JSON
session.on("change", (e) => { /* e.changed で部分再描画 */ });
```

- Transaction は全部適用されるか、まったく適用されないかのどちらか。
- 適用時に逆の Transaction を作る。undo / redo は Session がこれを積んで実現する。
- Root を変える手段は Operation だけ。Editor も Importer もこれを通す。

## 9. Resolve と Renderer

### 9.1 Resolve

Root を Renderer に渡せる形にする。2 段に分ける。

| 段 | 処理 | 実行する場所 |
|---|---|---|
| build | Migration、`core:ref` の展開（Shared の読み込み・循環検査）、nodeRef / rootRef の解決 | JS（Core） |
| runtime | 表示条件の評価（値のあるものだけ） | JS（Core）。評価を Renderer に任せることもできる |

```ts
interface ResolvedNode {
  key: string;            // インスタンスキー。ref の Node ID の連なり + Node ID。ページ内で一意
  id: NodeId;
  origin: RootId;         // どの Root の Node か（Shared から来たものを区別する）
  type: TypeName;
  props: { [key: string]: Json };       // nodeRef・rootRef は解決済み（アンカー・URL）
  slots: { [slot: string]: ResolvedNode[] };
  when?: Condition[];     // 評価しなかった条件だけ残る
}
```

build 段だけを済ませた Resolved Tree は JSON なので、JS 以外の環境にも渡せる（9.4）。

### 9.2 Renderer の契約

```ts
interface Renderer {
  renderToString(tree: ResolvedNode, ctx: RenderContext): Promise<string>;   // SSR（必須）
  mount?(container: Element, tree: ResolvedNode, ctx: RenderContext): RenderHandle;  // クライアント描画
}
interface RenderHandle {
  update(tree: ResolvedNode, hint?: { changed: string[] }): Promise<void>;
  locate?(key: string): DomRange | null;    // マーカーを出せない場合の代わり（9.3）
  destroy(): void;
}
interface RenderContext { mode: "publish" | "edit"; device?: string; now?: string; [k: string]: unknown }
```

- Vue / React / Svelte の Adapter は「型名 → コンポーネント」の対応表と、props の受け渡しを提供する。
- 公開画面と Editor は同じ Renderer を使う。違いは `mode` だけ。

### 9.3 編集モードのマーカー

Overlay は「どの DOM 範囲がどの Node か」を知る必要がある。
`mode: "edit"` の Renderer は、各 Node の前後にコメントのマーカーを出す。

```html
<!--tj:KEY-->
  …Node の描画結果（ルート要素は複数でもよい）…
<!--/tj:KEY-->
```

- コメントは要素ではないので、`:first-child`・`nth-child`・`+` などのセレクタに影響しない。
  ラッパー要素なしで複数ルートを囲める。
- Preview Agent がマーカーを走査し、範囲内の要素の矩形を合わせて Overlay の領域を得る。
- マーカーを出せない Renderer は、代わりに `RenderHandle.locate(key)` を実装し、Node の最上位の DOM ノードを返す。
  Agent はマーカーがあればマーカー、なければ `locate` を使う。

#### 9.3.1 React Adapter

React はコメントを出せないため、`locate` で対応する。
**React 19.3 以上を対象とし、Fragment ref を使う。**

```tsx
// 編集モードの Adapter が各 Node を包む（<>…</> では ref を付けられない）
<Fragment key={node.key} ref={(f) => agent.register(node.key, f)}>
  <Component {...props} />
</Fragment>
```

Fragment ref は React 19.3.0（2026-09-09）で安定版に入った
（CHANGELOG の「Add Refs to `<Fragment />`」。react-dom 19.3.1 の配布物に `FragmentInstance` の実装があることも確認した）。
`FragmentInstance` で使うもの:

| 用途 | API | 挙動 |
|---|---|---|
| Overlay の矩形 | `getClientRects()` | Fragment の**最上位の DOM 子**の矩形の配列。コンポーネントは透過してたどり、DOM 要素の中には入らない。テキストノードも Range で含む |
| 再計算のきっかけ | `observeUsing(ResizeObserver)` | 最上位の DOM 子を観測する。子が増えれば自動で観測に加わる。テキストノードは観測できない |
| ヒットテスト | 子要素の `reactFragments` | 最上位の DOM 子が、自分を含む `FragmentInstance` の Set を持つ。クリックされた要素から祖先をたどり、Node を引ける |
| 選択時のスクロール | `scrollIntoView(alignToTop?)` | 先頭（または末尾）の子を表示する |

注意点:

- 走査は Portal の中にも入る。Portal に描かれた子の矩形は、Node のほかの矩形から離れた位置に出る。
- 非表示の `<Activity>` の中は対象外になる。
- 何も描かない Node（`null` を返す）は矩形を持たない。Editor のツリー表示でだけ選べる。
- 位置だけが変わった場合（上の兄弟が伸びたなど）は ResizeObserver では拾えない。
  Agent は描画の完了・スクロール・リサイズのたびに全体を再計算する。

19.3 より前の React への対応は、必要になった場合の代替として残す。

| 代替 | 方法 | DOM への影響 | 注意点 |
|---|---|---|---|
| Fiber の走査 | 境界コンポーネントの Fiber から子孫をたどり、最上位の DOM ノードを集める（React DevTools・its-fine と同じ手法） | なし | React の内部構造に依存する。版を固定して試験する |
| `<template>` の境界 | Node の前後に空の `<template>` を置く | **あり** | 要素なので `:first-child`・`nth-child`・`+`・`~`・`> * + *`・`:empty` や、子の数を数える Script が狂う。描画の一致を崩すので最後の手段 |

### 9.4 Remote HTML Renderer（PHP 等）

JS の Renderer の 1 実装として、Resolved Tree（JSON）をサーバの API に送り、HTML を受け取る。

- 編集モードでは、サーバもマーカーを出す。
- 公開時の描画は 2 通りある。
  1. 公開サーバが JS の Resolve を呼んでから API で描画する。
  2. 公開の操作のときに build 段の Resolved Tree を保存しておき、PHP 側はそれを描画するだけにする。
     この場合、Shared が更新されたら、それを参照するページの Resolved Tree を作り直す（参照の索引を使う）。
- 編集のたびにページ全体を描画し直すと遅いので、Node 単位で描画する API を任意で用意できるようにする。

## 10. Editor とプレビュー

### 10.1 配置

```
管理画面（admin のオリジン）
  Editor UI
  Session（Core）……… 編集中の状態の正本。undo / redo
  Storage クライアント
      │  postMessage（Resolved Tree・選択状態 ⇄ 操作の意図）
      ▼
プレビュー iframe（同じオリジンでも可。別オリジンを推奨。10.2）
  サイトの CSS / JS
  Renderer
  Preview Agent …… マーカー走査・Overlay・ヒットテスト・インライン編集
```

- 状態の正本は親（Editor）にある。iframe は描画と入力の受け付けだけを担う。
- Resolve は親で行い、Resolved Tree を iframe に送る（Shared の読み込みは親だけが行う）。
- Overlay・DnD のドロップ位置の計算・Part のインライン編集（Tiptap 等）は iframe 内で行い、
  結果は「操作の意図」として親に送る。親が Operation にして Session に適用する。

### 10.2 プレビューのオリジン

同じオリジン・別オリジンのどちらでも動くようにする。**別オリジンを推奨する。**

| | 同じオリジン | 別オリジン（推奨） |
|---|---|---|
| iframe の中身 | 管理画面と同じオリジンのページ、または `srcdoc` | プレビュー専用のオリジンのページ |
| 導入の手間 | 小さい。オリジンの用意が要らない | プレビュー用のオリジン（サブドメイン等）と、そこへのサイトの CSS / JS の配信が要る |
| 既存 Script | 動く | 動く |
| 安全性 | コンテンツ内の Script が親の DOM・Cookie・管理画面のセッションに触れられる。任意 HTML・Script を入れられる人は、管理画面の権限を奪える | 親とは決めたメッセージでしかやり取りできない。コンテンツ内の Script は管理画面から分離される |
| 向いている場面 | 開発時、コンテンツを編集する人が全員管理者と同等に信頼できる場合、`raw-html`・`script` の型を使わない場合 | 本番の運用一般 |

- どちらの場合も、親と iframe のやり取りは postMessage のプロトコル（10.3）だけで行う。
  同じオリジンでも親から iframe の DOM を直接触らない。こうすれば、オリジンの切り替えは設定の変更だけで済む。
- 同じオリジンで運用する場合、安全性の主な手段は capabilities による権限の制限（10.4）になる。
- `sandbox` で `allow-same-origin` を外す方法は採らない。オリジンが不透明になり、Cookie や localStorage を使う既存 Script が壊れやすい。

この方式では、`DESIGN_PLAN.md` の「HTML を JS から iframe へ流し込む」を、
「iframe 内の Agent が Resolved Tree を受け取って描画する」に置き換える。
同じオリジンの場合は、iframe の土台となるページを `srcdoc` で流し込んでもよい。

### 10.3 メッセージ（叩き台）

| 向き | メッセージ |
|---|---|
| 親 → iframe | `init`（プロトコル版・文脈）、`render`（Resolved Tree・変更キー）、`select`、`hover`、`setScale` |
| iframe → 親 | `ready`、`rendered`、`intent:select`、`intent:move`（ドロップ先）、`intent:setProps`（インライン編集の確定）、`error` |

実装では、選んだブロックを動かせるか（ブロック用のツールバーの ↑↓）と、ブロックを入れる場所（ブロックの間）を、
親が `render`・`select` で送る（`moves`・`insertion`）。プレビューは、ブロックを置ける Slot（`blockSlots`）の中の
ブロックの間を自分で求めて示し、クリックされたら `selectInsertion` で親に送る。↑↓ のボタン・Alt+↑↓ は `command`（`moveUp`・`moveDown`）で送る。

拡大縮小は、親が iframe に CSS の transform をかけて行う。
Agent の座標は iframe 内で完結する。親の UI（iframe の外のツールバー等）に出すときだけ scale で換算する。

### 10.4 capabilities と権限

Definition は自分が出しうる危険な出力を `capabilities` で宣言する（`raw-html`・`script` など）。

- Core はこれを強制しない。宣言を公開するだけ。
- 管理画面（利用者）は権限の判定を差し込める（例: `raw-html` の型は特定の役割だけが追加・編集できる）。
- 別オリジンのプレビューは、権限の設定を誤ったときの最後の防壁になる。
  同じオリジンで運用する場合はこの防壁がないので、権限の制限がそのまま安全性を決める。

### 10.5 Vite HMR

プレビュー iframe は Renderer のバンドルを Vite の開発サーバから読む。
HMR で Renderer が差し替わったら、Agent は手元の Resolved Tree で描画し直す。状態は親にあるので失われない。

## 11. Storage

```ts
interface StorageAdapter {
  load(id: RootId): Promise<RootSnapshot>;
  save(snapshot: RootSnapshot, baseRevision: number): Promise<{ ok: true; revision: number } | { ok: false; conflict: RootSnapshot }>;
  loadMany?(ids: RootId[]): Promise<RootSnapshot[]>;      // Shared の展開用
  findReferrers?(id: RootId): Promise<RootId[]>;          // Shared の更新時の作り直し用
}
```

- 保存形式は入れ子の JSON（`RootSnapshot`）。Core は開くときに ID の索引を作る。
- 楽観ロック: `baseRevision` が現在の版と違えば保存を拒否し、相手の版を返す。
- 下書き・公開版の区別は Storage と Catalog の側で持つ（15 章で詳細を決める）。

### 11.1 アセット（画像）

```ts
interface AssetDriver {
  baseUrl: string;                               // 公開する URL の頭
  naming?: "auto" | "manual" | "either";         // 公開パスの決め方。既定は "auto"
  put(url: string, data: Blob): Promise<void>;   // data を url で公開できるように置く
}
```

- `image` の props の値は公開する URL。Root の中にファイルの中身は入れない。
- 編集中に選んだファイルは Editor のメモリに置き、値には仮の URL（`blob:`）を入れる。
  Session と undo はふつうの文字列の変更として扱う。プレビューには描画のメッセージで中身も送り、
  Agent が自分の文書の URL に差し替える（別オリジンのプレビューは親の `blob:` を読めない）。
- 保存のときに、木の中で使っている仮の URL だけを公開する。公開する URL は Editor が `baseUrl` ＋ 公開パスで決め、
  AssetDriver に渡す。公開パスは `naming` で決め方を選ぶ。
  - `auto`: 中身の SHA-256 ＋ 拡張子。同じ URL は同じ中身を指すので、置き直しても害が無い。
  - `manual`: 編集する人がインスペクタで指定する。すでに別の中身がある URL が来うるので、上書きを許すかは Driver が決める。
  - `either`: 指定があればそれ、無ければ `auto`。
- 公開パスはファイルごとのメタデータとして Editor のメモリに持ち、Session（undo）には入れない。公開した後は変えない。
- 先にすべての公開する URL を決めて誤り・重なりを調べてから送る。すべて置けてから、仮の URL を置き換えた Snapshot を
  StorageAdapter に保存する。
  Session の中は仮の URL のままにし、公開済みの対応を覚えて、保存し直しで送り直さない。
- AssetDriver は Editor を開くときに決める（`mountEditor` の `assets`）。どこに置き、どう配信し、公開パスをどう決めるかは
  環境の側で決める。
- 使われなくなったアセットの削除は今は扱わない（参照を数える仕組みは Storage と Catalog の側に置く）。

## 12. Importer（既存 HTML からの移行）

- 既存 HTML（文字列か DOM）を Node の木に変換する。変換は Operation として Session に入れる。
- 各 Definition が `import.match(el, ctx)` を任意で提供する。Importer は優先度順に試す。
- どれにも当たらない部分の扱いは利用者が決める。
  - 任意 HTML の Definition（`raw-html` capability）を登録していれば、それに入れる。
  - 登録していなければ、診断として報告する。
- **往復の検査**: 取り込んだ木を同じ Renderer で描画し、元の HTML と正規化した DOM で比べ、差分を報告する。
  移行の品質を測る主な手段とする。
- 本体は任意 HTML の Definition を組み込まない。標準の Definition 集（任意）として別に提供する。

## 13. Editor の組み込み

- Editor はフレームワークに依存しない mount API（または Web Component）で提供する。
  既存の管理画面の任意の場所に置ける。
- 選択状態・開閉状態などの Editor の状態は Node ID で持つ。Core には入れない。
- Part 編集 UI（リッチテキストなど）は、props の型（`richText(format)` など）ごとにプラグインとして登録する。

## 14. 同時編集

### 14.1 段階

| 段階 | 内容 | 今回 |
|---|---|---|
| L1 | 非同期。同時に開けるが、保存時に楽観ロックで衝突を検出する | **実装する** |
| L2 | 構造のリアルタイム共同編集。Node の追加・移動・props の変更が他の人に即時に反映される。リッチテキストは Part 単位で後勝ち | 設計で道を残す |
| L3 | リッチテキストの中も文字単位で同時編集する | 対象外。必要になったら Part 編集側で足す |

### 14.2 L1 と L2 以降の差

| 観点 | L1（同時編集なし） | L2 / L3（同時編集あり） |
|---|---|---|
| データモデル | この文書のまま | L2 はこのまま。L3 はリッチテキストの値を CRDT 型（Yjs の XmlFragment 等）にする必要がある |
| Operation | ID で指し、その場で適用 | サーバが順序を決め、各クライアントが未確定の操作を最新の状態の上に載せ直す（rebase）。並び順に分数インデックスを導入する |
| 競合の扱い | 保存時に衝突ダイアログ | props はキー単位で後勝ち。同時の move による循環、削除された親への挿入などの解決規則が要る |
| 検証 | 適用時に判定 | マージの後に制約が崩れうる（max 超えなど）。正規化か診断で吸収する |
| undo | 自分の操作の履歴を逆にたどる | 他人の操作で無効になった undo を飛ばす・変換する処理が要る |
| 通信・サーバ | 不要（保存 API だけ） | WebSocket 等の中継サーバ、接続・再接続、在席表示（誰がどこを選択中か） |
| Storage | スナップショット + revision | 操作ログ + 定期的なスナップショット |
| Migration | 開くときに適用 | 同じ Root を開く全クライアントが同じ Definition の版である必要がある（版の不一致を検出して編集を止める） |
| 実装量の目安 | 小 | L2 は大（サーバ・マージ規則・試験）。L3 は Yjs + y-prosemirror に多くを任せられるが、リッチテキストの保存形式が変わる |

L2 は、中央サーバが順序を決め、props はキー単位で後勝ちにする方式（Figma が公開している方式に近い）で、CRDT ライブラリなしに実現できる見込み。
すべてを最初から Yjs の上に作る案もあるが、Core が Yjs に依存し、検証・Migration・undo が Yjs の都合に縛られる。今は採らない。

### 14.3 今から守る規則（L2 への道を残すため）

コストはほぼかからず、L1 の品質にも効くものだけを選んだ。

1. Node ID はクライアントで生成し、全体で一意にする（3.3）。
2. Operation は ID で対象を指し、位置は `after` で指す。添字では指さない（8.1）。
3. props の変更はキー単位にする（8.1）。後勝ちの単位になる。
4. Root を変える手段は Transaction だけにする（8.2）。
5. Migration は純粋・決定的にする（4.5）。
6. hard と soft の検証を分け、soft の違反を抱えた状態を許す（6 章）。
7. Root に revision を持たせ、保存は `baseRevision` つきで行う（11 章）。
8. 未知の型の Node を捨てない（4.4）。
9. Editor の状態は Node ID で持つ（13 章）。

## 15. 未決事項・検証課題

優先度の高い順。

1. **React Adapter の `locate`**（9.3.1）: Fragment ref で、複数ルート・入れ子・Portal・Suspense を含む Node の
   Overlay が正しく出るかを試作で確かめる。19.3 より前の React に対応するかを決める。
2. **別オリジンのプレビューの実地検証**: 既存サイトの Script・CSS・Cookie がプレビューのオリジンで動くか。
   また、オリジンをどう用意するか（サブドメイン、開発時の扱い）。同じオリジンでの運用（10.2）と同じ実装で動くか。
3. **Definition のスキーマ記法**: `t.*` の最終形と、TS の型推論。Standard Schema 等の既存仕様に合わせるか。
4. **Shared の参照の版**: 常に最新を参照するか、版を固定できるようにするか。下書き・公開版との関係。
5. **ページの中で Shared を編集する操作**: その場で編集するか（影響範囲の警告つき）、Shared の Root を開き直すか。
6. **キャッシュと実行時の条件**: 期間の条件と CDN のキャッシュの有効期限、端末の条件と CSS での出し分け。
7. **Remote HTML Renderer**: Node 単位の描画 API の形、返ってきた HTML に含まれる Script の再実行。
8. **Catalog と Scope の詳細**: 階層の表現、Shared の置き場所、権限との関係。
9. **Importer の往復検査**: DOM を正規化する規則（空白・属性の順・自己終了タグ）。
10. **ID の生成方式**: UUIDv7 か nanoid か。長さと衝突確率、ソートできるかどうか。
