# Vue の部品で描く

`tajushin/vue` は、Vue 3 の部品をブロックの描き方に使う Adapter。サイトの Vue の部品がそのままパレットに並び、
プレビューの中で選ぶ・props を変える・その場で文字を直す・並べ替えるといった操作ができる。
基本ブロックセット（HTML の文字列で描く）と混ぜて使え、どちらの中にどちらを置いてもよい。

リポジトリの `demo/vue-lp/` が、この Adapter で作った例になっている（開発サーバ `npm run dev` の `/vue-lp/` で開ける）。

## 何がどこにあるか

| もの | 書く場所 | フレームワーク |
|---|---|---|
| Definition（型・props・Slot） | `defineType`（[Definition を書く](/guide/definition)） | 依らない。React・Svelte でも同じものを使う |
| 描き方 | Vue の部品（`.vue`） | Vue |
| 型と部品の対応 | `createVueRenderer` に `vueBlock(Definition, 部品)` を並べる | Vue |

```ts
// renderer.ts
import { basicBlockComponents } from "tajushin/blocks/html";
import { createVueRenderer, vueBlock } from "tajushin/vue";
import FeatureCard from "./components/FeatureCard.vue";
import { featureCard } from "./definitions";

export const renderer = createVueRenderer({
  blocks: [vueBlock(featureCard, FeatureCard)],
  // Vue の部品で描かない型の描き方。基本ブロックセットを混ぜるときに渡す
  html: basicBlockComponents,
});
```

## 部品を書く

```vue
<script setup lang="ts">
import { useTajushin, vueProps } from "tajushin/vue";
import { featureCard } from "../definitions";

const props = defineProps(vueProps(featureCard));
const tj = useTajushin();
</script>

<template>
  <article class="lp-feature">
    <h3 v-bind="tj.editable('title', '見出し')">{{ props.title }}</h3>
    <div v-bind="tj.editable('body', '説明')" v-html="props.body"></div>
  </article>
</template>
```

- **props:** `vueProps(Definition)` で、Definition の props をそのまま部品の props にする（型も付く。選択肢は値の合併型）。
  - Adapter は、Definition で検査し既定で埋めた値を渡す。
  - 部品が宣言していない props は渡さない（Vue では HTML の属性になってしまうため）。宣言は `props`・`mixins`・`extends` から読む。
  - 宣言を読めない部品（`defineAsyncComponent` で遅れて読み込むもの）は、`vueBlock(Definition, 部品, { props: ["title", …] })` で
    渡す名前を書く（書かなければ、コンソールに知らせてすべて渡す）。
- **値の安全:** リッチテキストは形式の許可リストに通してから渡すので、`v-html` にそのまま渡せる。
  URL は `safeUrl` を、画像は `safeImageUrl` を通してから渡す（`javascript:` の URL を `:href` に渡さない）。
- **その場の編集:** 編集できる要素に `tj.editable(props のキー, 空のときの目印)` の属性を付ける。
  要素の中身は、その値をそのまま描いたもの（文字なら `{{ }}`、リッチテキストなら `v-html`）にする。
- **余白:** Definition に余白の props（`marginProps()`）があれば、部品の一番外の要素に、基本ブロックと同じ余白
  （`tajushin-block` と `--tajushin-margin-*`）が付く（Vue の属性の引き継ぎで付くので、一番外の要素は 1 つにする）。
- **Slot:** Definition の Slot は、同じ名前の Vue のスロットになる（`<slot name="cards" />`）。
  中に何があるかは `tj.node.slots` で見られる（編集時、空のときに目印を出すなど）。
- **`useTajushin()` で読めるもの:**
  - `mode`: 公開か編集か
  - `context`: 描いているページの文脈（`RenderContext.context`。[Renderer を書く](/guide/renderer)）。端末ごとにマークアップを変えるときに読む
  - `node`・`parent`・`index`: 描いている Node と、その親・位置
  - `props`: 検査した props。部品が宣言していないものも含む
  - `editable()`・`frame()`: 付ける属性。`frame()` は、描いたものが離れた箱に分かれるときに Node の枠にする要素へ付ける
  - `view()`: 編集中だけの見え方。子を 1 つだけ見せる部品が、どの子を見せるかを読む

## 公開ページで描く

サイトの Vue アプリの中に `renderer.Content` を置く。表示条件は Resolve で評価してから渡す
（評価しなかった条件のブロックは描かない）。

```vue
<template>
  <renderer.Content :tree="tree" />
</template>
```

```ts
const context = { device: matchMedia("(max-width: 600px)").matches ? "sp" : "pc", now: new Date().toISOString() };
tree.value = resolve(snapshot.node, { registry, context });
```

部品が `useTajushin().context` で文脈を読むなら、`Content` にも同じものを渡す（`<renderer.Content :tree="tree" :context="context" />`）。
文脈は値で比べるので、描くたびに作り直したオブジェクトを渡しても、中身が変わらなければ描き直さない。

基本ブロックの動き（開閉・タブ）は、描く場所に `enableBlocks(要素)` を付ける。Vue が描き直しても効く。

## プレビュー

`startPreviewAgent` に、この Renderer を渡すだけでよい。Agent は文字列ではなく `renderer.mount` で描くので、
Vue の部品は DOM と状態を保ったまま描き直される（同じ Slot の中で並べ替えても、作り直さずに要素を移す。
別の入れ物や、基本ブロックの別のマスへ動かしたときは、親の要素が変わるので作り直す）。

```ts
const agent = startPreviewAgent({ container, renderer });
```

- 描く場所（`container`）の中身は Agent が置く Vue のアプリが持つ。サイトの Vue アプリからは、その要素の中を描かない
  （デモでは、プレビューのときは空の要素だけを置いている）。
- サイトの Vue アプリと同じプラグイン（router など）が要るときは、`createVueRenderer` の `setup` で `app.use(...)` する。
- 危ない出力を宣言した型（`raw-html`・`script`）を Vue の部品で描くと、Agent は文字列で描く
  （Vue が入れる要素は、文書に入れる前に無害化できないため）。HTML の描き方の部分は、Vue の要素にする前に Agent が無害化する。

## 基本ブロックと混ぜる

Vue の部品で描かない型（基本ブロックなど）は HTML の描き方で描き、Vue の要素に組み直して差し込む。
包む要素は足さないので、基本ブロックの CSS（`.tajushin-slot > .tajushin-block` など）はそのまま効く。

- Vue の部品の Slot に基本ブロックを置ける。
- 基本ブロックの入れ物（グリッド・枠線・タブ・開閉）の中に Vue の部品を置ける。
  HTML の描き方は、Vue の部品の位置に穴（コメント）を開けて描き、Adapter が穴の位置に部品を描く。

## 型検査

`.vue` の型検査には vue-tsc を使う。vue-tsc は TypeScript 7 では動かない（7 には vue-tsc が使う JS の API が無い）ので、
このリポジトリでは `tools/vue-tsc/` に TypeScript 6 と一緒に分けて入れ、`npm run typecheck` から呼んでいる
（初めに `npm --prefix tools/vue-tsc install`）。

## まだ無いもの

- SSR とハイドレーション。`renderer.renderToString` は動く（`vue/server-renderer`）が、それをハイドレートする仕組みは無い。
- 配布物（`dist/tajushin/`）の `tajushin/vue`。今はリポジトリの `src/vue/` から読む。
