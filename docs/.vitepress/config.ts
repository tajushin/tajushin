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
      { text: "はじめに", link: "/guide/quick-start" },
      { text: "組み込み", link: "/guide/setup" },
      { text: "ブロック", link: "/guide/blocks" },
      { text: "プレビュー", link: "/preview/" },
      { text: "デモ", link: "/guide/demo" },
    ],
    sidebar: [
      {
        text: "組み込みの流れ",
        items: [
          {
            text: "はじめに",
            items: [
              { text: "インストール", link: "/guide/installation" },
              { text: "クイックスタート", link: "/guide/quick-start" },
            ],
          },
          { text: "組み込みの詳細", link: "/guide/setup" },
        ],
      },
      {
        text: "ブロック",
        items: [
          { text: "基本ブロックセット", link: "/guide/blocks" },
          { text: "カスタムブロック", link: "/guide/custom-blocks" },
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
          { text: "テンプレートのブロック", link: "/preview/template-blocks" },
        ],
      },
      {
        text: "デモ",
        items: [{ text: "デモの使い方", link: "/guide/demo" }],
      },
    ],
    outline: { level: [2, 3], label: "このページの内容" },
    docFooter: { prev: "前のページ", next: "次のページ" },
    darkModeSwitchLabel: "外観",
    sidebarMenuLabel: "メニュー",
    returnToTopLabel: "トップに戻る",
  },
});
