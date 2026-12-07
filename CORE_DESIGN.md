# tajushin — 本体（Core）設計

`DESIGN_PLAN.md` の 3〜5 章（アーキテクチャ・Compositionモデル・コンテンツ階層）を、
実装できる粒度に具体化する文書。

## 0. 決定事項

| 項目 | 決定 |
|---|---|
| Renderer | JavaScript に限る。PHP 等で描画したい場合は「JSON を受けて HTML を返す API」を呼ぶ Renderer（Remote HTML Renderer）で対応する |
| 同時編集 | 今は実装しない。後から構造の共同編集（14 章の L2）を足せるよう、操作とデータの規則だけ先に守る |
| Composition Root の粒度 | ページ単位。端末差（PC / SP）は Root の中で表す |
| 既存 HTML からの移行 | 目的に含める。任意 HTML のような Definition も定義できる。使うかどうかは利用者が決める |
| プレビューのオリジン | 同じオリジンでも動く。別オリジンを推奨する（10.2） |
| React の対象版 | 19.3 以上。編集時の DOM 範囲の取得に Fragment ref を使う（9.3.1） |
| 表示条件（端末・期間） | props ではなく Node の `when` に持つ。Resolve で評価し、評価できないものは公開ページで評価する。編集画面では Resolve で評価せず、プレビューの文脈に出ないブロックを畳む（10.6.4）。秘匿には使わない（7 章） |
| プレビューの切り替え | 編集画面はプレビューを複数持てる（`previews`）。プレビューは端末ではなく、表示条件を評価する文脈（季節やイベントの期間の日時・端末など）を持つ。切り替えても Session は同じ。今のプレビューに出ないブロックは、隠さずに畳む（10.6） |
| 編集画面の置き方 | 画面全体を覆う（既定）か、管理画面の枠の中に置く（`placement: "inline"`）。見るだけのプレビューから同じ枠で開ける。見るだけの iframe は編集に切り替えず、Editor が自分の iframe を読み込み、描けたら入れ替える（13.3） |
| リッチテキストの形式 | 値の形（要素・属性・style）を形式ごとに宣言で書き、Renderer の許可リストとその場の編集の両方をそこから作る。見た目の装飾は名前（class）で持ち、見た目はサイト・ページの CSS で決める。Core にとっては不透明な値のまま（13.1） |
| 互換性 | 1.0 より前は minor を上げた版でだけ壊す。保存した内容は、壊す版でもずっと読める。書き出した HTML は、同じ系列（0.1.x）の中で後の版の CSS・client で表示できる。編集画面とプレビューは同じ版どうしでだけ動く。React・Svelte の Adapter は experimental。詳しくは `docs/guide/compatibility.md`、確かめるテストは `src/contract/` |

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
| プレビュー | 編集画面の中でページを描いて見せる iframe 1 つ。読み込むページ・幅・表示条件を評価する文脈を持つ（10.6） |

## 2. 全体構成

```
利用者が用意するもの
  Definitions ……… 型の定義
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
    // v1 → v2: 真偽値の schema を、選択肢の jsonLd にした（props の形が変わるので版を上げる。4.5）
    1: ({ props: { schema, ...props }, ...node }) => ({ ...node, props: { ...props, jsonLd: schema === false ? "none" : "auto" } }),
  },
  editor: { label: "FAQ", icon: "faq" },
  import: { match: (el, ctx) => null },    // Importer 用（12 章）。任意
});
```

- 宣言部分（props・slots・groups・capabilities・editor）はデータとして読める形にする。
  Editor はここから入力 UI を組み立て、Core は検証に使う。
- TS の Node 型は Definition から推論する。Node の型を Definition とは別に手書きせず、生成・推論で得る方向にする。
- 宣言で書けない検証は `validate(node) => Diagnostic[]` で足せる。

### 4.2 props の値の型

| 型 | 用途 |
|---|---|
| string / number / boolean / enum / list / object / json | 一般の値 |
| url / color / length など | 形式つきの文字列。検証は実行時 |
| richText(format) | リッチテキスト。Core にとっては 1 つの不透明な値。`format`（例: `"html-inline"`）で Part 編集 UI と Renderer が解釈する。形式の宣言は 13.1 |
| nodeRef | 同じ Root の Node を指す（目次・ページ内リンク）。Core が索引を持ち、指す先が消えたら診断を出す |
| rootRef | 別の Root を指す（ページへのリンク）。URL への変換は Resolve 時に Catalog に問い合わせる |
| image | 画像を公開する URL の文字列。編集中に選んだ画像の扱いは 11.1 |

nodeRef と rootRef は**リンク**であり、描画の中身を取り込まない。中身を取り込む参照は `core:ref` Node（5.2）。

### 4.3 Trait

複数の Definition に共通する props や条件をまとめた部品。
どのブロック・パーツにも付けられる設定のうち、elementId（ID）・addClasses（追加の class）・attrs（追加の属性）は、
Core に組み込まず Trait として提供する。
時限表示（displayPeriod）・端末別の表示（device）は props にせず、Node の表示条件（7 章）で表す。Core が評価するもので、Core は props の意味を知らないため。
props の displayPeriod から移すときは意味の違いに気を付ける。displayPeriod の end は含む（以下）が、`core:period` の end は含まない（より前）ので、
end を 1 単位（分）後にする。パーツ（parts の Slot の子）の device・displayPeriod は表示条件にできない（7.1）ので、
親のブロックの条件にするか、props として持ってパーツの描き方で出し分ける。

### 4.4 Registry

- `type` で Definition を引く。同じ `type` の二重登録はエラー。
- まとめて登録するとき（constructor）、型どうしの参照を確かめる。`fill` の子の型が無ければエラー（子を作れないため）。
- **未知の型の Node は捨てない。** そのまま保持・保存し、Editor では「不明な型」として表示し、編集はさせない。
  Definition の配布が遅れた環境や、版の違うクライアントが混在しても、データが失われない。

### 4.5 版と Migration

Definition の `version` は **Migration の版**。古いデータを、変えた後の Definition でそのまま同じ意味に読めない変更をしたときだけ上げ、
その変換を `migrate` に書く。古いデータをそのまま読める変更では上げない。

| | 変更 |
|---|---|
| 上げない（Migration は要らない） | 既定値のある props を足す。enum の選択肢を足す。値や Slot の数の範囲（min・max）を広げる。空でよい Slot を足す。描き方（HTML・CSS）や `editor` のヒントだけを変える |
| 上げる（Migration を書く） | props の名前や形を変える。props を消す。enum の選択肢を減らす。値や Slot の数の範囲を狭める。空では困る Slot（min が 1 以上、`fill` で子を作る）を足す。既定値を変える |

- 基準は、古いデータを**読み込めるか**ではなく、**意味（描いた結果）が変わらないか**。
  足す props の既定値は、その props が無かったころの描き方と同じにする（例: 後から足したボタンの配置 `align` の既定値は「指定なし」（`auto`。
  周りの文字寄せに従う）で、それまでの見た目と同じ。`left` を既定にして左寄せの CSS を付けると、周りが中央寄せのページで古いボタンが左に寄る）。
- 既定値を変えるのは、上げる変更。`createNode` は既定値を props に書き込むので、作った後の Node は変わらないが、
  その props を足す前に作った Node（キーが無い）は描いた結果が変わる。値が無くてよい数値の props（`optional`。既定値を書き込まない）は、
  値の無いすべての Node が変わる。
- 版を 2 つの数（互換のある変更の minor と、Migration が要る major）には分けない。互換のある変更では Core がすることが無く、
  Node に記録しても読む側がいない。保存時に新しい版で書き戻すので、Node の版はその Node が持つ props も表さない
  （足した props があるかは、キーを見ればわかる）。
- 上げない変更をした後のデータを、変える前の Definition のクライアントが開いても、データは失われない。
  知らない props はそのまま残り（Session は props の変更で指定したキーにしか触らない）、基本ブロックの描き方は、選択肢や数値の合わない値を既定値として描く（`validValue`）。
- **データの版が Definition の版より新しい Node**（新しいクライアントが保存したデータを、古いクライアントが開いた）は、
  未知の型（4.4）と同じく、そのまま保持・保存し、編集はさせない。Migration は逆向きには戻せないため。

Migration の関数:

- `migrate[n]` は v n → v n+1 の変換。Core が順に適用する。
- 純粋・決定的な関数とする。同じ入力からは常に同じ出力。ID は変えない。
- 適用するのは Root を開いたとき（Session）と Resolve の前。保存時に新しい版で書き戻す。
- 型を変える移行（1 つの型を 2 つに分けるなど）のために、別の型の Node を返すことも許す。

### 4.6 テンプレートのブロック

Definition に `template: "<テンプレートの名前>"` を付けた型。そのテンプレートでだけ表示するブロックで、本文の途中にも置ける。
名前の配列も書け、そのどれかのテンプレートで表示する（同じ形のブロックをいくつものテンプレートで使うとき、型を分けずに済む）。
`addable: true` が無ければテンプレート固有ブロック、あればテンプレートが提供するブロック（利用者が追加・削除できる。
Editor はそのテンプレートで開いたときだけパレットに出す。追加・削除の制限が無いほかは、表示の規則は同じ）。

テンプレート固有ブロック:

- 利用者は追加・削除できない。Session が、その型を含む部分木の insert・remove を拒否する（hard）。
  props の変更と move はできる。Definition に `movable: false` を付けた型は、move も拒否する（それを含む部分木も。hard）。
  テンプレートの骨格の並び（パンくず → 見出し → …）を保つため。ほかのブロックがその前後へ移るのはできる。
  Editor はそのブロックに ↑↓ を出さない。表示条件は付けられない（期間などで隠すと、削除できないはずのものを消せてしまうため。7.1）。
  ただし、型で決まる表示条件（Definition の `when`）は書ける（10.6.5。片方の端末にしか無い固有ブロックなど）。
  ページを作るときなどに、Session を通さずにサイトが置く。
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
| 不変条件（hard） | ID の一意性、Slot が存在する、受け入れる型である、木である、max を超えない、同じ型の入れ子が maxNesting を超えない、JSON である、表示条件の値（登録された種類）と置き場所（7.1） | その Operation を拒否する |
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

Root をページ単位にしたため、端末差は Node の表示条件で表す。期間（時限表示）も同じ仕組みで表す。

### 7.1 形と置き場所

```ts
interface Node { …; when?: Condition[] }          // すべて満たすときだけ描く（AND）
interface Condition { kind: string; [param: string]: Json }
// 例: { kind: "core:device", in: ["sp"] }
//     { kind: "core:period", start: "2026-12-01T00:00+09:00", end: "2027-01-01T00:00+09:00" }
```

- **props ではなく `when` に持つ。** Core が評価するものなので、Core が意味を知らない props（3.1）には入れない。
  変更は `setWhen`（8.1）で、条件の配列をまとめて差し替える。同時編集（14 章）では `when` 全体が後勝ちの単位になる。
- **付けられるのは blocks の Slot に置いた Node だけ**（hard）。ルートは外せないので付けない。
  parts の Slot の子（グリッドのマスなど）は親の Definition が数と位置を決めるもので、隠すと親の形が崩れるので付けない。
  テンプレート固有ブロック（4.6）も、利用者が削除できないものなので付けない（外すことはできる）。テンプレートで決まる条件は、
  型の Definition に書く（10.6.5）。
- 条件の種類は Registry に登録する（`registerConditions`）。種類は `check`（値の検査。Session が使う hard の検査）・
  `evaluate`（文脈で満たすか。値が無ければ決めない）・`changesAt`（評価が変わりうる時刻。7.4）を持つ。
  端末と期間は本体が標準で登録している。
  - `core:device` … `in` に挙げた端末のときだけ描く。端末の名前と見分け方はサイトが決める（`"pc"`・`"sp"` など）。
  - `core:period` … `start` 以後・`end` より前だけ描く（どちらかは省ける）。日時は時差つきの ISO 8601 に限る。
    時差が無いと、評価する場所（サーバ・閲覧するブラウザ）の時刻帯で意味が変わるため。
- 登録されていない種類の条件は、形（`kind` が文字列）だけを見てそのまま持つ（4.4 の未知の型と同じく、データを捨てない）。
  評価はしない。値の不正な条件（保存したデータが崩れていたなど）は、満たさないものとして扱う。`when` が配列でないときは、
  その値を 1 つの条件として読む。
- 文脈の `now` も時差つきの日時に限る。形が違えば Resolve と `applyConditions` が例外を投げる
  （黙って「値が無い」として扱うと、期間の条件のあるブロックがすべて残り、気付きにくいため）。

### 7.2 評価する場所

評価は Resolve で行う（9.1 の runtime 段）。`ResolveOptions.context`（端末 `device`・今の日時 `now` など）に値のある
条件だけを評価し、満たさない Node を木から外す。値の無い条件は評価せず、`ResolvedNode.when` に残して Renderer に任せる。

| 描く場所 | Resolve に渡す文脈 | 残った条件 |
|---|---|---|
| 編集画面（Editor） | 渡さない | すべて残る。Renderer は条件にかかわらず描く（7.3） |
| ブラウザで描く公開ページ | 端末・今の日時 | 残らない |
| リクエストごとにサーバで描く（SSR） | 今の日時。端末は分かれば | 端末の条件が残りうる |
| キャッシュする HTML・保存するときに描く HTML | 渡さない（描く時刻は閲覧の時刻ではない） | すべて残る |

- HTML の Renderer（`createHtmlRenderer`）は、公開モードで条件の残った Node を `<template data-tajushin-when="条件の JSON">` に入れて描く。
  公開ページで `tajushin/client` の `applyConditions` が評価し、満たせば `<template>` を中身に置き換え、満たさなければ消す。
  入れ子の条件も続けて評価する。どのブロックを出すかは、同じ文脈で Resolve が評価したときと同じになる（`<template>` は残らない）。
  ただし DOM まで同じとは限らない。子の数で描き分ける部品（中身が無ければ入れ物を描かない、など）は、`<template>` のある
  状態で描かれるので、子がすべて消えると空の入れ物が残る。同じにしたいなら、文脈を渡して Resolve で評価する。
  - 中身は JS が評価するまで表示されない。JS が動かなければ出ない（出すべきでないものを先に見せない側に倒す）。
  - 評価できない条件（文脈に値が無い・種類が無い）のブロックも、公開ページでは出さない。
  - 要素で囲むのは、評価するまでの間だけ。9.3.1 の表のとおり、要素の境界はセレクタや子の数を狂わせるので、評価した後に残さない。
- 評価の関数は、Resolve と公開ページで同じもの（`src/core/condition.ts`）を使う。配布物では公開ページの
  `tajushin-client.min.js` に入り、runtime（`tajushin.min.js`）がそれを読む。公開ページは client だけを読めばよい。
- 端末は公開ページを開いたときに 1 度だけ決まる。幅を変えて端末が変わっても、HTML を描き直さない限り変わらない
  （ブラウザで描くなら描き直す。`<template>` は評価した後に残らないので、`applyConditions` の呼び直しでは戻せない）。

### 7.3 編集画面

- **Editor は文脈を渡さず、条件にかかわらずすべてのブロックを描く。** 隠すと、選ぶことも直すこともできなくなる。
  編集モードの Renderer も条件で隠さない（`<template>` に入れない）。
  プレビューが文脈を持つときは、Resolve では評価しないまま、そのプレビューに出ないブロックを畳んで描く（10.6.4）。
- 並べ替え（↑↓）では、条件のあるブロックも数える。テンプレートで外すブロック（4.6）とは違う。
  そちらはそのテンプレートのページに無いので数えないが、条件のあるブロックは公開ページに出ることがある。
- プレビューは、条件のあるブロックに印を付ける（Overlay の層。サイトの DOM には触らない）。
- インスペクタで端末と期間を変える。端末の名前と表示名は `mountEditor` の `devices` でサイトが決める（既定は pc・sp）。
  期間は編集する人のブラウザの時刻帯で入力し、時差つきで保存する。サイト独自の種類の条件は、インスペクタでは変えずに残す。

### 7.4 秘匿ではない

- `<template>` に入れても、CSS で隠しても、内容は公開ページの HTML に残る。**表示条件は見た目の出し分けで、秘匿ではない。**
  公開前に見せてはいけないもの（解禁前の告知・価格など）は、リクエストごとにサーバで期間を評価して描くか、
  境目の時刻に描き直す（その時刻まで HTML に入れない）。
- 描き直す時刻・キャッシュの有効期限は `nextConditionChange(root, { registry, after })` で求める（期間の始まり・終わりのうち、
  after より後で最も早いもの）。描き直しの予約（スケジューラ）は持たない。CMS か利用者が受け持つ。
- ページ単位の公開状態・予約公開は Catalog（CMS）の側。tajushin が持つのは、ページの中のブロック単位の表示条件だけ。

### 7.5 持たないもの

