import { defineConfig } from "vitepress";

/**
 * 見出しの id。VitePress の既定と同じ規則で作り、最後に NFC に戻す。既定は NFKD で分解したままなので、
 * 「ブ」が「フ」＋濁点に分かれ、本文のリンク（#派生のブロックを作る のように書いたままの NFC）と一致せず、飛べない
 */
function slugify(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[\u0300-\u036F]/g, "") // アクセント記号を外す（日本語の濁点 U+3099 は範囲の外なので残る）
    .replace(/[\u0000-\u001f]/g, "")
    .replace(/[\s~`!@#$%^&*()\-_+=[\]{}|\\;:"'“”‘’<>,.?/]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^(\d)/, "_$1")
    .toLowerCase()
    .normalize("NFC");
}

/**
 * デモのサイトを置く場所（"/" で始まり "/" で終わるパス）。ドキュメントは、その下の docs/ に置く。
 * 開発サーバと npm run build は、サイトの一番上（"/"）。GitHub Pages ではリポジトリの名前の下（"/tajushin/"）に置くので、
 * ワークフロー（.github/workflows/pages.yml）が TAJUSHIN_SITE_BASE で渡す。デモと LP は相対の URL で書いてあり、置く場所を知らなくてよい
 */
const siteBase = process.env.TAJUSHIN_SITE_BASE || "/";
if (!/^\/(?:[^/]+\/)*$/.test(siteBase)) {
  throw new Error(`TAJUSHIN_SITE_BASE は "/" で始まり "/" で終わるパスにする（"/tajushin/" など）: ${siteBase}`);
}

// tajushin の使い方のドキュメント。ビルドした HTML はデモの public に出し、
// デモの開発サーバ・ビルド（dist/）の /docs/ で読めるようにする。出力は git の管理外で、
// npm run dev・build が先に docs:build を実行する
export default defineConfig({
  lang: "ja",
  title: "tajushin",
  description: "既存の Web アプリケーションに後付けするビジュアル編集",
  base: `${siteBase}docs/`,
  outDir: "../demo/public/docs",
  cleanUrls: false,
  lastUpdated: false,
  markdown: { anchor: { slugify } },
  themeConfig: {
    nav: [
      { text: "はじめに", link: "/guide/overview" },
      { text: "使いどころ", link: "/usecases/" },
      { text: "組み込み", link: "/guide/setup" },
      { text: "ブロック", link: "/guide/blocks" },
      { text: "編集画面", link: "/guide/editor" },
    ],
    // 上のメニューは左のメニューのまとまりと揃える。まとまりは初めて読む人の順（tajushin とは → デモ → 最小の組み込み → 使いどころ → 組み込みの各部品 → ブロック → 編集画面）
    sidebar: [
      {
        text: "はじめに",
        items: [
          { text: "tajushin とは", link: "/guide/overview" },
          { text: "デモの使い方", link: "/guide/demo" },
          // はじめ方は 2 本。PHP のレンタルサーバ（Releases の zip を置く）と、バンドラのあるサイト（npm）
          { text: "PHP のレンタルサーバで（zip）", link: "/guide/tajushin-php" },
          { text: "バンドラのあるサイトで（npm）", link: "/guide/bundler" },
          { text: "インストール（import map）", link: "/guide/installation" },
          { text: "クイックスタート", link: "/guide/quick-start" },
        ],
      },
      {
        // 場面ごとの例。並びはトップの「こんなときに」と同じ（足す → 組む → 守る・出し分ける）
        text: "使いどころ",
        items: [
          { text: "使いどころの一覧", link: "/usecases/" },
          { text: "静的なサイトのお知らせ欄", link: "/usecases/notice" },
          { text: "Web アプリの文言と告知", link: "/usecases/web-app" },
          { text: "商品やプランの説明", link: "/usecases/product-page" },
          { text: "骨格の違うページ", link: "/usecases/templates" },
          { text: "期間や端末で出し分ける", link: "/usecases/scheduled" },
          { text: "サイトの部品だけを使ってもらう", link: "/usecases/brand-blocks" },
        ],
      },
      {
        text: "組み込み",
        items: [
          { text: "組み込みの流れ", link: "/guide/setup" },
          { text: "Definition を書く", link: "/guide/definition" },
          { text: "Renderer を書く", link: "/guide/renderer" },
          { text: "Vue の部品で描く", link: "/guide/vue" },
          { text: "React の部品で描く（experimental）", link: "/guide/react" },
          { text: "Svelte の部品で描く（experimental）", link: "/guide/svelte" },
          { text: "保存先と画像", link: "/guide/storage" },
          { text: "公開ページで描く", link: "/guide/publish" },
          { text: "編集画面を開く", link: "/guide/open-editor" },
          { text: "版と互換性", link: "/guide/compatibility" },
        ],
      },
      {
        text: "ブロック",
        items: [
          { text: "基本ブロックセット", link: "/guide/blocks" },
          { text: "カスタムブロック", link: "/guide/custom-blocks" },
          { text: "表示条件", link: "/guide/conditions" },
          { text: "リッチテキストの形式", link: "/guide/richtext" },
        ],
      },
      {
        text: "編集画面",
        items: [
          { text: "画面の構成", link: "/guide/editor" },
          { text: "操作", link: "/guide/editing" },
          { text: "プレビューの 4 つの方式", link: "/preview/" },
          { text: "ページ全体", link: "/preview/page" },
          { text: "テンプレート（URL）", link: "/preview/template-url" },
          { text: "テンプレート（静的HTML）", link: "/preview/template-static" },
          { text: "テンプレート（動的）", link: "/preview/template-dynamic" },
          { text: "テンプレートのブロック", link: "/preview/template-blocks" },
        ],
      },
    ],
    outline: { level: [2, 3], label: "このページの内容" },
    docFooter: { prev: "前のページ", next: "次のページ" },
    darkModeSwitchLabel: "外観",
    sidebarMenuLabel: "メニュー",
    returnToTopLabel: "トップに戻る",
  },
});
