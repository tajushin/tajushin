---
layout: home

hero:
  name: tajushin
  text: 既存のサイトに後付けするビジュアル編集
  tagline: サイトの Renderer と CSS、既存のコンポーネントをそのまま使って、ページの内容をプレビューの中で直接編集する
  # ロゴのシンボル（brand/svg/ の写し。MIT License の外で、使ってよい範囲は brand/LICENSE.md）。
  # SVG に width・height が 100 と書いてあり、そのままでは 100px で出るので、
  # 枠の最大（320px）を書く。小さい画面では VitePress が 192px・256px に縮める。
  # light・dark を src と大きさを持つオブジェクトで渡すのは、VitePress の型（ThemeableImage は light・dark を文字列にしている）に
  # 無い書き方で、VPImage がオブジェクトの中身をそのまま <img> の属性にすることに頼っている。VitePress を上げたら、
  # トップのロゴが 100px に縮んでいないか確かめる
  image:
    light: { src: /brand/tajushin-symbol-color.svg, width: 320, height: 320 }
    dark: { src: /brand/tajushin-symbol-color-ondark.svg, width: 320, height: 320 }
    alt: tajushin のロゴ
  actions:
    - theme: brand
      text: tajushin とは
      link: /guide/overview
    - theme: alt
      text: 使いどころ
      link: /usecases/
    - theme: alt
      text: デモの使い方
      link: /guide/demo
    - theme: alt
      text: クイックスタート
      link: /guide/quick-start

features:
  - title: サイトの描画をそのまま使う
    details: 公開ページと編集画面のプレビューで同じ Renderer・同じ CSS を使う。編集画面のために別の見た目を作らない。
  - title: 既存のコンポーネントで描く
    details: Vue 3・React・Svelte 5 で作ったサイトなら、その部品をそのままブロックの描き方にできる（React と Svelte は experimental）。基本ブロックと混ぜて置け、同じ内容をどのフレームワークでも描ける。
  - title: プレビューの中で直接編集
    details: 見出し・本文・ボタンのラベルを、プレビューの中で（ProseMirror で）書き換えられる。重要（太字）・斜体・色・背景色・リンクも付けられ、形式と装飾はサイトが宣言で足せる。
  - title: プレビューの器を選べる
    details: サイトのページそのもの、URL のテンプレート、静的な HTML、開くときに作る HTML の 4 通りから選べる。どれでも同じページの内容を編集する。
---

<script setup>
import { onMounted, onUnmounted, ref } from "vue";

// 動きを減らす設定のときは自動で再生せず、静止画と再生のボタンだけを出す。自動再生が止められたとき（iPhone の低電力モードなど）も同じ。
// 再生するのは見えている間だけ（features の下にあるので、開いたときは見えていないことが多い）。見えるまで動画を読み込まず（preload="none"）、
// 見えなくなったら止める（隠れたまま繰り返し描かない）
const video = ref();
let observer;
onMounted(() => {
  const el = video.value;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.controls = true;
    return;
  }
  observer = new IntersectionObserver((entries) => {
    // 1 回に同じ要素の変化が続けて届くことがあるので、いちばん新しいものを見る
    if (entries.at(-1).isIntersecting) {
      // 再生のボタンを出すのは、自動再生を止められたとき（NotAllowedError）だけ。
      // 再生を始める前に見えなくなって pause() したとき（AbortError）は、次に見えたときにまた再生する
      el.play().catch((err) => {
        if (err.name === "NotAllowedError") el.controls = true;
      });
    } else {
      el.pause();
    }
  });
  observer.observe(el);
});
onUnmounted(() => observer?.disconnect());
</script>

<figure class="demo-video">
  <video ref="video" muted loop playsinline preload="none" poster="/demo/poster.webp" width="1280" height="800">
    <source src="/demo/editing.mp4" type="video/mp4" />
  </video>
  <figcaption>デモサイトのトップを開き、見出しを書き換え、お知らせ枠を足して「注意」にし、保存すると公開ページに同じ見た目で出る（23 秒・音声なし）</figcaption>
</figure>

