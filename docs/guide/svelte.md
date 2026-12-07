# Svelte の部品で描く <Badge type="warning" text="experimental" />

::: warning experimental
`tajushin/svelte` は experimental（試験的）。使い方（API）は、今後の版で変わることがある。
:::

`tajushin/svelte` は、Svelte 5 の部品をブロックの描き方に使う Adapter。
考え方と使えることは [Vue の部品で描く](/guide/vue) と同じで、違うのは部品の書き方と、公開ページで描く部品の渡し方。

リポジトリの `demo/svelte-lp/` が例になっている（開発サーバ `npm run dev` の `/svelte-lp/` で開ける）。Vue・React の LP と同じ Definition・初期の内容・CSS（`demo/lp/`）を使い、
部品だけを Svelte で書いている。

```ts
// renderer.ts
import { basicBlockComponents } from "tajushin/blocks/html";
import { createSvelteRenderer, svelteBlock } from "tajushin/svelte";
import FeatureCard from "./components/FeatureCard.svelte";
import { featureCard } from "./definitions";

export const renderer = createSvelteRenderer({
  blocks: [svelteBlock(featureCard, FeatureCard)],
  // Svelte の部品で描かない型の描き方。基本ブロックセットを混ぜるときに渡す
  html: basicBlockComponents,
});
```

## 部品を書く

```svelte
<script lang="ts">
  import { useTajushin, type SvelteBlockProps } from "tajushin/svelte";
  import type { featureCard } from "../definitions";

  let { title, body }: SvelteBlockProps<typeof featureCard> = $props();
  const tj = useTajushin();
</script>

<article class={["lp-feature", tj.block.class]} style={tj.block.style}>
  <h3 {...tj.editable("title", "見出し")}>{title}</h3>
  <div {...tj.editable("body", "説明")}>{@html body}</div>
</article>
```

- **props:** `SvelteBlockProps<typeof Definition>` で、Definition の props と `slots` の型が付く（選択肢は値の合併型）。
  - Adapter は、Definition で検査し既定で埋めた値を渡す。
  - リッチテキストは形式の許可リストに、URL・画像は `safeUrl`・`safeImageUrl` に通してから渡すので、`{@html}`・`href`・`src` にそのまま渡せる。
- **Slot:** `slots` の prop は、Slot の名前を渡して子を描く snippet（`{@render slots("cards")}`）。
  同じ Slot の中で並べ替えても、部品を作り直さずに要素を移す。中に何があるかは `tj.node.slots` で見られる。
  `slots` は Definition の props の名前に使えない（`key`・`ref`・`class`・`style` も同じ。`defineType` が例外を投げる）。
- **余白:** Svelte には属性を一番外の要素へ引き継ぐ仕組みが無いので、一番外の要素に `tj.block`（`class` と `style`）を付ける。
  ページ（ルート）の共通の余白は、`style={commonMarginStyle(props, page)}` で付ける。
- **`useTajushin()`:** 部品の `<script>` の中で呼ぶ（`getContext` を使うため）。
  `mode`・`context`・`node`・`parent`・`index`・`props`・`block`・`editable()`・`frame()`・`view()` を返す（React と同じ）。
  どれも描き直すと新しい値になるので、`$derived` やテンプレートの中で読む。

## 公開ページで描く

サイトの Svelte アプリの中に `Content` を置き、`renderer` と `tree` を渡す（Svelte には部品に props を束ねる仕組みが無いので、
Vue・React の `renderer.Content` と違い、Renderer を props で渡す）。表示条件は Resolve で評価してから渡す
（評価しなかった条件のブロックは描かない）。

```svelte
<script lang="ts">
  import { Content } from "tajushin/svelte";
  import { renderer } from "./renderer";
  let { tree } = $props();
</script>

<Content {renderer} {tree} />
```

部品が `useTajushin().context`（描いているページの表示条件の文脈。Svelte の context とは別のもの）を読むなら、
`Content` にも Resolve に渡したものを渡す（`<Content {renderer} {tree} {context} />`）。