- 端末ごとに props の値だけを変える仕組み（props の上書き）。必要なら Node を 2 つ置く。
- 端末の出し分けを CSS（メディアクエリ）だけで行う方式。条件ごとに class を付けるには Node を要素で囲む必要があり
  （コメントのマーカーには CSS を当てられない）、ラッパー要素を必須にしない方針（9.3）とぶつかる。
  JS を使わずに出し分けたいときは、サイトの Block が props として持ち、自分の要素に class を付ける。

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
- undo / redo と、失敗した Transaction の巻き戻しは、過去の状態に戻す操作なので、値（props・表示条件）の検査を省く。
  保存したデータは開くときに検査しないので、検査すると、値の崩れた Node を消した後に戻せなくなる。
- Root を変える手段は Operation だけ。Editor も Importer もこれを通す。

## 9. Resolve と Renderer

### 9.1 Resolve

Root を Renderer に渡せる形にする。2 段に分ける。

| 段 | 処理 | 実行する場所 |
|---|---|---|
| build | Migration、`core:ref` の展開（Shared の読み込み・循環検査）、nodeRef / rootRef の解決 | JS（Core） |
| runtime | 表示条件の評価（`ResolveOptions.context` に値のあるものだけ。7.2） | JS（Core）。評価しなかった条件は Renderer に任せる |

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
  mount?(container: HTMLElement): RenderHandle;   // クライアント描画（フレームワークの Adapter）
}
interface RenderHandle {
  prepare(tree: ResolvedNode, ctx: RenderContext): Promise<() => void | Promise<void>>;  // 準備（非同期）→ 返した関数で DOM に反映
  framework(type: TypeName): boolean;   // HTML の描き方を使わずにフレームワークで描く型か
  locate?(): ReadonlyMap<string, NodeLocation>;   // マーカーを出せない Renderer（React）が、Node ごとの描いた位置を知らせる（9.3）
  destroy(): void;
}
interface NodeLocation {
  contains(node: Node): boolean;   // ヒットテスト
  rects(): readonly DOMRect[];     // 枠
  elements(): readonly Element[];  // 並べ替えのアニメーションで動かす最上位の要素
}
interface RenderContext {
  mode: "publish" | "edit";
  view?: { get(key: string, initial?: string): string | undefined };  // 編集中だけの見え方（親のキー → 最後に中を選んだ子のキー）。Preview Agent が持つ
  inert?: (content: DocumentFragment) => void;   // 編集時に Agent が入れる無害化。Adapter が HTML を解析した直後に通す（10.4）
}
```

表示条件を評価する文脈（端末・今の日時）は、Renderer ではなく Resolve に渡す（7.2）。
Renderer が受け取るのは、評価しなかった条件（`ResolvedNode.when`）だけ。
描き方がマークアップを変えるために文脈を見られるよう、`RenderContext` に文脈を足す（出し分けには使わない。10.6.3）。

- Vue / React / Svelte の Adapter は「型名 → コンポーネント」の対応表と、props の受け渡しを提供する。
- 公開画面と Editor は同じ Renderer を使う。違いは `mode` と、編集モードの `view` だけ。
- `view` は、保存する内容ではないが、編集画面で描き直しても保ちたい見え方（タブのどれを開いているかなど）。
  Agent が、選ばれた Node の祖先をたどって、親ごとに最後に中を選んだ子を入れる。子を 1 つだけ見せる描き方は、
  それで見せる子を決める（閉じたタブの中を選べば、そのタブが開く）。親（Editor）には送らず、保存もしない。
- HTML の Adapter は、描き方に親の Node（`parent`）と、Slot の中の位置（`index`）も渡す。
  子が親の props や位置で描き分ける（タブのパネル）ため。
- `mount` のある Renderer では、Preview Agent は文字列ではなく `mount` で描く（部品の DOM と状態を保ったまま描き直せる）。
  準備と反映を分けるのは、Agent が反映の直前に位置を測り（並べ替えのアニメーション）、準備の間に次の描画が始まれば反映しないため。
  部品が自分で描き直したとき（非同期のデータなど）は、Agent が DOM の変化を見てマーカーを集め直す。

#### 9.2.1 フレームワークの Adapter に共通の部分

React・Svelte の Adapter でも使う部分は、フレームワークに依らない形で `tajushin/renderer` などに置く。

| 部分 | 中身 |
|---|---|
| props の受け渡し | `componentProps`。Definition で検査して既定で埋め、リッチテキストは許可リストに、URL・画像は `safeUrl`・`safeImageUrl` に通す |
| 属性の補助 | `editablePropAttrs`・`nodeFrameAttrs`（表の形）、`blockAttributes`（余白。`tajushin/blocks/html`）、`markerText`（マーカーのコメントの中身） |
| 描く前の材料 | `prepareFrameworkTree`。木を歩いて、フレームワークで描く型の props を検査し、HTML の描き方の部分を描き、公開モードでは評価しなかった表示条件のブロックを除く |
| 基本ブロックとの混在 | `HtmlRenderer.renderPart`。フレームワークで描く子孫の位置に穴（コメント。描くたびに変わる印付き）を開けて HTML を描く。クライアントでは `parseHtmlPart` で解析して `inert` を通し、フレームワークの要素に組み直して穴に部品を描く。SSR では穴で区切った文字列の間に部品を描く |
| 属性を合わせる | `attributesOf`・`syncAttributes`。解析した要素の属性を控え、名前を直さずに付ける。前に付けた属性と比べて付け外すので、描いた後で動き（開閉・タブ）が変えた属性は、描いたものが変わらない限り描き直しで戻さない（React の ref と Svelte の attachment が使う） |
| 型 | `PropsOf<Definition>`（`tajushin/core`）、部品が読む Node の情報 `FrameworkNodeInfo` |
| `mount` の寿命 | `createRenderHandle`。最初の反映で container を置き換えて mount し、以降は update する。片付けた後の反映は何もしない |
| props の名前 | `slots`・`key`・`ref`・`class`・`style` と、Vue が自分で扱う `ref_for`・`ref_key`・`onVnode` で始まる名前は使えない（`defineType` が弾く。Adapter が部品に渡すときにほかの意味で使う） |

フレームワークごとに違うのは、マーカーの出し方（Vue はコメントの VNode。React は Fragment ref と `locate`。9.3.1）と、
解析した HTML を組み直す先（Vue は VNode で、属性は `^` を付けて属性のまま。React は要素で、属性は ref で `setAttribute`。
Svelte は Adapter の部品が `<svelte:element>` に組み直し、属性は attachment で `setAttribute`。9.3.2）。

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
- マーカーを出せない Renderer は、代わりに `RenderHandle.locate()` を実装し、Node ごとの描いた位置（`NodeLocation`）を返す。
  Agent は、`locate` があればそれを、無ければマーカーを使う。Agent の枠・ヒットテスト・ブロックの間・並べ替えは、
  どちらから作っても同じ「Node の範囲」だけを見る。入れ子の深さは木から求める（外側と内側の Node が同じ要素を持ちうるため）。
- Vue の Adapter は、コメントの VNode でマーカーを出す（クライアントでも SSR でもコメントになり、並べ替えでは部品と一緒に動く）。
  Svelte の Adapter は、`{@html}` でマーカーのコメントを出す（9.3.2）。

#### 9.3.1 React Adapter

React はコメントを出せないため、`locate` で対応する（`tajushin/react`）。
**React 19.3 以上を対象とし、Fragment ref を使う。**

```tsx
// 編集モードの Adapter が各 Node を包む（<>…</> では ref を付けられない）。ref で Fragment を Node のキーで覚える
<Fragment ref={(f) => fragments.set(node.key, f)}>
  <Component {...props} slots={slots} />
