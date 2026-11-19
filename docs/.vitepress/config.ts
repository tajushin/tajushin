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
  markdown: { anchor: { slugify } },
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
          { text: "表示条件", link: "/guide/conditions" },
          { text: "リッチテキストの形式", link: "/guide/richtext" },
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