サイトの context（`setContext` で置いたもの）は、`Content` ならサイトのアプリの中なのでそのまま効く。プレビュー（`mount`）と
`renderToString` の描く部品には、`createSvelteRenderer` の `context`（`Map`）で渡す。

基本ブロックの動き（開閉・タブ）は、描く場所に `enableBlocks(要素)` を付ける。

## プレビュー

`startPreviewAgent` に、この Renderer を渡すだけでよい。Agent は `renderer.mount` で描くので、Svelte の部品は DOM と状態を
保ったまま描き直される。編集モードでは、Svelte の部品で描く Node の前後に `{@html}` でマーカーのコメントを出す。

- 描く場所（`container`）の中身は、Agent が置く Svelte の部品が持つ。サイトの Svelte アプリからは、その要素の中を描かない
  （デモでは、プレビューのときは空の要素だけを置いている）。
- 基本ブロック（HTML の描き方の部分）は、解析して Agent の無害化を通してから、`<svelte:element>` に組み直す。属性は Svelte の属性に
  直さず、attachment で付ける（`class`・style の文字列・`on*`・SVG の `xlink:href` などを、そのまま付けるため）。
- Svelte は、`{#each}`・`{#if}` などの位置に目印の空のコメントを入れる。コメントなので、CSS のセレクタには影響しない。

## サーバとブラウザ

Svelte は部品を、サーバ用とブラウザ用で別々にコンパイルする（Vite のプラグインが、SSR かどうかで描き分ける）。

- `renderer.renderToString` はサーバでだけ使える（`svelte/server`）。ブラウザで呼ぶと、描けずに失敗したところで、
  サーバでだけ使えると知らせる例外を投げる（もとの例外は `cause`）。どちら用にコンパイルしたかは、実行の条件（`browser`・`worker` など）
  からは確かに分からないので、先には判定しない。
- `renderToString` が返すのは body だけ。部品が `<svelte:head>` に入れたもの（`mount` と `Content` では `document.head` に入る）は
  返せないので、出力に入らない（入れようとしたら、同じ Renderer では一度だけコンソールに知らせる）。必要なものはページの head に書く。
  ブラウザ向けのビルドでは、`svelte/server` を external にしておくと、使わないサーバ用のランタイムがバンドルに入らない
  （入れると、それが読む `node:async_hooks` の警告も出る。デモは `scripts/build-lp.ts` で `build.rolldownOptions.external` に入れている）。
- `renderer.mount` と `Content` は、ブラウザでだけ使える。
- 危ない出力を宣言した型（capabilities に `raw-html`・`script`）は、Svelte の部品に割り当てられない（`createSvelteRenderer` が
  例外を投げる）。Agent はその型を文字列で描いて無害化するが、ブラウザ用の部品は文字列に描けないため。HTML の描き方で描く。

## 型検査

`.svelte` の型検査には svelte-check を使う。svelte-check は TypeScript 7 では動かない（7 には svelte-check が使う JS の API が無い）ので、
このリポジトリでは vue-tsc と同じく `tools/svelte-check/` に TypeScript 6 と一緒に分けて入れ、`npm run typecheck` から呼んでいる
（初めに `npm --prefix tools/svelte-check install`）。ルートの `tsc` は、`.svelte` を Svelte の型（`*.svelte` の宣言）で読む。

## まだ無いもの

- SSR の出力のハイドレーション。
- `renderToString` で、部品が `<svelte:head>` に入れたものを返すこと。
- 配布物（`dist/tajushin/`）の `tajushin/svelte`。今はリポジトリの `src/svelte/` から読む（配布物に入れるときは、Adapter の部品
  `*.svelte` をコンパイルするか、`.svelte` のまま配るかを決める）。
- 基本ブロックの中のフォームの部品（`checked` など）は、要素を作った後で属性を付けるので、画面の状態に効かないことがある（React と同じ。
  基本ブロックにフォームの部品は無いので、今は表に出ない）。
