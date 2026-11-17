import { defineConfig } from "vitepress";

// tajushin の使い方のドキュメント。ビルドした HTML はデモの public に出し、
// デモの開発サーバ・ビルド（dist/）の /docs/ で読めるようにする。出力は git の管理外で、
// npm run dev・build が先に docs:build を実行する
export default defineConfig({
  lang: "ja",
  title: "tajushin",
  description: "既存の Web アプリケーションに後付けするビジュアル編集",
  base: "/docs/",
  outDir: "../demo/public/docs",
  cleanUrls: false,
  lastUpdated: false,
  themeConfig: {
    nav: [
      { text: "デモの使い方", link: "/guide/demo" },
      { text: "組み込み方", link: "/guide/setup" },
      { text: "基本ブロックセット", link: "/guide/blocks" },
      { text: "プレビュー", link: "/preview/" },
    ],
    sidebar: [
      {
        text: "ガイド",
        items: [
          { text: "デモの使い方", link: "/guide/demo" },
          { text: "組み込みの流れ", link: "/guide/setup" },
          { text: "基本ブロックセット", link: "/guide/blocks" },
        ],
      },
      {
        text: "プレビューの読み込み方",
        items: [
          { text: "4 つの方式", link: "/preview/" },
          { text: "ページ全体", link: "/preview/page" },
          { text: "テンプレート（URL）", link: "/preview/template-url" },
          { text: "テンプレート（静的HTML）", link: "/preview/template-static" },
          { text: "テンプレート（動的）", link: "/preview/template-dynamic" },
          { text: "テンプレート固有ブロック", link: "/preview/template-blocks" },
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