</Fragment>
```

実装では、`locate()` が呼ばれたら container の中の要素の `reactFragments` を 1 回たどり、Fragment ごとの最上位の要素を集める。
枠は `getClientRects()`、ヒットテストは最上位の要素が含むか（要素の無い、文字だけの Node は Fragment の `compareDocumentPosition`）で決める。
基本ブロック（HTML の描き方の部分）は、解析して React の要素に組み直すときに、マーカーの対を Fragment ref に置き換える。
SSR はコメントも生の HTML も出せないので、その位置に番号だけを持つ仮の要素（`tj-raw`）を描き、描いた後に、番号で控えておいたマーカーのコメントと HTML の部分へ置き換える。

試作で、複数の要素を返す部品・入れ子（入れ物の部品がスロットの中身だけを返すとき、外側と内側の Fragment が同じ要素を持つ）・
`null`・文字だけ・Portal・並べ替え（Fragment の要素は作り直さずに移る）で、範囲が取れることを確かめた。Suspense は確かめていない。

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

#### 9.3.2 Svelte Adapter

Svelte 5 の部品で描く（`tajushin/svelte`）。マーカーは Vue と同じくコメントで出す。

- 木は Adapter の部品（`Node.svelte`）が Node ごとに描く。編集モードでは、Svelte の部品で描く Node の前後に、
  `{@html}` でマーカーのコメントを出す（クライアントでも SSR でもコメントになる）。
- 部品の Slot は、Slot の名前を引数に取る snippet 1 つ（`slots`）で渡す（`{@render slots("cards")}`）。
  Slot ごとに引数の無い snippet を作る公開の API が無く、`createRawSnippet` は要素 1 つしか描けない（包む要素が入る）ため。
- HTML の部分は、クライアントでは Adapter の部品（`Html.svelte`）が `<svelte:element>` に組み直す（名前空間は `xmlns` で渡す）。
  属性は attachment で `setAttribute` する（React と同じく、名前を直さずにそのまま付けるため）。
  SSR では、穴で区切った文字列を `{@html}` で入れ、間に部品を描く。
- Svelte は部品を、サーバ用とブラウザ用で別々にコンパイルする。`renderToString` はサーバでだけ、`mount` と `Content` はブラウザでだけ動く。
  Preview Agent は、危ない出力（`raw-html`・`script`）の型をフレームワークで描くなら文字列で描く（9.2）が、ブラウザ用の部品は
  文字列に描けない。そのため、その型を Svelte の部品に割り当てると `createSvelteRenderer` が例外を投げる（HTML の描き方で描く）。
- `renderToString` は body だけを返す。部品が `<svelte:head>` に入れたものは、Renderer の契約（HTML を 1 つ返す）では返せないので、
  出力に入らない（一度だけ知らせる）。
- 公開ページの `Content` は、Renderer ごとに部品を作れない（部品に props を束ねる公開の API が無い）ので、
  `<Content {renderer} {tree} />` と Renderer を渡す。
- Svelte の `{#each}`・`{#if}`・`<svelte:element>` は、DOM に目印の空のコメントを入れる（HTML の部分の要素 1 つにつき数個）。
  コメントなので、セレクタと `:empty` には影響しない。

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
| 親 → iframe | `init`（プロトコル版・文脈）、`render`（Resolved Tree・変更キー）、`select`、`hover`、`view`（倍率と見えている範囲。10.7） |
| iframe → 親 | `ready`、`rendered`、`intent:select`、`intent:move`（ドロップ先）、`intent:setProps`（インライン編集の確定）、`error` |

実装では、選んだブロックを動かせるか（ブロック用のツールバーの ↑↓）と、ブロックを入れる場所（ブロックの間）を、
親が `render`・`select` で送る（`moves`・`insertion`）。プレビューは、ブロックを置ける Slot（`blockSlots`）の中の
ブロックの間を自分で求めて示し、クリックされたら `selectInsertion` で親に送る。↑↓ のボタン・Alt+↑↓ は `command`（`moveUp`・`moveDown`）で送る。

メッセージの `protocol`（`tajushin-preview/<版>`）には tajushin の版を入れ、親と iframe は同じ版どうしでだけやり取りする。
メッセージの中身は版ごとに変えてよく、古い版の形を受け付ける手間をかけない。親は、頭（`tajushin-preview/`）が同じで版の違う
メッセージが来たら、ツールバーに知らせを出し、iframe には描画を送らない（`docs/guide/compatibility.md`）。

拡大縮小は、親が iframe に CSS の transform をかけて行う（10.7）。
Agent の座標は iframe 内で完結する。親の UI（iframe の外のツールバー等）に出すときだけ scale で換算する。

### 10.4 capabilities と権限

Definition は自分が出しうる危険な出力を `capabilities` で宣言する（`raw-html`・`script` など）。

- Core はこれを強制しない。宣言を公開するだけ。
- 管理画面（利用者）は権限の判定を差し込める（例: `raw-html` の型は特定の役割だけが追加・編集できる）。
  `mountEditor` の `allowedCapabilities` に無いものを宣言した型は、パレットに出さず、インスペクタ・その場の編集で変えさせない。
  移動と削除はできる（削除は危ないものを減らす向きなので）。画面で隠すだけなので、保存の API でも同じ権限を検査する。
- リッチテキストの装飾・属性ごとの権限（計測の `onclick` など）は、形式の宣言に書く（13.1.6）。
- プレビューは、描いた HTML を `<template>` で解析し、無害化してから文書に入れる。描いた木に `raw-html`・`script` の型があれば、
  ページ全体から `on*` 属性・`srcdoc`・`javascript:` の URL・`script`・`base`・`meta`・SVG のアニメーションを外し、
  その型のブロックの中の埋め込み（`iframe`・`object`・`embed` など）を目印に置き換える。
  - ページ全体から外すのは、解析でブロックの範囲の外へ動く要素があるため（表の中に置いた要素は、表の前へ出される）。
    範囲（コメントのマーカー）だけを頼りにすると、そこからすり抜ける。
  - 解析はブラウザ自身が行うので、文字列で解析する無害化と違い、解析のずれによるすり抜けが無い。
  - その型が無いページでは、スクリプトを外すだけにする（`innerHTML` で入れていたときと同じく、動かさない）。
    サイトの描き方の `on*` 属性（画像の読み込みに失敗したときの差し替えなど）はそのまま残る。
  - クライアントで描く Renderer（`mount`。9.2）では、Adapter が HTML の描き方の部分を解析した直後、フレームワークの要素に
    する前に、同じ無害化（`RenderContext.inert`）を通す。フレームワークが DOM の操作で作った `script` は動くので、いつも外す。
    その型をフレームワークの部品で描くなら（入れる前に無害化できない）、Agent は文字列で描く。
- Preview Agent の `csp` で、プレビューの文書に CSP の meta を入れられる。無害化から漏れたものへの備えで、
  URL で読み込むプレビューのページは管理画面の CSP を引き継がないため。後から入れた meta の CSP も、それ以降に効く。
- 別オリジンのプレビューは、権限の設定を誤ったときの最後の防壁になる。
  同じオリジンで運用する場合はこの防壁がないので、権限の制限がそのまま安全性を決める。

### 10.5 Vite HMR

プレビュー iframe は Renderer のバンドルを Vite の開発サーバから読む。
HMR で Renderer が差し替わったら、Agent は手元の Resolved Tree で描画し直す。状態は親にあるので失われない。

### 10.6 プレビューの切り替え（previews）

今の編集画面は、プレビューを 1 つ（`mountEditor` の `preview`）しか持てない。1 つの Root を、別のページや別の文脈で描いて
見比べたい場面がある。

- 期間限定（季節やイベント時）: 年末年始の営業のお知らせ・夏のセール・周年のイベントなど、期間を決めて出すブロックを
  前もって入れておき、その期間の日時での見え方を確かめる。
- 端末: PC と SP で入れ物と CSS が違うサイトは、幅を変えるだけでは足りず、端末ごとに別のページ（URL）で描く。
- サイト独自の条件: 会員に見える見え方を確かめる。

そこで、プレビューを複数持てるようにし、ツールバーで切り替える。期間にも端末にも使えるよう、プレビューには端末ではなく、
表示条件を評価する文脈（7.2 の `ConditionContext`）を持たせる。

#### 10.6.1 形

```ts
interface MountEditorOptions {
  // …
  preview?: PreviewSource;              // 1 つだけのとき（今のまま）
  previews?: readonly PreviewOption[];  // preview か previews の、どちらか一方を渡す（型でも、両方・どちらも無しを断る）
}

type PreviewOption = PreviewSource & {
  name: string;                // プレビューの名前。編集画面の中で一意
  label: string;               // ツールバーに出す名前
  width?: number;              // iframe の幅（CSS の px）。省くと枠の幅いっぱい
  context?: ConditionContext;  // 表示条件を評価する文脈。省くと評価しない（今の編集画面と同じ）
};
```

```ts
await mountEditor({
  // …
  previews: [
    { name: "today", label: "今日", url: "/preview?page=…", context: { now: new Date().toISOString() } },
    { name: "year-end", label: "年末年始（12/28）", url: "/preview?page=…", context: { now: "2026-12-28T00:00+09:00" } },
    { name: "summer-sale", label: "夏のセール（8/1）", url: "/preview?page=…", context: { now: "2027-08-01T00:00+09:00" } },
  ],
});
```

端末ごとにページの違うサイトでは、文脈に端末を入れる。期間と組み合わせてもよい。

```ts
await mountEditor({
  // …
  devices: [{ value: "pc", label: "PC" }, { value: "sp", label: "スマートフォン" }],
  previews: [
    { name: "pc", label: "PC", url: "/preview?device=pc&page=…", context: { device: "pc" } },
    { name: "sp", label: "SP", url: "/preview?device=sp&page=…", width: 375, context: { device: "sp" } },
    {
      name: "sp-year-end", label: "SP（年末年始）", url: "/preview?device=sp&page=…", width: 375,
      context: { device: "sp", now: "2026-12-28T00:00+09:00" },
    },
  ],
});
```

- 先頭のプレビューを初めに見せる。
- `preview` は、`previews` に名前と文脈の無い要素を 1 つ渡したのと同じ。両方を渡すか、どちらも渡さないと、`mountEditor` が例外を投げる。
  `previews` を足しても `preview` は今のまま使えるので、互換性を壊さない。
- 文脈は JSON の値に限る（描画のメッセージでプレビューに送るため）。`now` は Resolve と同じく検査し（7.1）、形が違えば
  `mountEditor` が例外を投げる。
- `devices`（インスペクタで選べる端末）とは別のもの。`devices` を `[]` にしても、プレビューは切り替えられる。
  `devices` が空でなく、文脈の `device` がそこに無ければ、コンソールに知らせる（名前の書き違いに気付けるように）。
- 切り替えの UI（プレビューの `label` を並べたボタン）は、プレビューが 2 つ以上あるときだけツールバーに出す。
- `template` は、すべてのプレビューで共通（10.6.8）。
- プレビューごとに、`<body>` に足す class（`bodyClass`）と、中身を描く場所（Agent の container。テンプレートでは
  `data-tajushin-root` の要素）に足す class（`rootClass`）を書ける。どちらか片方だけでもよい。同じ HTML を端末ごとの class で
  読み込めば、サイトの CSS は `.sp …` のように class で書き分けられ、プレビューごとに `stylesheets` を変えなくて済む。

  ```ts
  previews: [
    { name: "pc", label: "PC", html: tpl, stylesheets: ["/css/site.css"], bodyClass: "pc", rootClass: "pc", context: { device: "pc" } },
    { name: "sp", label: "SP", html: tpl, stylesheets: ["/css/site.css"], bodyClass: "sp", rootClass: "sp", context: { device: "sp" } },
  ],
  ```

  | | `bodyClass` | `rootClass` |
  |---|---|---|
  | 足す先 | `<body>` | 中身を描く場所（container） |
  | 足す者・時 | 編集画面が、srcdoc の文書を作るとき | Agent が、初めの描画のメッセージを受けたとき（中身を描く前） |
  | 読み込む形 | テンプレートの HTML（`PreviewHtml`）だけ | テンプレートの HTML・URL のどちらでも |

  - どちらも省ける。省くと足さない（`stylesheets` を省いたときと同じ）。プレビューどうしで既定を引き継ぐ仕組みも持たない。
    共通のものは、サイトのコードで 1 つのオブジェクトにまとめて広げる（`{ ...base, name: "sp", … }`）。
  - どちらも、もとからある class の後ろに足す（置き換えない）。プレビューごとに iframe を持つ（10.6.2）ので、付け外しはしない。
  - **`<body>` には、文書を読み込む前に付ける。** `<body>` の class はページの外枠（ヘッダーなど）の見た目と、読み込みのときに
    class を見るサイトの JS に効く。Agent が読み込んだ後で付けると、親からのメッセージを待つ間 class の無い見た目で描かれ、
    サイトの JS もその class で動かない。
    テンプレートを解析し直して書き出すと、テンプレートが変わりうる（`DOMParser` はスクリプトの動かない文書として読むので、
    `<head>` の `<noscript>` の中身が `<body>` に出る、など）。そこで、ブラウザが `<body>` を始める位置を HTML の解析の規則で求め、
    そこだけを書き換える。書いてある `<body>` には class を足し、書いていなければ（`<body>` は省ける）その位置に `<body class>` を置く。
    URL で読み込むページは、サイトのサーバが描くので、編集画面は手を入れられない。URL（`?device=sp` など）を見て、サーバが付ける。
  - **中身を描く場所には、Agent が付ける。** その中は Agent が描くまで空なので、描く前に付ければ class の無い見た目は出ない。
    Agent が付ければ、container を `startPreviewAgent` に渡したとき（`data-tajushin-root` が無い）も、URL で読み込むページでも同じに働く。
    Agent は container の子だけを描き替え、container の要素は置き換えない（フレームワークの Adapter も同じ。9.2.1 の `mount` の寿命）ので、
    付けた class は残る。
  - 公開ページでは、どちらの class もサイトが自分のページに付ける（`renderPublished` が描くのは、中身を描く場所の中だけ）。
  - プレビューの `name` や文脈の `device` を、黙って class にはしない。公開ページの class の名前はサイトが決めるもので、
    プレビューの名前と同じとは限らないため。`preview`（1 つだけのとき）でも使える。
  - ほかの要素（`<html>` など）には足さない。要るなら、同じ形で足せる。

#### 10.6.2 切り替え

- 状態の正本（Session）は親にあるので、切り替えても Session は変わらない。取り消しの履歴・選んでいるブロック・
  ブロックを入れる場所・未保存の変更・インスペクタは、そのまま残る。
- **iframe はプレビューごとに持つ。** 初めて見せるときに読み込み（`html` の関数もそのときに呼ぶ）、一度読み込んだものは、
  隠しても残す。
  - 切り替えが速い（サイトのページの読み込みと、サイトの JS の起動をやり直さない）。
  - プレビューごとのスクロールの位置・サイトの JS の状態・見え方（`RenderContext.view`）が残る。
  - 代わりに、読み込んだプレビューの数だけメモリを使う。プレビューは数個の想定なので、上限は設けない。
  - 1 つの iframe を切り替えるたびに読み込み直す方式は採らない。切り替えるたびに待たされ、スクロールの位置も失う。
- iframe は同じ場所に重ね、隠すものは `visibility: hidden` にする（`display: none` にしない）。大きさが変わらないので、
  中の文書のスクロールの位置とレイアウトが保たれる。Tab で入らず、読み上げにも出ない。
- 描画と選択のメッセージは、見せているプレビューにだけ送る。隠したプレビューは古い木のまま残り、見せるときに今の木を送って
  描き直させる（見ていないものを描く手間を省く）。
- 隠す前に、そのプレビューで行っているその場の編集を終えさせる（`suspend`。確定する。選び直したときと同じ）。
  親は、それまでの編集を取り消しの 1 回にまとめる（`sealHistory`）。
- 見せたプレビューでは、選んでいるブロックがあれば画面内に出す（`reveal`）。無ければ、そのプレビューのスクロールの位置のまま。
  プレビューごとにページの形が違うので、スクロールの量は写さない。
- `ready`・版の違い（10.3）・送った画像（11.1）・オリジンは、プレビューごとに持つ（PC と SP で別のホストでもよい）。
  親はメッセージの送り元（`e.source`）でプレビューを見分け、見せていないプレビューから来た選択と操作の意図
  （`select`・`selectInsertion`・`command`）は捨てる。`ready`・`error` と、その場の編集の値（`setProp`）と区切り（`editing`）は
  受ける（隠す前に打った値と、編集を終えた知らせは、切り替えた後に届くことがある）。
- 初めて見せるプレビューを読み込めなければ（`html` の関数が失敗したなど）、ツールバーに知らせて元のプレビューに戻す。
  次に押したときに読み込みをやり直す。
- `width` があれば、iframe をその幅にして枠の中央に置く。倍率（10.7）を掛けて枠より広ければ、左に寄せて、枠を横にスクロールさせる。
  枠に合わせて縮めて見せる（固定幅のページの縮小表示）は、10.7 の倍率で行う。`width` はその土台になる。

#### 10.6.3 描き方に渡す文脈

`RenderContext` に、表示条件を評価する文脈を足す。

```ts
interface RenderContext {
  // …今のもの（mode・view・inert）
  context?: ConditionContext;   // 描いているページの文脈。Resolve に渡したものと同じ
}
```

- 編集モードでは、見せているプレビューの `context`。親が描画のメッセージで送り、Agent が Renderer に渡す。
- 公開モードでは、`renderPublished` が、Resolve に渡した `context` をそのまま入れる。
  同じ Node を、入れ物の違う PC と SP のページで違うマークアップで描く描き方が、編集と公開で同じ値を見られる。
- 文脈に値が無ければ（保存するときに描くなど）、描き方はその値を「分からない」として扱う。
- 描き方は、文脈を見てブロックを出す・出さないを決めない。出し分けは `when` と、Resolve・`applyConditions` が受け持つ
  （描き方の中で出し分けると、`<template>` と `applyConditions` を通らず、評価が 2 か所に分かれる）。
  文脈は、マークアップを変えるためだけに見る。
- 名前は `ResolveOptions.context`・`applyConditions` の `context` と揃える（サイトは同じ文脈を 3 か所に渡す）。
- フレームワークの部品は、`useTajushin().context`（`FrameworkNodeInfo.context`）で読む。サイトのアプリの中で描く `Content` も
  `context` を受け取る（Svelte の `Content` の `context` は、Svelte の context とは別のもの）。

#### 10.6.4 今のプレビューに出ないブロックを畳む

7.3 のとおり、編集画面は Resolve で表示条件を評価しない（木にはすべてのブロックが残る）。そのうえで、見せているプレビューの
文脈で評価し、満たさない（`false` になる）ブロックを、中身を描かずに畳む。季節やイベントのブロック（年末年始のお知らせ・
夏のセールの案内など）を前もって入れておくと、畳まなければ、どの日時のプレビューにもすべてが描かれ、その日の見え方が分からない。
1 つの Root に端末ごとのブロックを並べたときも、畳まなければ、PC のプレビューに SP 用のブロックも描かれ、
同じ内容の PC 用と SP 用が続けて並ぶ。

- 畳んだブロックは、細い行（名札と、満たさなかった条件の印。「12/1 から」「SP のみ」など）で描く。
  - 選ぶ・↑↓ で動かす・消す・インスペクタで直す・前後にブロックを入れる操作は、畳んでいないブロックと同じにできる
    （隠すと直せなくなる、という 7.3 の理由は変わらない）。
  - ↑↓ では今までどおり数える。行として見えているので、1 回の操作で見た目の位置が必ず 1 つ変わる。
  - 中の子は描かない。子を直すときは、そのブロックが出るプレビューに切り替えるか、畳むのをやめる。
  - 選んでいるブロックを描いていなければ（畳んだブロックの中にあって、切り替える前に選んでいた、など）、選択は変えない。
    プレビューは、描いている最も近い祖先（畳んだ行など）に選択の枠を出し、名札にどのブロックの中かを書く（「テキスト（お知らせ枠の中）」）。
    ↑↓ と Delete は効かせない（動く・消えるのは、見えていないブロックなので）。畳んだブロックの中に限らず、描き方が子を描かない
    ブロック（ほかの端末では中を描かない部品など）の中を選んでいるときも同じ（範囲の無い Node は、範囲のある祖先の中とみなす）。
    祖先の中とみなすのは、いま DOM に描いてある木（描き終えた描画の木）にある Node だけ。描画のメッセージを受けてから描き終えるまでの
    間に、足したばかりのブロックを親の中とみなすと、画面内に出す頼みを親の位置で使い切ってしまう。
- **評価は親がする。** 条件の種類（サイト独自のものも）は Registry にあり、Agent は Registry を知らない（2 章の依存の向き）。
  親は、描画のメッセージに、畳むブロックのキーと印の文言（`collapsed: { [key: string]: string }`）を入れる。
- 文脈に値の無い条件（`now` を渡していないプレビューでの、期間の条件など）は評価しない。そのブロックは畳まず、
  今の印（条件のあるブロックの印。7.3）を付けて描く。畳んだブロックには、行に条件を書くので印を付けない。
- 値の崩れた条件のブロックは、公開ページでも出ない（満たさないものとして扱う。7.1）ので畳む（「表示条件の値が正しくありません」）。
- 印の文言は、満たさなかった条件から作る（`src/editor/collapse.ts`）。端末は `devices` の表示名（「SP のみ」。`devices` に無い
  名前はそのまま）、期間は編集する人の時刻帯での日付（「12/1 から」「1/5 まで」「12/1〜1/5」。0 時ちょうどでなければ時刻も、
  今年でなければ年も）、サイト独自の種類は `label`。いくつもあれば「・」でつなぐ。
- **描くのは Renderer。** `RenderContext` に、畳む Node のキー → 行に出す名札と印（`collapsed?: ReadonlyMap<string, CollapsedNode>`。
  `CollapsedNode` は `{ label, note }`）を足す。編集モードで Agent が入れる（名札は、親が送る型の表示名から Agent が引く）。
  - HTML の Renderer は、編集モードで、そのキーの Node の描き方を呼ばずに、マーカーで挟んだ行
    （`data-tajushin-collapsed` の要素。`renderCollapsed`）を描く。子のうちフレームワークで描く型でも、畳むなら穴を開けずに行を描く。
  - 行は `<template>` に入れて描き、Agent が文書に入れる前に、DOM の操作で置き場所に合う要素にして取り出す（`expandCollapsed`。
    文字列で描いたものには Agent が、Adapter が解析する HTML の部分には `parseHtmlPart` が通す。畳むものが無ければ探さない）。`<div>` のまま HTML に書くと、
    解析で動かされてマーカーの間が空になり、選べなくなる（表の中では表の外へ出され、`<p>` の中では `<p>` が閉じられる）。
    `<template>` はどこに置いても解析で動かされない。取り出すのは無害化（10.4）より前にする。無害化は `<template>` の中身を
    見ないので、後で取り出すと、任意の HTML のブロックが書いた同じ形の `<template>` の中身が、無害化されずに文書に入る。
    SVG・MathML の中の `<template>`（`content` を持たない）は取り出さない。
    取り出すときは、表の行の場所（`table`・`tbody` など）では表の幅いっぱいの
    1 マスを持つ `tr` に、`tr` の中では `td` に、文の中（`p`・`span` など）では inline-block の箱にする。
    フレームワークの部品が親のとき（HTML の部分の外側）は置き場所が分からないので、行（`div`）のまま入れる（DOM の操作で入るので、
    動かされはしない）。
  - フレームワークの Adapter は、共通の層（`prepareFrameworkTree`。9.2.1）が畳む Node を HTML の部分（`parts`）にし、
    中の子を歩かない。Adapter は「`parts` にある Node は、フレームワークで描く型でも、その部分で描く」とだけ決めておけばよい
    （Vue・React・Svelte とも、型で部品を引く前に `parts` を見る 1 行）。
  - Agent が描いた後で DOM を差し替える方式は採らない。フレームワークの部品が描いた DOM を外から変えると、描き直しで壊れる。
  - 行は、サイトの DOM の中の要素になる（Overlay の層では、行の場所を空けられない）。編集モードでだけ描き、
    埋め込みの目印（10.4）と同じく、見た目は style 属性に持つ（サイトの CSS に頼らない）。
    行の幅と高さはサイトのレイアウト（グリッド・横並び）に従うので、置き場所によっては細い行にならない。
    フレームワークの部品が描く表の中では、行は表の行にならない（ブラウザが仮の行とマスを補い、最初の列の幅になる）。
- ツールバーの「出ないブロックを畳む」で、すべてをそのまま描く表示に戻せる（条件の付け忘れを探すときなど）。
  既定は畳む。保存はせず、プレビューを切り替えても保つ。どのプレビューにも `context` が無ければ出さない。
- インスペクタの表示条件の説明も、プレビューに `context` があれば「今のプレビューで満たさないブロックを畳む」と書く。

#### 10.6.5 型の表示条件

一度は、描き方に文脈が渡る（10.6.3）ので、描き方が端末を見て描き分ければ足りるとして採らないことにした。
ところが描き方で描き分けると、ほかの端末で描く印（見た目・文言）、「出ないブロックを畳む」を外したときの扱い、保存するときの
出し分け（`conditionalHtml`）、描かない子の選択の扱いを、サイトごとに作ることになる。型に条件を持たせれば、どれも Node の `when`
と同じ仕組みに乗り、描き方は出し分けに関わらずに済む（9.2・10.6.3 の原則に例外を作らない）。そこで採ることにした。

テンプレート固有ブロックの Node には、表示条件を付けられない（7.1）。ところが、テンプレートの骨格が端末ごとに違うサイトでは、
SP のページにしか無い固有ブロック（PC と SP で位置が違うので、端末ごとに型を分けたものなど）が要る。
その端末は、利用者が変えるものではなく、テンプレートで決まる。そこで、テンプレートのブロック（4.6。`template` を持つ型）の
Definition に、表示条件を書けるようにする。

```ts
defineType({
  type: "site:list-sp-header",
  template: "list",
  when: [{ kind: "core:device", in: ["sp"] }],
  // …
});
```

- Resolve は、その型の Node を、Definition の `when` を Node の `when` の前に足したもの（AND）として扱う。評価のしかた・
  `ResolvedNode.when` への残り方・`<template>` と `applyConditions`・`nextConditionChange`・畳み方（10.6.4）は、Node の
  `when` と同じ。公開ページの client は変えない（`<template>` に入る条件が増えるだけ）。
- 保存する Node には入れない。Definition を変えれば、その型を使うすべてのページの条件が変わる（テンプレートの骨格を変えたのと同じ）。
- 7.1 で固有ブロックに条件を付けないのは、利用者が削除できないものを、利用者が期間などで隠せないようにするため。
  型の条件はサイトのコードが決め、利用者は変えられないので、この理由には当たらない。Node の `when`（`setWhen`）は今までどおり拒否する。
- インスペクタは、型の条件を、変えられないものとして示す（「この型の表示条件: スマートフォンのみ（テンプレートで決まっていて、
  ここでは変えられません）」。文言は畳んだ行の印と同じ規則で作る）。Node の条件を付けられない固有ブロックでも、表示条件の欄に出す。
- 条件の値は Registry が検査し、正しくなければ例外を投げる。型と条件の種類のどちらを先に登録してもよいよう、後から登録した方で検査する。
  登録していない種類の条件は、Node の場合（7.1）と同じく評価しない。
- ふつうのブロックの型には書けない（`defineType` が断る）。ふつうのブロックは Node の `when` で出し分けられるので、端末ごとに型を
  分けなくて済む。テンプレートが提供するブロック（`addable`）には書け、利用者がその Node に付けた条件と両方を満たすときに出る。
- 同じ固有ブロックを端末ごとに違うマークアップで描くのは、今までどおり描き方が `ctx.context` を見る（出す・出さないは `when` で決める）。

#### 10.6.6 足すときに、端末の条件を付ける

端末ごとのブロックが多いページでは、足すたびにインスペクタで端末の条件を付けるのは手間になる。

- パレットの一番上に、開閉できる欄「表示する端末を絞る」を置く（ブロックセットと同じ形。初めは閉じる）。開くと、何をする欄かの
  1 行の説明と、`devices` の端末ごとのチェックボックスを並べる（端末は増やせる）。`devices` が空なら出さない。
- 初めはすべてチェックしてある。どれもチェックしていない状態にはしない（最後の 1 つは外せない）。
- すべてチェックしてあれば、条件を付けない（端末で絞らないブロックになり、後から `devices` に足した端末にも出る）。
  絞っていれば、足すブロックに `{ kind: "core:device", in: [チェックした端末] }` を付ける。
  insert の Node に `when` を入れて、1 つの Transaction で足す（取り消しも 1 回で済む）。
- 欄を閉じていて絞っていれば、見出しの下に絞っている端末を並べる（「スマートフォンのみ」。見出しに入れると読みにくい）。
- チェックは保存しない。見せているプレビューとは別に選ぶので、プレビューを切り替えても外さない。
  （初めは「見せているプレビューの端末だけに出す」1 つの切り替えで、プレビューを切り替えたら外していた。
  何のための切り替えかが初めて見る人に分かりにくく、端末も 1 つしか選べなかった）
- 型の表示条件（10.6.5）で、その型が出ない端末は外して付ける。チェックした端末のどれにも出ない型には付けない
  （付けると、どの端末にも出ないブロックになる）。付けずに足して、ツールバーで知らせる。インスペクタでも、型の端末の条件と重ならない端末だけを選ぶと「どの端末にも出ません」と知らせる。
- 端末のほかの条件（期間・サイト独自の種類）は付けない。文脈の値から付ける条件が 1 つに決まらないため
  （`now` が 12/1 のプレビューで足したブロックに、どの期間を付けるかは決まらない）。

#### 10.6.7 メッセージ

10.3 に次を足す。

| 向き | メッセージ |
|---|---|
| 親 → iframe | `render` に `context`（文脈）・`collapsed`（畳む Node のキー → 印の文言）・`rootClass`（中身を描く場所に足す class）。`suspend`（隠す前に、その場の編集を終えさせる） |

#### 10.6.8 持たないもの

- プレビューごとの `template`。テンプレートはページの骨格で、1 つの Root に 1 つ。端末ごとに違う固有ブロックは、
  型の表示条件（10.6.5）で分ける。
- 端末ごとに props の値だけを変える仕組み（7.5 のとおり。Node を 2 つ置く）。
- 複数のプレビューを並べて同時に見せる（PC と SP を左右に並べるなど）。描画をすべてのプレビューに送ることになり、
  選択と Overlay の扱いも増える。要るなら、隠したプレビューにも描画を送る形に広げる。
- 開いている編集画面の `previews` を変える API。プレビューの URL が変わる（別のページを開く）なら、開き直す。
- 文脈を、編集する人が編集画面で入力する UI（日時を選んでプレビューするなど）。見比べたい文脈は、サイトがプレビューとして並べる。

#### 10.6.9 進める順

1. `previews` と切り替え（プレビューごとの iframe・`width`・`bodyClass`・`rootClass`）、`RenderContext.context`（編集と公開）。
2. 出ないブロックを畳む（親での評価・`collapsed`・HTML の Renderer と共通の層の行・ツールバーの切り替え）。
3. 足すときの端末の条件（10.6.6）。
4. 型の表示条件（10.6.5）と、描いていないブロックの中の選択（10.6.4）。

1〜4 は実装した（利用者向けの説明は `docs/guide/open-editor.md` の「プレビューを切り替える」、`docs/guide/conditions.md` の
「プレビューに出ないブロックを畳む」「端末を絞ってブロックを足す」、`docs/preview/template-blocks.md` の
「端末で骨格の違うテンプレート」）。デモのページの編集のボタン（「ページの中で編集」「全画面で編集」）と LP（Vue・React・Svelte）の編集画面は、PC と SP（幅 375px）の
プレビューを切り替える。

### 10.7 プレビューの倍率

固定幅のページ（PC で 1120px など）は、編集画面の枠が狭いと横にスクロールしないと見えない。プレビューを縮めて全体を見られるようにし、
細かいところを見るために広げることもできるようにする。

- **倍率は 50〜200%。** ツールバーの − と ＋ で段（50・67・75・80・90・100・110・125・150・175・200%）を動く。
  今の倍率の表示を押すと 100% に戻る。
- **「幅に合わせる」** は、`width` のあるプレビューが枠より広ければ、枠の幅に収まるまで縮める（大きくはしない。50% より小さくもしない）。
  枠の大きさが変わる（画面の大きさ・ドロワーの開け閉め）たびに求め直す。初めはこれで開く。`width` の無いプレビューでは常に等倍。
- 倍率はプレビューごとに持つ（PC と SP で幅が違うので、合う倍率も違う）。保存しない。
- Editor の幅が 640px 以下では（画面ではなく Editor の幅で見る。13.3.2）、ツールバーに入らないので操作を出さない。広いときに倍率を変えていても、狭くなったら幅に合わせ直す
  （戻す操作が無いまま、変えた倍率を残さない）。

#### 10.7.1 掛け方

- 親が iframe に `transform: scale()` を掛ける。並べる大きさは transform で変わらないので、iframe を、倍率を掛けた後の大きさの枠に入れ、
  はみ出す元の大きさは枠で切る（`overflow: clip`）。
- 隠しているプレビューの枠は、枠の幅を超えて広げない（広げた PC を隠したまま SP を見るときに、何も無い横のスクロールを残さない）。
  `width` のあるプレビューの iframe は自分の幅で描くので、隠している間に枠を狭めても、中のページの並びは変わらない。
- `width` のあるプレビューは、iframe をその幅のまま描く（メディアクエリが `width` で効く）。枠で割り戻して幅を決めると、
  端数で `width` からずれ、メディアクエリの境目にかかりうる。
- `width` の無いプレビューは、iframe の幅を「枠の幅 ÷ 倍率」にする。ブラウザの拡大縮小と同じく、縮めるとページは広い画面として並ぶ。
- 高さは、どちらも「枠の高さ ÷ 倍率」。縦のスクロールは iframe の中のまま（枠は縦にスクロールしない）。
- CSS の `zoom` は採らない。プレビューの文書に掛けても、ビューポートの幅は変わらないので、メディアクエリが倍率に合わない。

#### 10.7.2 プレビューの UI

縮めると、プレビューの文書に置いた tajushin の UI（枠・名札・↑↓・ブロックの間の線・表示条件の印・装飾のツールバー）も縮み、
50% では文字が読めず、ボタンも押しにくい。そこで、UI は倍率の逆数で描き、画面での大きさを倍率によらず同じにする。

- 親は、見え方をメッセージ `view`（`scale` と、枠に見えている横の範囲 `left`・`right`。文書の座標）で送る。読み込んだとき（`ready`）と、
  倍率・枠の大きさ・枠の横のスクロールが変わったときに、変わっていれば送る。送るのは見せているプレビューにだけで、隠しているプレビューには
  見せるときに送る（隠している間の計測と、プレビューの描き直しを省く）。
- プレビューは、倍率が変わったときだけ枠・名札を置き直す。見えている範囲（横のスクロール）が変わっただけなら、装飾のツールバーだけが置き直す。
- Agent はそれを `previewView()`・`onPreviewView()`（`tajushin/preview`）で、プレビューの文書に UI を置くもの（Overlay・装飾のツールバー・
  サイトが足す編集 UI）に渡す。
- Overlay は、UI を置く要素（`createUiHost`）全体に `scale(1 / 倍率)` を掛け、位置と大きさは文書の座標に倍率を掛けて置く。
  中の要素（名札・ボタン）は画面の px になる。線の太さも画面の px で同じになる。
- ブロックの間を拾う幅（線から上下 7px など）も、画面の px で同じにする（倍率で割る）。
- 装飾のツールバーは、置く位置に `scale(1 / 倍率)` を足す。自分の大きさは、transform の前の大きさ（`offsetWidth`）を倍率で割って求める
  （`getBoundingClientRect` は、掛けている途中の transform に左右される）。横は、枠に見えている範囲に収める。広げて枠を横にスクロール
  しているとき、ブロックの右端に揃えると、枠の外に出てしまうため。
- 親の UI（iframe の外）に、プレビューの座標を出すものは今は無い。出すときは、倍率と枠の位置で換算する。

### 10.8 見るだけのプレビュー（mountPreview）

管理画面に、Editor を開く前から本文のプレビューを出しておきたい場面がある（本文とメタ情報を一緒に直す画面で、本文の見え方を
常に見せる。まだ保存していない本文も見せる。13.2 の反映と組み合わせる）。今は Preview Agent が親を Editor と決めているので、
サイトはプレビューのページを自分で iframe に開き、`renderPublished` で描くことになる。そうすると次のことが起きる。

- 無害化（10.4）が効かない。`raw-html`・`script` の型のブロックが、プレビューの文書でそのまま動く（CSP だけが頼りになる）。
- サイトの CSS・入れ物の用意・倍率（10.7）を、Editor のプレビューと別に書くことになり、見え方がずれうる。

そこで、Editor を開かずにプレビューだけを出す `mountPreview` を `tajushin/editor` に用意する。プレビューのページは
Editor のものと同じでよく（同じ `startPreviewAgent`）、Agent は親から来るメッセージで、見るだけの描画をする。

- 無害化の関数を公開する案と、`renderPublished` に無害化のオプションを付ける案は採らない。`renderPublished` は DOM を使わず
  文字列で描くので、無害化も文字列の解析になり、ブラウザの解析とずれてすり抜けうる（10.4 で避けたもの）。無害化の関数だけを
  公開しても、CSS・入れ物・倍率はサイトが書くことになる。
- プレビューのページが、Editor に開かれたのか `mountPreview` に開かれたのかを知る仕組み（URL に頼らずに知る）は作らない。
  プレビューごとの違いは、今のまま URL のクエリか、`html`・`stylesheets`・`bodyClass` で渡す（10.6.1）。

#### 10.8.1 形

```ts
function mountPreview(options: {
  container: HTMLElement;            // 置く場所。中に Shadow DOM を作り、iframe をその大きさに合わせる（高さはサイトの CSS で決める）
  registry: Registry;
  template?: string;                 // mountEditor と同じ
  preview?: PreviewSource;           // mountEditor と同じ形。どちらか一方を渡す
  previews?: readonly PreviewOption[];
  zoom?: "fit" | number;             // 倍率（10.7）。既定は "fit"
  onError?: (error: Error) => void;  // 読み込めない・版が違う・描けない。省くとコンソールに出す
}): PreviewHandle;

interface PreviewHandle {
  /** 描く。何度呼んでもよく、呼ぶたびに最後に渡したものを描き直す（読み込み中なら読み込めたときに。読み込みに失敗していたら読み込み直す） */
  show(snapshot: RootSnapshot): void;
  /** 見せるプレビューを切り替える（previews の name） */
  select(name: string): void;
  /** 倍率を変える */
  setZoom(zoom: "fit" | number): void;
  destroy(): void;
}
```

- `preview`・`previews` は `mountEditor` と同じ形にし、管理画面は同じ設定を両方に渡せるようにする。
- 切り替えと倍率のボタンは出さない（管理画面の中の小さな枠に置くので、操作は管理画面が自分の UI で出し、`select`・`setZoom` を呼ぶ）。
- 切り替えるたびに `mountPreview` を呼び直さない。PC と SP などを `previews` に並べて 1 度呼び、`select` で切り替える。
  `show` で渡した内容は、見せているプレビューに描き、隠しているプレビューには見せるときに描く（10.6.2 と同じ）。
  PC と SP を並べて同時に見せたいときは、`mountPreview` を 2 つ置く。
- iframe はプレビューごとに持ち、初めて見せるときに読み込む（10.6.2 と同じ）。読み込み方（URL・HTML のテンプレートと import map の引き継ぎ）、
  版の違いの検査、倍率の枠と `view` のメッセージは、`mountEditor` と同じ処理を使う（実装では、プレビューの iframe を扱う部分を
  `mountEditor` から切り出して、両方で使う）。

#### 10.8.2 描き方

見るだけのプレビューは、**公開したときの見え方**で描く（そのプレビューの文脈で、公開ページに出るもの）。

- 親が、プレビューの文脈で Resolve する。文脈に `now` が無ければ、`show` を呼んだときの日時を入れる。評価できない条件のブロック
  （文脈に値が無いもの）は、`applyConditions` と同じく出さない（`withoutPendingConditions`）。木には条件を残さない。
- Agent は公開モード（`mode: "publish"`）で描く。空の入れ物の目印・畳んだ行・開いたままのディスクロージャーなど、
  編集モードだけのものは出ない。`RenderContext.context` には、プレビューの文脈が渡る。
- 無害化は編集モードと同じ規則（10.4）で、同じ経路を通す（`<template>` で解析し、無害化してから入れる。`csp` も同じ）。
  ブロックの中の埋め込みを目印に置き換えるには、ブロックの範囲が要る。公開モードではマーカーを出さないので、
  `RenderContext` に `markers`（公開モードでも Node の前後にマーカーを出す）を足し、Agent が見るだけの描画で入れる。
  - `createHtmlRenderer` と、フレームワークの Adapter（Vue・React・Svelte。React はクライアントで描くとき `locate` で位置を知らせる）が
    これに従う。サイトの描き方は変えなくてよい（マーカーは Renderer の側が足す）。
  - 範囲が分からないブロックが残ったら（マーカーを出せない Renderer など）、描いた中の埋め込みをすべて目印に置き換える（安全な側に倒す）。
- 公開ページの動き（ディスクロージャーの開閉・タブ）は、サイトが付ける。`startPreviewAgent` に `onViewStart(container)` を足し、
  Agent は見るだけの描画を始める前に 1 度呼ぶ。サイトはそこで `enableBlocks(container)` を呼ぶ（描き直しても効く）。
  返した関数（`enableBlocks` の戻り値）は、Agent の `destroy()` で呼ぶ。例外を投げても描画は続け、親に `error` で知らせる。
  Editor に開かれたときは呼ばない（編集モードでは呼ばない、という今の決まりのまま）。
- 見るだけのプレビューのリンクの遷移は、イベントの経路（`composedPath`）で探して止める（Web Component の Shadow DOM の中のリンクも止める）。

#### 10.8.3 プレビューの中の振る舞い

| | Editor のプレビュー | 見るだけのプレビュー |
| --- | --- | --- |
| 描き方 | 編集モード。表示条件にかかわらず描く | 公開モード。文脈で評価し、出るものだけを描く |
| 枠・名札・ブロックの間・表示条件の印 | 出す | 出さない |
| クリック | ブロックの選択に使う | サイトのまま（タブ・ディスクロージャーが動く）。リンクの遷移とフォームの送信だけ止める |
| キー（Ctrl+Z など） | 親に送る | 送らない |
| その場の編集 | する | しない（`editors` は使わない） |
| 無害化・`csp` | する | 同じ |

- リンクの遷移を止めるのは、iframe がサイトのページへ移ってしまうため。ページ内のリンク（`#…`）も止める（今と同じ）。
- Agent は、最初に受けたメッセージで振る舞いを決める（`render` なら Editor、`show` なら見るだけ）。1 つの iframe を
  両方から使うことはないので、途中で切り替える手順は持たない。

#### 10.8.4 メッセージ

| 向き | メッセージ |
| --- | --- |
| 親 → iframe | `show`（木・文脈・中身を描く場所の class・無害化する型）、`view`（倍率と見えている範囲。10.7.2） |
| iframe → 親 | `ready`、`rendered`、`error` |

- `ready` が来たら、親は `view` と、最後に渡された内容の `show` を送る（Editor の `render` と同じ順）。
- 版が違えば描かない（10.3）。`onError` に知らせる。

#### 10.8.5 持たないもの

- 無害化の関数の公開と、`renderPublished` の無害化のオプション（上のとおり）。
- 切り替え・倍率のボタン（管理画面が出す）。
- 高さを中身に合わせて伸ばすこと（iframe の中身の高さを親に知らせる仕組みが要る。今は、枠の高さの中で iframe の中がスクロールする）。
- 期間の始まり・終わりの時刻を過ぎたときに、ひとりでに描き直すこと（`show` を呼び直す。時刻は `nextConditionChange` で求められる）。
- 見るだけのプレビューで、編集の見え方（すべてのブロックを描く）を選ぶこと。要る場面が出たら、`show` のオプションで足す。

#### 10.8.6 進める順

1. プレビューの iframe を扱う部分（読み込み・版の検査・倍率の枠・`view`）を `mountEditor` から切り出す（振る舞いは変えない）。
2. `RenderContext.markers` と、それに従う `createHtmlRenderer`・Vue・React・Svelte の Adapter。範囲が分からないときの無害化。
3. Agent の見るだけの描画（`show`・`onViewStart`・クリックとキーの扱い）。
4. `mountPreview` と、ドキュメント（`docs/guide/open-editor.md` に節を足し、`docs/guide/storage.md` の「保存先を呼び出し元のフォームにする」から、
   反映した本文を `show` で見せる例を案内する）。組み込みの手引き（`llms-full.txt`）の「`renderPublished` の結果を管理画面で見せると、
   無害化が効かない」を、`mountPreview` の案内に置き換える。

1〜4 は実装した（利用者向けの説明は `docs/guide/open-editor.md` の「見るだけのプレビュー」）。保存した内容から公開する木を作る処理は、
`tajushin/renderer` の `resolvePublished` にした（`renderPublished` と `mountPreview` で同じものを使う）。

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
- 形は `format`（今は `"tajushin/1"`）で表す。Session と `renderPublished` は、読む前に `readSnapshot`（`core/snapshot.ts`）を通す。
  形を変えたら、古い形から今の形に変える処理をそこに足し、古い形を読む道は消さない。後の版の形は、開かずに例外を投げる。
- 楽観ロック: `baseRevision` が現在の版と違えば保存を拒否し、相手の版を返す。
- 保存できない（通信の失敗・ログインが切れたなど）ときは、`save` が reject する。Editor は理由を知らせ、内容は保存していないものとして
  残す（もう一度保存できる）。PHP のサーバでの実装の例は `examples/tajushin-php/`（`docs/guide/tajushin-php.md`）。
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
  リッチテキストの形式は宣言で書き、その場の編集と Renderer の許可リストの両方をそこから作る（13.1）。
- 「保存」がその場で保存するか、本文を呼び出し元に返すだけか（反映）を `mountEditor` で選び、保存まわりの文言も差し替えられる（13.2）。
- Editor は画面全体を覆うほか、管理画面の枠の中にも置ける。見るだけのプレビューから、同じ枠で Editor を開ける（13.3）。

### 13.1 リッチテキストの形式

richText の値の形（どの要素・属性・style を持てるか）を、形式ごとに 1 つの宣言（データ）で書く。
宣言から次の 2 つを作り、手で揃えない。

- Renderer が値を通す許可リスト（`HtmlAllowList`）。DOM を使わないので、サーバーの描画でも使う。
- その場の編集（`tajushin/richtext`）の、ProseMirror のスキーマ・値との変換・ツールバー・キー。

標準の 4 形式（`html-block`・`html-inline`・`html-list`・`html-dl`）も同じ宣言で書く。
サイトは、標準の装飾を選んで自分の形式を組むか、自分の装飾（マーク）を宣言して足す。
Core にとっては今までどおり不透明な値で、Definition の `format` も名前（文字列）のまま。
宣言は Registry に登録せず、描き方とプレビューの両方で同じものを import する。

#### 13.1.1 形式の宣言

```ts
// サイトの形式（描き方と、プレビューの両方で読む）
export const siteText = defineTextFormat({
  name: "site-text",            // props の richText の format に書く名前
  structure: "inline",          // 値の形（下の表）
  enter: "break",               // Enter で改行する
  align: false,                 // 行の揃えを持たない
  placeholder: "テキストを入力",
  marks: [                      // 使う装飾（13.1.2）。並び順が入れ子の順（外側から）
    linkMark({ anchors: true }),
    // 名前は標準と同じ。13px・18px にするなら、サイトの CSS で --tajushin-size-small などを変える（13.1.3）
    sizeMark({ steps: [{ name: "small", label: "小" }, { name: "large", label: "大" }, { name: "x-large", label: "特大", size: "1.5em" }] }),
    colorMark({ roles: SITE_ROLES, colors: SITE_COLORS, custom: true }),
    underlineMark(),
    italicMark(),
    strongMark(),
  ],
});
```

| 項目 | 意味 |
|---|---|
| `name` | props の `richText` の `format` に書く名前 |
| `structure` | 値の形（下の表） |
| `marks` | 使う装飾。並び順が入れ子の順（外側から）。色をリンクの文字に効かせるには、リンクを色より前に置く（内側の色がリンクの色に勝つ）。ツールバーは部品の種類ごとにまとめる |
| `align` | 行・段落・項目ごとの揃え（左詰め・中央・右詰め）を持つか。`dl` には無い |
| `enter` | `inline` だけ。Enter で編集を終えるか（`"exit"`、既定）、改行するか（`"break"`）。ほかの形は構造で決まる |
| `placeholder` | 空のときに出す案内 |

| `structure` | 値 | Enter | Shift+Enter |
|---|---|---|---|
| `inline` | インラインと `<br>`。揃えた行があれば、行ごとに `<span style="display: block; …">` で包む | `enter` で決める | 改行 |
| `paragraphs` | `<p>` の並び | 段落を分ける | 改行 |
| `list` | `<li>` の並び。`ul`・`ol` は Renderer が包む | 項目を分ける | 改行 |
| `dl` | 用語（`<dt>`）1 つと説明（`<dd>`）0 個以上を `<div>` で包んだ組の並び。`dl` は Renderer が包む | 用語・説明で動きが違う | 改行 |

構造はこの 4 つに限り、サイトが足す仕組みは持たない。本文の中の見出し・表・入れ子のリストは、ブロックで表す
（ブロックの階層をリッチテキストの編集に任せない。`DESIGN_PLAN.md` 8 章）。

標準の 4 形式は次のとおり。見た目の装飾を名前（class）で書く（13.1.3）ので、保存する値の形は今と変わる。
今の値からの移行は用意しない（今の保存済みの値は捨てる）。

| 形式 | `structure` | 装飾 | 揃え |
|---|---|---|---|
| `html-block` | `paragraphs` | リンク・大きさ・背景色・色・斜体・重要 | ○ |
| `html-inline` | `inline`（`enter: "exit"`） | 背景色・色・斜体・重要 | ○ |
| `html-list` | `list` | `html-block` と同じ | ○ |
| `html-dl` | `dl` | `html-block` と同じ | — |

#### 13.1.2 装飾（マーク）は、書き出す HTML で宣言する

```ts
interface TextMark {
  name: string;                 // 形式の中で一意。ProseMirror のマークの名前にもなる
  label: string;                // ツールバー・案内に出す名前
  tag: string;                  // 書き出す要素（strong・a・span など）
  attributes?: Record<string, AttributeRule>;   // 要素に付ける属性。値はマークの属性になる
  styles?: Record<string, ValueCheck>;          // style に書く CSS のプロパティ。値はマークの属性になる
  classes?: Record<string, string[]>;           // class に書く名前の候補（マークの属性ごと）。候補が 1 つなら常に付く
  control: MarkControl;         // ツールバーの部品
  capabilities?: string[];      // この装飾を付け外しできる人を絞る（13.1.6）
  css?: Record<string, string>; // class ごとの既定の見た目（CSS の宣言）。textFormatCss が集める（13.1.3）
  standard?: StandardMark;      // 標準のマークの関数が付ける。編集側が、貼り付けで来る形の読み方を足すのに使う
}
interface ColorRole { name: string; label: string; color: string }   // color は既定の色（13.1.3）
interface ColorChoice { label: string; color: string }               // パレットの色（"#rrggbb"）
interface AttributeRule {
  check: ValueCheck;
  label?: string;               // リンクの入力欄などに出す名前
  required?: boolean;           // これが無い（検査に通らない）要素は、このマークにしない（リンクの href）。許可リストもタグを外して中身を残す（ほかの属性を残さない）
  publishOnly?: boolean;        // 公開の描画でだけ出す（13.1.6）
  capabilities?: string[];      // この属性を編集できる人を絞る（13.1.6）
}
type ValueCheck = (value: string) => string | null;  // 正規形を返す。許さない値なら null
type MarkControl =
  | { kind: "toggle"; key?: string; glyph?: string; title?: string } // 属性の無いマーク（class の候補が 1 つのものを含む）を付け外しする
  | { kind: "choice"; attr: string; choices: { label: string; value: string | null }[] }   // 属性・style・class のどれか 1 つを候補から選ぶ（null は外す）
  | { kind: "color"; roles: ColorRole[]; colors: ColorChoice[]; custom: boolean }                 // 13.1.3
  | { kind: "highlight"; roles: ColorRole[]; colors: ColorChoice[]; custom: boolean; heights: HighlightHeight[] }
  | { kind: "link"; anchors: boolean; newTab: boolean }
  | { kind: "custom"; name: string };                                 // 編集側に登録した部品（13.1.7。契約を決めるまで使えない）
```

- マーク 1 つは要素 1 つ。宣言した属性・style・class のうち、値のあるものがマークの属性になる
  （色は、役割なら class、パレットの色なら style に書く。13.1.3）。
- マークは要素で見分ける。`span` のように同じ要素を使うマークは、持つ属性・style のプロパティ・class の名前で見分ける。
  同じ要素の同じ属性・同じ style のプロパティ・同じ class の名前を 2 つのマークが使う宣言は、`defineTextFormat` がエラーにする
  （`class` の属性そのものは、いくつのマークが使ってもよい）。
  要素だけでは見分けられないマーク（ほかのマークや構造と同じ要素を使うもの。`span` など）は、class・style・属性のどれかを
  必ず持つ。持たない宣言はエラーにする。
  構造が使う要素（`p`・`li`・`div`・`dt`・`dd`・`br`）と、`inline` の行の `span` の `display`・`text-align` も、マークには使えない。
- 書き出しは、マーク 1 つにつき要素 1 つで、属性・style・class は宣言の順に正規形で書く。
  そのため、書き出した値を許可リストに通しても変わらない（今の形式が個別に守っている約束を、形式によらず成り立たせる）。
- 値を読むときは、style 属性の文字列をそのまま検査に通す（ブラウザが `rgb()` などに直した値ではなく）。
  編集側は、標準のマークについては、貼り付けで来る形（`b`・`i`・`em`・`u`・`font-weight`・`font-style`・`rgb()` の色・`background-color` など）も読む。
  読むだけで、許可リストには入れない。
- 1 つの要素に複数のマークの class・style があっても、全部読む（ProseMirror の読み込みの規則を `consuming: false` にする）。
  tajushin はそう書き出さないが、貼り付けや移行データにはある。
- 許可リストに、属性の値の検査を足す（今は属性の名前だけを見る）。`class` は、宣言した名前だけを残す。
  `classes`・`attributes` を書いていない許可リストは、今までどおり属性の名前だけを見る（class の値も見ない）。
  サイトが自分で書いた許可リストの動きは変わらない。
  `href`・`src` は、属性の検査に関わらず `safeUrl` を通す。`javascript:` の URL は、宣言でも許せない。
- `on` で始まる属性は、`publishOnly` で、属性かマークの `capabilities` に `script` を含むときだけ宣言できる（13.1.6）。`style` は属性ではなく `styles` に書く。

標準のマークは、関数で作る。

| 関数 | 書き出す形 | ツールバーの部品 |
|---|---|---|
| `strongMark()` | `<strong>` | 切り替え。名前は「重要」（Ctrl+B） |
| `italicMark()` | `<span class="tajushin-italic">` | 切り替え。名前は「斜体」（Ctrl+I） |
| `underlineMark()` | `<span class="tajushin-underline">` | 切り替え。名前は「下線」（Ctrl+U） |
| `sizeMark({ steps })` | `<span class="tajushin-size-<名前>">` | 段階を選ぶ（標準の大きさは印を付けない） |
| `colorMark({ roles, colors, custom })` | 役割は `<span class="tajushin-color-<名前>">`、パレットの色は `<span style="color: #rrggbb">` | 色の候補（13.1.3）と色ピッカー |
| `highlightMark({ roles, colors, custom, heights })` | 役割は `<span class="tajushin-highlight-<名前> tajushin-highlight-<高さ>">`、パレットの色は `<span style="background-image: linear-gradient(…)">` | 色の候補と色ピッカーと、塗る高さ |
| `linkMark({ anchors, newTab, attributes, classes })` | `<a href="…">` | リンク先の入力欄。ページ内の候補（13.1.5）・新しいタブ（`target`・`rel`）・宣言した属性と class の入力欄を足せる |
| `classMark({ name, label, choices })` | `<span class="…">`。値は `choices` のどれか | 候補から選ぶ |

要素は意味で選ぶ。見た目の装飾である斜体と下線は、`span` で書き、見た目は CSS に置く（13.1.3）。
`<em>` は強勢を、`<u>` は誤字の印などの注記を表し、見た目の斜体・下線ではない。
`<strong>` は重要さを表すので、ツールバーの名前も見た目（太字）ではなく「重要」にする。
「強調」は日本語の HTML の用語で `<em>` を指すので使わない（サイトが `<em>` を足すときの名前に空けておく）。
ボタンの説明には見た目も書く（「重要（太字で表示） Ctrl+B」）。
標準のマークの関数は、`label` で名前を変えられる。`<em>` を使いたいサイトは、`TextMark` をそのまま書く。

標準のマークで足りなければ、`TextMark` をそのまま書く（例: 注の番号の上付き `{ name: "sup", label: "上付き", tag: "sup", control: { kind: "toggle" } }`）。

例として、重要・斜体・文字の色・リンク（class と計測の属性を足したもの）の 4 つを持つ形式（`structure: "inline"`）を書く。
標準のマークの関数も、中ではこの形の宣言を作る。`hexColor`・`plainText` は値の検査の関数（正規形を返し、許さない値なら null）。

```ts
// 重要: 要素だけで見分ける
{ name: "strong", label: "重要", tag: "strong",
  control: { kind: "toggle", key: "Mod-b" } }

// 斜体: class の名前で見分ける（候補が 1 つなので、常にこの class が付く）
{ name: "italic", label: "斜体", tag: "span",
  classes: { italic: ["tajushin-italic"] },
  control: { kind: "toggle", key: "Mod-i" } }

// 文字の色: 役割なら class、パレットと色ピッカーの色なら style
{ name: "color", label: "文字の色", tag: "span",
  classes: { role: ["tajushin-color-accent", "tajushin-color-muted"] },
  styles: { color: hexColor },
  control: { kind: "color", roles, colors, custom: true } }

// リンク: 標準のリンクに、class と計測の属性を足したもの
linkMark({
  anchors: true,
  classes: { variant: ["credit"] },
  attributes: {
    "data-track": { label: "計測の名前", check: plainText },
    onclick: { label: "onclick", check: plainText, publishOnly: true, capabilities: ["script"] },
  },
})
```

`defineTextFormat` は、ここから次のものを作る。

**許可リスト**（Renderer 用。サーバーでも使う）。今の `HtmlAllowList` に、`classes`（class の名前）と `attributes`（属性の値の検査）を足す。

```ts
{
  tags:       { br: [], strong: [], span: ["class", "style"], a: ["href", "class", "data-track", "onclick"] },
  classes:    { span: ["tajushin-italic", "tajushin-color-accent", "tajushin-color-muted"], a: ["credit"] },
  styles:     { span: { color: hexColor } },
  attributes: { a: { href: url, "data-track": plainText, onclick: plainText } },
}
// これは公開用（format.publishAllowList）。編集用（format.allowList）は onclick を除いたもの（13.1.4）
```

**ProseMirror のマーク**（`tajushin/richtext` 用）。`b`・`i`・`em` を読むのは、標準のマークが足す貼り付け用の読み方で、許可リストには入れない。

```ts
strong: { parseDOM: [{ tag: "strong" }, { tag: "b" }], toDOM: () => ["strong", 0] }
italic: { parseDOM: [{ tag: "span.tajushin-italic" }, { tag: "i" }, { tag: "em" }],
          toDOM: () => ["span", { class: "tajushin-italic" }, 0] }
color:  { attrs: { role: { default: null }, color: { default: null } },
          parseDOM: [{ tag: "span", getAttrs: /* 役割の class があれば { role } */ },
                     { style: "color", getAttrs: /* hexColor が通れば { color } */ }],
          toDOM: /* role なら class、color なら style を書いた span */ }
link:   { attrs: { href: {}, variant: { default: null }, "data-track": { default: null }, onclick: { default: null } },
          parseDOM: [{ tag: "a[href]", getAttrs: /* 宣言した属性を、それぞれの検査に通して読む */ }],
          toDOM: /* 編集中の表示には onclick を出さない。値に書き出すときは書く */ }
```

**ツールバー**。`control` の種類から部品を作る。重要は切り替えのボタン（Ctrl+B）、文字の色は役割とパレットの見本と色ピッカー、
リンクは URL とページ内の候補に「計測の名前」の入力欄を足したもの。`onclick` の入力欄は、`script` を許された人にだけ出す。

**宣言のときの検査**。次の宣言はエラーにする。

- `color` を `styles` に持つマークを、もう 1 つ足す（同じ `span` の同じ style のプロパティ）。
- 2 つのマークが、同じ class の名前を使う。
- `onclick` に、`publishOnly` か `script` の権限を付けない。
- マークに `p` や、`span` の `display` を使う（構造が使うもの）。
- `span` を使い、class・style・属性のどれも持たないマーク（ほかのマークや `inline` の行と見分けられない）。

**値**。「重要なお知らせ」にリンクを張り、重要を付け、文字の色を役割の「アクセント」にすると、次のようになる。
入れ子は `marks` の並び（リンク → 色 → 重要）で、属性・style・class は宣言の順に正規形で書く。
この値を許可リストに通しても変わらない。編集モードで描くと、`onclick` だけが落ちる。

```html
<a href="/news" class="credit" data-track="top" onclick="track('top')"><span class="tajushin-color-accent"><strong>重要なお知らせ</strong></span></a>
```

この形で書けないものは、次のとおり。

- 2 つの要素を重ねて書き出す、1 つの装飾（13.1.8）。
- 1 つの値に複数の意味を詰めた style（背景色の「色と塗る高さ」の `linear-gradient`）は、検査の関数が値全体を読んで正規形に直し、
  ツールバーの部品が値を分けて扱う。標準の背景色は、そうした宣言として tajushin が用意する。
- 文中の画像のような、文字に付けるのではないもの。装飾ではなくノードになる（13.1.8）。

#### 13.1.3 装飾の見た目と色の候補

見た目の装飾（斜体・下線・大きさ・色と背景色の役割）は、値に CSS の値を書かず、装飾の名前（class）を書く。
見た目はサイトの CSS が決めるので、サイトごと・ページごとに変えられ、変えると保存済みの本文にもそのまま効く。

- class と CSS 変数の名前は `tajushin-<装飾>-<名前>`（例: `tajushin-size-large`・`tajushin-color-accent`）。
  名前はサイト全体で 1 つの見た目を指す（形式が違っても、同じ名前は同じ見た目）。
  サイトが足した名前も同じ名前空間に入れ、標準の名前と同じやり方（CSS 変数）で変えられるようにする。
- 宣言に書く大きさ・色（`size`・`color`）は、CSS 変数の既定値にすぎない。標準と同じ名前では省き（標準の既定値を使う）、
  見た目を変えるときは CSS 変数で変える。
- 既定の見た目は、CSS 変数の既定値で持つ（`.tajushin-size-large { font-size: var(--tajushin-size-large, 1.25em) }`）。
  `textFormatCss(...formats)` が、宣言から既定の CSS を作る。基本ブロックセットの CSS（`tajushin.css`）は、標準の形式の分を含む。
  同じ名前に違う既定値を宣言した形式を渡すと、エラーにする。
- サイトごとに変えるときは、サイトの CSS で変数（か規則）を上書きする。
- ページごとに変えるときは、ページを包む要素で変数を上書きする。ページ（ルート）の型に `color` などの props を持たせ、
  描き方が変数として出せば、編集画面のインスペクタでページごとに変えられる（新しい仕組みは要らない）。
- プレビューにもサイトの CSS が効くので、編集中も実際の見た目になる。
- class で書いた装飾は、その CSS（`textFormatCss` の出力か、同じ規則）が無い所では出ない。
  サイト独自の CSS で描くサイトは、自分の CSS に入れる。RSS・メール・外部への転載のような CSS を読まない出し先では、
  書き出すときに style へ変換する。
- 値をそのまま style に書く必要があるサイト（旧サイトへの書き戻しなど）は、関数の option で style の形を選ぶか、`TextMark` を書く。
- 行の揃え（`text-align`）は、今のまま style で書く。揃えはサイトで変えるものではなく、
  `inline` の行は `display: block` で作るので、CSS が無いと行がつながるため。

色（文字の色・背景色）の候補は、役割とパレット（固定色）の 2 つで、ほかに色ピッカーで好きな色を選べる。

| 種類 | 書き出す形 | サイト・ページの CSS で |
|---|---|---|
| 役割（アクセント・控えめ など） | class（`tajushin-color-accent`） | 変わる |
| パレットの色（赤・青・黄・緑 など） | style（`color: #rrggbb`） | 変わらない |
| 色ピッカーで選んだ色 | style（同上） | 変わらない |

```ts
colorMark({
  roles: [{ name: "accent", label: "アクセント", color: "#dc2626" }],     // color は既定の色（CSS 変数の既定値）
  colors: [...DEFAULT_TEXT_COLORS, { label: "ブランド", color: "#c49122" }], // パレット。既定のものを好きなように変える
  custom: true,                                                           // 色ピッカー
})
```

- 役割は、色味ではなく役割で名付ける（ページで色を変えても、名前が合うように）。
- ツールバーの役割の見本は、プレビューの文書で実際に効いている色を読む（ページで変えた色がそのまま見える）。
- パレットは、tajushin が既定のもの（`DEFAULT_TEXT_COLORS`・`DEFAULT_HIGHLIGHT_COLORS`。赤・青・黄・緑 など）を用意し、
  サイトが好きなように変える（足す・外す・色を変える）。形式の宣言では `colors` に書く。
  標準の形式のパレットは、今までどおり `createRichTextEditors` の `textColors`・`highlightColors` で差し替える
  （標準の形式は任意の色を許すので、許可リストは変わらない）。
- 色ピッカーで選んだ色は、パレットの色と同じ形で書く。`custom: false` なら、役割とパレットの色だけを許す。
- 背景色も同じ。役割は、色と塗る高さを class で書く。パレットの色と色ピッカーの色は、今の style（`linear-gradient`）で書く。
- 標準の形式の役割は、文字の色がアクセント（`accent`）・控えめ（`muted`）、背景色がマーカー（`marker`）。
  文字の色の役割の CSS 変数は、基本ブロックセットの色（`--tajushin-color-accent`・`--tajushin-color-muted`）と同じにし、
  サイトのアクセントの色を変えると本文のアクセントも変わるようにする。役割は許可リストに入るので、宣言で決める。

#### 13.1.4 置き場所と使い方

| 置き場所 | 持つもの |
|---|---|
| `tajushin/renderer` | `defineTextFormat`・標準のマークの関数・標準の 4 形式（`HTML_BLOCK_FORMAT` など）・`sanitizeText`・`textFormatCss`・`checkTextCapabilities`。マークの読み書き（`readMarkAttrs`・`markAttributes`）も置き、編集側と保存の検査が同じものを使う。DOM も ProseMirror も使わない |
| `tajushin/richtext` | `createRichTextEditor(format)`。宣言から ProseMirror のスキーマ・ツールバー・キーを作る |

```ts
// 描き方
const lead: HtmlComponent = ({ props, ctx }) =>
  html`<p class="lead"${rawHtml(editableProp(ctx, "text"))}>${rawHtml(sanitizeText(propString(props.text), siteText, ctx.mode))}</p>`;

// プレビュー
startPreviewAgent({ container, renderer, editors: [...createRichTextEditors(), createRichTextEditor(siteText)] });
```

- `sanitizeText(value, format, mode)` は、形式の許可リストに値を通す。`mode` は省けない（`ctx.mode` を渡す）。
- 形式の許可リストは 2 つある。`format.allowList` は編集用で、公開でだけ出す属性（13.1.6）を除く。
  `format.publishAllowList` は公開用。公開用をわざわざ選ばないと `onclick` などが出ないので、描き方が間違えても
  「公開で計測が出ない」になり、編集画面のプレビューに `on*` が入ることはない（安全な側に倒す）。
  今の `HTML_BLOCK` などは、標準の形式の許可リストの別名として残す（標準の形式に公開でだけ出す属性は無いので、2 つは同じ）。
- `createRichTextEditors()` は、今までどおり標準の 4 形式と、装飾の無い文字列（`string` の `inline: true`）の編集 UI をまとめて作る。
- 描き方とプレビューは、同じ宣言のオブジェクトを import する。名前だけ同じ別の宣言だと、編集と描画で許すものが食い違う。
  Preview Agent は、その場で編集する props の形式に編集 UI が無ければ、console に警告を出す（今は黙って編集できない）。

公開 API は次のように変わる。

- `tajushin/richtext`: ProseMirror のスキーマを持つ `htmlBlockFormat`・`htmlInlineFormat`・`htmlListFormat`・`htmlDlFormat`・
  `plainTextFormat` と `TextFormat` 型を外す（形式は `tajushin/renderer` の宣言になる）。形式ごとの `createHtmlBlockEditor` などは、
  `createRichTextEditor(format)` にまとめる。`createRichTextEditors` とその option は変わらない。
- `tajushin/renderer`: `TEXT_SIZES`・`TextSize`・`parseTextSize` を外す（大きさは class になる）。
  背景色・色・行の揃えの補助（`highlightBackground`・`parseHighlightBackground`・`normalizeHexColor`・`parseTextAlign` など）は、
  パレットの色と行の揃えで使うので残す。`HtmlAllowList` には `classes`・`attributes` が足される（書かなければ今までどおり）。
- `tajushin/preview`: `InlineEditorOptions` に文脈（13.1.5）が足される。

#### 13.1.5 編集 UI に渡す文脈

今の `InlineEditorOptions` には、値とクリックした位置しか無い。ページ内リンクの候補や権限を、編集 UI が知る手段が無い。次を足す。

```ts
interface InlineEditorOptions {
  // …今のもの（value・at・onChange・onExit）
  target: { id: NodeId; type: TypeName; prop: string };   // 編集している Node と props
  anchors(): { id: string; label: string }[];             // ページ内リンクの候補
  capabilities?: readonly string[];                       // 利用者に許した capabilities。undefined はすべて
}
```

- `anchors` は、Preview Agent が描いた DOM から集める（`id` を持つ要素と、それを含むブロックの名札）。
  描き方が `id` を出していれば、どの Renderer でも使える。
  リッチテキストの値は Core にとって不透明なので、nodeRef（4.2）と違い、指す先が消えても診断は出ない。
- `capabilities` は、`mountEditor` の `allowedCapabilities` を render のメッセージでプレビューに送ったもの。

#### 13.1.6 装飾ごとの権限と、公開でだけ出す属性

richtext を拡張するときに、装飾・属性ごとに編集できる人を絞るためのもの。
あわせて、既存の HTML から移すとき（12 章）に、計測の `onclick` のようなスクリプトになる属性を落とさずに持つ。

- 属性に `publishOnly: true` を付けると、その属性は公開の描画でだけ出る。
  - その場の編集では、ProseMirror の表示（プレビューの DOM）に出さず、マークの属性に持ったまま値に書き戻す。
  - 編集モードの描画でも落とす（`sanitizeText` の `"edit"`）。
- マークの `capabilities` が利用者に許されていなければ、ツールバーにその部品を出さない。
  付いている装飾は保つ（書式の取り消しでも外さない）。中の文字は編集できる。
  属性の `capabilities` が許されていなければ、その属性の入力欄を出さず、値は保つ。
- 型の `capabilities`（10.4）は型の出力全体についての宣言で、マーク・属性の `capabilities` は装飾ごとの権限。
  編集モードでは `publishOnly` の属性を出さないので、そうした装飾を使う型でも、型の `capabilities` に `script` を書かずに済む
  （プレビューがページ全体を無害化する対象にならない）。
- 貼り付けでは、利用者に許されていない装飾・属性を読まない（気付かないうちに増やして、保存で断られないように）。
- コピーは、値に書き出す形で行う。編集中の表示の形でコピーすると、権限のある人のコピーでも `publishOnly` の属性が落ちるため。
  権限の無い人がそれを貼り付けたときは、上のとおり読まない。
- 画面で隠すだけなので、保存の API でも検査する。`tajushin/renderer` に、そのための検査を置く（DOM を使わない）。

  ```ts
  // 増えた、許されていない装飾・属性を返す。空なら保存してよい
  checkTextCapabilities(before: RootSnapshot, after: RootSnapshot, {
    registry,                 // props の format を引く
    formats,                  // 形式の宣言の一覧（形式は Registry に登録しないので渡す）
    allowedCapabilities,
  }): { node: NodeId; prop: string; mark: string; attribute?: string }[];
  ```

  - Root 全体で比べる。利用者に許されていない装飾・属性について、（マーク・属性・値）の集合を前と後で作り、後にしか無いものを返す。
    集合で比べるので、ブロックの複製や、文を別の場所へ動かしても増えたことにならない。
  - 消えたものは許す（危ないものを減らす向きなので。10.4 で、権限の無い型の削除を許すのと同じ考え）。

#### 13.1.7 独自の部品

標準の部品（切り替え・候補・色・背景色・リンク）で足りない装飾は、マークの `control` を `{ kind: "custom", name }` にし、
編集側で部品を登録する。部品は、押したときに開くパネルの中身を作り、選択範囲のマークの属性を読み書きする。

```ts
createRichTextEditor(siteText, { controls: { "site:link": siteLinkControl } });

// 叩き台
interface MarkControlPlugin {
  mount(panel: HTMLElement, api: {
    current(): Record<string, string> | null;            // 選択範囲のマークの属性
    apply(attrs: Record<string, string> | null): void;   // 付け替える（null は外す）
    close(): void;
    context: Pick<InlineEditorOptions, "target" | "anchors" | "capabilities">;   // 13.1.5
  }): { update(): void; destroy(): void };
}
```

#### 13.1.8 持たないもの

- 構造（`structure`）を足す仕組み（13.1.1）。
- 任意の HTML。形式は許可リストを持つものに限り、許可リストの無い値は形式にしない。任意の HTML は、
  `raw-html` を宣言した型（10.4）の `string` の props に持つ（権限とプレビューの無害化が、型を単位に働くため）。
- 2 つの要素を重ねて書き出す、1 つの装飾。重ねた形（`<a><span class="…">…</span></a>`）は、装飾を 2 つ重ねれば同じ値になる。
  まとめて付ける操作が要るなら、値の形を変えずに、ツールバーの部品として後から足せる。
- 1 つの `span` に複数の style をまとめて書き出すこと。読むことはできる（貼り付け・移行データ）が、書き出しはマーク 1 つにつき要素 1 つ。
  別の形が要る書き出し先（旧サイトへの書き戻しなど）は、書き出すときに変換する。
- 基本ブロックセットの形式の差し替え。基本ブロックの描き方は標準の形式を使う。装飾を変えたいときは、自分の形式を使う型を作る
  （見た目だけなら、13.1.3 の CSS で変えられる）。
- インラインのノード（文中の画像・アイコン）。要るときは、マークとは別の宣言として足す。
- 貼り付けで来る形の読み方を宣言で書く仕組み。今は、標準のマークの種類（`standard`）ごとに編集側が持つ（`b`・`i`・`em`・`u`、
  `rgb()` の色、`background-color`）。色の読み替えは DOM（canvas）を使い、宣言に書くと DOM を使わないという前提が崩れるため。
  サイトのマークに別名が要るときは、宣言にタグの別名（`paste: { tags: ["i"] }` など。DOM も変換も要らない）だけを足す。
- 文字単位の同時編集（14 章の L3）。

#### 13.1.9 進める順

1. 宣言（`defineTextFormat`・標準のマーク・標準の 4 形式）と、許可リスト（編集用・公開用）の導出・`sanitizeText`・`textFormatCss`。
   書き出す形の値を許可リストに通しても変わらないことを、Renderer のテストで確かめる。demo の初期データを新しい形に直す。
2. `tajushin/richtext` を宣言から作る。あわせて、重要の名前、class で書く斜体・下線・大きさ、色の役割・パレット・色ピッカー、
   候補の class、`inline` の `enter: "break"`、リンクの新しいタブ。
3. 編集 UI に渡す文脈（`target`・`anchors`・`capabilities`）と、リンクのページ内の候補。
4. 公開でだけ出す属性と、装飾・属性ごとの権限（貼り付け・コピーの扱いを含む）、保存の API が使う検査（`checkTextCapabilities`）。
5. 独自の部品の契約。

1〜4 は実装した（利用者向けの説明は `docs/guide/richtext.md`）。5 は、標準の部品で足りない装飾が出てきたときに契約を決める。

### 13.2 保存の使い方（反映）と、保存まわりの文言

本文と、ページの設定（URL・メタ情報など）を、管理画面の「保存する」で 1 回の API 呼び出しにまとめて送りたい場面がある
（本文とメタ情報を一緒に保存する画面は、CMS によくある）。そのとき Storage は呼び出し元のメモリを読み書きするものになり、
Editor の「保存」は、本文を管理画面に返すだけ（その場では保存しない）になる。今は、そのまま組むと次のことが起きる。

- 「保存」ボタンと「保存しました」の知らせが、実際の動きと食い違う。使う人はそこで保存が済んだと思い、
  管理画面で保存せずに画面を離れかねない（変更は失われる）。
- 保存しないで閉じるときの確認は、破棄して閉じるか、やめるかしか選べない。返してから閉じるには 2 手（保存・閉じる）が要る。
- 版（`revision`）をどう数えるかが分からない（版がぶつかるかは、管理画面の保存で分かる）。

そこで、「その場では保存しない」使い方を、`mountEditor` の 1 つのオプション（`saveMode: "apply"`）として持つ。
あわせて、保存まわりの文言を、サイトが 1 つずつ差し替えられるようにする（`texts`）。

#### 13.2.1 形

```ts
interface MountEditorBaseOptions {
  // …
  /**
   * 「保存」が何をするか。"save"（既定）は保存先に保存する。"apply" は本文を呼び出し元に返すだけで、保存は呼び出し元が
   * 後で行う（Storage は呼び出し元のメモリなど）。ボタン・知らせ・閉じるときの確認の文言と、版がぶつかったときの扱いが変わる
   */
  saveMode?: "save" | "apply";
  /** 保存まわりの文言の差し替え。省いたものは saveMode の既定のまま */
  texts?: Partial<EditorTexts>;
}

/** 保存まわりの文言（EDITOR_TEXTS.save・EDITOR_TEXTS.apply が既定） */
interface EditorTexts {
  save: string;                          // 保存のボタン
  dirty: string;                         // まだ保存していない変更があるときの、ツールバーの印
  saved: string;                         // 保存できたときの知らせ
  saveFailed: (reason: string) => string; // 保存できなかったとき（save が reject した）。reason は例外のメッセージ
  assetsFailed: (reason: string) => string; // 画像を置けなかったとき（AssetDriver の put が reject した）
  conflict: string;                      // 版がぶつかったとき（save が { ok: false } を返した）
  busy: string;                          // 保存している途中で閉じようとしたとき
  closeTitle: string;                    // 保存していない変更があるまま閉じるときの、確認の見出し
  closeMessage: string;                  // その本文
  saveAndClose: string;                  // 確認のボタン: 保存して閉じる
  discardAndClose: string;               // 確認のボタン: 破棄して閉じる
  keepEditing: string;                   // 確認のボタン: 編集を続ける
}
```

| 文言 | `"save"`（既定） | `"apply"` |
| --- | --- | --- |
| `save` | 保存 | 反映 |
| `dirty` | 未保存の変更があります | 反映していない変更があります |
| `saved` | 保存しました | 反映しました（まだ保存していません） |
| `saveFailed` | 保存できませんでした: 理由 | 反映できませんでした: 理由 |
| `assetsFailed` | 画像を保存できませんでした: 理由 | （同じ） |
| `conflict` | ほかの場所で更新されたため保存できませんでした。閉じて開き直してください。 | 反映できませんでした。閉じて開き直してください。 |
| `busy` | 保存が終わってから閉じてください | 反映が終わってから閉じてください |
| `closeTitle` | 保存していない変更があります | 反映していない変更があります |
| `closeMessage` | 保存せずに閉じると、変更は失われます。 | 反映せずに閉じると、変更は失われます。 |
| `saveAndClose` | 保存して閉じる | 反映して閉じる |
| `discardAndClose` | 破棄して閉じる | （同じ） |
| `keepEditing` | 編集を続ける | （同じ） |

- **使い方（`saveMode`）が既定の文言を選び、`texts` が 1 つずつ上書きする。** 使い方だけで文言がそろい、サイトごとに言い方が
  ばらばらにならない。言い回しを変えたいサイト（「下書きに反映」など）は、`texts` で必要なものだけを変える。
- 既定は `EDITOR_TEXTS`（`tajushin/editor`）として公開する。サイトはそれを元に作れる（`{ ...EDITOR_TEXTS.apply, save: "本文を反映" }`）。
- 理由を差し込む文言は関数にする（独自の差し込みの書式を作らない）。
- `mountEditor` は、`texts` の値が空でない文字列（関数のものは関数）でなければ例外を投げる。知らないキーはコンソールに知らせる
  （書き違いに気付けるように）。
- `onClose({ saved })` の `saved` は、1 度でも `save` が成功したか（`"apply"` では、1 度でも反映したか）。名前は変えない。

#### 13.2.2 `"apply"` で変わる振る舞い

文言のほかに、次のことが変わる。

- **版がぶつかったときの知らせ。** 呼び出し元のメモリの Storage では、ほかの場所での更新は起きない（ぶつかるかは管理画面の保存で分かる）。
  `save` が `{ ok: false }` を返したら、「ほかの場所で更新された」とは言わず、`conflict` の文言（反映できませんでした）を出す。
- それ以外（画像を先に置く・reject したら内容を残す・Ctrl+S・保存中は閉じられない・beforeunload）は `"save"` と同じ。
  - 画像は反映のときに置く（AssetDriver の `put`）。管理画面でページを保存しなくても、画像は置かれる
    （使われなくなったアセットの削除は、今は扱わない。11.1）。
  - beforeunload で止めるのは、Editor に反映していない変更があるときだけ。反映した後の、管理画面の未保存はサイトが見る。

#### 13.2.3 閉じるときの確認

保存していない変更があるまま閉じるときの確認を、3 つの選択にする。**`"save"` でも同じにする**（返してから閉じる・保存してから閉じるが
1 手で済むのは、どちらの使い方でも同じく便利なため）。

| ボタン | 動き |
| --- | --- |
| `saveAndClose`（保存して閉じる・反映して閉じる） | 保存（反映）し、できたら閉じる。できなければ閉じずに、理由をツールバーに出す |
| `discardAndClose`（破棄して閉じる） | 保存せずに閉じる（赤） |
| `keepEditing`（編集を続ける） | 閉じない。Esc・枠の外のクリックも同じ |

- 最初のフォーカスは「編集を続ける」に置く。Enter をうっかり押しても、破棄も保存もしない（`"save"` で保存すると、すぐ公開されるサイトがある）。
- 3 つ以上のボタンのダイアログは、今の `confirmDialog`（2 つ）では出せないので、`dialog.ts` に選択のダイアログを足す（中で使う）。
  サイトも使えるように公開するか（管理画面の「保存して離れる」など）は、使う場面が出てから決める。

#### 13.2.4 呼び出し元のメモリの Storage

版の数え方で迷わないよう、呼び出し元のメモリに置く Storage を `tajushin/storage` に用意する。

```ts
function createMemoryStorageAdapter(options?: {
  /** 初めの内容（管理画面が読み込んだ本文）。無ければ空で始める（loadOrCreate で作る） */
  initial?: RootSnapshot | null;
  /** 保存（反映）できたら呼ぶ。管理画面は、受け取った RootSnapshot をフォームの値にし、「保存する」でそのまま送る */
  onSave?: (snapshot: RootSnapshot) => void;
}): StorageAdapter;
```

- 版は、その Storage の中だけの数にする（反映するたびに 1 つ上げる）。ページの版（管理画面の楽観ロック）とは別のもので、
  呼び出し元は気にしなくてよい。`RootSnapshot` の `revision` は、ほかのキーと同じくそのまま保存し、次に開くときにそのまま渡す。
- Editor を 1 つしか開かない前提なので、版はぶつからない（ぶつかったら `{ ok: false }` を返すのは、ほかの Storage と同じ）。
- 新しいページで `loadOrCreate` を使うと、作った内容でも `onSave` が呼ばれる（管理画面から見ると、本文が変わったことになる）。
- `docs/guide/storage.md` に「保存先を呼び出し元のフォームにする」のレシピを書く（`saveMode: "apply"`・この Storage・管理画面の
  「更新されています」の印と、離れる前の確認）。

#### 13.2.5 持たないもの

- 編集画面のほかの文言（パレット・インスペクタ・プレビューの案内など）の差し替え。`texts` は保存まわりから始め、
  ほかの場所は、要る場面（多言語など）が出たときに同じ形で足す。
- `"apply"` で、管理画面の保存まで済んだかを Editor が知る仕組み。Editor は返すまでを受け持ち、その後はサイトが見る。

#### 13.2.6 進める順

1. 選択のダイアログ（3 つのボタン）と、閉じるときの確認を 3 つの選択にする（`"save"` の既定の文言も、表のものにする）。
2. `EditorTexts`・`EDITOR_TEXTS`・`texts` と、その検査。
3. `saveMode: "apply"`（文言の既定と、版がぶつかったときの知らせ）。
4. `createMemoryStorageAdapter` と、`docs/guide/storage.md` のレシピ。`docs/guide/open-editor.md` のオプションの表・
   `docs/guide/editor.md` のツールバー・組み込みの手引き（`llms-full.txt` の「Storage がその場で保存しない作り」の項目を、
   この使い方の案内に置き換える）。

1〜4 は実装した（利用者向けの説明は `docs/guide/open-editor.md` の「保存の使い方と文言」と、`docs/guide/storage.md` の
「保存先を呼び出し元のフォームにする」）。選択のダイアログは、ボタンが 3 つ以上なら 1 行に並ぶよう広くする。

### 13.3 埋め込みの Editor（管理画面の枠の中で編集する）

今の編集画面は、`<dialog>` を `showModal()` で開いて画面全体を覆う。本文とメタ情報を一緒に直す画面（10.8 の見るだけのプレビューと、
13.2 の反映を組み合わせる画面）では、見るだけのプレビューを置いた枠の中で、そのまま本文を編集したい。画面全体を覆うと、
編集している間はメタ情報の欄が見えず、触れない。

そこで、Editor を管理画面の枠の中に置く置き方（`placement: "inline"`）を `mountEditor` に足し、見るだけのプレビューから
同じ枠で Editor を開く `edit()` を `PreviewHandle` に足す。既定（`"dialog"`）の振る舞いは変えない。

- 見るだけのプレビューの iframe を、編集に切り替える案は採らない。Agent は最初のメッセージで役目を決め、途中で変えない（10.8.3）。
  切り替えるには、`onViewStart`（`enableBlocks`）の片付けと、公開モードから編集モードへの描き直し、閉じたときの逆の手順が要る。
  サイトのスクリプトが見るだけの中身に付けたものは、片付けきれる保証が無い。編集には Editor が自分の iframe を読み込み、
  読み込むまでは見るだけのプレビューを見せておく（13.3.3）。編集している間は iframe が 2 つになり、サイトの JS も 2 回動く。
- 編集している間も、背面（管理画面）は止めない。止めると、枠の中に置く意味が無い。

#### 13.3.1 形

```ts
interface MountEditorBaseOptions {
  // …
  /** 置き方。"dialog"（既定）は画面全体を覆う（showModal）。"inline" は container の中に置き、大きさはサイトの CSS で決める */
  placement?: "dialog" | "inline";
}

interface EditorHandle {
  close(): Promise<boolean>;
  /** 保存する（saveMode が "apply" なら反映する）。「保存」のボタンと同じ。できたら true、できなければ false（理由はツールバーに出る） */
  save(): Promise<boolean>;
  /** 保存（"apply" では反映）していない変更があるか */
  readonly dirty: boolean;
}

interface PreviewHandle {
  // …（10.8.1）
  /**
   * 同じ枠で Editor を開く（placement: "inline"）。registry・template・preview / previews は mountPreview に渡したものを使い、
   * 見せているプレビューと倍率を引き継ぐ。閉じたら見るだけに戻す
   */
  edit(options: PreviewEditOptions): Promise<EditorHandle>;
}

/** edit の設定。mountEditor の設定から、mountPreview が持つもの（container・registry・template・preview / previews）と placement を除いたもの */
type PreviewEditOptions = Omit<MountEditorBaseOptions, "container" | "registry" | "template" | "placement">;
```

- `save()`・`dirty` は、置き方によらず使える。管理画面の「保存する」は、Editor を開いていれば先に `await editor.save()` を呼び、
  false なら送らない（13.3.4）。
  - 変更が無ければ、保存せずに true で解決する。保存している途中なら、それが終わるのを待ち、変更が残っていればもう一度保存する。
    閉じた後は、何もせずに true で解決する（`dirty` は false）。
- `edit()` も、Editor と同じく HTTPS か localhost でだけ開く。見るだけのプレビューは HTTP でも出せるので、`edit()` で初めて断られることがある。

#### 13.3.2 `"inline"` で変わる振る舞い

| | `"dialog"`（既定） | `"inline"` |
| --- | --- | --- |
| 置く場所 | `showModal()` で最前面（top layer）に出し、画面全体を覆う | `container` の中。大きさ（高さ）はサイトの CSS で決める（`mountPreview` と同じ） |
| 背面（管理画面） | 操作できない。Tab も Editor の中だけを回る | 操作できる。Tab で Editor の外へ出られる |
| ページのスクロール | 止める | 止めない |
| Ctrl+Z・Ctrl+Y・Ctrl+S | ページのどこで押しても Editor が受ける（入力欄の中を除く） | Editor の中にフォーカスがあるときだけ受ける。プレビューの中で押したもの（iframe から送られる）は今と同じ |
| Esc | ドロワーを閉じる。開いていなければ Editor を閉じる（未保存なら確認する） | ドロワーを閉じるだけ。Editor は「閉じる」のボタンと `close()` でだけ閉じる |
| フォーカス | 開いたら Editor へ、閉じたら（`onClose` を呼んだ後に）開く前の要素へ | 同じ。開いたときに、ページをスクロールさせない |
| 読み上げ | dialog（`aria-label`） | 領域（`role="region"`・`aria-label`） |

- Esc で閉じないのは、枠の中の UI が Esc 1 つで自分ごと閉じに行くのは思いがけないため（ドロワーを閉じる Esc と区別しにくい）。
- Editor の画面の要素を `tabindex="-1"` にする。中のフォーカスできない所を押したときに、フォーカスが Editor の外（`body`）へ
  抜けず、Ctrl+Z などを受け続けられる（dialog のときと同じ）。
- 閉じたときにフォーカスを戻すのは、`onClose` を呼んだ後。開いている間「編集」のボタンを無効にしておき、`onClose` で戻す管理画面でも、
  そのボタンに戻る（無効のボタンにはフォーカスが移らない）。`onClose` がほかへ移していたら、そのままにする。
- 確認と選択のダイアログ（`dialog.ts`）は、置き方によらず `showModal()` で出す（答えるまで背面を止めるのは、どちらでも同じでよい）。
- 保存していない変更があるままページを離れるときの確認（`beforeunload`）は、置き方によらず同じ。
- 狭いときのドロワー（パレットは 960px 以下、インスペクタは 640px 以下で、プレビューの上に重ねて出す）と、倍率の操作を出さない
  境目（640px 以下。10.7）は、画面の幅ではなく Editor の幅で決める（CSS のコンテナクエリと、Editor の大きさの監視）。
  `"dialog"` では Editor の幅が画面の幅なので、今と変わらない。ツールバーは、どちらでも Editor の上に置く。

#### 13.3.3 見るだけのプレビューから開く（`edit()`）

- 見るだけのプレビューの中（`container` に作った Shadow DOM の中）に、`"inline"` の Editor を重ねて置く。Editor のプレビューが
  描けるまで（最初の `rendered`）は Editor を隠し、見るだけのプレビューを見せておく。描けたら入れ替え、Editor にフォーカスを移す。
  - 描けなかった（`error`）・版が違うときも入れ替える（理由は Editor のツールバーに出る）。描けないまま 5 秒たったときも
    入れ替える（Preview Agent が起動しないページで、見るだけのプレビューのまま止まらないように）。
  - 入れ替えるまでに、管理画面のほかの欄へフォーカスを移していたら、Editor にはフォーカスを移さない（打っている途中の入力を奪わない）。
  - `edit()` は、Editor を開けたら（Root を読めたら）解決する。描けるのは待たない。
  - Root を読めない（`storage.load` が失敗した・無い）ときは、入れ替えずに `edit()` が reject する（`mountEditor` と同じ）。
- 見せているプレビュー（`previews` の `name`）と、その倍率を Editor の初めの状態にする。Editor の中で切り替えたり倍率を
  変えたりしても、見るだけのプレビューには戻さない（管理画面の切り替えのボタンとずれないように）。
- 見るだけのプレビューの iframe は、編集している間も隠して残す（閉じたらすぐ見せられる）。
- 閉じたら Editor を外し、見るだけのプレビューを見せてから `onClose` を呼ぶ。1 度でも保存（反映）していれば、保存先から読み直して
  描く（`storage.load`）。管理画面が `show` を呼び直さなくても、編集した内容が見える。読み直せなければ `onError` に知らせる。
- 編集している間の `show`・`select`・`setZoom` は、見るだけのプレビューに効く（閉じたときに見える）。
  `edit()` を重ねて呼ぶと例外を投げる。`destroy()` は、Editor も確認なしに片付ける（`onClose` は呼ばない）。

#### 13.3.4 管理画面の保存と組み合わせる

13.2 の反映（`saveMode: "apply"`・`createMemoryStorageAdapter`）と組み合わせる。

```ts
const storage = createMemoryStorageAdapter({ initial: body, onSave: (snapshot) => { form.body = snapshot; } });
let editor: EditorHandle | null = null;
editButton.addEventListener("click", async () => {
  editor = await preview.edit({ storage, rootId, saveMode: "apply", onClose: () => { editor = null; } });
});
saveButton.addEventListener("click", async () => {
  if (editor && !(await editor.save())) return; // 反映できなければ送らない（理由は Editor のツールバーに出ている）
  await submit(form);
});
```

- 変更のたびに自動で反映する案は採らない。画像を選ぶたびに置く（`AssetDriver.put`）ことになり、使われない画像が増える。
  「反映」のボタンと、閉じるときの確認（13.2.3）も意味を失う。
- 管理画面の「保存する」で Editor を閉じるかは、管理画面が決める（閉じるなら `close()` を呼ぶ）。

#### 13.3.5 持たないもの

- 見るだけのプレビューの iframe を、編集に切り替えること（上のとおり）。
- 1 つのページで Editor を 2 つ同時に開くこと（`createMemoryStorageAdapter` も、Editor は 1 つの前提。13.2.4）。
- 枠の高さを中身に合わせて伸ばすこと（10.8.5 と同じ）。
- `mountEditor` で、初めに見せるプレビューと倍率を選ぶオプション（`edit()` は中で渡す）。要る場面が出たら足す。
- 変更のたびに自動で反映すること（13.3.4）。

#### 13.3.6 進める順

1. ドロワーと倍率の操作の境目を、Editor の幅で決める（`editor.css` の `@media` をコンテナクエリに、`matchMedia` を Editor の
   大きさの監視に替える）。`"dialog"` の振る舞いは変えない。
2. `placement: "inline"`（置く場所・スクロール・キー・Esc・フォーカス・読み上げ）。デモに、管理画面を模したページ
   （メタ情報の欄と本文の枠）と、それを開く E2E を足す。
3. `EditorHandle` の `save()`・`dirty`。
4. `PreviewHandle.edit()`（入れ替え・引き継ぎ・閉じたら見るだけに戻す）。
5. ドキュメント（`docs/guide/open-editor.md` に節を足す。`docs/guide/storage.md` の「保存先を呼び出し元のフォームにする」に、
   枠の中で編集する例を足す。組み込みの手引き `llms-full.txt`）。`docs/guide/compatibility.md` の experimental に、`placement`・
   `PreviewHandle.edit`・`PreviewEditOptions` を足す（`save()`・`dirty` は `close()` と同じく守るものにする）。

1〜5 は済んだ（デモは `demo/admin.html`。確かめる E2E は `e2e/tests/editor-width.spec.ts`・`editor-inline.spec.ts`。手引きは `docs/guide/open-editor.md` の「管理画面の枠の中で編集する」）。

### 13.4 ページに重ねる Editor（overlay）

公開しているページで、見ているそのページを直したい。今の置き方では、どちらも見た目が変わる。

- `"dialog"` は、ツールバー・パレット・インスペクタを格子に並べ、プレビューを残りの幅で描く（1440px の画面で約 950px）。
  ページと幅が違うので、レイアウトの切り替わり（メディアクエリ）も変わり、スクロールは先頭から始まる。
- `"inline"` をページのヘッダーの下に置いても（デモの初めの「ページの中で編集」）、並べ方は同じで、ページの内容と入れ替えるので
  スクロールが先頭に戻る。

そこで、プレビューを元のページと同じ大きさ（ウィンドウの幅と高さ）と同じスクロール位置で描き、ツールバー・パレット・インスペクタを
その上に浮かせる置き方（`placement: "overlay"`）を足す。`"dialog"`・`"inline"` の振る舞いは変えない。

- 元のページそのものを編集の場にする案は採らない。Editor と Preview Agent は別の文書で、メッセージだけでやり取りする（10.3）。
  同じ文書で動かすと、無害化（10.4）と、サイトのスクリプトとの切り分けが崩れる。見た目が同じプレビューの iframe を、
  ウィンドウと同じ大きさでページの上に重ね、スクロール位置を合わせる。下のページには触れない（閉じれば、元のまま見える）。

3 つの置き方の使いどころ:

| | `"dialog"`（既定） | `"inline"` | `"overlay"` |
| --- | --- | --- | --- |
| 使う場面 | どのページからでも、編集の画面を開く | 管理画面の枠の中で、ほかの欄と一緒に直す（13.3） | 公開しているページを、見ているまま直す |
| 覆う範囲 | ウィンドウ全体 | 置いた枠だけ。周りの管理画面は使える | ウィンドウ全体 |
| プレビュー | パレットとインスペクタの間の残り | 枠の中の、パレットとインスペクタの間の残り | ウィンドウと同じ大きさ。スクロール位置もページに合わせる |
| パレット・インスペクタ | 広ければ横に並べる | 枠が広ければ横に並べる | いつもドロワー |

`"overlay"` と `"inline"` は、どちらも「ページの中で編集する」ように見えるが、`"inline"` は周りのページを止めない（枠の外の欄を使いながら直す）のに対し、
`"overlay"` はウィンドウ全体を覆う。振る舞い（背面を止める・キー・Esc・フォーカス）は `"dialog"` と同じで、違うのは並べ方とプレビューの大きさ・スクロールだけ。

#### 13.4.1 形

```ts
interface MountEditorBaseOptions {
  // …
  /**
   * 置き方。"dialog"（既定）は画面全体を覆う。"inline" は container の中に置く。
   * "overlay" はウィンドウ全体に、ページと同じ大きさ・同じスクロール位置のプレビューを重ね、ツールバー・パレット・インスペクタをその上のドロワーにする
   */
  placement?: "dialog" | "inline" | "overlay";
}
```

- `PreviewHandle.edit()` は今のまま `"inline"` で開く（`PreviewEditOptions` は `placement` を持たない）。

#### 13.4.2 `"overlay"` で変わる振る舞い

置く場所・背面・ページのスクロールを止めること・キー・Esc・フォーカス・読み上げは `"dialog"` と同じ（`showModal()` で最前面に出す）。

| | `"dialog"` | `"overlay"` |
| --- | --- | --- |
| プレビュー | ツールバーの下、パレットとインスペクタの間（周りに余白） | ウィンドウ全体（余白なし）。幅を指定しないプレビューは、ページと同じ幅で描く |
| ツールバー | 上の 1 段（48px） | 上に張り付けて重ねる。押しやすいよう高さを多めに取る。畳めて、畳んだら小さな取っ手だけを出す |
| パレット・インスペクタ | 広ければ横に並べ、狭いときだけドロワー（ツールバーのボタンで開け閉めする） | Editor の幅によらず、いつもドロワー。ツールバーの下にぶら下げた取っ手で開け閉めする。Editor が広い（960px より広い）ときは同時に開け、狭いときは一方を開くともう一方を閉じる |
| ドロワーの幕 | 出す（押すと閉じる） | 出さない（ドロワーを開いたまま、プレビューのブロックを選べる） |
| 開くとき | すぐ見せる | 見せているプレビューが描けて、スクロール位置を合わせてから見せる。それまでは下のページが見えている |
| 閉じるとき | — | 開いたときに見せたプレビューのスクロール位置を、ページに戻す |

- 開くまで隠すのは、`edit()` の隠して開く仕組み（13.3.3）を使う。描けなかった・版が違う・描けないまま 5 秒たったときも見せる。
- 取っ手は、ツールバーの下にまとめてぶら下げる。左端がパレット（「ブロックを追加」）、右端がインスペクタ（「設定」）、その間がツールバーを
  畳む取っ手（▲）。ドロワーの開け閉めのボタンはツールバーに置かない（ツールバーのボタンの中に紛れると、ドロワーがあることに気づきにくい）。
- どの取っ手も持ち主の中に入れ、持ち主と一緒に動かす。ツールバーを畳む取っ手は header（ボタンの列と取っ手の 2 段の grid）の下の段、
  ドロワーの取っ手はドロワー（aside）の上の端から外へはみ出させる。閉じたドロワーの取っ手は画面の端に、開いたドロワーの取っ手は
  ドロワーの外の端に付き、白くしてドロワーとつなげて見せる。開いたドロワーの取っ手の文字は、閉じる向きの ◀・▶ だけにする
  （読み上げの名前は「ブロックを追加」「設定」のまま。取っ手の文言は、ドロワーの見出しと同じにする）。ツールバーを畳む取っ手は、開いたドロワーの取っ手を同じ速さで避ける。
  - aside の外へはみ出させた取っ手が切れないよう、aside はスクロールさせず、中身（`.drawer-body`）をスクロールさせる（置き方によらない）。
  - header の下の段の、取っ手でないところはポインタを受けない（プレビューを覆うため）。畳むときは、ボタンの列だけを止める（`inert`）。
- ツールバーを畳むと、開いているドロワーも閉じ、パレットとインスペクタの取っ手も隠す。畳む取っ手は上の端に移り、tajushin の編集中の
  アイコン（色付きのバッジ。`brand/svg/app/tajushin-ui-badge.svg`。MIT License）だけを出す（ページの上で編集していることが一目で分かる）。
  ツールバーの左端も、このアイコンと「tajushin」にする。押すとツールバーを出す。畳んでいても、Esc と Ctrl+Z・Ctrl+Y・Ctrl+S は効く。
- ツールバーを畳む・出す取っ手は、ドラッグか ← → で左右に動かせる（ページの見たいところに重ならないように）。動ける範囲は左右の取っ手の間
  （開いたドロワーの取っ手は避ける）。畳んで左右の取っ手が隠れても、範囲と取っ手の幅は変えない（変えると、開け閉めのたびに取っ手が横に動く）。
  位置は Editor を閉じて開き直しても保ち、ページを読み込み直したら中央に戻す（どこにも保存しない）。
- Esc は、ドロワーを開いていれば（2 つ開いていれば両方とも）閉じ、開いていなければ Editor を閉じる（`"dialog"` と同じ。未保存なら確認する）。
- ブロックを選んでも、インスペクタは開かない（開け閉めは利用者が決める。開くたびにページの右側を覆わないように）。
- 倍率の操作は `"dialog"` と同じ。初めの「幅に合わせる」は、幅を指定しないプレビューでは 100% になる。

#### 13.4.3 スクロールを合わせる

- 開くときに、ページのスクロール位置（`scrollX`・`scrollY`）を、初めに見せるプレビューに渡す。プレビューは、最初に描いた後に
  その位置へスクロールしてから `rendered` を返す。
- 閉じたら、初めに見せたプレビューの最後のスクロール位置へ、ページをスクロールさせる。`onClose` を呼ぶ前に行う
  （`onClose` で描き直すページは、描き直した後に位置がずれうる。それを直すのはサイト）。
  - 幅の違うプレビュー（SP など）の位置は、ページの位置と対応しないので、ページに戻さない。
- 位置は文書の座標（px）で合わせる。編集モードの描画（畳んだ行・名札など）は公開ページと高さが少し違うことがあり、ずれうる。
  ブロックで合わせる案は持たない（公開モードの描画にはマーカーが無く、ページの中のブロックの位置が分からない）。
- メッセージ（10.3）を 2 つ足す。編集画面とプレビューは同じ版どうしでだけ動くので、互換は気にしない。
  - 親 → iframe の `render` に `scroll?: { x: number; y: number }`。読み込んで最初の描画にだけ付ける。
  - iframe → 親の `scroll`（`{ x: number; y: number }`）。`scroll` を付けた `render` を受けたプレビューは、その後に文書が
    スクロールしたら（描くフレームごとに 1 回まで）送る。

#### 13.4.4 デモ

3 つの置き方を、それぞれデモで見せる。

- `"overlay"`: サイトのページと LP のヘッダーの「ページの中で編集」（13.3 の `"inline"` をヘッダーの下に置いていたものを置き換える）。
- `"dialog"`: 同じヘッダーの「全画面で編集」と、テンプレートのページのテンプレートごとのボタン。
- `"inline"`: 管理画面の例（`demo/admin.html`）。

#### 13.4.5 持たないもの

- 元のページそのものを編集の場にすること（上のとおり）。
- ブロックでスクロール位置を合わせること（13.4.3）。
- 枠の中に重ねること（`"overlay"` は、いつもウィンドウ全体を覆う）。
- `edit()` で `"overlay"` を選ぶこと（見るだけのプレビューは管理画面の枠に置くもので、枠の中なら `"inline"`）。

#### 13.4.6 進める順

1. `placement: "overlay"`（並べ方・いつものドロワー・幕を出さない・ツールバーを畳む）。
2. スクロールを合わせる（`render` の `scroll`・プレビューからの `scroll`・隠して開く・閉じたらページに戻す）。
3. デモの「ページの中で編集」を `"overlay"` にする（ヘッダーの下に置く CSS とボタンを押せなくする処理を見直す）。E2E。
4. ドキュメント（`docs/guide/open-editor.md` の置き方の表、`docs/guide/compatibility.md` の experimental、組み込みの手引き `llms-full.txt`、
   `docs/guide/demo.md`）。

1〜4 は済んだ（手引きは `docs/guide/open-editor.md` の「ページに重ねて編集する」。確かめる E2E は `e2e/tests/demo.spec.ts`）。
あわせて、ドロワーとツールバーを出すときは `visibility` をすぐ切り替えるようにした（隠すときだけ動き終えるのを待つ）。
動き終えるまで見えないと、開いてすぐ中へ移すフォーカスが取れない（`"dialog"` の狭いときのドロワーも同じだった）。
また、編集画面（`.screen`）を `overflow: clip` にした。閉じたドロワーを画面の外に置くので、`hidden` ではスクリプトからのスクロール
（要素を画面内に出す処理など）で編集画面ごと横にずれる（ドロワーの取っ手を押したときに、Playwright の `click()` で起きた）。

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

L2 に進むときは、Session の検査と適用を分ける。
- **今の作り（L1）:** 検査は適用の中に混ざっている。undo・redo と失敗したときの巻き戻しは、「戻している最中」の印（`#replaying`）を立てて操作を流し直す。
  この印が立っていると値の検査（props の値・表示条件の形と置き場所）を飛ばし、構造の検査（置き場所の型・数の上限など）は走らせる。
  古い保存データの、今の規則に合わない値を戻せるようにするため。
- **L2 で要ること:** ほかの人の操作は、サーバで検査したものを、手元では検査せずに適用する。
  そのため、検査を適用の前の 1 か所に集め、適用だけを呼べるようにする。
  あわせて、各検査を「方針・値の検査（検査せずに適用するときは飛ばす）」と「適用できるための前提（Node が在る・Slot が在るなど。いつも見る）」に仕分け直す。
- **今やらない理由:** 防げていない不具合が無いわりに、Session の適用を組み替えることになるため。
  L2 の前に Session へ検査を足すとき（Shared の参照・nodeRef の指す先・型の capabilities を保存の手前で見るなど）は、
  値の検査なら `#replaying` で飛ばすことを忘れない（忘れると、古いデータを含むページで undo が失敗し、履歴を捨てる）。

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

1. **React Adapter の残り**（9.3.1）: Fragment ref の範囲は、Suspense の中では確かめていない。19.3 より前の React に対応するかを決める。
2. **別オリジンのプレビューの実地検証**: 既存サイトの Script・CSS・Cookie がプレビューのオリジンで動くか。
   また、オリジンをどう用意するか（サブドメイン、開発時の扱い）。同じオリジンでの運用（10.2）と同じ実装で動くか。
3. **使い方の組み合わせの検証**: 使い方の軸が重なっている。プレビューの 4 方式・previews の切り替えと倍率（10.6・10.7）・
   同じオリジンか別オリジンか（10.2）・保存か反映か（13.2）・Editor か見るだけのプレビューか（10.8）・Editor を画面全体に出すか枠の中に置くか（13.3）・
   HTML の描き方か Vue・React・Svelte か。
   すべての組み合わせは確かめていない。とくに無害化が絡むもの（見るだけのプレビュー × フレームワークの Adapter × `raw-html`・`script` の型）は、
   範囲が分からなければ埋め込みをすべて置き換える（安全な側に倒す）作りだが、ブラウザでは試していない。倍率と見るだけのプレビューは
   Chromium でだけ確かめた。危ない組み合わせから確かめ、ブラウザで流す試験（E2E）を用意するかも決める。
4. **Definition のスキーマ記法**: `t.*` の最終形と、TS の型推論。Standard Schema 等の既存仕様に合わせるか。
5. **Shared の参照の版**: 常に最新を参照するか、版を固定できるようにするか。下書き・公開版との関係。
6. **ページの中で Shared を編集する操作**: その場で編集するか（影響範囲の警告つき）、Shared の Root を開き直すか。
7. **キャッシュと実行時の条件**: 期間の条件と、描き直す時刻・キャッシュの有効期限の求め方（`nextConditionChange`）は 7.4 で決めた。
   残るのは、端末の条件を JS を使わずに（CSS で）出し分ける方法（7.5）と、幅を変えたときに出し分けし直すか。
8. **Remote HTML Renderer**: Node 単位の描画 API の形、返ってきた HTML に含まれる Script の再実行。
9. **Catalog と Scope の詳細**: 階層の表現、Shared の置き場所、権限との関係。
10. **Importer の往復検査**: DOM を正規化する規則（空白・属性の順・自己終了タグ）。
11. **ID の生成方式**: UUIDv7 か nanoid か。長さと衝突確率、ソートできるかどうか。
