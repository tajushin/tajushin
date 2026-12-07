# React の部品で描く <Badge type="warning" text="experimental" />

::: warning experimental
`tajushin/react` は experimental（試験的）。使い方（API）は、今後の版で変わることがある。
:::

`tajushin/react` は、React の部品をブロックの描き方に使う Adapter。**React 19.3 以上**が要る（Node の範囲を Fragment ref で知るため）。
考え方と使えることは [Vue の部品で描く](/guide/vue) と同じで、違うのは部品の書き方と、プレビューで Node の範囲を知る仕組み。

リポジトリの `demo/react-lp/` が例になっている（開発サーバ `npm run dev` の `/react-lp/` で開ける）。Vue の LP と同じ Definition・初期の内容・CSS（`demo/lp/`）を使い、
部品だけを React で書いている。

```ts
// renderer.ts
import { basicBlockComponents } from "tajushin/blocks/html";
import { createReactRenderer, reactBlock } from "tajushin/react";
import { FeatureCard } from "./components/FeatureCard";
import { featureCard } from "./definitions";

export const renderer = createReactRenderer({
  blocks: [reactBlock(featureCard, FeatureCard)],
  // React の部品で描かない型の描き方。基本ブロックセットを混ぜるときに渡す
  html: basicBlockComponents,
});
```

## 部品を書く

```tsx
import { useTajushin, type ReactBlockProps } from "tajushin/react";
import type { featureCard } from "../definitions";

export function FeatureCard({ title, body }: ReactBlockProps<typeof featureCard>) {
  const tj = useTajushin();
  return (
    <article className={["lp-feature", tj.block.className].filter(Boolean).join(" ")} style={tj.block.style}>
      <h3 {...tj.editable("title", "見出し")}>{title}</h3>
      <div {...tj.editable("body", "説明")} dangerouslySetInnerHTML={{ __html: body }} />
    </article>
  );
}
```

- **props:** `ReactBlockProps<typeof Definition>` で、Definition の props と `slots` の型が付く（選択肢は値の合併型）。
  - Adapter は、Definition で検査し既定で埋めた値を渡す。
  - リッチテキストは形式の許可リストに、URL・画像は `safeUrl`・`safeImageUrl` に通してから渡すので、`dangerouslySetInnerHTML`・`href`・`src` にそのまま渡せる。
- **Slot:** `slots` の prop で、Slot ごとの子を受け取る（`{slots.cards}`）。そのため `slots` は Definition の props の名前に使えない（`key`・`ref`・`class`・`style` も同じ。`defineType` が例外を投げる）。
- **余白:** React には属性を一番外の要素へ引き継ぐ仕組みが無いので、一番外の要素に `tj.block`（`className` と `style`）を付ける。
  ページ（ルート）の共通の余白は、`styleObject(commonMarginStyle(props, page))` で style にする。
- **`useTajushin()`:** `mode`・`context`・`node`・`parent`・`index`・`props`・`block`・`editable()`・`frame()`・`view()` を返す（Vue と同じ。`block` が足してある）。

## 公開ページで描く

サイトの React アプリの中に `renderer.Content` を置く。表示条件は Resolve で評価してから渡す（評価しなかった条件のブロックは描かない）。

```tsx
<renderer.Content tree={tree} />
```

部品が `useTajushin().context` で文脈を読むなら、`Content` にも Resolve に渡したものを渡す（`<renderer.Content tree={tree} context={context} />`）。
文脈は値で比べるので、描くたびに作り直したオブジェクトを渡しても、中身が変わらなければ描き直さない。

サイトの Provider（router・i18n など）は、`Content` ならサイトのアプリの中なのでそのまま効く。プレビュー（`mount`）と
`renderToString` の描くものには、`createReactRenderer` の `wrap` で Provider を付ける。

## プレビュー

`startPreviewAgent` に、この Renderer を渡すだけでよい。React はコメントを出せないので、Adapter は各 Node を `<Fragment ref>` で包み、
Agent にはマーカーの代わりに Node の位置（`RenderHandle.locate`）を知らせる。

- 基本ブロック（HTML の描き方の部分）も、解析して React の要素に組み直すときに、Node ごとの Fragment にする。属性は React の props に
  直さず、ref で付ける（`class`・style の文字列・`on*`・SVG の `xlink:href` などを、そのまま付けるため）。
- 何も描かない Node（`null` を返す部品）は枠を持たないので、編集画面のツリーでだけ選べる。
- `renderToString` は、マーカーの位置に仮の要素を描き、描いた後にコメントへ置き換える（編集時に文字列で描く道でもマーカーが出る）。

## まだ無いもの

- SSR の出力のハイドレーション。
- 配布物（`dist/tajushin/`）の `tajushin/react`。今はリポジトリの `src/react/` から読む。
- Suspense の中の Node の範囲は確かめていない。
- 基本ブロックの中のフォームの部品（`checked` など）は、要素を作った後で属性を付けるので、画面の状態に効かないことがある（Svelte と同じ。
  基本ブロックにフォームの部品は無いので、今は表に出ない）。
