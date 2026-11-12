import { Registry, defineType } from "tajushin/core";
import { templateBlocks } from "./template-blocks";

// サイトが用意する Definition。極小構成なのでページ・見出し・テキスト・ボタンの 4 つと、
// テンプレート固有ブロック（template-blocks.ts）だけ

export const page = defineType({
  type: "demo:page",
  version: 1,
  groups: [],
  props: {},
  slots: {
    main: { kind: "blocks", accept: { groups: ["block"] }, label: "本文" },
  },
  editor: { label: "ページ" },
});

export const heading = defineType({
  type: "demo:heading",
  version: 1,
  groups: ["block"],
  props: {
    // 改行・太字・斜体・色・背景色を持てる HTML（大きさとリンクは無い）。プレビューで直接編集する
    text: { kind: "richText", format: "html-inline", label: "見出し", default: "見出し" },
    level: {
      kind: "enum",
      label: "レベル",
      options: [1, 2, 3, 4, 5, 6].map((n) => ({ value: `h${n}`, label: `H${n}` })),
      default: "h2",
    },
  },
  slots: {},
  editor: { label: "見出し" },
});

export const text = defineType({
  type: "demo:text",
  version: 1,
  groups: ["block"],
  props: {
    // 段落・改行・太字・斜体・リンクを持てる HTML。プレビューで直接（ProseMirror で）編集する
    text: { kind: "richText", format: "html-block", label: "本文", default: "<p>テキストを入力してください</p>" },
  },
  slots: {},
  editor: { label: "テキスト" },
});

export const button = defineType({
  type: "demo:button",
  version: 1,
  groups: ["block"],
  props: {
    // 装飾の無い文字。インスペクタでも、プレビューで直接でも編集できる
    label: { kind: "string", label: "ラベル", default: "ボタン", inline: true },
    href: { kind: "url", label: "リンク先", default: "#" },
    variant: {
      kind: "enum",
      label: "見た目",
      options: [
        { value: "primary", label: "メイン" },
        { value: "secondary", label: "サブ" },
      ],
      default: "primary",
    },
  },
  slots: {},
  editor: { label: "ボタン" },
});

export const registry = new Registry([page, heading, text, button, ...templateBlocks]);