<style scoped>
/* 上は features のカードに付かないよう、下の見出し（h2）の上と同じだけあける */
.demo-video {
  margin: 48px 0;
}
.demo-video video {
  display: block;
  width: 100%;
  height: auto;
  border: 1px solid var(--vp-c-divider);
  border-radius: 12px;
  box-shadow: var(--vp-shadow-3);
}
.demo-video figcaption {
  margin-top: 8px;
  color: var(--vp-c-text-2);
  font-size: 14px;
}
</style>

## こんなときに

<!-- デモのページへのリンクは、デモと同じサーバで読むとき（npm run dev・npm run build の dist/）に開ける。ドキュメントは /docs/ の下にあるので、../ で戻る -->

初めは 1 か所から始め、サイトの部品やテンプレートへと広げていける。場面ごとの例は[使いどころ](/usecases/)にある。

### 足す … 今のサイトに、編集できる場所を足す

**お知らせ欄だけを、担当者が自分で更新する。**\
手作りの静的なサイトでも、CMS に乗り換えずにページの 1 か所を後付けで編集できる。バンドラも要らない。\
→ [静的なサイトのお知らせ欄](/usecases/notice)・[クイックスタート](/guide/quick-start)

**Web アプリの文言やお知らせを、開発者を通さずに直す。**\
ログイン画面のお知らせや管理画面のヘルプを、アプリのデザインと CSS のまま編集できる。保存先はアプリの API につなげる。\
→ [Web アプリの文言と告知](/usecases/web-app)

### 組む … サイトの見た目のまま、ページの中身を組む

**商品やプランの説明（仕様・料金・よくある質問）を、担当者が組む。**\
タブ・グリッド・開閉する説明欄などの基本ブロックを並べるだけで、サイトの見た目のまま組める。\
→ [商品やプランの説明](/usecases/product-page)・<a href="../blocks.html" target="_self">デモの「基本ブロック」のページ</a>

**同じ内容を、骨格の違うページに入れて編集する。**\
お知らせ・特集・キャンペーンのように骨格の決まったページを、テンプレートで器を切り替えて編集できる。テンプレートだけのブロックも持てる。\
→ [骨格の違うページ](/usecases/templates)・<a href="../layouts.html" target="_self">デモの「テンプレート」のページ</a>

**Vue・React・Svelte で作ったサイトの部品を、そのまま並べて組む。**\
サイトのカード（特長・料金・お客様の声など）がパレットに並び、基本ブロックのグリッドの中にも置ける。編集のために部品を作り直さない。\
→ [Vue の部品で描く](/guide/vue)・[React](/guide/react)・[Svelte](/guide/svelte)（experimental）・<a href="../vue-lp/" target="_self">デモの「Vue の LP」</a>・<a href="../react-lp/" target="_self">「React の LP」</a>・<a href="../svelte-lp/" target="_self">「Svelte の LP」</a>

### 守る・出し分ける … 編集する人が迷わず、間違えないようにする

**年末年始の案内を、出し忘れも消し忘れもなく。**\
ブロックに表示する期間と端末を付けるだけで出し分けられる。条件はブラウザでもサーバでも評価できる。\
→ [期間や端末で出し分ける](/usecases/scheduled)

**編集の自由を、ブランドの範囲の中で。**\
ブランドの見出しやお知らせ枠をサイトのブロック（基本ブロックの派生）にすれば、編集する人はそれを並べるだけになり、見た目が崩れない。\
→ [サイトの部品だけを使ってもらう](/usecases/brand-blocks)・<a href="../" target="_self">デモのトップ</a>

## 向かないこと

tajushin は、サイトのページの一部を編集できるようにするライブラリで、CMS ではない。次のことには向かない。

- **ページ全体やサイトのレイアウトを、一から作りたい。** サイトビルダー・ノーコードツールの領域。tajushin は、サイトが決めた場所の中身だけを編集する。
- **記事を大量に書いて、一覧・カテゴリ・タグ・検索で管理したい。** ブログや CMS の領域。どのページがあるか、どこに保存するかはサイトが持つ。
- **下書き・承認・会員の管理まで任せたい。** tajushin が受け持つのは、内容の形・描き方・編集画面まで。権限の検査は、サイトの保存の API で行う。
- **編集する人に、自由な HTML や CSS を書かせたい。** 型に沿ったブロックを並べる作りなので、見た目はサイトが決める（その分、編集する人に崩されない）。

CMS との違いと、tajushin が受け持つものは [tajushin とは](/guide/overview) にある。
